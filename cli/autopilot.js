import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { execFile } from 'node:child_process';
import { findPlaybook, inferDomainTier } from '../backend/playbooks.js';
import { sanitizeExternalUrl } from '../shared/csv.js';

export function buildAutopilotPlan({ queue = [], domains = [], limit = 15 } = {}) {
  const rawSteps = [];
  if (Array.isArray(queue) && queue.length) {
    for (const item of queue) {
      const targetUrl = sanitizeExternalUrl(item.targetUrl || '');
      if (!targetUrl) continue;
      rawSteps.push({ name: item.name || item.domain, domain: item.domain, action: item.action || 'rotate_password', targetUrl, steps: item.steps?.length ? item.steps : ['Complete action and confirm with Passkey/2FA'], cumulativeRiskReducedPct: item.cumulativeRiskReducedPct ?? null });
    }
  } else if (Array.isArray(domains) && domains.length) {
    for (const rawDomain of domains) {
      const pb = findPlaybook(rawDomain);
      const tier = inferDomainTier(rawDomain);
      const domain = pb?.domain || tier.domain;
      if (!domain || tier.tier === 'local_noise') continue;
      const action = pb?.supportsPasskey ? 'upgrade_passkey' : pb?.changePasswordUrl ? 'rotate_password' : 'delete_account';
      const targetUrl = sanitizeExternalUrl(pb?.supportsPasskey ? pb.passkeyUrl : pb?.changePasswordUrl || pb?.deleteUrl || `https://${domain}/.well-known/change-password`);
      if (!targetUrl) continue;
      rawSteps.push({ name: pb?.name || domain, domain, action, targetUrl, steps: pb?.steps || ['Verify login, then rotate password or enable Passkey'], cumulativeRiskReducedPct: null });
    }
  }
  const steps = rawSteps.slice(0, Math.max(1, Number(limit) || 15)).map((s, i) => ({ rank: i + 1, ...s, humanConfirmRequired: true, autoSubmit: false }));
  return { mode: 'human_in_the_loop', autoSubmit: false, totalSteps: steps.length, steps };
}

function openBrowser(url) {
  const safe = sanitizeExternalUrl(url);
  if (!safe) return;
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  execFile(cmd, process.platform === 'win32' ? ['/c', 'start', '', safe] : [safe], () => {});
}

export async function runAutopilot(plan, { dryRun = false, usePlaywright = false } = {}) {
  if (dryRun) return { ...plan, executed: 0, dryRun: true };
  let browser = null, page = null;
  if (usePlaywright) {
    try {
      const pw = await import('playwright');
      browser = await pw.chromium.launch({ headless: false });
      page = await (await browser.newContext()).newPage();
    } catch { console.error('Playwright not installed — falling back to default browser.'); }
  }
  const rl = readline.createInterface({ input, output });
  let completed = 0, skipped = 0;
  try {
    console.log(`\nDisappear Local Browser Autopilot — ${plan.totalSteps} human-in-the-loop steps (zero auto-submit)\n`);
    for (const step of plan.steps) {
      const risk = step.cumulativeRiskReducedPct != null ? ` · Cumulative risk cut: ${step.cumulativeRiskReducedPct}%` : '';
      console.log(`[${step.rank}/${plan.totalSteps}] ${step.name} (${step.action})${risk}\n  URL: ${step.targetUrl}`);
      for (const s of step.steps) console.log(`  • ${s}`);
      const ans = (await rl.question('  Press [Enter] to open, [s] to skip, [q] to quit: ')).trim().toLowerCase();
      if (ans === 'q') break;
      if (ans === 's') { skipped += 1; continue; }
      if (page) await page.goto(step.targetUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
      else openBrowser(step.targetUrl);
      await rl.question('  Done with this site? Press [Enter] for next: ');
      completed += 1;
    }
  } finally {
    rl.close();
    if (browser) await browser.close().catch(() => {});
  }
  return { ...plan, executed: completed, skipped, dryRun: false };
}
