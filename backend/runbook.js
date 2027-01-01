import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildActionPlan } from './executor.js';
import { enrichServiceInfo } from './directory.js';
import { findPlaybook } from './playbooks.js';
import { sanitizeExternalUrl, stripAnsi } from '../shared/csv.js';

export const VALID_STATUSES = new Set([
  'pending',
  'prefilled',
  'awaiting_approval',
  'submitted',
  'blocked_captcha',
  'blocked_auth',
  'skipped',
  'done',
]);

const TERMINAL_STATUSES = new Set(['submitted', 'skipped', 'done']);
const PAUSE_CONDITIONS = ['captcha', '2fa', 'passkey', 'login_wall', 'unexpected_delta'];

export function defaultStatePath() {
  return path.join(os.homedir(), '.disappear', 'state.json');
}

function buildEmailDraft({ serviceName, email, to, framework = 'combined' }) {
  if (!to) return null;
  const userEmail = email || '<YOUR_EMAIL>';
  const cit = framework === 'gdpr'
    ? 'GDPR Article 17(1) (with downstream notification under Article 19) within the statutory 1-month period (Article 12(3))'
    : framework === 'ccpa'
      ? 'CCPA/CPRA §1798.105 (including service-provider propagation under §1798.105(c)) within the statutory 45-day period (§1798.130)'
      : 'GDPR Article 17(1)/19 (1-month statutory period, Art. 12(3)) and CCPA/CPRA §1798.105 (45-day statutory period, §1798.130)';
  const subject = `Formal Data Deletion Request — ${userEmail}`;
  const body = `To the Privacy Team at ${serviceName},\n\nPursuant to ${cit}, please permanently delete all personal data associated with ${userEmail} and confirm in writing.\n\nThank you,\n${userEmail}`;
  const gmailComposeUrl = `https://mail.google.com/mail/?${new URLSearchParams({ view: 'cm', fs: '1', to, su: subject, body }).toString()}`;
  return { to, subject, body, gmailComposeUrl };
}

function classifyRecipe(act, { url, privacyEmail }) {
  if (act.category === 'fix_ssh_perms') return 'local_fix';
  if (act.category === 'revoke_oauth' || /myaccount\.google\.com\/connections/i.test(url)) return 'google_oauth_revoke';
  if (act.category === 'upgrade_passkey' || act.category === 'rotate_password' || act.category === 'rotate_key') return 'passkey_or_password';
  if (/privacyportal\.onetrust\.com\/webform\//i.test(url)) return 'onetrust_dsar';
  if (privacyEmail && (act.category === 'delete_account' || act.category === 'manual_review')) return 'gmail_draft_and_send';
  return 'web_portal_dsar';
}

function buildStepsForRecipe(recipeType, { target, url, privacyEmail, email, fullName }) {
  const safeEmail = email || '<user_email>';
  const safeName = fullName || '<user_full_name>';
  switch (recipeType) {
    case 'onetrust_dsar':
      return {
        prepSteps: [
          `Open ${url} in the user's browser.`,
          'Select request type "Delete my data" / "Erasure" / "Account Deletion".',
          `Fill email (${safeEmail}) and name (${safeName}) fields if requested.`,
          'STOP BEFORE SUBMIT — capture a summary or screenshot of the filled form.',
        ],
        approvalPrompt: `Ready to submit ${target} OneTrust deletion request for ${safeEmail}. Approve submit?`,
        postApprovalSteps: [
          'Click the final Submit button.',
          'Wait for confirmation message or ticket ID (pause immediately if CAPTCHA appears).',
          `Run \`disappear mark ${target} submitted\` (using the action id) to start the 30-day statutory tracker.`,
        ],
      };
    case 'gmail_draft_and_send':
      return {
        prepSteps: [
          `Create a reversible Gmail draft to ${privacyEmail} using the attached emailDraft (or open gmailComposeUrl).`,
          'Do NOT send the email yet — keep it in Drafts for batch human approval.',
        ],
        approvalPrompt: `Draft ready to send to ${privacyEmail} requesting GDPR/CCPA deletion for ${target}. Approve send?`,
        postApprovalSteps: [
          `Send the approved draft to ${privacyEmail}.`,
          'Record the action as submitted to start the 30-day statutory follow-up clock.',
        ],
      };
    case 'google_oauth_revoke':
      return {
        prepSteps: [
          `Open ${url || 'https://myaccount.google.com/connections?filters=3,4'} in the user's already-signed-in Chrome session.`,
          `Locate "${target}" in the third-party apps list and open its details page.`,
          `Click "Delete all connections you have with ${target}" to open the confirmation modal.`,
          'STOP BEFORE FINAL CONFIRM.',
        ],
        approvalPrompt: `Ready to permanently revoke Google OAuth access for "${target}". Approve confirm?`,
        postApprovalSteps: [
          'Click the final Confirm button in the Google Connections modal.',
          'Verify the app disappears from the connected apps list and mark action done.',
        ],
      };
    case 'passkey_or_password':
      return {
        prepSteps: [
          `Open ${url} in the user's signed-in Chrome session.`,
          `Navigate to the Security / Passkeys / Password section on ${target}.`,
          'STOP BEFORE CREDENTIAL CEREMONY (never ask for or inspect raw passwords).',
        ],
        approvalPrompt: `Security page open for ${target}. Complete Touch ID / Face ID Passkey or password manager rotation?`,
        postApprovalSteps: [
          'Wait for human to complete Passkey / 2FA / password manager update.',
          'Mark action done once confirmed.',
        ],
      };
    case 'local_fix':
      return {
        prepSteps: ['Verify ~/.ssh directory exists and is not a symlink (read-only check).'],
        approvalPrompt: `Approve tightening ~/.ssh permissions to 0700?`,
        postApprovalSteps: ['Run `disappear act --plan <plan.json>` or apply chmod 0700 ~/.ssh after approval, then mark done.'],
      };
    default:
      return {
        prepSteps: [
          `Open ${url} in the user's browser.`,
          `Navigate to the account deletion or privacy opt-out form for ${target}.`,
          `Pre-fill non-sensitive contact details (${safeEmail}) if applicable.`,
          'STOP BEFORE SUBMIT.',
        ],
        approvalPrompt: `Ready to submit deletion/opt-out request on ${target}. Approve submit?`,
        postApprovalSteps: [
          'Click the final Submit / Delete / Confirm button.',
          'Mark action submitted (or done) once confirmation is visible.',
        ],
      };
  }
}

export function compileRunbook(plan, { email = '', fullName = '', framework = 'combined' } = {}) {
  const validated = buildActionPlan({ actions: plan?.actions || [] });
  const steps = validated.actions.map((act) => {
    const pb = findPlaybook(act.target);
    const dir = enrichServiceInfo(act.target, pb?.domain || '');
    const url = sanitizeExternalUrl(act.url || pb?.deleteUrl || dir.deleteUrl || '');
    const privacyEmail = pb ? (pb.verifiedPrivacyEmail || '') : (dir.privacyEmail || '');
    const recipeType = classifyRecipe(act, { url, privacyEmail });
    const recipe = buildStepsForRecipe(recipeType, { target: act.target, url, privacyEmail, email, fullName });
    const emailDraft = recipeType === 'gmail_draft_and_send' || (privacyEmail && act.category === 'delete_account')
      ? buildEmailDraft({ serviceName: act.target, email, to: privacyEmail, framework })
      : null;

    return {
      id: act.id,
      rank: act.rank,
      tier: act.tier,
      category: act.category,
      target: act.target,
      exactAction: act.exactAction,
      irreversible: act.irreversible,
      recipeType,
      url,
      privacyEmail,
      stopBeforeSubmit: true,
      requiresHumanApproval: true,
      pauseOn: PAUSE_CONDITIONS,
      statutoryDeadlineDays: framework === 'ccpa' ? 45 : 30,
      prepSteps: recipe.prepSteps,
      approvalPrompt: recipe.approvalPrompt,
      postApprovalSteps: recipe.postApprovalSteps,
      emailDraft,
    };
  });

  return {
    schemaVersion: '1.0.0',
    mode: 'two_phase_agentic_hitl',
    generatedAt: new Date().toISOString(),
    browserStrategy: 'attach_existing_user_browser_first',
    safetyPolicy: {
      phaseAPrep: 'hands_free_zero_mutations',
      phaseBExecution: 'human_approval_required_before_every_submit_send_or_revoke',
      neverBypass: ['captcha', '2fa', 'passkey', 'login_wall'],
    },
    totalSteps: steps.length,
    steps,
  };
}

function assertNotSymlink(filePath) {
  if (fs.existsSync(filePath) && fs.lstatSync(filePath).isSymbolicLink()) {
    throw new Error(`Refusing to read/write symlink: ${filePath}`);
  }
}

export function loadState(statePath = defaultStatePath()) {
  const resolved = path.resolve(statePath);
  if (!fs.existsSync(resolved)) {
    return { schemaVersion: '1.0.0', updatedAt: new Date().toISOString(), items: [] };
  }
  assertNotSymlink(resolved);
  const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  return {
    schemaVersion: parsed.schemaVersion || '1.0.0',
    updatedAt: parsed.updatedAt || new Date().toISOString(),
    items: Array.isArray(parsed.items) ? parsed.items : [],
  };
}

export function saveState(statePath = defaultStatePath(), state) {
  const resolved = path.resolve(statePath);
  const dir = path.dirname(resolved);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  assertNotSymlink(dir);
  assertNotSymlink(resolved);
  const payload = { ...state, schemaVersion: '1.0.0', updatedAt: new Date().toISOString() };
  fs.writeFileSync(resolved, `${JSON.stringify(payload, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  return resolved;
}

export function summarizeState(items = []) {
  const counts = { total: items.length, pending: 0, prefilled: 0, awaitingApproval: 0, submitted: 0, blocked: 0, skipped: 0, done: 0 };
  for (const it of items) {
    if (it.status === 'pending') counts.pending += 1;
    else if (it.status === 'prefilled') counts.prefilled += 1;
    else if (it.status === 'awaiting_approval') counts.awaitingApproval += 1;
    else if (it.status === 'submitted') counts.submitted += 1;
    else if (it.status === 'blocked_captcha' || it.status === 'blocked_auth') counts.blocked += 1;
    else if (it.status === 'skipped') counts.skipped += 1;
    else if (it.status === 'done') counts.done += 1;
  }
  return counts;
}

export function syncRunbookToState(runbook, statePath = defaultStatePath()) {
  const current = loadState(statePath);
  const byId = new Map(current.items.map((it) => [it.id, it]));
  const merged = (runbook.steps || []).map((step) => {
    const prev = byId.get(step.id);
    if (prev) {
      return { ...step, status: prev.status, note: prev.note || '', followUpBy: prev.followUpBy || null, updatedAt: prev.updatedAt || new Date().toISOString() };
    }
    return { ...step, status: 'pending', note: '', followUpBy: null, updatedAt: new Date().toISOString() };
  });
  // Preserve any existing items not in this new runbook
  for (const prev of current.items) {
    if (!merged.some((m) => m.id === prev.id)) merged.push(prev);
  }
  const savedPath = saveState(statePath, { items: merged });
  return { statePath: savedPath, summary: summarizeState(merged), items: merged };
}

export function getNextAction(statePath = defaultStatePath()) {
  const state = loadState(statePath);
  const summary = summarizeState(state.items);
  // Prioritize items already prefilled & awaiting approval, then pending/prefilled
  const next =
    state.items.find((it) => it.status === 'awaiting_approval') ||
    state.items.find((it) => it.status === 'prefilled') ||
    state.items.find((it) => it.status === 'pending') ||
    null;
  const remaining = state.items.filter((it) => !TERMINAL_STATUSES.has(it.status) && it.status !== 'blocked_captcha' && it.status !== 'blocked_auth').length;
  return {
    statePath: path.resolve(statePath),
    done: !next,
    remaining,
    summary,
    next,
  };
}

export function markActionStatus(statePath = defaultStatePath(), id, status, { note = '' } = {}) {
  const cleanId = stripAnsi(String(id || '')).trim();
  const cleanStatus = String(status || '').trim().toLowerCase();
  if (!VALID_STATUSES.has(cleanStatus)) {
    throw new Error(`Invalid status "${status}". Allowed: ${Array.from(VALID_STATUSES).join(', ')}`);
  }
  const state = loadState(statePath);
  const item = state.items.find((it) => it.id === cleanId);
  if (!item) {
    throw new Error(`Action id "${cleanId}" not found in ${path.resolve(statePath)}`);
  }
  item.status = cleanStatus;
  if (note) item.note = stripAnsi(String(note)).slice(0, 300);
  item.updatedAt = new Date().toISOString();
  if (cleanStatus === 'submitted') {
    const days = Number(item.statutoryDeadlineDays) || 30;
    item.followUpBy = new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10);
  }
  const savedPath = saveState(statePath, state);
  return {
    statePath: savedPath,
    updated: item,
    summary: summarizeState(state.items),
  };
}
