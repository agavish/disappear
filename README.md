<p align="center">
  <img src="public/assets/cover.jpg" alt="Disappear — Throw an invisibility cloak over your digital footprint." width="100%" />
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-141413?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/storage-100%25%20local-15803D?style=flat-square" alt="100% Local Storage" />
  <img src="https://img.shields.io/badge/server%20database-none-141413?style=flat-square" alt="Zero Server Database" />
  <img src="https://img.shields.io/badge/evals-30%2F30%20passing-15803D?style=flat-square" alt="30/30 Evals Passing" />
  <img src="https://img.shields.io/badge/node-%3E%3D20-57564F?style=flat-square" alt="Node 20+" />
</p>

<h3 align="center">
  Your invisibility cloak for the internet — a 100% local, agent-native privacy toolkit to find breached accounts, collapse 100+ compromised passwords into a ~10-action Minimum-Cut plan, revoke unused Google OAuth apps, de-index public web mentions, and fire off verified GDPR / CCPA deletion requests without saving a single byte on anyone's server.
</h3>

---

## Why Disappear?

Every time you sign up for a website, connect an OAuth app, or reuse an old password, you leave another glowing breadcrumb across the web. Most "data removal" tools ask you to hand over your full identity to *yet another* cloud database—and password managers dump "134 compromised passwords" on you with zero prioritization.

**Disappear is the cloak you throw over your digital footprint:** it runs locally on `127.0.0.1:8080`, never guesses unverified `privacy@` emails, hashes passwords strictly in-memory, and works equally well as a **human Web UI** or a **headless `--json` CLI for AI agents**.

---

## Core Capabilities

| Module | What it does |
| :--- | :--- |
| **Live Breach Scanner (Zero-Bounce)** | Checks any email against live public breach feeds (XposedOrNot + optional HIBP v3 key), deduplicates overlapping domain breaches (e.g., `Twitter` + `Twitter-Scraped` → `x.com`), excludes un-deletable combo-list dumps (`Naz.API`, `Cit0day`, `Collection-1`), and routes only **verified** privacy emails or official deletion portals (never guesses `privacy@<domain>`). |
| **Minimum-Cut Risk Graph** | Solves password alert fatigue. Drop a Chrome, Apple, 1Password, Bitwarden, or LastPass CSV export locally: hashes passwords in-memory with SHA-256 (zero raw passwords ever stored or sent), applies **power-law blast-radius weighting**, and finds the **~5–12 Crown Jewel & Passkey actions that eliminate 80%+ of your real-world takeover risk**—routing dormant breached sites to *Delete Instead of Change* and pruning `localhost`/router noise. |
| **Open-Source Verified Site Playbooks** | Community-maintained JSON registry ([`playbooks/sites.json`](playbooks/sites.json)) of verified `passkeyUrl`, `changePasswordUrl`, `deleteUrl`, `verifiedPrivacyEmail`, and `removalChannel` metadata consumable by any human or AI agent. |
| **Local Browser Autopilot** | Human-in-the-loop PR-review queue (`disappear autopilot`) that walks through your top Minimum-Cut sites in a visible local Playwright browser (with a floating HUD) or your default browser—always pausing for your manual Touch ID / Passkey / Save confirmation (`autoSubmit: false`). |
| **Web Mentions & Google De-Index Radar** | Generates targeted OSINT search queries across data brokers, PDFs, old articles, forums, and paste leaks; classifies pasted URLs into **Google Results About You** (expanded 2026 for contact info & Gov IDs), **Google Refresh Outdated Content**, or **verified site-owner erasure drafts**; and ships a **Dark Web Neutralization Kit** replacing Google's discontinued Dark Web Report. |
| **Gmail Cleanup & Bulk Deletion** | Connects directly from your browser to Gmail (`gmail.readonly` + `gmail.send`, token strictly in RAM). Unsubscribes in one click, detects stale Google OAuth grants, sends confirmed **GDPR Art. 17 / CCPA §1798.105** deletion blasts, and tracks 30-day statutory compliance timers. |
| **Gamified Critical Checklist** | Earn XP, unlock milestones, and level up your **Shield Score (0–100)** from `Wide Open` → `Under the Cloak` → `Mischief Managed`. |

---

## Privacy & Security Architecture

```mermaid
flowchart LR
  B["Your Browser / CLI (Local Only)"] -->|"Metadata & confirmed sends (RAM-only OAuth token)"| G["Gmail API (Google)"]
  B -->|"5-char SHA-1 prefix only (k-Anonymity)"| P["HIBP Pwned Passwords"]
  B -->|"Stateless local API (127.0.0.1:8080)"| L["Local Express Server"]
  L -->|"Public breach lookup (never logged)"| X["XposedOrNot / Optional HIBP"]
  L -->|"DNS MX + official privacy page check"| V["Zero-Bounce Privacy Verifier"]
  B -.->|"Local state only (1-click Hold-to-Wipe)"| S["Browser localStorage / ~/.disappear/state.json"]
```

- **Zero remote database:** No cloud DB, no analytics, no telemetry.
- **Zero-bounce contact verification:** [`backend/privacyVerifier.js`](backend/privacyVerifier.js) checks DNS MX records and scrapes official privacy policy paths instead of fabricating `privacy@<domain>` addresses.
- **Strict localhost hardening:** Express binds strictly to `127.0.0.1:8080` with `Host`/`Origin`/`Sec-Fetch-Site` DNS-rebinding & CSRF protection, strict CSP (`frame-ancestors 'none'`), and RFC 2822 CRLF header-injection blocking.
- **Zero-knowledge passwords:** Raw passwords never leave your machine, never print to stdout, and never appear in JSON or HTML triage reports.

---

## Quick Start (1 Command · Node.js 20+)

No cloning, no manual builds, no cloud accounts:

```bash
# Option A — 1-line installer (macOS / Linux, installs `disappear` to ~/.local/bin)
curl -fsSL https://raw.githubusercontent.com/agavish/disappear/main/install.sh | bash
disappear

# Option B — Direct npm global install via HTTPS tarball (works even with npm EALLOWGIT)
npm i -g https://github.com/agavish/disappear/archive/refs/heads/main.tar.gz
disappear

# Option C — Generate & open a 1-page interactive Removal Sheet HTML for your email
disappear report you@gmail.com
```

<details>
<summary>Local development / contributing from source</summary>

```bash
git clone https://github.com/agavish/disappear.git
cd disappear
npm install
npm run build
npm start        # API + built app on http://localhost:8080 (auto-port fallback if 8080 is busy)
# or hot-reload: npm run dev (Vite on :5173 proxying /api to :8080)
```

</details>

---

## Headless CLI & AI Agent Handoff

Disappear ships with [`AGENTS.md`](AGENTS.md), [`llms.txt`](llms.txt), and a `--json` CLI designed for **Antigravity, Claude Code, Cursor, Codex, and OpenCode**:

```bash
# 1. Scan live breaches (deduped, combo-lists separated, zero guessed emails)
node cli/disappear.js scan you@example.com --save --json

# 2. Minimum-Cut Risk Graph: turn 100+ compromised passwords into a 1-page HTML triage sheet
node cli/disappear.js triage-csv ./chrome-passwords.csv --html ./triage.html

# 3. Human-in-the-loop Local Browser Autopilot (Playwright or default browser, autoSubmit=false)
node cli/disappear.js autopilot --csv ./chrome-passwords.csv --limit 10 --playwright
node cli/disappear.js autopilot --domains "github.com,dropbox.com,radaris.com" --dry-run --json

# 4. Query Open-Source Verified Site Playbooks
node cli/disappear.js playbooks --json
node cli/disappear.js playbooks github.com --json

# 5. Web Mentions, Google De-Index Radar & Dark Web Neutralization Kit
node cli/disappear.js mentions --name "Your Name" --email "you@example.com" --city "Your City" --html ./mentions.html
node cli/disappear.js mentions --urls "https://www.whitepages.com/name/...,https://oldblog.example/post" --verify --json

# 6. List 12 major people-search data brokers & draft GDPR/CCPA letters
node cli/disappear.js brokers --json
node cli/disappear.js draft --service "Whitepages" --email "you@example.com" --json

# 7. Zero-knowledge password CSV audit & critical checklist
node cli/disappear.js audit-csv ./passwords.csv --offline --json
node cli/disappear.js checklist --json
```

---

## Local HTTP API (`127.0.0.1:8080`)

| Endpoint | Method | Purpose |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Health check (`{ ok: true }`) |
| `/api/scan` | `POST` | Live breach scan (`{ email }`, optional `x-hibp-api-key` header) |
| `/api/brokers` | `GET` | 12 curated people-search data brokers with verified contacts/portals |
| `/api/playbooks` | `GET` | Full verified Site Playbooks registry (`playbooks/sites.json`) |
| `/api/playbooks/:domain` | `GET` | Single domain playbook lookup (supports aliases like `twitter.com` → `x.com`) |
| `/api/risk-graph` | `POST` | Stateless in-memory Minimum-Cut Identity Risk Graph (`{ csvText \| accounts, breachedDomains }`) |
| `/api/mentions` | `POST` | OSINT mention dorks, URL removal routing & Dark Web Neutralization Kit |
| `/api/oauth/parse` | `POST` | Extracts structured third-party app entries from pasted Google Connections text |
| `/api/state` | `GET/PUT/DELETE` | Local CLI ↔ Web UI bridge (`~/.disappear/state.json`, `0600` permissions) |

---

## Optional: Connect Your Gmail (Client-Side OAuth)

Because Disappear runs locally with no backend OAuth proxy, you supply your own **public Google OAuth 2.0 Web Client ID** (no client secret is needed):

1. Open [Google Cloud Console → Auth → Clients](https://console.cloud.google.com/auth/clients) and create an **OAuth 2.0 Client ID** (**Web application**).
2. Under **Authorized JavaScript origins**, add `http://localhost:8080` (and `http://localhost:5173` for `npm run dev`).
3. Enable the **Gmail API** (`gmail.googleapis.com`) and add your email as a **Test User** under [Auth → Audience](https://console.cloud.google.com/auth/audience).
4. Copy `.env.example` to `.env` and set `VITE_GOOGLE_CLIENT_ID=...` (then `npm run build`), or paste it directly in the **Gmail Cleanup** tab.

---

## Verification & Evals (`30 / 30` Passing)

Run the full syntax check, Vite production build, functional evals, and adversarial red-team eval suite:

```bash
npm run verify
```

Includes tests for MIME CRLF injection, `List-Unsubscribe` XSS/spoofing, 1,000-row hostile RFC 4180 CSV zero-password-leak stress tests, DNS-rebinding/CSRF server defenses, zero-bounce contact invariants, Playbook schema validation, Minimum-Cut Risk Graph power-law math, Autopilot `autoSubmit=false` invariants, and Web Mentions URL sanitization.

---

## Contributing Verified Site Playbooks

Help expand the open-source privacy registry! See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the `playbooks/sites.json` schema and zero-bounce verification checklist.

---

## Brand Assets

<p align="left">
  <img src="public/favicon.svg" alt="Disappear SVG Mark" width="64" />
  &nbsp;&nbsp;&nbsp;
  <img src="public/assets/logo.jpg" alt="Disappear App Icon" width="64" />
</p>

- **Cover banner:** [`public/assets/cover.jpg`](public/assets/cover.jpg) · **SVG mark:** [`public/favicon.svg`](public/favicon.svg) · **App icon:** [`public/assets/logo.jpg`](public/assets/logo.jpg)
- **Palette:** Warm Alabaster `#F7F6F2` · Obsidian Ink `#141413` · Forest Pine `#15803D` · Signal Crimson `#B91C1C` · Warm Ochre `#B45309`

---

## License

MIT © [agavish](https://github.com/agavish) — see [LICENSE](LICENSE).
