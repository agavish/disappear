import crypto from 'node:crypto';
import { parseRfc4180Csv, extractRegistrableDomain, sanitizeExternalUrl } from '../shared/csv.js';
import { inferDomainTier } from './playbooks.js';
import { enrichServiceInfo } from './directory.js';

const CROWN_TIERS = new Set(['identity', 'financial', 'crown_jewel']);

function hashPasswordCluster(pw) {
  return 'cluster_' + crypto.createHash('sha256').update(String(pw)).digest('hex').slice(0, 10);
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

  // Pass 1: Hash passwords into reuse clusters & classify every account tier
  const clusterMap = new Map();
  const normalized = rawAccounts.map((acc, idx) => {
    const tierInfo = inferDomainTier(acc.url || acc.name);
    const domain = tierInfo.domain || extractRegistrableDomain(acc.url || acc.name);
    const clusterId = hashPasswordCluster(acc.password);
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
      totalRiskPoints += riskPoints;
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

/**
 * Generates a self-contained 1-page interactive HTML Minimum-Cut Triage Sheet from a Risk Graph report.
 */
export function renderTriageHtml(report) {
  const esc = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const safeData = JSON.stringify({
    summary: report.summary,
    queue: report.minimumCutQueue,
    pruneNoise: report.buckets.pruneNoise.map((n) => ({ name: n.name, domain: n.domain, reason: n.reason })),
  }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Disappear — Minimum-Cut Password Triage</title>
  <style>
    :root { --bg:#F7F6F2; --surface:#fff; --border:#E5E4DF; --ink:#141413; --muted:#57564F; --pine:#15803D; --pine-bg:#F0FDF4; --crimson:#B91C1C; --crimson-bg:#FEF2F2; --ochre:#B45309; --ochre-bg:#FFFBEB; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--ink); }
    .wrap { max-width:960px; margin:0 auto; padding:28px 20px 80px; }
    h1 { margin:0; font-size:22px; letter-spacing:-0.02em; }
    .sub { margin:6px 0 0; color:var(--muted); font-size:14px; }
    .stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:10px; margin:20px 0; }
    .stat { background:var(--surface); border:1px solid var(--border); border-radius:14px; padding:14px 16px; }
    .stat strong { font-size:24px; display:block; }
    .stat span { font-size:12px; color:var(--muted); }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:16px; overflow:hidden; margin-top:16px; }
    .row { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; padding:14px 18px; border-bottom:1px solid #EEEDE8; }
    .row:last-child { border-bottom:none; }
    .pill { font-size:10px; font-weight:700; padding:2px 7px; border-radius:5px; text-transform:uppercase; }
    .pill-fix { background:var(--crimson-bg); color:var(--crimson); }
    .pill-passkey { background:var(--pine-bg); color:var(--pine); }
    .pill-del { background:var(--ochre-bg); color:var(--ochre); }
    .btn { text-decoration:none; font-size:12px; font-weight:600; padding:7px 12px; border-radius:8px; background:var(--ink); color:#fff; white-space:nowrap; }
    .meta { font-size:12px; color:var(--muted); margin-top:4px; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Disappear — Minimum-Cut Password Triage</h1>
    <p class="sub">${esc(report.summary.headline)} (100% local · zero passwords stored)</p>
    <div class="stats">
      <div class="stat"><strong>${report.summary.fixTodayCount}</strong><span>Fix Today (Crown Jewels)</span></div>
      <div class="stat"><strong>${report.summary.passkeyUpgradeCount}</strong><span>1-Click Passkey Upgrades</span></div>
      <div class="stat"><strong>${report.summary.deleteInsteadCount}</strong><span>Delete Instead of Change</span></div>
      <div class="stat"><strong>${report.summary.pruneNoiseCount}</strong><span>Local Noise to Prune</span></div>
    </div>
    <div class="card" id="queue"></div>
  </div>
  <script>
    const REPORT = ${safeData};
    const esc = (s) => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    const pillClass = (a) => a === 'upgrade_passkey' ? 'pill-passkey' : a === 'delete_account' ? 'pill-del' : 'pill-fix';
    const label = (a) => a === 'upgrade_passkey' ? 'Add Passkey' : a === 'delete_account' ? 'Delete Account' : 'Rotate Password';
    document.getElementById('queue').innerHTML = REPORT.queue.map(item =>
      '<div class="row"><div>'
      + '<div><strong>#' + item.rank + ' ' + esc(item.name) + '</strong> '
      + '<span class="pill ' + pillClass(item.action) + '">' + label(item.action) + '</span> '
      + '<span class="meta" style="margin-left:6px;">Cumulative risk cut: <strong>' + item.cumulativeRiskReducedPct + '%</strong></span></div>'
      + '<div class="meta">' + esc(item.reasons.join(' · ')) + '</div>'
      + '</div>'
      + (item.targetUrl ? '<a class="btn" href="' + esc(item.targetUrl) + '" target="_blank" rel="noopener noreferrer">' + label(item.action) + ' ↗</a>' : '')
      + '</div>'
    ).join('');
  </script>
</body>
</html>`;
}
