/**
 * Shared RFC 4180 CSV parser, safe URL validator, and registrable domain helper.
 * Used identically by the browser UI, local Express server, and headless Agent CLI.
 */

const TWO_PART_PUBLIC_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk',
  'com.au', 'net.au', 'org.au', 'edu.au',
  'co.il', 'org.il', 'ac.il', 'gov.il', 'net.il',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp',
  'com.br', 'net.br', 'org.br',
  'co.nz', 'org.nz', 'govt.nz',
  'co.za', 'org.za',
  'com.mx', 'org.mx',
  'com.sg', 'com.hk', 'com.tw', 'com.cn',
  'co.in', 'net.in', 'org.in', 'co.kr', 'com.tr', 'com.ar',
]);

/**
 * Extracts eTLD+1 registrable domain accurately across common multi-part public suffixes
 * (e.g. mail.shop.co.uk -> shop.co.uk, alerts.bank.co.il -> bank.co.il).
 */
export function extractRegistrableDomain(rawHost) {
  const host = String(rawHost || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/^www\./, '');
  if (!host || !host.includes('.')) return host;
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const lastTwo = parts.slice(-2).join('.');
  if (TWO_PART_PUBLIC_SUFFIXES.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

/**
 * Validates an external URL strictly allowing https: (or http: when allowHttp is true).
 * Blocks javascript:, data:, vbscript:, file:, etc.
 */
export function sanitizeExternalUrl(raw, { allowHttp = false } = {}) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || /[\r\n\0]/.test(trimmed)) return '';
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:') return u.toString();
    if (allowHttp && u.protocol === 'http:') return u.toString();
    return '';
  } catch {
    return '';
  }
}

/**
 * RFC 4180 compliant state-machine CSV parser.
 * - Strips UTF-8 BOM
 * - Preserves multiline quoted fields
 * - Unescapes doubled quotes ("")
 * - NEVER trims field values (so passwords with leading/trailing spaces hash accurately)
 */
export function parseRfc4180Csv(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }

  return rows;
}
