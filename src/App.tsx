import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AuthUser,
  EntryType,
  GeoPos,
  Language,
  PlanGroup,
  Targets,
  ViewTab,
  VisitEntry,
  WhatsAppGroupConfig,
  WhatsAppTargetMode,
} from './types';
import { DAYS, DEFAULT_PLAN, DEFAULT_PRODUCTS, STORAGE_KEYS } from './data/defaults';
import {
  computeTodayCoverage,
  dayStr,
  downloadBlob,
  exportEntriesCsv,
  formatEntryLine,
  norm,
  persistEntriesWithQuotaGuard,
  safeJsonLoad,
  safeJsonSave,
  shareViaWhatsApp,
} from './utils/helpers';
import { AuthPortal } from './components/AuthPortal';
import { AndroidInstallView } from './components/AndroidInstallView';
import { Header } from './components/Header';
import { FieldLogView } from './components/FieldLogView';
import { WeeklySummaryView } from './components/WeeklySummaryView';
import { ManagerDashboardView } from './components/ManagerDashboardView';
import { SettingsView } from './components/SettingsView';
import { DoctorHistoryModal } from './components/DoctorHistoryModal';
import { PinLockModal, type PinMode } from './components/PinLockModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { OfflineIndicator } from './components/OfflineIndicator';

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
}

function getInitialTab(): ViewTab {
  if (typeof window !== 'undefined') {
    if (window.location.pathname.startsWith('/android')) return 'android';
    if (window.location.pathname.startsWith('/manager')) return 'manager';
  }
  return 'log';
}

export default function App() {
  // In-memory authenticated session (never persisted in localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);

  const [activeTab, setActiveTab] = useState<ViewTab>(getInitialTab);

  // Offline-first persistent domain state
  const [entries, setEntries] = useState<VisitEntry[]>(() =>
    safeJsonLoad<VisitEntry[]>(STORAGE_KEYS.entries, [])
  );
  const [plan, setPlan] = useState<PlanGroup[]>(() =>
    safeJsonLoad<PlanGroup[]>(STORAGE_KEYS.plan, DEFAULT_PLAN)
  );
  const [products, setProducts] = useState<string[]>(() =>
    safeJsonLoad<string[]>(STORAGE_KEYS.products, DEFAULT_PRODUCTS)
  );
  const [targets, setTargets] = useState<Targets>(() =>
    safeJsonLoad<Targets>(STORAGE_KEYS.targets, { visits: 9, calls: 2 })
  );
  const [managerPhone, setManagerPhone] = useState<string>(
    () => localStorage.getItem(STORAGE_KEYS.managerPhone) ?? ''
  );
  const [whatsappGroup, setWhatsappGroup] = useState<WhatsAppGroupConfig | null>(() =>
    safeJsonLoad<WhatsAppGroupConfig | null>(STORAGE_KEYS.whatsappGroup, null)
  );
  const [whatsappTarget, setWhatsappTarget] = useState<WhatsAppTargetMode>(() =>
    localStorage.getItem(STORAGE_KEYS.whatsappTarget) === 'manager' ? 'manager' : 'group'
  );
  const [repName, setRepName] = useState<string>(
    () => localStorage.getItem(STORAGE_KEYS.repName) ?? ''
  );
  const [lang, setLang] = useState<Language>(() =>
    localStorage.getItem(STORAGE_KEYS.language) === 'ur' ? 'ur' : 'en'
  );
  const [darkMode, setDarkMode] = useState<boolean>(
    () => localStorage.getItem(STORAGE_KEYS.theme) === 'dark'
  );
  const [storedPinHash, setStoredPinHash] = useState<string | null>(
    () => localStorage.getItem(STORAGE_KEYS.pin)
  );
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(
    () => localStorage.getItem(STORAGE_KEYS.notifications) === '1'
  );

  // PIN modal state (triggers after sign-in when configured)
  const [pinModalOpen, setPinModalOpen] = useState<boolean>(false);
  const [pinMode, setPinMode] = useState<PinMode>('verify');

  // Geolocation state
  const [livePos, setLivePos] = useState<GeoPos | null>(null);
  const [isWatchingLoc, setIsWatchingLoc] = useState(false);
  const [locMessage, setLocMessage] = useState('Not captured yet.');
  const [locError, setLocError] = useState(false);
  const watchIdRef = useRef<number | null>(null);

  // Sync & UI feedback state
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string>(() => {
    const last = localStorage.getItem(STORAGE_KEYS.lastSync);
    return navigator.onLine
      ? `Online · Last sync: ${last ?? 'never'}`
      : 'Offline · Syncs when connected';
  });
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const syncTimerRef = useRef<number | null>(null);

  // Modals
  const [historyDoctor, setHistoryDoctor] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const notify = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4000);
  }, []);

  const handleSelectTab = (tab: ViewTab) => {
    if (tab === 'manager' && currentUser?.role !== 'manager') {
      notify('Manager sign-in required for Manager Command Center.');
      return;
    }
    setActiveTab(tab);
    const nextPath = tab === 'manager' ? '/manager' : tab === 'android' ? '/android' : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname.startsWith('/android')) {
        setActiveTab('android');
        return;
      }
      const wantsManager = window.location.pathname.startsWith('/manager');
      if (wantsManager && currentUser?.role === 'manager') {
        setActiveTab('manager');
      } else {
        setActiveTab('log');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [currentUser]);

  // Apply Dark Mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem(STORAGE_KEYS.theme, darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Apply Language & RTL direction on <html>
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
    document.body.classList.toggle('rtl-urdu', lang === 'ur');
    localStorage.setItem(STORAGE_KEYS.language, lang);
  }, [lang]);

  // Cleanup geolocation watch on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  // Evening reminder interval
  useEffect(() => {
    const checkReminder = () => {
      if (!notificationsEnabled || !currentUser) return;
      const now = new Date();
      const hour = now.getHours();
      if (hour < 17 || hour >= 21) return;

      const todayDay = DAYS[now.getDay()];
      const plannedCount = plan
        .filter((g) => g.d === todayDay)
        .reduce((sum, g) => sum + g.l.length, 0);
      const td = dayStr(now);
      const doneCount = entries.filter((x) => dayStr(x.time) === td).length;
      const left = plannedCount - doneCount;

      if (left > 0 && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(`ONOS — ${left} planned doctors left`, {
          body: 'Log remaining visits before 9 PM.',
          tag: 'onos-remind',
        });
      }
    };

    const id = window.setInterval(checkReminder, 60000);
    return () => window.clearInterval(id);
  }, [notificationsEnabled, plan, entries, currentUser]);

  // Authenticated Cloud Sync
  const syncNow = useCallback(
    async (overrideToken?: string, overrideUser?: AuthUser) => {
      const activeToken = overrideToken ?? authToken;
      const activeUser = overrideUser ?? currentUser;
      if (!activeToken || !activeUser) return;

      if (!navigator.onLine) {
        setSyncStatus('Offline · Will sync when connected');
        return;
      }

      setIsSyncing(true);
      try {
        const res = await fetch('/api/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeToken}`,
          },
          body: JSON.stringify({
            rep_name: repName || activeUser.name,
            entries,
            targets,
          }),
        });

        if (res.status === 401) {
          setAuthToken(null);
          setCurrentUser(null);
          notify('Session expired. Please sign in again.');
          return;
        }

        if (res.ok) {
          const nowText = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          localStorage.setItem(STORAGE_KEYS.lastSync, nowText);
          setSyncStatus(`Synced at ${nowText}`);
        } else {
          setSyncStatus('Sync deferred (server unavailable)');
        }

        const pull = await fetch('/api/sync', {
          headers: { Authorization: `Bearer ${activeToken}` },
        });
        if (pull.ok) {
          const remote = (await pull.json()) as {
            entries?: Array<{
              id: string;
              type: EntryType;
              doctor: string;
              clinic: string;
              notes: string;
              prods: string[];
              photo: string | null;
              lat: number | null;
              lng: number | null;
              acc: number | null;
              follow_up: boolean;
              created_at: string;
            }>;
            targets?: { visits_target: number; calls_target: number } | null;
            whatsapp_group?: WhatsAppGroupConfig | null;
          };

          if (remote.whatsapp_group !== undefined) {
            if (remote.whatsapp_group) {
              setWhatsappGroup(remote.whatsapp_group);
              safeJsonSave(STORAGE_KEYS.whatsappGroup, remote.whatsapp_group);
              if (!localStorage.getItem(STORAGE_KEYS.whatsappTarget)) {
                setWhatsappTarget(remote.whatsapp_group.default_target);
              }
            } else {
              setWhatsappGroup((prev) => {
                if (prev?.updated_by) {
                  localStorage.removeItem(STORAGE_KEYS.whatsappGroup);
                  return null;
                }
                return prev;
              });
            }
          }

          if (remote.targets) {
            const serverTargets = {
              visits: remote.targets.visits_target,
              calls: remote.targets.calls_target,
            };
            setTargets(serverTargets);
            safeJsonSave(STORAGE_KEYS.targets, serverTargets);
          }

          if (remote.entries && remote.entries.length > 0) {
            setEntries((prev) => {
              const existingIds = new Set(prev.map((item) => String(item.id)));
              const added: VisitEntry[] = [];
              for (const r of remote.entries ?? []) {
                if (existingIds.has(String(r.id))) continue;
                added.push({
                  id: String(r.id),
                  type: r.type === 'Call' ? 'Call' : 'Visit',
                  doctor: r.doctor,
                  clinic: r.clinic ?? '',
                  notes: r.notes ?? '',
                  prods: r.prods ?? [],
                  photo: r.photo ?? null,
                  pos:
                    r.lat != null && r.lng != null
                      ? {
                          lat: r.lat,
                          lng: r.lng,
                          acc: r.acc ?? 0,
                          t: Date.parse(r.created_at) || Date.now(),
                        }
                      : null,
                  follow_up: Boolean(r.follow_up),
                  time: r.created_at,
                });
              }
              if (added.length === 0) return prev;
              const merged = [...added, ...prev].sort(
                (a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()
              );
              persistEntriesWithQuotaGuard(STORAGE_KEYS.entries, merged);
              return merged;
            });
          }
        }
      } catch {
        setSyncStatus('Sync queued (offline)');
      } finally {
        setIsSyncing(false);
      }
    },
    [authToken, currentUser, entries, targets, repName, notify]
  );

  const queueSync = useCallback(() => {
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      void syncNow();
    }, 1200);
  }, [syncNow]);

  useEffect(() => {
    const onOnline = () => {
      void syncNow();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [syncNow]);

  const handleAuthSuccess = (token: string, user: AuthUser) => {
    setAuthToken(token);
    setCurrentUser(user);
    if (user.name) {
      setRepName(user.name);
      localStorage.setItem(STORAGE_KEYS.repName, user.name);
    }

    if (user.role === 'manager') {
      setActiveTab('manager');
      window.history.replaceState(null, '', '/manager');
    } else {
      setActiveTab('log');
      window.history.replaceState(null, '', '/');
      void syncNow(token, user);
    }

    if (storedPinHash) {
      setPinMode('verify');
      setPinModalOpen(true);
    }
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setCurrentUser(null);
    setActiveTab('log');
    window.history.replaceState(null, '', '/');
    notify('Signed out.');
  };

  // Geolocation Handlers
  const formatPosMsg = (p: GeoPos, live: boolean) => {
    const timeText = new Date(p.t || Date.now()).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${live ? 'Live' : 'Captured'}: ${p.lat}, ${p.lng} (±${p.acc} m) · ${timeText}`;
  };

  const handleStartLiveLoc = () => {
    if (!navigator.geolocation) {
      setLocError(true);
      setLocMessage('Location is not supported on this device.');
      return;
    }
    setLocError(false);
    setLocMessage('Getting live location…');
    try {
      const id = navigator.geolocation.watchPosition(
        (position) => {
          const next: GeoPos = {
            lat: Number(position.coords.latitude.toFixed(6)),
            lng: Number(position.coords.longitude.toFixed(6)),
            acc: Math.round(position.coords.accuracy),
            t: position.timestamp || Date.now(),
          };
          setLivePos(next);
          setLocError(false);
          setLocMessage(formatPosMsg(next, true));
        },
        (err) => {
          if (err.code === 1) {
            handleStopLiveLoc();
            setLocError(true);
            setLocMessage('Permission denied. Allow location access and retry.');
          } else {
            setLocError(true);
            setLocMessage(`Waiting for GPS… (${err.message})`);
          }
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
      );
      watchIdRef.current = id;
      setIsWatchingLoc(true);
    } catch {
      setLocError(true);
      setLocMessage('Location access blocked here.');
    }
  };

  const handleStopLiveLoc = () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsWatchingLoc(false);
    if (livePos) {
      setLocMessage(formatPosMsg(livePos, false));
    }
  };

  const handleOneShotLoc = () => {
    if (!navigator.geolocation) {
      setLocError(true);
      setLocMessage('Location is not supported on this device.');
      return;
    }
    setLocError(false);
    setLocMessage('Acquiring GPS fix…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next: GeoPos = {
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
          acc: Math.round(position.coords.accuracy),
          t: position.timestamp || Date.now(),
        };
        setLivePos(next);
        setLocError(false);
        setLocMessage(formatPosMsg(next, false));
      },
      (err) => {
        setLocError(true);
        setLocMessage(`Fix failed: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleClearOneShotPos = () => {
    setLivePos(null);
    setLocError(false);
    setLocMessage('Not captured yet.');
  };

  // Save Entry (with duplicate guard via ConfirmDialog)
  const commitSaveEntry = (
    draft: {
      type: EntryType;
      doctor: string;
      clinic: string;
      notes: string;
      prods: string[];
      photo: string | null;
      pos: GeoPos | null;
      follow_up: boolean;
    },
    editingId: string | null
  ) => {
    if (editingId) {
      const next = entries.map((item) =>
        item.id === editingId
          ? {
              ...item,
              type: draft.type,
              doctor: draft.doctor,
              clinic: draft.clinic,
              notes: draft.notes,
              prods: draft.prods,
              photo: draft.photo,
              pos: draft.pos,
              follow_up: draft.follow_up,
              updated_at: new Date().toISOString(),
            }
          : item
      );
      const res = persistEntriesWithQuotaGuard(STORAGE_KEYS.entries, next);
      setEntries(res.entries);
      notify(res.ok ? 'Entry updated.' : 'Storage full. Export backup and clear old entries.');
    } else {
      const created: VisitEntry = {
        id: String(Date.now()),
        type: draft.type,
        doctor: draft.doctor,
        clinic: draft.clinic,
        notes: draft.notes,
        prods: draft.prods,
        photo: draft.photo,
        pos: draft.pos,
        follow_up: draft.follow_up,
        time: new Date().toISOString(),
      };
      const next = [created, ...entries];
      const res = persistEntriesWithQuotaGuard(STORAGE_KEYS.entries, next);
      setEntries(res.entries);
      if (!res.ok) {
        notify('Storage full. Export CSV or JSON backup and remove older entries.');
      } else if (res.strippedPhotos) {
        notify('Saved. Older entry photos trimmed to fit browser storage.');
      } else {
        notify('Entry saved.');
      }
    }
    queueSync();
  };

  const handleSaveEntry = (
    draft: {
      type: EntryType;
      doctor: string;
      clinic: string;
      notes: string;
      prods: string[];
      photo: string | null;
      pos: GeoPos | null;
      follow_up: boolean;
    },
    editingId: string | null
  ): boolean => {
    if (!editingId) {
      const td = dayStr(new Date());
      const alreadyToday = entries.some(
        (x) => dayStr(x.time) === td && norm(x.doctor) === norm(draft.doctor)
      );
      if (alreadyToday) {
        setConfirmState({
          title: 'Duplicate log today',
          message: `You already logged ${draft.doctor} today. Do you want to save another entry?`,
          confirmLabel: 'Save anyway',
          onConfirm: () => {
            commitSaveEntry(draft, null);
            setConfirmState(null);
          },
        });
        return true;
      }
    }
    commitSaveEntry(draft, editingId);
    return true;
  };

  const handleDeleteEntry = (entry: VisitEntry) => {
    setConfirmState({
      title: 'Delete entry',
      message: `Remove the ${entry.type.toLowerCase()} entry for ${entry.doctor}?`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => {
        const next = entries.filter((x) => x.id !== entry.id);
        persistEntriesWithQuotaGuard(STORAGE_KEYS.entries, next);
        setEntries(next);
        setConfirmState(null);
        notify('Entry deleted.');
        queueSync();
      },
    });
  };

  // WhatsApp Helpers
  const handleChangeWhatsAppTarget = (nextTarget: WhatsAppTargetMode) => {
    setWhatsappTarget(nextTarget);
    localStorage.setItem(STORAGE_KEYS.whatsappTarget, nextTarget);
  };

  const handleSaveWhatsAppGroup = async (
    next: {
      group_name: string;
      invite_url: string;
      default_target: WhatsAppTargetMode;
      webhook_url?: string;
      clear_webhook?: boolean;
    } | null
  ): Promise<boolean> => {
    if (currentUser?.role === 'manager' && authToken && navigator.onLine) {
      try {
        if (!next) {
          const res = await fetch('/api/manager/whatsapp-group', {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${authToken}` },
          });
          if (!res.ok) {
            notify('Could not disconnect team WhatsApp group.');
            return false;
          }
          setWhatsappGroup(null);
          localStorage.removeItem(STORAGE_KEYS.whatsappGroup);
          notify('WhatsApp group disconnected.');
          return true;
        }
        const res = await fetch('/api/manager/whatsapp-group', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(next),
        });
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
          whatsapp_group?: WhatsAppGroupConfig;
        };
        if (!res.ok || !body.whatsapp_group) {
          notify(body.error || 'Could not save WhatsApp group.');
          return false;
        }
        setWhatsappGroup(body.whatsapp_group);
        safeJsonSave(STORAGE_KEYS.whatsappGroup, body.whatsapp_group);
        handleChangeWhatsAppTarget(body.whatsapp_group.default_target);
        notify(`Connected team WhatsApp group: ${body.whatsapp_group.group_name}`);
        return true;
      } catch {
        notify('Network error while saving WhatsApp group.');
        return false;
      }
    }

    if (!next) {
      setWhatsappGroup(null);
      localStorage.removeItem(STORAGE_KEYS.whatsappGroup);
      notify('Local WhatsApp group removed.');
      return true;
    }

    const localConfig: WhatsAppGroupConfig = {
      group_name: next.group_name,
      invite_url: next.invite_url,
      default_target: next.default_target,
      updated_at: new Date().toISOString(),
    };
    setWhatsappGroup(localConfig);
    safeJsonSave(STORAGE_KEYS.whatsappGroup, localConfig);
    handleChangeWhatsAppTarget(localConfig.default_target);
    notify(`Connected WhatsApp group: ${localConfig.group_name}`);
    return true;
  };

  const sendWhatsAppText = async (text: string, photo?: string | null) => {
    const resolvedMode: WhatsAppTargetMode | null =
      whatsappTarget === 'group' && whatsappGroup?.invite_url
        ? 'group'
        : whatsappTarget === 'manager' && managerPhone
          ? 'manager'
          : whatsappGroup?.invite_url
            ? 'group'
            : managerPhone
              ? 'manager'
              : null;

    if (
      resolvedMode === 'group' &&
      whatsappGroup?.has_webhook &&
      !photo &&
      authToken &&
      navigator.onLine
    ) {
      try {
        const res = await fetch('/api/whatsapp/dispatch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ text }),
        });
        if (res.ok) {
          const body = (await res.json()) as { dispatched?: boolean; group_name?: string };
          if (body.dispatched) {
            notify(`Sent directly to WhatsApp group: ${body.group_name || whatsappGroup.group_name}`);
            return;
          }
        }
      } catch {
        // Fallback cleanly to manual WhatsApp share picker
      }
    }

    const result = await shareViaWhatsApp(
      {
        managerDigits: managerPhone,
        groupUrl: whatsappGroup?.invite_url,
        target: whatsappTarget,
      },
      text,
      photo
    );
    if (!result.sent && result.reason === 'missing_destination') {
      notify('Connect a WhatsApp group or set Manager WhatsApp in Setup or Settings first.');
    } else if (result.sent && result.mode === 'group') {
      notify(
        `Report ready — tap "${whatsappGroup?.group_name || 'your WhatsApp group'}" in WhatsApp to post.`
      );
    }
  };

  const handleSendDailyReport = () => {
    const td = dayStr(new Date());
    const todayItems = entries.filter((x) => dayStr(x.time) === td).slice().reverse();
    if (todayItems.length === 0) {
      notify('No entries logged today yet.');
      return;
    }
    const visitsCount = todayItems.filter((x) => x.type === 'Visit').length;
    const callsCount = todayItems.length - visitsCount;
    const cov = computeTodayCoverage(plan, entries);
    const covLine = cov.total > 0 ? `\nPlan: ${cov.done}/${cov.total} covered` : '';
    const report = `*ONOS – Daily Report*\n${repName || 'Field Rep'} · ${new Date().toLocaleDateString()}\nVisits: ${visitsCount} | Calls: ${callsCount} | Target: ${targets.visits}/${targets.calls}${covLine}\n\n${todayItems.map(formatEntryLine).join('\n\n')}`;
    void sendWhatsAppText(report);
  };

  // Profile, Products, Plan, Backup Handlers
  const handleSaveOnboarding = (mgr: string, rep: string, visits: number, calls: number) => {
    setManagerPhone(mgr);
    setRepName(rep);
    const nextTargets = { visits, calls };
    setTargets(nextTargets);
    localStorage.setItem(STORAGE_KEYS.managerPhone, mgr);
    localStorage.setItem(STORAGE_KEYS.repName, rep);
    safeJsonSave(STORAGE_KEYS.targets, nextTargets);
    notify('Setup saved.');
    queueSync();
  };

  const handleSaveProfileAndTargets = (rep: string, mgr: string, nextTargets: Targets) => {
    setRepName(rep);
    setManagerPhone(mgr);
    setTargets(nextTargets);
    localStorage.setItem(STORAGE_KEYS.repName, rep);
    localStorage.setItem(STORAGE_KEYS.managerPhone, mgr);
    safeJsonSave(STORAGE_KEYS.targets, nextTargets);
    queueSync();
  };

  const handleUpdateProducts = (next: string[]) => {
    setProducts(next);
    safeJsonSave(STORAGE_KEYS.products, next);
  };

  const handleUpdatePlan = (next: PlanGroup[]) => {
    setPlan(next);
    safeJsonSave(STORAGE_KEYS.plan, next);
  };

  const handleExportBackup = () => {
    const payload = {
      data: entries,
      plan,
      products,
      targets,
      mgr: managerPhone,
      whatsappGroup,
      repName,
      ts: new Date().toISOString(),
    };
    downloadBlob(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      `onos-backup-${dayStr(new Date())}.json`
    );
    notify('JSON backup downloaded.');
  };

  const handleImportBackup = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<{
          data: VisitEntry[];
          plan: PlanGroup[];
          products: string[];
          targets: Targets;
          mgr: string;
          whatsappGroup: WhatsAppGroupConfig | null;
          repName: string;
        }>;
        if (Array.isArray(parsed.data)) {
          const res = persistEntriesWithQuotaGuard(STORAGE_KEYS.entries, parsed.data);
          setEntries(res.entries);
        }
        if (Array.isArray(parsed.plan)) {
          setPlan(parsed.plan);
          safeJsonSave(STORAGE_KEYS.plan, parsed.plan);
        }
        if (Array.isArray(parsed.products)) {
          setProducts(parsed.products);
          safeJsonSave(STORAGE_KEYS.products, parsed.products);
        }
        if (parsed.targets) {
          setTargets(parsed.targets);
          safeJsonSave(STORAGE_KEYS.targets, parsed.targets);
        }
        if (typeof parsed.mgr === 'string') {
          setManagerPhone(parsed.mgr);
          localStorage.setItem(STORAGE_KEYS.managerPhone, parsed.mgr);
        }
        if (parsed.whatsappGroup && parsed.whatsappGroup.invite_url) {
          setWhatsappGroup(parsed.whatsappGroup);
          safeJsonSave(STORAGE_KEYS.whatsappGroup, parsed.whatsappGroup);
        }
        if (typeof parsed.repName === 'string') {
          setRepName(parsed.repName);
          localStorage.setItem(STORAGE_KEYS.repName, parsed.repName);
        }
        notify('Backup restored.');
        queueSync();
      } catch {
        notify('Invalid backup JSON file.');
      }
    };
    reader.readAsText(file);
  };

  const handleToggleNotifications = (enabled: boolean) => {
    setNotificationsEnabled(enabled);
    localStorage.setItem(STORAGE_KEYS.notifications, enabled ? '1' : '0');
    if (enabled && 'Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission();
    }
    notify(enabled ? 'Evening reminders enabled.' : 'Evening reminders turned off.');
  };

  const handleDisablePin = () => {
    setConfirmState({
      title: 'Disable PIN lock',
      message: 'Remove the 4-digit PIN lock from this device?',
      confirmLabel: 'Disable PIN',
      destructive: true,
      onConfirm: () => {
        localStorage.removeItem(STORAGE_KEYS.pin);
        setStoredPinHash(null);
        setConfirmState(null);
        notify('PIN lock removed.');
      },
    });
  };

  const handleRequestResetDefaults = () => {
    setConfirmState({
      title: 'Reset plan & products',
      message:
        'Restore the original ONOS product catalog and weekly doctor routes? Your logged visits will remain untouched.',
      confirmLabel: 'Reset defaults',
      destructive: true,
      onConfirm: () => {
        localStorage.removeItem(STORAGE_KEYS.plan);
        localStorage.removeItem(STORAGE_KEYS.products);
        setPlan(structuredClone(DEFAULT_PLAN));
        setProducts([...DEFAULT_PRODUCTS]);
        setConfirmState(null);
        notify('Default products and weekly plan restored.');
      },
    });
  };

  // Render Android Install Center without forcing sign-in if navigated via /android
  if ((!authToken || !currentUser) && activeTab === 'android') {
    return (
      <div className="relative min-h-screen bg-[#F6F8FB] px-4 py-8 text-slate-900 sm:px-6 dark:bg-[#0B0D18] dark:text-slate-100">
        <div
          aria-hidden="true"
          className="no-print pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
        >
          <img
            src="/src/assets/images/mirik_bg_4k_1796204413566.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-center opacity-90 dark:opacity-10"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-white/30 via-transparent to-[#F6F8FB]/75 dark:from-[#0B0D18]/45 dark:via-transparent dark:to-[#0B0D18]/85" />
        </div>
        <div className="relative z-10">
          <AndroidInstallView
            onBack={() => {
              setActiveTab('log');
              window.history.pushState(null, '', '/');
            }}
            onNotify={notify}
          />
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  // Render Portal Login if not authenticated
  if (!authToken || !currentUser) {
    const initialRole =
      typeof window !== 'undefined' && window.location.pathname.startsWith('/manager')
        ? 'manager'
        : 'rep';
    return (
      <>
        <AuthPortal
          initialRole={initialRole}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((prev) => !prev)}
          onAuthSuccess={handleAuthSuccess}
          onOpenAndroidInstall={() => {
            setActiveTab('android');
            window.history.pushState(null, '', '/android');
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="relative min-h-screen bg-[#F6F8FB] text-slate-900 dark:bg-[#0B0D18] dark:text-slate-100">
      <div
        aria-hidden="true"
        className="no-print pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      >
        <img
          src="/src/assets/images/mirik_bg_4k_1796204413566.jpg"
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-center opacity-90 dark:opacity-10"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-white/25 via-transparent to-[#F6F8FB]/75 dark:from-[#0B0D18]/45 dark:via-transparent dark:to-[#0B0D18]/85" />
      </div>

      <Header
        user={currentUser}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onPrimaryAction={() => {
          if (currentUser.role === 'manager' && activeTab === 'manager') {
            exportEntriesCsv(entries, repName);
            notify('Exported local entries CSV.');
          } else {
            handleSendDailyReport();
          }
        }}
        lang={lang}
      />

      <main className="relative z-10 mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {activeTab === 'log' && (
          <FieldLogView
            entries={entries}
            plan={plan}
            products={products}
            targets={targets}
            managerPhone={managerPhone}
            whatsappGroup={whatsappGroup}
            whatsappTarget={whatsappTarget}
            onChangeWhatsAppTarget={handleChangeWhatsAppTarget}
            repName={repName || currentUser.name}
            lang={lang}
            darkMode={darkMode}
            syncStatus={syncStatus}
            isSyncing={isSyncing}
            livePos={livePos}
            isWatchingLoc={isWatchingLoc}
            locMessage={locMessage}
            locError={locError}
            onToggleLanguage={setLang}
            onToggleDarkMode={() => setDarkMode((prev) => !prev)}
            onSyncNow={() => void syncNow()}
            onSaveOnboarding={handleSaveOnboarding}
            onStartLiveLoc={handleStartLiveLoc}
            onStopLiveLoc={handleStopLiveLoc}
            onOneShotLoc={handleOneShotLoc}
            onShareLiveLoc={(pos) => {
              void sendWhatsAppText(
                `📍 ${repName || currentUser.name} location (${new Date(pos.t || Date.now()).toLocaleTimeString()}): https://www.google.com/maps?q=${pos.lat},${pos.lng}`
              );
            }}
            onSaveEntry={handleSaveEntry}
            onDeleteEntry={handleDeleteEntry}
            onShareEntryWA={(entry) => {
              void sendWhatsAppText(
                `ONOS – ${formatEntryLine(entry)}${repName ? `\n— ${repName}` : ''}`,
                entry.photo
              );
            }}
            onSendDailyWA={handleSendDailyReport}
            onExportCsv={() => {
              if (entries.length === 0) {
                notify('No entries to export.');
                return;
              }
              exportEntriesCsv(entries, repName || currentUser.name);
              notify('CSV exported.');
            }}
            onOpenDoctorHistory={(name) => setHistoryDoctor(name)}
            onClearOneShotPos={handleClearOneShotPos}
            onSignOut={handleSignOut}
            onNotify={notify}
          />
        )}

        {activeTab === 'weekly' && (
          <WeeklySummaryView
            entries={entries}
            repName={repName || currentUser.name}
            lang={lang}
            onShareWeeklyWA={(text) => void sendWhatsAppText(text)}
          />
        )}

        {activeTab === 'manager' && currentUser.role === 'manager' && (
          <ManagerDashboardView
            authToken={authToken}
            currentUser={currentUser}
            onWhatsAppGroupSynced={(cfg) => {
              setWhatsappGroup(cfg);
              if (cfg) {
                safeJsonSave(STORAGE_KEYS.whatsappGroup, cfg);
              } else {
                localStorage.removeItem(STORAGE_KEYS.whatsappGroup);
              }
            }}
            onShareTeamSummaryWA={(text) => void sendWhatsAppText(text)}
            onSignOut={handleSignOut}
            onNotify={notify}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            products={products}
            plan={plan}
            targets={targets}
            repName={repName || currentUser.name}
            managerPhone={managerPhone}
            whatsappGroup={whatsappGroup}
            whatsappTarget={whatsappTarget}
            isManager={currentUser.role === 'manager'}
            hasPin={Boolean(storedPinHash)}
            notificationsEnabled={notificationsEnabled}
            syncStatus={syncStatus}
            isSyncing={isSyncing}
            lang={lang}
            onUpdateProducts={handleUpdateProducts}
            onUpdatePlan={handleUpdatePlan}
            onSaveProfileAndTargets={handleSaveProfileAndTargets}
            onSaveWhatsAppGroup={handleSaveWhatsAppGroup}
            onChangeWhatsAppTarget={handleChangeWhatsAppTarget}
            onSyncNow={() => void syncNow()}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onEnablePin={() => {
              setPinMode('set');
              setPinModalOpen(true);
            }}
            onDisablePin={handleDisablePin}
            onToggleNotifications={handleToggleNotifications}
            onRequestResetDefaults={handleRequestResetDefaults}
            onOpenAndroidInstall={() => handleSelectTab('android')}
            onDone={() => handleSelectTab(currentUser.role === 'manager' ? 'manager' : 'log')}
          />
        )}

        {activeTab === 'android' && (
          <AndroidInstallView
            onBack={() => handleSelectTab('settings')}
            onNotify={notify}
          />
        )}
      </main>

      <footer className="no-print relative z-10 mx-auto mt-10 max-w-7xl border-t border-slate-200 px-4 py-6 text-xs text-slate-500 sm:px-6 dark:border-[#252A42] dark:text-slate-400">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <span>ONOS BY MIRIK LIFE SCIENCES</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => handleSelectTab('log')}
              className="hover:text-slate-900 dark:hover:text-slate-100"
            >
              Field Log
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('weekly')}
              className="hover:text-slate-900 dark:hover:text-slate-100"
            >
              Weekly
            </button>
            {currentUser.role === 'manager' && (
              <button
                type="button"
                onClick={() => handleSelectTab('manager')}
                className="hover:text-slate-900 dark:hover:text-slate-100"
              >
                Manager
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSelectTab('settings')}
              className="hover:text-slate-900 dark:hover:text-slate-100"
            >
              Settings
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('android')}
              className="hover:text-slate-900 dark:hover:text-slate-100"
            >
              Android APK
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="hover:text-slate-900 dark:hover:text-slate-100"
            >
              Sign out
            </button>
          </div>
        </div>
      </footer>

      <DoctorHistoryModal
        doctorName={historyDoctor}
        entries={entries}
        onClose={() => setHistoryDoctor(null)}
      />

      <PinLockModal
        key={`${pinModalOpen}-${pinMode}`}
        open={pinModalOpen}
        initialMode={pinMode}
        storedPinHash={storedPinHash}
        onUnlock={() => setPinModalOpen(false)}
        onSetPinSuccess={(pinHash) => {
          localStorage.setItem(STORAGE_KEYS.pin, pinHash);
          setStoredPinHash(pinHash);
          setPinModalOpen(false);
          notify('4-digit PIN enabled.');
        }}
        onCancelSet={() => setPinModalOpen(false)}
        onClearPinAndUnlock={() => {
          localStorage.removeItem(STORAGE_KEYS.pin);
          setStoredPinHash(null);
          setPinModalOpen(false);
          notify('PIN cleared.');
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        message={confirmState?.message ?? ''}
        confirmLabel={confirmState?.confirmLabel ?? 'Confirm'}
        destructive={confirmState?.destructive}
        onConfirm={() => confirmState?.onConfirm()}
        onCancel={() => setConfirmState(null)}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed right-4 bottom-4 z-40 rounded-xl border border-slate-200 bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-lg dark:border-[#252A42] dark:bg-indigo-600"
        >
          {toast}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
