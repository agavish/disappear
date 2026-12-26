import React, { useState, useMemo } from 'react';
import {
  UserSearch,
  ExternalLink,
  ShieldAlert,
  MapPin,
  Phone,
  Mail,
  User,
  Globe,
  Plus,
} from 'lucide-react';

const PII_BUCKETS = [
  {
    id: 'passwords',
    label: 'Passwords & Credentials',
    regex: /password|hash|credential|pin|secret/i,
    severity: 'high',
  },
  {
    id: 'financial',
    label: 'Financial / Gov ID / SSN',
    regex: /ssn|social security|credit|bank|card|financial|passport|driver|tax/i,
    severity: 'high',
  },
  {
    id: 'phone',
    label: 'Phone Numbers',
    regex: /phone|mobile|sms|tel/i,
    severity: 'medium',
  },
  {
    id: 'address',
    label: 'Physical & Home Addresses',
    regex: /address|street|zip|postal|location|geo|city/i,
    severity: 'medium',
  },
  {
    id: 'identity',
    label: 'Full Name / DOB / Gender',
    regex: /name|birth|dob|age|gender|relative/i,
    severity: 'medium',
  },
  {
    id: 'online',
    label: 'Email / IP / Usernames / Social',
    regex: /email|ip|username|social|profile|handle/i,
    severity: 'low',
  },
];

export default function PiiRadarPanel({
  defaultEmail,
  defaultName,
  exposures,
  scanResult,
  onAddBrokerToQueue,
}) {
  const [fullName, setFullName] = useState(defaultName || '');
  const [cityState, setCityState] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(defaultEmail || '');

  // Aggregate PII categories exposed across all known breaches & tracked exposures
  const piiBreakdown = useMemo(() => {
    const combined = [];
    const seen = new Set();

    for (const ex of exposures) {
      const k = ex.serviceName.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        combined.push(ex);
      }
    }
    if (scanResult?.breaches) {
      for (const b of scanResult.breaches) {
        const k = b.serviceName.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          combined.push(b);
        }
      }
    }

    return PII_BUCKETS.map((bucket) => {
      const matchedServices = combined
        .filter((item) =>
          (item.exposedData || []).some((d) => bucket.regex.test(String(d)))
        )
        .map((item) => item.serviceName);
      return {
        ...bucket,
        services: matchedServices,
      };
    });
  }, [exposures, scanResult]);

  const cleanName = fullName.trim();
  const cleanCity = cityState.trim();
  const cleanPhone = phone.trim();
  const cleanEmail = email.trim();

  const searchLinks = useMemo(() => {
    const links = [];
    if (cleanName) {
      const nameSlug = encodeURIComponent(cleanName);
      const cityQuery = cleanCity ? ` "${cleanCity}"` : '';
      links.push(
        {
          site: 'Google Exact Name + Location',
          domain: 'google.com',
          url: `https://www.google.com/search?q=${encodeURIComponent(`"${cleanName}"${cityQuery}`)}`,
          deleteUrl: 'https://myactivity.google.com/results-about-you',
          privacyEmail: '',
          tag: 'Web Search',
        },
        {
          site: 'Google "Results About You" Removal',
          domain: 'google.com',
          url: 'https://myactivity.google.com/results-about-you',
          deleteUrl: 'https://myactivity.google.com/results-about-you',
          privacyEmail: '',
          tag: 'Official Google Tool',
        },
        {
          site: 'TruePeopleSearch',
          domain: 'truepeoplesearch.com',
          url: `https://www.truepeoplesearch.com/results?name=${nameSlug}${cleanCity ? `&citystatezip=${encodeURIComponent(cleanCity)}` : ''}`,
          deleteUrl: 'https://www.truepeoplesearch.com/removal',
          privacyEmail: 'support@truepeoplesearch.com',
          tag: 'Data Broker',
        },
        {
          site: 'Whitepages',
          domain: 'whitepages.com',
          url: `https://www.whitepages.com/name/${encodeURIComponent(cleanName.replace(/\s+/g, '-'))}`,
          deleteUrl: 'https://www.whitepages.com/suppression-requests',
          privacyEmail: 'privacy@whitepages.com',
          tag: 'Data Broker',
        },
        {
          site: 'Spokeo',
          domain: 'spokeo.com',
          url: `https://www.spokeo.com/${encodeURIComponent(cleanName.replace(/\s+/g, '-'))}`,
          deleteUrl: 'https://www.spokeo.com/optout',
          privacyEmail: 'privacy@spokeo.com',
          tag: 'Data Broker',
        },
        {
          site: 'Radaris',
          domain: 'radaris.com',
          url: `https://radaris.com/p/${encodeURIComponent(cleanName.replace(/\s+/g, '/'))}/`,
          deleteUrl: 'https://radaris.com/control/privacy',
          privacyEmail: 'privacy@radaris.com',
          tag: 'Data Broker',
        }
      );
    }

    if (cleanEmail) {
      links.push(
        {
          site: 'Google Public Email Leaks',
          domain: 'google.com',
          url: `https://www.google.com/search?q=${encodeURIComponent(`"${cleanEmail}"`)}`,
          deleteUrl: 'https://myactivity.google.com/results-about-you',
          privacyEmail: '',
          tag: 'Email Dork',
        },
        {
          site: 'GitHub & Pastebin Leak Dork',
          domain: 'google.com',
          url: `https://www.google.com/search?q=${encodeURIComponent(`"${cleanEmail}" (site:pastebin.com OR site:github.com OR site:gist.github.com)`)}`,
          deleteUrl: 'https://myactivity.google.com/results-about-you',
          privacyEmail: '',
          tag: 'Code / Paste Leaks',
        }
      );
    }

    if (cleanPhone) {
      links.push({
        site: 'Google Public Phone Exposure',
        domain: 'google.com',
        url: `https://www.google.com/search?q=${encodeURIComponent(`"${cleanPhone}"`)}`,
        deleteUrl: 'https://myactivity.google.com/results-about-you',
        privacyEmail: '',
        tag: 'Phone Dork',
      });
    }

    return links;
  }, [cleanName, cleanCity, cleanPhone, cleanEmail]);

  return (
    <div className="space-y-6">
      {/* Section 1: Exposed PII Categories from Breaches */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-rose-600" />
          <h2 className="text-base font-bold text-slate-900">
            Your Exposed PII Map (From Scans &amp; Queue)
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Every category of personal data exposed across your scanned breaches and tracked data
          brokers.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {piiBreakdown.map((bucket) => (
            <div
              key={bucket.id}
              className={`rounded-xl border p-4 ${
                bucket.services.length > 0
                  ? bucket.severity === 'high'
                    ? 'border-rose-200 bg-rose-50/50'
                    : 'border-amber-200 bg-amber-50/40'
                  : 'border-slate-200 bg-slate-50/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">{bucket.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    bucket.services.length > 0
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {bucket.services.length > 0
                    ? `${bucket.services.length} source${bucket.services.length === 1 ? '' : 's'}`
                    : 'None detected'}
                </span>
              </div>
              {bucket.services.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1">
                  {bucket.services.slice(0, 6).map((name) => (
                    <span
                      key={name}
                      className="rounded bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-700 shadow-2xs ring-1 ring-slate-200"
                    >
                      {name}
                    </span>
                  ))}
                  {bucket.services.length > 6 && (
                    <span className="text-[11px] text-slate-500">
                      +{bucket.services.length - 6} more
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Section 2: Live Web & People-Search PII Finder */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex items-center gap-2">
          <UserSearch className="h-5 w-5 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">
            Search Where Your PII Appears Publicly on the Web
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Enter any details below (kept strictly in your browser) to generate instant search checks
          across Google, paste/code leak sites, and major people-search brokers.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="flex items-center gap-1 text-xs font-medium text-slate-600">
              <User className="h-3.5 w-3.5" /> Full Name
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Jane Doe"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="flex items-center gap-1 text-xs font-medium text-slate-600">
              <MapPin className="h-3.5 w-3.5" /> City / State
            </label>
            <input
              type="text"
              value={cityState}
              onChange={(e) => setCityState(e.target.value)}
              placeholder="Austin, TX"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="flex items-center gap-1 text-xs font-medium text-slate-600">
              <Mail className="h-3.5 w-3.5" /> Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@gmail.com"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="flex items-center gap-1 text-xs font-medium text-slate-600">
              <Phone className="h-3.5 w-3.5" /> Phone (optional)
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="555-123-4567"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {searchLinks.length > 0 ? (
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {searchLinks.map((link) => (
              <div
                key={link.site}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
              >
                <div>
                  <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800 uppercase">
                    {link.tag}
                  </span>
                  <h4 className="mt-1.5 text-sm font-semibold text-slate-900">{link.site}</h4>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    Check Exposure
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  {link.tag === 'Data Broker' && (
                    <button
                      type="button"
                      onClick={() =>
                        onAddBrokerToQueue(
                          [
                            {
                              serviceName: link.site,
                              domain: link.domain,
                              category: 'broker',
                              severity: 'high',
                              exposedData: ['Full Name', 'Address', 'Phone Numbers'],
                              deleteUrl: link.deleteUrl,
                              privacyEmail: link.privacyEmail,
                              description: `Public PII listing found via PII Radar for ${cleanName}.`,
                            },
                          ],
                          cleanEmail || defaultEmail || 'my-email@example.com'
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                    >
                      <Plus className="h-3 w-3" />
                      Queue Removal
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-xs text-slate-400">
            Type your name, email, or phone above to generate live public-exposure checks.
          </p>
        )}
      </div>
    </div>
  );
}
