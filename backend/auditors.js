import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

function safeExec(cmd, args, timeoutMs = 4000) {
  try {
    return {
      ok: true,
      out: execFileSync(cmd, args, { encoding: 'utf8', timeout: timeoutMs, stdio: ['ignore', 'pipe', 'pipe'] }).trim(),
    };
  } catch (err) {
    return { ok: false, out: (err?.stdout || err?.stderr || '').toString().trim() };
  }
}

/**
 * Local OS, SSH, and Git Secret Hygiene Audit (Strictly Read-Only, Zero Secret Values Read/Printed).
 */
export function auditLocalMachine() {
  const platform = process.platform;
  const checks = [];

  if (platform === 'darwin') {
    const fv = safeExec('fdesetup', ['status']);
    const enabled = fv.ok && /FileVault is On/i.test(fv.out);
    checks.push({
      id: 'disk_encryption',
      title: 'macOS FileVault Disk Encryption',
      status: enabled ? 'pass' : 'warn',
      detail: enabled ? 'FileVault is On.' : 'Verify FileVault is On in System Settings → Privacy & Security → FileVault.',
      weight: 15,
    });
    const fw = safeExec('/usr/libexec/ApplicationFirewall/socketfilterfw', ['--getglobalstate']);
    const fwOn = fw.ok && /enabled/i.test(fw.out);
    checks.push({
      id: 'firewall',
      title: 'macOS Application Firewall',
      status: fwOn ? 'pass' : 'warn',
      detail: fwOn ? 'Firewall is enabled.' : 'Enable Firewall in System Settings → Network → Firewall.',
      weight: 10,
    });
  } else {
    checks.push({
      id: 'disk_encryption',
      title: 'Full-Disk Encryption',
      status: 'info',
      detail: `Running on ${platform}. Verify BitLocker / LUKS disk encryption & OS firewall are active.`,
      weight: 15,
    });
  }

  const sshDir = path.join(os.homedir(), '.ssh');
  if (fs.existsSync(sshDir)) {
    const stat = fs.statSync(sshDir);
    const mode = (stat.mode & 0o777).toString(8);
    const permOk = mode === '700';
    checks.push({
      id: 'ssh_dir_perms',
      title: '~/.ssh Directory Permissions',
      status: permOk ? 'pass' : 'fail',
      detail: permOk ? '~/.ssh is strictly 0700.' : `~/.ssh permissions are 0${mode} — tighten with chmod 700 ~/.ssh`,
      weight: 10,
    });

    const files = fs.readdirSync(sshDir);
    const pubKeys = files.filter((f) => f.endsWith('.pub'));
    const legacyKeys = pubKeys.filter((f) => /id_dsa|id_rsa/i.test(f));
    checks.push({
      id: 'ssh_key_hygiene',
      title: 'SSH Key Algorithms',
      status: legacyKeys.length === 0 ? 'pass' : 'warn',
      detail:
        pubKeys.length === 0
          ? 'No SSH public keys found in ~/.ssh.'
          : legacyKeys.length > 0
          ? `Legacy key(s) detected: ${legacyKeys.join(', ')}. Prefer ed25519 and rotate old keys.`
          : `Modern ed25519 SSH key(s) present.`,
      weight: 10,
    });
  } else {
    checks.push({
      id: 'ssh_dir_perms',
      title: 'SSH Keys',
      status: 'pass',
      detail: 'No ~/.ssh directory present.',
      weight: 10,
    });
  }

  const cwd = process.cwd();
  const hasEnv = fs.existsSync(path.join(cwd, '.env'));
  const gitignorePath = path.join(cwd, '.gitignore');
  const gitignoreText = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : '';
  const envIgnored = /(^|\n)\s*\.env(\s|$|\*)/m.test(gitignoreText);
  if (hasEnv) {
    checks.push({
      id: 'env_gitignore',
      title: 'Local .env Ignored by Git',
      status: envIgnored ? 'pass' : 'fail',
      detail: envIgnored ? '.env is safely matched in .gitignore.' : '.env exists but is NOT in .gitignore!',
      weight: 15,
    });
  }

  const tracked = safeExec('git', ['ls-files'], 3000);
  if (tracked.ok && tracked.out) {
    const riskyFiles = tracked.out
      .split(/\r?\n/)
      .filter((f) => /(^|\/)(\.env(\..+)?|id_rsa|id_dsa|.*\.pem|.*\.key|credentials\.json|service[-_]?account.*\.json)$/i.test(f) && !/\.example$|\.sample$/i.test(f));
    checks.push({
      id: 'git_tracked_secrets',
      title: 'Git-Tracked Sensitive Files in Current Repo',
      status: riskyFiles.length === 0 ? 'pass' : 'fail',
      detail:
        riskyFiles.length === 0
          ? 'No tracked .env, private key, or credential files in git index.'
          : `Found ${riskyFiles.length} tracked sensitive file(s): ${riskyFiles.slice(0, 5).join(', ')}`,
      weight: 20,
    });
  }

  let maxPts = 0;
  let earnedPts = 0;
  for (const ch of checks) {
    maxPts += ch.weight;
    if (ch.status === 'pass') earnedPts += ch.weight;
    else if (ch.status === 'info') earnedPts += Math.round(ch.weight * 0.6);
    else if (ch.status === 'warn') earnedPts += Math.round(ch.weight * 0.3);
  }
  const score = maxPts > 0 ? Math.round((earnedPts / maxPts) * 100) : 50;

  return {
    auditedAt: new Date().toISOString(),
    platform,
    nodeVersion: process.version,
    score,
    checks,
  };
}

/**
 * Live Read-Only Developer Stack & Local CLI Doctor (GitHub, Cloudflare, Supabase, Stripe, Gmail).
 */
export function runDoctorAndDevAudit() {
  const probes = [
    { id: 'gh', name: 'GitHub CLI (gh)', cmd: 'gh', args: ['auth', 'status'] },
    { id: 'gmail', name: 'Gmail Plugin CLI', cmd: 'gmail', args: ['auth', 'status'] },
    { id: 'gcloud', name: 'Google Cloud (gcloud)', cmd: 'gcloud', args: ['config', 'get-value', 'account'] },
    { id: 'wrangler', name: 'Cloudflare (wrangler)', cmd: 'wrangler', args: ['whoami'] },
    { id: 'supabase', name: 'Supabase CLI', cmd: 'supabase', args: ['--version'] },
    { id: 'stripe', name: 'Stripe CLI', cmd: 'stripe', args: ['--version'] },
  ];

  const tools = probes.map((p) => {
    const res = safeExec(p.cmd, p.args, 3000);
    return { id: p.id, name: p.name, status: res.ok ? 'ready' : 'missing' };
  });

  // Ground in real GitHub account data when `gh` is signed in (strictly read-only)
  let liveGithub = null;
  if (tools.find((t) => t.id === 'gh')?.status === 'ready') {
    const userRes = safeExec('gh', ['api', 'user', '--jq', '{login, two_factor_authentication, public_repos, owned_private_repos}'], 5000);
    const keysRes = safeExec('gh', ['api', 'user/keys', '--jq', 'length'], 5000);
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
    localStatePath: path.join(os.homedir(), '.disappear', 'state.json'),
    auditLogPath: path.join(os.homedir(), '.disappear', 'audit.log'),
    tools,
    liveGithub,
    devPlaybooks: [
      {
        platform: 'GitHub',
        url: 'https://github.com/settings/security',
        checks: [
          'Enforce Passkey / Hardware Security Key 2FA (drop SMS fallback)',
          'Rotate classic PATs > 90 days to expiring fine-grained PATs',
          'Enable Secret Scanning + Push Protection on all repos',
        ],
      },
      {
        platform: 'Cloudflare',
        url: 'https://dash.cloudflare.com/profile/authentication',
        checks: [
          'Enable Passkey / Hardware Key 2FA',
          'Replace Global API Key usage with scoped expiring API Tokens',
          'Enable DNSSEC & Email Routing per-site aliases on personal domains',
        ],
      },
      {
        platform: 'Supabase',
        url: 'https://supabase.com/dashboard',
        checks: [
          'Confirm Row Level Security (RLS) is ENABLED on every public table',
          'Verify service_role key never appears in frontend bundles or git',
          'Audit Storage buckets for accidental public-read/write policies',
        ],
      },
      {
        platform: 'Stripe',
        url: 'https://dashboard.stripe.com/apikeys',
        checks: [
          'Replace standard Secret Keys with Restricted API Keys',
          'Enforce webhook signature verification (constructEvent)',
          'Require team 2FA/Passkeys & enable payout alerts',
        ],
      },
    ],
  };
}
