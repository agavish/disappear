---
name: disappear
description: 100% local, zero-dependency privacy CLI built for AI agents, operated by humans. Use when the user asks to audit digital safety, find breached accounts, triage leaked passwords, revoke unused OAuth apps, draft GDPR/CCPA deletion requests, remove web mentions, or harden local SSH/GitHub/cloud hygiene.
---

# Disappear — Agent Operating Skill

**Disappear** is a 100% local, zero-dependency privacy CLI designed for AI agents operating on behalf of humans.

## Non-Negotiable Safety Invariants
1. **Never ask the user to paste raw passwords, API keys, or private SSH keys into chat.** Use `disappear triage-csv <file.csv> --json` (hashes in-memory via SHA-256).
2. **Never execute mutations without human approval.** Write every state-changing action to `plan.json` via `disappear plan --out plan.json` (every item defaults to `approved: false`) and hand `disappear act --plan plan.json` to the human in an interactive terminal. Non-TTY shells hard-refuse with exit code `2` (`confirmation_required`).
3. **Never fabricate `privacy@<domain>` emails.** Use only verified contacts from `disappear playbooks` or `disappear scan --json`.
4. **Every step is optional.** If a CLI or OAuth permission is missing, immediately use the zero-auth fallback so the user is never blocked.

## Standard Agent Workflow
1. **Run ephemerally via `npx` or install locally (<1s, 0 deps):**
   ```bash
   # Ephemeral zero-install (preferred in agent sandboxes)
   npx -y disappear-cli help --json

   # Or permanent local install
   command -v disappear >/dev/null || npm install -g disappear-cli || curl -fsSL https://raw.githubusercontent.com/agavish/disappear/main/install.sh | bash
   ```
2. **Discover capabilities & local data sources:**
   ```bash
   disappear help --json
   disappear doctor --json
   disappear workspace --json
   disappear audit --json
   ```
3. **Run targeted read-only audits (`--json` on every command):**
   - Breaches: `disappear scan <email> --json`
   - Password CSV triage (Minimum-Cut Risk Graph): `disappear triage-csv <passwords.csv> --json`
   - Verified Site Playbooks: `disappear playbooks [domain] --json`
   - Web mentions & Google De-Index: `disappear mentions --name "<Full Name>" --json`
   - GDPR/CCPA letter draft: `disappear draft --service "<Name>" --email "<email>" --json`
4. **Stage a grounded Action Plan for the human:**
   ```bash
   disappear plan --csv <passwords.csv> --oauth "AppA,AppB" --out plan.json --json
   ```
5. **Hand off execution to the human operator:**
   Ask the user to run `disappear act --plan plan.json` in their terminal so they explicitly approve Tier 2 (`y`) and Tier 3 irreversible actions (exact target name confirmation).
