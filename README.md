<p align="center">
  <img src="https://disappear.gavish.ai/cover.jpg" alt="Disappear — Privacy CLI Built for AI Agents, Operated by Humans" width="100%" />
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-141413?style=flat-square" alt="MIT License" /></a>
  <a href="https://www.npmjs.com/package/disappear-cli"><img src="https://img.shields.io/badge/npm-disappear--cli-141413?style=flat-square" alt="npm disappear-cli" /></a>
  <img src="https://img.shields.io/badge/built%20for-AI%20agents%20%C2%B7%20human%20operated-141413?style=flat-square" alt="Built for AI Agents, Operated by Humans" />
  <img src="https://img.shields.io/badge/dependencies-0%20(pure%20Node%2020%2B)-15803D?style=flat-square" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/mutations-3--tier%20human%20approval-B91C1C?style=flat-square" alt="3-Tier Human Approval" />
  <img src="https://img.shields.io/badge/tests-passing-15803D?style=flat-square" alt="Tests Passing" />
</p>

<h3 align="center">
  A privacy CLI built for AI agents, operated by humans.
</h3>

<p align="center">
  Throw an invisibility cloak over your digital footprint — 100% local, zero external dependencies, deterministic <code>--json</code> contracts for your agent (Antigravity, Claude Code, Codex, Cursor, Gemini), and strict human-in-the-loop approval for every mutation. · <a href="https://disappear.gavish.ai"><strong>disappear.gavish.ai</strong></a>
</p>

---

## Built for Agents. Operated by Humans.

Most privacy tools either dump 134 raw password alerts on a human or ask you to upload your identity to *yet another* cloud database. **Disappear** separates the labor cleanly between your AI agent and you:

| What your **AI Agent** does | What **You (the Human)** control |
| :--- | :--- |
| Calls fast, zero-dependency `--json` commands (`disappear help --json`, `doctor`, `workspace`, `audit`, `scan`, `triage-csv`) | Never paste raw passwords, API keys, or private SSH keys into chat |
| Collapses 100+ breached passwords into the ~8 Crown Jewel actions cutting 80%+ takeover risk | Review the exact diff & impact in `plan.json` before anything changes |
| Looks up verified deletion portals & zero-bounce privacy emails ([`playbooks/sites.json`](playbooks/sites.json)) | Approve every mutation interactively via `disappear act` (**Tier 2:** explicit `y`; **Tier 3 irreversible:** type exact target name) |
| Stages GDPR/CCPA drafts & browser handoffs without ever auto-submitting | Sign in with your own Touch ID / Passkeys in your local browser; non-TTY shells hard-refuse mutations (exit code `2`) |

---

## Quick Start (1-Line npm Install · Node.js 20+ · 0 Dependencies)

```bash
# Install globally in 1 line and launch guided interactive onboarding
npm i -g disappear-cli && disappear onboard
```

Or run with **zero install** (ideal for AI agents):
```bash
npx -y disappear-cli doctor --json
```

*(Prefer a standalone local install without npm? `curl -fsSL https://raw.githubusercontent.com/agavish/disappear/main/install.sh | bash`)*

Or run individual grounded checks directly:
```bash
disappear doctor
disappear workspace --live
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
| `disappear help --json` | Read | Machine-readable capability manifest for AI agents (commands, tiers, invariants) |
| `disappear doctor [--live] [--json]` | Read | Instant (`<2ms`) `$PATH` CLI detection (`gh`, `gmail`, `gcloud`, `wrangler`, `supabase`, `stripe`) + optional `--live` GitHub probe |
| `disappear audit [--live] [--json]` | Read | Audits OS encryption/firewall, `~/.ssh` perms & algorithms, `.env` gitignore, `git ls-files` secrets + Shield Score |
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

Runs `node --check` across every module and executes the native `node:test` verification suite ([`evals/verify.js`](evals/verify.js)) in ~1 second: zero-dependency invariant, `<250ms` cold-start latency budget, agent capability manifest, zero raw password leakage across 1,000-row hostile RFC 4180 CSVs, zero guessed `privacy@` emails, non-TTY `confirmation_required` refusal (exit code `2`), and Tier 3 irreversible confirmation invariants.

---

## License

MIT © [agavish](https://github.com/agavish) — see [LICENSE](LICENSE).
