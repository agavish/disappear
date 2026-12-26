import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  Circle,
  KeyRound,
  Lock,
  RefreshCw,
  Trash2,
  ShieldCheck,
  ExternalLink,
  Plus,
  Award,
  Sparkles,
} from 'lucide-react';

export const CATEGORY_META = {
  change_password: {
    label: 'Change password',
    icon: Lock,
    pill: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
  },
  rotate_key: {
    label: 'Rotate key',
    icon: RefreshCw,
    pill: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
  },
  delete_oauth: {
    label: 'Delete OAuth token',
    icon: KeyRound,
    pill: 'bg-[#F5F5F4] text-[#292524] border-[#D6D3D1]',
  },
  delete_data: {
    label: 'Delete data',
    icon: Trash2,
    pill: 'bg-[#F0F9FF] text-[#075985] border-[#BAE6FD]',
  },
  lock_pii: {
    label: 'Lock down PII',
    icon: ShieldCheck,
    pill: 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]',
  },
};

export const STARTER_MISSIONS = [
  {
    title: 'Change reused or leaked passwords on your main accounts',
    category: 'change_password',
    severity: 'critical',
    xp: 100,
    actionUrl: 'https://passwords.google.com/checkup/start',
    targetService: 'Google Password Checkup',
  },
  {
    title: 'Turn on Passkeys or 2-Step Verification on your Google Account',
    category: 'change_password',
    severity: 'critical',
    xp: 100,
    actionUrl: 'https://myaccount.google.com/signinoptions/two-step-verification',
    targetService: 'Google Account',
  },
  {
    title: 'Rotate personal API keys, SSH keys, and GitHub tokens',
    category: 'rotate_key',
    severity: 'critical',
    xp: 100,
    actionUrl: 'https://github.com/settings/tokens',
    targetService: 'GitHub & API Keys',
  },
  {
    title: 'Generate fresh 2FA backup codes and save them offline',
    category: 'rotate_key',
    severity: 'high',
    xp: 75,
    actionUrl: 'https://myaccount.google.com/security',
    targetService: 'Backup Codes',
  },
  {
    title: 'Delete Google OAuth tokens for apps you have not used in 90+ days',
    category: 'delete_oauth',
    severity: 'high',
    xp: 80,
    actionUrl: 'https://myaccount.google.com/connections',
    targetService: 'Google Connections',
  },
  {
    title: 'Send bulk deletion requests to breached services in your queue',
    category: 'delete_data',
    severity: 'high',
    xp: 90,
    actionUrl: '',
    targetService: 'Deletions Queue',
  },
  {
    title: 'Remove your address and phone from top people-search sites',
    category: 'delete_data',
    severity: 'high',
    xp: 85,
    actionUrl: 'https://www.truepeoplesearch.com/removal',
    targetService: 'Data Brokers',
  },
  {
    title: 'Turn on Google "Results About You" to hide your phone and address from Search',
    category: 'lock_pii',
    severity: 'medium',
    xp: 60,
    actionUrl: 'https://myactivity.google.com/results-about-you',
    targetService: 'Google Search',
  },
  {
    title: 'Upgrade your phone passcode to 6+ digits or alphanumeric (your phone is the master key)',
    category: 'lock_pii',
    severity: 'high',
    xp: 75,
    actionUrl: '',
    targetService: 'Phone Lock Screen',
  },
  {
    title: 'Switch email & bank MFA from SMS texts to an Authenticator app or hardware key',
    category: 'change_password',
    severity: 'high',
    xp: 85,
    actionUrl: 'https://myaccount.google.com/signinoptions/two-step-verification',
    targetService: 'MFA Upgrade',
  },
];

export const RANKS = [
  { level: 1, name: 'Wide Open', minXp: 0 },
  { level: 2, name: 'Cloak Found', minXp: 150 },
  { level: 3, name: 'Half-Vanished', minXp: 350 },
  { level: 4, name: 'Under the Cloak', minXp: 650 },
  { level: 5, name: 'Mischief Managed', minXp: 1000 },
];

export function computeGamification({ missions, exposures, oauthApps }) {
  const missionXp = missions
    .filter((m) => m.completed)
    .reduce((sum, m) => sum + (Number(m.xp) || 50), 0);
  const exposureSentXp = exposures.filter((e) => e.status === 'requested').length * 40;
  const exposureDeletedXp = exposures.filter((e) => e.status === 'deleted').length * 80;
  const oauthRevokedXp =
    oauthApps.filter((a) => a.status === 'revoked' || a.status === 'deletion_requested').length * 50;
  const oauthDeletedXp = oauthApps.filter((a) => a.status === 'deleted').length * 75;

  const totalXp = missionXp + exposureSentXp + exposureDeletedXp + oauthRevokedXp + oauthDeletedXp;

  let currentRank = RANKS[0];
  let nextRank = RANKS[1];
  for (let i = 0; i < RANKS.length; i += 1) {
    if (totalXp >= RANKS[i].minXp) {
      currentRank = RANKS[i];
      nextRank = RANKS[i + 1] || null;
    }
  }

  const progressPct = nextRank
    ? Math.min(
        100,
        Math.round(((totalXp - currentRank.minXp) / (nextRank.minXp - currentRank.minXp)) * 100)
      )
    : 100;

  const completedMissions = missions.filter((m) => m.completed).length;
  const totalMissions = missions.length;
  const resolvedExposures = exposures.filter(
    (e) => e.status === 'deleted' || e.status === 'requested'
  ).length;
  const totalExposures = exposures.length;
  const missionRatio = totalMissions > 0 ? completedMissions / totalMissions : 0;
  const exposureRatio = totalExposures > 0 ? resolvedExposures / totalExposures : 0;

  const shieldScore = Math.min(
    100,
    Math.round(Math.min(40, totalXp / 25) + missionRatio * 35 + exposureRatio * 25)
  );

  const badges = [
    {
      id: 'first_fix',
      label: 'First fix',
      unlocked: resolvedExposures >= 1 || completedMissions >= 1,
    },
    {
      id: 'pw_hardened',
      label: 'Passwords updated',
      unlocked: missions.some((m) => m.completed && m.category === 'change_password'),
    },
    {
      id: 'key_rotator',
      label: 'Keys rotated',
      unlocked: missions.some((m) => m.completed && m.category === 'rotate_key'),
    },
    {
      id: 'oauth_clean',
      label: 'OAuth cleaned',
      unlocked:
        missions.some((m) => m.completed && m.category === 'delete_oauth') ||
        oauthApps.some((a) => a.status === 'revoked' || a.status === 'deleted'),
    },
    {
      id: 'five_wiped',
      label: '5+ requests sent',
      unlocked: resolvedExposures >= 5,
    },
    {
      id: 'ghost_rank',
      label: 'Under the Cloak',
      unlocked: totalXp >= 650,
    },
  ];

  return {
    totalXp,
    currentRank,
    nextRank,
    progressPct,
    shieldScore,
    badges,
    completedMissions,
    openMissions: totalMissions - completedMissions,
  };
}

export default function MissionsPanel({
  user,
  missions,
  exposures,
  oauthApps,
  scanResult,
  gamification,
  onAddMissions,
  onToggleMission,
  onDeleteMission,
}) {
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('change_password');
  const [newSeverity, setNewSeverity] = useState('critical');
  const [newUrl, setNewUrl] = useState('');

  const handleGenerateFromFindings = () => {
    const generated = [];
    const allBreaches = [...exposures, ...(scanResult?.breaches || [])];
    const seen = new Set();

    for (const b of allBreaches) {
      const name = b.serviceName;
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());

      const exposedStr = (b.exposedData || []).join(' ').toLowerCase();
      if (/password|credential|hash/.test(exposedStr)) {
        generated.push({
          title: `Change your password on ${name} (password was exposed)`,
          category: 'change_password',
          severity: 'critical',
          xp: 100,
          actionUrl: b.deleteUrl || '',
          targetService: name,
        });
      }
      if (b.status !== 'deleted' && b.status !== 'requested') {
        generated.push({
          title: `Send a deletion request to ${name}`,
          category: 'delete_data',
          severity: b.severity === 'high' ? 'high' : 'medium',
          xp: 75,
          actionUrl: b.deleteUrl || '',
          targetService: name,
        });
      }
      if (generated.length >= 12) break;
    }

    for (const app of oauthApps) {
      if (app.status === 'active') {
        generated.push({
          title: `Revoke Google access for ${app.appName}`,
          category: 'delete_oauth',
          severity: app.accessLevel === 'full' ? 'critical' : 'high',
          xp: 80,
          actionUrl: 'https://myaccount.google.com/connections',
          targetService: app.appName,
        });
      }
    }

    generated.push(STARTER_MISSIONS[2], STARTER_MISSIONS[3]);
    onAddMissions(generated);
  };

  const handleCustomAdd = (e) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const cleanUrl = newUrl.trim();
    const validHttps = cleanUrl.startsWith('https://') ? cleanUrl : '';
    onAddMissions([
      {
        title: newTitle.trim().slice(0, 200),
        category: newCategory,
        severity: newSeverity,
        xp: newSeverity === 'critical' ? 100 : newSeverity === 'high' ? 75 : 50,
        actionUrl: validHttps,
        targetService: '',
      },
    ]);
    setNewTitle('');
    setNewUrl('');
    setShowAddForm(false);
  };

  const visibleMissions = useMemo(() => {
    return missions
      .filter((m) => categoryFilter === 'all' || m.category === categoryFilter)
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        const sevOrder = { critical: 0, high: 1, medium: 2 };
        return (sevOrder[a.severity] ?? 2) - (sevOrder[b.severity] ?? 2);
      });
  }, [missions, categoryFilter]);

  return (
    <div className="space-y-6">
      {/* Calm, High-Craft Action Header + Achievements */}
      <div className="rounded-2xl border border-[#E5E4DF] bg-white p-6 shadow-2xs">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h2 className="text-lg font-bold text-[#141413]">Critical Findings Checklist</h2>
            <p className="mt-1 text-sm text-[#57564F]">
              Work through the highest-impact fixes first. Every completed step earns XP toward{' '}
              <span className="font-semibold text-[#141413]">
                {gamification.nextRank ? gamification.nextRank.name : 'Mischief Managed'}
              </span>{' '}
              status.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleGenerateFromFindings}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#141413] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#292826]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Build list from my findings
            </button>
            <button
              type="button"
              onClick={() => onAddMissions(STARTER_MISSIONS)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D3D1] bg-white px-3.5 py-2 text-xs font-semibold text-[#141413] transition hover:bg-[#F7F6F2]"
            >
              Load starter checklist
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-[#D6D3D1] bg-white px-3 py-2 text-xs font-semibold text-[#57564F] transition hover:text-[#141413]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add task
            </button>
          </div>
        </div>

        {/* Milestones Strip */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#EEEDE8] pt-4">
          <span className="mr-1 text-xs font-semibold text-[#57564F]">Milestones:</span>
          {gamification.badges.map((b) => (
            <span
              key={b.id}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                b.unlocked
                  ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
                  : 'border-[#E5E4DF] bg-[#F7F6F2] text-[#8A8880]'
              }`}
            >
              <Award className={`h-3.5 w-3.5 ${b.unlocked ? 'text-[#15803D]' : 'text-[#A8A69E]'}`} />
              {b.label}
            </span>
          ))}
        </div>
      </div>

      {/* Progressive Disclosure: Add Custom Task Form */}
      {showAddForm && (
        <form
          onSubmit={handleCustomAdd}
          className="rounded-2xl border border-[#E5E4DF] bg-white p-5 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#141413]">Add a security task</h3>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs text-[#57564F] hover:text-[#141413]"
            >
              Cancel
            </button>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-[#57564F]">What needs fixing?</label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Rotate AWS access keys, update PayPal password"
                className="mt-1 w-full rounded-xl border border-[#D6D3D1] px-3 py-2 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-[#57564F]">Category</label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#D6D3D1] bg-white px-2.5 py-2 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
              >
                {Object.entries(CATEGORY_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#57564F]">Priority</label>
              <select
                value={newSeverity}
                onChange={(e) => setNewSeverity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#D6D3D1] bg-white px-2.5 py-2 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
              >
                <option value="critical">Critical (+100 XP)</option>
                <option value="high">High (+75 XP)</option>
                <option value="medium">Medium (+50 XP)</option>
              </select>
            </div>
            <div className="flex items-end sm:col-span-2">
              <button
                type="submit"
                disabled={!newTitle.trim()}
                className="w-full rounded-xl bg-[#141413] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#292826] disabled:opacity-40"
              >
                Save task
              </button>
            </div>
          </div>
          <div className="mt-3">
            <label className="block text-xs font-medium text-[#57564F]">
              Direct link (optional, must start with https://)
            </label>
            <input
              type="url"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="https://github.com/settings/tokens"
              className="mt-1 w-full rounded-xl border border-[#D6D3D1] px-3 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
            />
          </div>
        </form>
      )}

      {/* Category Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            categoryFilter === 'all'
              ? 'bg-[#141413] text-white'
              : 'border border-[#E5E4DF] bg-white text-[#57564F] hover:text-[#141413]'
          }`}
        >
          All ({missions.length})
        </button>
        {Object.entries(CATEGORY_META).map(([key, meta]) => {
          const Icon = meta.icon;
          const count = missions.filter((m) => m.category === key).length;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setCategoryFilter(key)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                categoryFilter === key
                  ? 'bg-[#141413] text-white'
                  : 'border border-[#E5E4DF] bg-white text-[#57564F] hover:text-[#141413]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {meta.label}
              {count > 0 && <span className="tabular-nums opacity-70">({count})</span>}
            </button>
          );
        })}
      </div>

      {/* Checklist Rows */}
      <div className="overflow-hidden rounded-2xl border border-[#E5E4DF] bg-white shadow-2xs">
        {visibleMissions.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <ShieldCheck className="mx-auto h-9 w-9 text-[#8A8880]" />
            <h3 className="mt-3 text-base font-bold text-[#141413]">
              Start your critical security checklist
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[#57564F]">
              Load the 8 essential steps—changing leaked passwords, rotating API keys, deleting
              unused OAuth tokens, and submitting data deletion requests.
            </p>
            <button
              type="button"
              onClick={() => onAddMissions(STARTER_MISSIONS)}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#141413] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#292826]"
            >
              Load 8 essential steps
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#EEEDE8]">
            {visibleMissions.map((m) => {
              const meta = CATEGORY_META[m.category] || CATEGORY_META.delete_data;
              const CatIcon = meta.icon;
              return (
                <div
                  key={m.id}
                  className={`flex flex-col justify-between gap-3 px-5 py-4 transition sm:flex-row sm:items-center ${
                    m.completed ? 'bg-[#FAF9F6]' : 'bg-white hover:bg-[#FCFBF9]'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-3.5">
                    <button
                      type="button"
                      onClick={() => onToggleMission(m)}
                      className="mt-0.5 shrink-0 text-[#A8A69E] transition hover:text-[#15803D]"
                      aria-label={m.completed ? 'Mark task incomplete' : 'Mark task complete'}
                    >
                      {m.completed ? (
                        <CheckCircle2 className="h-5 w-5 text-[#15803D]" />
                      ) : (
                        <Circle className="h-5 w-5" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-semibold leading-snug ${
                          m.completed ? 'text-[#8A8880] line-through' : 'text-[#141413]'
                        }`}
                      >
                        {m.title}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${meta.pill}`}
                        >
                          <CatIcon className="h-3 w-3" />
                          {meta.label}
                        </span>
                        {m.severity === 'critical' && !m.completed && (
                          <span className="rounded-md bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
                            Critical
                          </span>
                        )}
                        <span className="tabular-nums font-mono text-[11px] font-medium text-[#57564F]">
                          +{m.xp} XP
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {m.actionUrl && !m.completed && (
                      <a
                        href={m.actionUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D3D1] bg-white px-3 py-1.5 text-xs font-semibold text-[#141413] transition hover:bg-[#F7F6F2]"
                      >
                        Fix now
                        <ExternalLink className="h-3.5 w-3.5 text-[#57564F]" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteMission(m.id)}
                      className="rounded-lg p-1.5 text-[#A8A69E] transition hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                      aria-label="Remove task"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
