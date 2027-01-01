import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const PATH_DIRS = (process.env.PATH || '').split(path.delimiter).filter(Boolean);

function hasBinaryInPath(bin) {
  for (const dir of PATH_DIRS) {
    const full = path.join(dir, bin);
    try {
      fs.accessSync(full, fs.constants.X_OK);
      return true;
    } catch {
      // continue
    }
  }
  return false;
}

async function safeExecAsync(cmd, args, timeout = 3500) {
  try {
    const { stdout } = await execFileAsync(cmd, args, { encoding: 'utf8', timeout });
    return { ok: true, out: stdout.trim() };
  } catch {
    return { ok: false, out: '' };
  }
}

/**
 * Ultra-fast Local OS, SSH & Git Secret Hygiene Audit (<5ms default, zero secret values read).
 */
export async function auditLocalMachine({ live = false } = {}) {
  const platform = process.platform;
  const home = os.homedir();
  const checks = [];

  if (platform === 'darwin' && live) {
    const [fv, fw] = await Promise.all([
      safeExecAsync('fdesetup', ['status'], 2500),
      safeExecAsync('/usr/libexec/ApplicationFirewall/socketfilterfw', ['--getglobalstate'], 2500),
    ]);
    checks.push({
      id: 'disk_encryption',
      title: 'macOS FileVault Disk Encryption',
      status: fv.ok && /FileVault is On/i.test(fv.out) ? 'pass' : 'warn',
      detail: fv.ok && /FileVault is On/i.test(fv.out) ? 'FileVault is On.' : 'Verify FileVault is On in System Settings → Privacy & Security.',
      weight: 15,
    });
    checks.push({
      id: 'firewall',
      title: 'macOS Application Firewall',
      status: fw.ok && /enabled/i.test(fw.out) ? 'pass' : 'warn',
      detail: fw.ok && /enabled/i.test(fw.out) ? 'Firewall is enabled.' : 'Enable Firewall in System Settings → Network → Firewall.',
      weight: 10,
    });
  } else {
    checks.push({
      id: 'disk_encryption',
      title: 'Full-Disk Encryption & OS Firewall',
      status: 'info',
      detail: `Platform: ${platform}. Pass --live on macOS to probe FileVault/Firewall directly.`,
      weight: 15,
    });
  }

  // Instant in-process ~/.ssh permissions & algorithm audit (never reads private key contents)
  const sshDir = path.join(home, '.ssh');
  if (fs.existsSync(sshDir)) {
    const mode = (fs.statSync(sshDir).mode & 0o777).toString(8);
    checks.push({
      id: 'ssh_dir_perms',
      title: '~/.ssh Directory Permissions',
      status: mode === '700' ? 'pass' : 'fail',
      detail: mode === '700' ? '~/.ssh is strictly 0700.' : `~/.ssh permissions are 0${mode} — tighten with chmod 700 ~/.ssh`,
      weight: 10,
    });
    const pubKeys = fs.readdirSync(sshDir).filter((f) => f.endsWith('.pub'));
    const legacy = pubKeys.filter((f) => /id_dsa|id_rsa/i.test(f));
    checks.push({
      id: 'ssh_key_hygiene',
      title: 'SSH Key Algorithms',
      status: legacy.length === 0 ? 'pass' : 'warn',
      detail:
        pubKeys.length === 0
          ? 'No SSH public keys found.'
          : legacy.length > 0
          ? `Legacy key(s): ${legacy.join(', ')}. Prefer ed25519.`
          : 'Modern ed25519 SSH key(s) present.',
      weight: 10,
    });
  } else {
    checks.push({ id: 'ssh_dir_perms', title: 'SSH Keys', status: 'pass', detail: 'No ~/.ssh directory present.', weight: 10 });
  }

  // Instant in-process .env + .gitignore check
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, '.env'))) {
    const gi = fs.existsSync(path.join(cwd, '.gitignore')) ? fs.readFileSync(path.join(cwd, '.gitignore'), 'utf8') : '';
    const ignored = /(^|\n)\s*\.env(\s|$|\*)/m.test(gi);
    checks.push({
      id: 'env_gitignore',
      title: 'Local .env Ignored by Git',
      status: ignored ? 'pass' : 'fail',
      detail: ignored ? '.env is safely matched in .gitignore.' : '.env exists but is NOT in .gitignore!',
      weight: 15,
    });
  }

  // Fast git ls-files check only when inside a git repo
  if (fs.existsSync(path.join(cwd, '.git'))) {
    const tracked = await safeExecAsync('git', ['ls-files'], 2000);
    if (tracked.ok) {
      const risky = tracked.out
        .split(/\r?\n/)
        .filter((f) => /(^|\/)(\.env(\..+)?|id_rsa|id_dsa|.*\.pem|.*\.key|credentials\.json|service[-_]?account.*\.json)$/i.test(f) && !/\.example$|\.sample$/i.test(f));
      checks.push({
        id: 'git_tracked_secrets',
        title: 'Git-Tracked Sensitive Files',
        status: risky.length === 0 ? 'pass' : 'fail',
        detail: risky.length === 0 ? 'No tracked .env, private key, or credential files.' : `Tracked sensitive file(s): ${risky.slice(0, 5).join(', ')}`,
        weight: 20,
      });
    }
  }

  let maxPts = 0;
  let earnedPts = 0;
  for (const ch of checks) {
    maxPts += ch.weight;
    if (ch.status === 'pass') earnedPts += ch.weight;
    else if (ch.status === 'info') earnedPts += Math.round(ch.weight * 0.6);
    else if (ch.status === 'warn') earnedPts += Math.round(ch.weight * 0.3);
  }

  return {
    auditedAt: new Date().toISOString(),
    platform,
    nodeVersion: process.version,
    score: maxPts > 0 ? Math.round((earnedPts / maxPts) * 100) : 50,
    checks,
  };
}

/**
 * Instant (<2ms) Local CLI Doctor via in-process $PATH scan.
 * Pass `{ live: true }` to additionally fetch live read-only GitHub account stats in parallel.
 */
export async function runDoctorAndDevAudit({ live = false } = {}) {
  const home = os.homedir();
  const probes = [
    { id: 'gh', name: 'GitHub CLI (gh)', bin: 'gh' },
    { id: 'gmail', name: 'Gmail CLI (gmail)', bin: 'gmail' },
    { id: 'gdrive', name: 'Google Drive CLI (gdrive)', bin: 'gdrive' },
    { id: 'gcalendar', name: 'Google Calendar CLI (gcalendar)', bin: 'gcalendar' },
    { id: 'gcloud', name: 'Google Cloud (gcloud)', bin: 'gcloud' },
    { id: 'wrangler', name: 'Cloudflare (wrangler)', bin: 'wrangler' },
    { id: 'supabase', name: 'Supabase CLI', bin: 'supabase' },
    { id: 'stripe', name: 'Stripe CLI', bin: 'stripe' },
  ];

  const tools = probes.map((p) => ({
    id: p.id,
    name: p.name,
    status: hasBinaryInPath(p.bin) ? 'ready' : 'missing',
  }));

  let liveGithub = null;
  if (live && tools.find((t) => t.id === 'gh')?.status === 'ready') {
    const [userRes, keysRes] = await Promise.all([
      safeExecAsync('gh', ['api', 'user', '--jq', '{login, two_factor_authentication, public_repos, owned_private_repos}'], 4000),
      safeExecAsync('gh', ['api', 'user/keys', '--jq', 'length'], 4000),
    ]);
    if (userRes.ok && userRes.out) {
      try {
        const u = JSON.parse(userRes.out);
        liveGithub = {
          login: u.login || '',
          twoFactorEnabled: u.two_factor_authentication ?? null,
          publicRepos: u.public_repos ?? 0,
          privateRepos: u.owned_private_repos ?? 0,
          sshKeyCount: keysRes.ok ? Number.parseInt(keysRes.out, 10) || 0 : null,
        };
      } catch {
        // ignore
      }
    }
  }

  return {
    auditedAt: new Date().toISOString(),
    nodeVersion: process.version,
    auditLogPath: path.join(home, '.disappear', 'audit.log'),
    tools,
    liveGithub,
    devPlaybooks: [
      { platform: 'GitHub', url: 'https://github.com/settings/security', checks: ['Passkey / Hardware Key 2FA', 'Expiring fine-grained PATs', 'Secret Scanning + Push Protection'] },
      { platform: 'Cloudflare', url: 'https://dash.cloudflare.com/profile/authentication', checks: ['Passkey / Hardware Key 2FA', 'Scoped expiring API Tokens', 'DNSSEC + Email Routing aliases'] },
      { platform: 'Supabase', url: 'https://supabase.com/dashboard', checks: ['RLS enabled on every public table', 'No service_role in frontend/git', 'Audit public Storage buckets'] },
      { platform: 'Stripe', url: 'https://dashboard.stripe.com/apikeys', checks: ['Restricted API Keys only', 'Webhook signature verification', 'Team 2FA + payout alerts'] },
    ],
  };
}

function parseJsonOrLines(text) {
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed.messages)) return parsed.messages;
    if (Array.isArray(parsed.files)) return parsed.files;
    if (Array.isArray(parsed.items)) return parsed.items;
    if (Array.isArray(parsed.events)) return parsed.events;
    return [parsed];
  } catch {
    return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  }
}

/**
 * Read-only Google Workspace Privacy Audit (Onboarding Auth + Gmail + Drive + Calendar).
 * Every integration is optional: returns instant zero-auth fallbacks when a CLI is absent.
 */
export async function auditGoogleWorkspace({ live = false } = {}) {
  const gmailReady = hasBinaryInPath('gmail');
  const driveReady = hasBinaryInPath('gdrive');
  const calReady = hasBinaryInPath('gcalendar');

  const result = {
    auditedAt: new Date().toISOString(),
    liveMode: Boolean(live),
    onboarding: {
      gmail: { status: gmailReady ? 'ready' : 'not_connected', requiredScope: 'gmail.readonly (optional)' },
      drive: { status: driveReady ? 'ready' : 'not_connected', requiredScope: 'drive.metadata.readonly (optional)' },
      calendar: { status: calReady ? 'ready' : 'not_connected', requiredScope: 'calendar.readonly (optional)' },
      zeroBlockerNote: 'Every Google integration is 100% optional. Use the fallback URLs below if you prefer zero OAuth permissions.',
    },
    gmail: {
      connected: gmailReady,
      oauthAlerts: [],
      signupNotices: [],
      fallbackQueries: [
        'subject:"was granted access to your Google Account"',
        '("verify your email" OR "welcome to") -category:promotions',
        '"data breach" OR "security incident" OR "unauthorized access"',
      ],
      fallbackUrl: 'https://myaccount.google.com/connections?filters=3,4',
    },
    drive: {
      connected: driveReady,
      sensitiveFiles: [],
      fallbackSearchUrls: [
        { label: 'Sensitive Docs (passport / tax / SSN / password)', url: 'https://drive.google.com/drive/search?q=passport%20OR%20password%20OR%20ssn%20OR%20tax%20OR%20recovery' },
        { label: 'Shared Externally / Public Links', url: 'https://drive.google.com/drive/search?q=visibility:anyoneWithLink' },
      ],
    },
    calendar: {
      connected: calReady,
      upcomingEvents: [],
      fallbackUrl: 'https://calendar.google.com/calendar/u/0/r/settings',
    },
  };

  if (live) {
    const tasks = [];
    if (gmailReady) {
      tasks.push(
        safeExecAsync('gmail', ['search', 'subject:"was granted access to your Google Account"', '--max', '20', '--json'], 4000).then((r) => {
          if (r.ok) result.gmail.oauthAlerts = parseJsonOrLines(r.out).slice(0, 20);
        }),
        safeExecAsync('gmail', ['search', '"data breach" OR "security incident"', '--max', '20', '--json'], 4000).then((r) => {
          if (r.ok) result.gmail.signupNotices = parseJsonOrLines(r.out).slice(0, 20);
        }),
      );
    }
    if (driveReady) {
      tasks.push(
        safeExecAsync('gdrive', ['search', 'passport OR password OR recovery OR .env', '--max', '20', '--json'], 4000).then((r) => {
          if (r.ok) result.drive.sensitiveFiles = parseJsonOrLines(r.out).slice(0, 20);
        }),
      );
    }
    if (calReady) {
      tasks.push(
        safeExecAsync('gcalendar', ['list', '--max', '20', '--json'], 4000).then((r) => {
          if (r.ok) result.calendar.upcomingEvents = parseJsonOrLines(r.out).slice(0, 20);
        }),
      );
    }
    await Promise.all(tasks);
  }

  return result;
}

