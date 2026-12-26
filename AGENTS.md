# AGENTS.md — Instructions for AI Agents Running or Extending Disappear

**Disappear** is a 100% local, zero-server-storage privacy toolkit ("an invisibility cloak for your digital footprint"). Follow these rules whenever running, automating, or modifying this repository on a user's behalf.

## 1. Non-Negotiable Privacy & Safety Invariants
- **Zero Server Storage:** Never add a remote database, cloud sync, analytics, or telemetry. All UI state stays strictly in the user's browser (`localStorage`), and Gmail OAuth tokens stay strictly in JavaScript RAM (`src/services/googleAuth.js`).
- **Never Persist or Print Secrets:** Never log, commit, or echo raw passwords, Gmail OAuth tokens, or `HIBP_API_KEY` values. Password breach checks MUST use SHA-1 k-Anonymity (sending only the first 5 hex characters).
- **Mandatory Human Confirmation Before Sending:** Never autonomously send unsubscribe or GDPR/CCPA deletion emails without showing the user the exact recipient list and getting explicit confirmation first.
- **No CAPTCHA Bypassing:** Never attempt to solve or bypass CAPTCHAs on data broker opt-out portals—open or hand the direct opt-out URL to the user.

## 2. Quick-Start Commands for Agents

### Run the Local Web UI
```bash
npm install
npm run build
npm start
# Serves on http://localhost:8080 (bound strictly to 127.0.0.1 locally)
```

### Run Headless CLI Commands (Structured `--json` Output)
Agents can operate Disappear directly from the terminal without opening a browser:
```bash
# 1. Scan an email address for known breaches + matched deletion URLs & privacy emails
node cli/disappear.js scan "user@example.com" --json

# 2. List all 12 major people-search data brokers with opt-out URLs & privacy emails
node cli/disappear.js brokers --json

# 3. Generate a GDPR Art. 17 / CCPA §1798.105 legal deletion request
node cli/disappear.js draft --service "Whitepages" --email "user@example.com" --framework combined --json

# 4. Fetch the critical security findings checklist (change password, rotate key, delete OAuth, lock PII)
node cli/disappear.js checklist --json

# 5. Zero-knowledge password reuse & breach audit on a local password manager CSV export
#    (never prints raw passwords; sends only 5-char SHA-1 prefixes to HIBP)
node cli/disappear.js audit-csv ./passwords.csv --json
```

### Verification Command
Before finishing any code change, run the full build + functional/security eval suite:
```bash
npm run verify
# Runs: syntax checks + Vite production build + deterministic evals (evals/run_evals.js)
```

## 3. Repository Layout
- `server.js` — Local Express server (`127.0.0.1:8080`) serving `dist/` and stateless `/api/scan`, `/api/brokers`, `/api/oauth/parse`, `/api/health`.
- `backend/directory.js` — Curated data broker & frequently breached service deletion directory + severity classifier.
- `cli/disappear.js` — Headless JSON-capable CLI for AI agents and scripts.
- `src/services/googleAuth.js` — Client-side GSI OAuth 2.0 token manager (in-memory only, `gmail.readonly` + `gmail.send`).
- `src/services/gmailClient.js` — Browser-direct Gmail header scanner & confirmed email sender.
- `src/components/` — Modular React UI (`GmailCleanupPanel`, `MissionsPanel`, `PasswordAuditPanel`, `PiiRadarPanel`, `OAuthAuditPanel`, `DeletionModal`, `BulkDeletionModal`).
