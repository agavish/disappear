import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as defaultInput, stdout as defaultOutput } from 'node:process';
import { openBrowser, sanitizeExternalUrl, stripAnsi } from '../shared/csv.js';
import { badge, style, renderCard } from '../cli/tui.js';

const IRREVERSIBLE = new Set(['delete_account', 'revoke_oauth', 'revoke_token', 'delete_file', 'wipe_local']);

export function buildActionPlan({ actions = [] } = {}) {
  const normalized = (actions || []).map((a, idx) => {
    const category = String(a.category || 'manual_review');
    // Tier-3 categories can NEVER be downgraded by an untrusted plan.json setting irreversible=false
    const irreversible = Boolean(a.irreversible) || IRREVERSIBLE.has(category);
    return {
      id: stripAnsi(a.id || `act_${idx + 1}`),
      rank: idx + 1,
      tier: irreversible ? 3 : 2,
      category,
      target: stripAnsi(a.target || 'Unknown Target'),
      exactAction: stripAnsi(a.exactAction || 'Review and confirm manually'),
      impact: stripAnsi(a.impact || (irreversible ? 'Irreversible — cannot be undone automatically.' : 'Reversible state change.')),
      url: a.url ? sanitizeExternalUrl(a.url) : '',
      reversible: !irreversible,
      irreversible,
      humanApprovalRequired: true,
      approved: false,
    };
  });
  return {
    schemaVersion: '1.0.0',
    createdAt: new Date().toISOString(),
    approvalPolicy: 'three_tier_risk_scaled_human_confirmation',
    autoExecute: false,
    totalActions: normalized.length,
    actions: normalized,
  };
}

function appendAuditLog(e) {
  try {
    const dir = path.join(os.homedir(), '.disappear');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (fs.lstatSync(dir).isSymbolicLink()) return;
    const logPath = path.join(dir, 'audit.log');
    const flags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_APPEND | (fs.constants.O_NOFOLLOW || 0);
    const fd = fs.openSync(logPath, flags, 0o600);
    try {
      const line = `${JSON.stringify({ ts: new Date().toISOString(), id: e.id, tier: e.tier, category: e.category, target: e.target, decision: e.decision })}\n`;
      fs.writeSync(fd, line);
    } finally {
      fs.closeSync(fd);
    }
  } catch { /* read-only home or symlink refusal */ }
}

/** Declarative local remediation only — never executes arbitrary commands from plan.json. */
function runDeclarativeLocalFix(category) {
  if (category !== 'fix_ssh_perms') return { ok: false, reason: `Unsupported local remediation category: ${category}` };
  if (process.platform === 'win32') return { ok: false, reason: 'POSIX chmod 0700 is not applicable on Windows.' };
  const sshDir = path.join(os.homedir(), '.ssh');
  try {
    const st = fs.lstatSync(sshDir);
    if (st.isSymbolicLink() || !st.isDirectory()) return { ok: false, reason: 'Refusing to chmod symlink or non-directory ~/.ssh' };
    fs.chmodSync(sshDir, 0o700);
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

export async function executeActionPlan(
  plan,
  {
    dryRun = false,
    usePlaywright = false,
    isInteractiveTty = Boolean(process.stdin.isTTY && process.stdout.isTTY),
    input = defaultInput,
    output = defaultOutput,
  } = {}
) {
  const validated = buildActionPlan({ actions: plan?.actions || [] });
  if (dryRun) return { ...validated, dryRun: true, executed: 0, skipped: 0, aborted: false };
  if (!isInteractiveTty) {
    return {
      ...validated,
      error: 'confirmation_required',
      message: 'Refusing to execute mutations without an interactive human TTY. Run `disappear act --plan <plan.json>` in an interactive terminal or pass `--dry-run --json` to preview.',
      dryRun: false,
      executed: 0,
      skipped: 0,
      aborted: true,
    };
  }

  let browser = null, page = null;
  if (usePlaywright) {
    try {
      const pw = await import('playwright');
      browser = await pw.chromium.launch({ headless: false });
      page = await (await browser.newContext()).newPage();
    } catch { console.error('Playwright not installed — opening links in default browser.'); }
  }

  const rl = readline.createInterface({ input, output });
  let executed = 0, skipped = 0, aborted = false;
  try {
    console.log(renderCard(`Approval-Gated Executor (${validated.totalActions} actions · Default = Skip)`, [
      `${badge('safe', 'Tier 2')} Reversible actions require explicit ${style.bold('y')} (Enter skips).`,
      `${badge('irreversible', 'Tier 3')} Irreversible actions require typing the ${style.bold('exact target name')}.`,
    ]));
    for (const act of validated.actions) {
      const target = stripAnsi(act.target);
      const exactAction = stripAnsi(act.exactAction);
      const impact = stripAnsi(act.impact);
      console.log(`  ${style.bold(`[${act.rank}/${validated.totalActions}] ${target}`)}  ${act.irreversible ? badge('irreversible', 'Tier 3 · Irreversible') : badge('warn', 'Tier 2 · Reversible')}`);
      console.log(`  ${style.dim('Action:')}  ${exactAction}\n  ${style.dim('Impact:')}  ${impact}`);
      if (act.url) console.log(`  ${style.dim('URL:')}     ${act.url}`);
      if (act.category === 'fix_ssh_perms') console.log(`  ${style.dim('Local:')}   chmod 0700 ~/.ssh (native, symlink-safe)`);

      let ans = '';
      try {
        ans = (await rl.question(act.irreversible ? `  Type "${target}" to approve, [Enter] to skip, or [q] to abort: ` : '  Approve? [y] Yes / [Enter] Skip / [q] Abort all: ')).trim();
      } catch {
        aborted = true;
        appendAuditLog({ ...act, decision: 'aborted' });
        break;
      }
      if (ans.toLowerCase() === 'q') { aborted = true; appendAuditLog({ ...act, decision: 'aborted' }); break; }
      const ok = act.irreversible ? ans.toLowerCase() === target.toLowerCase() : /^(y|yes)$/i.test(ans);
      if (!ok) { skipped += 1; appendAuditLog({ ...act, decision: 'skipped' }); console.log(`  ${style.muted('→ Skipped.')}\n`); continue; }

      act.approved = true;
      if (act.category === 'fix_ssh_perms') {
        const res = runDeclarativeLocalFix(act.category);
        console.log(res.ok ? `  ${style.pineBold('✓ Local fix applied.')}\n` : `  ${style.crimsonBold(`! Blocked/Failed: ${res.reason}`)}\n`);
        appendAuditLog({ ...act, decision: res.ok ? 'executed_local' : 'failed_local' });
        if (res.ok) executed += 1;
        continue;
      }
      if (act.url) {
        if (page) await page.goto(act.url, { waitUntil: 'domcontentloaded' }).catch(() => {});
        else openBrowser(act.url);
        await rl.question('  Sign in / confirm in browser, then press [Enter] for next: ');
        appendAuditLog({ ...act, decision: 'executed_browser_handoff' });
        executed += 1;
      }
    }
  } finally {
    rl.close();
    if (browser) await browser.close().catch(() => {});
  }
  return { ...validated, dryRun: false, executed, skipped, aborted };
}
