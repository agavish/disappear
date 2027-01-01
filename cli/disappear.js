#!/usr/bin/env node
/** Disappear v2.0.1 — Privacy CLI Built for AI Agents, Operated by Humans (0 deps, lazy imports). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const rawCmd = args[0] || '';
const command = rawCmd || 'help';
const jsonMode = args.includes('--json');
const offlineMode = args.includes('--offline');
const liveMode = args.includes('--live');
const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function getVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || '2.0.1'; }
  catch { return '2.0.1'; }
}

/** Supports both `--name value` and `--name=value`. */
function flag(name, fb = '') {
  const prefix = `--${name}=`;
  const eq = args.find((a) => a.startsWith(prefix));
  if (eq) return eq.slice(prefix.length);
  const i = args.indexOf(`--${name}`);
  return i !== -1 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fb;
}

const positional = (idx = 1) => (args[idx] && !args[idx].startsWith('-') ? args[idx] : '');

async function out(data, humanFn) {
  if (jsonMode) process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
  else await humanFn(data);
}

function die(msg, code = 1, errorCode = 'invalid_usage') {
  if (jsonMode) process.stderr.write(`${JSON.stringify({ error: errorCode, message: msg })}\n`);
  else console.error(msg);
  process.exit(code);
}

function readFileSafe(filePath, label = 'file') {
  if (!filePath) die(`Missing ${label} path.`);
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile()) die(`Path is not a regular file: ${filePath}`, 1, 'invalid_file');
    return fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    die(`Unable to read ${label} (${filePath}): ${err.message}`, 1, 'file_read_error');
  }
}

function readJsonSafe(filePath, label = 'JSON file') {
  const raw = readFileSafe(filePath, label);
  try { return JSON.parse(raw); }
  catch (err) { die(`Invalid JSON in ${label} (${filePath}): ${err.message}`, 1, 'invalid_json'); }
}

const MANIFEST = [
  { command: 'onboard', tier: 'human_gated', args: '[--offline]', summary: 'Guided onboarding: multi-select data sources -> findings -> choose removals & how' },
  { command: 'start', tier: 'human_gated', args: '[--offline]', summary: 'Alias for `disappear onboard` (interactive Swiss CLI wizard)' },
  { command: 'doctor', tier: 'read', args: '[--live] [--json]', summary: 'Detect connected local CLIs (<2ms) + optional live GitHub check' },
  { command: 'workspace', tier: 'read', args: '[--live] [--json]', summary: 'Google Auth onboarding + read-only Gmail, Drive & Calendar privacy audit' },
  { command: 'audit', tier: 'read', args: '[--live] [--json]', summary: 'Local OS/SSH/git-secret hygiene audit + Shield Score' },
  { command: 'scan', tier: 'read', args: '<email> [--json]', summary: 'Live breach scan (deduped, combo-lists excluded, zero guessed emails)' },
  { command: 'triage-csv', tier: 'read', args: '<file.csv> [--json]', summary: 'Minimum-Cut Risk Graph: top ~8 actions cutting 80%+ takeover risk' },
  { command: 'plan', tier: 'read', args: '[--csv f] [--oauth "A,B"] [--out f]', summary: 'Build grounded Action Plan JSON (all mutations approved=false)' },
  { command: 'runbook', tier: 'read', args: '[--plan f] [--email e] [--name "N"] [--state f] [--json]', summary: 'Compile 2-phase agentic HITL browser/email runbook & sync state.json' },
  { command: 'next', tier: 'read', args: '[--state f] [--json]', summary: 'Pop next pending/prefilled runbook action for an autonomous agent loop' },
  { command: 'mark', tier: 'state', args: '<id> <status> [--note "..."] [--state f] [--json]', summary: 'Record action progress (prefilled/awaiting_approval/submitted/blocked_captcha/done)' },
  { command: 'act', tier: 'human_gated', args: '--plan <plan.json> [--playwright] [--dry-run]', summary: '3-tier human approval gate (Tier 3 requires exact target name; non-TTY exits 2)' },
  { command: 'autopilot', tier: 'human_gated', args: '--domains <a,b> [--dry-run]', summary: 'Human-in-the-loop local browser queue (autoSubmit=false; non-TTY exits 2)' },
  { command: 'playbooks', tier: 'read', args: '[domain] [--json]', summary: 'Query verified Site Playbooks (Passkeys, Deletion, Privacy Email)' },
  { command: 'mentions', tier: 'read', args: '--name "Name" [--urls "..."]', summary: 'OSINT web mentions, Google De-Index & Dark Web Neutralization Kit' },
  { command: 'prompt', tier: 'read', args: '[--track master|roles]', summary: 'Print the interactive 2027 Digital Safety 101 AI Agent Master Prompt' },
  { command: 'brokers', tier: 'read', args: '[--json]', summary: 'List 12 major people-search data brokers with verified portals' },
  { command: 'draft', tier: 'read', args: '--service <n> --email <e> [--json]', summary: 'Generate GDPR Art. 17 / CCPA §1798.105 deletion letter' },
  { command: 'audit-csv', tier: 'read', args: '<file.csv> [--offline] [--json]', summary: 'Zero-knowledge local password reuse & breach check' },
];

async function cmdVersion() {
  const version = getVersion();
  await out({ name: 'disappear-cli', version }, () => console.log(`disappear-cli v${version}`));
}

async function cmdHelp(subEntry = null) {
  const version = getVersion();
  if (subEntry) {
    return out(subEntry, async (c) => {
      const { style } = await import('./tui.js');
      console.log(`${style.bold(`disappear ${c.command}`)} ${c.args}\n  Tier: ${c.tier}\n  ${c.summary}`);
    });
  }
  if (jsonMode) {
    return process.stdout.write(`${JSON.stringify({
      name: 'disappear',
      package: 'disappear-cli',
      version,
      positioning: 'Privacy CLI built for AI agents, operated by humans',
      invariants: ['local-first (opt-in network lookups; --offline enforces zero egress)', '0 dependencies', 'zero raw password leaks', 'non-TTY mutations hard-refuse (exit 2)'],
      commands: MANIFEST,
    }, null, 2)}\n`);
  }
  const { renderCloakBanner, renderCard, style } = await import('./tui.js');
  console.log(renderCloakBanner() + renderCard('Built for AI Agents · Operated by Humans (--json on every command)', MANIFEST.map((c) => {
    const plain = `disappear ${c.command} ${c.args}`;
    const pad = ' '.repeat(Math.max(2, 58 - plain.length));
    return `${style.bold(`disappear ${c.command}`)} ${c.args}${pad}${c.summary}`;
  })));
}

async function cmdDoctor() {
  const { runDoctorAndDevAudit } = await import('../backend/auditors.js');
  await out(await runDoctorAndDevAudit({ live: liveMode && !offlineMode }), async (r) => {
    const { renderCloakBanner, renderCard, badge, style } = await import('./tui.js');
    console.log(renderCloakBanner({ subtitle: 'LOCAL ENVIRONMENT & CONNECTED CLIs DOCTOR' }) + renderCard('Connected Local Data Sources', [
      ...r.tools.map((t) => `${badge(t.status === 'ready' ? 'pass' : 'info', t.status)}  ${style.bold(t.name)}`),
      ...(r.liveGithub ? ['', `${badge('pass', 'GitHub Live')}  @${r.liveGithub.login} · 2FA=${r.liveGithub.twoFactorEnabled} · ${r.liveGithub.publicRepos} public / ${r.liveGithub.privateRepos} private · ${r.liveGithub.sshKeyCount} SSH keys`] : []),
    ]));
  });
}

async function cmdWorkspace() {
  const { auditGoogleWorkspace } = await import('../backend/auditors.js');
  await out(await auditGoogleWorkspace({ live: liveMode && !offlineMode }), async (r) => {
    const { renderCloakBanner, renderCard, badge, style } = await import('./tui.js');
    const summaryLines = r.liveMode
      ? [`OAuth Alerts: ${r.gmail.oauthAlerts.length} · Breach/Signup Notices: ${r.gmail.signupNotices.length}`, `Sensitive Drive Files: ${r.drive.sensitiveFiles.length} · Calendar Events: ${r.calendar.upcomingEvents.length}`]
      : [style.ochre('Live scan skipped (offline default). Run `disappear workspace --live` to query Gmail, Drive & Calendar.')];
    console.log(renderCloakBanner({ subtitle: 'GOOGLE WORKSPACE ONBOARDING · GMAIL, DRIVE & CALENDAR' }) + renderCard('Google Auth Status (100% Optional · Zero-Blocker Fallbacks)', [
      ...['gmail', 'drive', 'calendar'].map((k) => `${badge(r.onboarding[k].status === 'ready' ? 'pass' : 'info', r.onboarding[k].status)}  ${style.bold(k)} — ${r.onboarding[k].requiredScope}`),
      '', ...summaryLines,
    ]));
  });
}

async function cmdAudit() {
  const { auditLocalMachine, runDoctorAndDevAudit } = await import('../backend/auditors.js');
  const allowLive = liveMode && !offlineMode;
  const [local, dev] = await Promise.all([auditLocalMachine({ live: allowLive }), runDoctorAndDevAudit({ live: allowLive })]);
  await out({ local, dev }, async (r) => {
    const { renderCloakBanner, renderCard, renderRiskBar, badge, style } = await import('./tui.js');
    console.log(renderCloakBanner({ subtitle: 'GROUNDED LOCAL & DEVELOPER STACK AUDIT' }) + renderCard(`Local Shield Score: ${renderRiskBar(r.local.score)}`, r.local.checks.map((c) => `${badge(c.status, c.status)}  ${style.bold(c.title)} ${style.dim('— ' + c.detail)}`)));
  });
}

async function cmdScan() {
  if (offlineMode) die('`disappear scan` requires network access to query XposedOrNot; disabled by --offline.', 1, 'offline_mode');
  const email = (positional(1) || flag('email')).trim().toLowerCase();
  if (!EMAIL_RE.test(email)) die('Usage: disappear scan <email> [--json]');
  const [{ enrichServiceInfo, classifySeverity, dedupeBreachesByDomain }, { findPlaybook }] = await Promise.all([import('../backend/directory.js'), import('../backend/playbooks.js')]);
  const map = new Map(), sources = [], errors = [];
  try {
    const resp = await fetch(`https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(email)}`, {
      signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': 'DisappearCLI/2.0', Accept: 'application/json' },
    });
    if (resp.ok) {
      sources.push('XposedOrNot');
      for (const item of (await resp.json())?.ExposedBreaches?.breaches_details || []) {
        const name = String(item.breach || 'Unknown').trim();
        const exposedData = String(item.xposed_data || '').split(/[;,]/).map((s) => s.trim()).filter(Boolean);
        const pb = findPlaybook(item.domain || name);
        const e = enrichServiceInfo(name, item.domain || '');
        const privacyEmail = pb ? (pb.verifiedPrivacyEmail || '') : e.privacyEmail;
        map.set(name.toLowerCase(), { serviceName: name, domain: pb?.domain || e.domain, isComboList: Boolean(e.isComboList), note: e.note || '', breachDate: item.xposed_date || 'Unknown', exposedData, severity: classifySeverity(exposedData), deleteUrl: pb?.deleteUrl || e.deleteUrl, privacyEmail });
      }
    } else if (resp.status === 404) sources.push('XposedOrNot');
    else errors.push(`XposedOrNot returned HTTP ${resp.status}`);
  } catch (err) { errors.push(`XposedOrNot unreachable: ${err.message}`); }

  const degraded = sources.length === 0;
  const breaches = dedupeBreachesByDomain(Array.from(map.values())), actionable = breaches.filter((b) => !b.isComboList);
  await out({ email, scannedAt: new Date().toISOString(), sources, degraded, errors, breachCount: breaches.length, actionableCount: actionable.length, comboListCount: breaches.length - actionable.length, breaches }, (r) => {
    if (r.degraded) console.error(`Warning: All breach sources failed (${r.errors.join('; ')})`);
    console.log(`\nDisappear Breach Scan — ${r.email} (${r.actionableCount} actionable, ${r.comboListCount} compilations)\n`);
    for (const b of r.breaches) console.log(`- [${b.severity.toUpperCase()}] ${b.serviceName} (${b.breachDate}) · ${b.privacyEmail || b.deleteUrl || 'compilation'}`);
  });
  if (degraded) process.exit(1);
}

async function cmdTriageCsv() {
  const filePath = positional(1) || flag('csv');
  if (!filePath) die('Usage: disappear triage-csv <passwords.csv> [--breached a,b] [--json]');
  const csvText = readFileSafe(filePath, 'CSV file');
  const { buildRiskGraph } = await import('../backend/riskGraph.js');
  const breachedDomains = flag('breached').split(',').map((s) => s.trim()).filter(Boolean);
  await out(buildRiskGraph({ csvText, breachedDomains }), (r) => {
    console.log(`\nMinimum-Cut Risk Graph — ${r.summary.headline}\nTotal: ${r.summary.totalAccounts} | Fix Today: ${r.summary.fixTodayCount} | Passkeys: ${r.summary.passkeyUpgradeCount} | Delete: ${r.summary.deleteInsteadCount} | Prune: ${r.summary.pruneNoiseCount}\n`);
    for (const i of r.minimumCutQueue.slice(0, 12)) console.log(`  #${i.rank} [${i.action}] ${i.name} (${i.domain}) · cum. risk cut: ${i.cumulativeRiskReducedPct}%`);
  });
}

async function mapWithConcurrency(items, limit, fn) {
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) { const cur = idx++; await fn(items[cur], cur); }
  });
  await Promise.all(workers);
}

async function cmdAuditCsv() {
  const filePath = positional(1) || flag('csv');
  if (!filePath) die('Usage: disappear audit-csv <passwords.csv> [--offline] [--json]');
  const csvText = readFileSafe(filePath, 'CSV file');
  const [crypto, { parseRfc4180Csv, extractRegistrableDomain }] = await Promise.all([import('node:crypto'), import('../shared/csv.js')]);
  const rows = parseRfc4180Csv(csvText);
  if (rows.length < 2) die('CSV must contain a header row and at least one login.');
  const h = rows[0].map((c) => c.trim().toLowerCase());
  const nameIdx = h.findIndex((c) => c.includes('name') || c.includes('title'));
  const urlIdx = h.findIndex((c) => c.includes('url') || c.includes('website') || c.includes('origin'));
  const passIdx = h.findIndex((c) => c.includes('pass'));
  if (passIdx === -1) die('No password column found in CSV.');
  const groups = new Map();
  let total = 0;
  for (let i = 1; i < rows.length; i += 1) {
    const pw = rows[i][passIdx];
    if (!pw) continue;
    total += 1;
    const hash = crypto.createHash('sha1').update(pw).digest('hex').toUpperCase();
    const rawSite = (nameIdx >= 0 && rows[i][nameIdx]) || (urlIdx >= 0 && extractRegistrableDomain(rows[i][urlIdx])) || `Row #${i}`;
    if (!groups.has(hash)) groups.set(hash, { isWeak: pw.length < 15, pwnCount: 0, sites: [] });
    groups.get(hash).sites.push(rawSite);
  }
  const all = Array.from(groups.values()), toCheck = offlineMode ? [] : Array.from(groups.entries()).slice(0, 40);
  let failedChecks = 0;
  if (toCheck.length) {
    await mapWithConcurrency(toCheck, 8, async ([hash, info]) => {
      try {
        const resp = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
          signal: AbortSignal.timeout(8000),
          headers: { 'Add-Padding': 'true' },
        });
        if (!resp.ok) { failedChecks += 1; return; }
        const suffix = hash.slice(5);
        for (const line of (await resp.text()).split(/\r?\n/)) {
          const [k, c] = line.split(':');
          if (k && k.trim().toUpperCase() === suffix) { info.pwnCount = parseInt(c, 10) || 1; break; }
        }
      } catch { failedChecks += 1; }
    });
  }
  await out({ totalAccounts: total, uniquePasswords: all.length, checkedUnique: toCheck.length, failedChecks, skippedUnique: Math.max(0, all.length - toCheck.length), compromisedClusters: all.filter((g) => g.pwnCount > 0).map((g) => ({ pwnCount: g.pwnCount, sites: g.sites })), reusedClusters: all.filter((g) => g.sites.length > 1).map((g) => ({ count: g.sites.length, sites: g.sites })), weakPasswordGroups: all.filter((g) => g.isWeak).length },
    (r) => console.log(`Accounts: ${r.totalAccounts} | Unique: ${r.uniquePasswords} | Reused: ${r.reusedClusters.length} | Weak (<15): ${r.weakPasswordGroups}`));
}

async function cmdPlan() {
  const [{ auditLocalMachine }, { buildActionPlan }, { GOOGLE_REMOVAL_TOOLS }] = await Promise.all([import('../backend/auditors.js'), import('../backend/executor.js'), import('../backend/mentionsRadar.js')]);
  const csvPath = flag('csv'), oauthFlag = flag('oauth'), outPath = flag('out'), actions = [];
  for (const c of (await auditLocalMachine()).checks) {
    if (c.id === 'ssh_dir_perms' && c.status === 'fail') actions.push({ id: 'fix_ssh_perms', category: 'fix_ssh_perms', target: '~/.ssh', exactAction: 'Tighten ~/.ssh permissions to 0700', irreversible: false });
  }
  if (csvPath) {
    const csvText = readFileSafe(csvPath, 'CSV file');
    const { buildRiskGraph } = await import('../backend/riskGraph.js');
    for (const i of buildRiskGraph({ csvText }).minimumCutQueue.slice(0, 10)) {
      actions.push({ id: `pw_${i.rank}_${i.domain || i.name}`, category: i.action, target: i.name, exactAction: `${i.action.replace(/_/g, ' ')} on ${i.domain || i.name} (cum. risk cut ${i.cumulativeRiskReducedPct}%)`, url: i.targetUrl || '', irreversible: i.action === 'delete_account' });
    }
  }
  for (const app of oauthFlag.split(',').map((s) => s.trim()).filter(Boolean)) {
    actions.push({ id: `oauth_${app.toLowerCase().replace(/[^a-z0-9]/g, '_')}`, category: 'revoke_oauth', target: app, exactAction: `Open Google Connections (?filters=3,4) and revoke OAuth access for "${app}"`, url: 'https://myaccount.google.com/connections?filters=3,4', irreversible: true });
  }
  if (!actions.length) actions.push({ id: 'google_results_about_you', category: 'deindex_google', target: 'Google Results About You', exactAction: 'Enable automatic monitoring & 1-click de-indexing', url: GOOGLE_REMOVAL_TOOLS.resultsAboutYou, irreversible: false });
  const plan = buildActionPlan({ actions });
  if (outPath) {
    const resolved = path.resolve(outPath);
    try {
      if (fs.existsSync(resolved) && fs.lstatSync(resolved).isSymbolicLink()) die(`Refusing to overwrite symlink: ${resolved}`, 1, 'symlink_refused');
      fs.writeFileSync(resolved, `${JSON.stringify(plan, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    } catch (err) { die(`Unable to write plan file (${resolved}): ${err.message}`, 1, 'file_write_error'); }
  }
  await out({ ...plan, planFile: outPath ? path.resolve(outPath) : null }, async (r) => {
    const { renderCloakBanner, renderCard, badge, style } = await import('./tui.js');
    console.log(renderCloakBanner({ subtitle: 'APPROVAL-GATED ACTION PLAN (ZERO AUTO-EXECUTE)' }) + renderCard(`Grounded Plan · ${r.totalActions} Actions (all approved=false)`, r.actions.map((a) => `${style.bold(`#${a.rank}`)} ${a.irreversible ? badge('irreversible', 'Tier 3') : badge('warn', 'Tier 2')}  ${style.bold(a.target)} ${style.dim('— ' + a.exactAction)}`)));
  });
}

async function cmdAct() {
  const planPath = flag('plan');
  if (!planPath) die('Usage: disappear act --plan <plan.json> [--playwright] [--dry-run] [--json]');
  const planObj = readJsonSafe(planPath, 'plan file');
  const { executeActionPlan } = await import('../backend/executor.js');
  const res = await executeActionPlan(planObj, { dryRun: args.includes('--dry-run'), usePlaywright: args.includes('--playwright') });
  if (res.error === 'confirmation_required') { process.stderr.write(`${JSON.stringify({ error: res.error, message: res.message })}\n`); process.exit(2); }
  await out(res, (r) => console.log(`Executed: ${r.executed} | Skipped: ${r.skipped} | Aborted: ${r.aborted} | Dry-Run: ${r.dryRun}`));
}

async function cmdAutopilot() {
  const { buildAutopilotPlan, runAutopilot } = await import('./autopilot.js');
  const csvPath = flag('csv'), domainsFlag = flag('domains'), limit = parseInt(flag('limit', '15'), 10) || 15;
  let plan;
  if (csvPath) {
    const csvText = readFileSafe(csvPath, 'CSV file');
    const { buildRiskGraph } = await import('../backend/riskGraph.js');
    plan = buildAutopilotPlan({ queue: buildRiskGraph({ csvText }).minimumCutQueue, limit });
  } else if (domainsFlag) plan = buildAutopilotPlan({ domains: domainsFlag.split(',').map((s) => s.trim()).filter(Boolean), limit });
  else die('Usage: disappear autopilot (--csv <file> | --domains <a,b>) [--limit 15] [--playwright] [--dry-run] [--json]');
  const res = await runAutopilot(plan, { dryRun: args.includes('--dry-run'), usePlaywright: args.includes('--playwright') });
  if (res.error === 'confirmation_required') { process.stderr.write(`${JSON.stringify({ error: res.error, message: res.message })}\n`); process.exit(2); }
  await out(res, (r) => console.log(`Autopilot Plan: ${r.totalSteps} steps (autoSubmit=${r.autoSubmit})`));
}

async function cmdPlaybooks() {
  const { loadPlaybooks, findPlaybook } = await import('../backend/playbooks.js');
  const domain = positional(1);
  if (domain) {
    const pb = findPlaybook(domain);
    if (!pb) die(`No playbook found for ${domain}`, 1, 'not_found');
    return out({ found: true, playbook: pb }, (r) => console.log(`${r.playbook.name} (${r.playbook.domain}) · ${r.playbook.verifiedPrivacyEmail || r.playbook.removalChannel}`));
  }
  const { schemaVersion, license, sites } = loadPlaybooks();
  await out({ schemaVersion, license, count: sites.length, sites }, (r) => console.log(`Verified Site Playbooks: ${r.count} sites (v${r.schemaVersion})`));
}

async function cmdMentions() {
  const { buildMentionDorks, classifyMentionUrl, DARK_WEB_NEUTRALIZATION_KIT, GOOGLE_REMOVAL_TOOLS } = await import('../backend/mentionsRadar.js');
  const fullName = flag('name'), email = flag('email'), city = flag('city'), company = flag('company'), urlsFlag = flag('urls');
  if (!fullName && !email && !urlsFlag) die('Usage: disappear mentions --name "Name" [--email <e>] [--city <c>] [--urls "https://..."] [--verify] [--json]');
  const verifyContact = args.includes('--verify') && !offlineMode;
  const dorks = buildMentionDorks({ fullName, email, city, company });
  const urls = urlsFlag ? urlsFlag.split(',').map((u) => u.trim()).filter(Boolean) : [];
  const mentions = await Promise.all(urls.slice(0, 20).map((u) => classifyMentionUrl(u, { email, fullName, hasPii: args.includes('--pii'), isDeletedOnSource: args.includes('--deleted'), verifyContact })));
  await out({ dorks, mentions, googleTools: GOOGLE_REMOVAL_TOOLS, darkWebNeutralization: DARK_WEB_NEUTRALIZATION_KIT }, (r) => {
    console.log(`\nWeb Mentions Radar (${r.dorks.length} queries, ${r.mentions.length} URLs classified)\n`);
    for (const d of r.dorks) console.log(`- ${d.title}: ${d.googleUrl}`);
  });
}

async function cmdBrokers() {
  const { DATA_BROKERS } = await import('../backend/directory.js');
  await out({ count: DATA_BROKERS.length, brokers: DATA_BROKERS }, (r) => { for (const b of r.brokers) console.log(`- ${b.serviceName} (${b.domain}) | ${b.deleteUrl} | ${b.privacyEmail || 'portal-only'}`); });
}

async function cmdDraft() {
  const serviceName = flag('service'), email = flag('email').trim().toLowerCase(), framework = flag('framework', 'combined').toLowerCase();
  if (!serviceName || !EMAIL_RE.test(email)) die('Usage: disappear draft --service <name> --email <valid-email> [--framework combined|gdpr|ccpa] [--json]');
  if (!['combined', 'gdpr', 'ccpa'].includes(framework)) die(`Invalid --framework "${framework}". Use combined, gdpr, or ccpa.`);
  const [{ enrichServiceInfo }, { findPlaybook }] = await Promise.all([import('../backend/directory.js'), import('../backend/playbooks.js')]);
  const pb = findPlaybook(serviceName);
  const e = enrichServiceInfo(serviceName, pb?.domain || '');
  const to = pb ? (pb.verifiedPrivacyEmail || '') : e.privacyEmail;
  const deleteUrl = pb?.deleteUrl || e.deleteUrl;
  const cit = framework === 'gdpr'
    ? 'GDPR Article 17(1) (with downstream notification under Article 19) within the statutory 1-month period (Article 12(3))'
    : framework === 'ccpa'
      ? 'CCPA/CPRA §1798.105 (including service-provider propagation under §1798.105(c)) within the statutory 45-day period (§1798.130)'
      : 'GDPR Article 17(1)/19 (1-month statutory period, Art. 12(3)) and CCPA/CPRA §1798.105 (45-day statutory period, §1798.130)';
  const subject = `Formal Data Deletion Request — ${email}`;
  const body = `To the Privacy Team at ${serviceName},\n\nPursuant to ${cit}, please permanently delete all personal data associated with ${email} and confirm in writing.\n\nThank you,\n${email}`;
  const gmailComposeUrl = to ? `https://mail.google.com/mail/?${new URLSearchParams({ view: 'cm', fs: '1', to, su: subject, body }).toString()}` : '';
  await out({ serviceName, email, framework, to, deleteUrl, subject, body, gmailComposeUrl }, (r) => console.log(`To: ${r.to || '(portal-only)'}\nPortal: ${r.deleteUrl}\nSubject: ${r.subject}\n\n${r.body}`));
}

async function cmdPrompt() {
  const track = flag('track', 'master').toLowerCase(), file = track === 'roles' ? 'PROMPTS_BY_ROLE.md' : 'PROMPT.md';
  await out({ track, file, content: fs.readFileSync(path.join(ROOT, file), 'utf8') }, (r) => process.stdout.write(`${r.content}\n`));
}

async function cmdOnboard() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    die('Guided onboarding requires a live terminal TTY. For non-interactive agents, run `disappear help --json` or `disappear doctor --json`.', 2, 'confirmation_required');
  }
  const { runOnboard } = await import('./onboard.js');
  await runOnboard({ offline: offlineMode });
}

async function cmdRunbook() {
  const { compileRunbook, syncRunbookToState, defaultStatePath } = await import('../backend/runbook.js');
  const planPath = flag('plan') || path.join(os.homedir(), '.disappear', 'plan.json');
  const statePath = flag('state') || defaultStatePath();
  const email = flag('email').trim().toLowerCase();
  const fullName = flag('name').trim();
  const framework = flag('framework', 'combined').toLowerCase();
  if (email && !EMAIL_RE.test(email)) die('Invalid --email address.', 1, 'invalid_email');
  if (!['combined', 'gdpr', 'ccpa'].includes(framework)) die(`Invalid --framework "${framework}". Use combined, gdpr, or ccpa.`);
  const planObj = readJsonSafe(planPath, 'plan file');
  const runbook = compileRunbook(planObj, { email, fullName, framework });
  const synced = syncRunbookToState(runbook, statePath);
  await out({ ...runbook, statePath: synced.statePath, summary: synced.summary }, async (r) => {
    const { renderCloakBanner, renderCard, badge, style } = await import('./tui.js');
    console.log(renderCloakBanner({ subtitle: '2-PHASE AGENTIC HITL RUNBOOK (PREP HANDS-FREE · APPROVE TO SUBMIT)' }) + renderCard(`Compiled Runbook · ${r.totalSteps} Steps (state: ${r.statePath})`, r.steps.map((s) => `${style.bold(`#${s.rank}`)} ${badge('info', s.recipeType)}  ${style.bold(s.target)} ${style.dim(`(${s.id})`)}`)));
  });
}

async function cmdNext() {
  const { getNextAction, defaultStatePath } = await import('../backend/runbook.js');
  const statePath = flag('state') || defaultStatePath();
  let res;
  try { res = getNextAction(statePath); } catch (err) { die(err.message, 1, 'state_error'); }
  await out(res, async (r) => {
    const { renderCard, badge, style } = await import('./tui.js');
    if (r.done || !r.next) {
      console.log(renderCard('Agent Loop · Queue Complete', [`All ${r.summary.total} items processed (submitted=${r.summary.submitted}, done=${r.summary.done}, skipped=${r.summary.skipped}, blocked=${r.summary.blocked}).`]));
      return;
    }
    const n = r.next;
    console.log(renderCard(`Next Action [${n.status.toUpperCase()}] · ${n.target} (${n.id})`, [
      `${badge('info', n.recipeType)}  ${n.irreversible ? badge('irreversible', 'Tier 3') : badge('warn', 'Tier 2')}  ${style.dim(`remaining: ${r.remaining}`)}`,
      ...(n.url ? [`URL: ${n.url}`] : []),
      ...(n.privacyEmail ? [`Verified Email: ${n.privacyEmail}`] : []),
      '',
      style.bold('Phase A · Hands-Free Prep:'),
      ...n.prepSteps.map((s) => `  • ${s}`),
      '',
      style.bold('Phase B · Human Approval Gate:'),
      `  ${n.approvalPrompt}`,
    ]));
  });
}

async function cmdMark() {
  const { markActionStatus, defaultStatePath } = await import('../backend/runbook.js');
  const id = positional(1), status = positional(2), note = flag('note'), statePath = flag('state') || defaultStatePath();
  if (!id || !status) die('Usage: disappear mark <id> <pending|prefilled|awaiting_approval|submitted|blocked_captcha|blocked_auth|skipped|done> [--note "..."] [--state <state.json>] [--json]');
  let res;
  try { res = markActionStatus(statePath, id, status, { note }); } catch (err) { die(err.message, 1, 'state_error'); }
  await out(res, (r) => console.log(`Marked ${r.updated.id} → ${r.updated.status}${r.updated.followUpBy ? ` (statutory follow-up by ${r.updated.followUpBy})` : ''}`));
}

const ROUTES = {
  onboard: cmdOnboard,
  start: cmdOnboard,
  doctor: cmdDoctor, workspace: cmdWorkspace, audit: cmdAudit, scan: cmdScan,
  'triage-csv': cmdTriageCsv, 'audit-csv': cmdAuditCsv, plan: cmdPlan,
  runbook: cmdRunbook, next: cmdNext, mark: cmdMark,
  act: cmdAct, autopilot: cmdAutopilot, playbooks: cmdPlaybooks, mentions: cmdMentions,
  brokers: cmdBrokers, draft: cmdDraft, prompt: cmdPrompt,
  help: () => cmdHelp(), '-h': () => cmdHelp(), '--help': () => cmdHelp(),
  '-v': cmdVersion, '--version': cmdVersion, version: cmdVersion,
};

if (rawCmd && rawCmd !== 'help' && rawCmd !== '-h' && rawCmd !== '--help' && args.slice(1).some((a) => a === '--help' || a === '-h')) {
  const entry = MANIFEST.find((c) => c.command === rawCmd);
  if (entry) { await cmdHelp(entry); process.exit(0); }
}

if (rawCmd && !ROUTES[rawCmd]) {
  die(`Unknown command "${rawCmd}". Run \`disappear help --json\` to see available commands.`, 1, 'unknown_command');
}

// Bare `disappear` in an interactive human terminal launches guided onboarding
if (!rawCmd && !jsonMode && process.stdin.isTTY && process.stdout.isTTY) {
  await cmdOnboard();
} else {
  await ROUTES[command]();
}
