import React, { useState, useMemo } from 'react';
import {
  X,
  Send,
  Mail,
  Copy,
  Check,
  Clock,
  Download,
  ExternalLink,
  Layers,
} from 'lucide-react';
import { buildErasureLetter, buildGmailComposeUrl } from '../templates.js';

export default function BulkDeletionModal({
  items,
  defaultEmail,
  defaultName,
  onClose,
  onMarkAllSent,
}) {
  const [framework, setFramework] = useState('combined');
  const [mode, setMode] = useState('bcc'); // 'bcc' | 'rapid'
  const [copied, setCopied] = useState(false);

  const itemsWithEmail = useMemo(
    () => items.filter((i) => i.privacyEmail && i.privacyEmail.includes('@')),
    [items]
  );

  const bccList = useMemo(
    () => Array.from(new Set(itemsWithEmail.map((i) => i.privacyEmail.trim()))).join(','),
    [itemsWithEmail]
  );

  const universalLetter = useMemo(
    () =>
      buildErasureLetter({
        framework,
        serviceName: 'your organization',
        email: defaultEmail || items[0]?.email || '',
        fullName: defaultName || '',
        exposedData: [],
      }),
    [framework, defaultEmail, defaultName, items]
  );

  const gmailBccUrl = useMemo(() => {
    const params = new URLSearchParams({
      view: 'cm',
      fs: '1',
      to: defaultEmail || '',
      bcc: bccList,
      su: universalLetter.subject,
      body: universalLetter.body,
    });
    return `https://mail.google.com/mail/?${params.toString()}`;
  }, [defaultEmail, bccList, universalLetter]);

  const handleCopyAll = async () => {
    await navigator.clipboard.writeText(
      `BCC: ${bccList}\nSubject: ${universalLetter.subject}\n\n${universalLetter.body}`
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportCsv = () => {
    const header = ['Service', 'Email', 'Category', 'Status', 'Privacy Email', 'Delete URL', 'Deadline'];
    const rows = items.map((i) => [
      i.serviceName || i.appName || '',
      i.email || defaultEmail || '',
      i.category || 'oauth',
      i.status || '',
      i.privacyEmail || '',
      i.deleteUrl || i.revokeUrl || '',
      i.deadlineAt || '',
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `disappear-deletion-batch-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  React.useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-deletion-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/60 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E5E4DF] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#E5E4DF] px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-[#141413]" />
              <h2 id="bulk-deletion-modal-title" className="text-lg font-bold text-[#141413]">
                Bulk Deletion Request ({items.length} selected)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[#57564F]">
              Send a single BCC erasure blast to all {itemsWithEmail.length} privacy contacts at
              once, or rapid-fire individual links.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[#57564F] hover:bg-[#F7F6F2] hover:text-[#141413]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode & Legal Framework Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-6 py-3">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setMode('bcc')}
              className={`rounded-md px-3 py-1.5 transition ${
                mode === 'bcc' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              1-Click BCC Blast ({itemsWithEmail.length})
            </button>
            <button
              type="button"
              onClick={() => setMode('rapid')}
              className={`rounded-md px-3 py-1.5 transition ${
                mode === 'rapid' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Individual Queue ({items.length})
            </button>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-medium">
            {[
              { id: 'combined', label: 'GDPR + CCPA' },
              { id: 'gdpr', label: 'GDPR Art. 17' },
              { id: 'ccpa', label: 'CCPA §1798.105' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFramework(opt.id)}
                className={`rounded-md px-2.5 py-1 transition ${
                  framework === opt.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {mode === 'bcc' ? (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  BCC Privacy / DPO Recipients ({itemsWithEmail.length} addresses)
                </label>
                <div className="mt-1 max-h-24 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs text-slate-700">
                  {bccList || 'No privacy email addresses found on selected items.'}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600">Subject</label>
                <div className="mt-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900">
                  {universalLetter.subject}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Universal Legal Erasure Demand
                </label>
                <pre className="mt-1 whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800">
                  {universalLetter.body}
                </pre>
              </div>
            </>
          ) : (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {items.map((item) => {
                const name = item.serviceName || item.appName;
                const letter = buildErasureLetter({
                  framework,
                  serviceName: name,
                  email: item.email || defaultEmail || '',
                  fullName: defaultName || '',
                  exposedData: item.exposedData || [],
                });
                const gUrl = buildGmailComposeUrl({
                  to: item.privacyEmail || '',
                  subject: letter.subject,
                  body: letter.body,
                });
                const directUrl = item.deleteUrl || item.revokeUrl;
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{name}</p>
                      <p className="text-xs text-slate-500">
                        {item.privacyEmail || 'Use direct removal portal'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {directUrl && (
                        <a
                          href={directUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Portal
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {item.privacyEmail && (
                        <a
                          href={gUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          Open Gmail
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex flex-wrap items-center gap-2">
            {bccList && (
              <a
                href={gmailBccUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
              >
                <Send className="h-3.5 w-3.5" />
                Open BCC Blast in Gmail
              </a>
            )}
            <button
              type="button"
              onClick={handleCopyAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy All'}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>

          <button
            type="button"
            onClick={() => onMarkAllSent(items)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
          >
            <Clock className="h-3.5 w-3.5" />
            Mark All {items.length} Sent (30d Timers)
          </button>
        </div>
      </div>
    </div>
  );
}
