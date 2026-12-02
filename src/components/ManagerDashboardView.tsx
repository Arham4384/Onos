import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  Edit3,
  ExternalLink,
  Image as ImageIcon,
  LogOut,
  MessageCircle,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UserPlus,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  EntryType,
  ManagerDashboardData,
  ManagerDbEvent,
  ManagerRecentRow,
  WhatsAppGroupConfig,
  WhatsAppTargetMode,
} from '../types';
import {
  downloadBlob,
  exportManagerCsv,
  exportManagerEntriesCsv,
  norm,
  openWhatsAppGroupInvite,
} from '../utils/helpers';
import { ConfirmDialog } from './ConfirmDialog';

interface ManagerDashboardViewProps {
  authToken: string;
  currentUser: AuthUser;
  onWhatsAppGroupSynced?: (config: WhatsAppGroupConfig | null) => void;
  onShareTeamSummaryWA?: (text: string) => void;
  onSignOut: () => void;
  onNotify: (text: string) => void;
}

type ManagerSubTab = 'overview' | 'records' | 'stream';
type RecordTypeFilter = 'ALL' | 'Visit' | 'Call' | 'Follow-up';
type WsStatus = 'connecting' | 'connected' | 'reconnecting';

export function ManagerDashboardView({
  authToken,
  currentUser,
  onWhatsAppGroupSynced,
  onShareTeamSummaryWA,
  onSignOut,
  onNotify,
}: ManagerDashboardViewProps) {
  const [data, setData] = useState<ManagerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<ManagerSubTab>('overview');

  // Real-time WebSocket state
  const [wsStatus, setWsStatus] = useState<WsStatus>('connecting');
  const [lastLiveAt, setLastLiveAt] = useState<string | null>(null);
  const [liveEvents, setLiveEvents] = useState<ManagerDbEvent[]>([]);
  const notifyRef = useRef(onNotify);
  notifyRef.current = onNotify;

  // Filters for records database
  const [selectedRepFilter, setSelectedRepFilter] = useState<string>('ALL');
  const [recordTypeFilter, setRecordTypeFilter] = useState<RecordTypeFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Inline create account form (Medical Rep or Manager)
  const [showCreateRep, setShowCreateRep] = useState(false);
  const [createAccountRole, setCreateAccountRole] = useState<'rep' | 'manager'>('rep');
  const [newRepName, setNewRepName] = useState('');
  const [newRepEmail, setNewRepEmail] = useState('');
  const [newRepTerritory, setNewRepTerritory] = useState('Gujranwala');
  const [newRepPassword, setNewRepPassword] = useState('');
  const [creatingRep, setCreatingRep] = useState(false);

  // WhatsApp Group connection state
  const [showWaPanel, setShowWaPanel] = useState(false);
  const [waGroupName, setWaGroupName] = useState('');
  const [waInviteUrl, setWaInviteUrl] = useState('');
  const [waDefaultTarget, setWaDefaultTarget] = useState<WhatsAppTargetMode>('group');
  const [waWebhookUrl, setWaWebhookUrl] = useState('');
  const [clearWaWebhook, setClearWaWebhook] = useState(false);
  const [savingWaGroup, setSavingWaGroup] = useState(false);

  // Inline rep target / territory editing
  const [editingTargetRepId, setEditingTargetRepId] = useState<string | null>(null);
  const [editVisitsTarget, setEditVisitsTarget] = useState('9');
  const [editCallsTarget, setEditCallsTarget] = useState('2');
  const [editRepTerritory, setEditRepTerritory] = useState('');

  // Entry editor modal & photo preview modal
  const [editingEntry, setEditingEntry] = useState<ManagerRecentRow | null>(null);
  const [editDoctor, setEditDoctor] = useState('');
  const [editClinic, setEditClinic] = useState('');
  const [editType, setEditType] = useState<EntryType>('Visit');
  const [editFollowUp, setEditFollowUp] = useState(false);
  const [editNotes, setEditNotes] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<{ doctor: string; photo: string } | null>(null);

  // Confirm delete dialog
  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const loadManagerData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/manager', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `Server returned status ${res.status}`);
      }
      const json = (await res.json()) as ManagerDashboardData;
      setData(json);
      if (json.whatsapp_group !== undefined) {
        onWhatsAppGroupSynced?.(json.whatsapp_group ?? null);
      }
      setLastLiveAt(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load manager data');
    } finally {
      setLoading(false);
    }
  }, [authToken, onWhatsAppGroupSynced]);

  useEffect(() => {
    void loadManagerData();
  }, [loadManagerData]);

  // Real-time WebSocket subscription to /ws/manager
  useEffect(() => {
    let active = true;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (!active) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/manager`;
      setWsStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      socket = new WebSocket(wsUrl);

      socket.onopen = () => {
        if (!active || !socket) return;
        socket.send(JSON.stringify({ type: 'auth', token: authToken }));
        pingTimer = window.setInterval(() => {
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      socket.onmessage = (event) => {
        if (!active) return;
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            event?: string;
            summary?: string;
            timestamp?: string;
            data?: ManagerDashboardData;
            error?: string;
          };

          if (msg.type === 'auth:error') {
            setError(msg.error || 'Manager session expired.');
            return;
          }

          if ((msg.type === 'db:snapshot' || msg.type === 'db:update') && msg.data) {
            attempt = 0;
            setWsStatus('connected');
            setLoading(false);
            setData(msg.data);
            if (msg.data.whatsapp_group !== undefined) {
              onWhatsAppGroupSynced?.(msg.data.whatsapp_group ?? null);
            }
            const ts = msg.timestamp || new Date().toISOString();
            setLastLiveAt(ts);

            const dbEvt: ManagerDbEvent = {
              id: `${ts}-${Math.random().toString(36).slice(2, 7)}`,
              event: msg.event || msg.type,
              summary: msg.summary || 'Database updated',
              timestamp: ts,
            };
            setLiveEvents((prev) => [dbEvt, ...prev].slice(0, 40));

            if (msg.type === 'db:update' && msg.summary) {
              notifyRef.current(`Live DB: ${msg.summary}`);
            }
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };

      socket.onclose = (evt) => {
        if (pingTimer) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!active || evt.code === 4001) return;
        setWsStatus('reconnecting');
        const delay = Math.min(8000, 1000 * Math.pow(2, attempt));
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        // Closed handler triggers reconnect cleanly
      };
    };

    connect();

    return () => {
      active = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      if (socket && socket.readyState <= WebSocket.OPEN) {
        socket.close();
      }
    };
  }, [authToken, onWhatsAppGroupSynced]);

  const openWaConfigPanel = () => {
    const existing = data?.whatsapp_group;
    setWaGroupName(existing?.group_name || 'ONOS Field Team Group');
    setWaInviteUrl(existing?.invite_url || '');
    setWaDefaultTarget(existing?.default_target || 'group');
    setWaWebhookUrl('');
    setClearWaWebhook(false);
    setShowWaPanel((prev) => !prev);
  };

  const handleSaveWaGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWaGroup(true);
    try {
      const res = await fetch('/api/manager/whatsapp-group', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          group_name: waGroupName,
          invite_url: waInviteUrl,
          default_target: waDefaultTarget,
          webhook_url: waWebhookUrl.trim() || undefined,
          clear_webhook: clearWaWebhook,
        }),
      });
      const body = (await res.json()) as { error?: string; whatsapp_group?: WhatsAppGroupConfig };
      if (!res.ok || !body.whatsapp_group) {
        onNotify(body.error || 'Could not connect WhatsApp group.');
        return;
      }
      onWhatsAppGroupSynced?.(body.whatsapp_group);
      setShowWaPanel(false);
      onNotify(`Connected WhatsApp group: ${body.whatsapp_group.group_name}`);
    } catch {
      onNotify('Failed to reach server.');
    } finally {
      setSavingWaGroup(false);
    }
  };

  const handleDisconnectWaGroup = async () => {
    setSavingWaGroup(true);
    try {
      const res = await fetch('/api/manager/whatsapp-group', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        onNotify('Could not disconnect WhatsApp group.');
        return;
      }
      onWhatsAppGroupSynced?.(null);
      setShowWaPanel(false);
      onNotify('WhatsApp group disconnected.');
    } catch {
      onNotify('Failed to reach server.');
    } finally {
      setSavingWaGroup(false);
    }
  };

  const handleShareTeamSnapshotToWa = () => {
    if (!data || !onShareTeamSummaryWA) return;
    const lines = data.reps.slice(0, 12).map(
      (r) => `• ${r.rep_name || r.rep_id} (${r.territory || '—'}): ${r.visits}V / ${r.calls}C`
    );
    const report = `*ONOS BY MIRIK LIFE SCIENCES – Team 7d Summary*\nActive Reps: ${totals.activeReps}/${data.reps.length} | Visits: ${totals.visits} | Follow-ups: ${totals.followUps}\n\n${lines.join('\n') || 'No synced rep visits yet.'}`;
    onShareTeamSummaryWA(report);
  };

  const handleExportSummary = () => {
    if (!data) {
      onNotify('Load manager data before exporting.');
      return;
    }
    exportManagerCsv(data);
    onNotify('Exported manager summary CSV.');
  };

  const handleExportJsonDb = async () => {
    try {
      const res = await fetch('/api/manager/db/export', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        onNotify('Could not export database JSON.');
        return;
      }
      const blob = await res.blob();
      downloadBlob(blob, `onos-database-${new Date().toISOString().slice(0, 10)}.json`);
      onNotify('Downloaded live JSON database snapshot.');
    } catch {
      onNotify('Failed to download database JSON.');
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingRep(true);
    try {
      const endpoint = createAccountRole === 'manager' ? '/api/manager/managers' : '/api/manager/reps';
      const payload =
        createAccountRole === 'manager'
          ? { name: newRepName, email: newRepEmail, password: newRepPassword }
          : { name: newRepName, email: newRepEmail, territory: newRepTerritory, password: newRepPassword };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotify(body.error || 'Could not create account.');
        return;
      }
      setNewRepName('');
      setNewRepEmail('');
      setNewRepPassword('');
      setShowCreateRep(false);
      onNotify(createAccountRole === 'manager' ? 'Manager account created.' : 'Medical Rep account created.');
    } catch {
      onNotify('Failed to reach server.');
    } finally {
      setCreatingRep(false);
    }
  };

  const handleSaveTargetAndTerritory = async (repId: string, repName: string) => {
    try {
      const targetRes = await fetch('/api/manager/targets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          rep_id: repId,
          rep_name: repName,
          visits_target: Math.max(0, Number(editVisitsTarget) || 0),
          calls_target: Math.max(0, Number(editCallsTarget) || 0),
        }),
      });
      if (!targetRes.ok) {
        onNotify('Could not update target.');
        return;
      }

      if (editRepTerritory.trim()) {
        await fetch(`/api/manager/reps/${encodeURIComponent(repId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ territory: editRepTerritory.trim() }),
        });
      }

      setEditingTargetRepId(null);
      onNotify(`Saved targets for ${repName}.`);
    } catch {
      onNotify('Failed to update rep target.');
    }
  };

  const openEditEntry = (row: ManagerRecentRow) => {
    setEditingEntry(row);
    setEditDoctor(row.doctor);
    setEditClinic(row.clinic);
    setEditType(row.type);
    setEditFollowUp(row.follow_up);
    setEditNotes(row.notes ?? '');
  };

  const handleSaveEntryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    setSavingEntry(true);
    try {
      const res = await fetch(
        `/api/manager/entries/${encodeURIComponent(editingEntry.rep_id)}/${encodeURIComponent(editingEntry.id)}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            doctor: editDoctor,
            clinic: editClinic,
            type: editType,
            follow_up: editFollowUp,
            notes: editNotes,
          }),
        }
      );
      if (!res.ok) {
        onNotify('Unable to update database record.');
        return;
      }
      setEditingEntry(null);
      onNotify('Database record updated.');
    } catch {
      onNotify('Failed to save record update.');
    } finally {
      setSavingEntry(false);
    }
  };

  const requestDeleteEntry = (row: ManagerRecentRow) => {
    setConfirmDelete({
      title: 'Delete visit record from database',
      message: `Permanently delete ${row.rep_name || row.rep_id}'s ${row.type.toLowerCase()} record for ${row.doctor}?`,
      onConfirm: async () => {
        const res = await fetch(
          `/api/manager/entries/${encodeURIComponent(row.rep_id)}/${encodeURIComponent(row.id)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${authToken}` },
          }
        );
        setConfirmDelete(null);
        if (!res.ok) {
          onNotify('Could not delete record.');
          return;
        }
        onNotify('Record deleted from database.');
      },
    });
  };

  const requestDeleteRep = (repId: string, repName: string) => {
    setConfirmDelete({
      title: 'Remove medical rep account',
      message: `Remove ${repName} and all of their synced database records? This cannot be undone.`,
      onConfirm: async () => {
        const res = await fetch(`/api/manager/reps/${encodeURIComponent(repId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        setConfirmDelete(null);
        if (!res.ok) {
          onNotify('Could not remove rep account.');
          return;
        }
        onNotify(`Removed ${repName}.`);
      },
    });
  };

  const totals = useMemo(() => {
    if (!data) return { activeReps: 0, interactions: 0, allTime: 0, visits: 0, followUps: 0 };
    return data.reps.reduce(
      (acc, r) => ({
        activeReps: acc.activeReps + (r.total > 0 ? 1 : 0),
        interactions: acc.interactions + r.total,
        allTime: acc.allTime + (r.all_time ?? r.total),
        visits: acc.visits + r.visits,
        followUps: acc.followUps + r.follow_ups,
      }),
      { activeReps: 0, interactions: 0, allTime: 0, visits: 0, followUps: 0 }
    );
  }, [data]);

  const targetByRepId = useMemo(() => {
    const map = new Map<string, { visits: number; calls: number }>();
    for (const t of data?.targets ?? []) {
      map.set(t.rep_id, { visits: t.visits_target, calls: t.calls_target });
    }
    return map;
  }, [data]);

  const filteredRecent = useMemo(() => {
    if (!data) return [];
    return data.recent.filter((row) => {
      if (selectedRepFilter !== 'ALL' && row.rep_id !== selectedRepFilter) return false;
      if (recordTypeFilter === 'Visit' && row.type !== 'Visit') return false;
      if (recordTypeFilter === 'Call' && row.type !== 'Call') return false;
      if (recordTypeFilter === 'Follow-up' && !row.follow_up) return false;
      if (searchQuery.trim()) {
        const q = norm(searchQuery);
        return norm(`${row.rep_name} ${row.doctor} ${row.clinic} ${row.notes ?? ''} ${row.prods.join(' ')}`).includes(q);
      }
      return true;
    });
  }, [data, selectedRepFilter, recordTypeFilter, searchQuery]);

  const dbSizeKb = data?.dbMeta ? (data.dbMeta.fileSizeBytes / 1024).toFixed(1) : '0.0';

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#252A42]">
        <div className="flex items-center gap-3">
          <img
            src="/src/assets/images/mirik_logo_4k_1796204413019.jpg"
            alt="Mirik Life Sciences"
            referrerPolicy="no-referrer"
            className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-0.5 dark:border-[#252A42]"
          />
          <div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>ONOS BY MIRIK LIFE SCIENCES · {currentUser.name}</span>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                {wsStatus === 'connected' ? (
                  <>
                    <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Live DB Connected</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    <span className="text-amber-700 dark:text-amber-300">
                      {wsStatus === 'connecting' ? 'Connecting Live DB…' : 'Reconnecting…'}
                    </span>
                  </>
                )}
              </span>
              {lastLiveAt && (
                <span className="font-mono tabular-nums">
                  {new Date(lastLiveAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              )}
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Manager Command Center
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={openWaConfigPanel}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors ${
              data?.whatsapp_group
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <MessageCircle className="h-4 w-4 text-[#25a244]" />
            <span>{data?.whatsapp_group ? 'WhatsApp Group Connected' : 'Connect WhatsApp Group'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreateRep((prev) => !prev)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <UserPlus className="h-4 w-4" />
            <span>Add Account</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportJsonDb()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Database className="h-4 w-4" />
            <span>Export JSON DB</span>
          </button>
          <button
            type="button"
            onClick={handleExportSummary}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4" />
            <span>Summary CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void loadManagerData()}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2e3192] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#232675] disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-600"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      {/* Add Medical Rep or Manager Account Form */}
      {showCreateRep && (
        <form
          onSubmit={handleCreateAccount}
          className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5 dark:border-indigo-900/60 dark:bg-indigo-950/30"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Provision New Portal Login
              </h2>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-[#252A42] dark:bg-[#0B0D18]">
                <button
                  type="button"
                  onClick={() => setCreateAccountRole('rep')}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                    createAccountRole === 'rep'
                      ? 'bg-[#2e3192] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Medical Rep
                </button>
                <button
                  type="button"
                  onClick={() => setCreateAccountRole('manager')}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                    createAccountRole === 'manager'
                      ? 'bg-[#2e3192] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Manager
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateRep(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input
              type="text"
              required
              value={newRepName}
              onChange={(e) => setNewRepName(e.target.value)}
              placeholder={createAccountRole === 'manager' ? 'Manager full name' : 'Rep full name'}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
            />
            <input
              type="email"
              required
              value={newRepEmail}
              onChange={(e) => setNewRepEmail(e.target.value)}
              placeholder="Work email"
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
            />
            {createAccountRole === 'rep' && (
              <input
                type="text"
                value={newRepTerritory}
                onChange={(e) => setNewRepTerritory(e.target.value)}
                placeholder="Territory (e.g. Gujranwala)"
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
              />
            )}
            <input
              type="password"
              required
              minLength={6}
              value={newRepPassword}
              onChange={(e) => setNewRepPassword(e.target.value)}
              placeholder="Password (min 6 chars)"
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={creatingRep}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#2e3192] px-4 text-sm font-semibold text-white hover:bg-[#232675] disabled:opacity-60 dark:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              <span>{creatingRep ? 'Creating…' : 'Create Account'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Connect Team WhatsApp Group Form */}
      {showWaPanel && (
        <form
          onSubmit={handleSaveWaGroup}
          className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 dark:border-emerald-900/50 dark:bg-emerald-950/20"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Connect Team WhatsApp Group
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Synced automatically to all Medical Representatives when they sign in or sync.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowWaPanel(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Group Name
              </label>
              <input
                type="text"
                required
                value={waGroupName}
                onChange={(e) => setWaGroupName(e.target.value)}
                placeholder="e.g. ONOS Gujranwala Team"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                WhatsApp Group Invite Link
              </label>
              <input
                type="url"
                required
                value={waInviteUrl}
                onChange={(e) => setWaInviteUrl(e.target.value)}
                placeholder="https://chat.whatsapp.com/..."
                className="font-mono min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Default Rep Report Destination
              </label>
              <select
                value={waDefaultTarget}
                onChange={(e) => setWaDefaultTarget(e.target.value as WhatsAppTargetMode)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
              >
                <option value="group">Connected WhatsApp Group</option>
                <option value="manager">Manager Direct Number</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Optional Auto-Post Webhook URL {data?.whatsapp_group?.has_webhook ? '(Currently active — leave blank to keep)' : '(Optional HTTPS bridge)'}
              </label>
              <input
                type="url"
                value={waWebhookUrl}
                onChange={(e) => setWaWebhookUrl(e.target.value)}
                placeholder="https://hooks.example.com/whatsapp-group"
                className="font-mono min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
              />
            </div>

            {data?.whatsapp_group?.has_webhook && (
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 lg:col-span-2 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={clearWaWebhook}
                  onChange={(e) => setClearWaWebhook(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#2e3192]"
                />
                <span>Remove webhook</span>
              </label>
            )}

            <div className="flex flex-wrap gap-2 lg:col-span-3 lg:justify-end">
              {data?.whatsapp_group && (
                <button
                  type="button"
                  disabled={savingWaGroup}
                  onClick={() => void handleDisconnectWaGroup()}
                  className="min-h-[44px] rounded-xl border border-red-200 bg-white px-4 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:bg-[#0B0D18] dark:text-red-400"
                >
                  Disconnect
                </button>
              )}
              <button
                type="submit"
                disabled={savingWaGroup}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#25a244] px-5 text-sm font-semibold text-white hover:bg-[#1f8a39] disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                <span>{savingWaGroup ? 'Saving…' : 'Save Group'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Connected Group Quick Bar */}
      {data?.whatsapp_group && !showWaPanel && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 dark:border-emerald-900/50 dark:bg-[#141728]">
          <div className="flex items-center gap-2.5 text-sm">
            <MessageCircle className="h-4 w-4 shrink-0 text-[#25a244]" aria-hidden="true" />
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {data.whatsapp_group.group_name}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              · Default: {data.whatsapp_group.default_target === 'group' ? 'Group chat' : 'Manager DM'}
              {data.whatsapp_group.has_webhook ? ' · Auto-post webhook active' : ''}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!openWhatsAppGroupInvite(data.whatsapp_group!.invite_url)) {
                  onNotify('Invalid WhatsApp group link.');
                }
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span>Open Group</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleShareTeamSnapshotToWa}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#25a244] px-3 text-xs font-semibold text-white hover:bg-[#1f8a39]"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Send Team Summary</span>
            </button>
            <button
              type="button"
              onClick={openWaConfigPanel}
              className="min-h-[36px] rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-[#252A42] dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Configure
            </button>
          </div>
        </section>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 4 Executive KPI Cards */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#252A42] dark:bg-[#141728]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Reps (7d)</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#2e3192] tabular-nums dark:text-indigo-300">
            {totals.activeReps}
            <span className="text-sm font-normal text-slate-400"> / {data?.reps.length ?? 0}</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#252A42] dark:bg-[#141728]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">7d / Total DB Records</p>
          <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {totals.interactions}
            <span className="text-sm font-normal text-slate-400"> / {data?.dbMeta?.totalEntries ?? totals.allTime}</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#252A42] dark:bg-[#141728]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Doctor Visits (7d)</p>
          <p className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
            {totals.visits}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#252A42] dark:bg-[#141728]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Follow-ups Flagged</p>
          <p className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums dark:text-amber-400">
            {totals.followUps}
          </p>
        </div>
      </section>

      {/* Database View Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-[#252A42]" role="tablist">
        {(
          [
            { id: 'overview', label: 'Reps & Targets' },
            { id: 'records', label: `Live Records Database (${data?.recent.length ?? 0})` },
            { id: 'stream', label: `Live Event Stream (${liveEvents.length})` },
          ] as { id: ManagerSubTab; label: string }[]
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`relative min-h-[44px] px-4 text-sm font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'text-[#2e3192] dark:text-indigo-300'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
              {active && (
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-[#2e3192] dark:bg-indigo-400" />
              )}
            </button>
          );
        })}
      </div>

      {subTab === 'overview' && (
        <>
          {/* Rep Performance & Daily Target Control */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-[#252A42] dark:bg-[#141728]">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Representative Coverage, Territories &amp; Daily Targets
            </h2>
            <div className="mt-4 overflow-x-auto">
              {loading && !data ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                  ))}
                </div>
              ) : !data || data.reps.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  No medical reps registered or synced yet. Use “Add Medical Rep” above or have a rep sign up to begin tracking.
                </p>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-[#252A42] dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 pr-4 font-semibold">Representative</th>
                      <th className="py-2.5 px-3 font-semibold">Territory</th>
                      <th className="py-2.5 px-3 text-right font-semibold">7d Visits</th>
                      <th className="py-2.5 px-3 text-right font-semibold">7d Calls</th>
                      <th className="py-2.5 px-3 text-right font-semibold">All-Time</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Daily Target (V/C)</th>
                      <th className="py-2.5 pl-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#252A42]">
                    {data.reps.map((rep) => {
                      const t = targetByRepId.get(rep.rep_id) ?? { visits: 9, calls: 2 };
                      const isEditing = editingTargetRepId === rep.rep_id;
                      return (
                        <tr key={rep.rep_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-3 pr-4">
                            <p className="font-semibold text-slate-900 dark:text-slate-100">
                              {rep.rep_name || rep.rep_id}
                            </p>
                            {rep.email && <p className="text-xs text-slate-400">{rep.email}</p>}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editRepTerritory}
                                onChange={(e) => setEditRepTerritory(e.target.value)}
                                aria-label="Rep territory"
                                className="w-28 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-[#252A42] dark:bg-[#0B0D18]"
                              />
                            ) : (
                              rep.territory || '—'
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                            {rep.visits}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                            {rep.calls}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {rep.all_time ?? rep.total}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  value={editVisitsTarget}
                                  onChange={(e) => setEditVisitsTarget(e.target.value)}
                                  aria-label="Visits per day target"
                                  className="w-14 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right text-xs dark:border-[#252A42] dark:bg-[#0B0D18]"
                                />
                                <span>/</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={editCallsTarget}
                                  onChange={(e) => setEditCallsTarget(e.target.value)}
                                  aria-label="Calls per day target"
                                  className="w-14 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right text-xs dark:border-[#252A42] dark:bg-[#0B0D18]"
                                />
                              </div>
                            ) : (
                              <span className="text-slate-700 dark:text-slate-200">
                                {t.visits} / {t.calls}
                              </span>
                            )}
                          </td>
                          <td className="py-3 pl-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {isEditing ? (
                                <button
                                  type="button"
                                  onClick={() => void handleSaveTargetAndTerritory(rep.rep_id, rep.rep_name)}
                                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#25a244] px-3 text-xs font-semibold text-white hover:bg-[#1f8a39]"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Save</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingTargetRepId(rep.rep_id);
                                    setEditVisitsTarget(String(t.visits));
                                    setEditCallsTarget(String(t.calls));
                                    setEditRepTerritory(rep.territory ?? '');
                                  }}
                                  className="min-h-[36px] rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-[#252A42] dark:text-slate-300 dark:hover:bg-slate-800"
                                >
                                  Edit
                                </button>
                              )}
                              {data.directory.some((d) => d.id === rep.rep_id) && (
                                <button
                                  type="button"
                                  onClick={() => requestDeleteRep(rep.rep_id, rep.rep_name || rep.rep_id)}
                                  aria-label={`Delete ${rep.rep_name || rep.rep_id}`}
                                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-[#252A42] dark:text-slate-400 dark:hover:border-red-900/50 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          {/* Recent Live Activity Preview */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-[#252A42] dark:bg-[#141728]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-[#252A42]">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Latest Synced Field Activity
              </h2>
              <button
                type="button"
                onClick={() => setSubTab('records')}
                className="text-xs font-semibold text-[#2e3192] hover:underline dark:text-indigo-300"
              >
                Open full database ({data?.recent.length ?? 0} records) →
              </button>
            </div>
            <div className="overflow-x-auto">
              {!data || data.recent.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Waiting for incoming rep visits. New logs appear here automatically in real time.
                </p>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Time</th>
                      <th className="px-5 py-3 font-semibold">Rep</th>
                      <th className="px-5 py-3 font-semibold">Doctor</th>
                      <th className="px-5 py-3 font-semibold">Clinic</th>
                      <th className="px-5 py-3 font-semibold">Type</th>
                      <th className="px-5 py-3 font-semibold">GPS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#252A42]">
                    {data.recent.slice(0, 12).map((row) => (
                      <tr key={`${row.rep_id}-${row.id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-3 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums dark:text-slate-400">
                          {new Date(row.created_at).toLocaleString()}
                        </td>
                        <td className="px-5 py-3 font-medium text-slate-800 dark:text-slate-200">
                          {row.rep_name || row.rep_id}
                        </td>
                        <td className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100">
                          {row.doctor}
                        </td>
                        <td className="px-5 py-3 text-slate-600 dark:text-slate-300">
                          {row.clinic || '—'}
                        </td>
                        <td className="px-5 py-3 text-xs font-medium text-slate-700 dark:text-slate-200">
                          {row.type}
                          {row.follow_up ? ' · Follow-up' : ''}
                        </td>
                        <td className="px-5 py-3">
                          {row.lat != null && row.lng != null ? (
                            <a
                              href={`https://www.google.com/maps?q=${row.lat},${row.lng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#2e3192] hover:underline dark:text-indigo-300"
                            >
                              <span>Map</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </>
      )}

      {subTab === 'records' && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-[#252A42] dark:bg-[#141728]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-[#252A42]">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Live Records Database
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Inspect, filter, edit, or delete synced visit and call records in real time
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search doctor, clinic, notes, product…"
                  className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
                />
              </div>
              <select
                value={selectedRepFilter}
                onChange={(e) => setSelectedRepFilter(e.target.value)}
                aria-label="Filter by representative"
                className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-200"
              >
                <option value="ALL">All Representatives</option>
                {(data?.reps ?? []).map((r) => (
                  <option key={r.rep_id} value={r.rep_id}>
                    {r.rep_name || r.rep_id}
                  </option>
                ))}
              </select>
              <select
                value={recordTypeFilter}
                onChange={(e) => setRecordTypeFilter(e.target.value as RecordTypeFilter)}
                aria-label="Filter by interaction type"
                className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-200"
              >
                <option value="ALL">All Types</option>
                <option value="Visit">Visits Only</option>
                <option value="Call">Calls Only</option>
                <option value="Follow-up">Follow-up Flagged</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  exportManagerEntriesCsv(filteredRecent);
                  onNotify(`Exported ${filteredRecent.length} records to CSV.`);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Filtered CSV</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {filteredRecent.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No database records match the current filters.
              </p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Timestamp</th>
                    <th className="px-4 py-3 font-semibold">Rep</th>
                    <th className="px-4 py-3 font-semibold">Doctor &amp; Clinic</th>
                    <th className="px-4 py-3 font-semibold">Products &amp; Notes</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">Proof</th>
                    <th className="px-4 py-3 text-right font-semibold">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#252A42]">
                  {filteredRecent.map((row) => (
                    <tr key={`${row.rep_id}-${row.id}`} className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums dark:text-slate-400">
                        {new Date(row.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800 dark:text-slate-200">
                        {row.rep_name || row.rep_id}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{row.doctor}</p>
                        {row.clinic && <p className="text-xs text-slate-500 dark:text-slate-400">{row.clinic}</p>}
                      </td>
                      <td className="max-w-xs px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {row.prods.length > 0 && (
                          <p className="font-medium text-slate-800 dark:text-slate-200">
                            {row.prods.join(', ')}
                          </p>
                        )}
                        {row.notes && <p className="mt-0.5 line-clamp-2 text-slate-500 dark:text-slate-400">{row.notes}</p>}
                        {!row.prods.length && !row.notes && <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium whitespace-nowrap text-slate-700 dark:text-slate-200">
                        {row.type}
                        {row.follow_up && <span className="block text-amber-700 dark:text-amber-400">Follow-up</span>}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {row.lat != null && row.lng != null && (
                            <a
                              href={`https://www.google.com/maps?q=${row.lat},${row.lng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-[#2e3192] hover:underline dark:text-indigo-300"
                            >
                              <span>GPS</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          {row.photo && (
                            <button
                              type="button"
                              onClick={() => setPreviewPhoto({ doctor: row.doctor, photo: row.photo! })}
                              className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                            >
                              <ImageIcon className="h-3.5 w-3.5" />
                              <span>Photo</span>
                            </button>
                          )}
                          {row.lat == null && !row.photo && <span className="text-slate-400">—</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditEntry(row)}
                            aria-label={`Edit ${row.doctor}`}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-[#252A42] dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => requestDeleteEntry(row)}
                            aria-label={`Delete ${row.doctor}`}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-[#252A42] dark:text-slate-400 dark:hover:border-red-900/50 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      {subTab === 'stream' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-[#252A42] dark:bg-[#141728]">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Live Database Metadata
            </h2>
            <dl className="divide-y divide-slate-200 text-sm dark:divide-[#252A42]">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Visit &amp; Call Records</dt>
                <dd className="font-mono font-semibold tabular-nums">{data?.dbMeta?.totalEntries ?? 0}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Rep Accounts</dt>
                <dd className="font-mono font-semibold tabular-nums">{data?.dbMeta?.totalReps ?? 0}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Target Profiles</dt>
                <dd className="font-mono font-semibold tabular-nums">{data?.dbMeta?.totalTargets ?? 0}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Store Footprint</dt>
                <dd className="font-mono font-semibold tabular-nums">{dbSizeKb} KB</dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Last DB Write</dt>
                <dd className="font-mono text-xs tabular-nums">
                  {data?.dbMeta?.lastUpdatedAt ? new Date(data.dbMeta.lastUpdatedAt).toLocaleString() : '—'}
                </dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={() => void handleExportJsonDb()}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#2e3192] px-4 py-2 text-sm font-semibold text-white hover:bg-[#232675] dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              <Database className="h-4 w-4" />
              <span>Download Full JSON Snapshot</span>
            </button>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-8 dark:border-[#252A42] dark:bg-[#141728]">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Incoming Database Event Stream
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Real-time mutations pushed immediately over WebSocket when reps sync or targets change
            </p>
            <div className="mt-4 divide-y divide-slate-200 border-t border-slate-200 dark:divide-[#252A42] dark:border-[#252A42]">
              {liveEvents.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  Listening for live database changes…
                </p>
              ) : (
                liveEvents.map((ev) => (
                  <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <div>
                      <span className="font-mono text-xs font-semibold text-[#2e3192] dark:text-indigo-300">
                        {ev.event}
                      </span>
                      <p className="text-slate-700 dark:text-slate-200">{ev.summary}</p>
                    </div>
                    <span className="font-mono text-xs text-slate-400 tabular-nums">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* Edit Database Record Modal */}
      {editingEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Edit database record"
        >
          <form
            onSubmit={handleSaveEntryEdit}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#252A42] dark:bg-[#141728]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#252A42]">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Edit Database Record
              </h3>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                aria-label="Close modal"
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Doctor Name
              </label>
              <input
                type="text"
                required
                value={editDoctor}
                onChange={(e) => setEditDoctor(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Clinic / Hospital
              </label>
              <input
                type="text"
                value={editClinic}
                onChange={(e) => setEditClinic(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Type
                </label>
                <select
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as EntryType)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
                >
                  <option value="Visit">Visit</option>
                  <option value="Call">Call</option>
                </select>
              </div>
              <label className="mt-5 flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 dark:border-[#252A42] dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={editFollowUp}
                  onChange={(e) => setEditFollowUp(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#2e3192]"
                />
                <span>Follow-up needed</span>
              </label>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Notes
              </label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEntry}
                className="min-h-[44px] rounded-xl bg-[#2e3192] px-5 text-sm font-semibold text-white hover:bg-[#232675] disabled:opacity-60 dark:bg-indigo-500"
              >
                {savingEntry ? 'Saving…' : 'Save Record'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Visit Photo Preview Modal */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Visit photo preview"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-[#252A42] dark:bg-[#141728]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-[#252A42]">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                Visit Photo · {previewPhoto.doctor}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                aria-label="Close photo"
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={previewPhoto.photo}
              alt={`Visit photo for ${previewPhoto.doctor}`}
              className="max-h-[75vh] w-full bg-slate-950 object-contain"
            />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={confirmDelete?.title ?? ''}
        message={confirmDelete?.message ?? ''}
        confirmLabel="Delete"
        destructive
        onConfirm={() => void confirmDelete?.onConfirm()}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
