const TWO_PART_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'com.au', 'net.au', 'org.au', 'edu.au',
  'co.il', 'org.il', 'ac.il', 'gov.il', 'net.il', 'co.jp', 'ne.jp', 'or.jp', 'ac.jp',
  'com.br', 'net.br', 'org.br', 'co.nz', 'org.nz', 'govt.nz', 'co.za', 'org.za',
  'com.mx', 'org.mx', 'com.sg', 'com.hk', 'com.tw', 'com.cn', 'co.in', 'net.in', 'org.in', 'co.kr', 'com.tr', 'com.ar',
]);

export function extractRegistrableDomain(rawHost) {
  const host = String(rawHost || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '').replace(/^www\./, '');
  if (!host || !host.includes('.')) return host;
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const lastTwo = parts.slice(-2).join('.');
  return TWO_PART_SUFFIXES.has(lastTwo) && parts.length >= 3 ? parts.slice(-3).join('.') : lastTwo;
}

export function sanitizeExternalUrl(raw, { allowHttp = false } = {}) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || /[\r\n\0]/.test(trimmed)) return '';
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || (allowHttp && u.protocol === 'http:') ? u.toString() : '';
  } catch { return ''; }
}

/** RFC 4180 CSV parser (strips BOM, preserves multiline/spaces, unescapes ""). */
export function parseRfc4180Csv(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"' && !field.length) {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field); field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = []; field = '';
    } else field += ch;
  }
  if (field.length || row.length) {
    row.push(field);
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}
