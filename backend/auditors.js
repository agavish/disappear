import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

function hasBin(bin) {
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const exts = process.platform === 'win32' ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';').filter(Boolean) : [''];
  for (const dir of dirs) {
    for (const ext of exts) {
      const full = path.join(dir, `${bin}${ext}`);
      try {
        if (!fs.statSync(full).isFile()) continue;
        if (process.platform !== 'win32') fs.accessSync(full, fs.constants.X_OK);
        return true;
      } catch { /* next */ }
    }
  }
  return false;
}

async function safeExec(cmd, args, timeout = 3500, maxBuffer = 4 * 1024 * 1024) {
  try { return { ok: true, out: (await execFileAsync(cmd, args, { encoding: 'utf8', timeout, maxBuffer })).stdout.trim() }; }
  catch { return { ok: false, out: '' }; }
}

const parseList = (text) => {
  if (!text) return [];
  try {
    const p = JSON.parse(text);
    return Array.isArray(p) ? p : (p.messages || p.files || p.items || p.events || [p]);
  } catch { return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean); }
};

/** Strict minimal metadata projection — never leaks email bodies/snippets, Drive descriptions, or attendee lists. */
const projectGmail = (item) => (typeof item === 'object' && item ? { id: String(item.id || ''), date: String(item.date || item.internalDate || ''), subject: String(item.subject || '').slice(0, 140) } : { id: '', date: '', subject: String(item).slice(0, 140) });
const projectDrive = (item) => (typeof item === 'object' && item ? { id: String(item.id || ''), name: String(item.name || '').slice(0, 120), mimeType: String(item.mimeType || ''), isPublic: Boolean(item.shared || item.isPublic) } : { id: '', name: String(item).slice(0, 120), mimeType: '', isPublic: false });
const projectCalendar = (item) => (typeof item === 'object' && item ? { id: String(item.id || ''), summary: String(item.summary || '').slice(0, 120), visibility: String(item.visibility || 'default') } : { id: '', summary: String(item).slice(0, 120), visibility: 'default' });

export async function auditLocalMachine({ live = false } = {}) {
  const platform = process.platform, home = os.homedir(), cwd = process.cwd(), checks = [];
  if (platform === 'darwin' && live) {
    const [fv, fw] = await Promise.all([
      safeExec('/usr/bin/fdesetup', ['status'], 2500),
      safeExec('/usr/libexec/ApplicationFirewall/socketfilterfw', ['--getglobalstate'], 2500),
    ]);
    checks.push(
      { id: 'disk_encryption', title: 'macOS FileVault Disk Encryption', status: fv.ok && /FileVault is On/i.test(fv.out) ? 'pass' : 'warn', detail: fv.ok && /FileVault is On/i.test(fv.out) ? 'FileVault is On.' : 'Verify FileVault is On in System Settings.', weight: 15 },
      { id: 'firewall', title: 'macOS Application Firewall', status: fw.ok && /enabled/i.test(fw.out) ? 'pass' : 'warn', detail: fw.ok && /enabled/i.test(fw.out) ? 'Firewall is enabled.' : 'Enable Firewall in System Settings.', weight: 10 },
    );
  } else {
    checks.push({ id: 'disk_encryption', title: 'Full-Disk Encryption & OS Firewall', status: 'info', detail: `Platform: ${platform}. Pass --live on macOS to probe directly.`, weight: 15 });
  }

  const sshDir = path.join(home, '.ssh');
  if (fs.existsSync(sshDir)) {
    const st = fs.lstatSync(sshDir);
    if (st.isSymbolicLink()) {
      checks.push({ id: 'ssh_dir_perms', title: '~/.ssh Directory Permissions', status: 'warn', detail: '~/.ssh is a symlink — inspect target permissions manually.', weight: 10 });
    } else if (platform !== 'win32') {
      const mode = (st.mode & 0o777).toString(8);
      checks.push({ id: 'ssh_dir_perms', title: '~/.ssh Directory Permissions', status: mode === '700' ? 'pass' : 'fail', detail: mode === '700' ? '~/.ssh is 0700.' : `~/.ssh is 0${mode} — run chmod 700 ~/.ssh`, weight: 10 });
    } else {
      checks.push({ id: 'ssh_dir_perms', title: '~/.ssh Directory Permissions', status: 'info', detail: 'Windows ACLs govern ~/.ssh permissions.', weight: 10 });
    }
    if (st.isDirectory()) {
      const pubKeys = fs.readdirSync(sshDir).filter((f) => f.endsWith('.pub'));
      const legacy = pubKeys.filter((f) => /id_dsa|id_rsa/i.test(f));
      checks.push({ id: 'ssh_key_hygiene', title: 'SSH Key Algorithms', status: legacy.length ? 'warn' : 'pass', detail: !pubKeys.length ? 'No SSH public keys.' : legacy.length ? `Legacy key(s): ${legacy.join(', ')}. Prefer ed25519.` : 'Modern ed25519 key(s) present.', weight: 10 });
    }
  } else checks.push({ id: 'ssh_dir_perms', title: 'SSH Keys', status: 'pass', detail: 'No ~/.ssh directory present.', weight: 10 });

  if (fs.existsSync(path.join(cwd, '.env'))) {
    const gi = fs.existsSync(path.join(cwd, '.gitignore')) ? fs.readFileSync(path.join(cwd, '.gitignore'), 'utf8') : '';
    const ignored = /(^|\n)\s*\.env(\s|$|\*)/m.test(gi);
    checks.push({ id: 'env_gitignore', title: 'Local .env Ignored by Git', status: ignored ? 'pass' : 'fail', detail: ignored ? '.env matched in .gitignore.' : '.env exists and is NOT in .gitignore!', weight: 15 });
  }

  const inGit = fs.existsSync(path.join(cwd, '.git')) || (await safeExec('git', ['-c', 'core.fsmonitor=false', '--no-optional-locks', 'rev-parse', '--is-inside-work-tree'], 1500)).out === 'true';
  if (inGit) {
    const tracked = await safeExec('git', ['-c', 'core.fsmonitor=false', '--no-optional-locks', 'ls-files'], 3000, 16 * 1024 * 1024);
    if (tracked.ok) {
      const risky = tracked.out.split(/\r?\n/).filter((f) => /(^|\/)(\.env(\..+)?|id_rsa|id_dsa|.*\.pem|.*\.key|credentials\.json|service[-_]?account.*\.json)$/i.test(f) && !/\.example$|\.sample$/i.test(f));
      checks.push({ id: 'git_tracked_secrets', title: 'Git-Tracked Sensitive Files', status: risky.length ? 'fail' : 'pass', detail: risky.length ? `Tracked sensitive file(s): ${risky.slice(0, 5).join(', ')}` : 'No tracked .env, key, or credential files.', weight: 20 });
    }
  }

  let maxPts = 0, earnedPts = 0;
  for (const ch of checks) {
    maxPts += ch.weight;
    earnedPts += ch.status === 'pass' ? ch.weight : ch.status === 'info' ? Math.round(ch.weight * 0.6) : ch.status === 'warn' ? Math.round(ch.weight * 0.3) : 0;
  }
  return { auditedAt: new Date().toISOString(), platform, nodeVersion: process.version, score: maxPts ? Math.round((earnedPts / maxPts) * 100) : 50, checks };
}

export async function runDoctorAndDevAudit({ live = false } = {}) {
  const probes = [
    ['gh', 'GitHub CLI (gh)'], ['gmail', 'Gmail CLI (gmail)'], ['gdrive', 'Google Drive CLI (gdrive)'],
    ['gcalendar', 'Google Calendar CLI (gcalendar)'], ['gcloud', 'Google Cloud (gcloud)'],
    ['wrangler', 'Cloudflare (wrangler)'], ['supabase', 'Supabase CLI'], ['stripe', 'Stripe CLI'],
  ];
  const tools = probes.map(([id, name]) => ({ id, name, status: hasBin(id) ? 'ready' : 'missing' }));
  let liveGithub = null;
  if (live && tools[0].status === 'ready') {
    const [u, k] = await Promise.all([safeExec('gh', ['api', 'user', '--jq', '{login, two_factor_authentication, public_repos, owned_private_repos}'], 4000), safeExec('gh', ['api', 'user/keys', '--jq', 'length'], 4000)]);
    if (u.ok && u.out) try {
      const p = JSON.parse(u.out);
      liveGithub = { login: p.login || '', twoFactorEnabled: p.two_factor_authentication ?? null, publicRepos: p.public_repos ?? 0, privateRepos: p.owned_private_repos ?? 0, sshKeyCount: k.ok ? parseInt(k.out, 10) || 0 : null };
    } catch { /* ignore */ }
  }
  return {
    auditedAt: new Date().toISOString(), nodeVersion: process.version, auditLogPath: path.join(os.homedir(), '.disappear', 'audit.log'), tools, liveGithub,
    devPlaybooks: [
      { platform: 'GitHub', url: 'https://github.com/settings/security', checks: ['Passkey / Hardware Key 2FA', 'Expiring fine-grained PATs', 'Secret Scanning + Push Protection'] },
      { platform: 'Cloudflare', url: 'https://dash.cloudflare.com/profile/authentication', checks: ['Passkey / Hardware Key 2FA', 'Scoped expiring API Tokens', 'DNSSEC + Email Routing aliases'] },
      { platform: 'Supabase', url: 'https://supabase.com/dashboard', checks: ['RLS enabled on every public table', 'No service_role in frontend/git', 'Audit public Storage buckets'] },
      { platform: 'Stripe', url: 'https://dashboard.stripe.com/apikeys', checks: ['Restricted API Keys only', 'Webhook signature verification', 'Team 2FA + payout alerts'] },
    ],
  };
}

export async function auditGoogleWorkspace({ live = false } = {}) {
  const gmailReady = hasBin('gmail'), driveReady = hasBin('gdrive'), calReady = hasBin('gcalendar');
  const res = {
    auditedAt: new Date().toISOString(), liveMode: Boolean(live),
    hint: live ? null : 'Live scan skipped (offline mode). Run `disappear workspace --live` to query Gmail, Drive & Calendar.',
    onboarding: {
      gmail: { status: gmailReady ? 'ready' : 'not_connected', requiredScope: 'gmail.readonly (optional)' },
      drive: { status: driveReady ? 'ready' : 'not_connected', requiredScope: 'drive.metadata.readonly (optional)' },
      calendar: { status: calReady ? 'ready' : 'not_connected', requiredScope: 'calendar.readonly (optional)' },
      zeroBlockerNote: 'Every Google integration is 100% optional. Use the fallback URLs below if you prefer zero OAuth permissions.',
    },
    gmail: { connected: gmailReady, oauthAlerts: [], signupNotices: [], fallbackQueries: ['subject:"was granted access to your Google Account"', '("verify your email" OR "welcome to") -category:promotions', '"data breach" OR "security incident" OR "unauthorized access"'], fallbackUrl: 'https://myaccount.google.com/connections?filters=3,4' },
    drive: { connected: driveReady, sensitiveFiles: [], fallbackSearchUrls: [{ label: 'Sensitive Docs (passport / tax / SSN / password)', url: 'https://drive.google.com/drive/search?q=passport%20OR%20password%20OR%20ssn%20OR%20tax%20OR%20recovery' }, { label: 'Shared Externally / Public Links', url: 'https://drive.google.com/drive/search?q=visibility:anyoneWithLink' }] },
    calendar: { connected: calReady, upcomingEvents: [], fallbackUrl: 'https://calendar.google.com/calendar/u/0/r/settings' },
  };
  if (live) {
    const tasks = [];
    if (gmailReady) tasks.push(
      safeExec('gmail', ['search', 'subject:"was granted access to your Google Account"', '--max', '20', '--json'], 4000).then((r) => { if (r.ok) res.gmail.oauthAlerts = parseList(r.out).slice(0, 20).map(projectGmail); }),
      safeExec('gmail', ['search', '"data breach" OR "security incident"', '--max', '20', '--json'], 4000).then((r) => { if (r.ok) res.gmail.signupNotices = parseList(r.out).slice(0, 20).map(projectGmail); }),
    );
    if (driveReady) tasks.push(safeExec('gdrive', ['search', 'passport OR password OR recovery OR .env', '--max', '20', '--json'], 4000).then((r) => { if (r.ok) res.drive.sensitiveFiles = parseList(r.out).slice(0, 20).map(projectDrive); }));
    if (calReady) tasks.push(safeExec('gcalendar', ['list', '--max', '20', '--json'], 4000).then((r) => { if (r.ok) res.calendar.upcomingEvents = parseList(r.out).slice(0, 20).map(projectCalendar); }));
    await Promise.all(tasks);
  }
  return res;
}
