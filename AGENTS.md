# AGENTS.md — Operating Contract for AI Agents Using Disappear

**Disappear** is a 100% local, zero-dependency **privacy CLI built for AI agents, operated by humans** ("a privacy cloak for AI agents acting on your behalf"). Run `disappear help --json` for the machine-readable capability manifest, and follow these rules whenever operating on a user's behalf.

## 1. Non-Negotiable Privacy & Safety Invariants
- **Zero Dependencies & Zero Server Storage:** Pure Node.js 20+ ESM. Never add remote databases, cloud sync, analytics, or telemetry.
- **Never Persist or Print Secrets:** Never log, commit, or echo raw passwords, OAuth tokens, `.env` values, or private SSH keys. Password audits MUST hash in-memory (SHA-256 / 5-char SHA-1 k-Anonymity).
- **Zero-Bounce Privacy Contacts:** NEVER fabricate `privacy@<domain>` addresses. Only use verified emails from `playbooks/sites.json`, `backend/directory.js`, or live `verifyPrivacyContact()`; otherwise mark `portal_only`.
- **3-Tier Human Confirmation Gate:** Put every mutation into `plan.json` (`disappear plan --out plan.json`, all `approved: false`) and require interactive human confirmation via `disappear act --plan plan.json` (Tier 3 irreversible actions require typing the exact target name; non-TTY shells hard-refuse with exit code `2`).
- **Every Step Is Optional:** Never block the user on a missing CLI or OAuth scope — immediately offer the zero-auth fallback and move on.

## 2. Fast Agent CLI Commands (`--json` on every command; also runnable via `npx -y disappear-cli ...`)
```bash
disappear help --json                               # Machine-readable capability manifest (62ms)
disappear doctor [--live] [--json]                  # <2ms $PATH CLI detection + optional live GitHub check
disappear workspace [--live] [--json]               # Google Auth onboarding + Gmail/Drive/Calendar read-only audit
disappear audit [--live] [--json]                   # Local OS/SSH/git-secret hygiene audit + Shield Score
disappear scan <email> [--json]                     # Live breach scan (deduped, combo-lists excluded)
disappear triage-csv <file.csv> [--json]            # Minimum-Cut Risk Graph (top ~8 actions cut 80%+ risk)
disappear plan [--csv f] [--oauth "A,B"] [--out f]  # Build grounded Action Plan JSON (approved=false)
disappear act --plan <plan.json> [--playwright]     # 3-tier human approval gate + local browser handoff
disappear playbooks [domain] [--json]               # Verified Site Playbooks (Passkeys, Deletion, Email)
disappear mentions --name "Name" [--urls "..."]     # OSINT web mentions + Google De-Index + Dark Web Kit
disappear prompt [--track master|roles]             # Print 2027 Digital Safety 101 AI Agent Master Prompt
npm run verify                                      # Syntax check + full eval suite
```
