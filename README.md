<p align="center">
  <img src="public/assets/cover.jpg" alt="Disappear — Digital Safety 101 · Local Privacy CLI & AI Agent Toolkit" width="100%" />
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-141413?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/mode-100%25%20local%20CLI-15803D?style=flat-square" alt="100% Local CLI" />
  <img src="https://img.shields.io/badge/mutations-3--tier%20human%20approval-B91C1C?style=flat-square" alt="3-Tier Human Approval" />
  <img src="https://img.shields.io/badge/evals-33%2F33%20passing-15803D?style=flat-square" alt="33/33 Evals Passing" />
  <img src="https://img.shields.io/badge/node-%3E%3D20-57564F?style=flat-square" alt="Node 20+" />
</p>

<h3 align="center">
  Throw an invisibility cloak over your digital footprint — a 100% local, Swiss-styled CLI and interactive Digital Safety 101 Master Prompt built to hand directly to your AI agent (Antigravity, Gemini, Claude Code, Cursor, Codex).
</h3>

---

## Why Disappear?

Most security checklists dump 134 password alerts on you and leave you alone. Most "data removal" services ask you to upload your full identity to *yet another* cloud database.

**Disappear** turns your own AI agent into a calm, local-first security engineer:
- **Grounded in real local data:** Reads your real local machine hygiene (FileVault, Firewall, `~/.ssh`, `git ls-files`), live read-only GitHub (`gh api`), live breaches (XposedOrNot), Minimum-Cut password CSV clusters (SHA-256 hashed in-memory — zero raw passwords ever leave your machine), and Gmail OAuth grants.
- **Zero-bounce privacy contacts:** Never guesses `privacy@<domain>`. Uses curated, verified privacy emails or official deletion portals ([`playbooks/sites.json`](playbooks/sites.json)).
- **Protected against false decisions:** Built on industry-standard CLI safety patterns (`clig.dev`, `clispec.dev`, Terraform `plan` → `act`):
  - **Tier 1 (Read-only):** Runs immediately with zero nagging.
  - **Tier 2 (Reversible change):** Shows exact impact preview; requires explicit `y` (pressing Enter skips).
  - **Tier 3 (Irreversible — revoking OAuth apps, deleting accounts):** Requires typing the **exact target name** so confirmation fatigue can never cause an accidental deletion.
  - **Non-TTY Hard Refusal:** Refuses any mutation if no human TTY is attached (`confirmation_required`, exit code `2`).

---

## Quick Start (1 Command · Node.js 20+)

```bash
# Install Disappear locally into ~/.disappear/app and link `disappear` to ~/.local/bin
curl -fsSL https://raw.githubusercontent.com/agavish/disappear/main/install.sh | bash

# See the Swiss Cloak CLI banner & command palette
disappear

# Check which local CLIs/data sources are ready
disappear doctor

# Run a grounded local OS/SSH/git-secret + live GitHub audit
disappear audit
```

---

## Hand It to Your AI Agent (Copy-Paste Prompt)

Paste this into **Antigravity, Gemini, Claude Code, Cursor, or Codex** — or grab the full 8-phase prompt in [`PROMPT.md`](PROMPT.md) and role-specific tracks (Everyday / Founder / Emergency) in [`PROMPTS_BY_ROLE.md`](PROMPTS_BY_ROLE.md):

```text
Help me become 100x digitally safer in 2027 using https://github.com/agavish/disappear.
Read PROMPT.md and AGENTS.md first. Run `disappear doctor --json` and `disappear audit --json`
to ground every recommendation in my real local data. Guide me ONE phase at a time, never ask
me to paste raw passwords or keys, and put every state-changing action into `plan.json` via
`disappear plan` so I explicitly approve every mutation in `disappear act --plan plan.json`.
```

Or print the full prompt straight from the CLI:
```bash
disappear prompt                  # Full 8-phase 2027 Digital Safety 101 Master Prompt
disappear prompt --track roles    # Everyday / Builder-Founder / 15-Min Emergency prompts
```

---

## Key Flows, Permissions & Zero-Blocker Fallbacks

Every step in Disappear is **100% optional** — if you don't want to grant a permission or connect a CLI, Disappear falls back cleanly so you never get stuck:

| Flow | Ideal Auth / Scope | Zero-Auth Fallback (Never Blocks You) |
| :--- | :--- | :--- |
| **Find emails / signups in Gmail** | `gmail.readonly` (local CLI/plugin) | Skip Gmail completely → run `disappear scan <email>` (zero auth) |
| **Send GDPR / CCPA deletion emails** | Optional `gmail.send` (confirmed) | **Zero OAuth needed** → opens pre-filled Gmail Compose / `mailto:` drafts |
| **Find & revoke unused OAuth apps** | `gmail.readonly` (parses Google alerts) | Opens `myaccount.google.com/connections?filters=3,4` directly in your browser |
| **Find breached emails & passwords** | **None (0 auth)** | Public XposedOrNot + local SHA-256 CSV triage + HIBP 5-char k-Anonymity |
| **Rotate passwords, SSH & API keys** | Local browser + optional `gh` / `wrangler` | `disappear act` opens exact Playbook URLs; pressing `Enter` skips any site |
| **Upgrade to Passkeys / TOTP 2FA** | Existing browser + Touch ID / Authenticator | Optional per-site via Playbooks (`passkeyUrl`); skips any site on `Enter` |

---

## CLI Command Reference (`--json` on every command)

| Command | Tier | What it does |
| :--- | :---: | :--- |
| `disappear doctor [--json]` | Read | Detects ready local CLIs (`gh`, `gmail`, `gcloud`, `wrangler`, `supabase`, `stripe`) + live GitHub summary |
| `disappear audit [--json]` | Read | Audits OS encryption/firewall, `~/.ssh` perms & algorithms, `.env` gitignore, `git ls-files` secrets + Shield Score |
| `disappear scan <email> [--json]` | Read | Live breach scan (deduped by domain, combo-lists excluded, zero guessed `privacy@` emails) |
| `disappear triage-csv <file.csv> [--json]` | Read | **Minimum-Cut Risk Graph:** collapses 100+ compromised passwords into the ~8 Crown Jewel/Passkey actions cutting 80%+ takeover risk (zero raw password leaks) |
| `disappear plan [--csv f] [--oauth "A,B"] [--out plan.json]` | Read | Builds a grounded Action Plan JSON where every mutation starts with `approved: false` |
| `disappear act --plan plan.json [--playwright]` | **Gated** | **3-Tier Human Approval Gate** + visible local browser handoff (pauses for manual sign-in/Touch ID, logs decisions to `~/.disappear/audit.log`) |
| `disappear playbooks [domain] [--json]` | Read | Queries MIT-licensed verified Site Playbooks (`passkeyUrl`, `changePasswordUrl`, `deleteUrl`, `verifiedPrivacyEmail`) |
| `disappear mentions --name "Name" [--urls "..."] [--json]` | Read | OSINT web mentions dorks, Google De-Index routing (*Results About You* 2026 Gov IDs) & Dark Web Neutralization Kit |
| `disappear brokers [--json]` | Read | Lists 12 major people-search data brokers with verified opt-out portals |
| `disappear draft --service <name> --email <e> [--json]` | Read | Generates GDPR Art. 17 / CCPA §1798.105 legal deletion letter |
| `disappear prompt [--track master\|roles]` | Read | Prints the interactive 2027 Digital Safety 101 AI Agent prompts |

---

## Digital Safety 101 Guide & Playbooks

- **[`PROMPT.md`](PROMPT.md)** — Full 8-phase interactive AI Agent Master Prompt (Identity Roots → Minimum-Cut Passwords → Gmail/OAuth → Drive/Calendar → Breaches/Brokers/Google De-Index → GitHub/Cloudflare/Supabase/Stripe → Devices → Structural Aliases).
- **[`PROMPTS_BY_ROLE.md`](PROMPTS_BY_ROLE.md)** — Specialized prompts for **Everyday/Family**, **Startup Founders/Developers**, and **15-Minute Emergency Breach Response**.
- **[`GUIDE.md`](GUIDE.md)** — Complete 2027 Digital Safety 101 Reference Handbook.
- **[`AGENTS.md`](AGENTS.md)** & **[`llms.txt`](llms.txt)** — Strict agent operating contract and JSON schema guide.
- **[`CONTRIBUTING.md`](CONTRIBUTING.md)** — How to contribute new verified Site Playbooks to [`playbooks/sites.json`](playbooks/sites.json).

---

## Safety & Verification (`npm run verify`)

```bash
npm run verify
```

Runs syntax checks across every module, builds cleanly, and executes **33 deterministic functional, privacy, red-team, and safety-gate evals** (zero raw password leakage across 1,000-row hostile CSVs, zero guessed `privacy@` emails, non-TTY `confirmation_required` refusal, and Tier 3 irreversible confirmation invariants).

---

## License

MIT © [agavish](https://github.com/agavish) — see [LICENSE](LICENSE).
