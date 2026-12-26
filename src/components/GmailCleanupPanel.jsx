import React, { useState, useMemo } from 'react';
import {
  Mail,
  Search,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  LogOut,
  Send,
  Trash2,
  ShieldCheck,
  Settings2,
} from 'lucide-react';
import {
  getAccessToken,
  revokeAccessToken,
  hasValidAccessToken,
  resolveClientId,
} from '../services/googleAuth.js';
import { getGmailProfile, scanGmailSenders, sendGmailMessage } from '../services/gmailClient.js';
import { buildErasureLetter } from '../templates.js';

function GoogleAuthorizeButton({ onClick, disabled, label = 'Connect Gmail (Local Only)' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="gsi-material-button inline-flex items-center gap-3 rounded-xl border border-[#141413] bg-[#141413] px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-[#292826] disabled:opacity-50"
    >
      <svg
        version="1.1"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 48 48"
        className="h-5 w-5 shrink-0"
        aria-hidden="true"
      >
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
      <span>{label}</span>
    </button>
  );
}

export default function GmailCleanupPanel({
  onTrackDeletions,
  onNotify,
}) {
  const [clientIdInput, setClientIdInput] = useState(() => resolveClientId());
  const [showClientConfig, setShowClientConfig] = useState(false);
  const [connectedEmail, setConnectedEmail] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [queryText, setQueryText] = useState(
    'unsubscribe OR "welcome to" OR "verify your email"'
  );
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState({ done: 0, total: 0 });
  const [senders, setSenders] = useState([]);
  const [filterText, setFilterText] = useState('');
  const [onlyUnsub, setOnlyUnsub] = useState(false);
  const [selectedDomains, setSelectedDomains] = useState([]);

  // Confirmation modal state: { mode: 'unsubscribe' | 'delete' | 'both', targets: Sender[] }
  const [confirmState, setConfirmState] = useState(null);
  const [showLetterPreview, setShowLetterPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendProgress, setSendProgress] = useState({ done: 0, total: 0 });

  const isConnected = Boolean(connectedEmail && hasValidAccessToken());

  const handleConnect = async () => {
    setErrorMsg('');
    setConnecting(true);
    try {
      const cid = resolveClientId(clientIdInput);
      if (!cid) {
        setShowClientConfig(true);
        throw new Error(
          'Enter your Google OAuth Web Client ID below (or set VITE_GOOGLE_CLIENT_ID in .env) to connect Gmail.'
        );
      }
      await getAccessToken({ interactive: true, clientId: cid });
      const profile = await getGmailProfile({ interactive: false });
      setConnectedEmail(profile?.emailAddress || 'Connected');
      setShowClientConfig(false);
      onNotify?.(`Connected Gmail (${profile?.emailAddress || 'ready'}) — token kept in RAM only.`);
    } catch (err) {
      setErrorMsg(err.message || 'Could not authorize Gmail.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    revokeAccessToken();
    setConnectedEmail('');
    setSenders([]);
    setSelectedDomains([]);
    onNotify?.('Disconnected Gmail and wiped token from memory.');
  };

  const handleScanInbox = async (e) => {
    e?.preventDefault();
    setErrorMsg('');
    setScanning(true);
    setScanProgress({ done: 0, total: 0 });
    try {
      const results = await scanGmailSenders({
        query: queryText.trim() || 'unsubscribe',
        maxResults: 100,
        onProgress: setScanProgress,
      });
      setSenders(results);
      setSelectedDomains([]);
      onNotify?.(`Found ${results.length} unique senders in your inbox.`);
    } catch (err) {
      setErrorMsg(err.message || 'Could not scan Gmail.');
      if (String(err.message || '').includes('401')) {
        setConnectedEmail('');
      }
    } finally {
      setScanning(false);
    }
  };

  const filteredSenders = useMemo(() => {
    return senders.filter((s) => {
      if (onlyUnsub && !s.unsubscribeMailto && !s.unsubscribeUrl) return false;
      if (filterText.trim()) {
        const q = filterText.toLowerCase();
        const hay = `${s.serviceName} ${s.domain} ${s.senderEmail} ${s.sampleSubject}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [senders, onlyUnsub, filterText]);

  const toggleDomain = (domain) => {
    setSelectedDomains((prev) =>
      prev.includes(domain) ? prev.filter((d) => d !== domain) : [...prev, domain]
    );
  };

  const selectedTargets = useMemo(
    () => senders.filter((s) => selectedDomains.includes(s.domain)),
    [senders, selectedDomains]
  );

  const executeConfirmedSend = async () => {
    if (!confirmState?.targets?.length) return;
    setSending(true);
    setErrorMsg('');

    const { mode, targets } = confirmState;
    const totalOps = targets.length;
    setSendProgress({ done: 0, total: totalOps });

    const sentDeletions = [];
    const updatedMap = new Map();
    let failedErr = null;

    try {
      for (let i = 0; i < targets.length; i += 1) {
        const target = targets[i];

        if ((mode === 'unsubscribe' || mode === 'both') && target.unsubscribeMailto) {
          await sendGmailMessage({
            to: target.unsubscribeMailto,
            subject: target.unsubscribeSubject || 'Unsubscribe',
            bodyText: `Please unsubscribe ${connectedEmail} from all mailing lists immediately.`,
          });
          updatedMap.set(target.domain, { ...(updatedMap.get(target.domain) || {}), unsubscribed: true });
        }

        if (mode === 'delete' || mode === 'both') {
          const letter = buildErasureLetter({
            framework: 'combined',
            serviceName: target.serviceName,
            email: connectedEmail,
          });
          await sendGmailMessage({
            to: target.privacyEmail,
            subject: letter.subject,
            bodyText: letter.body,
          });
          updatedMap.set(target.domain, { ...(updatedMap.get(target.domain) || {}), deletionSent: true });
          sentDeletions.push(target);
        }

        setSendProgress({ done: i + 1, total: totalOps });
      }
    } catch (err) {
      failedErr = err;
    } finally {
      // Always commit any already-sent items so partial failures never lose state or double-send
      if (updatedMap.size > 0) {
        setSenders((prev) =>
          prev.map((s) => (updatedMap.has(s.domain) ? { ...s, ...updatedMap.get(s.domain) } : s))
        );
      }
      if (sentDeletions.length > 0 && onTrackDeletions) {
        onTrackDeletions(sentDeletions, connectedEmail);
      }
      setSending(false);
    }

    if (failedErr) {
      setErrorMsg(
        `Sent ${updatedMap.size} of ${totalOps} before hitting an error: ${failedErr.message}`
      );
      return;
    }

    setSelectedDomains([]);
    setConfirmState(null);
    setShowLetterPreview(false);
    onNotify?.(
      mode === 'unsubscribe'
        ? `Sent ${totalOps} unsubscribe ${totalOps === 1 ? 'email' : 'emails'} directly from Gmail.`
        : `Sent ${sentDeletions.length} data deletion ${
            sentDeletions.length === 1 ? 'request' : 'requests'
          } via Gmail and started 30-day timers.`
    );
  };

  return (
    <div className="space-y-5">
      {/* Privacy & Connection Card */}
      <div className="rounded-2xl border border-[#E5E4DF] bg-white p-6 shadow-2xs">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-md bg-[#F0FDF4] px-2.5 py-1 text-xs font-semibold text-[#166534]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Direct browser-to-Gmail · Zero server storage
            </div>
            <h2 className="mt-2.5 text-lg font-bold text-[#141413]">
              Scan Gmail, unsubscribe &amp; send deletion requests directly
            </h2>
            <p className="mt-1 text-sm text-[#57564F]">
              Your browser talks straight to Google&apos;s Gmail API using a temporary in-memory
              token. Nothing is stored on any server. Every outgoing email requires your explicit
              confirmation first.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {isConnected ? (
              <>
                <span className="rounded-lg bg-[#F0FDF4] px-3 py-2 font-mono text-xs font-medium text-[#166534]">
                  {connectedEmail}
                </span>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D3D1] bg-white px-3 py-2 text-xs font-semibold text-[#57564F] hover:text-[#141413]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              </>
            ) : (
              <>
                <GoogleAuthorizeButton
                  onClick={handleConnect}
                  disabled={connecting}
                  label={connecting ? 'Authorizing…' : 'Connect Gmail'}
                />
                <button
                  type="button"
                  onClick={() => setShowClientConfig((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#D6D3D1] bg-white px-3 py-2.5 text-xs font-semibold text-[#57564F] hover:text-[#141413]"
                  title="Configure OAuth Client ID"
                >
                  <Settings2 className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Client ID setup helper (for local self-hosting) */}
        {showClientConfig && !isConnected && (
          <div className="mt-4 rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-4">
            <label className="block text-xs font-semibold text-[#141413]">
              Google OAuth 2.0 Web Client ID (public ID only — no client secret needed)
            </label>
            <p className="mt-1 text-xs text-[#57564F]">
              Paste your Web Client ID from{' '}
              <a
                href="https://console.cloud.google.com/auth/clients"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#141413] underline"
              >
                Google Cloud Auth Clients
              </a>{' '}
              (ensure your local URL <span className="font-mono">http://localhost:8080</span> or{' '}
              <span className="font-mono">http://localhost:5173</span> is listed under Authorized
              JavaScript origins, and your email is added under{' '}
              <a
                href="https://console.cloud.google.com/auth/audience"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#141413] underline"
              >
                Test Users
              </a>
              ).
            </p>
            <input
              type="text"
              value={clientIdInput}
              onChange={(e) => setClientIdInput(e.target.value)}
              placeholder="1234567890-abcdefg.apps.googleusercontent.com"
              className="mt-2 w-full rounded-lg border border-[#D6D3D1] bg-white px-3 py-2 font-mono text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
            />
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Connected Inbox Scanner */}
      {isConnected && (
        <div className="space-y-4">
          <form
            onSubmit={handleScanInbox}
            className="flex flex-col gap-2 rounded-2xl border border-[#E5E4DF] bg-white p-4 shadow-2xs sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A8880]" />
              <input
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder='Search Gmail (e.g. unsubscribe, "welcome to", newsletter)'
                className="w-full rounded-xl border border-[#D6D3D1] bg-[#FAF9F6] py-2 pl-10 pr-3 text-xs text-[#141413] focus:border-[#141413] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={scanning}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#141413] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#292826] disabled:opacity-50"
            >
              {scanning ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Scanning ({scanProgress.done}/{scanProgress.total || '…'})
                </>
              ) : (
                'Scan Inbox Senders'
              )}
            </button>
          </form>

          {senders.length > 0 && (
            <div className="space-y-3">
              {/* Filter & Bulk Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5E4DF] bg-white px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="search"
                    value={filterText}
                    onChange={(e) => setFilterText(e.target.value)}
                    placeholder="Filter senders…"
                    className="rounded-lg border border-[#D6D3D1] px-3 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#57564F]">
                    <input
                      type="checkbox"
                      checked={onlyUnsub}
                      onChange={(e) => setOnlyUnsub(e.target.checked)}
                      className="rounded border-[#D6D3D1] accent-[#141413]"
                    />
                    Has unsubscribe header
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedDomains(
                        selectedDomains.length === filteredSenders.length
                          ? []
                          : filteredSenders.map((s) => s.domain)
                      )
                    }
                    className="text-xs font-semibold text-[#141413] underline"
                  >
                    {selectedDomains.length === filteredSenders.length ? 'Clear all' : 'Select all'}
                  </button>
                </div>

                {selectedTargets.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmState({ mode: 'delete', targets: selectedTargets })}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#292826]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete data ({selectedTargets.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmState({ mode: 'both', targets: selectedTargets })}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#141413] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#141413] hover:bg-[#FAF9F6]"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Unsubscribe &amp; Delete ({selectedTargets.length})
                    </button>
                  </div>
                )}
              </div>

              {/* Senders List */}
              <div className="divide-y divide-[#EEEDE8] overflow-hidden rounded-2xl border border-[#E5E4DF] bg-white shadow-2xs">
                {filteredSenders.map((s) => (
                  <div
                    key={s.domain}
                    className="flex flex-col justify-between gap-3 px-5 py-4 lg:flex-row lg:items-center"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <input
                        type="checkbox"
                        checked={selectedDomains.includes(s.domain)}
                        onChange={() => toggleDomain(s.domain)}
                        className="mt-1 h-4 w-4 rounded border-[#D6D3D1] accent-[#141413]"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#141413]">{s.serviceName}</span>
                          <span className="font-mono text-xs text-[#57564F]">{s.domain}</span>
                          <span className="rounded-md bg-[#F7F6F2] px-2 py-0.5 font-mono text-[11px] text-[#57564F] tabular-nums">
                            {s.count} {s.count === 1 ? 'email' : 'emails'}
                          </span>
                          {s.unsubscribed && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#F0FDF4] px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
                              <CheckCircle2 className="h-3 w-3" />
                              Unsubscribed
                            </span>
                          )}
                          {s.deletionSent && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
                              <CheckCircle2 className="h-3 w-3" />
                              Deletion sent
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate text-xs text-[#57564F]">
                          Latest: {s.sampleSubject || s.senderEmail}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {s.unsubscribeUrl ? (
                        <a
                          href={s.unsubscribeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#D6D3D1] bg-white px-3 py-1.5 text-xs font-semibold text-[#141413] hover:bg-[#F7F6F2]"
                        >
                          Unsubscribe link
                          <ExternalLink className="h-3 w-3 text-[#57564F]" />
                        </a>
                      ) : s.unsubscribeMailto ? (
                        <button
                          type="button"
                          onClick={() => setConfirmState({ mode: 'unsubscribe', targets: [s] })}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#D6D3D1] bg-white px-3 py-1.5 text-xs font-semibold text-[#141413] hover:bg-[#F7F6F2]"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          Unsubscribe
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => setConfirmState({ mode: 'delete', targets: [s] })}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#292826]"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Request deletion
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mandatory Confirmation Dialog before any Gmail API send */}
      {confirmState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gmail-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#E5E4DF] bg-white p-6 shadow-2xl">
            <h3 id="gmail-confirm-title" className="text-base font-bold text-[#141413]">
              Confirm sending from {connectedEmail}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#57564F]">
              {confirmState.mode === 'unsubscribe'
                ? `You are about to send ${confirmState.targets.length} unsubscribe email(s) directly from your Gmail account.`
                : confirmState.mode === 'both'
                ? `You are about to send unsubscribe emails (where supported) and formal GDPR/CCPA data deletion requests to ${confirmState.targets.length} organization(s) directly from your Gmail account.`
                : `You are about to send ${confirmState.targets.length} formal GDPR/CCPA data deletion request(s) directly from your Gmail account.`}
            </p>

            <div className="mt-4 max-h-48 overflow-y-auto rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#57564F]">
                Recipients ({confirmState.targets.length})
              </p>
              <ul className="mt-1.5 space-y-1.5 font-mono text-xs text-[#141413]">
                {confirmState.targets.map((t) => (
                  <li key={t.domain} className="space-y-0.5">
                    {(confirmState.mode === 'unsubscribe' || confirmState.mode === 'both') &&
                      t.unsubscribeMailto && (
                        <div className="truncate">
                          <span className="font-sans text-[11px] font-semibold text-[#57564F]">
                            Unsubscribe:{' '}
                          </span>
                          {t.unsubscribeMailto}
                          {t.unsubscribeDomainMismatch && (
                            <span className="ml-1.5 rounded bg-[#FEF2F2] px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[#B91C1C]">
                              Off-domain
                            </span>
                          )}
                        </div>
                      )}
                    {(confirmState.mode === 'delete' || confirmState.mode === 'both') && (
                      <div className="truncate">
                        <span className="font-sans text-[11px] font-semibold text-[#57564F]">
                          Deletion:{' '}
                        </span>
                        {t.privacyEmail}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            {confirmState.mode !== 'unsubscribe' && (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => setShowLetterPreview((v) => !v)}
                  className="text-xs font-semibold text-[#141413] underline"
                >
                  {showLetterPreview ? 'Hide letter preview' : 'Preview deletion letter'}
                </button>
                {showLetterPreview && (
                  <pre className="mt-2 max-h-36 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-3 font-mono text-[11px] text-[#141413]">
                    {
                      buildErasureLetter({
                        framework: 'combined',
                        serviceName: confirmState.targets[0]?.serviceName || 'Organization',
                        email: connectedEmail,
                      }).body
                    }
                  </pre>
                )}
              </div>
            )}

            {sending && (
              <p className="mt-3 text-xs font-medium text-[#15803D]">
                Sending {sendProgress.done} / {sendProgress.total}…
              </p>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={sending}
                onClick={() => setConfirmState(null)}
                className="rounded-xl border border-[#D6D3D1] bg-white px-4 py-2 text-xs font-semibold text-[#57564F] hover:text-[#141413] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={executeConfirmedSend}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#141413] px-4 py-2 text-xs font-semibold text-white hover:bg-[#292826] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {sending ? 'Sending…' : `Confirm & Send (${confirmState.targets.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
