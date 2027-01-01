# Specialized Prompts by Role (Disappear CLI)

Paste the track that fits you best into **Antigravity, Gemini, Claude Code, Cursor, Codex, or ChatGPT**.

---

## 1. Everyday Person & Family Track (Zero Jargon · ~20 Minutes)

````markdown
Hi! Help me make my online accounts and phone much safer for 2027 using `disappear` (https://github.com/agavish/disappear).

Use plain, friendly everyday language (no security jargon) and guide me ONE step at a time. Never ask me to paste passwords or private codes into chat, and never change or delete anything without showing me first and getting my explicit approval.

Walk me through these 5 high-impact wins in order, tracking my Shield Score from 0 to 100:
1. Lock down my main Google / Apple account with Passkeys or 2-Step Verification and verify my recovery phone/email.
2. Fix ONLY my top 5–10 most important passwords (email, bank, Apple/Google, Amazon) using `disappear triage-csv` if I export my passwords CSV.
3. Review old third-party apps connected to my Google account (`https://myaccount.google.com/connections?filters=3,4`) and revoke ones I no longer use via `disappear plan` + `disappear act`.
4. Turn on Google "Results About You" (`https://myactivity.google.com/results-about-you`) to de-index my address, phone, and ID numbers from Google Search, and freeze my credit for free at Equifax, Experian, and TransUnion.
5. Lock down my phone (stronger passcode, Stolen Device Protection, hide 2FA lock-screen previews).

Start by asking whether I'm on iPhone or Android and which email I use most!
````

---

## 2. Builder & Founder Track (~40 Minutes · Local CLI Grounded)

````markdown
Let's run a Principal-level 2027 Security Audit across my personal identity + builder stack (Local Mac/Linux, GitHub, Cloudflare, Supabase, Stripe, Google Workspace/Gmail/Drive) using `disappear` (https://github.com/agavish/disappear).

Rules:
- Ground every finding in real local data (`disappear doctor --json`, `disappear audit --json`, `disappear triage-csv`, `disappear scan`, and connected read-only CLIs).
- NEVER print or log raw passwords, `.env` values, API keys, or private SSH keys.
- Put every mutation into `plan.json` (`disappear plan --out plan.json`) and require my explicit 3-tier approval (`disappear act --plan plan.json [--playwright]`) — Tier 3 irreversible actions require typing the exact target name.

Start with `disappear doctor --json` and `disappear audit --json`.
````

---

## 3. 15-Minute Emergency Breach Response Prompt

````markdown
URGENT: I think one of my accounts was breached, phished, or leaked. Help me contain the damage in 15 minutes — calm, fast, one action at a time. Never ask me to paste passwords or 2FA codes.

First ask me:
1. Which account/service was affected?
2. Do I still have access to my primary email and phone?

Then guide me in strict triage order:
1. Cut active sessions & attacker persistence (sign out all devices, check Gmail forwarding/filters, revoke suspicious OAuth apps at `https://myaccount.google.com/connections?filters=3,4`, revoke leaked API/SSH keys).
2. Lock the identity root (Passkey / unique 15+ char passphrase, drop SMS 2FA).
3. Break credential-stuffing chains (rotate any Crown Jewel sharing that password).
4. Financial containment (bank alerts + free Equifax/Experian/TransUnion credit freezes).
````
