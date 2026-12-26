import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { execFile } from 'node:child_process';
import { findPlaybook, inferDomainTier } from '../backend/playbooks.js';
import { sanitizeExternalUrl } from '../shared/csv.js';

/**
 * Builds a deterministic, strictly human-in-the-loop Browser Autopilot queue.
 * Never auto-submits forms or bypasses 2FA/CAPTCHAs.
 */
export function buildAutopilotPlan({ queue = [], domains = [], limit = 15 } = {}) {
  const rawSteps = [];

  if (Array.isArray(queue) && queue.length > 0) {
    for (const item of queue) {
      const targetUrl = sanitizeExternalUrl(item.targetUrl || '');
      if (!targetUrl) continue;
      rawSteps.push({
        name: item.name || item.domain,
        domain: item.domain,
        action: item.action || 'rotate_password',
        targetUrl,
        steps: item.steps && item.steps.length > 0 ? item.steps : ['Complete action and confirm with Passkey/2FA'],
        cumulativeRiskReducedPct: item.cumulativeRiskReducedPct ?? null,
      });
    }
  } else if (Array.isArray(domains) && domains.length > 0) {
    for (const rawDomain of domains) {
      const pb = findPlaybook(rawDomain);
      const tier = inferDomainTier(rawDomain);
      const domain = pb?.domain || tier.domain;
      if (!domain || tier.tier === 'local_noise') continue;
      const action = pb?.supportsPasskey ? 'upgrade_passkey' : pb?.changePasswordUrl ? 'rotate_password' : 'delete_account';
      const targetUrl = sanitizeExternalUrl(
        pb?.supportsPasskey
          ? pb.passkeyUrl
          : pb?.changePasswordUrl || pb?.deleteUrl || `https://${domain}/.well-known/change-password`
      );
      if (!targetUrl) continue;
      rawSteps.push({
        name: pb?.name || domain,
        domain,
        action,
        targetUrl,
        steps: pb?.steps || ['Verify login, then rotate password or enable Passkey'],
        cumulativeRiskReducedPct: null,
      });
    }
  }

  const capped = rawSteps.slice(0, Math.max(1, Number(limit) || 15)).map((step, idx) => ({
    rank: idx + 1,
    ...step,
    humanConfirmRequired: true,
    autoSubmit: false,
  }));

  return {
    mode: 'human_in_the_loop',
    autoSubmit: false,
    totalSteps: capped.length,
    steps: capped,
  };
}

function openInDefaultBrowser(url) {
  const safe = sanitizeExternalUrl(url);
  if (!safe) return;
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', safe] : [safe];
  execFile(cmd, args, () => {});
}

export async function runAutopilot(plan, { dryRun = false, usePlaywright = false } = {}) {
  if (dryRun) {
    return { ...plan, executed: 0, dryRun: true };
  }

  let browser = null;
  let page = null;
  if (usePlaywright) {
    try {
      const pw = await import('playwright');
      browser = await pw.chromium.launch({ headless: false });
      const context = await browser.newContext();
      page = await context.newPage();
    } catch {
      console.error('Playwright not installed locally — falling back to your default browser.');
    }
  }

  const rl = readline.createInterface({ input, output });
  let completed = 0;
  let skipped = 0;

  try {
    console.log(`\nDisappear Local Browser Autopilot — ${plan.totalSteps} human-in-the-loop steps (zero auto-submit)\n`);
    for (const step of plan.steps) {
      const riskLabel = step.cumulativeRiskReducedPct != null ? ` · Cumulative risk cut: ${step.cumulativeRiskReducedPct}%` : '';
      console.log(`[${step.rank}/${plan.totalSteps}] ${step.name} (${step.action})${riskLabel}`);
      console.log(`  URL: ${step.targetUrl}`);
      for (const s of step.steps) console.log(`  • ${s}`);

      const ans = (await rl.question('  Press [Enter] to open, [s] to skip, [q] to quit: ')).trim().toLowerCase();
      if (ans === 'q') break;
      if (ans === 's') {
        skipped += 1;
        continue;
      }

      if (page) {
        await page.goto(step.targetUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
        await page.evaluate(
          ({ rank, total, name, action }) => {
            let hud = document.getElementById('disappear-autopilot-hud');
            if (!hud) {
              hud = document.createElement('div');
              hud.id = 'disappear-autopilot-hud';
              Object.assign(hud.style, {
                position: 'fixed', top: '12px', right: '12px', zIndex: '999999',
                background: '#141413', color: '#F7F6F2', padding: '10px 14px',
                borderRadius: '10px', fontFamily: 'system-ui,sans-serif', fontSize: '12px',
                boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
              });
              document.body.appendChild(hud);
            }
            hud.textContent = `Disappear Autopilot [${rank}/${total}] · ${name} (${action}) — Confirm manually, then press Enter in terminal`;
          },
          { rank: step.rank, total: plan.totalSteps, name: step.name, action: step.action }
        ).catch(() => {});
      } else {
        openInDefaultBrowser(step.targetUrl);
      }

      await rl.question('  Done with this site? Press [Enter] for next (or Ctrl+C to stop): ');
      completed += 1;
    }
  } finally {
    rl.close();
    if (browser) await browser.close().catch(() => {});
  }

  return { ...plan, executed: completed, skipped, dryRun: false };
}
