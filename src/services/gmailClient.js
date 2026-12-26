import { fetchWorkspaceApi } from './googleAuth.js';
import { extractRegistrableDomain, sanitizeExternalUrl } from '../../shared/csv.js';
import { enrichServiceInfo } from '../../backend/directory.js';

const GMAIL_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
const SINGLE_EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export const PERSONAL_WEBMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'aol.com',
  'fastmail.com',
]);

function stripHeaderControlChars(value) {
  return String(value || '').replace(/[\r\n\0]+/g, ' ').trim();
}

function encodeRfc2047IfNeeded(subject) {
  const clean = stripHeaderControlChars(subject);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  let bin = '';
  for (const b of new TextEncoder().encode(clean)) {
    bin += String.fromCharCode(b);
  }
  return `=?UTF-8?B?${btoa(bin)}?=`;
}

/**
 * Hardened RFC 2822 MIME encoder (blocks CRLF header injection and multi-recipient smuggling).
 */
export function encodeRfc2822ToBase64Url({ to, subject, bodyText }) {
  const cleanTo = stripHeaderControlChars(to);
  if (!SINGLE_EMAIL_RE.test(cleanTo)) {
    throw new Error(`Invalid recipient email address: "${cleanTo}"`);
  }
  if (/[\r\n\0]/.test(String(to || '')) || /[\r\n\0]/.test(String(subject || ''))) {
    throw new Error('Blocked header injection characters in recipient or subject.');
  }

  const safeSubject = encodeRfc2047IfNeeded(subject || 'Data Deletion Request');
  const safeBody = String(bodyText || '').replace(/\r?\n/g, '\r\n');

  const mime = [
    `To: ${cleanTo}`,
    `Subject: ${safeSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    safeBody,
  ].join('\r\n');

  let bin = '';
  for (const b of new TextEncoder().encode(mime)) {
    bin += String.fromCharCode(b);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function parseHeader(headers, name) {
  const found = (headers || []).find((h) => h.name?.toLowerCase() === name.toLowerCase());
  return found?.value || '';
}

export function parseFromHeader(rawFrom) {
  const emailMatch = String(rawFrom || '').match(/<([^>]+)>/);
  const email = stripHeaderControlChars(emailMatch ? emailMatch[1] : rawFrom).toLowerCase();
  const rawDisplay = stripHeaderControlChars(String(rawFrom || '').replace(/<[^>]+>/g, ''))
    .replace(/^["']+|["']+$/g, '')
    .trim();
  const displayName = rawDisplay.toLowerCase() === email ? '' : rawDisplay;
  const domain = email.includes('@') ? email.split('@')[1] : '';
  const rootDomain = extractRegistrableDomain(domain);
  const cleanName =
    displayName ||
    (rootDomain ? rootDomain.split('.')[0].replace(/^./, (c) => c.toUpperCase()) : email);
  return { name: cleanName, email, domain, rootDomain };
}

export function parseListUnsubscribe(rawHeader, senderRootDomain = '') {
  if (!rawHeader) {
    return { mailto: '', url: '', mailtoSubject: 'Unsubscribe', mailtoDomainMismatch: false };
  }
  let mailto = '';
  let mailtoSubject = 'Unsubscribe';
  let url = '';

  const parts = String(rawHeader).match(/<([^>]+)>/g) || [String(rawHeader)];
  for (const raw of parts) {
    const val = raw.replace(/^<|>$/g, '').trim();
    if (val.toLowerCase().startsWith('mailto:') && !mailto) {
      const [addrPart, queryPart] = val.slice(7).split('?');
      let decodedAddr = '';
      try {
        decodedAddr = stripHeaderControlChars(decodeURIComponent(addrPart || ''));
      } catch {
        decodedAddr = stripHeaderControlChars(addrPart || '');
      }
      if (SINGLE_EMAIL_RE.test(decodedAddr)) {
        mailto = decodedAddr.toLowerCase();
        if (queryPart) {
          const params = new URLSearchParams(queryPart);
          const subj = params.get('subject');
          if (subj) mailtoSubject = stripHeaderControlChars(subj).slice(0, 120) || 'Unsubscribe';
        }
      }
    } else if (!url) {
      // Strictly HTTPS-only unsubscribe links (blocks http:// and javascript:)
      const safeHttps = sanitizeExternalUrl(val, { allowHttp: false });
      if (safeHttps) url = safeHttps;
    }
  }

  const mailtoRoot = mailto ? extractRegistrableDomain(mailto.split('@')[1] || '') : '';
  const mailtoDomainMismatch = Boolean(
    mailto && senderRootDomain && mailtoRoot && mailtoRoot !== senderRootDomain
  );

  return { mailto, url, mailtoSubject, mailtoDomainMismatch };
}

export async function getGmailProfile(options = {}) {
  return fetchWorkspaceApi(`${GMAIL_BASE}/profile`, {}, options);
}

async function fetchWithRetry(url, init, options, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fetchWorkspaceApi(url, init, options);
    } catch (err) {
      const msg = String(err?.message || '');
      // Surface 401 immediately — never swallow auth expiration
      if (msg.includes('401')) throw err;
      if ((msg.includes('429') || msg.includes('503')) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      if (attempt === retries) return null;
    }
  }
  return null;
}

/**
 * Scans Gmail metadata directly from the browser for newsletters, subscriptions,
 * and third-party account signups, grouped by registrable domain (eTLD+1).
 */
export async function scanGmailSenders({
  query = 'unsubscribe OR "welcome to" OR "verify your email" OR "granted access"',
  maxResults = 100,
  onProgress,
} = {}) {
  const ids = [];
  let pageToken = '';

  while (ids.length < maxResults) {
    const batchLimit = Math.min(100, maxResults - ids.length);
    const listUrl = `${GMAIL_BASE}/messages?maxResults=${batchLimit}&q=${encodeURIComponent(query)}${
      pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''
    }`;
    const listData = await fetchWorkspaceApi(listUrl, {}, { interactive: false });
    const pageIds = (listData?.messages || []).map((m) => m.id);
    ids.push(...pageIds);
    pageToken = listData?.nextPageToken || '';
    if (!pageToken || pageIds.length === 0) break;
  }

  if (ids.length === 0) return [];

  const sendersMap = new Map();
  const batchSize = 8;

  for (let i = 0; i < ids.length; i += batchSize) {
    const chunk = ids.slice(i, i + batchSize);
    const details = await Promise.all(
      chunk.map((id) =>
        fetchWithRetry(
          `${GMAIL_BASE}/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=List-Unsubscribe`,
          {},
          { interactive: false }
        )
      )
    );

    for (const msg of details) {
      if (!msg?.payload?.headers) continue;
      const headers = msg.payload.headers;
      const from = parseFromHeader(parseHeader(headers, 'From'));
      if (!from.email || !from.rootDomain) continue;
      if (PERSONAL_WEBMAIL_DOMAINS.has(from.rootDomain)) continue;

      const subject = parseHeader(headers, 'Subject');
      const date = parseHeader(headers, 'Date');
      const unsub = parseListUnsubscribe(parseHeader(headers, 'List-Unsubscribe'), from.rootDomain);
      const key = from.rootDomain;

      const existing = sendersMap.get(key);
      if (existing) {
        existing.count += 1;
        if (!existing.unsubscribeMailto && unsub.mailto) {
          existing.unsubscribeMailto = unsub.mailto;
          existing.unsubscribeSubject = unsub.mailtoSubject;
          existing.unsubscribeDomainMismatch = unsub.mailtoDomainMismatch;
        }
        if (!existing.unsubscribeUrl && unsub.url) {
          existing.unsubscribeUrl = unsub.url;
        }
      } else {
        const enriched = enrichServiceInfo(from.name, from.rootDomain);
        if (enriched.isComboList) continue;
        sendersMap.set(key, {
          id: key,
          serviceName: from.name,
          senderEmail: from.email,
          domain: enriched.domain || from.rootDomain,
          privacyEmail: enriched.privacyEmail || `privacy@${from.rootDomain}`,
          deleteUrl: enriched.deleteUrl || `https://${from.rootDomain}/privacy`,
          unsubscribeMailto: unsub.mailto,
          unsubscribeSubject: unsub.mailtoSubject,
          unsubscribeDomainMismatch: unsub.mailtoDomainMismatch,
          unsubscribeUrl: unsub.url,
          sampleSubject: subject.slice(0, 120),
          lastDate: date,
          count: 1,
          unsubscribed: false,
          deletionSent: false,
        });
      }
    }

    onProgress?.({ done: Math.min(i + batchSize, ids.length), total: ids.length });
  }

  return Array.from(sendersMap.values()).sort((a, b) => b.count - a.count);
}

/**
 * Sends a single email directly via the user's Gmail account (requires gmail.send scope).
 * Must ONLY be invoked after explicit user confirmation in a dialog.
 */
export async function sendGmailMessage({ to, subject, bodyText }) {
  const raw = encodeRfc2822ToBase64Url({ to, subject, bodyText });
  return fetchWorkspaceApi(
    `${GMAIL_BASE}/messages/send`,
    {
      method: 'POST',
      body: JSON.stringify({ raw }),
    },
    { interactive: true }
  );
}
