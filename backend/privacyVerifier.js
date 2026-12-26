import dns from 'node:dns/promises';

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PRIVACY_PATHS = ['/privacy', '/privacy-policy', '/legal/privacy-policy', '/about/privacy', '/legal/privacy'];
const BLOCKED_EMAIL_PARTS = ['.png', '.jpg', '.jpeg', '.svg', '.webp', 'example.com', 'sentry', 'wixpress', 'noreply', 'no-reply'];

function isSafePublicDomain(domain) {
  const clean = String(domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!clean || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(clean)) return false;
  if (clean === 'localhost' || clean.endsWith('.local') || clean.endsWith('.internal') || clean.endsWith('.ts.net')) {
    return false;
  }
  return true;
}

function rankPrivacyEmail(email) {
  const local = email.split('@')[0] || '';
  if (/^(dpo|dataprotection|dataprivacy|privacy|gdpr|ccpa|datarequests)$/.test(local)) return 0;
  if (/privacy|dpo|gdpr|data/.test(local)) return 1;
  if (/^(legal|compliance|security)$/.test(local)) return 2;
  if (/^(support|help|contact|info)$/.test(local)) return 3;
  return 4;
}

/**
 * Verifies DNS MX records and scrapes official privacy policy paths on a public domain
 * to extract ONLY genuinely published privacy emails — never guesses `privacy@domain`.
 */
export async function verifyPrivacyContact(domain, { timeoutMs = 5000 } = {}) {
  if (!isSafePublicDomain(domain)) {
    return { domain: '', hasMx: false, verifiedEmail: '', removalChannel: 'invalid_domain', sourceUrl: '' };
  }

  let hasMx = false;
  try {
    const mx = await dns.resolveMx(domain);
    hasMx = Array.isArray(mx) && mx.length > 0;
  } catch {
    hasMx = false;
  }

  if (!hasMx) {
    return {
      domain,
      hasMx: false,
      verifiedEmail: '',
      removalChannel: 'dead_or_no_mx',
      sourceUrl: '',
    };
  }

  for (const path of PRIVACY_PATHS) {
    const url = `https://${domain}${path}`;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      const res = await fetch(url, {
        signal: ctrl.signal,
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; DisappearPrivacyVerifier/1.0)' },
      });
      clearTimeout(timer);
      if (!res.ok) continue;

      const text = await res.text();
      const found = Array.from(new Set((text.match(EMAIL_RE) || []).map((e) => e.toLowerCase())))
        .filter((e) => !BLOCKED_EMAIL_PARTS.some((b) => e.includes(b)))
        .sort((a, b) => rankPrivacyEmail(a) - rankPrivacyEmail(b));

      if (found.length > 0) {
        return {
          domain,
          hasMx: true,
          verifiedEmail: found[0],
          candidates: found.slice(0, 5),
          removalChannel: 'email_and_portal',
          sourceUrl: res.url || url,
        };
      }
      return {
        domain,
        hasMx: true,
        verifiedEmail: '',
        candidates: [],
        removalChannel: 'portal_only',
        sourceUrl: res.url || url,
      };
    } catch {
      // Try next privacy path
    }
  }

  return {
    domain,
    hasMx: true,
    verifiedEmail: '',
    candidates: [],
    removalChannel: 'portal_only',
    sourceUrl: `https://${domain}/privacy`,
  };
}
