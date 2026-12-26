import React, { useState, useEffect, useMemo } from 'react';
import {
  Shield,
  Search,
  Trash2,
  ExternalLink,
  Mail,
  Clock,
  CheckCircle2,
  KeyRound,
  AlertCircle,
  Plus,
  ChevronDown,
  ChevronUp,
  History,
  Lock,
  Layers,
  ListChecks,
  Trophy,
  Database,
  HardDrive,
  RotateCcw,
  Globe,
} from 'lucide-react';
import DeletionModal from './components/DeletionModal.jsx';
import BulkDeletionModal from './components/BulkDeletionModal.jsx';
import OAuthAuditPanel from './components/OAuthAuditPanel.jsx';
import PasswordAuditPanel from './components/PasswordAuditPanel.jsx';
import PiiRadarPanel from './components/PiiRadarPanel.jsx';
import GmailCleanupPanel from './components/GmailCleanupPanel.jsx';
import WebMentionsPanel from './components/WebMentionsPanel.jsx';
import MissionsPanel, { computeGamification } from './components/MissionsPanel.jsx';
import { revokeAccessToken } from './services/googleAuth.js';

const STORAGE_KEYS = {
  scans: 'disappear_local_scans_v1',
  exposures: 'disappear_local_exposures_v1',
  oauthApps: 'disappear_local_oauth_v1',
  missions: 'disappear_local_missions_v1',
};

function readLocal(key, fallback = []) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function makeId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

const SEVERITY_PILLS = {
  high: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  medium: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  low: 'bg-[#F5F5F4] text-[#57564F] border-[#E5E4DF]',
};

const STATUS_PILLS = {
  discovered: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  requested: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  deleted: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  dismissed: 'bg-[#F5F5F4] text-[#57564F] border-[#E5E4DF]',
};

const STATUS_LABELS = {
  discovered: 'Needs action',
  requested: 'Request sent',
  deleted: 'Deleted',
  dismissed: 'Dismissed',
};

function daysRemaining(deadlineIso) {
  if (!deadlineIso) return null;
  return Math.ceil((new Date(deadlineIso).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

function HoldToWipeButton({ onComplete }) {
  const [holding, setHolding] = useState(false);
  const timerRef = React.useRef(null);

  const startHold = () => {
    setHolding(true);
    timerRef.current = window.setTimeout(() => {
      setHolding(false);
      onComplete();
    }, 2000);
  };

  const cancelHold = () => {
    setHolding(false);
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => () => cancelHold(), []);

  return (
    <button
      type="button"
      onPointerDown={startHold}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !holding) startHold();
      }}
      onKeyUp={cancelHold}
      className="relative overflow-hidden rounded-xl border border-[#B91C1C] bg-[#FEF2F2] px-4 py-2 text-xs font-semibold text-[#B91C1C] select-none"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 bg-[#B91C1C]"
        style={{
          width: holding ? '100%' : '0%',
          transition: holding ? 'width 2s linear' : 'width 0.2s ease-out',
        }}
      />
      <span className={`relative z-10 transition-colors ${holding ? 'text-white' : 'text-[#B91C1C]'}`}>
        {holding ? 'Keep holding (2s)…' : 'Hold 2s to wipe everything'}
      </span>
    </button>
  );
}

export default function App() {
  // Default to instant-value Breach Scan (no OAuth wall on Day 0)
  const [activeTab, setActiveTab] = useState('scan');
  const [deletionsView, setDeletionsView] = useState('queue'); // 'queue' | 'brokers'
  const [piiOauthView, setPiiOauthView] = useState('oauth'); // 'oauth' | 'pii'

  // Scanner state
  const [emailInput, setEmailInput] = useState('');
  const [hibpKey, setHibpKey] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanResult, setScanResult] = useState(null);
  const [toast, setToast] = useState('');

  // 100% Local state (browser localStorage + optional ~/.disappear/state.json CLI bridge)
  const [scans, setScans] = useState(() => readLocal(STORAGE_KEYS.scans, []));
  const [exposures, setExposures] = useState(() => readLocal(STORAGE_KEYS.exposures, []));
  const [oauthApps, setOauthApps] = useState(() => readLocal(STORAGE_KEYS.oauthApps, []));
  const [missions, setMissions] = useState(() => readLocal(STORAGE_KEYS.missions, []));
  const [bridgeLoaded, setBridgeLoaded] = useState(false);

  // Hydrate any findings written by an AI agent via `cli/disappear.js --save`
  useEffect(() => {
    fetch('/api/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        const st = res?.state;
        if (st && typeof st === 'object') {
          if (Array.isArray(st.scans) && st.scans.length) {
            setScans((prev) => {
              const seen = new Set(prev.map((x) => x.scannedAt));
              return [...st.scans.filter((x) => !seen.has(x.scannedAt)), ...prev];
            });
          }
          if (Array.isArray(st.exposures) && st.exposures.length) {
            setExposures((prev) => {
              const seen = new Set(prev.map((x) => `${(x.serviceName || '').toLowerCase()}::${(x.email || '').toLowerCase()}`));
              return [
                ...st.exposures.filter(
                  (x) => !seen.has(`${(x.serviceName || '').toLowerCase()}::${(x.email || '').toLowerCase()}`)
                ),
                ...prev,
              ];
            });
          }
          if (Array.isArray(st.missions) && st.missions.length) {
            setMissions((prev) => {
              const seen = new Set(prev.map((x) => (x.title || '').toLowerCase()));
              return [...st.missions.filter((x) => !seen.has((x.title || '').toLowerCase())), ...prev];
            });
          }
        }
      })
      .catch(() => {})
      .finally(() => setBridgeLoaded(true));
  }, []);

  // Sync to localStorage & local CLI bridge file (never touches any remote cloud DB)
  useEffect(() => writeLocal(STORAGE_KEYS.scans, scans), [scans]);
  useEffect(() => writeLocal(STORAGE_KEYS.exposures, exposures), [exposures]);
  useEffect(() => writeLocal(STORAGE_KEYS.oauthApps, oauthApps), [oauthApps]);
  useEffect(() => writeLocal(STORAGE_KEYS.missions, missions), [missions]);

  useEffect(() => {
    if (!bridgeLoaded) return;
    const t = setTimeout(() => {
      fetch('/api/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scans, exposures, oauthApps, missions }),
      }).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [bridgeLoaded, scans, exposures, oauthApps, missions]);

  // Data brokers catalog
  const [brokers, setBrokers] = useState([]);

  // Queue filters & bulk selection
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchFilter, setSearchFilter] = useState('');
  const [selectedQueueIds, setSelectedQueueIds] = useState([]);

  // Modals
  const [modalItem, setModalItem] = useState(null);
  const [bulkModalState, setBulkModalState] = useState(null);
  const [confirmWipe, setConfirmWipe] = useState(false);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3500);
  };

  useEffect(() => {
    fetch('/api/brokers')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.brokers)) setBrokers(data.brokers);
      })
      .catch(() => {});
  }, []);

  const handleWipeLocalData = () => {
    revokeAccessToken();
    Object.values(STORAGE_KEYS).forEach((k) => window.localStorage.removeItem(k));
    fetch('/api/state', { method: 'DELETE' }).catch(() => {});
    setScans([]);
    setExposures([]);
    setOauthApps([]);
    setMissions([]);
    setScanResult(null);
    setSelectedQueueIds([]);
    setConfirmWipe(false);
    notify('All local data and in-memory tokens wiped.');
  };

  const handleScan = async (e) => {
    e?.preventDefault();
    const targetEmail = emailInput.trim().toLowerCase();
    if (!targetEmail) return;
    setScanning(true);
    setScanError('');
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (hibpKey.trim()) headers['x-hibp-api-key'] = hibpKey.trim();

      const resp = await fetch('/api/scan', {
        method: 'POST',
        headers,
        body: JSON.stringify({ email: targetEmail }),
      });
      const rawText = await resp.text();
      let data = null;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        data = null;
      }
      if (!resp.ok || !data) {
        throw new Error(
          data?.error ||
            `Breach lookup could not be reached (HTTP ${resp.status}). Check your network or try again.`
        );
      }
      setScanResult(data);
      setActiveTab('scan');

      setScans((prev) => [
        {
          id: makeId('scan'),
          email: data.email.slice(0, 254),
          breachCount: Number(data.breachCount) || 0,
          riskLevel: String(data.riskLevel || 'low').slice(0, 20),
          source: String(data.source || 'Live Scan').slice(0, 64),
          scannedAt: data.scannedAt || new Date().toISOString(),
        },
        ...prev.slice(0, 19),
      ]);
    } catch (err) {
      setScanError(err.message);
    } finally {
      setScanning(false);
    }
  };

  const handleSaveBreachesToQueue = (itemsToSave, sourceEmail, initialStatus = 'discovered') => {
    const existingKeys = new Set(
      exposures.map((ex) => `${(ex.serviceName || '').toLowerCase()}::${(ex.email || '').toLowerCase()}`)
    );
    const now = new Date();
    const nowIso = now.toISOString();
    const deadlineIso =
      initialStatus === 'requested'
        ? new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()
        : '';

    const toAdd = [];
    for (const item of itemsToSave) {
      const email = (item.email || sourceEmail || emailInput || '').trim().toLowerCase();
      const key = `${item.serviceName.toLowerCase()}::${email}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);

      toAdd.push({
        id: makeId('exp'),
        email: email.slice(0, 254),
        serviceName: String(item.serviceName).slice(0, 120),
        domain: String(item.domain || '').slice(0, 120),
        category: item.category || 'breach',
        breachDate: String(item.breachDate || 'Active').slice(0, 32),
        exposedData: Array.isArray(item.exposedData)
          ? item.exposedData.slice(0, 12).map((s) => String(s).slice(0, 64))
          : [],
        severity: item.severity || 'medium',
        status: initialStatus,
        deleteUrl: String(item.deleteUrl || '').slice(0, 500),
        privacyEmail: String(item.privacyEmail || '').slice(0, 254),
        description: String(item.description || '').slice(0, 1000),
        requestSentAt: initialStatus === 'requested' ? nowIso : '',
        deadlineAt: deadlineIso,
        notes: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    if (toAdd.length > 0) {
      setExposures((prev) => [...toAdd, ...prev]);
    }
    notify(
      toAdd.length > 0
        ? `Added ${toAdd.length} ${toAdd.length === 1 ? 'service' : 'services'} to your local Deletions queue.`
        : 'Already in your Deletions queue.'
    );
    if (initialStatus === 'discovered') {
      setActiveTab('deletions');
      setDeletionsView('queue');
    }
  };

  const handleUpdateExposureStatus = (exposureId, nextStatus, extra = {}) => {
    const now = new Date();
    const nowIso = now.toISOString();
    const defaultDeadline = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    setExposures((prev) =>
      prev.map((item) => {
        if (item.id !== exposureId) return item;
        const timerFields =
          nextStatus === 'requested' && !item.deadlineAt && !extra.deadlineAt
            ? { requestSentAt: nowIso, deadlineAt: defaultDeadline }
            : {};
        return { ...item, status: nextStatus, updatedAt: nowIso, ...timerFields, ...extra };
      })
    );
    if (nextStatus === 'deleted') notify('+80 XP · Marked as deleted');
  };

  const handleDeleteExposure = (exposureId) => {
    setExposures((prev) => prev.filter((item) => item.id !== exposureId));
    setSelectedQueueIds((prev) => prev.filter((id) => id !== exposureId));
    notify('Removed from local queue.');
  };

  const handleAddOAuthApps = (appsList) => {
    const existing = new Set(oauthApps.map((a) => a.appName.toLowerCase()));
    const now = new Date().toISOString();
    const toAdd = [];

    for (const app of appsList) {
      if (existing.has(app.appName.toLowerCase())) continue;
      existing.add(app.appName.toLowerCase());
      toAdd.push({
        id: makeId('oauth'),
        appName: String(app.appName).slice(0, 120),
        domain: String(app.domain || '').slice(0, 120),
        accessLevel: app.accessLevel || 'signin',
        riskFlag: app.riskFlag || 'medium',
        status: app.status || 'active',
        privacyEmail: String(app.privacyEmail || '').slice(0, 254),
        revokeUrl: String(app.revokeUrl || 'https://myaccount.google.com/connections').slice(0, 500),
        notes: String(app.notes || '').slice(0, 500),
        createdAt: now,
        updatedAt: now,
      });
    }
    if (toAdd.length > 0) setOauthApps((prev) => [...toAdd, ...prev]);
    notify(
      toAdd.length > 0
        ? `Added ${toAdd.length} Google ${toAdd.length === 1 ? 'app' : 'apps'} locally.`
        : 'Already in your list.'
    );
  };

  const handleUpdateOAuthApp = (appId, fields) => {
    setOauthApps((prev) =>
      prev.map((a) =>
        a.id === appId ? { ...a, ...fields, updatedAt: new Date().toISOString() } : a
      )
    );
    if (fields.status === 'revoked') notify('+50 XP · OAuth access revoked');
    if (fields.status === 'deleted') notify('+75 XP · App account deleted');
  };

  const handleDeleteOAuthApp = (appId) => {
    setOauthApps((prev) => prev.filter((a) => a.id !== appId));
  };

  const handleAddMissions = (list) => {
    const existing = new Set(missions.map((m) => m.title.toLowerCase()));
    const now = new Date().toISOString();
    const toAdd = [];

    for (const m of list) {
      const title = String(m.title || '').trim().slice(0, 200);
      if (!title || existing.has(title.toLowerCase())) continue;
      existing.add(title.toLowerCase());
      toAdd.push({
        id: makeId('mis'),
        title,
        category: m.category || 'delete_data',
        severity: m.severity || 'high',
        xp: Math.max(10, Math.min(500, Number(m.xp) || 75)),
        completed: false,
        actionUrl: String(m.actionUrl || '').startsWith('https://')
          ? String(m.actionUrl).slice(0, 500)
          : '',
        targetService: String(m.targetService || '').slice(0, 120),
        completedAt: '',
        createdAt: now,
        updatedAt: now,
      });
    }
    if (toAdd.length > 0) setMissions((prev) => [...toAdd, ...prev]);
    notify(
      toAdd.length > 0
        ? `Added ${toAdd.length} critical ${toAdd.length === 1 ? 'task' : 'tasks'} locally.`
        : 'Already on your checklist.'
    );
  };

  const handleToggleMission = (mission) => {
    const nextDone = !mission.completed;
    const now = new Date().toISOString();
    setMissions((prev) =>
      prev.map((m) =>
        m.id === mission.id
          ? { ...m, completed: nextDone, completedAt: nextDone ? now : '', updatedAt: now }
          : m
      )
    );
    if (nextDone) notify(`+${mission.xp} XP · Task completed`);
  };

  const handleDeleteMission = (missionId) => {
    setMissions((prev) => prev.filter((m) => m.id !== missionId));
  };

  const handleMarkRequestSent = (item, updatedRecipient) => {
    const now = new Date();
    const deadline = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    if (item._kind === 'exposure' && item.id) {
      handleUpdateExposureStatus(item.id, 'requested', {
        privacyEmail: (updatedRecipient || item.privacyEmail || '').slice(0, 254),
        requestSentAt: now.toISOString(),
        deadlineAt: deadline.toISOString(),
      });
      notify(`+40 XP · 30-day timer started for ${item.serviceName}`);
    } else if (item._kind === 'oauth' && item.id) {
      handleUpdateOAuthApp(item.id, {
        status: 'deletion_requested',
        privacyEmail: (updatedRecipient || item.privacyEmail || '').slice(0, 254),
      });
      notify(`+50 XP · Deletion sent to ${item.appName}`);
    } else {
      handleSaveBreachesToQueue(
        [{ ...item, privacyEmail: updatedRecipient || item.privacyEmail || '' }],
        item.email || scanResult?.email || emailInput,
        'requested'
      );
      notify(`+40 XP · Saved locally and started 30-day timer for ${item.serviceName}`);
    }
    setModalItem(null);
  };

  const handleBulkMarkSent = (items) => {
    const now = new Date();
    const deadline = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const kind = bulkModalState?.kind || 'exposure';

    for (const item of items) {
      if (!item.id) continue;
      if (kind === 'oauth') {
        handleUpdateOAuthApp(item.id, { status: 'deletion_requested' });
      } else {
        handleUpdateExposureStatus(item.id, 'requested', {
          requestSentAt: now.toISOString(),
          deadlineAt: deadline.toISOString(),
        });
      }
    }

    setSelectedQueueIds([]);
    setBulkModalState(null);
    notify(`+${items.length * 40} XP · Started 30-day timers on ${items.length} requests`);
  };

  const gamification = useMemo(
    () => computeGamification({ missions, exposures, oauthApps }),
    [missions, exposures, oauthApps]
  );

  const filteredExposures = useMemo(() => {
    return exposures.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (searchFilter.trim()) {
        const q = searchFilter.toLowerCase();
        const hay = `${item.serviceName} ${item.domain} ${item.email} ${(item.exposedData || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [exposures, statusFilter, searchFilter]);

  const selectedQueueItems = useMemo(
    () => exposures.filter((e) => selectedQueueIds.includes(e.id)),
    [exposures, selectedQueueIds]
  );

  const toggleQueueSelect = (id) => {
    setSelectedQueueIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#141413]">
      {/* Minimal Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#E5E4DF] bg-[#F7F6F2]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <img
              src="/favicon.svg"
              alt="Disappear logo"
              className="h-8 w-8 rounded-lg shadow-2xs"
            />
            <span className="text-base font-extrabold tracking-tight text-[#141413]">Disappear</span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1 text-[11px] font-semibold text-[#166534]">
              <HardDrive className="h-3.5 w-3.5" />
              100% Local · Zero Server Storage
            </span>
            <button
              type="button"
              onClick={() => setConfirmWipe(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D6D3D1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#57564F] transition hover:text-[#B91C1C]"
              title="Wipe all local browser data"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Wipe local</span>
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Search Hero */}
      <section className="border-b border-[#E5E4DF] bg-white pb-8 pt-8">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#141413] sm:text-3xl">
              Throw an invisibility cloak over your digital footprint.
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#57564F]">
              Connect directly to Gmail from your browser to unsubscribe and send data deletion
              requests, scan email breaches, and audit reused passwords. Nothing is ever saved on
              our servers.
            </p>
          </div>

          <form onSubmit={handleScan} className="mt-5 max-w-2xl">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A8880]" />
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="Enter an email address to check for breaches"
                  className="w-full rounded-xl border border-[#D6D3D1] bg-[#FAF9F6] py-2.5 pl-10 pr-4 text-sm text-[#141413] placeholder:text-[#8A8880] focus:border-[#141413] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={scanning}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#141413] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#292826] disabled:opacity-50"
              >
                {scanning ? 'Checking breaches…' : 'Check this email'}
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#57564F]">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1 hover:text-[#141413]"
              >
                {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                Add Have I Been Pwned key (optional)
              </button>

              {scans.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <History className="h-3.5 w-3.5 text-[#8A8880]" />
                  {scans.slice(0, 3).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setEmailInput(s.email)}
                      className="rounded-md bg-[#F7F6F2] px-2 py-0.5 font-mono text-[11px] text-[#141413] hover:bg-[#EEEDE8]"
                    >
                      {s.email} ({s.breachCount})
                    </button>
                  ))}
                </div>
              )}
            </div>

            {showAdvanced && (
              <div className="mt-3 rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-3">
                <label className="block text-xs font-medium text-[#57564F]">
                  HIBP v3 API key (used only for this check, never saved)
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  value={hibpKey}
                  onChange={(e) => setHibpKey(e.target.value)}
                  placeholder="Paste API key"
                  style={{ WebkitTextSecurity: 'disc' }}
                  className="mt-1.5 w-full rounded-lg border border-[#D6D3D1] bg-white px-3 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
                />
              </div>
            )}
          </form>

          {scanError && (
            <div className="mt-4 flex max-w-2xl items-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{scanError}</span>
            </div>
          )}
        </div>
      </section>

      {/* Main Workspace */}
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        {/* Compact Gamified Progress Rail */}
        <div className="mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-[#E5E4DF] bg-white px-5 py-4 shadow-2xs sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F7F6F2] font-mono text-sm font-bold text-[#141413] ring-1 ring-[#E5E4DF] tabular-nums">
              {gamification.shieldScore}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[#141413]">
                  Level {gamification.currentRank.level} · {gamification.currentRank.name}
                </span>
                <span className="tabular-nums font-mono text-xs font-medium text-[#15803D]">
                  {gamification.totalXp} XP
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-2.5">
                <div className="h-1.5 w-36 overflow-hidden rounded-full bg-[#EEEDE8] sm:w-48">
                  <div
                    className="h-full rounded-full bg-[#15803D] transition-all duration-500"
                    style={{ width: `${Math.max(5, gamification.progressPct)}%` }}
                  />
                </div>
                <span className="text-[11px] text-[#57564F]">
                  {gamification.nextRank
                    ? `${gamification.nextRank.minXp - gamification.totalXp} XP to ${gamification.nextRank.name}`
                    : 'Max rank'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#57564F] tabular-nums">
            <div>
              <span className="font-bold text-[#141413]">{gamification.openMissions}</span> open
              tasks
            </div>
            <div className="h-3.5 w-px bg-[#E5E4DF]" />
            <div>
              <span className="font-bold text-[#141413]">
                {exposures.filter((e) => e.status === 'requested').length}
              </span>{' '}
              sent
            </div>
            <div className="h-3.5 w-px bg-[#E5E4DF]" />
            <div>
              <span className="font-bold text-[#15803D]">
                {exposures.filter((e) => e.status === 'deleted').length}
              </span>{' '}
              deleted
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="mb-6 flex flex-wrap gap-1.5 border-b border-[#E5E4DF] pb-3" aria-label="Workspace sections">
          {[
            {
              id: 'gmail',
              label: 'Gmail Cleanup',
              icon: Mail,
              count: null,
            },
            {
              id: 'checklist',
              label: 'Checklist',
              icon: ListChecks,
              count: gamification.openMissions > 0 ? gamification.openMissions : null,
            },
            {
              id: 'scan',
              label: 'Breaches',
              icon: Search,
              count: scanResult ? scanResult.breachCount : null,
            },
            {
              id: 'deletions',
              label: 'Deletions',
              icon: Trash2,
              count: exposures.length > 0 ? exposures.length : null,
            },
            {
              id: 'passwords',
              label: 'Passwords',
              icon: Lock,
              count: null,
            },
            {
              id: 'pii_oauth',
              label: 'PII & Google Apps',
              icon: KeyRound,
              count: oauthApps.length > 0 ? oauthApps.length : null,
            },
            {
              id: 'mentions',
              label: 'Web & Google De-Index',
              icon: Globe,
              count: null,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                  active
                    ? 'bg-[#141413] text-white'
                    : 'text-[#57564F] hover:bg-[#EEEDE8] hover:text-[#141413]'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
                {tab.count !== null && (
                  <span
                    className={`tabular-nums rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      active ? 'bg-white/15 text-white' : 'bg-[#E5E4DF] text-[#141413]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* TAB 0: DIRECT GMAIL UNSUBSCRIBE & DELETION */}
        {activeTab === 'gmail' && (
          <GmailCleanupPanel
            onTrackDeletions={(targets, fromEmail) =>
              handleSaveBreachesToQueue(
                targets.map((t) => ({
                  serviceName: t.serviceName,
                  domain: t.domain,
                  category: 'breach',
                  severity: 'medium',
                  deleteUrl: t.deleteUrl,
                  privacyEmail: t.privacyEmail,
                  exposedData: ['Email account / mailing list'],
                  description: `Deletion request sent directly via Gmail (${t.domain}).`,
                })),
                fromEmail,
                'requested'
              )
            }
            onNotify={notify}
          />
        )}

        {/* TAB 1: GAMIFIED CRITICAL CHECKLIST */}
        {activeTab === 'checklist' && (
          <MissionsPanel
            user={{ email: emailInput || 'Local Browser' }}
            missions={missions}
            exposures={exposures}
            oauthApps={oauthApps}
            scanResult={scanResult}
            gamification={gamification}
            onAddMissions={handleAddMissions}
            onToggleMission={handleToggleMission}
            onDeleteMission={handleDeleteMission}
          />
        )}

        {/* TAB 2: BREACH SCAN RESULTS */}
        {activeTab === 'scan' && (
          <div>
            {!scanResult ? (
              <div className="rounded-2xl border border-dashed border-[#D6D3D1] bg-white px-6 py-14 text-center">
                <Search className="mx-auto h-9 w-9 text-[#8A8880]" />
                <h2 className="mt-3 text-base font-bold text-[#141413]">
                  Check an email address above
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-[#57564F]">
                  We check public breach records, match direct deletion pages and privacy contacts,
                  and let you send removal requests in bulk.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5E4DF] bg-white p-5 shadow-2xs sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-[#141413]">
                        {scanResult.email}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase ${
                          SEVERITY_PILLS[scanResult.riskLevel] || SEVERITY_PILLS.low
                        }`}
                      >
                        {scanResult.riskLevel} risk
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-[#57564F]">
                      {scanResult.breachCount === 0
                        ? 'No public breaches found for this email. Check Gmail Cleanup, Passwords, and PII & Google Apps next.'
                        : `Found ${scanResult.breachCount} ${
                            scanResult.breachCount === 1 ? 'breach' : 'breaches'
                          }. Save them to your local Deletions queue to send requests in bulk.`}
                    </p>
                  </div>

                  {scanResult.breaches.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveBreachesToQueue(scanResult.breaches, scanResult.email)
                      }
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#141413] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#292826]"
                    >
                      <Plus className="h-4 w-4" />
                      Add all to Deletions queue
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                  {scanResult.breaches.map((b) => (
                    <div
                      key={b.serviceName}
                      className="flex flex-col justify-between rounded-2xl border border-[#E5E4DF] bg-white p-5 shadow-2xs"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-bold text-[#141413]">{b.serviceName}</h3>
                            <p className="text-xs text-[#57564F]">
                              {b.domain || 'Web service'} · {b.breachDate}
                            </p>
                          </div>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase ${
                              SEVERITY_PILLS[b.severity] || SEVERITY_PILLS.medium
                            }`}
                          >
                            {b.severity}
                          </span>
                        </div>

                        {b.exposedData?.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {b.exposedData.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-md bg-[#F7F6F2] px-2 py-0.5 text-[11px] font-medium text-[#57564F]"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#EEEDE8] pt-3.5">
                        <button
                          type="button"
                          onClick={() =>
                            setModalItem({ ...b, email: scanResult.email, _kind: 'preview' })
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#292826]"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          Delete data
                        </button>
                        {b.deleteUrl && (
                          <a
                            href={b.deleteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D6D3D1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F7F6F2]"
                          >
                            Removal page
                            <ExternalLink className="h-3 w-3 text-[#57564F]" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: DELETIONS QUEUE + DATA BROKERS */}
        {activeTab === 'deletions' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl border border-[#E5E4DF] bg-white p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setDeletionsView('queue')}
                  className={`rounded-lg px-3.5 py-1.5 transition ${
                    deletionsView === 'queue'
                      ? 'bg-[#141413] text-white'
                      : 'text-[#57564F] hover:text-[#141413]'
                  }`}
                >
                  My Removal Queue ({exposures.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDeletionsView('brokers')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${
                    deletionsView === 'brokers'
                      ? 'bg-[#141413] text-white'
                      : 'text-[#57564F] hover:text-[#141413]'
                  }`}
                >
                  <Database className="h-3.5 w-3.5" />
                  Data Brokers ({brokers.length})
                </button>
              </div>

              {deletionsView === 'queue' && (
                <input
                  type="search"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Filter by site or email…"
                  className="w-full rounded-xl border border-[#D6D3D1] bg-white px-3.5 py-2 text-xs text-[#141413] focus:border-[#141413] focus:outline-none sm:w-60"
                />
              )}
            </div>

            {deletionsView === 'queue' ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { id: 'all', label: 'All' },
                      { id: 'discovered', label: 'Needs action' },
                      { id: 'requested', label: 'Sent' },
                      { id: 'deleted', label: 'Deleted' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setStatusFilter(f.id)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                          statusFilter === f.id
                            ? 'bg-[#141413] text-white'
                            : 'border border-[#E5E4DF] bg-white text-[#57564F] hover:text-[#141413]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {filteredExposures.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedQueueIds(
                            filteredExposures
                              .filter((e) => e.status === 'discovered')
                              .map((e) => e.id)
                          )
                        }
                        className="rounded-lg border border-[#D6D3D1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#FAF9F6]"
                      >
                        Select pending
                      </button>
                      <button
                        type="button"
                        disabled={selectedQueueItems.length === 0}
                        onClick={() =>
                          setBulkModalState({ items: selectedQueueItems, kind: 'exposure' })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#292826] disabled:opacity-40"
                      >
                        <Layers className="h-3.5 w-3.5" />
                        Send {selectedQueueItems.length || ''} deletion requests
                      </button>
                    </div>
                  )}
                </div>

                {filteredExposures.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#D6D3D1] bg-white px-6 py-12 text-center">
                    <CheckCircle2 className="mx-auto h-9 w-9 text-[#15803D]" />
                    <p className="mt-2 text-sm font-semibold text-[#141413]">
                      Nothing waiting in this view
                    </p>
                    <p className="mt-1 text-xs text-[#57564F]">
                      Scan your email, connect Gmail, or add Data Brokers to start tracking
                      deletions locally.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#EEEDE8] overflow-hidden rounded-2xl border border-[#E5E4DF] bg-white shadow-2xs">
                    {filteredExposures.map((item) => {
                      const daysLeft =
                        item.status === 'requested' ? daysRemaining(item.deadlineAt) : null;
                      return (
                        <div
                          key={item.id}
                          className="flex flex-col justify-between gap-3 px-5 py-4 lg:flex-row lg:items-center"
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <input
                              type="checkbox"
                              checked={selectedQueueIds.includes(item.id)}
                              onChange={() => toggleQueueSelect(item.id)}
                              className="mt-1 h-4 w-4 rounded border-[#D6D3D1] accent-[#141413]"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-[#141413]">
                                  {item.serviceName}
                                </span>
                                <span
                                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                    STATUS_PILLS[item.status] || STATUS_PILLS.discovered
                                  }`}
                                >
                                  {STATUS_LABELS[item.status] || item.status}
                                </span>
                                {daysLeft !== null && (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-[#FFFBEB] px-2 py-0.5 font-mono text-[11px] font-medium text-[#B45309] tabular-nums">
                                    <Clock className="h-3 w-3" />
                                    {daysLeft <= 0 ? 'Follow up due' : `${daysLeft}d left`}
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-xs text-[#57564F]">
                                {item.email}
                                {item.privacyEmail ? ` · Privacy team: ${item.privacyEmail}` : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={item.status}
                              onChange={(e) => handleUpdateExposureStatus(item.id, e.target.value)}
                              className="rounded-lg border border-[#D6D3D1] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-medium text-[#141413] focus:border-[#141413] focus:outline-none"
                            >
                              <option value="discovered">Needs action</option>
                              <option value="requested">Request sent</option>
                              <option value="deleted">Deleted</option>
                              <option value="dismissed">Dismissed</option>
                            </select>

                            <button
                              type="button"
                              onClick={() => setModalItem({ ...item, _kind: 'exposure' })}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#292826]"
                            >
                              <Mail className="h-3.5 w-3.5" />
                              Send request
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteExposure(item.id)}
                              className="rounded-lg p-1.5 text-[#A8A69E] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                              aria-label="Remove item"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E5E4DF] bg-white p-5 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="text-base font-bold text-[#141413]">
                      Major people-search &amp; data brokers
                    </h2>
                    <p className="mt-0.5 text-xs text-[#57564F]">
                      Add all {brokers.length} brokers to your local queue so you can send removal
                      requests in one batch.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={brokers.length === 0}
                    onClick={() =>
                      handleSaveBreachesToQueue(brokers, emailInput.trim() || 'you@gmail.com')
                    }
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#141413] px-4 py-2 text-xs font-semibold text-white hover:bg-[#292826] disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" />
                    Add all {brokers.length} brokers
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
                  {brokers.map((broker) => {
                    const alreadyInQueue = exposures.some(
                      (e) => e.serviceName.toLowerCase() === broker.serviceName.toLowerCase()
                    );
                    return (
                      <div
                        key={broker.id}
                        className="flex flex-col justify-between rounded-2xl border border-[#E5E4DF] bg-white p-5 shadow-2xs"
                      >
                        <div>
                          <h3 className="font-bold text-[#141413]">{broker.serviceName}</h3>
                          <p className="text-xs text-[#57564F]">{broker.domain}</p>
                          <p className="mt-2 text-xs leading-relaxed text-[#57564F]">
                            {broker.description}
                          </p>
                        </div>
                        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#EEEDE8] pt-3">
                          <a
                            href={broker.deleteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#141413] underline decoration-[#D6D3D1] underline-offset-2 hover:decoration-[#141413]"
                          >
                            Opt-out page
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          <button
                            type="button"
                            disabled={alreadyInQueue}
                            onClick={() =>
                              handleSaveBreachesToQueue(
                                [broker],
                                emailInput.trim() || 'you@gmail.com'
                              )
                            }
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                              alreadyInQueue
                                ? 'bg-[#F0FDF4] text-[#15803D]'
                                : 'bg-[#141413] text-white hover:bg-[#292826]'
                            }`}
                          >
                            {alreadyInQueue ? 'In queue' : 'Add to queue'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: PASSWORDS */}
        {activeTab === 'passwords' && (
          <PasswordAuditPanel
            defaultEmail={emailInput || ''}
            onAddSitesToQueue={handleSaveBreachesToQueue}
          />
        )}

        {/* TAB 6: WEB MENTIONS & GOOGLE DE-INDEX */}
        {activeTab === 'mentions' && (
          <WebMentionsPanel defaultEmail={emailInput || scanResult?.email || ''} />
        )}

        {/* TAB 5: PII & UNUSED GOOGLE APPS */}
        {activeTab === 'pii_oauth' && (
          <div className="space-y-5">
            <div className="inline-flex rounded-xl border border-[#E5E4DF] bg-white p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPiiOauthView('oauth')}
                className={`rounded-lg px-3.5 py-1.5 transition ${
                  piiOauthView === 'oauth'
                    ? 'bg-[#141413] text-white'
                    : 'text-[#57564F] hover:text-[#141413]'
                }`}
              >
                Unused Google OAuth Apps ({oauthApps.length})
              </button>
              <button
                type="button"
                onClick={() => setPiiOauthView('pii')}
                className={`rounded-lg px-3.5 py-1.5 transition ${
                  piiOauthView === 'pii'
                    ? 'bg-[#141413] text-white'
                    : 'text-[#57564F] hover:text-[#141413]'
                }`}
              >
                Public PII Radar
              </button>
            </div>

            {piiOauthView === 'oauth' ? (
              <OAuthAuditPanel
                user={{ email: 'Local browser only' }}
                oauthApps={oauthApps}
                onAddApps={handleAddOAuthApps}
                onUpdateApp={handleUpdateOAuthApp}
                onDeleteApp={handleDeleteOAuthApp}
                onOpenDeletionModal={(app) => setModalItem({ ...app, _kind: 'oauth' })}
                onOpenBulkDeletion={(apps) => setBulkModalState({ items: apps, kind: 'oauth' })}
              />
            ) : (
              <PiiRadarPanel
                defaultEmail={emailInput || ''}
                defaultName=""
                exposures={exposures}
                scanResult={scanResult}
                onAddBrokerToQueue={handleSaveBreachesToQueue}
              />
            )}
          </div>
        )}
      </main>

      {/* Confirm Wipe Local Data Dialog (with Hold-to-Wipe 2s interaction) */}
      {confirmWipe && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E5E4DF] bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-[#141413]">Wipe all local browser data?</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#57564F]">
              This immediately clears your local scan history, removal queue, checklist progress,
              OAuth list, and revokes any in-memory Gmail token. Nothing is stored on any server, so
              this cannot be undone.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmWipe(false)}
                className="rounded-xl border border-[#D6D3D1] bg-white px-4 py-2 text-xs font-semibold text-[#57564F]"
              >
                Cancel
              </button>
              <HoldToWipeButton onComplete={handleWipeLocalData} />
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-[#141413] px-4 py-3 text-xs font-semibold text-white shadow-xl"
        >
          <Trophy className="h-3.5 w-3.5 text-[#FBBF24]" />
          {toast}
        </div>
      )}

      {/* Single Deletion Request Modal */}
      {modalItem && (
        <DeletionModal
          item={modalItem}
          defaultEmail={emailInput || ''}
          defaultName=""
          onClose={() => setModalItem(null)}
          onMarkSent={handleMarkRequestSent}
        />
      )}

      {/* Bulk Deletion Request Modal */}
      {bulkModalState && (
        <BulkDeletionModal
          items={bulkModalState.items}
          defaultEmail={emailInput || ''}
          defaultName=""
          onClose={() => setBulkModalState(null)}
          onMarkAllSent={handleBulkMarkSent}
        />
      )}
    </div>
  );
}
