import React, { useState } from 'react';
import { Globe, Search, ExternalLink, ShieldAlert, Mail, RefreshCw, CheckCircle2 } from 'lucide-react';

const GOOGLE_TOOLS = [
  {
    id: 'results',
    title: 'Google "Results About You" (Expanded 2026)',
    desc: 'Monitors & 1-click de-indexes pages showing your address, phone, email, SSN, passport, or driver’s license.',
    url: 'https://myactivity.google.com/results-about-you',
  },
  {
    id: 'removal',
    title: 'Google Personal Info / Doxxing Removal Form',
    desc: 'Request removal of doxxing, financial/medical info, non-consensual images, or EU/UK Right to Be Forgotten URLs.',
    url: 'https://support.google.com/websearch/contact/content_removal_form',
  },
  {
    id: 'outdated',
    title: 'Google Refresh Outdated Content',
    desc: 'Force Google Search to drop cached snippets immediately once a website deletes or edits your mention.',
    url: 'https://search.google.com/search-console/remove-outdated-content',
  },
];

export default function WebMentionsPanel({ defaultEmail = '' }) {
  const [fullName, setFullName] = useState('');
  const [city, setCity] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState(defaultEmail);
  const [urlsText, setUrlsText] = useState('');
  const [hasPii, setHasPii] = useState(true);
  const [isDeletedOnSource, setIsDeletedOnSource] = useState(false);
  const [verifyContact, setVerifyContact] = useState(true);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleAnalyze = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const urls = urlsText
        .split(/\r?\n/)
        .map((u) => u.trim())
        .filter(Boolean);
      const resp = await fetch('/api/mentions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          email,
          city,
          company,
          urls,
          hasPii,
          isDeletedOnSource,
          verifyContact,
        }),
      });
      const text = await resp.text();
      const data = JSON.parse(text);
      if (!resp.ok) throw new Error(data.error || 'Could not analyze mentions.');
      setResult(data);
    } catch (err) {
      setError(err.message || 'Failed to build Web Mentions Radar.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Official Google De-Index Tools */}
      <div className="rounded-2xl border border-[#E5E4DF] bg-white p-5">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-[#141413]" />
          <h3 className="text-sm font-bold text-[#141413]">
            Ask Google to De-Index Your Info (Official Free Tools)
          </h3>
        </div>
        <p className="mt-1 text-xs text-[#57564F]">
          Google can&apos;t delete pages off third-party servers, but it will remove pages exposing your personal contact info, IDs, or deleted snippets from Search.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {GOOGLE_TOOLS.map((t) => (
            <a
              key={t.id}
              href={t.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col justify-between rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-3.5 transition hover:border-[#141413]"
            >
              <div>
                <p className="text-xs font-bold text-[#141413]">{t.title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#57564F]">{t.desc}</p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D]">
                Open Google Tool <ExternalLink className="h-3 w-3" />
              </span>
            </a>
          ))}
        </div>
      </div>

      {/* Local OSINT Radar + URL Removal Classifier */}
      <form onSubmit={handleAnalyze} className="rounded-2xl border border-[#E5E4DF] bg-white p-5">
        <div className="flex items-center gap-2">
          <Search className="h-4 w-4 text-[#141413]" />
          <h3 className="text-sm font-bold text-[#141413]">
            Web Mentions, Articles &amp; Dark Web Radar (100% Local)
          </h3>
        </div>
        <p className="mt-1 text-xs text-[#57564F]">
          Generate targeted search queries for data brokers, public PDFs, old articles, and paste leaks — or paste any URLs you found to get verified site-owner removal drafts &amp; Google de-index links.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Full Name (e.g. Jane Doe)"
            className="rounded-xl border border-[#D6D3D1] bg-[#FAF9F6] px-3.5 py-2 text-xs text-[#141413]"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email address"
            className="rounded-xl border border-[#D6D3D1] bg-[#FAF9F6] px-3.5 py-2 text-xs text-[#141413]"
          />
          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="City (optional — finds address/phone leaks)"
            className="rounded-xl border border-[#D6D3D1] bg-[#FAF9F6] px-3.5 py-2 text-xs text-[#141413]"
          />
          <input
            type="text"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="Company / Past Employer (optional)"
            className="rounded-xl border border-[#D6D3D1] bg-[#FAF9F6] px-3.5 py-2 text-xs text-[#141413]"
          />
        </div>

        <div className="mt-3">
          <label className="block text-xs font-semibold text-[#141413]">
            Paste URLs to Remove or De-Index (one https:// URL per line, optional)
          </label>
          <textarea
            rows={3}
            value={urlsText}
            onChange={(e) => setUrlsText(e.target.value)}
            placeholder={'https://www.whitepages.com/name/...\nhttps://oldblog.example.com/interview-2019'}
            className="mt-1.5 w-full rounded-xl border border-[#D6D3D1] bg-[#FAF9F6] p-3 font-mono text-xs text-[#141413]"
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-[#57564F]">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={hasPii} onChange={(e) => setHasPii(e.target.checked)} />
            Pages contain personal contact info / PII
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={isDeletedOnSource}
              onChange={(e) => setIsDeletedOnSource(e.target.checked)}
            />
            Already deleted on source (still in Google cache)
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={verifyContact}
              onChange={(e) => setVerifyContact(e.target.checked)}
            />
            Live-verify site privacy email (zero guessing)
          </label>
        </div>

        {error && <p className="mt-2 text-xs text-[#B91C1C]">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#141413] px-4 py-2 text-xs font-semibold text-[#F7F6F2] transition hover:bg-[#292826] disabled:opacity-50"
        >
          {loading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
          {loading ? 'Building Radar & Verifying Contacts…' : 'Generate Web Mentions & De-Index Plan'}
        </button>
      </form>

      {result && (
        <div className="space-y-5">
          {result.dorks?.length > 0 && (
            <div className="rounded-2xl border border-[#E5E4DF] bg-white p-5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#57564F]">
                1. Targeted Web &amp; Leak Search Queries ({result.dorks.length})
              </h4>
              <div className="mt-3 divide-y divide-[#EEEDE8]">
                {result.dorks.map((d) => (
                  <div key={d.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#141413]">{d.title}</p>
                      <p className="mt-0.5 break-all font-mono text-[11px] text-[#57564F]">{d.query}</p>
                      <p className="mt-0.5 text-[11px] text-[#57564F]">{d.hint}</p>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <a
                        href={d.googleUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg bg-[#141413] px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        Google ↗
                      </a>
                      <a
                        href={d.ddgUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg border border-[#D6D3D1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#141413]"
                      >
                        DDG ↗
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.mentions?.length > 0 && (
            <div className="rounded-2xl border border-[#E5E4DF] bg-white p-5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#57564F]">
                2. Classified Mention URLs &amp; Removal Actions ({result.mentions.length})
              </h4>
              <div className="mt-3 divide-y divide-[#EEEDE8]">
                {result.mentions.map((m, idx) => (
                  <div key={idx} className="py-3">
                    {!m.valid ? (
                      <p className="text-xs text-[#B91C1C]">{m.error}</p>
                    ) : (
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-[#141413]">{m.domain}</span>
                            <span className="rounded bg-[#F0FDF4] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#15803D]">
                              {m.primaryChannel.replace(/_/g, ' ')}
                            </span>
                            {m.verifiedEmail && (
                              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#15803D]">
                                <CheckCircle2 className="h-3 w-3" /> {m.verifiedEmail}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 break-all font-mono text-[11px] text-[#57564F]">{m.url}</p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(m.actions || []).map((a, aIdx) => (
                            <a
                              key={aIdx}
                              href={a.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D6D3D1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#141413] hover:bg-[#F7F6F2]"
                            >
                              {a.type === 'email_site_owner' && <Mail className="h-3 w-3" />}
                              {a.label} ↗
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Dark Web Neutralization Kit (Replaces Discontinued Google Dark Web Report) */}
          <div className="rounded-2xl border border-[#E5E4DF] bg-white p-5">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#B45309]" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#141413]">
                3. Dark Web Neutralization Kit (Google Dark Web Report Shutdown Replacement)
              </h4>
            </div>
            <p className="mt-1 text-xs text-[#57564F]">
              Google shut down its Dark Web Report in Feb 2026, and leaked dumps cannot be deleted once circulated. Neutralize them permanently:
            </p>
            <div className="mt-3 divide-y divide-[#EEEDE8]">
              {(result.darkWebNeutralization || []).map((k) => (
                <div key={k.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-xs font-bold text-[#141413]">{k.title}</p>
                    <p className="mt-0.5 text-[11px] text-[#57564F]">{k.description}</p>
                  </div>
                  <a
                    href={k.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg bg-[#141413] px-3 py-1.5 text-[11px] font-semibold text-white"
                  >
                    Open ↗
                  </a>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
