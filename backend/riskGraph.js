import crypto from 'node:crypto';
import { parseRfc4180Csv, extractRegistrableDomain, sanitizeExternalUrl } from '../shared/csv.js';
import { inferDomainTier } from './playbooks.js';
import { enrichServiceInfo } from './directory.js';

const CROWN_TIERS = new Set(['identity', 'financial', 'crown_jewel']);

function makeClusterIdGenerator() {
  const ephemeralKey = crypto.randomBytes(32);
  const digestToOpaque = new Map();
  return (pw) => {
    const digest = crypto.createHmac('sha256', ephemeralKey).update(String(pw)).digest('hex');
    let id = digestToOpaque.get(digest);
    if (!id) {
      id = `cluster_${digestToOpaque.size + 1}`;
      digestToOpaque.set(digest, id);
    }
    return id;
  };
}

function isWeakPassword(pw) {
  const s = String(pw || '');
  if (s.length < 15) return true; // NIST SP 800-63B 2025 passphrase standard
  if (/^(password|123456|qwerty|admin|letmein|welcome)/i.test(s)) return true;
  return false;
}

function parseCsvAccounts(csvText) {
  const rows = parseRfc4180Csv(csvText);
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const nameIdx = header.findIndex((h) => h.includes('name') || h.includes('title'));
  const urlIdx = header.findIndex((h) => h.includes('url') || h.includes('website') || h.includes('origin'));
  const userIdx = header.findIndex((h) => h.includes('user') || h.includes('login') || h.includes('email'));
  const passIdx = header.findIndex((h) => h.includes('pass'));
  if (passIdx === -1) return [];

  const accounts = [];
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    const password = r[passIdx];
    if (password === undefined || password === '') continue;
    accounts.push({
      name: (nameIdx >= 0 ? r[nameIdx] : '') || '',
      url: (urlIdx >= 0 ? r[urlIdx] : '') || '',
      username: (userIdx >= 0 ? r[userIdx] : '') || '',
      password,
    });
  }
  return accounts;
}

/**
 * Builds a 100% local Minimum-Cut Identity Risk Graph from saved passwords + optional breaches.
 * NEVER retains or returns raw passwords — passwords are immediately hashed into opaque cluster IDs.
 */
export function buildRiskGraph({ csvText = '', accounts = null, breachedDomains = [] } = {}) {
  const rawAccounts = Array.isArray(accounts) ? accounts : parseCsvAccounts(csvText);
  const breachedSet = new Set(
    (breachedDomains || []).map((d) => extractRegistrableDomain(d) || String(d).toLowerCase()).filter(Boolean)
  );

  // Pass 1: Hash passwords into opaque per-run reuse clusters & classify every account tier
  const nextClusterId = makeClusterIdGenerator();
  const clusterMap = new Map();
  const normalized = rawAccounts.map((acc, idx) => {
    const tierInfo = inferDomainTier(acc.url || acc.name);
    const domain = tierInfo.domain || extractRegistrableDomain(acc.url || acc.name);
    const clusterId = nextClusterId(acc.password);
    const weak = isWeakPassword(acc.password);
    const breached = Boolean(domain && breachedSet.has(domain));

    if (!clusterMap.has(clusterId)) {
      clusterMap.set(clusterId, {
        clusterId,
        count: 0,
        touchesCrownJewel: false,
        hasBreachedSite: false,
        weak,
        domains: new Set(),
      });
    }
    const cluster = clusterMap.get(clusterId);
    cluster.count += 1;
    if (CROWN_TIERS.has(tierInfo.tier)) cluster.touchesCrownJewel = true;
    if (breached) cluster.hasBreachedSite = true;
    if (domain) cluster.domains.add(domain);

    const pb = tierInfo.playbook || null;
    const dirInfo = domain && tierInfo.tier !== 'local_noise' ? enrichServiceInfo(acc.name || domain, domain) : null;

    return {
      id: `acc_${idx}`,
      name: acc.name || pb?.name || domain || 'Unknown Site',
      domain,
      tier: tierInfo.tier,
      baseWeight: tierInfo.riskWeight,
      clusterId,
      weak,
      breached,
      supportsPasskey: Boolean(pb?.supportsPasskey),
      passkeyUrl: sanitizeExternalUrl(pb?.passkeyUrl || ''),
      changePasswordUrl: sanitizeExternalUrl(
        pb?.changePasswordUrl || (domain && tierInfo.tier !== 'local_noise' ? `https://${domain}/.well-known/change-password` : '')
      ),
      deleteUrl: sanitizeExternalUrl(pb?.deleteUrl || dirInfo?.deleteUrl || ''),
      verifiedPrivacyEmail: pb?.verifiedPrivacyEmail || dirInfo?.privacyEmail || '',
      steps: pb?.steps || [],
    };
  });

  // Pass 2: Score every account by real-world blast radius and bucket into 4 actionable tiers
  const buckets = {
    fixToday: [],       // Crown jewels, financial, identity, or reused-with-crown-jewel bridges
    passkeyUpgrade: [], // Active work/commerce sites supporting 1-click Passkeys
    deleteInstead: [],  // Breached or reused low-value/dormant accounts -> GDPR delete instead of rotate
    pruneNoise: [],     // Local/router/intranet entries -> remove from password manager
    lowPriority: [],    // Unique strong passwords on non-breached standard sites
  };

  let totalRiskPoints = 0;

  for (const item of normalized) {
    const cluster = clusterMap.get(item.clusterId);
    const reused = cluster.count > 1;

    if (item.tier === 'local_noise') {
      buckets.pruneNoise.push({
        ...item,
        reusedCount: cluster.count,
        action: 'prune_noise',
        riskPoints: 0,
        reason: 'Local / intranet / router entry — remove from cloud password vault.',
      });
      continue;
    }

    let riskPoints = 0;
    const reasons = [];

    // Power-law blast-radius weighting: a bank/email/identity takeover is ~50-100x worse than a dormant forum.
    if (CROWN_TIERS.has(item.tier)) {
      riskPoints += Math.round((item.baseWeight * item.baseWeight) / 4); // 90..100 -> 2025..2500
      reasons.push(`High-value ${item.tier.replace('_', ' ')} account`);
    } else if (item.tier === 'work' || item.tier === 'commerce') {
      riskPoints += Math.round((item.baseWeight * item.baseWeight) / 10); // 55..80 -> 302..640
    } else {
      riskPoints += Math.max(8, Math.round(item.baseWeight * 0.5)); // standard -> 10
    }

    if (reused && cluster.touchesCrownJewel) {
      riskPoints += CROWN_TIERS.has(item.tier) ? 900 : 120;
      reasons.push(`Reused password shared with a Crown Jewel (${cluster.count} sites)`);
    } else if (reused) {
      riskPoints += CROWN_TIERS.has(item.tier) ? 400 : 12;
      reasons.push(`Password reused across ${cluster.count} sites`);
    }

    if (item.breached) {
      riskPoints += CROWN_TIERS.has(item.tier) ? 800 : 40;
      reasons.push('Domain appeared in known data breach');
    }

    if (item.weak) {
      riskPoints += CROWN_TIERS.has(item.tier) ? 300 : 5;
      reasons.push('Below 15-char NIST 2025 passphrase standard');
    }

    if (item.supportsPasskey) {
      riskPoints += CROWN_TIERS.has(item.tier) ? 200 : 60;
      reasons.push('Supports 1-click Passkey upgrade');
    }

    // Determine optimal action bucket
    const enriched = {
      ...item,
      reusedCount: cluster.count,
      touchesCrownJewel: cluster.touchesCrownJewel,
      riskPoints,
      reasons,
    };

    if (CROWN_TIERS.has(item.tier) && (reused || item.weak || item.breached || item.supportsPasskey)) {
      enriched.action = item.supportsPasskey ? 'upgrade_passkey' : 'rotate_password';
      enriched.targetUrl = item.supportsPasskey ? item.passkeyUrl : item.changePasswordUrl;
      buckets.fixToday.push(enriched);
      totalRiskPoints += riskPoints;
    } else if ((item.tier === 'work' || item.tier === 'commerce') && item.supportsPasskey) {
      enriched.action = 'upgrade_passkey';
      enriched.targetUrl = item.passkeyUrl;
      buckets.passkeyUpgrade.push(enriched);
      totalRiskPoints += riskPoints;
    } else if (reused || item.breached) {
      enriched.action = 'delete_account';
      enriched.targetUrl = item.deleteUrl || item.changePasswordUrl;
      buckets.deleteInstead.push(enriched);
      totalRiskPoints += riskPoints;
    } else if (item.weak) {
      enriched.action = 'rotate_password';
      enriched.targetUrl = item.changePasswordUrl;
      buckets.lowPriority.push(enriched);
    } else {
      enriched.action = 'keep';
      enriched.targetUrl = '';
      buckets.lowPriority.push(enriched);
    }
  }

  // Sort every bucket by highest riskPoints first
  buckets.fixToday.sort((a, b) => b.riskPoints - a.riskPoints);
  buckets.passkeyUpgrade.sort((a, b) => b.riskPoints - a.riskPoints);
  buckets.deleteInstead.sort((a, b) => b.riskPoints - a.riskPoints);

  // Build Minimum-Cut ordered remediation queue + cumulative risk reduction curve
  const orderedActions = [
    ...buckets.fixToday,
    ...buckets.passkeyUpgrade,
    ...buckets.deleteInstead,
  ].sort((a, b) => b.riskPoints - a.riskPoints);

  let cumulative = 0;
  let cutoffCount = 0;
  let cutoffPct = 0;
  const minimumCutQueue = orderedActions.map((act, i) => {
    cumulative += act.riskPoints;
    const pct = totalRiskPoints > 0 ? Math.min(100, Math.round((cumulative / totalRiskPoints) * 100)) : 100;
    if (cutoffCount === 0 && (pct >= 80 || i === orderedActions.length - 1)) {
      cutoffCount = i + 1;
      cutoffPct = pct;
    }
    return {
      rank: i + 1,
      name: act.name,
      domain: act.domain,
      tier: act.tier,
      action: act.action,
      targetUrl: act.targetUrl,
      verifiedPrivacyEmail: act.verifiedPrivacyEmail,
      supportsPasskey: act.supportsPasskey,
      clusterId: act.clusterId,
      reusedCount: act.reusedCount,
      riskPoints: act.riskPoints,
      cumulativeRiskReducedPct: pct,
      reasons: act.reasons,
      steps: act.steps,
    };
  });

  const reusedClusters = Array.from(clusterMap.values())
    .filter((c) => c.count > 1)
    .map((c) => ({
      clusterId: c.clusterId,
      count: c.count,
      touchesCrownJewel: c.touchesCrownJewel,
      hasBreachedSite: c.hasBreachedSite,
      weak: c.weak,
      domains: Array.from(c.domains),
    }))
    .sort((a, b) => Number(b.touchesCrownJewel) - Number(a.touchesCrownJewel) || b.count - a.count);

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      totalAccounts: normalized.length,
      fixTodayCount: buckets.fixToday.length,
      passkeyUpgradeCount: buckets.passkeyUpgrade.length,
      deleteInsteadCount: buckets.deleteInstead.length,
      pruneNoiseCount: buckets.pruneNoise.length,
      reusedClusterCount: reusedClusters.length,
      minimumCutCount: cutoffCount,
      minimumCutRiskReducedPct: cutoffPct,
      headline:
        cutoffCount > 0
          ? `Complete the top ${cutoffCount} actions to eliminate ${cutoffPct}% of your real-world takeover risk.`
          : 'No high-risk password exposures detected.',
    },
    reusedClusters,
    buckets,
    minimumCutQueue,
  };
}
