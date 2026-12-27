import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  DATA_BROKERS,
  enrichServiceInfo,
  classifySeverity,
  dedupeBreachesByDomain,
} from './backend/directory.js';
import { loadPlaybooks, findPlaybook } from './backend/playbooks.js';
import { buildRiskGraph } from './backend/riskGraph.js';
import {
  buildMentionDorks,
  classifyMentionUrl,
  DARK_WEB_NEUTRALIZATION_KIT,
  GOOGLE_REMOVAL_TOOLS,
} from './backend/mentionsRadar.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 8080);
const IS_CLOUD = Boolean(process.env.K_SERVICE);
const HOST = IS_CLOUD ? '0.0.0.0' : '127.0.0.1';

// Local-only workspace state file for seamless CLI <-> Web UI Agent Handoff
const LOCAL_STATE_DIR = path.join(os.homedir(), '.disappear');
const LOCAL_STATE_FILE = path.join(LOCAL_STATE_DIR, 'state.json');

app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));

// Global security headers including strict Content-Security-Policy
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' https://accounts.google.com/gsi/client",
      "connect-src 'self' https://gmail.googleapis.com https://accounts.google.com https://api.pwnedpasswords.com",
      "frame-src https://accounts.google.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data:",
      "base-uri 'none'",
      "form-action 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
    ].join('; ')
  );
  next();
});

// Localhost DNS-rebinding & CSRF protection
app.use('/api', (req, res, next) => {
  if (!IS_CLOUD) {
    const hostHeader = String(req.headers.host || '').toLowerCase();
    const validLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(hostHeader);
    if (hostHeader && !validLocalHost) {
      return res.status(403).json({ error: 'Blocked non-localhost Host header.' });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = String(req.headers.origin || '').toLowerCase();
      if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        return res.status(403).json({ error: 'Blocked cross-origin request to local API.' });
      }
      const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
      if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
        return res.status(403).json({ error: 'Blocked cross-site request to local API.' });
      }
    }
  }
  return next();
});

const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function readLocalStateFile() {
  try {
    if (!fs.existsSync(LOCAL_STATE_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(LOCAL_STATE_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeLocalStateFile(payload) {
  fs.mkdirSync(LOCAL_STATE_DIR, { recursive: true, mode: 0o700 });
  const tmpPath = `${LOCAL_STATE_FILE}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tmpPath, LOCAL_STATE_FILE);
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/brokers', (_req, res) => {
  res.json({ brokers: DATA_BROKERS });
});

app.get('/api/playbooks', (_req, res) => {
  const { schemaVersion, license, sites } = loadPlaybooks();
  res.json({ schemaVersion, license, count: sites.length, sites });
});

app.get('/api/playbooks/:domain', (req, res) => {
  const pb = findPlaybook(req.params.domain);
  if (!pb) return res.status(404).json({ error: 'No curated playbook found for that domain.' });
  return res.json({ playbook: pb });
});

app.post('/api/risk-graph', (req, res) => {
  const { csvText = '', accounts = null, breachedDomains = [] } = req.body || {};
  if (!csvText && !Array.isArray(accounts)) {
    return res.status(400).json({ error: 'Provide csvText or accounts array.' });
  }
  // Computed strictly in-memory; raw passwords are immediately SHA-256 hashed and never persisted
  const report = buildRiskGraph({ csvText, accounts, breachedDomains });
  return res.json(report);
});

app.post('/api/mentions', async (req, res) => {
  const {
    fullName = '',
    email = '',
    city = '',
    company = '',
    username = '',
    urls = [],
    hasPii = false,
    isDeletedOnSource = false,
    verifyContact = false,
  } = req.body || {};

  const dorks = buildMentionDorks({ fullName, email, city, company, username });
  const list = Array.isArray(urls) ? urls.slice(0, 20) : [];
  const mentions = [];
  for (const u of list) {
    mentions.push(
      await classifyMentionUrl(u, {
        email,
        fullName,
        hasPii: Boolean(hasPii),
        isDeletedOnSource: Boolean(isDeletedOnSource),
        verifyContact: Boolean(verifyContact),
      })
    );
  }
  return res.json({
    dorks,
    mentions,
    googleTools: GOOGLE_REMOVAL_TOOLS,
    darkWebNeutralization: DARK_WEB_NEUTRALIZATION_KIT,
  });
});

// Local-only CLI <-> Web UI bridge (~/.disappear/state.json)
app.get('/api/state', (_req, res) => {
  if (IS_CLOUD) return res.json({ available: false, state: null });
  return res.json({ available: true, state: readLocalStateFile() });
});

app.put('/api/state', (req, res) => {
  if (IS_CLOUD) return res.status(403).json({ error: 'Local file bridge disabled in cloud mode.' });
  const body = req.body || {};
  const safeState = {
    scans: Array.isArray(body.scans) ? body.scans.slice(0, 50) : [],
    exposures: Array.isArray(body.exposures) ? body.exposures.slice(0, 500) : [],
    oauthApps: Array.isArray(body.oauthApps) ? body.oauthApps.slice(0, 200) : [],
    missions: Array.isArray(body.missions) ? body.missions.slice(0, 200) : [],
    updatedAt: new Date().toISOString(),
  };
  try {
    writeLocalStateFile(safeState);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Could not write local state file.' });
  }
});

app.delete('/api/state', (_req, res) => {
  if (IS_CLOUD) return res.json({ ok: true });
  try {
    fs.rmSync(LOCAL_STATE_FILE, { force: true });
  } catch {
    // ignore
  }
  return res.json({ ok: true });
});

/**
 * Live breach lookup via XposedOrNot public API (with optional user-supplied HIBP key).
 * Never logs raw email addresses or API keys.
 */
app.post('/api/scan', async (req, res) => {
  const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(rawEmail) || rawEmail.length > 254) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const hibpKey =
    typeof req.headers['x-hibp-api-key'] === 'string'
      ? req.headers['x-hibp-api-key'].trim()
      : '';

  const breachesMap = new Map();
  const sourcesUsed = [];
  const warnings = [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const analyticsUrl = `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(rawEmail)}`;
    const xonResp = await fetch(analyticsUrl, {
      headers: {
        'User-Agent': 'DisappearLocal/1.0',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (xonResp.ok) {
      const data = await xonResp.json();
      sourcesUsed.push('XposedOrNot');
      const details = data?.ExposedBreaches?.breaches_details;
      if (Array.isArray(details)) {
        for (const item of details) {
          const name = String(item.breach || 'Unknown Breach').trim();
          const key = name.toLowerCase();
          const exposedData = String(item.xposed_data || '')
            .split(/[;,]/)
            .map((s) => s.trim())
            .filter(Boolean);
          const enriched = enrichServiceInfo(name, item.domain || '');
          breachesMap.set(key, {
            serviceName: name.slice(0, 120),
            domain: enriched.domain.slice(0, 120),
            category: enriched.isComboList ? 'dump' : 'breach',
            isComboList: Boolean(enriched.isComboList),
            note: enriched.note || '',
            breachDate: String(item.xposed_date || 'Unknown').slice(0, 32),
            exposedData: exposedData.slice(0, 12),
            severity: classifySeverity(exposedData),
            deleteUrl: enriched.deleteUrl.slice(0, 500),
            privacyEmail: enriched.privacyEmail.slice(0, 254),
            description: String(item.details || `Data exposure involving ${name}.`)
              .replace(/<[^>]+>/g, '')
              .slice(0, 1000),
            recordsExposed: item.xposed_records || null,
          });
        }
      } else if (Array.isArray(data?.BreachesSummary?.site?.split?.(';'))) {
        const sites = data.BreachesSummary.site
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean);
        for (const site of sites) {
          const key = site.toLowerCase();
          if (!breachesMap.has(key)) {
            const enriched = enrichServiceInfo(site, '');
            breachesMap.set(key, {
              serviceName: site.slice(0, 120),
              domain: enriched.domain.slice(0, 120),
              category: 'breach',
              breachDate: 'Unknown',
              exposedData: ['Email address'],
              severity: 'low',
              deleteUrl: enriched.deleteUrl.slice(0, 500),
              privacyEmail: enriched.privacyEmail.slice(0, 254),
              description: `Email appeared in the ${site} breach index.`,
              recordsExposed: null,
            });
          }
        }
      }
    } else if (xonResp.status === 404) {
      sourcesUsed.push('XposedOrNot');
    } else {
      warnings.push(`Primary breach feed returned HTTP ${xonResp.status}.`);
    }
  } catch {
    warnings.push('Live breach feed timed out or was temporarily unreachable.');
  }

  if (hibpKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const hibpUrl = `https://haveibeenpwned.com/api/v3/breachedaccount/${encodeURIComponent(rawEmail)}?truncateResponse=false`;
      const hibpResp = await fetch(hibpUrl, {
        headers: {
          'hibp-api-key': hibpKey,
          'user-agent': 'DisappearLocal/1.0',
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (hibpResp.ok) {
        const list = await hibpResp.json();
        sourcesUsed.push('Have I Been Pwned');
        if (Array.isArray(list)) {
          for (const b of list) {
            const name = String(b.Title || b.Name || 'Unknown Breach').trim();
            const key = name.toLowerCase();
            const exposedData = Array.isArray(b.DataClasses) ? b.DataClasses : ['Email addresses'];
            const enriched = enrichServiceInfo(name, b.Domain || '');
            breachesMap.set(key, {
              serviceName: name.slice(0, 120),
              domain: enriched.domain.slice(0, 120),
              category: 'breach',
              breachDate: String(b.BreachDate || 'Unknown').slice(0, 32),
              exposedData: exposedData.slice(0, 12),
              severity: classifySeverity(exposedData),
              deleteUrl: enriched.deleteUrl.slice(0, 500),
              privacyEmail: enriched.privacyEmail.slice(0, 254),
              description: String(b.Description || '')
                .replace(/<[^>]+>/g, '')
                .slice(0, 1000),
              recordsExposed: b.PwnCount || null,
            });
          }
        }
      } else if (hibpResp.status === 404) {
        sourcesUsed.push('Have I Been Pwned');
      } else if (hibpResp.status === 401) {
        warnings.push('HIBP API key was rejected (401 Unauthorized).');
      } else {
        warnings.push(`HIBP returned HTTP ${hibpResp.status}.`);
      }
    } catch {
      warnings.push('Could not reach Have I Been Pwned.');
    }
  }

  const breaches = dedupeBreachesByDomain(Array.from(breachesMap.values()));

  const actionableBreaches = breaches.filter((b) => !b.isComboList);
  const highCount = actionableBreaches.filter((b) => b.severity === 'high').length;
  const riskLevel =
    highCount >= 2 || actionableBreaches.length >= 6
      ? 'high'
      : actionableBreaches.length > 0
      ? 'medium'
      : 'low';

  return res.json({
    email: rawEmail,
    scannedAt: new Date().toISOString(),
    source: sourcesUsed.length ? sourcesUsed.join(' + ') : 'Unavailable',
    breachCount: breaches.length,
    riskLevel,
    breaches,
    warnings,
  });
});

app.post('/api/oauth/parse', (req, res) => {
  const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
  if (!rawText.trim()) {
    return res.status(400).json({ error: 'Paste app names or copied text from Google Connections.' });
  }

  const noisePatterns = [
    /^third-party apps/i,
    /^search/i,
    /^filter/i,
    /^sign in with google$/i,
    /^has some access/i,
    /^has access to/i,
    /^see details/i,
    /^total apps/i,
    /^google account$/i,
    /^\d+\s+apps?$/i,
    /^your connections/i,
    /^privacy/i,
    /^terms/i,
    /^help$/i,
  ];

  const lines = rawText
    .split(/\r?\n|,/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2 && l.length <= 80);

  const seen = new Set();
  const apps = [];

  for (const line of lines) {
    if (noisePatterns.some((re) => re.test(line))) continue;
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const enriched = enrichServiceInfo(line, '');
    apps.push({
      appName: line.slice(0, 120),
      domain: enriched.domain.slice(0, 120),
      accessLevel: 'signin',
      riskFlag: 'medium',
      status: 'active',
      privacyEmail: enriched.privacyEmail.slice(0, 254),
      revokeUrl: 'https://myaccount.google.com/connections?filters=3,4',
    });

    if (apps.length >= 50) break;
  }

  return res.json({ apps });
});

const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

export function startServer({ port = PORT, host = HOST, autoPort = false } = {}) {
  return new Promise((resolve, reject) => {
    let currentPort = Number(port) || 8080;
    const maxPort = autoPort ? currentPort + 20 : currentPort;

    const tryListen = () => {
      const server = app.listen(currentPort, host, () => {
        const url = `http://localhost:${currentPort}`;
        console.log(`Disappear listening on ${url}`);
        resolve({ server, port: currentPort, url });
      });
      server.on('error', (err) => {
        if (err && err.code === 'EADDRINUSE' && currentPort < maxPort) {
          currentPort += 1;
          tryListen();
        } else {
          reject(err);
        }
      });
    };

    tryListen();
  });
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  startServer({ port: PORT, host: HOST, autoPort: !process.env.PORT }).catch((err) => {
    console.error('Failed to start Disappear:', err.message);
    process.exit(1);
  });
}

