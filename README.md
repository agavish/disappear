<p align="center">
  <img src="public/assets/cover.jpg" alt="Disappear — Throw an invisibility cloak over your digital footprint." width="100%" />
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-141413?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/storage-100%25%20local-15803D?style=flat-square" alt="100% Local Storage" />
  <img src="https://img.shields.io/badge/server%20database-none-141413?style=flat-square" alt="Zero Server Database" />
  <img src="https://img.shields.io/badge/node-%3E%3D20-57564F?style=flat-square" alt="Node 20+" />
</p>

<h3 align="center">
  Your invisibility cloak for the internet — a 100% local privacy toolkit to find breached accounts, audit reused passwords, unsubscribe from Gmail senders, and fire off GDPR / CCPA deletion requests without saving a single byte on anyone's server.
</h3>

---

## Why Disappear?

Every time you sign up for a random website, enter a sweepstakes, or click "Sign in with Google," you leave another glowing breadcrumb across the web—and most "data removal" services ask you to hand over your full identity to *yet another* cloud database just to clean it up.

**Disappear is the magical cloak you throw over your digital footprint:** it runs locally on your own machine (`localhost`), keeps every bit of state strictly inside your own browser, talks directly from your browser to Gmail using a temporary in-memory OAuth token, and turns locking down your privacy into a gamified checklist from **Wide Open** to **Mischief Managed**.

---

## Features

| Module | What it does |
| :--- | :--- |
| **Gmail Cleanup** | Connects directly from your browser to Gmail (`gmail.readonly` + `gmail.send`). Scans message headers for `List-Unsubscribe` links and old signups, lets you unsubscribe in one click, and sends formal **GDPR Art. 17 / CCPA §1798.105** deletion emails directly from your account—always after an explicit confirmation dialog. |
| **Live Breach Scanner** | Checks any email address against live public breach records (XposedOrNot + optional Have I Been Pwned v3 API key), matches official account-deletion portals and privacy team emails, and queues everything for removal. |
| **Bulk Deletion & 30-Day Timers** | Select multiple breaches, data brokers, or unused OAuth apps to send a single **BCC legal deletion blast** or step through individual portals. Automatically tracks statutory 30-day compliance deadlines and exports a timestamped CSV audit log. |
| **Zero-Knowledge Password Audit** | Check any password against known breaches using client-side SHA-1 k-Anonymity (only the first 5 hash characters leave your browser). Drop a CSV export from **Google/Chrome Passwords, Apple Passwords, 1Password, Bitwarden, or LastPass** to map every reused password cluster and compromised login locally. |
| **Public PII Radar & Data Brokers** | Maps every leaked PII category across your breaches, generates 1-click live checks across Google, paste/code leak dorks, and 12 major people-search brokers (Whitepages, Spokeo, BeenVerified, TruePeopleSearch, Radaris, LexisNexis, and more). |
| **Unused Google OAuth Apps** | 1-click launcher for Google Account Third-Party Connections + Gmail discovery searches (`>1 year` / `>2 years` signups), dormancy tagging (`Unused 90+ days`, `Unused 1+ year`), and bulk data-deletion requests. |
| **Gamified Critical Checklist** | Earn XP, unlock 6 security milestones, and level up your **Shield Score (0–100)** from `Wide Open` → `Under the Cloak` → `Mischief Managed` as you check off critical fixes: **Change password**, **Rotate key**, **Delete OAuth token**, **Delete data**, and **Lock down PII**. |

---

## Privacy & Security Architecture

Disappear is designed so you never have to trust a remote server with your personal data:

```mermaid
flowchart LR
  B["Your Browser (Local Only)"] -->|"Metadata & confirmed sends (in-memory OAuth token)"| G["Gmail API (Google)"]
  B -->|"First 5 chars of SHA-1 only (k-Anonymity)"| P["HIBP Pwned Passwords"]
  B -->|"Email breach lookup only (never logged)"| L["Local Express Server (127.0.0.1:8080)"]
  L -->|"Public breach query"| X["XposedOrNot / Optional HIBP"]
  B -.->|"Checklist & queue saved locally"| S["Browser localStorage (1-click Wipe)"]
```

- **Zero remote database:** No Firestore, no Postgres, no analytics, no telemetry.
- **In-memory OAuth tokens only:** Gmail access tokens live strictly in JavaScript RAM and are wiped on disconnect, refresh, or **Wipe local**—never written to `localStorage`, `sessionStorage`, or cookies.
- **Explicit send confirmation:** Every Gmail `messages/send` call requires you to review the exact recipient list and click **Confirm & Send**.
- **Zero-knowledge passwords:** Password CSVs are parsed 100% client-side; raw passwords never leave your browser.

---

## Quick Start (Run Locally)

Requires **Node.js 20+** (or **Bun**).

```bash
git clone https://github.com/agavish/disappear.git
cd disappear
npm install
npm run build
npm start
```

Open **http://localhost:8080** in your browser.

For hot-reload development:

```bash
# Terminal 1 — local API server on :8080
npm start

# Terminal 2 — Vite dev server on :5173 (proxies /api to :8080)
npm run dev
```

---

## Hand Off to Your AI Agent

Disappear ships with [`AGENTS.md`](AGENTS.md), [`llms.txt`](llms.txt), and a headless `--json` CLI so you can hand it straight to **Claude Code, Antigravity, Cursor, Codex, or OpenCode**.

Paste this prompt into your agent:

> Clone `https://github.com/agavish/disappear`, read `AGENTS.md`, run a breach scan on `you@example.com` using `node cli/disappear.js scan ... --json`, draft GDPR/CCPA deletion requests for every finding, and start the local web UI on `http://localhost:8080` so I can review and confirm before anything is sent.

### Headless Agent CLI (`--json` on every command)

```bash
# Scan live breaches + match deletion URLs & privacy contacts
node cli/disappear.js scan you@example.com --json

# List all 12 major people-search data brokers
node cli/disappear.js brokers --json

# Generate a GDPR Art. 17 / CCPA deletion letter + Gmail compose link
node cli/disappear.js draft --service "Whitepages" --email "you@example.com" --json

# Fetch the 8 critical security findings (passwords, keys, OAuth, PII)
node cli/disappear.js checklist --json

# Zero-knowledge local password reuse & breach audit (never prints raw passwords)
node cli/disappear.js audit-csv ./passwords.csv --json

# Run the full build + functional/privacy/security eval suite
npm run verify
```

---

## Optional: Connect Your Gmail (Client-Side OAuth)

Because Disappear runs locally on your own machine with no backend OAuth proxy, you provide your own **public Google OAuth 2.0 Web Client ID** (no client secret is needed or used):

1. Open [Google Cloud Console → Auth → Clients](https://console.cloud.google.com/auth/clients) and create an **OAuth 2.0 Client ID** of type **Web application**.
2. Under **Authorized JavaScript origins**, add:
   - `http://localhost:8080`
   - `http://localhost:5173` (if using `npm run dev`)
3. Enable the **Gmail API** (`gmail.googleapis.com`) in your Google Cloud project.
4. Under [Auth → Audience](https://console.cloud.google.com/auth/audience), add your Gmail address as a **Test User** (if your app is in Testing mode).
5. Copy `.env.example` to `.env` and set your Client ID (then rebuild with `npm run build`), **or** paste the Client ID directly inside the **Gmail Cleanup** tab in the app:

```bash
cp .env.example .env
# Edit .env:
# VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
```

---

## Brand Assets

<p align="left">
  <img src="public/favicon.svg" alt="Disappear SVG Mark" width="64" />
  &nbsp;&nbsp;&nbsp;
  <img src="public/assets/logo.jpg" alt="Disappear App Icon" width="64" />
</p>

- **Cover banner:** [`public/assets/cover.jpg`](public/assets/cover.jpg)
- **Vector favicon & brand mark:** [`public/favicon.svg`](public/favicon.svg)
- **App icon:** [`public/assets/logo.jpg`](public/assets/logo.jpg)
- **Palette:** Warm Alabaster `#F7F6F2` · Obsidian Ink `#141413` · Forest Pine `#15803D` · Signal Crimson `#B91C1C` · Warm Ochre `#B45309`

---

## Tech Stack

- **Frontend:** React 19, Vite 6, Tailwind CSS v4, Lucide Icons, Google Identity Services (GSI)
- **Local Server:** Express 4 (bound to `127.0.0.1:8080` locally)
- **Zero Cloud Dependencies:** Runs completely offline for password CSV audits, checklist tracking, and local queue management

---

## License

MIT © [agavish](https://github.com/agavish) — see [LICENSE](LICENSE).
