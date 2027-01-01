#!/usr/bin/env node
/**
 * Disappear — End-to-End Critical User Journey (CUJ) Test Suite.
 * Zero external dependencies (`node:test`). Runs in isolated temp dirs with mocked CLI shims
 * so every journey (connected + zero-auth fallback + safety refusal) is tested deterministically.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { buildActionPlan, executeActionPlan } from '../backend/executor.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'cli', 'disappear.js');

function runCli(args, { cwd = ROOT, env = process.env } = {}) {
  return execFileSync(process.execPath, [CLI, ...args], { cwd, env, encoding: 'utf8' });
}

function makeShimBin(dir, name, scriptBody) {
  const full = path.join(dir, name);
  fs.writeFileSync(full, `#!/usr/bin/env bash\n${scriptBody}\n`, { mode: 0o755 });
  return full;
}

// ============================================================================
// CUJ 1: Onboarding Google Auth (Zero-Auth Fallback + Connected Detection)
// ============================================================================
test('CUJ 1 — Onboarding Google Auth: detects missing CLIs with zero-blocker fallbacks AND detects connected CLIs', () => {
  const emptyBin = fs.mkdtempSync(path.join(os.tmpdir(), 'disappear-nobin-'));
  const mockBin = fs.mkdtempSync(path.join(os.tmpdir(), 'disappear-gbin-'));
  try {
    // Disconnected environment: PATH has no gmail/gdrive/gcalendar
    const noAuthEnv = { ...process.env, PATH: emptyBin };
    const wsOff = JSON.parse(runCli(['workspace', '--json'], { env: noAuthEnv }));
    assert.equal(wsOff.onboarding.gmail.status, 'not_connected');
    assert.equal(wsOff.onboarding.drive.status, 'not_connected');
    assert.equal(wsOff.onboarding.calendar.status, 'not_connected');
    assert.match(wsOff.gmail.fallbackUrl, /^https:\/\/myaccount\.google\.com\/connections/);
    assert.ok(wsOff.gmail.fallbackQueries.length >= 3);
    assert.ok(wsOff.drive.fallbackSearchUrls.length >= 2);
    assert.match(wsOff.calendar.fallbackUrl, /^https:\/\/calendar\.google\.com/);

    // Connected environment: mock gmail/gdrive/gcalendar shims on PATH
    makeShimBin(mockBin, 'gmail', 'echo "[]"');
    makeShimBin(mockBin, 'gdrive', 'echo "[]"');
    makeShimBin(mockBin, 'gcalendar', 'echo "[]"');
    const authEnv = { ...process.env, PATH: `${mockBin}:${process.env.PATH}` };

    const doc = JSON.parse(runCli(['doctor', '--json'], { env: authEnv }));
    for (const id of ['gmail', 'gdrive', 'gcalendar']) {
      assert.equal(doc.tools.find((t) => t.id === id)?.status, 'ready', `${id} must be detected as ready`);
    }
    const wsOn = JSON.parse(runCli(['workspace', '--json'], { env: authEnv }));
    assert.equal(wsOn.onboarding.gmail.status, 'ready');
    assert.equal(wsOn.onboarding.drive.status, 'ready');
    assert.equal(wsOn.onboarding.calendar.status, 'ready');
  } finally {
    fs.rmSync(emptyBin, { recursive: true, force: true });
    fs.rmSync(mockBin, { recursive: true, force: true });
  }
});

// ============================================================================
// CUJ 2, 3, 4: Finding Emails in Gmail, Files in Drive & Events in Calendar
// ============================================================================
test('CUJ 2/3/4 — Gmail, Drive & Calendar: live read-only discovery finds OAuth alerts, sensitive files & calendar events', () => {
  const mockBin = fs.mkdtempSync(path.join(os.tmpdir(), 'disappear-ws-live-'));
  try {
    makeShimBin(
      mockBin,
      'gmail',
      `if [[ "$*" == *"was granted access"* ]]; then
        echo '[{"id":"m1","subject":"Trimbox was granted access to your Google Account","from":"no-reply@accounts.google.com"}]'
      else
        echo '[{"id":"m2","subject":"Important Notice: Data Breach at OldShop","from":"security@oldshop.example"}]'
      fi`
    );
    makeShimBin(
      mockBin,
      'gdrive',
      `echo '{"files":[{"id":"f1","name":"passport_scan_2025.pdf","shared":true},{"id":"f2","name":"backup_passwords.txt","shared":false}]}'`
    );
    makeShimBin(
      mockBin,
      'gcalendar',
      `echo '{"events":[{"id":"e1","summary":"Public Team Sync","visibility":"public","attendees":12}]}'`
    );

    const env = { ...process.env, PATH: `${mockBin}:${process.env.PATH}` };
    const ws = JSON.parse(runCli(['workspace', '--live', '--json'], { env }));

    // CUJ 2: Gmail
    assert.equal(ws.gmail.connected, true);
    assert.equal(ws.gmail.oauthAlerts.length, 1);
    assert.match(ws.gmail.oauthAlerts[0].subject, /Trimbox/);
    assert.equal(ws.gmail.signupNotices.length, 1);
    assert.match(ws.gmail.signupNotices[0].subject, /Data Breach/);

    // CUJ 3: Drive
    assert.equal(ws.drive.connected, true);
    assert.equal(ws.drive.sensitiveFiles.length, 2);
    assert.equal(ws.drive.sensitiveFiles[0].name, 'passport_scan_2025.pdf');

    // CUJ 4: Calendar
    assert.equal(ws.calendar.connected, true);
    assert.equal(ws.calendar.upcomingEvents.length, 1);
    assert.equal(ws.calendar.upcomingEvents[0].visibility, 'public');
  } finally {
    fs.rmSync(mockBin, { recursive: true, force: true });
  }
});

// ============================================================================
// CUJ 5: Finding Breached Emails & Passwords (Zero Raw Password Leaks)
// ============================================================================
test('CUJ 5 — Finding Breached Emails & Passwords: offline CSV breach/reuse/weak audit leaks zero raw passwords', () => {
  const tmpCsv = path.join(os.tmpdir(), `disappear-cuj5-${Date.now()}.csv`);
  const leakedPw = 'SuperSecretReused_2026!';
  const weakPw = '123456';
  fs.writeFileSync(
    tmpCsv,
    [
      'name,url,username,password',
      `Gmail,https://mail.google.com,user@example.com,${leakedPw}`,
      `Chase,https://secure.chase.com,user@example.com,${leakedPw}`,
      `OldForum,https://oldforum.example,user@example.com,${weakPw}`,
    ].join('\n'),
    'utf8'
  );
  try {
    const rawOut = runCli(['audit-csv', tmpCsv, '--offline', '--json']);
    assert.ok(!rawOut.includes(leakedPw), 'Raw reused password must never appear in stdout');
    assert.ok(!rawOut.includes(weakPw), 'Raw weak password must never appear in stdout');
    const parsed = JSON.parse(rawOut);
    assert.equal(parsed.totalAccounts, 3);
    assert.equal(parsed.reusedClusters.length, 1);
    assert.ok(parsed.weakPasswordGroups >= 1);
  } finally {
    fs.rmSync(tmpCsv, { force: true });
  }
});

// ============================================================================
// CUJ 6: Guiding Users to Remove Unused OAuth Apps (Tier 3 Human-Gated)
// ============================================================================
test('CUJ 6 — Guiding Users to Remove Unused OAuth Apps: stages Tier 3 irreversible plan & enforces non-TTY refusal', async () => {
  const planFile = path.join(os.tmpdir(), `disappear-cuj6-${Date.now()}.json`);
  try {
    const plan = JSON.parse(runCli(['plan', '--oauth', 'Trimbox,Mine,QuizApp', '--out', planFile, '--json']));
    assert.equal(plan.autoExecute, false);
    assert.equal(plan.totalActions, 3);
    for (const act of plan.actions) {
      assert.equal(act.category, 'revoke_oauth');
      assert.equal(act.tier, 3);
      assert.equal(act.irreversible, true);
      assert.equal(act.approved, false);
      assert.equal(act.url, 'https://myaccount.google.com/connections?filters=3,4');
    }

    // Programmatic non-TTY execution must hard-refuse with confirmation_required & executed=0
    const res = await executeActionPlan(plan, { isInteractiveTty: false });
    assert.equal(res.error, 'confirmation_required');
    assert.equal(res.aborted, true);
    assert.equal(res.executed, 0);
  } finally {
    fs.rmSync(planFile, { force: true });
  }
});

// ============================================================================
// CUJ 7: Guiding Users to Rotate Keys (SSH, .env, Git Secrets, Cloud Tokens)
// ============================================================================
test('CUJ 7 — Guiding Users to Rotate Keys: detects loose ~/.ssh, legacy RSA, untracked/tracked .env & returns cloud playbooks', () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'disappear-home-'));
  const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'disappear-repo-'));
  const fakeSecret = 'sk_live_FAKE_KEY_99999_NEVER_PRINT';
  try {
    // 1. Loose ~/.ssh (0755) + legacy id_rsa.pub
    const sshDir = path.join(tmpHome, '.ssh');
    fs.mkdirSync(sshDir, { mode: 0o755 });
    fs.chmodSync(sshDir, 0o755);
    fs.writeFileSync(path.join(sshDir, 'id_rsa.pub'), 'ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQ mock@host\n');

    // 2. Git repo with tracked .env (not ignored)
    execFileSync('git', ['init', '-q'], { cwd: tmpRepo });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: tmpRepo });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: tmpRepo });
    fs.writeFileSync(path.join(tmpRepo, '.env'), `STRIPE_SECRET_KEY=${fakeSecret}\n`);
    execFileSync('git', ['add', '.env'], { cwd: tmpRepo });

    const out = runCli(['audit', '--json'], { cwd: tmpRepo, env: { ...process.env, HOME: tmpHome } });
    assert.ok(!out.includes(fakeSecret), 'Audit must NEVER read or echo secret values from .env');

    const { local, dev } = JSON.parse(out);
    assert.equal(local.checks.find((c) => c.id === 'ssh_dir_perms')?.status, 'fail');
    assert.equal(local.checks.find((c) => c.id === 'ssh_key_hygiene')?.status, 'warn');
    assert.equal(local.checks.find((c) => c.id === 'env_gitignore')?.status, 'fail');
    assert.equal(local.checks.find((c) => c.id === 'git_tracked_secrets')?.status, 'fail');
    assert.ok(local.score < 50, 'Compromised local workspace must score < 50');

    // Cloud key rotation playbooks present
    const platforms = dev.devPlaybooks.map((p) => p.platform);
    for (const p of ['GitHub', 'Cloudflare', 'Supabase', 'Stripe']) {
      assert.ok(platforms.includes(p), `Missing key-rotation playbook for ${p}`);
    }
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }
});

// ============================================================================
// CUJ 8: Guiding Users to Rotate Passwords & Upgrade to Passkeys
// ============================================================================
test('CUJ 8 — Guiding Users to Rotate Passwords: triage-csv -> plan -> autopilot routes Crown Jewels to verified Passkey/Password URLs', () => {
  const tmpCsv = path.join(os.tmpdir(), `disappear-cuj8-${Date.now()}.csv`);
  const planFile = path.join(os.tmpdir(), `disappear-cuj8-plan-${Date.now()}.json`);
  const sharedPw = 'SharedCrownPass_2027!';
  fs.writeFileSync(
    tmpCsv,
    [
      'name,url,username,password',
      `GitHub,https://github.com,u@e.com,${sharedPw}`,
      `Google,https://accounts.google.com,u@e.com,${sharedPw}`,
      `Dropbox,https://dropbox.com,u@e.com,${sharedPw}`,
      `OldBlog,https://oldblog.example,u@e.com,${sharedPw}`,
    ].join('\n'),
    'utf8'
  );
  try {
    // 1. Minimum-Cut Risk Graph
    const triage = JSON.parse(runCli(['triage-csv', tmpCsv, '--json']));
    assert.ok(triage.summary.fixTodayCount >= 2);
    assert.ok(triage.summary.minimumCutRiskReducedPct >= 80);

    // 2. Plan generation from CSV
    const plan = JSON.parse(runCli(['plan', '--csv', tmpCsv, '--out', planFile, '--json']));
    assert.ok(plan.totalActions >= 2);
    assert.ok(plan.actions.every((a) => a.approved === false && a.url.startsWith('https://')));

    // 3. Autopilot browser queue (human-in-the-loop, autoSubmit=false)
    const ap = JSON.parse(runCli(['autopilot', '--csv', tmpCsv, '--dry-run', '--json']));
    assert.equal(ap.autoSubmit, false);
    assert.ok(ap.totalSteps >= 2);
    assert.ok(ap.steps.every((q) => q.targetUrl.startsWith('https://')));
  } finally {
    fs.rmSync(tmpCsv, { force: true });
    fs.rmSync(planFile, { force: true });
  }
});

// ============================================================================
// CUJ 9: GDPR/CCPA Deletion, Data Brokers, Web Mentions & Safe Action Plan Schema
// ============================================================================
test('CUJ 9 — GDPR/CCPA Deletion, Data Brokers, Web Mentions & Safe Action Plan Sanitization', () => {
  // Brokers list
  const brokersRes = JSON.parse(runCli(['brokers', '--json']));
  assert.equal(brokersRes.count, 12);
  assert.ok(brokersRes.brokers.every((b) => b.deleteUrl.startsWith('https://')));

  // GDPR/CCPA draft
  const draft = JSON.parse(runCli(['draft', '--service', 'Whitepages', '--email', 'u@example.com', '--framework', 'combined', '--json']));
  assert.equal(draft.to, 'privacy@whitepages.com');
  assert.match(draft.body, /GDPR Article 17/);
  assert.match(draft.body, /CCPA\/CPRA/);
  assert.match(draft.gmailComposeUrl, /^https:\/\/mail\.google\.com\/mail\//);

  // Web mentions + Dark Web Neutralization Kit
  const mentions = JSON.parse(runCli(['mentions', '--name', 'Jane Doe', '--email', 'jane@example.com', '--city', 'Austin', '--json']));
  assert.ok(mentions.dorks.length >= 6);
  assert.ok(mentions.darkWebNeutralization.length >= 5);

  // Action plan strips javascript: URLs and enforces approved=false
  const unsafePlan = buildActionPlan({
    actions: [
      { category: 'rotate_password', target: 'GitHub', url: 'javascript:alert(1)', approved: true },
      { category: 'delete_account', target: 'OldApp', url: 'https://oldapp.example/delete', approved: true },
    ],
  });
  assert.equal(unsafePlan.actions[0].url, '', 'javascript: URLs must be stripped');
  assert.equal(unsafePlan.actions[0].approved, false, 'approved must always initialize to false');
  assert.equal(unsafePlan.actions[0].tier, 2);
  assert.equal(unsafePlan.actions[1].tier, 3);
  assert.equal(unsafePlan.actions[1].irreversible, true);
});
