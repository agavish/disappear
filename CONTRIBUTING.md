# Contributing to Disappear

Thank you for helping make Disappear the open-source privacy & erasure engine for humans and AI agents.

## Adding or Updating a Verified Site Playbook

The highest-impact contribution is adding or updating entries in [`playbooks/sites.json`](playbooks/sites.json).

### Schema
```json
{
  "domain": "example.com",
  "name": "Example",
  "tier": "crown_jewel | financial | identity | work | commerce | social | broker | standard",
  "riskWeight": 75,
  "supportsPasskey": true,
  "passkeyUrl": "https://example.com/settings/security",
  "changePasswordUrl": "https://example.com/.well-known/change-password",
  "deleteUrl": "https://example.com/settings/delete",
  "verifiedPrivacyEmail": "privacy@example.com",
  "removalChannel": "email_and_portal | portal_only | onetrust_form | dead_domain",
  "steps": ["Enable Passkey in Security settings", "Confirm with Touch ID"]
}
```

### Strict Verification Rules (Zero-Bounce Policy)
1. **Never guess `privacy@<domain>`.** Only set `verifiedPrivacyEmail` if the exact address is explicitly published on the company's live privacy policy or official help center. If the company only accepts requests via a webform (OneTrust, DataGrail, account settings), set `verifiedPrivacyEmail: ""` and `removalChannel: "portal_only"` (or `"onetrust_form"`).
2. **HTTPS only.** Every non-empty URL (`passkeyUrl`, `changePasswordUrl`, `deleteUrl`) MUST start with `https://`.
3. **Run the eval suite before opening a PR:**
   ```bash
   npm run verify
   ```
   All 30+ tests (including playbook schema validation, zero-password-leak stress tests, and red-team security checks) must pass with exit code `0`.

## Security & Privacy Invariants
- Never introduce remote databases, analytics, or telemetry.
- Never log, persist, or print raw passwords, OAuth tokens, or API keys.
- Never add auto-submit behavior to `cli/autopilot.js` or bypass CAPTCHAs/2FA.
