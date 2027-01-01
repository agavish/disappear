import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { execFile, execFileSync } from 'node:child_process';
import { sanitizeExternalUrl } from '../shared/csv.js';
import { badge, style, renderCard } from '../cli/tui.js';

/**
 * 3-Tier Risk-Scaled Action Plan & Human-in-the-Loop Executor (clig.dev + clispec.dev + Terraform pattern).
 *
 * Tier 1 (read_only):    No confirmation needed.
 * Tier 2 (reversible):   Shows exact impact preview; requires explicit `y` (defaults to Skip on Enter).
 * Tier 3 (irreversible): Requires typing the EXACT target name to prevent confirmation-fatigue mistakes.
 *
 * Non-TTY Hard Rule: Refuses to execute mutations without an interactive TTY (emits structured
 * `confirmation_required` error — never proceeds silently in autonomous background shells).
 */

const IRREVERSIBLE_CATEGORIES = new Set([
  'delete_account',
  'revoke_oauth',
  'revoke_token',
  'delete_file',
  'wipe_local',
]);

export function buildActionPlan({ actions = [] } = {}) {
  const normalized = (actions || []).map((act, idx) => {
    const safeUrl = act.url ? sanitizeExternalUrl(act.url) : '';
    const category = String(act.category || 'manual_review');
    const irreversible = Boolean(act.irreversible ?? IRREVERSIBLE_CATEGORIES.has(category));
    const tier = irreversible ? 3 : 2;
    return {
      id: act.id || `act_${idx + 1}`,
      rank: idx + 1,
      tier,
      category,
      target: String(act.target || 'Unknown Target'),
      exactAction: String(act.exactAction || 'Review and confirm manually'),
      impact: String(act.impact || (irreversible ? 'Irreversible — cannot be undone automatically.' : 'Reversible state change.')),
      url: safeUrl,
      localCommand: Array.isArray(act.localCommand) ? act.localCommand : null,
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

function appendAuditLog(entry) {
  try {
    const dir = path.join(os.homedir(), '.disappear');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const logPath = path.join(dir, 'audit.log');
    // Zero secrets/PII: only timestamp, action id, tier, category, target, and decision
    const safeLine = JSON.stringify({
      ts: new Date().toISOString(),
      id: entry.id,
      tier: entry.tier,
      category: entry.category,
      target: entry.target,
      decision: entry.decision,
    });
    fs.appendFileSync(logPath, `${safeLine}\n`, { mode: 0o600 });
  } catch {
    // Non-fatal if home dir is read-only
  }
}

function openInDefaultBrowser(url) {
  const safe = sanitizeExternalUrl(url);
  if (!safe) return;
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', safe] : [safe];
  execFile(cmd, args, () => {});
}

// Strict allowlist of safe local remediation commands (never executes arbitrary shell strings)
const ALLOWED_LOCAL_CMDS = new Set(['chmod']);

function runSafeLocalCommand(cmdTuple) {
  if (!Array.isArray(cmdTuple) || cmdTuple.length < 2) return { ok: false, reason: 'Invalid command tuple' };
  const [bin, ...cmdArgs] = cmdTuple;
  if (!ALLOWED_LOCAL_CMDS.has(bin)) {
    return { ok: false, reason: `Blocked non-allowlisted local binary: ${bin}` };
  }
  try {
    execFileSync(bin, cmdArgs, { stdio: 'ignore', timeout: 5000 });
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

export async function executeActionPlan(plan, { dryRun = false, usePlaywright = false, isInteractiveTty = Boolean(process.stdin.isTTY) } = {}) {
  const validated = buildActionPlan({ actions: plan?.actions || [] });

  if (dryRun) {
    return {
      ...validated,
      dryRun: true,
      executed: 0,
      skipped: 0,
      aborted: false,
    };
  }

  // clispec.dev Gold Standard: refuse mutations without an interactive human TTY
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

  let browser = null;
  let page = null;
  if (usePlaywright) {
    try {
      const pw = await import('playwright');
      browser = await pw.chromium.launch({ headless: false });
      const ctx = await browser.newContext();
      page = await ctx.newPage();
    } catch {
      console.error('Playwright not installed locally — opening links in your default signed-in browser instead.');
    }
  }

  const rl = readline.createInterface({ input, output });
  let executed = 0;
  let skipped = 0;
  let aborted = false;

  try {
    console.log(
      renderCard(`Approval-Gated Executor (${validated.totalActions} actions · Default = Skip)`, [
        `${badge('safe', 'Tier 2')} Reversible actions require explicit ${style.bold('y')} (Enter skips).`,
        `${badge('irreversible', 'Tier 3')} Irreversible actions require typing the ${style.bold('exact target name')}.`,
      ])
    );

    for (const act of validated.actions) {
      const tierBadge = act.irreversible ? badge('irreversible', 'Tier 3 · Irreversible') : badge('warn', 'Tier 2 · Reversible');
      console.log(`  ${style.bold(`[${act.rank}/${validated.totalActions}] ${act.target}`)}  ${tierBadge}`);
      console.log(`  ${style.dim('Action:')}  ${act.exactAction}`);
      console.log(`  ${style.dim('Impact:')}  ${act.impact}`);
      if (act.url) console.log(`  ${style.dim('URL:')}     ${act.url}`);
      if (act.localCommand) console.log(`  ${style.dim('Cmd:')}     ${act.localCommand.join(' ')}`);

      const promptLabel = act.irreversible
        ? `  Type "${act.target}" to approve, [Enter] to skip, or [q] to abort: `
        : '  Approve? [y] Yes / [Enter] Skip / [q] Abort all: ';

      const ans = (await rl.question(promptLabel)).trim();
      if (ans.toLowerCase() === 'q') {
        aborted = true;
        appendAuditLog({ ...act, decision: 'aborted' });
        break;
      }

      const isApproved = act.irreversible
        ? ans.toLowerCase() === act.target.toLowerCase()
        : ans.toLowerCase() === 'y' || ans.toLowerCase() === 'yes';

      if (!isApproved) {
        skipped += 1;
        appendAuditLog({ ...act, decision: 'skipped' });
        console.log(`  ${style.muted('→ Skipped (no changes made).')}\n`);
        continue;
      }

      act.approved = true;

      if (act.localCommand) {
        const res = runSafeLocalCommand(act.localCommand);
        console.log(res.ok ? `  ${style.pineBold('✓ Local fix applied.')}\n` : `  ${style.crimsonBold(`! Blocked/Failed: ${res.reason}`)}\n`);
        appendAuditLog({ ...act, decision: res.ok ? 'executed_local' : 'failed_local' });
        if (res.ok) executed += 1;
        continue;
      }

      if (act.url) {
        if (page) {
          await page.goto(act.url, { waitUntil: 'domcontentloaded' }).catch(() => {});
          await page
            .evaluate(
              ({ rank, total, target, exactAction }) => {
                let hud = document.getElementById('disappear-act-hud');
                if (!hud) {
                  hud = document.createElement('div');
                  hud.id = 'disappear-act-hud';
                  Object.assign(hud.style, {
                    position: 'fixed', top: '12px', right: '12px', zIndex: '999999',
                    background: '#141413', color: '#F7F6F2', padding: '10px 14px',
                    borderRadius: '10px', fontFamily: 'system-ui,sans-serif', fontSize: '12px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.32)',
                  });
                  document.body.appendChild(hud);
                }
                hud.textContent = `Disappear [${rank}/${total}] · ${target} — ${exactAction} (Confirm manually, then press Enter in terminal)`;
              },
              { rank: act.rank, total: validated.totalActions, target: act.target, exactAction: act.exactAction }
            )
            .catch(() => {});
        } else {
          openInDefaultBrowser(act.url);
        }
        await rl.question('  Sign in / confirm in browser, then press [Enter] for next: ');
        appendAuditLog({ ...act, decision: 'executed_browser_handoff' });
        executed += 1;
        console.log('');
      }
    }
  } finally {
    rl.close();
    if (browser) await browser.close().catch(() => {});
  }

  return { ...validated, dryRun: false, executed, skipped, aborted };
}
