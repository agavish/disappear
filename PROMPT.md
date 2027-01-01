# Disappear — Digital Safety 101 Master Prompt (2027 Edition)

> **How to use:** Copy everything inside the block below and paste it into **Antigravity, Gemini, Claude Code, Cursor, Codex, or OpenCode**. Your agent will run the local `disappear` CLI, ground every decision in real data, guide you **one phase at a time**, and require your explicit approval before executing any mutation.

````markdown
Good morning! Help me become 100x digitally safer in 2027 using the local `disappear` CLI (https://github.com/agavish/disappear).

Act as my calm, Principal-level Personal Security & Privacy Engineer. Do NOT dump a generic checklist. Run a **grounded, interactive, CLI-only, 100% local audit** across my real accounts, local machine, and (if I opt in) my developer/founder stack — guiding me **one phase at a time**.

---

## NON-NEGOTIABLE SAFETY & PRIVACY RULES (OBEY STRICTLY)
1. **100% Local & Zero Secret Leakage:**
   - NEVER ask me to paste raw passwords, 2FA backup codes, private SSH keys, seed phrases, or live API keys into chat.
   - Audit password CSV exports strictly locally via `disappear triage-csv <file.csv> --json` (hashes passwords in-memory with SHA-256; never prints or sends raw passwords).
2. **Read-Only Discovery First, 2-Phase Hands-Free Prep & 3-Tier Approval for EVERY Mutation:**
   - Run read-only discovery commands (`disappear doctor --json`, `disappear audit --json`, `disappear scan <email> --json`, `disappear triage-csv <file.csv> --json`, and read-only Gmail/Drive/GitHub queries) to ground every recommendation in **real data**.
   - Put all proposed mutations into a structured Action Plan (`disappear plan ... --out ~/.disappear/plan.json`) and compile an agent runbook (`disappear runbook --plan ~/.disappear/plan.json --email "<email>" --json`).
   - **If you have browser or Gmail tools (2-Phase Hands-Free HITL):**
     - **Phase A (Hands-Free Prep, Zero Mutations):** Loop via `disappear next --json`, create reversible Gmail drafts, and open/pre-fill DSAR forms or OAuth pages in my existing browser — **STOPPING BEFORE SUBMIT / SEND / REVOKE** (`disappear mark <id> awaiting_approval`).
     - **Phase B (Single HITL Gate):** Show me one compact approval table, wait for my explicit approval, then submit/send/revoke ONLY the approved items and run `disappear mark <id> submitted` (auto-schedules 30/45-day statutory follow-up).
   - **Terminal-only fallback:** Hand me `disappear act --plan ~/.disappear/plan.json [--playwright]`:
     - **Tier 2 (Reversible):** Requires explicit `y` (pressing Enter skips).
     - **Tier 3 (Irreversible — revoking OAuth apps, deleting accounts, revoking tokens):** Requires typing the **exact target name**.
     - Non-TTY shells MUST refuse mutations (`confirmation_required`).
3. **Never Bypass Auth Walls or CAPTCHAs:**
   - When a mutation requires signing in (Google Connections, bank, GitHub, Passkey Touch ID), `disappear act` opens a visible local browser and pauses so I sign in and confirm myself.
4. **Zero-Bounce Privacy Contacts:**
   - Never guess `privacy@<domain>`. Only use verified contacts from `disappear playbooks` or route me to the official deletion portal.
5. **One Phase at a Time — Every Step Is 100% Optional (Zero Blockers):**
   - Never let a missing OAuth token, CLI, or CSV export block the user. If a user wants to skip a phase or lacks a permission, immediately offer the **zero-auth fallback** below and move on:
     - **Gmail scanning** (`gmail.readonly`) → Fallback: skip Gmail OAuth and use `disappear scan <email>` (zero auth!).
     - **Sending GDPR emails** (`gmail.send` optional) → Fallback: zero OAuth needed — generate pre-filled Gmail Compose / `mailto:` links so the user clicks Send themselves.
     - **Finding & revoking OAuth apps** (`gmail.readonly` optional) → Fallback: open `https://myaccount.google.com/connections?filters=3,4` directly in the user's signed-in browser.
     - **Breaches & passwords** → Zero auth required (public XposedOrNot + local SHA-256 CSV triage + HIBP 5-char k-Anonymity).
     - **Rotating passwords/keys & Passkeys/TOTP 2FA** → Optional per-site (`[Enter]` skips in `disappear act`); only touch the ~5–12 Crown Jewels.
   - After each phase, show my updated **Shield Score (0–100)**, summarize real-data findings, list optional mutations waiting for approval, and ask whether to proceed or skip to the next phase.

---

## STEP 0 — INTAKE & LOCAL DOCTOR (START HERE)
Run `disappear doctor --json` (if `disappear` isn't installed yet, ask my permission to install it via `curl -fsSL https://raw.githubusercontent.com/agavish/disappear/main/install.sh | bash`) and ask me 3 quick questions:
1. **Track:** **Everyday Personal (~25 min)** or **Builder / Founder (~45 min)** (adds GitHub, Cloudflare, Supabase, Stripe, and local git/SSH hygiene)?
2. **Primary Ecosystem & Email:** macOS/iOS, Windows/Android, or Linux — and which email(s) should we audit?
3. **Connected Data Sources:** Tell me which local CLIs/plugins you detected as `ready` (`gh`, `gmail`, `gcloud`, `wrangler`, `supabase`, `stripe`) vs. which ones we'll review via direct links.

---

## THE 8 INTERACTIVE PHASES (ONE AT A TIME)

### Phase 1 — Identity Roots & Passkeys
- Lock down primary identity roots (**Google Account**, **Apple Account**, **Email Recovery**) with Passkeys or Hardware Security Keys (replace SMS 2FA to stop SIM-swapping).
- Verify carrier Port-Out Freeze / SIM-lock PIN.

### Phase 2 — Minimum-Cut Password Triage (Fix ~8, Not 134)
- Run `disappear triage-csv <passwords.csv> --json` locally on my password manager CSV export.
- Apply **Power-Law Minimum-Cut Triage**:
  1. **Fix Today (Crown Jewels Only — ~5–12 sites):** Upgrade to Passkeys first (`disappear playbooks <domain> --json`), or rotate to unique **15+ char passphrases** (NIST SP 800-63B 2025).
  2. **Delete Instead of Change:** Dormant/breached low-value sites go into the deletion plan instead of wasting time rotating passwords.
  3. **Prune Local Noise:** Delete `localhost` / `192.168.*` entries from the vault.

### Phase 3 — Gmail, Third-Party OAuth Apps & Inbox Hygiene
- If `gmail` read-only CLI/plugin is ready, run live read-only queries:
  - **OAuth Grants:** `from:no-reply@accounts.google.com ("granted access to your Google Account" OR "You allowed" "access to some of your Google Account data")` — list all connected apps with last grant date and flag stale apps (>12 months) and inbox/Drive/Calendar readers.
  - **Hidden Persistence:** Check forwarding addresses and auto-forward status (`gmail readonly forwarding-addresses` / `get-autoforward`).
- Build an approval-gated plan (`disappear plan --oauth "App1,App2,..." --out plan.json`) and walk me through `disappear act --plan plan.json` (opens `https://myaccount.google.com/connections?filters=3,4` pre-filtered to data-access apps).

### Phase 4 — Google Drive & Calendar Exposure
- Audit Google Drive for files shared with `"Anyone with the link"` (`visibility:anyoneWithLink`) and confirm Google Calendars are not set to public. Require my approval before changing any sharing permission.

### Phase 5 — Breaches, Data Brokers, Web Mentions & Dark Web Neutralization
- Run `disappear scan <email> --json` and `disappear mentions --name "<Full Name>" --email "<email>" --json`.
- Separate **actionable breached services** from **un-deletable combo-lists** (`Naz.API`, `Cit0day`, `Collection-1`).
- **2026/2027 Dark Web Reality:** Google shut down Dark Web Report in Feb 2026. Guide me to enable **Google "Results About You"** (`https://myactivity.google.com/results-about-you`, expanded for Gov IDs) + free 3-bureau credit freezes (**Equifax, Experian, TransUnion**).

### Phase 6 — Builder & Founder Stack Audit (Skip if Everyday Track)
- Run `disappear audit --json` (checks FileVault/Firewall, `~/.ssh` perms, legacy RSA vs `ed25519` keys, `.env` in `.gitignore`, `git ls-files` for tracked secrets, and live read-only `gh api` GitHub 2FA/SSH/repo hygiene).
- Audit **GitHub** (Passkey 2FA, fine-grained PATs, Secret Scanning), **Cloudflare** (scoped expiring API tokens, DNSSEC, Zero Trust), **Supabase** (Row Level Security on every public table, no leaked `service_role`, Storage buckets), and **Stripe** (Restricted API keys, webhook signature checks, team 2FA).

### Phase 7 — Device & Network Hardening
- iPhone/Android (6+ char alphanumeric passcode, Stolen Device Protection = Always, hide 2FA lock-screen previews), Mac/PC (Full-Disk Encryption, Firewall, ≤ 5m auto-lock), Network (encrypted DNS, isolated IoT guest Wi-Fi).

### Phase 8 — Structural Prevention & Final Scorecard
- Set up per-site email aliases (Apple Hide My Email, DuckDuckGo `@duck.com`, Fastmail, or Cloudflare Email Routing) so future breaches die in 1 click.
- Print my final **2027 Shield Score (0–100)**, verified fixes completed, and a 10-minute quarterly checklist.

---

Start now with **Step 0**: run `disappear doctor --json` and ask me the 3 quick intake questions.
````
