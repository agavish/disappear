# AGENTS.md — Instructions for AI Agents Running or Extending Disappear

**Disappear** is a 100% local, zero-server-storage privacy toolkit ("an invisibility cloak for your digital footprint"). Follow these rules whenever running, automating, or modifying this repository on a user's behalf.

## 1. Non-Negotiable Privacy & Safety Invariants
- **Zero Server Storage:** Never add a remote database, cloud sync, analytics, or telemetry. UI state stays strictly in the user's browser (`localStorage`) or local `~/.disappear/state.json` (`0600`), and Gmail OAuth tokens stay strictly in JavaScript RAM (`src/services/googleAuth.js`).
- **Never Persist or Print Secrets:** Never log, commit, or echo raw passwords, Gmail OAuth tokens, or `HIBP_API_KEY` values. Password breach checks MUST use SHA-1 k-Anonymity (5-char prefix only), and Risk Graph triage MUST hash passwords immediately in-memory.
- **Zero-Bounce Privacy Contacts:** NEVER fabricate `privacy@<domain>` addresses. Only use verified emails from `playbooks/sites.json`, `backend/directory.js`, or live `verifyPrivacyContact()` (DNS MX + official privacy page scrape); otherwise mark `removalChannel: 'portal_only'`.
- **Mandatory Human Confirmation:** Never autonomously send Gmail messages or auto-submit browser forms (`autoSubmit: false`, `humanConfirmRequired: true` in `cli/autopilot.js`).
- **No CAPTCHA Bypassing:** Never attempt to solve or bypass CAPTCHAs or 2FA gates—pause and hand control to the user.

## 2. Quick-Start Commands for Agents

### Run the Local Web UI
```bash
npm install
npm run build
npm start
# Serves on http://127.0.0.1:8080
```

### Headless CLI Commands (`--json` on every command)
```bash
# 1. Scan an email address for live breaches (deduped, combo-lists separated, verified contacts only)
node cli/disappear.js scan "user@example.com" --save --json

# 2. Query open-source verified Site Playbooks (Passkeys, Change Password, Deletion, Verified Privacy Emails)
node cli/disappear.js playbooks --json
node cli/disappear.js playbooks github.com --json

# 3. Minimum-Cut Risk Graph: collapse 100+ compromised/reused passwords into top ~5-12 actions + HTML triage sheet
node cli/disappear.js triage-csv ./passwords.csv --html ./triage.html --json

# 4. Human-in-the-loop Local Browser Autopilot (dry-run JSON plan or interactive Playwright/browser queue)
node cli/disappear.js autopilot --csv ./passwords.csv --limit 10 --dry-run --json
node cli/disappear.js autopilot --domains "github.com,dropbox.com,radaris.com" --playwright

# 5. Web Mentions, Google De-Index Radar & Dark Web Neutralization Kit
node cli/disappear.js mentions --name "Full Name" --email "user@example.com" --city "City" --html ./mentions.html --json
node cli/disappear.js mentions --urls "https://www.whitepages.com/name/..." --verify --json

# 6. List 12 major people-search data brokers & draft GDPR/CCPA deletion letters
node cli/disappear.js brokers --json
node cli/disappear.js draft --service "Whitepages" --email "user@example.com" --framework combined --json

# 7. Critical security checklist & zero-knowledge password CSV audit
node cli/disappear.js checklist --json
node cli/disappear.js audit-csv ./passwords.csv --offline --json
```

### Verification Command
Before concluding any change, run the full build + 30-case functional/security eval suite:
```bash
npm run verify
# Runs: syntax checks + Vite production build + evals/run_evals.js + evals/hard_evals.js (30 tests)
```

## 3. Repository Layout
- `server.js` — Local Express server (`127.0.0.1:8080`) with DNS-rebinding/CSRF protection, serving `dist/` and stateless `/api/scan`, `/api/brokers`, `/api/playbooks`, `/api/risk-graph`, `/api/mentions`, `/api/oauth/parse`, `/api/state`, `/api/health`.
- `playbooks/sites.json` — Open-source verified Site Playbooks registry (MIT).
- `backend/playbooks.js` — Playbook loader, alias resolver, and domain risk-tier classifier.
- `backend/riskGraph.js` — Power-law Minimum-Cut Identity Risk Graph engine + standalone HTML triage renderer.
- `backend/mentionsRadar.js` — OSINT mention dorks, Google De-Index URL classifier, and Dark Web Neutralization Kit.
- `backend/privacyVerifier.js` — Live DNS MX + official privacy-policy email verifier (zero guessing).
- `backend/directory.js` — Curated data broker & breach directory, combo-list detector, and domain deduplicator.
- `cli/disappear.js` & `cli/autopilot.js` — Headless `--json` CLI and local human-in-the-loop Browser Autopilot runner.
- `shared/csv.js` — Shared RFC 4180 CSV parser, registrable domain extractor, and strict HTTPS URL sanitizer.
- `src/components/` — Modular React UI (`GmailCleanupPanel`, `MissionsPanel`, `PasswordAuditPanel`, `WebMentionsPanel`, `PiiRadarPanel`, `OAuthAuditPanel`, `DeletionModal`, `BulkDeletionModal`).
- `evals/run_evals.js` & `evals/hard_evals.js` — 30 deterministic functional, privacy, red-team, and regression evals.
