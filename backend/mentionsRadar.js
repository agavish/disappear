import { extractRegistrableDomain, sanitizeExternalUrl } from '../shared/csv.js';
import { findPlaybook } from './playbooks.js';
import { DATA_BROKERS } from './directory.js';
import { verifyPrivacyContact } from './privacyVerifier.js';

export const GOOGLE_REMOVAL_TOOLS = {
  resultsAboutYou: 'https://myactivity.google.com/results-about-you',
  contentRemovalForm: 'https://support.google.com/websearch/contact/content_removal_form',
  refreshOutdatedContent: 'https://search.google.com/search-console/remove-outdated-content',
  rightToBeForgottenInfo: 'https://support.google.com/legal/answer/10769224',
};

export const DARK_WEB_NEUTRALIZATION_KIT = [
  {
    id: 'google_results_about_you',
    title: 'Enable Google "Results About You" (Expanded 2026)',
    description: 'Auto-monitors Google Search for your home address, phone, email, and Gov IDs (SSN/passport/license) with 1-click de-indexing.',
    url: GOOGLE_REMOVAL_TOOLS.resultsAboutYou,
    priority: 'critical',
  },
  {
    id: 'freeze_equifax',
    title: 'Freeze Credit at Equifax (Free)',
    description: 'Neutralizes leaked SSN/DOB from dark web dumps so attackers cannot open credit lines in your name.',
    url: 'https://www.equifax.com/personal/credit-report-services/credit-freeze/',
    priority: 'critical',
  },
  {
    id: 'freeze_experian',
    title: 'Freeze Credit at Experian (Free)',
    description: 'Blocks unauthorized hard credit pulls even if your full identity is circulating in breach compilations.',
    url: 'https://www.experian.com/freeze/center.html',
    priority: 'critical',
  },
  {
    id: 'freeze_transunion',
    title: 'Freeze Credit at TransUnion (Free)',
    description: 'Completes the 3-bureau credit freeze (takes ~5 minutes total and can be thawed anytime).',
    url: 'https://www.transunion.com/credit-freeze',
    priority: 'critical',
  },
  {
    id: 'email_alias_firewall',
    title: 'Swap Non-Critical Logins to Per-Site Email Aliases',
    description: 'Use Apple Hide My Email, DuckDuckGo @duck.com, or Fastmail Masked Email so future breaches can be killed in 1 click.',
    url: 'https://duckduckgo.com/email/',
    priority: 'high',
  },
];

const BROKER_DOMAINS = new Set(DATA_BROKERS.map((b) => b.domain.toLowerCase()));

function googleSearchUrl(query) {
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

function ddgSearchUrl(query) {
  return `https://duckduckgo.com/?q=${encodeURIComponent(query)}`;
}

/**
 * Builds targeted, local-only OSINT search queries to surface public web mentions,
 * broker profiles, PDFs, old articles, forums, and paste-site leaks.
 */
export function buildMentionDorks({ fullName = '', email = '', city = '', company = '', username = '' } = {}) {
  const name = String(fullName || '').trim();
  const mail = String(email || '').trim().toLowerCase();
  const loc = String(city || '').trim();
  const org = String(company || '').trim();
  const handle = String(username || '').trim().replace(/^@/, '');

  const dorks = [];
  const push = (id, category, title, query, hint) => {
    dorks.push({
      id,
      category,
      title,
      query,
      hint,
      googleUrl: googleSearchUrl(query),
      ddgUrl: ddgSearchUrl(query),
    });
  };

  if (name) {
    push(
      'brokers_core',
      'data_brokers',
      'People-Search & Data Broker Profiles',
      `"${name}" (site:whitepages.com OR site:spokeo.com OR site:truepeoplesearch.com OR site:fastpeoplesearch.com OR site:radaris.com OR site:beenverified.com OR site:mylife.com)`,
      'Flag any hits in Google Results About You AND submit the broker opt-out portal.'
    );
    if (loc) {
      push(
        'name_city_pii',
        'pii_contact',
        'Home Address & Phone Mentions',
        `"${name}" "${loc}" ("phone" OR "address" OR "age" OR "relatives")`,
        'Pages showing your personal address or phone qualify for fast Google Search de-indexing.'
      );
    }
    push(
      'public_pdfs',
      'documents',
      'Public PDFs, Resumes & Spreadsheets',
      `"${name}" (filetype:pdf OR filetype:doc OR filetype:xlsx)`,
      'Old conference rosters, resumes, or directories often leak personal phone numbers and emails.'
    );
    push(
      'articles_blogs',
      'articles',
      'Articles, Blogs & Press Mentions',
      `"${name}"${org ? ` "${org}"` : ''} (site:medium.com OR site:substack.com OR site:wordpress.com OR inurl:blog OR inurl:news)`,
      'Ask the site owner to anonymize/remove your name, then submit to Google Refresh Outdated Content.'
    );
    push(
      'forums_archives',
      'forums',
      'Forums, Q&A & Web Archives',
      `"${name}"${handle ? ` OR "${handle}"` : ''} (site:reddit.com OR site:quora.com OR site:news.ycombinator.com OR site:web.archive.org)`,
      'Delete your own posts directly, or email site privacy teams to anonymize old threads.'
    );
  }

  if (mail) {
    push(
      'email_mentions',
      'pii_contact',
      'Direct Public Email Mentions',
      `"${mail}"`,
      'Any third-party page exposing your personal email can be de-indexed via Google Results About You.'
    );
    push(
      'paste_leaks',
      'dark_web_mirrors',
      'Public Paste Sites & Code Leaks',
      `"${mail}" (site:pastebin.com OR site:gist.github.com OR site:github.com)`,
      'If found in a public paste or repo, rotate credentials immediately and request takedown.'
    );
  }

  if (handle && !name) {
    push(
      'handle_footprint',
      'forums',
      'Username Footprint Across Web',
      `"${handle}" (site:reddit.com OR site:github.com OR site:medium.com OR site:x.com)`,
      'Identify forgotten accounts sharing your primary handle.'
    );
  }

  return dorks;
}

/**
 * Classifies a specific web mention URL into its optimal removal workflow
 * (Google Results About You, Google Content Removal, Google Refresh Outdated Content, or Site Owner Erasure).
 */
export async function classifyMentionUrl(
  rawUrl,
  { email = '', fullName = '', hasPii = false, isDeletedOnSource = false, verifyContact = false } = {}
) {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) {
    return { valid: false, url: '', error: 'URL must be a valid public https:// address.' };
  }

  const domain = extractRegistrableDomain(safeUrl);
  const playbook = findPlaybook(domain);
  const isBroker = BROKER_DOMAINS.has(domain) || playbook?.tier === 'broker';

  let verifiedEmail = playbook?.verifiedPrivacyEmail || '';
  let contactSourceUrl = '';
  if (!verifiedEmail && verifyContact && domain) {
    const check = await verifyPrivacyContact(domain, { timeoutMs: 4500 });
    if (check.verifiedEmail) {
      verifiedEmail = check.verifiedEmail;
      contactSourceUrl = check.sourceUrl;
    }
  }

  const actions = [];
  let primaryChannel = 'site_owner_erasure';

  if (isDeletedOnSource) {
    primaryChannel = 'google_outdated_content';
    actions.push({
      type: 'google_refresh_outdated',
      label: 'Ask Google to Drop Cached Snippet',
      url: GOOGLE_REMOVAL_TOOLS.refreshOutdatedContent,
    });
  } else if (isBroker || hasPii) {
    primaryChannel = 'google_results_about_you';
    actions.push({
      type: 'google_results_about_you',
      label: 'Ask Google to De-Index (Results About You)',
      url: GOOGLE_REMOVAL_TOOLS.resultsAboutYou,
    });
    actions.push({
      type: 'google_content_removal',
      label: 'Google Personal Info / Doxxing Form',
      url: GOOGLE_REMOVAL_TOOLS.contentRemovalForm,
    });
  }

  if (playbook?.deleteUrl) {
    actions.push({
      type: 'source_portal',
      label: isBroker ? 'Broker Opt-Out Portal' : 'Site Privacy / Deletion Portal',
      url: playbook.deleteUrl,
    });
  }

  const subject = `Request to Remove or Anonymize Personal Mention — ${fullName || email || domain}`;
  const body = [
    `Hello ${domain} Editorial / Privacy Team,`,
    '',
    `I am writing to respectfully request the removal or anonymization of my personal information appearing on the following page:`,
    safeUrl,
    '',
    `Under applicable data protection principles (including GDPR Article 17 / CCPA Right to Delete where applicable), please remove my name${email ? ` and email (${email})` : ''} from this page or apply a "noindex" meta tag so it no longer appears in search engines.`,
    '',
    'Thank you for your help,',
    fullName || email || 'Account Holder',
  ].join('\n');

  let gmailDraftUrl = '';
  if (verifiedEmail) {
    const p = new URLSearchParams({ view: 'cm', fs: '1', to: verifiedEmail, su: subject, body });
    gmailDraftUrl = `https://mail.google.com/mail/?${p.toString()}`;
    actions.push({
      type: 'email_site_owner',
      label: `Email ${verifiedEmail}`,
      url: gmailDraftUrl,
    });
  }

  if (!isDeletedOnSource) {
    actions.push({
      type: 'google_refresh_outdated',
      label: 'After Removal: Refresh Google Cache',
      url: GOOGLE_REMOVAL_TOOLS.refreshOutdatedContent,
    });
  }

  return {
    valid: true,
    url: safeUrl,
    domain,
    isBroker,
    primaryChannel,
    verifiedEmail,
    contactSourceUrl,
    actions,
    draftLetter: { to: verifiedEmail, subject, body, gmailDraftUrl },
  };
}

export function renderMentionsHtml({ fullName = '', email = '', dorks = [], mentions = [] } = {}) {
  const esc = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Disappear — Web Mentions &amp; Google De-Index Radar</title>
  <style>
    :root { --bg:#F7F6F2; --surface:#fff; --border:#E5E4DF; --ink:#141413; --muted:#57564F; --pine:#15803D; --pine-bg:#F0FDF4; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--ink); }
    .wrap { max-width:940px; margin:0 auto; padding:28px 20px 80px; }
    h1 { margin:0; font-size:22px; }
    h2 { margin:24px 0 10px; font-size:15px; text-transform:uppercase; letter-spacing:0.04em; color:var(--muted); }
    .sub { margin:6px 0 0; color:var(--muted); font-size:13px; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:16px; overflow:hidden; }
    .row { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; padding:14px 18px; border-bottom:1px solid #EEEDE8; }
    .row:last-child { border-bottom:none; }
    .btn { text-decoration:none; font-size:11px; font-weight:600; padding:6px 11px; border-radius:8px; background:var(--ink); color:#fff; white-space:nowrap; display:inline-block; margin-left:6px; }
    .btn-soft { background:var(--surface); color:var(--ink); border:1px solid #D6D3D1; }
    .meta { font-size:12px; color:var(--muted); margin-top:4px; }
    .mono { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:11px; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Disappear — Web Mentions &amp; Google De-Index Radar</h1>
    <p class="sub">100% Local Radar for <strong>${esc(fullName || email || 'Your Footprint')}</strong> · Ask Google to de-index PII, contact site owners, and neutralize dark web dumps.</p>
    <h2>1. Live Search Queries (Find Public Mentions)</h2>
    <div class="card">
      ${dorks
        .map(
          (d) => `<div class="row"><div><strong>${esc(d.title)}</strong><div class="meta mono">${esc(d.query)}</div><div class="meta">${esc(d.hint)}</div></div><div><a class="btn" href="${esc(d.googleUrl)}" target="_blank" rel="noopener noreferrer">Google ↗</a><a class="btn btn-soft" href="${esc(d.ddgUrl)}" target="_blank" rel="noopener noreferrer">DDG ↗</a></div></div>`
        )
        .join('')}
    </div>
    ${
      mentions.length > 0
        ? `<h2>2. Classified URLs &amp; Removal Actions (${mentions.length})</h2><div class="card">${mentions
            .map(
              (m) => `<div class="row"><div><strong>${esc(m.domain)}</strong><div class="meta mono">${esc(m.url)}</div><div class="meta">Channel: ${esc(m.primaryChannel)}${m.verifiedEmail ? ' · Verified: ' + esc(m.verifiedEmail) : ''}</div></div><div>${(m.actions || []).map((a) => `<a class="btn" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${esc(a.label)} ↗</a>`).join('')}</div></div>`
            )
            .join('')}</div>`
        : ''
    }
    <h2>3. Dark Web Neutralization Kit (Google Dark Web Report Shutdown Replacement)</h2>
    <div class="card">
      ${DARK_WEB_NEUTRALIZATION_KIT.map(
        (k) => `<div class="row"><div><strong>${esc(k.title)}</strong><div class="meta">${esc(k.description)}</div></div><div><a class="btn" href="${esc(k.url)}" target="_blank" rel="noopener noreferrer">Open ↗</a></div></div>`
      ).join('')}
    </div>
  </div>
</body>
</html>`;
}
