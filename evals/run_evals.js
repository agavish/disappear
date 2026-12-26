#!/usr/bin/env node
/**
 * Disappear — Automated Functional, CLI, API & Privacy Security Eval Suite
 * Runs deterministically in <3s with zero external cloud dependencies.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DATA_BROKERS, enrichServiceInfo, classifySeverity } from '../backend/directory.js';
import {
  parseRfc4180Csv,
  sanitizeExternalUrl,
  extractRegistrableDomain,
} from '../shared/csv.js';
import {
  encodeRfc2822ToBase64Url,
  parseListUnsubscribe,
} from '../src/services/gmailClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function runCli(cliArgs) {
  return execFileSync(process.execPath, [path.join(ROOT, 'cli/disappear.js'), ...cliArgs], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 15000,
  });
}

// ============================================================================
// 1. Directory, Enrichment & Severity Evals
// ============================================================================
test('Directory: enriches known breached services with exact HTTPS delete URLs & privacy emails', () => {
  const cases = [
    ['Adobe', 'dpo@adobe.com', 'https://account.adobe.com/privacy'],
    ['LinkedIn', 'privacy@linkedin.com', 'https://www.linkedin.com/mypreferences/d/close-account'],
    ['23andMe', 'privacy@23andme.com', 'https://you.23andme.com/user/delete/'],
    ['GitHub', 'privacy@github.com', 'https://github.com/settings/admin'],
  ];

  for (const [name, expectedEmail, expectedUrl] of cases) {
    const info = enrichServiceInfo(name, '');
    assert.equal(info.privacyEmail, expectedEmail, `Expected ${name} privacy email`);
    assert.equal(info.deleteUrl, expectedUrl, `Expected ${name} delete URL`);
  }
});

test('Directory: resolves all 12 DATA_BROKERS to valid HTTPS opt-out URLs & emails', () => {
  assert.ok(DATA_BROKERS.length >= 12, 'Expected at least 12 curated data brokers');
  for (const broker of DATA_BROKERS) {
    const info = enrichServiceInfo(broker.serviceName, '');
    assert.equal(info.privacyEmail, broker.privacyEmail);
    assert.equal(info.deleteUrl, broker.deleteUrl);
    assert.match(info.deleteUrl, /^https:\/\//);
    if (info.privacyEmail) {
      assert.match(info.privacyEmail, /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/);
    }
  }
});

test('Directory: classifies breach severity accurately', () => {
  assert.equal(classifySeverity(['Email addresses', 'Passwords']), 'high');
  assert.equal(classifySeverity(['Social security numbers']), 'high');
  assert.equal(classifySeverity(['Phone numbers', 'Physical addresses']), 'medium');
  assert.equal(classifySeverity(['Email addresses', 'Usernames']), 'low');
});

// ============================================================================
// 2. Headless Agent CLI Evals (--json contract & zero-knowledge safety)
// ============================================================================
test('CLI: brokers --json returns valid JSON with 12 brokers', () => {
  const out = runCli(['brokers', '--json']);
  const parsed = JSON.parse(out);
  assert.equal(parsed.count, DATA_BROKERS.length);
  assert.equal(parsed.brokers.length, DATA_BROKERS.length);
});

test('CLI: checklist --json covers all 5 critical security categories', () => {
  const out = runCli(['checklist', '--json']);
  const parsed = JSON.parse(out);
  assert.ok(parsed.count >= 8);
  const categories = new Set(parsed.checklist.map((i) => i.category));
  for (const required of ['change_password', 'rotate_key', 'delete_oauth', 'delete_data', 'lock_pii']) {
    assert.ok(categories.has(required), `Checklist missing category: ${required}`);
  }
});

test('CLI: draft --json generates GDPR, CCPA, and combined requests with exact broker recipient', () => {
  const gdpr = JSON.parse(
    runCli(['draft', '--service', 'Whitepages', '--email', 'alice@example.com', '--framework', 'gdpr', '--json'])
  );
  assert.equal(gdpr.to, 'privacy@whitepages.com');
  assert.equal(gdpr.deleteUrl, 'https://www.whitepages.com/suppression-requests');
  assert.match(gdpr.body, /GDPR Article 17/);
  assert.match(gdpr.gmailComposeUrl, /^https:\/\/mail\.google\.com\/mail\/\?/);

  const ccpa = JSON.parse(
    runCli(['draft', '--service', 'Spokeo', '--email', 'alice@example.com', '--framework', 'ccpa', '--json'])
  );
  assert.equal(ccpa.to, 'privacy@spokeo.com');
  assert.match(ccpa.body, /1798\.105/);
});

test('CLI: audit-csv detects reused & weak passwords while NEVER leaking raw passwords to stdout', () => {
  const tmpFile = path.join(os.tmpdir(), `disappear-eval-${Date.now()}.csv`);
  const secretA = 'SuperSecretReusedPass99!';
  const secretB = 'short1';
  const secretC = 'UniqueLongPassphrase_2026_Clean!';
  const csvContent = [
    '\uFEFFname,url,username,password,notes',
    `Adobe,https://adobe.com,alice@example.com,"${secretA}","line 1\nline 2"`,
    `Canva,https://canva.com,alice@example.com,"${secretA}",""`,
    `OldForum,https://oldforum.example,alice@example.com,${secretB},""`,
    `Bank,https://bank.example,alice@example.com," ${secretC} ","quoted ""note"""`,
  ].join('\n');

  fs.writeFileSync(tmpFile, csvContent, 'utf8');
  try {
    const out = runCli(['audit-csv', tmpFile, '--offline', '--json']);
    // Security invariant: raw passwords must NEVER appear in output
    assert.ok(!out.includes(secretA), 'Raw reused password leaked in CLI output!');
    assert.ok(!out.includes(secretB), 'Raw weak password leaked in CLI output!');
    assert.ok(!out.includes(secretC), 'Raw unique password leaked in CLI output!');

    const report = JSON.parse(out);
    assert.equal(report.totalAccounts, 4);
    assert.equal(report.uniquePasswords, 3);
    assert.equal(report.checkedUnique, 0);
    assert.equal(report.skippedUnique, 3);
    assert.equal(report.reusedClusters.length, 1);
    assert.equal(report.reusedClusters[0].count, 2);
    assert.deepEqual(report.reusedClusters[0].sites.sort(), ['Adobe', 'Canva']);
    assert.equal(report.weakPasswordGroups, 1);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});

test('CLI: scan rejects invalid email with non-zero exit code', () => {
  assert.throws(() => runCli(['scan', 'not-an-email', '--json']));
});

// ============================================================================
// 3. Local Express Server API & Security Header Evals
// ============================================================================
test('Server API: health, security headers, brokers, scan validation, OAuth parser, and SPA HTML', async () => {
  const port = 18942;
  const serverProc = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const base = `http://127.0.0.1:${port}`;

  // Wait until server is ready
  const waitReady = async () => {
    for (let i = 0; i < 40; i += 1) {
      try {
        const r = await fetch(`${base}/api/health`);
        if (r.ok) return;
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('Local server did not start in time');
  };

  try {
    await waitReady();

    // 1. Health & Security Headers (including strict CSP)
    const healthResp = await fetch(`${base}/api/health`);
    assert.equal(healthResp.status, 200);
    assert.deepEqual(await healthResp.json(), { ok: true });
    assert.equal(healthResp.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthResp.headers.get('x-frame-options'), 'DENY');
    assert.equal(healthResp.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(healthResp.headers.get('x-powered-by'), null);
    const csp = healthResp.headers.get('content-security-policy') || '';
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /object-src 'none'/);

    // 1b. Cross-origin POST blocked by local CSRF/DNS-rebinding guard
    const csrfResp = await fetch(`${base}/api/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ email: 'alice@example.com' }),
    });
    assert.equal(csrfResp.status, 403);

    // 2. Brokers endpoint
    const brokersResp = await fetch(`${base}/api/brokers`);
    const brokersJson = await brokersResp.json();
    assert.equal(brokersJson.brokers.length, DATA_BROKERS.length);

    // 3. Scan input validation (rejects bad email)
    const badScanResp = await fetch(`${base}/api/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'invalid-email' }),
    });
    assert.equal(badScanResp.status, 400);

    // 4. OAuth paste parser strips UI noise and matches known privacy emails
    const oauthResp = await fetch(`${base}/api/oauth/parse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'Third-party apps\nSign in with Google\nCanva\nSee details\nNotion\nCanva\nSpotify',
      }),
    });
    assert.equal(oauthResp.status, 200);
    const oauthJson = await oauthResp.json();
    const names = oauthJson.apps.map((a) => a.appName);
    assert.deepEqual(names, ['Canva', 'Notion', 'Spotify']);
    assert.equal(oauthJson.apps[0].privacyEmail, 'privacy@canva.com');
    assert.equal(oauthJson.apps[1].privacyEmail, 'privacy@makenotion.com');

    // 5. Built SPA serves with favicon & title
    const htmlResp = await fetch(`${base}/`);
    assert.equal(htmlResp.status, 200);
    const html = await htmlResp.text();
    assert.match(html, /favicon\.svg/);
    assert.match(html, /Disappear/);
  } finally {
    serverProc.kill('SIGTERM');
  }
});

// ============================================================================
// 4. Privacy, Zero-Cloud-Storage & Agent-Readiness Static Evals
// ============================================================================
test('Privacy Invariant: zero remote DB SDKs in package.json and zero persistent token storage in googleAuth.js', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  for (const forbidden of ['firebase', 'firebase-admin', '@supabase/supabase-js', 'pg', 'mongoose']) {
    assert.equal(allDeps[forbidden], undefined, `Forbidden cloud DB dependency found: ${forbidden}`);
  }

  const authSrc = fs.readFileSync(path.join(ROOT, 'src/services/googleAuth.js'), 'utf8');
  assert.ok(!/localStorage\./.test(authSrc), 'googleAuth.js must never touch localStorage');
  assert.ok(!/sessionStorage\./.test(authSrc), 'googleAuth.js must never touch sessionStorage');
  assert.ok(!/indexedDB/.test(authSrc), 'googleAuth.js must never touch indexedDB');
  assert.ok(authSrc.includes('gmail.readonly'), 'Missing least-privilege gmail.readonly scope');
  assert.ok(authSrc.includes('gmail.send'), 'Missing least-privilege gmail.send scope');
  assert.ok(!authSrc.includes('mail.google.com'), 'Must not request overbroad mail.google.com scope');
});

test('Safety Invariant: GmailCleanupPanel enforces explicit confirmation dialog before sending', () => {
  const panelSrc = fs.readFileSync(path.join(ROOT, 'src/components/GmailCleanupPanel.jsx'), 'utf8');
  assert.ok(panelSrc.includes('role="dialog"'), 'Missing confirmation dialog role');
  assert.ok(panelSrc.includes('aria-modal="true"'), 'Missing aria-modal on confirmation dialog');
  assert.ok(panelSrc.includes('Confirm & Send'), 'Missing explicit Confirm & Send button');
});

test('Agent-Readiness & Zero Secret Leaks: AGENTS.md, llms.txt, and clean public tree', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'AGENTS.md')), 'AGENTS.md is required');
  assert.ok(fs.existsSync(path.join(ROOT, 'llms.txt')), 'llms.txt is required');
  assert.ok(fs.existsSync(path.join(ROOT, 'public/favicon.svg')), 'public/favicon.svg is required');
  assert.ok(fs.existsSync(path.join(ROOT, 'public/assets/cover.jpg')), 'public/assets/cover.jpg is required');

  const filesToScan = [
    'README.md',
    'AGENTS.md',
    'llms.txt',
    'server.js',
    'index.html',
    'src/App.jsx',
    'src/components/GmailCleanupPanel.jsx',
  ];
  for (const rel of filesToScan) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!content.includes('gold-craft-'), `Personal GCP project ID leaked in ${rel}`);
    assert.ok(!content.includes('AIzaSy'), `Google API key leaked in ${rel}`);
  }
});

// ============================================================================
// 5. Principal Panel Hardening Evals (CRLF, TLD, RFC 4180 CSV, URL & CSP)
// ============================================================================
test('Security: encodeRfc2822ToBase64Url blocks CRLF header injection & multi-recipient smuggling', () => {
  assert.throws(() =>
    encodeRfc2822ToBase64Url({
      to: 'victim@example.com\r\nBcc: evil@attacker.com',
      subject: 'Hello',
      bodyText: 'Test',
    })
  );
  assert.throws(() =>
    encodeRfc2822ToBase64Url({
      to: 'victim@example.com',
      subject: 'Unsubscribe\r\nBcc: evil@attacker.com',
      bodyText: 'Test',
    })
  );
  assert.throws(() =>
    encodeRfc2822ToBase64Url({
      to: 'a@example.com, b@example.com',
      subject: 'Hello',
      bodyText: 'Test',
    })
  );
  const encoded = encodeRfc2822ToBase64Url({
    to: 'privacy@example.com',
    subject: 'GDPR Erasure — Café',
    bodyText: 'Delete my data.',
  });
  const decoded = Buffer.from(encoded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  assert.match(decoded, /^To: privacy@example\.com\r\n/);
  assert.match(decoded, /Subject: =\?UTF-8\?B\?/);
});

test('Security: parseListUnsubscribe enforces HTTPS-only URLs and flags off-domain mailto spoofing', () => {
  const spoofed = parseListUnsubscribe(
    '<http://insecure.example/unsub>, <javascript:alert(1)>, <mailto:trap@evil-tracker.com?subject=Hi%0D%0ABcc:x@y.com>',
    'shop.co.uk'
  );
  assert.equal(spoofed.url, '', 'Must reject http:// and javascript: unsubscribe URLs');
  assert.equal(spoofed.mailto, 'trap@evil-tracker.com');
  assert.equal(spoofed.mailtoDomainMismatch, true, 'Must flag off-domain mailto mismatch');
  assert.ok(!/[\r\n]/.test(spoofed.mailtoSubject), 'Must strip CRLF from decoded mailto subject');

  const safe = parseListUnsubscribe('<https://shop.co.uk/unsub>, <mailto:unsub@shop.co.uk>', 'shop.co.uk');
  assert.equal(safe.url, 'https://shop.co.uk/unsub');
  assert.equal(safe.mailtoDomainMismatch, false);
});

test('Correctness: extractRegistrableDomain handles multi-part public suffixes & sanitizeExternalUrl blocks XSS URIs', () => {
  assert.equal(extractRegistrableDomain('mail.shop.co.uk'), 'shop.co.uk');
  assert.equal(extractRegistrableDomain('alerts.bank.co.il'), 'bank.co.il');
  assert.equal(extractRegistrableDomain('news.store.com.au'), 'store.com.au');
  assert.equal(extractRegistrableDomain('sub.example.com'), 'example.com');

  assert.equal(sanitizeExternalUrl('javascript:alert(1)', { allowHttp: true }), '');
  assert.equal(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>', { allowHttp: true }), '');
  assert.equal(sanitizeExternalUrl('http://example.com', { allowHttp: false }), '');
  assert.equal(sanitizeExternalUrl('https://example.com/privacy'), 'https://example.com/privacy');
});

test('Correctness: parseRfc4180Csv preserves leading/trailing password spaces, escaped quotes & multiline notes', () => {
  const rows = parseRfc4180Csv('\uFEFFname,password,note\nSite," pass""123 ","line1\nline2"');
  assert.equal(rows.length, 2);
  assert.equal(rows[0][0], 'name');
  assert.equal(rows[1][1], ' pass"123 ');
  assert.equal(rows[1][2], 'line1\nline2');
});

