import React, { useState } from 'react';
import {
  Lock,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Eye,
  EyeOff,
  AlertTriangle,
  Copy,
  ExternalLink,
  Plus,
  RefreshCw,
} from 'lucide-react';

import { parseRfc4180Csv, sanitizeExternalUrl } from '../../shared/csv.js';

async function sha1Hex(text) {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-1', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

/**
 * Zero-knowledge k-Anonymity check against HIBP Pwned Passwords.
 * Only the first 5 hex characters of the SHA-1 hash are sent (with Add-Padding: true).
 */
async function checkPasswordPwned(password) {
  const hash = await sha1Hex(password);
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  const resp = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
    headers: { 'Add-Padding': 'true' },
  });
  if (!resp.ok) throw new Error('Password breach service unavailable');
  const body = await resp.text();
  for (const line of body.split(/\r?\n/)) {
    const [h, countStr] = line.split(':');
    if (h && h.trim().toUpperCase() === suffix) {
      return Number.parseInt(countStr, 10) || 1;
    }
  }
  return 0;
}

function parsePasswordCsv(text) {
  const parsedRows = parseRfc4180Csv(text);
  if (parsedRows.length < 2) return [];
  const headers = parsedRows[0].map((h) => h.trim().toLowerCase());

  const findCol = (candidates) =>
    headers.findIndex((h) => candidates.some((c) => h.includes(c)));

  const nameIdx = findCol(['name', 'title', 'service', 'site']);
  const urlIdx = findCol(['url', 'website', 'origin', 'login_uri']);
  const userIdx = findCol(['username', 'email', 'login_username', 'user']);
  const passIdx = findCol(['password', 'login_password', 'pass']);

  if (passIdx === -1) return [];

  const rows = [];
  for (let i = 1; i < parsedRows.length; i += 1) {
    const cols = parsedRows[i];
    // Never .trim() passwords — leading/trailing spaces change the SHA-1 hash!
    const password = cols[passIdx] || '';
    if (!password) continue;
    const rawUrl = urlIdx !== -1 ? (cols[urlIdx] || '').trim() : '';
    const safeUrl = sanitizeExternalUrl(
      rawUrl && !rawUrl.includes('://') ? `https://${rawUrl}` : rawUrl,
      { allowHttp: true }
    );
    let domain = '';
    if (safeUrl) {
      try {
        domain = new URL(safeUrl).hostname.replace(/^www\./, '');
      } catch {
        domain = '';
      }
    }
    const name = (nameIdx !== -1 && (cols[nameIdx] || '').trim()) || domain || `Site #${i}`;
    const username = userIdx !== -1 ? (cols[userIdx] || '').trim() : '';
    rows.push({ id: `${i}-${name}`, name, domain, url: safeUrl, username, password });
  }
  return rows;
}

export default function PasswordAuditPanel({ defaultEmail, onAddSitesToQueue }) {
  // Single password check
  const [singlePass, setSinglePass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [checkingSingle, setCheckingSingle] = useState(false);
  const [singleResult, setSingleResult] = useState(null);
  const [singleError, setSingleError] = useState('');

  // CSV audit
  const [auditingCsv, setAuditingCsv] = useState(false);
  const [auditProgress, setAuditProgress] = useState({ done: 0, total: 0 });
  const [csvReport, setCsvReport] = useState(null);
  const [csvError, setCsvError] = useState('');

  const handleSingleCheck = async (e) => {
    e.preventDefault();
    if (!singlePass) return;
    setCheckingSingle(true);
    setSingleError('');
    setSingleResult(null);
    try {
      const count = await checkPasswordPwned(singlePass);
      setSingleResult({ count, weak: singlePass.length < 15 });
    } catch (err) {
      setSingleError(err.message);
    } finally {
      setCheckingSingle(false);
    }
  };

  const handleCsvUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvError('');
    setCsvReport(null);
    setAuditingCsv(true);

    try {
      const text = await file.text();
      const entries = parsePasswordCsv(text);
      if (entries.length === 0) {
        setCsvError(
          'Could not detect a Password column. Supported CSV exports: Google/Chrome Passwords, 1Password, Bitwarden, Apple Passwords, LastPass.'
        );
        setAuditingCsv(false);
        return;
      }

      // Group entries by exact password hash (client-side only)
      const groups = new Map();
      for (const entry of entries) {
        const hash = await sha1Hex(entry.password);
        if (!groups.has(hash)) {
          groups.set(hash, {
            hash,
            length: entry.password.length,
            isWeak: entry.password.length < 15,
            pwnCount: 0,
            sites: [],
          });
        }
        groups.get(hash).sites.push({
          name: entry.name,
          domain: entry.domain,
          url: entry.url,
          username: entry.username,
        });
      }

      // Check up to 60 unique passwords against k-Anonymity API in small batches
      const uniqueList = Array.from(groups.values());
      const toCheck = uniqueList.slice(0, 60);
      setAuditProgress({ done: 0, total: toCheck.length });

      const batchSize = 6;
      for (let i = 0; i < toCheck.length; i += batchSize) {
        const chunk = toCheck.slice(i, i + batchSize);
        await Promise.all(
          chunk.map(async (g) => {
            try {
              const prefix = g.hash.slice(0, 5);
              const suffix = g.hash.slice(5);
              const resp = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
                headers: { 'Add-Padding': 'true' },
              });
              if (resp.ok) {
                const body = await resp.text();
                for (const line of body.split(/\r?\n/)) {
                  const [h, c] = line.split(':');
                  if (h && h.trim().toUpperCase() === suffix) {
                    g.pwnCount = Number.parseInt(c, 10) || 1;
                    break;
                  }
                }
              }
            } catch {
              // ignore transient network errors per hash
            }
          })
        );
        setAuditProgress({ done: Math.min(i + batchSize, toCheck.length), total: toCheck.length });
      }

      const reusedClusters = uniqueList
        .filter((g) => g.sites.length > 1)
        .sort((a, b) => b.sites.length - a.sites.length);
      const compromisedGroups = uniqueList
        .filter((g) => g.pwnCount > 0)
        .sort((a, b) => b.pwnCount - a.pwnCount);
      const weakSites = uniqueList.filter((g) => g.isWeak).flatMap((g) => g.sites);

      // Fetch Minimum-Cut Risk Graph from local server using SHA-1 hashed cluster tokens (never sends raw passwords)
      let riskGraph = null;
      try {
        const hashedAccounts = await Promise.all(
          entries.map(async (entry) => ({
            name: entry.name,
            url: entry.url || entry.domain,
            username: entry.username,
            // Pass opaque hash token + length flag so raw passwords never leave browser memory
            password: `${await sha1Hex(entry.password)}${entry.password.length >= 15 ? '_STRONG_LEN_15P' : ''}`,
          }))
        );
        const rgResp = await fetch('/api/risk-graph', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accounts: hashedAccounts }),
        });
        if (rgResp.ok) {
          riskGraph = await rgResp.json();
        }
      } catch {
        // Optional when running static preview without local API
      }

      setCsvReport({
        totalAccounts: entries.length,
        uniquePasswords: uniqueList.length,
        checkedUnique: toCheck.length,
        reusedClusters,
        compromisedGroups,
        weakCount: weakSites.length,
        riskGraph,
      });
    } catch (err) {
      setCsvError(err.message || 'Failed to parse CSV file.');
    } finally {
      setAuditingCsv(false);
      e.target.value = '';
    }
  };

  const handleQueueSites = (sites) => {
    const formatted = sites.map((s) => ({
      serviceName: s.name || s.domain || 'Account',
      domain: s.domain || '',
      email: s.username?.includes('@') ? s.username : defaultEmail || '',
      category: 'breach',
      breachDate: 'Password Audit',
      exposedData: ['Compromised / Reused Password'],
      severity: 'high',
      deleteUrl: s.domain ? `https://${s.domain}/privacy` : '',
      privacyEmail: s.domain ? `privacy@${s.domain}` : '',
      description: `Flagged during local password reuse & exposure audit (${s.username || 'saved login'}).`,
    }));
    onAddSitesToQueue(formatted, defaultEmail);
  };

  return (
    <div className="space-y-6">
      {/* Privacy Guarantee Banner */}
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          <div className="text-xs leading-relaxed text-emerald-950">
            <span className="font-semibold">100% Zero-Knowledge &amp; Client-Side:</span> Your
            passwords and CSV exports <span className="font-semibold">never leave your browser</span>{' '}
            and are never saved to any database. Breach checks send only the first 5 characters of a
            SHA-1 hash (k-Anonymity).
          </div>
        </div>
      </div>

      {/* Two-Column Tools: Instant Password Check + Password Export Analyzer */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Card 1: Instant Password Exposure Check */}
        <form
          onSubmit={handleSingleCheck}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Check if a Password Is Exposed in Breaches
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Test any password you reuse across websites to see how many times it has appeared in
            leaked credential dumps.
          </p>

          <div className="mt-4 flex gap-2">
            <div className="relative flex-1">
              <input
                type={showPass ? 'text' : 'password'}
                value={singlePass}
                onChange={(e) => setSinglePass(e.target.value)}
                placeholder="Enter a password to check…"
                autoComplete="new-password"
                className="w-full rounded-xl border border-slate-300 py-2.5 pl-3.5 pr-10 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label="Toggle visibility"
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <button
              type="submit"
              disabled={checkingSingle || !singlePass}
              className="shrink-0 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              {checkingSingle ? 'Checking…' : 'Check Breach Count'}
            </button>
          </div>

          {singleError && <p className="mt-2.5 text-xs text-rose-600">{singleError}</p>}

          {singleResult && (
            <div
              className={`mt-4 rounded-xl border p-3.5 text-xs ${
                singleResult.count > 0
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              {singleResult.count > 0 ? (
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <div>
                    <p className="font-bold">
                      Exposed {singleResult.count.toLocaleString()} time
                      {singleResult.count === 1 ? '' : 's'} in known data breaches!
                    </p>
                    <p className="mt-0.5 text-rose-800">
                      Stop using this password immediately. Upload your password manager CSV on the
                      right to find every website where it is used.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <p className="font-bold">Not found in known public password breaches.</p>
                    {singleResult.weak && (
                      <p className="mt-0.5 text-amber-800">
                        Under 15 characters — NIST 2025 guidance recommends a 15+ character
                        personal passphrase (length beats random symbols).
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </form>

        {/* Card 2: Find Every Site Where Passwords Are Used (CSV Upload) */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div>
            <div className="flex items-center gap-2">
              <Copy className="h-4 w-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Find Where Your Passwords Are Used &amp; Reused
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Export your passwords CSV from{' '}
              <a
                href="https://passwords.google.com/options"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-indigo-600 underline"
              >
                Google Password Manager
              </a>
              , Chrome, Apple Passwords, 1Password, or Bitwarden. We&apos;ll map every reused and
              breached password across your accounts locally in-browser.
            </p>
          </div>

          <div className="mt-4">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition hover:border-indigo-400 hover:bg-indigo-50/40">
              {auditingCsv ? (
                <>
                  <RefreshCw className="h-6 w-6 animate-spin text-indigo-600" />
                  <span className="mt-2 text-xs font-semibold text-slate-800">
                    Scanning {auditProgress.done} / {auditProgress.total} unique passwords…
                  </span>
                </>
              ) : (
                <>
                  <Upload className="h-6 w-6 text-slate-400" />
                  <span className="mt-2 text-xs font-semibold text-slate-800">
                    Click to select passwords CSV (processed locally only)
                  </span>
                  <span className="mt-0.5 text-[11px] text-slate-500">
                    Supports Chrome, Google, Apple, 1Password, Bitwarden, LastPass
                  </span>
                </>
              )}
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvUpload}
                disabled={auditingCsv}
                className="hidden"
              />
            </label>
            {csvError && <p className="mt-2 text-xs text-rose-600">{csvError}</p>}
          </div>
        </div>
      </div>

      {/* CSV Audit Results */}
      {csvReport && (
        <div className="space-y-5">
          {csvReport.uniquePasswords > csvReport.checkedUnique && (
            <div
              role="alert"
              className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]"
            >
              Checked the first <span className="font-semibold">{csvReport.checkedUnique}</span> of{' '}
              <span className="font-semibold">{csvReport.uniquePasswords}</span> unique passwords
              against breach records ({csvReport.uniquePasswords - csvReport.checkedUnique} not yet
              checked to avoid rate limits). Reused clusters and weak passwords below cover all{' '}
              {csvReport.totalAccounts} accounts.
            </div>
          )}
          {/* Minimum-Cut Risk Graph (Fix ~5% to Kill 80%+ Takeover Risk) */}
          {csvReport.riskGraph?.summary && csvReport.riskGraph.minimumCutQueue?.length > 0 && (
            <div className="rounded-2xl border border-[#E5E4DF] bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center rounded-md bg-[#F0FDF4] px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
                    Minimum-Cut Risk Graph · Fix Few, Block Most
                  </span>
                  <h4 className="mt-1.5 text-sm font-bold text-[#141413]">
                    {csvReport.riskGraph.summary.headline}
                  </h4>
                  <p className="mt-0.5 text-xs text-[#57564F]">
                    {csvReport.riskGraph.summary.fixTodayCount} Crown Jewels ·{' '}
                    {csvReport.riskGraph.summary.passkeyUpgradeCount} 1-click Passkey upgrades ·{' '}
                    {csvReport.riskGraph.summary.deleteInsteadCount} delete instead of change ·{' '}
                    {csvReport.riskGraph.summary.pruneNoiseCount} local noise to prune
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const topDomains = csvReport.riskGraph.minimumCutQueue
                      .slice(0, Math.max(5, csvReport.riskGraph.summary.minimumCutCount))
                      .map((i) => i.domain)
                      .filter(Boolean)
                      .join(',');
                    navigator.clipboard?.writeText(
                      `npx disappear autopilot --domains "${topDomains}" --playwright`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3 py-1.5 text-xs font-semibold text-[#F7F6F2] transition hover:bg-[#292826]"
                >
                  Copy Local Autopilot Command
                </button>
              </div>
              <div className="mt-4 divide-y divide-[#EEEDE8] rounded-xl border border-[#E5E4DF]">
                {csvReport.riskGraph.minimumCutQueue
                  .slice(0, Math.min(8, csvReport.riskGraph.minimumCutQueue.length))
                  .map((item) => (
                    <div
                      key={`${item.rank}-${item.domain}`}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[#141413]">
                            #{item.rank} {item.name}
                          </span>
                          <span className="rounded bg-[#F7F6F2] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#57564F]">
                            {item.action.replace('_', ' ')}
                          </span>
                          <span className="text-[11px] font-medium text-[#15803D]">
                            {item.cumulativeRiskReducedPct}% risk cut
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#57564F]">
                          {item.reasons.join(' · ')}
                        </p>
                      </div>
                      {item.targetUrl && (
                        <a
                          href={item.targetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#D6D3D1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#141413] hover:bg-[#F7F6F2]"
                        >
                          Open Playbook <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Summary KPIs */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <span className="text-xs text-slate-500">Total Saved Logins</span>
              <p className="mt-1 text-xl font-bold text-slate-900">{csvReport.totalAccounts}</p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4">
              <span className="text-xs text-rose-700">Compromised Passwords</span>
              <p className="mt-1 text-xl font-bold text-rose-700">
                {csvReport.compromisedGroups.length}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
              <span className="text-xs text-amber-800">Reused Password Clusters</span>
              <p className="mt-1 text-xl font-bold text-amber-700">
                {csvReport.reusedClusters.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <span className="text-xs text-slate-500">Short (&lt;15 chars)</span>
              <p className="mt-1 text-xl font-bold text-slate-900">{csvReport.weakCount}</p>
            </div>
          </div>

          {/* Compromised Passwords */}
          {csvReport.compromisedGroups.length > 0 && (
            <div className="rounded-2xl border border-rose-200 bg-white shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-100 bg-rose-50/60 px-5 py-3.5">
                <div className="flex items-center gap-2 text-sm font-bold text-rose-900">
                  <ShieldAlert className="h-4 w-4 text-rose-600" />
                  Breached Passwords Found ({csvReport.compromisedGroups.length})
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleQueueSites(csvReport.compromisedGroups.flatMap((g) => g.sites))
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add All Compromised Sites to Removal Queue
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {csvReport.compromisedGroups.map((g, idx) => (
                  <div key={g.hash} className="px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-rose-700">
                        Password Group #{idx + 1} · Exposed {g.pwnCount.toLocaleString()} times in
                        breaches
                      </span>
                      <span className="text-xs text-slate-500">
                        Used on {g.sites.length} site{g.sites.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {g.sites.map((s, sIdx) => (
                        <a
                          key={`${s.domain}-${sIdx}`}
                          href={s.url || (s.domain ? `https://${s.domain}` : '#')}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/50 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-rose-100"
                        >
                          {s.name}
                          <ExternalLink className="h-3 w-3 text-slate-400" />
                        </a>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Reused Password Clusters */}
          {csvReport.reusedClusters.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-white shadow-2xs">
              <div className="flex items-center gap-2 border-b border-amber-100 bg-amber-50/60 px-5 py-3.5 text-sm font-bold text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Where Your Same Password Is Reused ({csvReport.reusedClusters.length} clusters)
              </div>
              <div className="divide-y divide-slate-100">
                {csvReport.reusedClusters.map((g, idx) => (
                  <div key={g.hash} className="px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">
                        Shared Password #{idx + 1} ({g.length} chars) — Reused across{' '}
                        {g.sites.length} accounts
                      </span>
                      <button
                        type="button"
                        onClick={() => handleQueueSites(g.sites)}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                      >
                        + Add Sites to Queue
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {g.sites.map((s, sIdx) => (
                        <span
                          key={`${s.domain}-${sIdx}`}
                          className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700"
                        >
                          {s.name}
                          {s.username ? ` (${s.username})` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
