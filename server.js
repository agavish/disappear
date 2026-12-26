import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DATA_BROKERS, enrichServiceInfo, classifySeverity } from './backend/directory.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));

// Global security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/brokers', (_req, res) => {
  res.json({ brokers: DATA_BROKERS });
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

  // 1. XposedOrNot Breach Analytics (free public API)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const analyticsUrl = `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(rawEmail)}`;
    const xonResp = await fetch(analyticsUrl, {
      headers: {
        'User-Agent': 'ErasurePrivacyTool/1.0',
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
            category: 'breach',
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
              severity: 'medium',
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
  } catch (err) {
    warnings.push('Live breach feed timed out or was temporarily unreachable.');
  }

  // 2. Optional Have I Been Pwned check when user supplies their own API key
  if (hibpKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const hibpUrl = `https://haveibeenpwned.com/api/v3/breachedaccount/${encodeURIComponent(rawEmail)}?truncateResponse=false`;
      const hibpResp = await fetch(hibpUrl, {
        headers: {
          'hibp-api-key': hibpKey,
          'user-agent': 'ErasurePrivacyTool/1.0',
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

  const breaches = Array.from(breachesMap.values()).sort((a, b) => {
    const order = { high: 0, medium: 1, low: 2 };
    return (order[a.severity] ?? 2) - (order[b.severity] ?? 2);
  });

  const highCount = breaches.filter((b) => b.severity === 'high').length;
  const riskLevel =
    highCount >= 2 || breaches.length >= 6
      ? 'high'
      : breaches.length > 0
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

/**
 * Parses pasted text from https://myaccount.google.com/connections
 * into clean structured OAuth app items.
 */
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
      revokeUrl: 'https://myaccount.google.com/connections',
    });

    if (apps.length >= 50) break;
  }

  return res.json({ apps });
});

// Serve Vite production bundle when present
const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, HOST, () => {
  console.log(`Disappear listening on http://localhost:${PORT}`);
});
