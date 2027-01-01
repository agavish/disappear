import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { execFile, execFileSync } from 'node:child_process';
import { sanitizeExternalUrl } from '../shared/csv.js';
import { badge, style, renderCard } from '../cli/tui.js';

const IRREVERSIBLE = new Set(['delete_account', 'revoke_oauth', 'revoke_token', 'delete_file', 'wipe_local']);
const ALLOWED_CMDS = new Set(['chmod']);

export function buildActionPlan({ actions = [] } = {}) {
  const normalized = (actions || []).map((a, idx) => {
    const category = String(a.category || 'manual_review');
    const irreversible = Boolean(a.irreversible ?? IRREVERSIBLE.has(category));
    return {
      id: a.id || `act_${idx + 1}`, rank: idx + 1, tier: irreversible ? 3 : 2, category,
      target: String(a.target || 'Unknown Target'),
      exactAction: String(a.exactAction || 'Review and confirm manually'),
      impact: String(a.impact || (irreversible ? 'Irreversible — cannot be undone automatically.' : 'Reversible state change.')),
      url: a.url ? sanitizeExternalUrl(a.url) : '',
      localCommand: Array.isArray(a.localCommand) ? a.localCommand : null,
      reversible: !irreversible, irreversible, humanApprovalRequired: true, approved: false,
    };
  });
  return { schemaVersion: '1.0.0', createdAt: new Date().toISOString(), approvalPolicy: 'three_tier_risk_scaled_human_confirmation', autoExecute: false, totalActions: normalized.length, actions: normalized };
}

function appendAuditLog(e) {
  try {
    const dir = path.join(os.homedir(), '.disappear');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.appendFileSync(path.join(dir, 'audit.log'), `${JSON.stringify({ ts: new Date().toISOString(), id: e.id, tier: e.tier, category: e.category, target: e.target, decision: e.decision })}\n`, { mode: 0o600 });
  } catch { /* read-only home */ }
}

function openBrowser(url) {
  const safe = sanitizeExternalUrl(url);
  if (!safe) return;
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  execFile(cmd, process.platform === 'win32' ? ['/c', 'start', '', safe] : [safe], () => {});
}

function runSafeLocalCommand(tuple) {
  if (!Array.isArray(tuple) || tuple.length < 2) return { ok: false, reason: 'Invalid command tuple' };
  const [bin, ...args] = tuple;
  if (!ALLOWED_CMDS.has(bin)) return { ok: false, reason: `Blocked non-allowlisted local binary: ${bin}` };
  try { execFileSync(bin, args, { stdio: 'ignore', timeout: 5000 }); return { ok: true }; }
  catch (err) { return { ok: false, reason: err.message }; }
}

export async function executeActionPlan(plan, { dryRun = false, usePlaywright = false, isInteractiveTty = Boolean(process.stdin.isTTY) } = {}) {
  const validated = buildActionPlan({ actions: plan?.actions || [] });
  if (dryRun) return { ...validated, dryRun: true, executed: 0, skipped: 0, aborted: false };
  if (!isInteractiveTty) {
    return { ...validated, error: 'confirmation_required', message: 'Refusing to execute mutations without an interactive human TTY. Run `disappear act --plan <plan.json>` in an interactive terminal or pass `--dry-run --json` to preview.', dryRun: false, executed: 0, skipped: 0, aborted: true };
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
      console.log(`  ${style.bold(`[${act.rank}/${validated.totalActions}] ${act.target}`)}  ${act.irreversible ? badge('irreversible', 'Tier 3 · Irreversible') : badge('warn', 'Tier 2 · Reversible')}`);
      console.log(`  ${style.dim('Action:')}  ${act.exactAction}\n  ${style.dim('Impact:')}  ${act.impact}`);
      if (act.url) console.log(`  ${style.dim('URL:')}     ${act.url}`);
      if (act.localCommand) console.log(`  ${style.dim('Cmd:')}     ${act.localCommand.join(' ')}`);
      const ans = (await rl.question(act.irreversible ? `  Type "${act.target}" to approve, [Enter] to skip, or [q] to abort: ` : '  Approve? [y] Yes / [Enter] Skip / [q] Abort all: ')).trim();
      if (ans.toLowerCase() === 'q') { aborted = true; appendAuditLog({ ...act, decision: 'aborted' }); break; }
      const ok = act.irreversible ? ans.toLowerCase() === act.target.toLowerCase() : /^(y|yes)$/i.test(ans);
      if (!ok) { skipped += 1; appendAuditLog({ ...act, decision: 'skipped' }); console.log(`  ${style.muted('→ Skipped.')}\n`); continue; }
      act.approved = true;
      if (act.localCommand) {
        const res = runSafeLocalCommand(act.localCommand);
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
