// Client-side Google Identity Services (GSI) OAuth 2.0 Token Manager
// Least-privilege scopes: read email headers/metadata + send user-confirmed unsubscribe/deletion emails.
export const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
];

const DEFAULT_EXPIRY_S = 3599;
const EXPIRY_BUFFER_S = 300;
const AUTH_TIMEOUT_MS = 60_000;

let tokenClient = null;
let inFlightRequest = null;
let authInitialized = false;
let activeClientId = '';

// Strictly in-memory token cache: NEVER persisted to localStorage, sessionStorage, or IndexedDB.
let cachedAccessToken = null;
let tokenExpiryTime = null;
let pendingResolve = null;
let pendingReject = null;

export function resolveClientId(overrideId = '') {
  if (overrideId && overrideId.trim()) return overrideId.trim();
  const envId = import.meta.env?.VITE_GOOGLE_CLIENT_ID || '';
  if (envId && !envId.includes('YOUR_CLIENT_ID')) return envId.trim();
  return '';
}

export function setAccessToken(token, expiresInSeconds = DEFAULT_EXPIRY_S) {
  cachedAccessToken = token;
  tokenExpiryTime = Date.now() + (expiresInSeconds - EXPIRY_BUFFER_S) * 1000;
}

export function hasValidAccessToken() {
  return Boolean(cachedAccessToken && tokenExpiryTime && Date.now() < tokenExpiryTime);
}

export function clearAccessToken() {
  cachedAccessToken = null;
  tokenExpiryTime = null;
  const reject = pendingReject;
  pendingResolve = null;
  pendingReject = null;
  inFlightRequest = null;
  reject?.(new Error('Authentication cleared'));
}

export function revokeAccessToken() {
  const token = cachedAccessToken;
  clearAccessToken();
  if (token && typeof window !== 'undefined' && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(token, () => {});
  }
}

export function initGoogleAuth(overrideClientId = '') {
  if (typeof window === 'undefined' || !window.google?.accounts?.oauth2) return false;
  const clientId = resolveClientId(overrideClientId);
  if (!clientId) return false;

  if (authInitialized && activeClientId === clientId && tokenClient) return true;

  tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: SCOPES.join(' '),
    callback: (res) => {
      const resolve = pendingResolve;
      const reject = pendingReject;
      pendingResolve = null;
      pendingReject = null;
      if (res.error) {
        reject?.(new Error(res.error_description || res.error));
        return;
      }
      if (!res.access_token) {
        reject?.(new Error('No access token returned by Google.'));
        return;
      }
      setAccessToken(res.access_token, res.expires_in || DEFAULT_EXPIRY_S);
      resolve?.(res.access_token);
    },
    error_callback: (err) => {
      const reject = pendingReject;
      pendingResolve = null;
      pendingReject = null;
      reject?.(new Error(err?.message || err?.type || 'popup_blocked'));
    },
  });

  activeClientId = clientId;
  authInitialized = true;
  return true;
}

export async function getAccessToken({ interactive = true, prompt, clientId = '' } = {}) {
  if (hasValidAccessToken() && cachedAccessToken) return cachedAccessToken;
  if (!interactive) throw new Error('Not authenticated');

  const ready = initGoogleAuth(clientId);
  if (!ready || !tokenClient) {
    throw new Error(
      'Google OAuth Client ID is missing or Google Sign-In script has not finished loading.'
    );
  }
  if (inFlightRequest) return inFlightRequest;

  const client = tokenClient;
  inFlightRequest = new Promise((resolve, reject) => {
    const tid = window.setTimeout(() => {
      if (!pendingReject) return;
      pendingResolve = null;
      pendingReject = null;
      inFlightRequest = null;
      reject(new Error('Google authorization popup timed out.'));
    }, AUTH_TIMEOUT_MS);

    pendingResolve = (t) => {
      window.clearTimeout(tid);
      inFlightRequest = null;
      resolve(t);
    };
    pendingReject = (e) => {
      window.clearTimeout(tid);
      inFlightRequest = null;
      reject(e);
    };

    try {
      client.requestAccessToken(prompt !== undefined ? { prompt } : {});
    } catch (err) {
      window.clearTimeout(tid);
      pendingResolve = null;
      pendingReject = null;
      inFlightRequest = null;
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });

  return inFlightRequest;
}

export async function fetchWorkspaceApi(url, init = {}, options = { interactive: true }) {
  const token = await getAccessToken(options);
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    clearAccessToken();
    throw new Error('401 Unauthorized: Gmail session expired. Please authorize again.');
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Gmail API error (${res.status}): ${text || res.statusText}`);
  }
  return res.status === 204 ? undefined : res.json();
}
