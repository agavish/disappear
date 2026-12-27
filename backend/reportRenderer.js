import { DATA_BROKERS } from './directory.js';
import { GOOGLE_REMOVAL_TOOLS } from './mentionsRadar.js';

const EVERYDAY_ACTIVE_DOMAINS = new Set([
  'google.com',
  'apple.com',
  'linkedin.com',
  'dropbox.com',
  'x.com',
  'twitter.com',
  'doordash.com',
  'canva.com',
  'trello.com',
  'github.com',
  'amazon.com',
  'slack.com',
  'notion.so',
  'figma.com',
  'spotify.com',
  'uber.com',
  'airbnb.com',
]);

/**
 * Generates a self-contained, zero-dependency 1-page interactive Disappear Removal Sheet HTML
 * for any scanned email address (breaches + curated data brokers + Google OAuth / De-Index shortcuts).
 */
export function renderRemovalSheetHtml({ email, breaches = [], scannedAt = new Date().toISOString() } = {}) {
  const actionableBreaches = breaches.filter((b) => !b.isComboList);
  const comboLists = breaches.filter((b) => b.isComboList);

  const items = [
    ...actionableBreaches.map((b) => {
      const domain = (b.domain || '').toLowerCase();
      const isEveryday = EVERYDAY_ACTIVE_DOMAINS.has(domain);
      return {
        id: `breach:${domain || b.serviceName.toLowerCase()}`,
        serviceName: b.serviceName,
        domain,
        type: 'Breach',
        year: String(b.breachDate || '').slice(0, 4) || 'Breach',
        severity: b.severity || 'medium',
        exposedData: Array.isArray(b.exposedData) ? b.exposedData : [],
        privacyEmail: b.privacyEmail || '',
        deleteUrl: b.deleteUrl || '',
        note: b.note || '',
        recommended: !isEveryday && Boolean(b.privacyEmail || b.deleteUrl),
      };
    }),
    ...DATA_BROKERS.map((br) => ({
      id: `broker:${br.domain}`,
      serviceName: br.serviceName,
      domain: br.domain,
      type: 'Data Broker',
      year: 'Active',
      severity: br.severity || 'high',
      exposedData: br.exposedData || [],
      privacyEmail: br.privacyEmail || '',
      deleteUrl: br.deleteUrl || '',
      note: br.description || '',
      recommended: br.severity === 'high',
    })),
  ];

  const payload = JSON.stringify({
    email,
    scannedAt,
    items,
    comboLists: comboLists.map((c) => ({
      serviceName: c.serviceName,
      breachDate: c.breachDate || 'Unknown',
    })),
    googleConnectionsUrl: 'https://myaccount.google.com/connections?filters=3,4',
    googleResultsAboutYouUrl: GOOGLE_REMOVAL_TOOLS.resultsAboutYou,
  }).replace(/</g, '\\u003c');

  const safeEmail = String(email || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Disappear — Removal Sheet for ${safeEmail}</title>
  <style>
    :root { --bg:#F7F6F2; --surface:#FFFFFF; --surface-soft:#FAF9F6; --border:#E5E4DF; --ink:#141413; --muted:#57564F; --pine:#15803D; --pine-bg:#F0FDF4; --crimson:#B91C1C; --crimson-bg:#FEF2F2; --ochre:#B45309; --ochre-bg:#FFFBEB; --indigo:#3730A3; --indigo-bg:#EEF2FF; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--ink); -webkit-font-smoothing:antialiased; }
    .wrap { max-width:960px; margin:0 auto; padding:28px 20px 110px; }
    header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:flex-start; gap:16px; margin-bottom:20px; }
    h1 { margin:0; font-size:22px; letter-spacing:-0.02em; }
    .sub { margin:4px 0 0; font-size:13px; color:var(--muted); }
    .badge { display:inline-flex; align-items:center; gap:6px; padding:5px 10px; border-radius:8px; font-size:11px; font-weight:600; background:var(--pine-bg); color:var(--pine); border:1px solid #BBF7D0; }
    .quick-links { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:16px; }
    .controls { display:flex; flex-wrap:wrap; gap:8px; align-items:center; justify-content:space-between; margin-bottom:14px; }
    .tabs { display:flex; flex-wrap:wrap; gap:6px; }
    .tab { border:1px solid var(--border); background:var(--surface); color:var(--muted); padding:6px 12px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer; }
    .tab.active { background:var(--ink); color:#fff; border-color:var(--ink); }
    .search { border:1px solid #D6D3D1; background:var(--surface); padding:7px 12px; border-radius:8px; font-size:12px; min-width:200px; color:var(--ink); }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:16px; overflow:hidden; }
    .row { display:flex; align-items:flex-start; justify-content:space-between; gap:14px; padding:14px 18px; border-bottom:1px solid #EEEDE8; }
    .row:last-child { border-bottom:none; }
    .row:hover { background:var(--surface-soft); }
    .row-left { display:flex; align-items:flex-start; gap:12px; min-width:0; flex:1; }
    .row input[type="checkbox"] { margin-top:3px; width:16px; height:16px; accent-color:var(--ink); cursor:pointer; flex-shrink:0; }
    .title-line { display:flex; flex-wrap:wrap; align-items:center; gap:6px; }
    .name { font-weight:700; font-size:14px; }
    .pill { font-size:10px; font-weight:700; padding:2px 7px; border-radius:5px; text-transform:uppercase; }
    .pill-high { background:var(--crimson-bg); color:var(--crimson); }
    .pill-medium { background:var(--ochre-bg); color:var(--ochre); }
    .pill-low { background:#F5F5F4; color:var(--muted); }
    .pill-rec { background:var(--pine-bg); color:var(--pine); }
    .pill-type { background:#F5F5F4; color:var(--muted); }
    .meta { margin-top:4px; font-size:12px; color:var(--muted); word-break:break-word; }
    .mono { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:11px; }
    .chips { display:flex; flex-wrap:wrap; gap:4px; margin-top:6px; }
    .chip { font-size:10px; background:var(--bg); color:var(--muted); padding:2px 6px; border-radius:4px; }
    .row-actions { display:flex; flex-wrap:wrap; gap:6px; flex-shrink:0; }
    .btn-sm { text-decoration:none; font-size:11px; font-weight:600; padding:6px 10px; border-radius:8px; border:1px solid #D6D3D1; background:var(--surface); color:var(--ink); cursor:pointer; display:inline-flex; align-items:center; gap:4px; }
    .btn-dark { background:var(--ink); color:#fff; border-color:var(--ink); }
    .btn-oauth { background:var(--indigo-bg); color:var(--indigo); border-color:#C7D2FE; }
    .sticky-bar { position:fixed; bottom:0; left:0; right:0; background:rgba(255,255,255,0.96); backdrop-filter:blur(8px); border-top:1px solid var(--border); padding:14px 20px; display:flex; justify-content:center; z-index:20; }
    .sticky-inner { width:100%; max-width:960px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; }
    .btn-primary { text-decoration:none; border:none; background:var(--ink); color:#fff; padding:10px 18px; border-radius:10px; font-size:13px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:8px; }
    .btn-primary.disabled { opacity:0.4; pointer-events:none; }
    .dump-section { margin-top:28px; }
    .dump-title { font-size:12px; font-weight:700; color:var(--muted); margin:0 0 8px; text-transform:uppercase; letter-spacing:0.04em; }
    .toast { position:fixed; top:18px; right:18px; background:var(--ink); color:#fff; padding:10px 14px; border-radius:10px; font-size:12px; font-weight:600; display:none; z-index:50; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>Disappear — Recommended Removal Sheet</h1>
        <p class="sub">Live scan for <strong class="mono">${safeEmail}</strong> · Only verified privacy emails included (zero guessing).</p>
      </div>
      <span class="badge">100% Local · Nothing Sent Until You Click Send</span>
    </header>
    <div class="quick-links">
      <a class="btn-sm btn-oauth" href="https://myaccount.google.com/connections?filters=3,4" target="_blank" rel="noopener noreferrer">Audit Google OAuth Apps ↗</a>
      <a class="btn-sm" href="${GOOGLE_REMOVAL_TOOLS.resultsAboutYou}" target="_blank" rel="noopener noreferrer">Google "Results About You" ↗</a>
      <a class="btn-sm" href="${GOOGLE_REMOVAL_TOOLS.contentRemovalForm}" target="_blank" rel="noopener noreferrer">Google De-Index Form ↗</a>
    </div>
    <div class="controls">
      <div class="tabs" id="filterTabs">
        <button class="tab active" data-filter="all">All (<span id="countAll">0</span>)</button>
        <button class="tab" data-filter="recommended">Recommended</button>
        <button class="tab" data-filter="Breach">Breaches (${actionableBreaches.length})</button>
        <button class="tab" data-filter="Data Broker">Data Brokers (${DATA_BROKERS.length})</button>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <button class="tab" id="btnSelectRec">Select Recommended</button>
        <button class="tab" id="btnSelectNone">Clear</button>
        <input class="search" id="searchInput" type="search" placeholder="Filter services…" />
      </div>
    </div>
    <div class="card" id="listContainer"></div>
    <div class="dump-section" id="dumpSection" style="display:none;">
      <p class="dump-title">Excluded: Breach Compilations (<span id="dumpCount">0</span>) — No Account to Delete</p>
      <div class="card" id="dumpContainer"></div>
    </div>
  </div>
  <div class="sticky-bar">
    <div class="sticky-inner">
      <div style="font-size:13px;"><strong id="selectedCount">0</strong> selected · <span id="emailCount" style="color:var(--muted);">0 verified privacy contacts</span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn-sm" id="btnCopyBcc">Copy BCC + Letter</button>
        <a class="btn-primary" id="btnGmailBlast" href="#" target="_blank" rel="noopener noreferrer">Send Selected Deletion Requests in Gmail</a>
      </div>
    </div>
  </div>
  <div class="toast" id="toast"></div>
  <script>
    const DATA = ${payload};
    const selected = new Set(DATA.items.filter(i => i.recommended).map(i => i.id));
    let activeFilter = 'all';
    let searchTerm = '';
    const esc = (s) => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    function buildLetter(serviceName) {
      const today = new Date().toLocaleDateString('en-US', { year:'numeric', month:'long', day:'numeric' });
      return {
        subject: 'Formal Data Deletion & Account Erasure Request — ' + DATA.email,
        body: 'Date: ' + today + '\\n\\nTo the Privacy Team / Data Protection Officer at ' + serviceName + ',\\n\\nI am submitting a formal request to permanently delete my account and erase all personal data associated with my email address (' + DATA.email + ') under applicable data protection laws, including GDPR Article 17 and CCPA/CPRA §1798.105.\\n\\nPlease confirm completion in writing to ' + DATA.email + ' within 30 days.\\n\\nThank you,\\n' + DATA.email
      };
    }
    function gmailUrl({ to, bcc, subject, body }) {
      const p = new URLSearchParams({ view:'cm', fs:'1', to: to || '', su: subject, body });
      if (bcc) p.set('bcc', bcc);
      return 'https://mail.google.com/mail/?' + p.toString();
    }
    function showToast(msg) {
      const el = document.getElementById('toast'); el.textContent = msg; el.style.display = 'block';
      setTimeout(() => { el.style.display = 'none'; }, 2400);
    }
    function render() {
      document.getElementById('countAll').textContent = DATA.items.length;
      const filtered = DATA.items.filter(item => {
        if (activeFilter === 'recommended' && !item.recommended) return false;
        if ((activeFilter === 'Breach' || activeFilter === 'Data Broker') && item.type !== activeFilter) return false;
        if (searchTerm && !(item.serviceName + ' ' + item.domain + ' ' + item.privacyEmail).toLowerCase().includes(searchTerm)) return false;
        return true;
      });
      const container = document.getElementById('listContainer');
      container.innerHTML = filtered.map(item => {
        const checked = selected.has(item.id) ? 'checked' : '';
        const letter = buildLetter(item.serviceName);
        const singleGmail = item.privacyEmail ? gmailUrl({ to: item.privacyEmail, subject: letter.subject, body: letter.body }) : '';
        return '<div class="row"><div class="row-left"><input type="checkbox" data-id="' + esc(item.id) + '" ' + checked + ' /><div>'
          + '<div class="title-line"><span class="name">' + esc(item.serviceName) + '</span>'
          + '<span class="pill pill-' + esc(item.severity) + '">' + esc(item.severity) + '</span>'
          + '<span class="pill pill-type">' + esc(item.type) + ' · ' + esc(item.year) + '</span>'
          + (item.recommended ? '<span class="pill pill-rec">Recommended</span>' : '') + '</div>'
          + '<div class="meta"><span class="mono">' + esc(item.privacyEmail || 'Portal-only (no verified email)') + '</span>' + (item.note ? ' · ' + esc(item.note) : '') + '</div>'
          + '<div class="chips">' + item.exposedData.slice(0,6).map(d => '<span class="chip">' + esc(d) + '</span>').join('') + '</div></div></div>'
          + '<div class="row-actions">'
          + (singleGmail ? '<a class="btn-sm btn-dark" href="' + esc(singleGmail) + '" target="_blank" rel="noopener noreferrer">Email</a>' : '')
          + (item.deleteUrl ? '<a class="btn-sm" href="' + esc(item.deleteUrl) + '" target="_blank" rel="noopener noreferrer">Portal ↗</a>' : '')
          + '</div></div>';
      }).join('');
      container.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.addEventListener('change', () => {
        const id = cb.getAttribute('data-id'); if (cb.checked) selected.add(id); else selected.delete(id); updateBar();
      }));
      if (DATA.comboLists.length > 0) {
        document.getElementById('dumpSection').style.display = 'block';
        document.getElementById('dumpCount').textContent = DATA.comboLists.length;
        document.getElementById('dumpContainer').innerHTML = DATA.comboLists.map(d =>
          '<div class="row"><div><span class="name">' + esc(d.serviceName) + '</span> <span class="pill pill-low">Compilation · ' + esc(d.breachDate) + '</span><div class="meta">No account to delete — change any reused password instead.</div></div></div>'
        ).join('');
      }
      updateBar();
    }
    function updateBar() {
      const picked = DATA.items.filter(i => selected.has(i.id));
      const bccEmails = Array.from(new Set(picked.map(i => i.privacyEmail).filter(Boolean)));
      document.getElementById('selectedCount').textContent = picked.length;
      document.getElementById('emailCount').textContent = bccEmails.length + ' verified privacy contacts';
      const btn = document.getElementById('btnGmailBlast');
      if (bccEmails.length > 0) {
        const letter = buildLetter('your organization');
        btn.href = gmailUrl({ to: DATA.email, bcc: bccEmails.join(','), subject: letter.subject, body: letter.body });
        btn.classList.remove('disabled');
        btn.textContent = 'Send ' + bccEmails.length + ' Deletion Requests in Gmail';
      } else {
        btn.href = '#'; btn.classList.add('disabled'); btn.textContent = 'Select at least 1 email contact';
      }
    }
    document.getElementById('filterTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.tab'); if (!btn) return;
      activeFilter = btn.getAttribute('data-filter');
      document.querySelectorAll('#filterTabs .tab').forEach(b => b.classList.toggle('active', b === btn));
      render();
    });
    document.getElementById('searchInput').addEventListener('input', (e) => { searchTerm = e.target.value.trim().toLowerCase(); render(); });
    document.getElementById('btnSelectRec').addEventListener('click', () => { selected.clear(); DATA.items.filter(i => i.recommended).forEach(i => selected.add(i.id)); render(); });
    document.getElementById('btnSelectNone').addEventListener('click', () => { selected.clear(); render(); });
    document.getElementById('btnCopyBcc').addEventListener('click', async () => {
      const picked = DATA.items.filter(i => selected.has(i.id));
      const bccEmails = Array.from(new Set(picked.map(i => i.privacyEmail).filter(Boolean)));
      const letter = buildLetter('your organization');
      await navigator.clipboard.writeText('BCC: ' + bccEmails.join(', ') + '\\nSubject: ' + letter.subject + '\\n\\n' + letter.body);
      showToast('Copied ' + bccEmails.length + ' BCC recipients + legal letter!');
    });
    render();
  </script>
</body>
</html>`;
}
