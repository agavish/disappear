# Digital Safety 101 — The 2027 Reference Handbook

A zero-slop, practical field manual behind the `safety101` CLI and Master Prompt. Built on real-world breach mechanics, NIST SP 800-63B (2025) standards, and 2026/2027 platform realities.

---

## The Core Philosophy: Power-Law Risk Reduction (Fix 5% to Block 95%)

Most security advice fails because it treats all 600 of your online accounts equally. When Google Password Checkup says **"134 compromised passwords"**, humans close the tab and change zero.

Real-world account takeover follows a **power law**:
- Losing your **Primary Email**, **Apple/Google Account**, **Bank**, or **GitHub/Cloudflare** is catastrophic (attackers reset every other account from your email).
- Losing a 2016 recipe blog or defunct forum is near-zero risk **unless** it shares a password with a Crown Jewel.

Therefore, **Digital Safety 101** uses **Minimum-Cut Remediation**:
1. **Harden the Identity Roots** (Passkeys + Hardware Keys + SIM-lock).
2. **Fix only the ~5–12 Crown Jewels** (and break any reused password cluster touching them).
3. **Delete dormant breached accounts** instead of rotating their passwords.
4. **Install structural firewalls** (per-site email aliases + credit freezes) so future breaches do nothing.

---

## Phase 1: Identity Roots & Passkeys
- **Passkeys beat passwords permanently:** Passkeys are cryptographically bound to the real domain, making phishing pages mathematically impossible to fool them.
- **Kill SMS 2FA on critical accounts:** SIM-swapping remains one of the cheapest takeover vectors. Replace SMS with **Passkeys**, **Hardware Security Keys (YubiKey)**, or an **Authenticator app**.
- **Lock your mobile carrier account:** Call or open your carrier app and turn on **Port-Out Freeze / Number Lock** with a unique PIN.

## Phase 2: Passwords (NIST SP 800-63B 2025 Standard)
- **Length beats random symbol soup:** NIST 2025 guidance emphasizes **15+ character passphrases** (or 20-char manager-generated passwords) and explicitly drops arbitrary complexity rules and forced periodic rotation when no breach occurred.
- **Use `/.well-known/change-password`:** Hundreds of major sites support `https://<domain>/.well-known/change-password` to jump straight to the password reset page.
- **Never paste raw passwords into an AI chat:** Use `safety101 audit-passwords <export.csv> --json` locally — passwords are immediately SHA-256 hashed in memory and never printed or sent over the network.

## Phase 3: Gmail, OAuth & Inbox Hygiene
- **Filter directly to data-access OAuth apps:** Open `https://myaccount.google.com/connections?filters=3,4` to hide plain "Sign in with Google" logins and see only apps with actual access to your Gmail, Drive, or Calendar.
- **Check hidden persistence:** Attackers who briefly access Gmail rarely delete mail (too noisy). Instead they add a silent **Forwarding address** or a **Filter** that archives security alerts. Always check Gmail Settings → *Forwarding and POP/IMAP* and *Filters and Blocked Addresses*.

## Phase 4: Google Drive & Calendar Exposure
- Search Google Drive with `visibility:anyoneWithLink` (`https://drive.google.com/drive/search?q=visibility:anyoneWithLink`). Revoke link-sharing on any tax return, passport scan, contract, or private spreadsheet.
- Confirm your Google Calendars do not have **"Make available to public"** enabled.

## Phase 5: Breaches, Data Brokers & the 2026 Dark Web Shift
- **Google shut down its Dark Web Report on February 16, 2026.** And nobody can "delete" a dark web dump once it circulates on forums/Telegram.
- **What actually works in 2027:**
  1. **Google "Results About You"** (`https://myactivity.google.com/results-about-you`) — expanded in Feb 2026 to monitor and 1-click de-index pages showing your home address, phone, email, **SSN, passport, and driver's license**.
  2. **Free 3-Bureau Credit Freezes** — [Equifax](https://www.equifax.com/personal/credit-report-services/credit-freeze/), [Experian](https://www.experian.com/freeze/center.html), [TransUnion](https://www.transunion.com/credit-freeze). Neutralizes leaked SSN/DOB permanently.
  3. **Zero-Bounce GDPR/CCPA Erasure:** Never blindly email `privacy@<domain>` — many companies are portal-only (Uber/Drizly, Bonobos, Radaris, Under Armour) or use `support@`/`dpo@`. Use verified contacts only (e.g., [`agavish/disappear`](https://github.com/agavish/disappear)).

## Phase 6: Builder & Founder Stack (GitHub · Cloudflare · Supabase · Stripe)
- **GitHub:** Enforce Passkey/Hardware Key 2FA, replace classic PATs with expiring fine-grained PATs, rotate legacy RSA SSH keys to `ed25519`, enable Secret Scanning + Push Protection.
- **Cloudflare:** Never use Global API Keys in scripts — create scoped, expiring API Tokens. Enable DNSSEC and Cloudflare Email Routing for free per-site email aliases on your personal domain.
- **Supabase:** Run the Database Linter — **every** public table MUST have Row Level Security (RLS) enabled. Never ship `service_role` keys to browsers or git. Audit Storage buckets for accidental public access.
- **Stripe:** Use **Restricted API Keys** with minimum scopes, enforce `stripe.webhooks.constructEvent` signature validation, require 2FA for every team member, and turn on payout alerts.

## Phase 7: Device & Network Hardening
- **iOS:** Switch from a 4-digit PIN to a **6+ digit alphanumeric passcode**, turn on **Stolen Device Protection (Always)**, and set Lock Screen Notification Previews to *When Unlocked*.
- **macOS/Windows/Linux:** Enable Full-Disk Encryption (FileVault / BitLocker / LUKS), enable OS Firewall, set screen lock ≤ 5 minutes.
- **Home Network:** Use encrypted DNS (Cloudflare `1.1.1.1` / NextDNS), rotate router admin password, put smart-home IoT devices on an isolated guest SSID.

## Phase 8: Structural Prevention
- **Per-Site Email Aliases** (Apple Hide My Email, DuckDuckGo `@duck.com`, Fastmail Masked Email, or Cloudflare Email Routing) turn future data breaches into a 1-click alias deletion — zero credential stuffing, zero spam, zero GDPR letters needed.
