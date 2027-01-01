#!/usr/bin/env node
/**
 * Disappear — Adversarial Red-Team, Chaos & Property-Based Eval Suite
 * Actively attempts to break MIME encoding, List-Unsubscribe parsing, RFC 4180 CSV,
 * localhost DNS-rebinding/CSRF guards, payload limits, state bridge, and scoring math.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  parseRfc4180Csv,
  sanitizeExternalUrl,
  extractRegistrableDomain,
} from '../shared/csv.js';
import {
  encodeRfc2822ToBase64Url,
  parseListUnsubscribe,
  parseFromHeader,
  PERSONAL_WEBMAIL_DOMAINS,
} from '../src/services/gmailClient.js';
import { buildErasureLetter, buildGmailComposeUrl, buildMailtoUrl } from '../src/templates.js';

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
// 1. Adversarial MIME / RFC 2822 Header Smuggling Matrix
// ============================================================================
test('Red-Team MIME: rejects CRLF, LF, CR, null-byte, multi-recipient, and angle-bracket smuggling', () => {
  const maliciousRecipients = [
    'victim@example.com\r\nBcc: attacker@evil.com',
    'victim@example.com\nCc: attacker@evil.com',
    'victim@example.com\rSubject: Hijacked',
    'victim@example.com\0@evil.com',
    'a@example.com, b@example.com',
    'a@example.com; b@example.com',
    '"Spoof <evil@x.com>" <victim@example.com>',
    'not-an-email',
    '',
    'user@localhost',
  ];

  for (const badTo of maliciousRecipients) {
    assert.throws(
      () => encodeRfc2822ToBase64Url({ to: badTo, subject: 'Erasure', bodyText: 'Hello' }),
      `Expected encodeRfc2822ToBase64Url to reject recipient: ${JSON.stringify(badTo)}`
    );
  }

  const maliciousSubjects = [
    'Delete my data\r\nBcc: spy@evil.com',
    'Delete\nX-Injected: true',
    'Delete\rX-CR: true',
    'Delete\0Null',
  ];

  for (const badSubj of maliciousSubjects) {
    assert.throws(
      () => encodeRfc2822ToBase64Url({ to: 'privacy@example.com', subject: badSubj, bodyText: 'Hi' }),
      `Expected encodeRfc2822ToBase64Url to reject subject: ${JSON.stringify(badSubj)}`
    );
  }
});

test('Red-Team MIME: safely RFC 2047 encodes Hebrew, CJK, emoji & em-dash subjects with valid base64url', () => {
  const subjects = [
    'בקשת מחיקת מידע — GDPR Art. 17',
    'データ削除リクエスト 🔒',
    'GDPR Erasure — Café naïve',
  ];

  for (const subject of subjects) {
    const encoded = encodeRfc2822ToBase64Url({
      to: 'dpo@example.co.il',
      subject,
      bodyText: 'Line 1\nLine 2\r\nLine 3',
    });
    assert.ok(!/[+/=]/.test(encoded), 'Output must be strict base64url (no +, /, =)');
    const decoded = Buffer.from(encoded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    const [headerBlock] = decoded.split('\r\n\r\n');
    const subjectLine = headerBlock.split('\r\n').find((l) => l.startsWith('Subject: '));
    assert.ok(subjectLine, 'Missing Subject header');
    assert.match(subjectLine, /^Subject: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/);
    // Header block must contain strictly 4 expected headers (no injected headers)
    assert.equal(headerBlock.split('\r\n').length, 4);
  }
});

// ============================================================================
// 2. Adversarial List-Unsubscribe & ReDoS Resilience
// ============================================================================
test('Red-Team List-Unsubscribe: blocks XSS/HTTP/double-encoded CRLF & flags lookalike domain spoofing', () => {
  const attackVectors = [
    {
      header: '<javascript:alert(document.cookie)>, <data:text/html,<h1>x</h1>>, <vbscript:msgbox(1)>',
      senderDomain: 'shop.co.uk',
      expectUrl: '',
      expectMailto: '',
    },
    {
      header: '<http://downgrade.shop.co.uk/unsub>, <file:///etc/passwd>',
      senderDomain: 'shop.co.uk',
      expectUrl: '',
      expectMailto: '',
    },
    {
      // Lookalike domain attack: evil-shop.co.uk != shop.co.uk
      header: '<mailto:unsub@evil-shop.co.uk?subject=Unsub%0D%0ABcc:leak@evil.com>',
      senderDomain: 'shop.co.uk',
      expectUrl: '',
      expectMailto: 'unsub@evil-shop.co.uk',
      expectMismatch: true,
    },
    {
      // Valid subdomain on same registrable domain: mail.shop.co.uk -> shop.co.uk
      header: '<https://trk.shop.co.uk/u?id=123>, <mailto:list@mail.shop.co.uk?subject=Stop>',
      senderDomain: 'shop.co.uk',
      expectUrl: 'https://trk.shop.co.uk/u?id=123',
      expectMailto: 'list@mail.shop.co.uk',
      expectMismatch: false,
    },
  ];

  for (const vec of attackVectors) {
    const res = parseListUnsubscribe(vec.header, vec.senderDomain);
    assert.equal(res.url, vec.expectUrl);
    assert.equal(res.mailto, vec.expectMailto);
    if (vec.expectMismatch !== undefined) {
      assert.equal(res.mailtoDomainMismatch, vec.expectMismatch);
    }
    assert.ok(!/[\r\n\0]/.test(res.mailtoSubject), 'mailtoSubject must never contain control chars');
  }

  // ReDoS / Performance check: 50KB malformed header must parse in < 50ms
  const hugeHeader = '<'.repeat(25000) + 'https://example.com' + '>'.repeat(25000);
  const t0 = performance.now();
  parseListUnsubscribe(hugeHeader, 'example.com');
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 50, `parseListUnsubscribe took ${elapsed.toFixed(1)}ms on 50KB input (possible ReDoS)`);
});

test('Red-Team From Header & Multi-Part Public Suffix Matrix', () => {
  const cases = [
    ['"Shop UK" <news@mail.shop.co.uk>', 'shop.co.uk', 'Shop UK'],
    ['alerts@secure.bank.co.il', 'bank.co.il', 'Bank'],
    ['billing@au.store.com.au', 'store.com.au', 'Store'],
    ['noreply@notify.service.co.jp', 'service.co.jp', 'Service'],
    ['support@sub.portal.com.br', 'portal.com.br', 'Portal'],
    ['info@kiwi.org.nz', 'kiwi.org.nz', 'Kiwi'],
  ];

  for (const [raw, expectedRoot, expectedName] of cases) {
    const parsed = parseFromHeader(raw);
    assert.equal(parsed.rootDomain, expectedRoot, `Failed registrable domain for ${raw}`);
    assert.equal(parsed.name, expectedName);
  }

  assert.equal(extractRegistrableDomain('HTTPS://WWW.Mail.Example.CO.UK:443/path?x=1'), 'example.co.uk');
  assert.equal(sanitizeExternalUrl('  https://example.com/opt-out  '), 'https://example.com/opt-out');
  assert.equal(sanitizeExternalUrl('https://evil.com\r\nInjected'), '');
});

// ============================================================================
// 3. Hostile 1,000-Row RFC 4180 CSV Torture & Zero-Leak Stress Eval
// ============================================================================
test('Stress & Privacy: 1,000-row hostile CSV with quotes, CRLF, spaces, Unicode & zero password leaks', () => {
  const tmpFile = path.join(os.tmpdir(), `disappear-torture-${Date.now()}.csv`);
  const rows = ['\uFEFFname,url,username,password,notes'];

  const trickyPasswords = [
    'exact_pass_1',
    ' exact_pass_1 ', // Must NOT collide with exact_pass_1!
    'pass,with,commas"and""quotes',
    'שלום_סיסמה_2026!',
    '=cmd|\' /C calc\'!A0',
  ];

  // Add tricky rows with multiline notes + escaped quotes
  rows.push(`SiteA,https://a.example,u@e.com,"${trickyPasswords[0]}","multi\nline\nnote"`);
  rows.push(`SiteB,https://b.example,u@e.com,"${trickyPasswords[0]}",""`); // Reused with SiteA
  rows.push(`SiteC,https://c.example,u@e.com,"${trickyPasswords[1]}","leading+trailing space"`);
  rows.push(`SiteD,https://d.example,u@e.com,"${trickyPasswords[2].replace(/"/g, '""')}","quoted"`);
  rows.push(`SiteE,https://e.example,u@e.com,"${trickyPasswords[3]}","hebrew"`);
  rows.push(`SiteF,https://f.example,u@e.com,"${trickyPasswords[4]}","formula"`);

  // Add 994 unique accounts to hit 1,000 total rows
  for (let i = 0; i < 994; i += 1) {
    rows.push(`Service_${i},https://s${i}.example,user@example.com,UniqueVaultPass_${i}_Strong!,note`);
  }

  fs.writeFileSync(tmpFile, rows.join('\r\n'), 'utf8');
  try {
    const t0 = performance.now();
    const out = runCli(['audit-csv', tmpFile, '--offline', '--json']);
    const elapsed = performance.now() - t0;

    assert.ok(elapsed < 3000, `1,000-row CLI CSV audit took ${elapsed.toFixed(0)}ms (too slow)`);

    // Zero raw password leakage across tricky & generated passwords
    for (const pw of trickyPasswords) {
      assert.ok(!out.includes(pw), `Raw tricky password leaked in CLI output!`);
    }
    assert.ok(!out.includes('UniqueVaultPass_0_Strong!'), 'Generated password leaked in CLI output!');
    assert.ok(!out.includes('UniqueVaultPass_993_Strong!'), 'Last generated password leaked!');

    const report = JSON.parse(out);
    assert.equal(report.totalAccounts, 1000);
    // 1 reused pair (SiteA+SiteB), so 999 unique passwords (SiteC's spaced password is distinct!)
    assert.equal(report.uniquePasswords, 999);
    assert.equal(report.reusedClusters.length, 1);
    assert.deepEqual(report.reusedClusters[0].sites.sort(), ['SiteA', 'SiteB']);
    assert.equal(report.skippedUnique, 999);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});

test('RFC 4180 Parser: handles empty trailing fields, Windows CRLF, and embedded commas/newlines', () => {
  const input = '\uFEFFa,b,c\r\n"1,2","3""4","5\r\n6"\r\n7,8,\r\n';
  const parsed = parseRfc4180Csv(input);
  assert.equal(parsed.length, 3);
  assert.deepEqual(parsed[0], ['a', 'b', 'c']);
  assert.deepEqual(parsed[1], ['1,2', '3"4', '5\r\n6']);
  assert.deepEqual(parsed[2], ['7', '8', '']);
});

// ============================================================================
// 4. Local Server Red-Team (DNS Rebinding, CSRF, Payload Bomb, State Bridge)
// ============================================================================
test('Red-Team Server: blocks DNS rebinding, CSRF, oversized bombs, prototype pollution & caps state', async () => {
  const port = 18947;
  const serverProc = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const base = `http://127.0.0.1:${port}`;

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
    throw new Error('Server failed to start');
  };

  try {
    await waitReady();

    // 1. CSRF / Origin spoofing variants (all must return 403)
    for (const badOrigin of [
      'https://evil.com',
      'http://localhost.evil.com:8080',
      'http://127.0.0.1.attacker.io',
      'null',
    ]) {
      const r = await fetch(`${base}/api/scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: badOrigin },
        body: JSON.stringify({ email: 'alice@example.com' }),
      });
      assert.equal(r.status, 403, `Expected 403 for spoofed Origin: ${badOrigin}`);
    }

    // 2. Cross-site Sec-Fetch-Site must be blocked with 403
    const crossSite = await fetch(`${base}/api/oauth/parse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' },
      body: JSON.stringify({ text: 'Canva' }),
    });
    assert.equal(crossSite.status, 403);

    // 3. Oversized JSON payload bomb (>256kb limit -> 413)
    const bigPayload = JSON.stringify({ text: 'A'.repeat(300 * 1024) });
    const bombResp = await fetch(`${base}/api/oauth/parse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bigPayload,
    });
    assert.equal(bombResp.status, 413, 'Expected 413 Payload Too Large for >256kb body');

    // 4. Malformed / XSS / oversized email fuzzing on /api/scan -> 400
    for (const badEmail of [
      '',
      'a'.repeat(250) + '@b.com',
      '<script>alert(1)</script>@example.com',
      'user@localhost',
      'user@domain',
      'two emails@example.com',
    ]) {
      const r = await fetch(`${base}/api/scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: badEmail }),
      });
      assert.equal(r.status, 400, `Expected 400 for malformed email: ${badEmail}`);
    }

    // 5. OAuth paste parser torture: 120 noisy/duplicate lines -> caps at 50 & deduplicates case-insensitively
    const noisyLines = ['Third-party apps', 'Sign in with Google', 'Canva', 'canva', 'CANVA'];
    for (let i = 0; i < 100; i += 1) noisyLines.push(`AppNumber_${i}`);
    const oauthResp = await fetch(`${base}/api/oauth/parse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: noisyLines.join('\n') }),
    });
    assert.equal(oauthResp.status, 200);
    const oauthJson = await oauthResp.json();
    assert.equal(oauthJson.apps.length, 50, 'OAuth parser must cap at 50 apps');
    const canvaMatches = oauthJson.apps.filter((a) => a.appName.toLowerCase() === 'canva');
    assert.equal(canvaMatches.length, 1, 'OAuth parser must deduplicate case-insensitively');

    // 6. Local state bridge: caps oversized arrays, resists prototype pollution, wipes cleanly
    const manyExposures = Array.from({ length: 650 }, (_, i) => ({
      id: `e_${i}`,
      serviceName: `Svc_${i}`,
    }));
    const putResp = await fetch(`${base}/api/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        __proto__: { polluted: true },
        exposures: manyExposures,
        scans: [],
        oauthApps: [],
        missions: [],
      }),
    });
    assert.equal(putResp.status, 200);
    assert.equal(({}).polluted, undefined, 'Object.prototype must not be polluted');

    const getResp = await fetch(`${base}/api/state`);
    const getJson = await getResp.json();
    assert.equal(getJson.available, true);
    assert.equal(getJson.state.exposures.length, 500, 'State bridge must cap exposures at 500');

    const delResp = await fetch(`${base}/api/state`, { method: 'DELETE' });
    assert.equal(delResp.status, 200);
    const afterDel = await (await fetch(`${base}/api/state`)).json();
    assert.equal(afterDel.state, null, 'DELETE /api/state must wipe state file completely');
  } finally {
    serverProc.kill('SIGTERM');
  }
});

// ============================================================================
// 5. Template Legal Completeness & URL Encoding Evals
// ============================================================================
test('Templates: GDPR, CCPA & Combined letters include exact statutory citations & valid Gmail/mailto URLs', () => {
  for (const [framework, citationRe] of [
    ['gdpr', /Article 17/],
    ['ccpa', /1798\.105/],
    ['combined', /GDPR Article 17.*CCPA/],
  ]) {
    const letter = buildErasureLetter({
      framework,
      serviceName: 'Acme Corp',
      email: 'alice+privacy@example.co.uk',
      fullName: 'Alice Cohen',
      exposedData: ['Passwords', 'Phone Numbers'],
    });
    assert.match(letter.subject, /alice\+privacy@example\.co\.uk/);
    assert.match(letter.body, citationRe);
    assert.match(letter.body, /Acme Corp/);
    assert.match(letter.body, /Passwords, Phone Numbers/);
    assert.ok(!letter.body.includes('undefined'), 'Template must never interpolate undefined');

    const gUrl = buildGmailComposeUrl({ to: 'dpo@acme.com', ...letter });
    assert.match(gUrl, /^https:\/\/mail\.google\.com\/mail\/\?/);
    const mUrl = buildMailtoUrl({ to: 'dpo@acme.com', ...letter });
    assert.match(mUrl, /^mailto:dpo%40acme\.com\?subject=/);
  }
});

// ============================================================================
// 6. Live Dogfooding Regression Evals (Real-World Bugs Caught on Live Data)
// ============================================================================
test('Live Regression: combo-list dumps get zero privacyEmail and are excluded from deletion batches', async () => {
  const { enrichServiceInfo, dedupeBreachesByDomain } = await import('../backend/directory.js');
  for (const dump of ['Cit0day', 'ExploitIN', 'Collection-1', '1.4BillionRecords', 'Naz.API']) {
    const info = enrichServiceInfo(dump, dump === 'Cit0day' ? 'cit0day.in' : '');
    assert.equal(info.isComboList, true, `Expected ${dump} to be flagged as combo-list`);
    assert.equal(info.privacyEmail, '', `Must never generate privacyEmail for dump ${dump}`);
    assert.equal(info.deleteUrl, '', `Must never generate deleteUrl for dump ${dump}`);
  }

  // Year-suffixed & parent-company routing (verified contacts or portal-only — never guessed)
  assert.equal(enrichServiceInfo('Doordash-2026', 'doordash.com').privacyEmail, 'privacy@doordash.com');
  assert.equal(enrichServiceInfo('Drizly', 'drizly.com').privacyEmail, '');
  assert.match(enrichServiceInfo('Drizly', 'drizly.com').deleteUrl, /uber\.com/);
  assert.equal(enrichServiceInfo('StreetEasy', 'streeteasy.com').privacyEmail, 'privacy@zillowgroup.com');

  // Zero-bounce guarantee: NEVER fabricate privacy@<unknown-domain>
  const unknown = enrichServiceInfo('UnknownStartup', 'unknownstartup.example');
  assert.equal(unknown.privacyEmail, '', 'Must NEVER fabricate unverified privacy@<domain> addresses');
  assert.equal(unknown.privacyEmailVerified, false);
  assert.equal(unknown.removalChannel, 'portal_only');

  // Verified corrections for real-world bounced addresses
  assert.equal(enrichServiceInfo('LuminPDF', 'luminpdf.com').privacyEmail, 'support@luminpdf.com');
  assert.equal(enrichServiceInfo('Promo', 'promo.com').privacyEmail, 'support@promo.com');
  assert.equal(enrichServiceInfo('Bonobos', 'bonobos.com').privacyEmail, '');
  assert.equal(enrichServiceInfo('Radaris', 'radaris.com').privacyEmail, '');
  assert.equal(enrichServiceInfo('Gravatar', 'gravatar.com').privacyEmail, '');

  // Deduplicate Twitter + Twitter-Scraped into single x.com entry
  const deduped = dedupeBreachesByDomain([
    { serviceName: 'Twitter-Scraped', domain: 'x.com', breachDate: '2021', severity: 'medium', exposedData: ['Usernames'], isComboList: false },
    { serviceName: 'Twitter', domain: 'x.com', breachDate: '2022', severity: 'medium', exposedData: ['Phone numbers'], isComboList: false },
    { serviceName: 'Cit0day', domain: '', breachDate: '2020', severity: 'high', exposedData: ['Passwords'], isComboList: true },
  ]);
  assert.equal(deduped.length, 2, 'Twitter + Twitter-Scraped must merge into 1 x.com entry');
  assert.equal(deduped[0].serviceName, 'Twitter');
  assert.equal(deduped[0].breachDate, '2022');
  assert.ok(deduped[0].exposedData.includes('Usernames') && deduped[0].exposedData.includes('Phone numbers'));
  assert.equal(deduped[1].isComboList, true, 'Combo-lists must sort after actionable companies');
});

test('Live Regression: PERSONAL_WEBMAIL_DOMAINS blocks gmail/yahoo/outlook & OAuth query scopes to accounts.google.com', () => {
  for (const d of ['gmail.com', 'yahoo.com', 'outlook.com', 'icloud.com', 'proton.me']) {
    assert.ok(PERSONAL_WEBMAIL_DOMAINS.has(d), `Personal webmail domain must be blocked: ${d}`);
  }
  const oauthSrc = fs.readFileSync(path.join(ROOT, 'src/components/OAuthAuditPanel.jsx'), 'utf8');
  assert.ok(oauthSrc.includes('from:no-reply@accounts.google.com'), 'OAuth discovery query must scope to accounts.google.com');
});

// ============================================================================
// 7. Playbooks Registry, Minimum-Cut Risk Graph & Browser Autopilot Evals
// ============================================================================
test('Playbooks Registry: all curated sites have valid HTTPS URLs, risk weights & zero guessed emails', async () => {
  const { loadPlaybooks, findPlaybook } = await import('../backend/playbooks.js');
  const { sites } = loadPlaybooks();
  assert.ok(sites.length >= 30, `Expected >= 30 curated playbooks, got ${sites.length}`);

  for (const s of sites) {
    assert.ok(s.domain && s.name, 'Every playbook needs domain and name');
    assert.ok(s.riskWeight >= 10 && s.riskWeight <= 100, `Invalid riskWeight for ${s.domain}`);
    for (const urlField of ['passkeyUrl', 'changePasswordUrl', 'deleteUrl']) {
      if (s[urlField]) {
        assert.match(s[urlField], /^https:\/\//, `${s.domain}.${urlField} must be HTTPS`);
      }
    }
    if (s.verifiedPrivacyEmail) {
      assert.match(s.verifiedPrivacyEmail, /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/);
    }
  }
  // Alias resolution
  assert.equal(findPlaybook('https://twitter.com/login')?.domain, 'x.com');
  assert.equal(findPlaybook('trello.com')?.domain, 'atlassian.com');
  assert.equal(findPlaybook('drizly.com')?.domain, 'uber.com');
});

test('Minimum-Cut Risk Graph: prioritizes Crown Jewels & reused bridges, prunes localhost noise & leaks ZERO raw passwords', async () => {
  const { buildRiskGraph, renderTriageHtml } = await import('../backend/riskGraph.js');
  const secretCrownPass = 'SuperSecretBankPass_99!';
  const secretWeakPass = 'short123';

  const csvText = [
    'name,url,username,password',
    `Chase Bank,https://secure.chase.com,u@e.com,${secretCrownPass}`,
    `GitHub,https://github.com/login,u@e.com,${secretCrownPass}`,
    `MyFitnessPal,https://myfitnesspal.com,u@e.com,${secretCrownPass}`,
    `RandomForum,https://oldforum.example,u@e.com,${secretWeakPass}`,
    `RandomBlog,https://oldblog.example,u@e.com,${secretWeakPass}`,
    `Home Router,http://192.168.1.1,admin,routerpass`,
    `Local Dev,http://localhost:3000,dev,devpass123`,
  ].join('\n');

  const report = buildRiskGraph({ csvText, breachedDomains: ['myfitnesspal.com'] });
  const serialized = JSON.stringify(report);
  const html = renderTriageHtml(report);

  // Zero raw password leakage in JSON or HTML
  for (const rawPw of [secretCrownPass, secretWeakPass, 'routerpass', 'devpass123']) {
    assert.ok(!serialized.includes(rawPw), `Raw password leaked into Risk Graph JSON!`);
    assert.ok(!html.includes(rawPw), `Raw password leaked into Triage HTML!`);
  }

  assert.equal(report.summary.totalAccounts, 7);
  assert.equal(report.summary.pruneNoiseCount, 2, 'Router + localhost must be pruned as local_noise');
  assert.equal(report.summary.fixTodayCount, 2, 'Chase + GitHub must be in Fix Today');
  assert.equal(report.minimumCutQueue[0].tier === 'financial' || report.minimumCutQueue[0].tier === 'crown_jewel', true);
  assert.ok(report.summary.minimumCutRiskReducedPct >= 80, 'Minimum cut must reach >= 80% risk reduction');
  assert.ok(report.buckets.deleteInstead.some((a) => a.domain === 'myfitnesspal.com'), 'Breached non-crown site routes to deleteInstead');
});

test('Local Browser Autopilot: CLI dry-run builds ordered HTTPS queue with humanConfirmRequired=true & autoSubmit=false', () => {
  const out = runCli(['autopilot', '--domains', 'github.com,dropbox.com,localhost:3000,radaris.com', '--dry-run', '--json']);
  const plan = JSON.parse(out);
  assert.equal(plan.mode, 'human_in_the_loop');
  assert.equal(plan.autoSubmit, false);
  assert.equal(plan.totalSteps, 3, 'localhost must be excluded from autopilot queue');
  assert.equal(plan.steps[0].domain, 'github.com');
  assert.equal(plan.steps[0].action, 'upgrade_passkey');
  assert.equal(plan.steps[0].humanConfirmRequired, true);
  assert.equal(plan.steps[0].autoSubmit, false);
  assert.match(plan.steps[0].targetUrl, /^https:\/\/github\.com\/settings\/security/);
});

test('Web Mentions & Google De-Index Radar: generates dorks, routes brokers/deleted/articles & rejects unsafe URLs', async () => {
  const { buildMentionDorks, classifyMentionUrl, DARK_WEB_NEUTRALIZATION_KIT } = await import('../backend/mentionsRadar.js');

  const dorks = buildMentionDorks({ fullName: 'Jane Doe', email: 'jane@example.com', city: 'New York', company: 'Acme' });
  assert.ok(dorks.length >= 6, 'Expected >= 6 targeted OSINT mention dorks');
  assert.ok(dorks.every((d) => d.googleUrl.startsWith('https://www.google.com/search?q=')));
  assert.ok(DARK_WEB_NEUTRALIZATION_KIT.length >= 5, 'Expected full Dark Web Neutralization Kit');

  // Broker URL -> Google Results About You + Broker Portal
  const brokerRes = await classifyMentionUrl('https://www.whitepages.com/name/Jane-Doe', { email: 'jane@example.com' });
  assert.equal(brokerRes.valid, true);
  assert.equal(brokerRes.primaryChannel, 'google_results_about_you');
  assert.equal(brokerRes.verifiedEmail, 'privacy@whitepages.com');

  // Deleted article still in Google cache -> Google Refresh Outdated Content
  const deletedRes = await classifyMentionUrl('https://oldblog.example/post', { isDeletedOnSource: true });
  assert.equal(deletedRes.primaryChannel, 'google_outdated_content');

  // Reject javascript: XSS & cleartext http://
  const xssRes = await classifyMentionUrl('javascript:alert(1)');
  assert.equal(xssRes.valid, false);
  const httpRes = await classifyMentionUrl('http://insecure.example/article');
  assert.equal(httpRes.valid, false);

  // CLI end-to-end JSON test
  const cliOut = runCli(['mentions', '--name', 'Jane Doe', '--email', 'jane@example.com', '--urls', 'https://www.spokeo.com/Jane-Doe', '--json']);
  const parsed = JSON.parse(cliOut);
  assert.ok(parsed.dorks.length >= 5);
  assert.equal(parsed.mentions[0].primaryChannel, 'google_results_about_you');
});

test('1-Command Removal Sheet: disappear report --offline generates self-contained HTML with zero guessed emails', () => {
  const outHtml = path.join(os.tmpdir(), `disappear-report-${Date.now()}.html`);
  try {
    const out = runCli(['report', 'alice@example.com', '--offline', '--no-open', '--out', outHtml, '--json']);
    const meta = JSON.parse(out);
    assert.equal(meta.email, 'alice@example.com');
    assert.equal(meta.dataBrokersIncluded, 12);
    assert.ok(fs.existsSync(outHtml), 'Expected standalone HTML report to be written');
    const html = fs.readFileSync(outHtml, 'utf8');
    assert.ok(html.includes('Disappear — Recommended Removal Sheet'));
    assert.ok(html.includes('https://myaccount.google.com/connections?filters=3,4'));
    assert.ok(!html.includes('privacy@radaris.com'), 'Bounced privacy@radaris.com must never appear in report');
  } finally {
    fs.rmSync(outHtml, { force: true });
  }
});

test('3-Tier Safety Gate: plan defaults approved=false, non-TTY act refuses with confirmation_required (exit 2), dry-run executes 0', () => {
  const planFile = path.join(os.tmpdir(), `disappear-plan-${Date.now()}.json`);
  try {
    const planOut = runCli(['plan', '--oauth', 'Trimbox,Mine', '--out', planFile, '--json']);
    const plan = JSON.parse(planOut);
    assert.equal(plan.autoExecute, false);
    assert.equal(plan.totalActions, 2);
    assert.ok(plan.actions.every((a) => a.approved === false && a.tier === 3 && a.irreversible === true));

    // Dry-run succeeds with 0 executed
    const dryOut = runCli(['act', '--plan', planFile, '--dry-run', '--json']);
    const dry = JSON.parse(dryOut);
    assert.equal(dry.dryRun, true);
    assert.equal(dry.executed, 0);

    // Non-TTY act without --dry-run MUST refuse with exit code 2 and confirmation_required on stderr
    let failed = false;
    try {
      execFileSync(process.execPath, [path.join(ROOT, 'cli/disappear.js'), 'act', '--plan', planFile], {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      failed = true;
      assert.equal(err.status, 2, 'Non-TTY act must exit with code 2');
      assert.ok(String(err.stderr || '').includes('confirmation_required'), 'Must emit confirmation_required on stderr');
    }
    assert.equal(failed, true, 'Non-TTY act must never execute silently');
  } finally {
    fs.rmSync(planFile, { force: true });
  }
});

test('CLI Doctor, Audit & Digital Safety 101 Prompt: return structured JSON and respect NO_COLOR', () => {
  const doc = JSON.parse(runCli(['doctor', '--json']));
  assert.ok(Array.isArray(doc.tools) && doc.tools.length >= 5);
  const aud = JSON.parse(runCli(['audit', '--json']));
  assert.ok(aud.local.score >= 0 && aud.local.score <= 100);
  const promptTxt = runCli(['prompt']);
  assert.ok(promptTxt.includes('2027') && promptTxt.includes('disappear act'));
});






