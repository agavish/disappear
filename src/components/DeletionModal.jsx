import React, { useState, useMemo } from 'react';
import {
  X,
  ExternalLink,
  Mail,
  Copy,
  Check,
  Clock,
  ShieldAlert,
  Send,
} from 'lucide-react';
import { buildErasureLetter, buildGmailComposeUrl, buildMailtoUrl } from '../templates.js';

export default function DeletionModal({ item, defaultEmail, defaultName, onClose, onMarkSent }) {
  const [framework, setFramework] = useState('combined');
  const [recipient, setRecipient] = useState(item.privacyEmail || '');
  const [fullName, setFullName] = useState(defaultName || '');
  const [copied, setCopied] = useState(false);

  const generated = useMemo(
    () =>
      buildErasureLetter({
        framework,
        serviceName: item.serviceName || item.appName,
        email: item.email || defaultEmail || '',
        fullName,
        exposedData: item.exposedData || [],
      }),
    [framework, item, defaultEmail, fullName]
  );

  const [customSubject, setCustomSubject] = useState('');
  const [customBody, setCustomBody] = useState('');

  const subject = customSubject || generated.subject;
  const body = customBody || generated.body;

  const handleFrameworkChange = (next) => {
    setFramework(next);
    setCustomSubject('');
    setCustomBody('');
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(`To: ${recipient}\nSubject: ${subject}\n\n${body}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const gmailUrl = buildGmailComposeUrl({ to: recipient, subject, body });
  const mailtoUrl = buildMailtoUrl({ to: recipient, subject, body });
  const targetName = item.serviceName || item.appName;
  const directUrl = item.deleteUrl || item.revokeUrl;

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
      aria-labelledby="deletion-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/60 p-4 backdrop-blur-xs"
    >
      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E5E4DF] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#E5E4DF] px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-[#B91C1C]" />
              <h2 id="deletion-modal-title" className="text-lg font-semibold text-[#141413]">
                Delete Data from {targetName}
              </h2>
            </div>
            <p className="mt-0.5 text-sm text-slate-500">
              Use the direct account removal link or send a legal deletion request below.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Step 1: Direct Delete / Opt-out */}
          {directUrl && (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <span className="text-xs font-semibold tracking-wide text-indigo-700 uppercase">
                    Step 1 — Fastest Path
                  </span>
                  <p className="mt-0.5 text-sm font-medium text-slate-900">
                    Open {targetName}&apos;s official opt-out / deletion portal
                  </p>
                </div>
                <a
                  href={directUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
                >
                  Open Removal Page
                  <ExternalLink className="h-4 w-4" />
                </a>
              </div>
            </div>
          )}

          {/* Step 2: Legal Deletion Request */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Step 2 — Formal Legal Deletion Request
              </span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-medium">
                {[
                  { id: 'combined', label: 'GDPR + CCPA' },
                  { id: 'gdpr', label: 'GDPR Art. 17' },
                  { id: 'ccpa', label: 'CCPA §1798.105' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleFrameworkChange(opt.id)}
                    className={`rounded-md px-2.5 py-1 transition ${
                      framework === opt.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Privacy / DPO Email
                </label>
                <input
                  type="email"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder="privacy@company.com"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">
                  Your Name (optional)
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jane Doe"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">Subject</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setCustomSubject(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">Request Body</label>
              <textarea
                rows={9}
                value={body}
                onChange={(e) => setCustomBody(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs leading-relaxed text-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={gmailUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
            >
              <Send className="h-4 w-4" />
              Open in Gmail
            </a>
            <a
              href={mailtoUrl}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
            >
              <Mail className="h-4 w-4" />
              Mail App
            </a>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => onMarkSent(item, recipient)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-emerald-700"
          >
            <Clock className="h-4 w-4" />
            Mark Request Sent (30d Timer)
          </button>
        </div>
      </div>
    </div>
  );
}
