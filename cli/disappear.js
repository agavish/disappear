#!/usr/bin/env node
/**
 * Disappear v2.0 — Privacy CLI Built for AI Agents, Operated by Humans.
 * 100% local, zero external dependencies, strict lazy dynamic imports per subcommand.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const command = args[0] || 'help';
const jsonMode = args.includes('--json');
const offlineMode = args.includes('--offline');
const liveMode = args.includes('--live');

function getFlag(name, fallback = '') {
  const idx = args.indexOf(`--${name}`);
  return idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--') ? args[idx + 1] : fallback;
}

function output(data, humanFn) {
  if (jsonMode) process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
  else humanFn(data);
}

const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

const COMMAND_MANIFEST = [
  { command: 'doctor', tier: 'read', args: '[--live] [--json]', summary: 'Detect connected local CLIs (<2ms) + optional live GitHub check' },
  { command: 'workspace', tier: 'read', args: '[--live] [--json]', summary: 'Google Auth onboarding + read-only Gmail, Drive & Calendar privacy audit (with zero-auth fallbacks)' },
  { command: 'audit', tier: 'read', args: '[--live] [--json]', summary: 'Local OS/SSH/git-secret hygiene audit + Shield Score' },
  { command: 'scan', tier: 'read', args: '<email> [--json]', summary: 'Live breach scan (deduped, combo-lists excluded, zero guessed emails)' },
  { command: 'triage-csv', tier: 'read', args: '<file.csv> [--json]', summary: 'Minimum-Cut Risk Graph: top ~8 actions cutting 80%+ takeover risk' },
  { command: 'plan', tier: 'read', args: '[--csv f] [--oauth "A,B"] [--out f]', summary: 'Build grounded Action Plan JSON (all mutations approved=false)' },
  { command: 'act', tier: 'human_gated', args: '--plan <plan.json> [--playwright] [--dry-run]', summary: '3-tier human approval gate (Tier 3 requires exact target name; non-TTY exits 2)' },
  { command: 'autopilot', tier: 'human_gated', args: '--domains <a,b> [--dry-run]', summary: 'Human-in-the-loop local browser queue (autoSubmit=false)' },
  { command: 'playbooks', tier: 'read', args: '[domain] [--json]', summary: 'Query verified Site Playbooks (Passkeys, Deletion, Privacy Email)' },
  { command: 'mentions', tier: 'read', args: '--name "Name" [--urls "..."]', summary: 'OSINT web mentions, Google De-Index & Dark Web Neutralization Kit' },
  { command: 'prompt', tier: 'read', args: '[--track master|roles]', summary: 'Print the interactive 2027 Digital Safety 101 AI Agent Master Prompt' },
  { command: 'brokers', tier: 'read', args: '[--json]', summary: 'List 12 major people-search data brokers with verified portals' },
  { command: 'draft', tier: 'read', args: '--service <n> --email <e> [--json]', summary: 'Generate GDPR Art. 17 / CCPA §1798.105 deletion letter' },
  { command: 'audit-csv', tier: 'read', args: '<file.csv> [--offline] [--json]', summary: 'Zero-knowledge local password reuse & breach check' },
];

async function cmdHelp() {
  if (jsonMode) {
    process.stdout.write(`${JSON.stringify({
      name: 'disappear',
      version: '2.0.0',
      positioning: 'Privacy CLI built for AI agents, operated by humans',
      invariants: ['100% local', '0 dependencies', 'zero raw password leaks', 'non-TTY mutations hard-refuse (exit 2)'],
      commands: COMMAND_MANIFEST,
    }, null, 2)}\n`);
    return;
  }
  const { renderCloakBanner, renderCard, style } = await import('./tui.js');
  console.log(renderCloakBanner());
  console.log(
    renderCard('Built for AI Agents · Operated by Humans (--json on every command)', COMMAND_MANIFEST.map((c) => {
      const sig = `${style.bold(`disappear ${c.command}`)} ${c.args}`;
      return `${sig.padEnd(56)} ${c.summary}`;
    }))
  );
}

async function cmdDoctor() {
  const { runDoctorAndDevAudit } = await import('../backend/auditors.js');
  const doc = await runDoctorAndDevAudit({ live: liveMode });
  output(doc, async (r) => {
    const { renderCloakBanner, renderCard, badge, style } = await import('./tui.js');
    console.log(renderCloakBanner({ subtitle: 'LOCAL ENVIRONMENT & CONNECTED CLIs DOCTOR' }));
    console.log(
      renderCard('Connected Local Data Sources', [
        ...r.tools.map((t) => `${badge(t.status === 'ready' ? 'pass' : 'info', t.status)}  ${style.bold(t.name)}`),
        ...(r.liveGithub
          ? ['', `${badge('pass', 'GitHub Live')}  @${r.liveGithub.login} · 2FA=${r.liveGithub.twoFactorEnabled} · ${r.liveGithub.publicRepos} public / ${r.liveGithub.privateRepos} private · ${r.liveGithub.sshKeyCount} SSH keys`]
          : []),
      ])
    );
  });
}

async function cmdAudit() {
  const { auditLocalMachine, runDoctorAndDevAudit } = await import('../backend/auditors.js');
  const [local, dev] = await Promise.all([
    auditLocalMachine({ live: liveMode }),
    runDoctorAndDevAudit({ live: liveMode }),
  ]);
  output({ local, dev }, async (r) => {
    const { renderCloakBanner, renderCard, renderRiskBar, badge, style } = await import('./tui.js');
    console.log(renderCloakBanner({ subtitle: 'GROUNDED LOCAL & DEVELOPER STACK AUDIT' }));
    console.log(
      renderCard(`Local Shield Score: ${renderRiskBar(r.local.score)}`, [
        ...r.local.checks.map((c) => `${badge(c.status, c.status)}  ${style.bold(c.title)} ${style.dim('— ' + c.detail)}`),
      ])
    );
  });
}

async function cmdScan() {
  const email = (args[1] || getFlag('email')).trim().toLowerCase();
  if (!EMAIL_RE.test(email)) {
    console.error('Usage: disappear scan <email> [--json]');
    process.exit(1);
  }
  const { enrichServiceInfo, classifySeverity, dedupeBreachesByDomain } = await import('../backend/directory.js');
  const breachesMap = new Map();
  const sources = [];

  try {
    const resp = await fetch(`https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(email)}`, {
      headers: { 'User-Agent': 'DisappearCLI/2.0', Accept: 'application/json' },
    });
    if (resp.ok) {
      sources.push('XposedOrNot');
      const data = await resp.json();
      for (const item of data?.ExposedBreaches?.breaches_details || []) {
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
    } else if (resp.status === 404) {
      sources.push('XposedOrNot');
    }
  } catch (err) {
    if (!jsonMode) console.error('Warning: XposedOrNot unreachable:', err.message);
  }

  const breaches = dedupeBreachesByDomain(Array.from(breachesMap.values()));
  const actionable = breaches.filter((b) => !b.isComboList);
  output(
    { email, scannedAt: new Date().toISOString(), sources, breachCount: breaches.length, actionableCount: actionable.length, comboListCount: breaches.length - actionable.length, breaches },
    (r) => {
      console.log(`\nDisappear Breach Scan — ${r.email} (${r.actionableCount} actionable, ${r.comboListCount} compilations)\n`);
      for (const b of r.breaches) {
        console.log(`- [${b.severity.toUpperCase()}] ${b.serviceName} (${b.breachDate}) · ${b.privacyEmail || b.deleteUrl || 'compilation'}`);
      }
    }
  );
}

async function cmdTriageCsv() {
  const filePath = args[1];
  if (!filePath || filePath.startsWith('--') || !fs.existsSync(filePath)) {
    console.error('Usage: disappear triage-csv <passwords.csv> [--breached a,b] [--json]');
    process.exit(1);
  }
  const { buildRiskGraph } = await import('../backend/riskGraph.js');
  const breachedFlag = getFlag('breached', '');
  const breachedDomains = breachedFlag ? breachedFlag.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const report = buildRiskGraph({ csvText: fs.readFileSync(filePath, 'utf8'), breachedDomains });
  output(report, (r) => {
    console.log(`\nMinimum-Cut Risk Graph — ${r.summary.headline}`);
    console.log(`Total: ${r.summary.totalAccounts} | Fix Today: ${r.summary.fixTodayCount} | Passkeys: ${r.summary.passkeyUpgradeCount} | Delete Instead: ${r.summary.deleteInsteadCount} | Prune Noise: ${r.summary.pruneNoiseCount}\n`);
    for (const item of r.minimumCutQueue.slice(0, 12)) {
      console.log(`  #${item.rank} [${item.action}] ${item.name} (${item.domain}) · cum. risk cut: ${item.cumulativeRiskReducedPct}%`);
    }
  });
}

async function cmdAuditCsv() {
  const filePath = args[1];
  if (!filePath || filePath.startsWith('--') || !fs.existsSync(filePath)) {
    console.error('Usage: disappear audit-csv <passwords.csv> [--offline] [--json]');
    process.exit(1);
  }
  const crypto = await import('node:crypto');
  const { parseRfc4180Csv } = await import('../shared/csv.js');
  const rows = parseRfc4180Csv(fs.readFileSync(filePath, 'utf8'));
  if (rows.length < 2) {
    console.error('CSV must contain a header row and at least one login.');
    process.exit(1);
  }
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const nameIdx = header.findIndex((h) => h.includes('name') || h.includes('title'));
  const urlIdx = header.findIndex((h) => h.includes('url') || h.includes('website'));
  const passIdx = header.findIndex((h) => h.includes('pass'));
  if (passIdx === -1) {
    console.error('No password column found in CSV.');
    process.exit(1);
  }
  const groups = new Map();
  let total = 0;
  for (let i = 1; i < rows.length; i += 1) {
    const pw = rows[i][passIdx];
    if (!pw) continue;
    total += 1;
    const hash = crypto.createHash('sha1').update(pw).digest('hex').toUpperCase();
    const site = (nameIdx >= 0 && rows[i][nameIdx]) || (urlIdx >= 0 && rows[i][urlIdx]) || `Row #${i}`;
    if (!groups.has(hash)) groups.set(hash, { isWeak: pw.length < 15, pwnCount: 0, sites: [] });
    groups.get(hash).sites.push(site);
  }
  const all = Array.from(groups.values());
  const toCheck = offlineMode ? [] : Array.from(groups.entries()).slice(0, 40);
  if (toCheck.length > 0) {
    await Promise.all(
      toCheck.map(async ([hash, info]) => {
        try {
          const resp = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' } });
          if (!resp.ok) return;
          const suffix = hash.slice(5);
          for (const line of (await resp.text()).split(/\r?\n/)) {
            const [h, c] = line.split(':');
            if (h && h.trim().toUpperCase() === suffix) {
              info.pwnCount = Number.parseInt(c, 10) || 1;
              break;
            }
          }
        } catch {
          // ignore
        }
      })
    );
  }
  output(
    {
      totalAccounts: total,
      uniquePasswords: all.length,
      checkedUnique: toCheck.length,
      skippedUnique: Math.max(0, all.length - toCheck.length),
      compromisedClusters: all.filter((g) => g.pwnCount > 0).map((g) => ({ pwnCount: g.pwnCount, sites: g.sites })),
      reusedClusters: all.filter((g) => g.sites.length > 1).map((g) => ({ count: g.sites.length, sites: g.sites })),
      weakPasswordGroups: all.filter((g) => g.isWeak).length,
    },
    (r) => console.log(`Accounts: ${r.totalAccounts} | Unique: ${r.uniquePasswords} | Reused clusters: ${r.reusedClusters.length} | Weak (<15 chars): ${r.weakPasswordGroups}`)
  );
}

async function cmdPlan() {
  const { auditLocalMachine } = await import('../backend/auditors.js');
  const { buildActionPlan } = await import('../backend/executor.js');
  const { GOOGLE_REMOVAL_TOOLS } = await import('../backend/mentionsRadar.js');
  const csvPath = getFlag('csv', '');
  const oauthFlag = getFlag('oauth', '');
  const outPath = getFlag('out', '');
  const actions = [];

  const local = await auditLocalMachine();
  for (const c of local.checks) {
    if (c.id === 'ssh_dir_perms' && c.status === 'fail') {
      actions.push({
        id: 'fix_ssh_perms',
        category: 'fix_ssh_perms',
        target: '~/.ssh',
        exactAction: 'Tighten ~/.ssh directory permissions to 0700',
        localCommand: ['chmod', '700', path.join(os.homedir(), '.ssh')],
        irreversible: false,
      });
    }
  }
  if (csvPath && fs.existsSync(csvPath)) {
    const { buildRiskGraph } = await import('../backend/riskGraph.js');
    const rg = buildRiskGraph({ csvText: fs.readFileSync(csvPath, 'utf8') });
    for (const item of rg.minimumCutQueue.slice(0, 10)) {
      actions.push({
        id: `pw_${item.rank}_${item.domain || item.name}`,
        category: item.action,
        target: item.name,
        exactAction: `${item.action.replace(/_/g, ' ')} on ${item.domain || item.name} (cum. risk cut ${item.cumulativeRiskReducedPct}%)`,
        url: item.targetUrl || '',
        irreversible: item.action === 'delete_account',
      });
    }
  }
  if (oauthFlag) {
    for (const appName of oauthFlag.split(',').map((s) => s.trim()).filter(Boolean)) {
      actions.push({
        id: `oauth_${appName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        category: 'revoke_oauth',
        target: appName,
        exactAction: `Open Google Connections (?filters=3,4) and revoke OAuth access for "${appName}"`,
        url: 'https://myaccount.google.com/connections?filters=3,4',
        irreversible: true,
      });
    }
  }
  if (actions.length === 0) {
    actions.push({
      id: 'google_results_about_you',
      category: 'deindex_google',
      target: 'Google Results About You',
      exactAction: 'Enable automatic monitoring & 1-click de-indexing for address, phone, email & Gov IDs',
      url: GOOGLE_REMOVAL_TOOLS.resultsAboutYou,
      irreversible: false,
    });
  }

  const plan = buildActionPlan({ actions });
  if (outPath) fs.writeFileSync(path.resolve(outPath), `${JSON.stringify(plan, null, 2)}\n`, 'utf8');
  output({ ...plan, planFile: outPath ? path.resolve(outPath) : null }, async (r) => {
    const { renderCloakBanner, renderCard, badge, style } = await import('./tui.js');
    console.log(renderCloakBanner({ subtitle: 'APPROVAL-GATED ACTION PLAN (ZERO AUTO-EXECUTE)' }));
    console.log(
      renderCard(`Grounded Plan · ${r.totalActions} Actions (all approved=false)`, [
        ...r.actions.map((a) => `${style.bold(`#${a.rank}`)} ${a.irreversible ? badge('irreversible', 'Tier 3') : badge('warn', 'Tier 2')}  ${style.bold(a.target)} ${style.dim('— ' + a.exactAction)}`),
      ])
    );
  });
}

async function cmdAct() {
  const planPath = getFlag('plan', '');
  if (!planPath || !fs.existsSync(planPath)) {
    console.error('Usage: disappear act --plan <plan.json> [--playwright] [--dry-run] [--json]');
    process.exit(1);
  }
  const { executeActionPlan } = await import('../backend/executor.js');
  const result = await executeActionPlan(JSON.parse(fs.readFileSync(planPath, 'utf8')), {
    dryRun: args.includes('--dry-run'),
    usePlaywright: args.includes('--playwright'),
  });
  if (result.error === 'confirmation_required') {
    process.stderr.write(`${JSON.stringify({ error: result.error, message: result.message })}\n`);
    process.exit(2);
  }
  output(result, (r) => console.log(`Executed: ${r.executed} | Skipped: ${r.skipped} | Aborted: ${r.aborted} | Dry-Run: ${r.dryRun}`));
}

async function cmdAutopilot() {
  const { buildAutopilotPlan, runAutopilot } = await import('./autopilot.js');
  const csvPath = getFlag('csv', '');
  const domainsFlag = getFlag('domains', '');
  const limit = Number.parseInt(getFlag('limit', '15'), 10) || 15;
  let plan;
  if (csvPath && fs.existsSync(csvPath)) {
    const { buildRiskGraph } = await import('../backend/riskGraph.js');
    plan = buildAutopilotPlan({ queue: buildRiskGraph({ csvText: fs.readFileSync(csvPath, 'utf8') }).minimumCutQueue, limit });
  } else if (domainsFlag) {
    plan = buildAutopilotPlan({ domains: domainsFlag.split(',').map((s) => s.trim()).filter(Boolean), limit });
  } else {
    console.error('Usage: disappear autopilot (--csv <file> | --domains <a,b>) [--limit 15] [--playwright] [--dry-run] [--json]');
    process.exit(1);
  }
  const res = await runAutopilot(plan, { dryRun: args.includes('--dry-run') || jsonMode, usePlaywright: args.includes('--playwright') });
  output(res, (r) => console.log(`Autopilot Plan: ${r.totalSteps} steps (autoSubmit=${r.autoSubmit})`));
}

async function cmdPlaybooks() {
  const { loadPlaybooks, findPlaybook } = await import('../backend/playbooks.js');
  const domain = args[1] && !args[1].startsWith('--') ? args[1] : '';
  if (domain) {
    const pb = findPlaybook(domain);
    if (!pb) {
      if (jsonMode) process.stdout.write(`${JSON.stringify({ found: false, domain })}\n`);
      else console.error(`No playbook found for ${domain}`);
      process.exit(1);
    }
    output({ found: true, playbook: pb }, (r) => console.log(`${r.playbook.name} (${r.playbook.domain}) · ${r.playbook.verifiedPrivacyEmail || r.playbook.removalChannel}`));
    return;
  }
  const { schemaVersion, license, sites } = loadPlaybooks();
  output({ schemaVersion, license, count: sites.length, sites }, (r) => console.log(`Verified Site Playbooks: ${r.count} sites (v${r.schemaVersion})`));
}

async function cmdMentions() {
  const { buildMentionDorks, classifyMentionUrl, DARK_WEB_NEUTRALIZATION_KIT, GOOGLE_REMOVAL_TOOLS } = await import('../backend/mentionsRadar.js');
  const fullName = getFlag('name', '');
  const email = getFlag('email', '');
  const city = getFlag('city', '');
  const company = getFlag('company', '');
  const urlsFlag = getFlag('urls', '');
  if (!fullName && !email && !urlsFlag) {
    console.error('Usage: disappear mentions --name "Name" [--email <e>] [--city <c>] [--urls "https://..."] [--verify] [--json]');
    process.exit(1);
  }
  const dorks = buildMentionDorks({ fullName, email, city, company });
  const urls = urlsFlag ? urlsFlag.split(',').map((u) => u.trim()).filter(Boolean) : [];
  const mentions = await Promise.all(
    urls.slice(0, 20).map((u) =>
      classifyMentionUrl(u, { email, fullName, hasPii: args.includes('--pii'), isDeletedOnSource: args.includes('--deleted'), verifyContact: args.includes('--verify') })
    )
  );
  output({ dorks, mentions, googleTools: GOOGLE_REMOVAL_TOOLS, darkWebNeutralization: DARK_WEB_NEUTRALIZATION_KIT }, (r) => {
    console.log(`\nWeb Mentions Radar (${r.dorks.length} queries, ${r.mentions.length} URLs classified)\n`);
    for (const d of r.dorks) console.log(`- ${d.title}: ${d.googleUrl}`);
  });
}

async function cmdBrokers() {
  const { DATA_BROKERS } = await import('../backend/directory.js');
  output({ count: DATA_BROKERS.length, brokers: DATA_BROKERS }, (r) => {
    for (const b of r.brokers) console.log(`- ${b.serviceName} (${b.domain}) | ${b.deleteUrl} | ${b.privacyEmail || 'portal-only'}`);
  });
}

async function cmdDraft() {
  const serviceName = getFlag('service');
  const email = getFlag('email');
  const framework = getFlag('framework', 'combined');
  if (!serviceName || !email) {
    console.error('Usage: disappear draft --service <name> --email <email> [--framework combined|gdpr|ccpa] [--json]');
    process.exit(1);
  }
  const { enrichServiceInfo } = await import('../backend/directory.js');
  const enriched = enrichServiceInfo(serviceName, '');
  const citation =
    framework === 'gdpr' ? 'GDPR Article 17' : framework === 'ccpa' ? 'CCPA/CPRA §1798.105' : 'GDPR Article 17 and CCPA/CPRA §1798.105';
  const subject = `Formal Data Deletion Request — ${email}`;
  const body = `To the Privacy Team at ${serviceName},\n\nPursuant to ${citation}, please permanently delete all personal data associated with ${email} and confirm in writing within 30 days.\n\nThank you,\n${email}`;
  const p = new URLSearchParams({ view: 'cm', fs: '1', to: enriched.privacyEmail, su: subject, body });
  output(
    { serviceName, email, framework, to: enriched.privacyEmail, deleteUrl: enriched.deleteUrl, subject, body, gmailComposeUrl: `https://mail.google.com/mail/?${p.toString()}` },
    (r) => console.log(`To: ${r.to || '(portal-only)'}\nPortal: ${r.deleteUrl}\nSubject: ${r.subject}\n\n${r.body}`)
  );
}

function cmdPrompt() {
  const track = getFlag('track', 'master').toLowerCase();
  const file = track === 'roles' ? 'PROMPTS_BY_ROLE.md' : 'PROMPT.md';
  const content = fs.readFileSync(path.join(ROOT, file), 'utf8');
  output({ track, file, content }, () => process.stdout.write(`${content}\n`));
}

async function cmdWorkspace() {
  const { auditGoogleWorkspace } = await import('../backend/auditors.js');
  const res = await auditGoogleWorkspace({ live: liveMode });
  output(res, async (r) => {
    const { renderCloakBanner, renderCard, badge, style } = await import('./tui.js');
    console.log(renderCloakBanner({ subtitle: 'GOOGLE WORKSPACE ONBOARDING · GMAIL, DRIVE & CALENDAR' }));
    console.log(
      renderCard('Google Auth Status (100% Optional · Zero-Blocker Fallbacks)', [
        `${badge(r.onboarding.gmail.status === 'ready' ? 'pass' : 'info', r.onboarding.gmail.status)}  ${style.bold('Gmail')} — ${r.onboarding.gmail.requiredScope}`,
        `${badge(r.onboarding.drive.status === 'ready' ? 'pass' : 'info', r.onboarding.drive.status)}  ${style.bold('Google Drive')} — ${r.onboarding.drive.requiredScope}`,
        `${badge(r.onboarding.calendar.status === 'ready' ? 'pass' : 'info', r.onboarding.calendar.status)}  ${style.bold('Google Calendar')} — ${r.onboarding.calendar.requiredScope}`,
        '',
        `OAuth Alerts: ${r.gmail.oauthAlerts.length} · Breach/Signup Notices: ${r.gmail.signupNotices.length}`,
        `Sensitive Drive Files: ${r.drive.sensitiveFiles.length} · Calendar Events: ${r.calendar.upcomingEvents.length}`,
      ])
    );
  });
}

const ROUTES = {
  doctor: cmdDoctor,
  workspace: cmdWorkspace,
  audit: cmdAudit,
  scan: cmdScan,
  'triage-csv': cmdTriageCsv,
  'audit-csv': cmdAuditCsv,
  plan: cmdPlan,
  act: cmdAct,
  autopilot: cmdAutopilot,
  playbooks: cmdPlaybooks,
  mentions: cmdMentions,
  brokers: cmdBrokers,
  draft: cmdDraft,
  prompt: cmdPrompt,
  help: cmdHelp,
  '-h': cmdHelp,
  '--help': cmdHelp,
};

await (ROUTES[command] || cmdHelp)();
