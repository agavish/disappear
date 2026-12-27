#!/usr/bin/env node
/**
 * Disappear — Agent-Friendly Local CLI
 * Structured JSON output (--json) for autonomous AI agents & terminal workflows.
 * 100% local: never stores personal data, never logs raw passwords or API keys.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import {
  DATA_BROKERS,
  enrichServiceInfo,
  classifySeverity,
  dedupeBreachesByDomain,
} from '../backend/directory.js';
import { parseRfc4180Csv } from '../shared/csv.js';
import { loadPlaybooks, findPlaybook } from '../backend/playbooks.js';
import { buildRiskGraph, renderTriageHtml } from '../backend/riskGraph.js';
import { buildAutopilotPlan, runAutopilot } from './autopilot.js';
import { renderRemovalSheetHtml } from '../backend/reportRenderer.js';
import {
  buildMentionDorks,
  classifyMentionUrl,
  renderMentionsHtml,
  DARK_WEB_NEUTRALIZATION_KIT,
  GOOGLE_REMOVAL_TOOLS,
} from '../backend/mentionsRadar.js';

const args = process.argv.slice(2);
const command = args[0] || 'ui';
const jsonMode = args.includes('--json');
const saveMode = args.includes('--save');
const offlineMode = args.includes('--offline');

function openExternalTarget(target) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const cmdArgs = process.platform === 'win32' ? ['/c', 'start', '', target] : [target];
  execFile(cmd, cmdArgs, () => {});
}

function saveFindingsToLocalBridge(scanRecord, breaches) {
  const dir = path.join(os.homedir(), '.disappear');
  const file = path.join(dir, 'state.json');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  let cur = { scans: [], exposures: [], oauthApps: [], missions: [] };
  try {
    if (fs.existsSync(file)) cur = { ...cur, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    // start fresh
  }
  const now = new Date().toISOString();
  cur.scans = [{ id: `scan_${Date.now()}`, ...scanRecord }, ...(cur.scans || [])].slice(0, 50);
  const existingKeys = new Set(
    (cur.exposures || []).map((e) => `${(e.serviceName || '').toLowerCase()}::${(e.email || '').toLowerCase()}`)
  );
  for (const b of breaches) {
    const key = `${b.serviceName.toLowerCase()}::${scanRecord.email.toLowerCase()}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    cur.exposures.unshift({
      id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      email: scanRecord.email,
      serviceName: b.serviceName,
      domain: b.domain || '',
      category: 'breach',
      breachDate: b.breachDate || 'Unknown',
      exposedData: b.exposedData || [],
      severity: b.severity || 'medium',
      status: 'discovered',
      deleteUrl: b.deleteUrl || '',
      privacyEmail: b.privacyEmail || '',
      description: '',
      requestSentAt: '',
      deadlineAt: '',
      notes: '',
      createdAt: now,
      updatedAt: now,
    });
  }
  cur.updatedAt = now;
  fs.writeFileSync(file, `${JSON.stringify(cur, null, 2)}\n`, { mode: 0o600 });
}

function getFlag(name, fallback = '') {
  const idx = args.indexOf(`--${name}`);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--')) {
    return args[idx + 1];
  }
  return fallback;
}

function output(data, humanFormatter) {
  if (jsonMode) {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
  } else {
    humanFormatter(data);
  }
}

function buildErasureLetter({ framework = 'combined', serviceName, email, fullName = '' }) {
  const today = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const sender = fullName ? `${fullName} (${email})` : email;

  if (framework === 'gdpr') {
    return {
      subject: `GDPR Article 17 Erasure Request — ${email}`,
      body: `Date: ${today}\n\nTo the Data Protection Officer / Privacy Team at ${serviceName},\n\nI am formally exercising my Right to Erasure under GDPR Article 17. Please permanently delete all personal data associated with ${email} and confirm completion in writing within 30 days.\n\nSincerely,\n${sender}`,
    };
  }
  if (framework === 'ccpa') {
    return {
      subject: `CCPA / CPRA Right to Delete Request — ${email}`,
      body: `Date: ${today}\n\nTo the Privacy Team at ${serviceName},\n\nPursuant to Cal. Civ. Code § 1798.105 (CCPA/CPRA), please permanently delete all personal information associated with ${email}, instruct third-party processors to do the same, and confirm completion in writing.\n\nSincerely,\n${sender}`,
    };
  }
  return {
    subject: `Formal Data Deletion & Account Erasure Request — ${email}`,
    body: `Date: ${today}\n\nTo the Privacy Team / Data Protection Officer at ${serviceName},\n\nI am submitting a formal request to permanently delete my account and erase all personal data associated with ${email} under applicable privacy laws (including GDPR Article 17 and CCPA/CPRA §1798.105).\n\nPlease confirm completion in writing to ${email} within 30 days.\n\nThank you,\n${sender}`,
  };
}

const ESSENTIAL_CHECKLIST = [
  { id: 'change_leaked_passwords', category: 'change_password', severity: 'critical', xp: 100, title: 'Change reused or leaked passwords on main accounts', actionUrl: 'https://passwords.google.com/checkup/start' },
  { id: 'enable_passkeys_2fa', category: 'change_password', severity: 'critical', xp: 100, title: 'Turn on Passkeys or 2-Step Verification on Google Account', actionUrl: 'https://myaccount.google.com/signinoptions/two-step-verification' },
  { id: 'rotate_api_ssh_keys', category: 'rotate_key', severity: 'critical', xp: 100, title: 'Rotate personal API keys, SSH keys, and GitHub tokens', actionUrl: 'https://github.com/settings/tokens' },
  { id: 'rotate_backup_codes', category: 'rotate_key', severity: 'high', xp: 75, title: 'Generate fresh 2FA backup codes and store offline', actionUrl: 'https://myaccount.google.com/security' },
  { id: 'delete_unused_oauth', category: 'delete_oauth', severity: 'high', xp: 80, title: 'Delete Google OAuth tokens unused for 90+ days', actionUrl: 'https://myaccount.google.com/connections' },
  { id: 'send_breach_deletions', category: 'delete_data', severity: 'high', xp: 90, title: 'Send GDPR/CCPA deletion requests to breached services', actionUrl: '' },
  { id: 'opt_out_data_brokers', category: 'delete_data', severity: 'high', xp: 85, title: 'Opt out of top people-search data brokers', actionUrl: 'https://www.truepeoplesearch.com/removal' },
  { id: 'google_results_about_you', category: 'lock_pii', severity: 'medium', xp: 60, title: 'Enable Google "Results About You" to hide phone/address from Search', actionUrl: 'https://myactivity.google.com/results-about-you' },
];

async function cmdScan() {
  const email = (args[1] || getFlag('email')).trim().toLowerCase();
  if (!email || !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)) {
    console.error('Usage: disappear scan <email> [--json]');
    process.exit(1);
  }

  const hibpKey = (process.env.HIBP_API_KEY || '').trim();
  const breachesMap = new Map();
  const sources = [];

  try {
    const resp = await fetch(
      `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(email)}`,
      { headers: { 'User-Agent': 'DisappearCLI/1.0', Accept: 'application/json' } }
    );
    if (resp.ok) {
      sources.push('XposedOrNot');
      const data = await resp.json();
      const details = data?.ExposedBreaches?.breaches_details;
      if (Array.isArray(details)) {
        for (const item of details) {
          const name = String(item.breach || 'Unknown').trim();
          const exposedData = String(item.xposed_data || '')
            .split(/[;,]/)
            .map((s) => s.trim())
            .filter(Boolean);
          const enriched = enrichServiceInfo(name, item.domain || '');
          breachesMap.set(name.toLowerCase(), {
            serviceName: name,
            domain: enriched.domain,
            isComboList: Boolean(enriched.isComboList),
            note: enriched.note || '',
            breachDate: item.xposed_date || 'Unknown',
            exposedData,
            severity: classifySeverity(exposedData),
            deleteUrl: enriched.deleteUrl,
            privacyEmail: enriched.privacyEmail,
          });
        }
      }
    } else if (resp.status === 404) {
      sources.push('XposedOrNot');
    }
  } catch (err) {
    if (!jsonMode) console.error('Warning: XposedOrNot unreachable:', err.message);
  }

  if (hibpKey) {
    try {
      const resp = await fetch(
        `https://haveibeenpwned.com/api/v3/breachedaccount/${encodeURIComponent(email)}?truncateResponse=false`,
        { headers: { 'hibp-api-key': hibpKey, 'user-agent': 'DisappearCLI/1.0' } }
      );
      if (resp.ok) {
        sources.push('Have I Been Pwned');
        const list = await resp.json();
        for (const b of list) {
          const name = String(b.Title || b.Name || 'Unknown').trim();
          const exposedData = Array.isArray(b.DataClasses) ? b.DataClasses : ['Email'];
          const enriched = enrichServiceInfo(name, b.Domain || '');
          breachesMap.set(name.toLowerCase(), {
            serviceName: name,
            domain: enriched.domain,
            isComboList: Boolean(enriched.isComboList),
            note: enriched.note || '',
            breachDate: b.BreachDate || 'Unknown',
            exposedData,
            severity: classifySeverity(exposedData),
            deleteUrl: enriched.deleteUrl,
            privacyEmail: enriched.privacyEmail,
          });
        }
      } else if (resp.status === 404) {
        sources.push('Have I Been Pwned');
      }
    } catch {
      // ignore
    }
  }

  const breaches = dedupeBreachesByDomain(Array.from(breachesMap.values()));
  const actionable = breaches.filter((b) => !b.isComboList);
  const result = {
    email,
    scannedAt: new Date().toISOString(),
    sources,
    breachCount: breaches.length,
    actionableCount: actionable.length,
    comboListCount: breaches.length - actionable.length,
    savedToLocalBridge: saveMode,
    breaches,
  };

  if (saveMode) {
    saveFindingsToLocalBridge(
      {
        email,
        breachCount: actionable.length,
        riskLevel: actionable.some((b) => b.severity === 'high')
          ? 'high'
          : actionable.length > 0
          ? 'medium'
          : 'low',
        source: sources.join(' + ') || 'CLI Scan',
        scannedAt: result.scannedAt,
      },
      actionable
    );
  }

  output(result, (r) => {
    console.log(`\nDisappear Breach Scan — ${r.email}`);
    console.log(`Sources: ${r.sources.join(', ') || 'None'} | Found: ${r.breachCount}\n`);
    for (const b of r.breaches) {
      console.log(`- [${b.severity.toUpperCase()}] ${b.serviceName} (${b.breachDate})`);
      console.log(`  Exposed: ${b.exposedData.join(', ')}`);
      console.log(`  Delete URL: ${b.deleteUrl}`);
      if (b.privacyEmail) console.log(`  Privacy Email: ${b.privacyEmail}`);
    }
  });
}

function cmdBrokers() {
  output({ count: DATA_BROKERS.length, brokers: DATA_BROKERS }, (r) => {
    console.log(`\nData Brokers Directory (${r.count}):\n`);
    for (const b of r.brokers) {
      console.log(`- ${b.serviceName} (${b.domain}) | ${b.deleteUrl} | ${b.privacyEmail}`);
    }
  });
}

function cmdDraft() {
  const serviceName = getFlag('service');
  const email = getFlag('email');
  const framework = getFlag('framework', 'combined');
  const fullName = getFlag('name', '');

  if (!serviceName || !email) {
    console.error(
      'Usage: disappear draft --service "Whitepages" --email "you@example.com" [--framework combined|gdpr|ccpa] [--name "Your Name"] [--json]'
    );
    process.exit(1);
  }

  const enriched = enrichServiceInfo(serviceName, '');
  const letter = buildErasureLetter({ framework, serviceName, email, fullName });
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: enriched.privacyEmail,
    su: letter.subject,
    body: letter.body,
  });

  const payload = {
    serviceName,
    to: enriched.privacyEmail,
    deleteUrl: enriched.deleteUrl,
    framework,
    subject: letter.subject,
    body: letter.body,
    gmailComposeUrl: `https://mail.google.com/mail/?${params.toString()}`,
  };

  output(payload, (p) => {
    console.log(`\nTo: ${p.to || '(lookup privacy email)'}`);
    console.log(`Direct Portal: ${p.deleteUrl}`);
    console.log(`Subject: ${p.subject}\n`);
    console.log(p.body);
  });
}

function cmdChecklist() {
  output({ count: ESSENTIAL_CHECKLIST.length, checklist: ESSENTIAL_CHECKLIST }, (r) => {
    console.log(`\nDisappear Critical Security Checklist (${r.count} items):\n`);
    for (const item of r.checklist) {
      console.log(`[ ] (${item.severity.toUpperCase()} · +${item.xp} XP) ${item.title}`);
      if (item.actionUrl) console.log(`    -> ${item.actionUrl}`);
    }
  });
}

async function cmdAuditCsv() {
  const filePath = args[1];
  if (!filePath || !fs.existsSync(filePath)) {
    console.error('Usage: disappear audit-csv <path-to-passwords.csv> [--json]');
    process.exit(1);
  }

  const parsedRows = parseRfc4180Csv(fs.readFileSync(filePath, 'utf8'));
  if (parsedRows.length < 2) {
    console.error('CSV file appears empty.');
    process.exit(1);
  }

  const headers = parsedRows[0].map((h) => h.trim().toLowerCase());
  const nameIdx = headers.findIndex((h) => /name|title|service|site/.test(h));
  const urlIdx = headers.findIndex((h) => /url|website|origin|uri/.test(h));
  const passIdx = headers.findIndex((h) => /pass/.test(h));
  if (passIdx === -1) {
    console.error('Could not find a password column in CSV.');
    process.exit(1);
  }

  // Group strictly by SHA-1 hash — raw passwords are NEVER trimmed, printed, or returned
  const groups = new Map();
  let total = 0;
  for (let i = 1; i < parsedRows.length; i += 1) {
    const cols = parsedRows[i];
    const pw = cols[passIdx] || '';
    if (!pw) continue;
    total += 1;
    const hash = crypto.createHash('sha1').update(pw).digest('hex').toUpperCase();
    if (!groups.has(hash)) {
      groups.set(hash, { length: pw.length, isWeak: pw.length < 10, pwnCount: 0, sites: [] });
    }
    const siteName =
      (nameIdx !== -1 && (cols[nameIdx] || '').trim()) ||
      (urlIdx !== -1 && (cols[urlIdx] || '').trim()) ||
      `Row ${i}`;
    groups.get(hash).sites.push(siteName);
  }

  // Zero-knowledge k-Anonymity check (up to 50 unique hashes unless --offline)
  const allEntries = Array.from(groups.entries());
  const toCheck = offlineMode ? [] : allEntries.slice(0, 50);
  for (const [hash, info] of toCheck) {
    try {
      const prefix = hash.slice(0, 5);
      const suffix = hash.slice(5);
      const resp = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
        headers: { 'Add-Padding': 'true' },
      });
      if (resp.ok) {
        const text = await resp.text();
        for (const line of text.split(/\r?\n/)) {
          const [h, c] = line.split(':');
          if (h && h.trim().toUpperCase() === suffix) {
            info.pwnCount = Number.parseInt(c, 10) || 1;
            break;
          }
        }
      }
    } catch {
      // ignore network hiccup
    }
  }

  const all = Array.from(groups.values());
  const report = {
    totalAccounts: total,
    uniquePasswords: all.length,
    checkedUnique: toCheck.length,
    skippedUnique: Math.max(0, all.length - toCheck.length),
    compromisedClusters: all.filter((g) => g.pwnCount > 0).map((g) => ({ pwnCount: g.pwnCount, sites: g.sites })),
    reusedClusters: all.filter((g) => g.sites.length > 1).map((g) => ({ count: g.sites.length, sites: g.sites })),
    weakPasswordGroups: all.filter((g) => g.isWeak).length,
  };

  output(report, (r) => {
    console.log(`\nZero-Knowledge Password Audit (raw passwords never printed)`);
    console.log(`Accounts: ${r.totalAccounts} | Compromised: ${r.compromisedClusters.length} | Reused clusters: ${r.reusedClusters.length} | Short (<10 chars): ${r.weakPasswordGroups}\n`);
    for (const c of r.compromisedClusters) {
      console.log(`! COMPROMISED (${c.pwnCount.toLocaleString()}x in breaches): ${c.sites.join(', ')}`);
    }
    for (const rc of r.reusedClusters) {
      console.log(`~ REUSED (${rc.count} sites): ${rc.sites.join(', ')}`);
    }
  });
}

function cmdPlaybooks() {
  const domain = args[1] && !args[1].startsWith('--') ? args[1] : '';
  if (domain) {
    const pb = findPlaybook(domain);
    if (!pb) {
      if (jsonMode) {
        process.stdout.write(`${JSON.stringify({ found: false, domain }, null, 2)}\n`);
      } else {
        console.error(`No curated playbook found for: ${domain}`);
      }
      process.exit(1);
    }
    output({ found: true, playbook: pb }, (r) => {
      console.log(`\nPlaybook: ${r.playbook.name} (${r.playbook.domain}) [tier=${r.playbook.tier}, weight=${r.playbook.riskWeight}]`);
      if (r.playbook.passkeyUrl) console.log(`  Passkey URL: ${r.playbook.passkeyUrl}`);
      if (r.playbook.changePasswordUrl) console.log(`  Change Password: ${r.playbook.changePasswordUrl}`);
      if (r.playbook.deleteUrl) console.log(`  Delete URL: ${r.playbook.deleteUrl}`);
      if (r.playbook.verifiedPrivacyEmail) console.log(`  Verified Privacy Email: ${r.playbook.verifiedPrivacyEmail}`);
    });
    return;
  }

  const { schemaVersion, license, sites } = loadPlaybooks();
  output({ schemaVersion, license, count: sites.length, sites }, (r) => {
    console.log(`\nDisappear Open-Source Site Playbooks (${r.count} verified sites, v${r.schemaVersion})\n`);
    for (const s of r.sites) {
      const pk = s.supportsPasskey ? ' [Passkey]' : '';
      console.log(`- ${s.name} (${s.domain}) [${s.tier}]${pk} · ${s.verifiedPrivacyEmail || s.removalChannel}`);
    }
  });
}

function cmdTriageCsv() {
  const filePath = args[1];
  if (!filePath || filePath.startsWith('--') || !fs.existsSync(filePath)) {
    console.error('Usage: disappear triage-csv <passwords.csv> [--html <out.html>] [--json]');
    process.exit(1);
  }
  const csvText = fs.readFileSync(filePath, 'utf8');
  const breachedFlag = getFlag('breached', '');
  const breachedDomains = breachedFlag ? breachedFlag.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const report = buildRiskGraph({ csvText, breachedDomains });

  const htmlOut = getFlag('html', '');
  if (htmlOut) {
    fs.writeFileSync(htmlOut, renderTriageHtml(report), 'utf8');
  }

  output({ ...report, htmlWritten: htmlOut || null }, (r) => {
    console.log(`\nMinimum-Cut Risk Graph — ${r.summary.headline}`);
    console.log(
      `Total: ${r.summary.totalAccounts} | Fix Today: ${r.summary.fixTodayCount} | Passkeys: ${r.summary.passkeyUpgradeCount} | Delete Instead: ${r.summary.deleteInsteadCount} | Prune Noise: ${r.summary.pruneNoiseCount}\n`
    );
    for (const item of r.minimumCutQueue.slice(0, 15)) {
      console.log(
        `#${item.rank} [${item.action}] ${item.name} (${item.domain}) · cumulative risk cut: ${item.cumulativeRiskReducedPct}%`
      );
      if (item.targetUrl) console.log(`    ${item.targetUrl}`);
    }
    if (htmlOut) console.log(`\nInteractive Triage HTML written to: ${htmlOut}`);
  });
}

async function cmdAutopilot() {
  const csvPath = getFlag('csv', '');
  const domainsFlag = getFlag('domains', '');
  const limit = Number.parseInt(getFlag('limit', '15'), 10) || 15;
  const dryRun = args.includes('--dry-run') || jsonMode;
  const usePlaywright = args.includes('--playwright');

  let plan;
  if (csvPath && fs.existsSync(csvPath)) {
    const csvText = fs.readFileSync(csvPath, 'utf8');
    const report = buildRiskGraph({ csvText });
    plan = buildAutopilotPlan({ queue: report.minimumCutQueue, limit });
  } else if (domainsFlag) {
    const domains = domainsFlag.split(',').map((s) => s.trim()).filter(Boolean);
    plan = buildAutopilotPlan({ domains, limit });
  } else {
    console.error('Usage: disappear autopilot (--csv <passwords.csv> | --domains <a,b,c>) [--limit 15] [--playwright] [--dry-run] [--json]');
    process.exit(1);
  }

  const result = await runAutopilot(plan, { dryRun, usePlaywright });
  output(result, (r) => {
    console.log(`\nAutopilot Plan (${r.totalSteps} human-in-the-loop steps, autoSubmit=${r.autoSubmit}):\n`);
    for (const s of r.steps) {
      console.log(`#${s.rank} ${s.name} [${s.action}] -> ${s.targetUrl}`);
    }
  });
}

async function cmdMentions() {
  const fullName = getFlag('name', '');
  const email = getFlag('email', '');
  const city = getFlag('city', '');
  const company = getFlag('company', '');
  const username = getFlag('username', '');
  const urlsFlag = getFlag('urls', '');
  const hasPii = args.includes('--pii');
  const isDeletedOnSource = args.includes('--deleted');
  const verifyContact = args.includes('--verify');
  const htmlOut = getFlag('html', '');

  if (!fullName && !email && !username && !urlsFlag) {
    console.error('Usage: disappear mentions --name "Full Name" [--email <e>] [--city <c>] [--urls "https://..."] [--pii] [--deleted] [--verify] [--html out.html] [--json]');
    process.exit(1);
  }

  const dorks = buildMentionDorks({ fullName, email, city, company, username });
  const rawUrls = urlsFlag ? urlsFlag.split(',').map((u) => u.trim()).filter(Boolean) : [];
  const mentions = [];
  for (const u of rawUrls.slice(0, 25)) {
    mentions.push(await classifyMentionUrl(u, { email, fullName, hasPii, isDeletedOnSource, verifyContact }));
  }

  if (htmlOut) {
    fs.writeFileSync(htmlOut, renderMentionsHtml({ fullName, email, dorks, mentions }), 'utf8');
  }

  output(
    {
      dorks,
      mentions,
      googleTools: GOOGLE_REMOVAL_TOOLS,
      darkWebNeutralization: DARK_WEB_NEUTRALIZATION_KIT,
      htmlWritten: htmlOut || null,
    },
    (r) => {
      console.log(`\nWeb Mentions & Google De-Index Radar (${r.dorks.length} search queries, ${r.mentions.length} URLs classified)\n`);
      for (const d of r.dorks) {
        console.log(`- ${d.title}\n  ${d.googleUrl}`);
      }
      if (r.mentions.length > 0) {
        console.log('\nClassified Mention URLs:');
        for (const m of r.mentions) {
          if (!m.valid) {
            console.log(`  ! Invalid URL: ${m.error}`);
            continue;
          }
          console.log(`  - [${m.primaryChannel}] ${m.url}${m.verifiedEmail ? ` (verified: ${m.verifiedEmail})` : ''}`);
        }
      }
      if (htmlOut) console.log(`\nHTML Radar written to: ${htmlOut}`);
    }
  );
}

async function cmdUi() {
  const port = Number.parseInt(getFlag('port', process.env.PORT || '8080'), 10) || 8080;
  const noOpen = args.includes('--no-open');
  const { startServer } = await import('../server.js');
  const { url } = await startServer({ port, autoPort: true });
  if (!noOpen) {
    openExternalTarget(url);
  }
  console.log(`Opening ${url} (100% local · press Ctrl+C to stop)`);
}

async function cmdReport() {
  const email = (args[1] || getFlag('email')).trim().toLowerCase();
  if (!email || !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)) {
    console.error('Usage: disappear report <email> [--out disappear-report.html] [--no-open] [--offline] [--json]');
    process.exit(1);
  }
  const outPath = path.resolve(getFlag('out', 'disappear-report.html'));
  const noOpen = args.includes('--no-open') || jsonMode;
  const breachesMap = new Map();

  if (!offlineMode) {
    try {
      const resp = await fetch(
        `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(email)}`,
        { headers: { 'User-Agent': 'DisappearCLI/1.1', Accept: 'application/json' } }
      );
      if (resp.ok) {
        const data = await resp.json();
        const details = data?.ExposedBreaches?.breaches_details;
        if (Array.isArray(details)) {
          for (const item of details) {
            const name = String(item.breach || 'Unknown').trim();
            const exposedData = String(item.xposed_data || '').split(/[;,]/).map((s) => s.trim()).filter(Boolean);
            const enriched = enrichServiceInfo(name, item.domain || '');
            breachesMap.set(name.toLowerCase(), {
              serviceName: name,
              domain: enriched.domain,
              isComboList: Boolean(enriched.isComboList),
              note: enriched.note || '',
              breachDate: item.xposed_date || 'Unknown',
              exposedData,
              severity: classifySeverity(exposedData),
              deleteUrl: enriched.deleteUrl,
              privacyEmail: enriched.privacyEmail,
            });
          }
        }
      }
    } catch {
      // Fall back gracefully to data brokers + offline sheet
    }
  }

  const breaches = dedupeBreachesByDomain(Array.from(breachesMap.values()));
  const scannedAt = new Date().toISOString();
  const html = renderRemovalSheetHtml({ email, breaches, scannedAt });
  fs.writeFileSync(outPath, html, 'utf8');

  if (!noOpen) {
    openExternalTarget(outPath);
  }

  output(
    {
      email,
      scannedAt,
      outPath,
      actionableBreaches: breaches.filter((b) => !b.isComboList).length,
      comboListsExcluded: breaches.filter((b) => b.isComboList).length,
      dataBrokersIncluded: DATA_BROKERS.length,
    },
    (r) => {
      console.log(`\nDisappear Removal Sheet ready: ${r.outPath}`);
      console.log(
        `Actionable breaches: ${r.actionableBreaches} | Data brokers: ${r.dataBrokersIncluded} | Excluded compilations: ${r.comboListsExcluded}`
      );
    }
  );
}

function cmdHelp() {
  console.log(`
Disappear CLI — Throw an invisibility cloak over your digital footprint (100% local)

Quick Start:
  disappear                                             Start local Web UI (auto-port) & open browser
  disappear report <email> [--out sheet.html]           Generate & open 1-page interactive Removal Sheet HTML

Commands:
  disappear ui [--port 8080] [--no-open]                Start local Web UI server on 127.0.0.1
  disappear report <email> [--out file.html] [--json]   Scan breaches + brokers and build 1-page interactive HTML sheet
  disappear scan <email> [--save] [--json]              Scan live breach feeds + match delete URLs & verified privacy emails
  disappear triage-csv <file.csv> [--html out.html]     Minimum-Cut Risk Graph: find the ~5-12 actions that cut 80%+ takeover risk
  disappear autopilot --csv <file> | --domains <a,b>    Human-in-the-loop local Browser Autopilot (Passkeys / Password / Delete queue)
  disappear playbooks [domain] [--json]                 Query open-source verified Site Playbooks (Passkeys, Change Password, Deletion)
  disappear mentions --name "Name" [--urls "..."]       Web Mentions, Google De-Index Radar & Dark Web Neutralization Kit
  disappear brokers [--json]                            List 12 major data brokers with opt-out links & verified emails
  disappear draft --service <name> --email <e> [--json] Generate GDPR/CCPA deletion request (default: combined)
  disappear checklist [--json]                          List critical security findings (passwords, keys, OAuth, PII)
  disappear audit-csv <file.csv> [--json]               Zero-knowledge local password reuse & breach check (no raw passwords printed)
  disappear help                                        Show this help
`);
}

switch (command) {
  case 'ui':
    await cmdUi();
    break;
  case 'report':
    await cmdReport();
    break;
  case 'scan':
    await cmdScan();
    break;
  case 'brokers':
    cmdBrokers();
    break;
  case 'playbooks':
    cmdPlaybooks();
    break;
  case 'triage-csv':
    cmdTriageCsv();
    break;
  case 'autopilot':
    await cmdAutopilot();
    break;
  case 'mentions':
    await cmdMentions();
    break;
  case 'draft':
    cmdDraft();
    break;
  case 'checklist':
    cmdChecklist();
    break;
  case 'audit-csv':
    await cmdAuditCsv();
    break;
  case 'help':
  case '-h':
  case '--help':
  default:
    cmdHelp();
}
