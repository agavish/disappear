import { fetchWorkspaceApi } from './googleAuth.js';

const GMAIL_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export function encodeRfc2822ToBase64Url({ to, subject, bodyText }) {
  const mime = [
    `To: ${to}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    bodyText,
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

function parseFromHeader(rawFrom) {
  const emailMatch = rawFrom.match(/<([^>]+)>/);
  const email = (emailMatch ? emailMatch[1] : rawFrom).trim().toLowerCase();
  const displayName = rawFrom
    .replace(/<[^>]+>/g, '')
    .replace(/^["']|["']$/g, '')
    .trim();
  const domain = email.includes('@') ? email.split('@')[1] : '';
  const rootDomain = domain.split('.').slice(-2).join('.');
  const cleanName =
    displayName ||
    (rootDomain ? rootDomain.split('.')[0].replace(/^./, (c) => c.toUpperCase()) : email);
  return { name: cleanName, email, domain, rootDomain };
}

function parseListUnsubscribe(rawHeader) {
  if (!rawHeader) return { mailto: '', url: '', mailtoSubject: 'Unsubscribe' };
  let mailto = '';
  let mailtoSubject = 'Unsubscribe';
  let url = '';

  const parts = rawHeader.match(/<([^>]+)>/g) || [rawHeader];
  for (const raw of parts) {
    const val = raw.replace(/^<|>$/g, '').trim();
    if (val.toLowerCase().startsWith('mailto:') && !mailto) {
      const [addrPart, queryPart] = val.slice(7).split('?');
      mailto = decodeURIComponent(addrPart || '').trim();
      if (queryPart) {
        const params = new URLSearchParams(queryPart);
        if (params.get('subject')) mailtoSubject = params.get('subject');
      }
    } else if (/^https?:\/\//i.test(val) && !url) {
      url = val;
    }
  }
  return { mailto, url, mailtoSubject };
}

export async function getGmailProfile(options = {}) {
  return fetchWorkspaceApi(`${GMAIL_BASE}/profile`, {}, options);
}

/**
 * Scans Gmail metadata directly from the browser for newsletters, subscriptions,
 * and third-party account signups, grouped by sender domain.
 */
export async function scanGmailSenders({
  query = 'unsubscribe OR "welcome to" OR "verify your email" OR "granted access"',
  maxResults = 80,
  onProgress,
} = {}) {
  const listUrl = `${GMAIL_BASE}/messages?maxResults=${maxResults}&q=${encodeURIComponent(query)}`;
  const listData = await fetchWorkspaceApi(listUrl, {}, { interactive: false });
  const ids = (listData?.messages || []).map((m) => m.id);

  if (ids.length === 0) return [];

  const sendersMap = new Map();
  const batchSize = 10;

  for (let i = 0; i < ids.length; i += batchSize) {
    const chunk = ids.slice(i, i + batchSize);
    const details = await Promise.all(
      chunk.map((id) =>
        fetchWorkspaceApi(
          `${GMAIL_BASE}/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=List-Unsubscribe`,
          {},
          { interactive: false }
        ).catch(() => null)
      )
    );

    for (const msg of details) {
      if (!msg?.payload?.headers) continue;
      const headers = msg.payload.headers;
      const from = parseFromHeader(parseHeader(headers, 'From'));
      if (!from.email || !from.rootDomain) continue;

      const subject = parseHeader(headers, 'Subject');
      const date = parseHeader(headers, 'Date');
      const unsub = parseListUnsubscribe(parseHeader(headers, 'List-Unsubscribe'));
      const key = from.rootDomain;

      const existing = sendersMap.get(key);
      if (existing) {
        existing.count += 1;
        if (!existing.unsubscribeMailto && unsub.mailto) {
          existing.unsubscribeMailto = unsub.mailto;
          existing.unsubscribeSubject = unsub.mailtoSubject;
        }
        if (!existing.unsubscribeUrl && unsub.url) {
          existing.unsubscribeUrl = unsub.url;
        }
      } else {
        sendersMap.set(key, {
          id: key,
          serviceName: from.name,
          senderEmail: from.email,
          domain: from.rootDomain,
          privacyEmail: `privacy@${from.rootDomain}`,
          deleteUrl: `https://${from.rootDomain}/privacy`,
          unsubscribeMailto: unsub.mailto,
          unsubscribeSubject: unsub.mailtoSubject,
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
