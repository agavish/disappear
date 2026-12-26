import React, { useState, useMemo } from 'react';
import {
  ExternalLink,
  KeyRound,
  Plus,
  Trash2,
  Mail,
  CheckCircle2,
  AlertTriangle,
  ClipboardPaste,
  ShieldCheck,
  Clock,
  Search,
  Layers,
} from 'lucide-react';

const STATUS_BADGES = {
  active: 'bg-amber-50 text-amber-800 border-amber-200',
  revoked: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  deletion_requested: 'bg-sky-50 text-sky-800 border-sky-200',
  deleted: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

const STATUS_LABELS = {
  active: 'Connected',
  revoked: 'Access Revoked',
  deletion_requested: 'Deletion Sent',
  deleted: 'Fully Deleted',
};

const DORMANCY_OPTIONS = [
  { id: 'Unused 1+ year', label: 'Unused 1+ year' },
  { id: 'Unused 90+ days', label: 'Unused 90+ days' },
  { id: 'Used recently', label: 'Used recently' },
];

export default function OAuthAuditPanel({
  user,
  oauthApps,
  onAddApps,
  onUpdateApp,
  onDeleteApp,
  onOpenDeletionModal,
  onOpenBulkDeletion,
}) {
  const [pasteText, setPasteText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualAccess, setManualAccess] = useState('signin');
  const [manualDormancy, setManualDormancy] = useState('Unused 1+ year');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'unused' | 'high'
  const [selectedIds, setSelectedIds] = useState([]);

  const handleImportPaste = async (e) => {
    e.preventDefault();
    if (!pasteText.trim()) return;
    setParsing(true);
    setParseError('');
    try {
      const resp = await fetch('/api/oauth/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: pasteText }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not parse apps');
      if (!data.apps?.length) {
        setParseError('No app names detected. Try pasting one app name per line.');
      } else {
        await onAddApps(
          data.apps.map((a) => ({ ...a, notes: 'Unused 90+ days' }))
        );
        setPasteText('');
      }
    } catch (err) {
      setParseError(err.message);
    } finally {
      setParsing(false);
    }
  };

  const handleManualAdd = async (e) => {
    e.preventDefault();
    const clean = manualName.trim();
    if (!clean) return;
    await onAddApps([
      {
        appName: clean.slice(0, 120),
        domain: '',
        accessLevel: manualAccess,
        riskFlag: manualAccess === 'full' || manualDormancy.startsWith('Unused') ? 'high' : 'medium',
        status: 'active',
        privacyEmail: '',
        revokeUrl: 'https://myaccount.google.com/connections',
        notes: manualDormancy,
      },
    ]);
    setManualName('');
  };

  const visibleApps = useMemo(() => {
    return oauthApps.filter((app) => {
      if (filterMode === 'unused') {
        return (app.notes || '').toLowerCase().includes('unused') && app.status !== 'deleted';
      }
      if (filterMode === 'high') {
        return app.accessLevel === 'full' || app.riskFlag === 'high';
      }
      return true;
    });
  }, [oauthApps, filterMode]);

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectAllUnused = () => {
    const unusedIds = oauthApps
      .filter((a) => a.status !== 'deleted' && (a.notes || '').toLowerCase().includes('unused'))
      .map((a) => a.id);
    setSelectedIds(unusedIds.length ? unusedIds : visibleApps.map((a) => a.id));
  };

  const selectedApps = oauthApps.filter((a) => selectedIds.includes(a.id));

  return (
    <div className="space-y-6">
      {/* Guided Google Connections + Gmail Unused Account Discovery */}
      <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-slate-50 p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-800">
              <KeyRound className="h-3.5 w-3.5" />
              Unused Google OAuth Apps &amp; Dormant Accounts
            </div>
            <h2 className="mt-2.5 text-xl font-bold text-slate-900">
              Find &amp; wipe unused third-party apps connected to Google
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Open your Google Connections page to revoke stale OAuth tokens, or run our 1-click
              Gmail discovery searches to uncover forgotten apps you signed up for over a year ago.
              Then paste them below to bulk-send deletion requests.
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-2">
            <a
              href="https://myaccount.google.com/connections"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              Open Google OAuth Connections
              <ExternalLink className="h-4 w-4" />
            </a>
            <a
              href="https://myaccount.google.com/security-checkup"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Google Security Checkup
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* 1-Click Gmail Discovery Shortcuts */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-indigo-100 pt-4">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-900">
            <Search className="h-3.5 w-3.5" />
            Find forgotten apps in Gmail:
          </span>
          {[
            {
              label: 'Apps Granted Google Access',
              q: 'from:no-reply@accounts.google.com ("access" OR "Security alert")',
            },
            {
              label: 'Old Signups (>1 Year)',
              q: '("Welcome to" OR "Verify your email" OR "Confirm your account") older_than:1y',
            },
            {
              label: 'Unused Accounts (>2 Years)',
              q: '("account created" OR "thanks for signing up") older_than:2y',
            },
          ].map((shortcut) => (
            <a
              key={shortcut.label}
              href={`https://mail.google.com/mail/u/0/#search/${encodeURIComponent(shortcut.q)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-medium text-indigo-700 transition hover:bg-indigo-50"
            >
              {shortcut.label}
              <ExternalLink className="h-3 w-3" />
            </a>
          ))}
        </div>
      </div>

      {/* Import & Quick Add */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form
          onSubmit={handleImportPaste}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ClipboardPaste className="h-4 w-4 text-indigo-600" />
            Bulk Import from Google Connections
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Copy app names from <span className="font-mono">myaccount.google.com/connections</span>{' '}
            and paste them below (one per line or comma-separated).
          </p>
          <textarea
            rows={4}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={'Notion\nCanva\nFigma\nSpotify'}
            className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
          />
          {parseError && <p className="mt-2 text-xs text-rose-600">{parseError}</p>}
          <div className="mt-3 flex items-center justify-between">
            <span className="text-xs text-slate-400">
              {user ? `Saved to ${user.email}` : 'Sign in with Google to save'}
            </span>
            <button
              type="submit"
              disabled={parsing || !pasteText.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              {parsing ? 'Importing…' : 'Import & Match Privacy Emails'}
            </button>
          </div>
        </form>

        <form
          onSubmit={handleManualAdd}
          className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
        >
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Plus className="h-4 w-4 text-indigo-600" />
              Add Unused OAuth App
            </div>
            <div className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600">App Name</label>
                <input
                  type="text"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="e.g. Canva, Trello, Zoom"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600">Access Level</label>
                  <select
                    value={manualAccess}
                    onChange={(e) => setManualAccess(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="signin">Sign in with Google</option>
                    <option value="partial">Partial Access (Calendar / Contacts)</option>
                    <option value="full">Broad Access (Gmail / Drive)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600">Last Used</label>
                  <select
                    value={manualDormancy}
                    onChange={(e) => setManualDormancy(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                  >
                    {DORMANCY_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={!manualName.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add to Audit List
            </button>
          </div>
        </form>
      </div>

      {/* Tracked OAuth Apps List with Unused Filter & Bulk Delete */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Audited OAuth Apps ({visibleApps.length})
            </h3>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-medium">
              {[
                { id: 'all', label: 'All' },
                { id: 'unused', label: 'Unused Only' },
                { id: 'high', label: 'High Risk' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterMode(f.id)}
                  className={`rounded-md px-2.5 py-1 transition ${
                    filterMode === f.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {oauthApps.length > 0 && (
              <button
                type="button"
                onClick={selectAllUnused}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Select Unused
              </button>
            )}
            {selectedApps.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenBulkDeletion(selectedApps)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
              >
                <Layers className="h-3.5 w-3.5" />
                Bulk Request Deletion ({selectedApps.length})
              </button>
            )}
          </div>
        </div>

        {visibleApps.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <ShieldCheck className="mx-auto h-9 w-9 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-700">No OAuth apps in this view</p>
            <p className="mt-1 text-xs text-slate-500">
              Open Google Connections or Gmail search above, then paste or add unused apps to
              revoke and erase them.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleApps.map((app) => {
              const isUnused = (app.notes || '').toLowerCase().includes('unused');
              return (
                <div
                  key={app.id}
                  className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(app.id)}
                      onChange={() => toggleSelect(app.id)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{app.appName}</span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                            STATUS_BADGES[app.status] || STATUS_BADGES.active
                          }`}
                        >
                          {STATUS_LABELS[app.status] || app.status}
                        </span>
                        {isUnused && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                            <Clock className="h-3 w-3" />
                            {app.notes}
                          </span>
                        )}
                        {app.accessLevel === 'full' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
                            <AlertTriangle className="h-3 w-3" />
                            Broad Access
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {app.privacyEmail
                          ? `Privacy contact: ${app.privacyEmail}`
                          : 'Custom privacy contact'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={app.notes || 'Unused 90+ days'}
                      onChange={(e) => onUpdateApp(app.id, { notes: e.target.value })}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
                    >
                      {DORMANCY_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={app.status}
                      onChange={(e) => onUpdateApp(app.id, { status: e.target.value })}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="active">Connected</option>
                      <option value="revoked">Access Revoked</option>
                      <option value="deletion_requested">Deletion Sent</option>
                      <option value="deleted">Fully Deleted</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => onOpenDeletionModal(app)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      Request Deletion
                    </button>

                    {app.status !== 'deleted' && (
                      <button
                        type="button"
                        onClick={() => onUpdateApp(app.id, { status: 'deleted' })}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700 transition hover:bg-emerald-100"
                        title="Mark fully deleted"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onDeleteApp(app.id)}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                      title="Remove from list"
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
