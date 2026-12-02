import { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  LocateFixed,
  LogOut,
  MapPin,
  MessageCircle,
  Moon,
  Navigation,
  RefreshCw,
  Search,
  Send,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ActivityFilter,
  DayName,
  EntryType,
  GeoPos,
  Language,
  PlanGroup,
  Targets,
  VisitEntry,
  WhatsAppGroupConfig,
  WhatsAppTargetMode,
} from '../types';
import { DAYS, I18N, NOTE_TEMPLATES, WORK_DAYS } from '../data/defaults';
import {
  compressPhotoFile,
  computeTodayCoverage,
  dayStr,
  norm,
  openWhatsAppGroupInvite,
  parsePlanTime,
} from '../utils/helpers';

interface FieldLogViewProps {
  entries: VisitEntry[];
  plan: PlanGroup[];
  products: string[];
  targets: Targets;
  managerPhone: string;
  whatsappGroup: WhatsAppGroupConfig | null;
  whatsappTarget: WhatsAppTargetMode;
  onChangeWhatsAppTarget: (next: WhatsAppTargetMode) => void;
  repName: string;
  lang: Language;
  darkMode: boolean;
  syncStatus: string;
  isSyncing: boolean;
  livePos: GeoPos | null;
  isWatchingLoc: boolean;
  locMessage: string;
  locError: boolean;
  onToggleLanguage: (lang: Language) => void;
  onToggleDarkMode: () => void;
  onSyncNow: () => void;
  onSaveOnboarding: (mgr: string, rep: string, visits: number, calls: number) => void;
  onStartLiveLoc: () => void;
  onStopLiveLoc: () => void;
  onOneShotLoc: () => void;
  onShareLiveLoc: (pos: GeoPos) => void;
  onSaveEntry: (
    draft: {
      id?: string;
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
  ) => boolean;
  onDeleteEntry: (entry: VisitEntry) => void;
  onShareEntryWA: (entry: VisitEntry) => void;
  onSendDailyWA: () => void;
  onExportCsv: () => void;
  onOpenDoctorHistory: (doctorName: string) => void;
  onClearOneShotPos: () => void;
  onSignOut: () => void;
  onNotify: (text: string) => void;
}

export function FieldLogView({
  entries,
  plan,
  products,
  targets,
  managerPhone,
  whatsappGroup,
  whatsappTarget,
  onChangeWhatsAppTarget,
  repName,
  lang,
  darkMode,
  syncStatus,
  isSyncing,
  livePos,
  isWatchingLoc,
  locMessage,
  locError,
  onToggleLanguage,
  onToggleDarkMode,
  onSyncNow,
  onSaveOnboarding,
  onStartLiveLoc,
  onStopLiveLoc,
  onOneShotLoc,
  onShareLiveLoc,
  onSaveEntry,
  onDeleteEntry,
  onShareEntryWA,
  onSendDailyWA,
  onExportCsv,
  onOpenDoctorHistory,
  onClearOneShotPos,
  onSignOut,
  onNotify,
}: FieldLogViewProps) {
  const t = I18N[lang];
  const todayDayName = DAYS[new Date().getDay()];
  const initialPlanDay: Exclude<DayName, 'Sunday'> =
    todayDayName === 'Sunday' ? 'Monday' : (todayDayName as Exclude<DayName, 'Sunday'>);

  const [selectedPlanDay, setSelectedPlanDay] = useState<Exclude<DayName, 'Sunday'>>(initialPlanDay);

  // Onboarding state
  const [obMgr, setObMgr] = useState(managerPhone);
  const [obRep, setObRep] = useState(repName);
  const [obVisits, setObVisits] = useState(String(targets.visits));
  const [obCalls, setObCalls] = useState(String(targets.calls));
  const needsOnboard = (!managerPhone && !whatsappGroup?.invite_url) || !repName;

  // Log form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [entryType, setEntryType] = useState<EntryType>('Visit');
  const [doctor, setDoctor] = useState('');
  const [clinic, setClinic] = useState('');
  const [selectedProds, setSelectedProds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [followUp, setFollowUp] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [editingPos, setEditingPos] = useState<GeoPos | null>(null);

  // Activity filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<ActivityFilter>('All');
  const [showAllDays, setShowAllDays] = useState(false);

  const formRef = useRef<HTMLDivElement>(null);
  const doctorInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const todayStr = dayStr(new Date());
  const todayFormatted = new Date().toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  // Lookup map for doctor -> clinic autocomplete
  const doctorDirectory = useMemo(() => {
    const clinicMap = new Map<string, string>();
    const namesMap = new Map<string, string>();
    for (const group of plan) {
      for (const row of group.l) {
        const key = norm(row[0]);
        if (key && !namesMap.has(key)) namesMap.set(key, row[0]);
        if (key && row[1] && !clinicMap.has(key)) clinicMap.set(key, row[1]);
      }
    }
    for (const entry of entries) {
      const key = norm(entry.doctor);
      if (key && !namesMap.has(key)) namesMap.set(key, entry.doctor);
      if (key && entry.clinic && !clinicMap.has(key)) clinicMap.set(key, entry.clinic);
    }
    return {
      names: Array.from(namesMap.values()).sort((a, b) => a.localeCompare(b)),
      clinicMap,
    };
  }, [plan, entries]);

  const todayEntries = useMemo(
    () => entries.filter((item) => dayStr(item.time) === todayStr),
    [entries, todayStr]
  );

  const visitsToday = useMemo(
    () => todayEntries.filter((item) => item.type === 'Visit').length,
    [todayEntries]
  );

  const callsToday = useMemo(
    () => todayEntries.filter((item) => item.type === 'Call').length,
    [todayEntries]
  );

  const coverage = useMemo(() => computeTodayCoverage(plan, entries), [plan, entries]);

  const goalPercent = useMemo(() => {
    const vt = targets.visits || 0;
    const ct = targets.calls || 0;
    if (vt === 0 && ct === 0) return 0;
    if (vt > 0 && ct === 0) return Math.min(100, Math.round((100 * visitsToday) / vt));
    if (ct > 0 && vt === 0) return Math.min(100, Math.round((100 * callsToday) / ct));
    return Math.min(100, Math.round(100 * ((visitsToday / vt + callsToday / ct) / 2)));
  }, [targets, visitsToday, callsToday]);

  const loggedTodayDoctors = useMemo(() => {
    const set = new Set<string>();
    for (const e of todayEntries) {
      set.add(norm(e.doctor));
    }
    return set;
  }, [todayEntries]);

  const planGroupsForSelectedDay = useMemo(
    () => plan.filter((g) => g.d === selectedPlanDay),
    [plan, selectedPlanDay]
  );

  const filteredActivity = useMemo(() => {
    let rows = showAllDays ? entries : todayEntries;
    if (filter === 'Follow-up') {
      rows = rows.filter((item) => item.follow_up);
    } else if (filter !== 'All') {
      rows = rows.filter((item) => item.type === filter);
    }
    if (searchQuery.trim()) {
      const q = norm(searchQuery);
      rows = rows.filter((item) =>
        norm(`${item.doctor} ${item.clinic} ${item.prods.join(' ')} ${item.notes}`).includes(q)
      );
    }
    return rows;
  }, [entries, todayEntries, showAllDays, filter, searchQuery]);

  const activePos = livePos ?? editingPos;

  const handleDoctorInput = (val: string) => {
    setDoctor(val);
    const matchedClinic = doctorDirectory.clinicMap.get(norm(val));
    if (matchedClinic && !clinic) {
      setClinic(matchedClinic);
    }
  };

  const toggleProduct = (prod: string) => {
    setSelectedProds((prev) =>
      prev.includes(prod) ? prev.filter((item) => item !== prod) : [...prev, prod]
    );
  };

  const appendTemplate = (tpl: string) => {
    setNotes((prev) => (prev ? `${prev}\n${tpl}` : tpl));
  };

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const compressed = await compressPhotoFile(file);
      setPhoto(compressed);
    } catch {
      onNotify('Could not process photo file.');
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setEntryType('Visit');
    setDoctor('');
    setClinic('');
    setSelectedProds([]);
    setNotes('');
    setFollowUp(false);
    setPhoto(null);
    setEditingPos(null);
    if (photoInputRef.current) photoInputRef.current.value = '';
    if (!isWatchingLoc) onClearOneShotPos();
  };

  const handleSubmitForm = () => {
    const cleanDoctor = doctor.trim();
    if (!cleanDoctor) {
      onNotify(lang === 'ur' ? 'ڈاکٹر کا نام درج کریں۔' : 'Please enter the doctor name.');
      doctorInputRef.current?.focus();
      return;
    }

    const saved = onSaveEntry(
      {
        type: entryType,
        doctor: cleanDoctor,
        clinic: clinic.trim(),
        notes: notes.trim(),
        prods: selectedProds,
        photo,
        pos: activePos,
        follow_up: followUp,
      },
      editingId
    );

    if (saved) {
      resetForm();
    }
  };

  const handleStartEdit = (entry: VisitEntry) => {
    setEditingId(entry.id);
    setEntryType(entry.type);
    setDoctor(entry.doctor);
    setClinic(entry.clinic);
    setNotes(entry.notes);
    setFollowUp(entry.follow_up);
    setSelectedProds([...entry.prods]);
    setPhoto(entry.photo);
    setEditingPos(entry.pos);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    onNotify('Editing entry');
  };

  const handleQuickLogFromPlan = (docName: string, docClinic: string) => {
    setEditingId(null);
    setEntryType('Visit');
    setDoctor(docName);
    setClinic(docClinic);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => doctorInputRef.current?.focus(), 200);
  };

  return (
    <div className="space-y-6">
      {/* Sub-header Utility Strip */}
      <section className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#252A42]">
        <div className="flex items-center gap-3">
          <img
            src="/src/assets/images/mirik_logo_4k_1796204413019.jpg"
            alt="Mirik Life Sciences"
            referrerPolicy="no-referrer"
            className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-0.5 dark:border-[#252A42]"
          />
          <div>
            <p className="text-xs font-medium tracking-wide text-slate-500 dark:text-slate-400">
              {t.brand}
              {repName ? ` · ${repName}` : ''}
            </p>
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
              {todayFormatted}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">{syncStatus}</span>

          <button
            type="button"
            onClick={onSyncNow}
            disabled={isSyncing}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>

          <div
            className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-[#252A42] dark:bg-[#141728]"
            role="group"
            aria-label="Language"
          >
            <button
              type="button"
              onClick={() => onToggleLanguage('en')}
              className={`min-h-[36px] rounded-md px-2.5 text-xs font-semibold transition-colors ${
                lang === 'en'
                  ? 'bg-[#2e3192] text-white dark:bg-indigo-500'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onToggleLanguage('ur')}
              className={`min-h-[36px] rounded-md px-2.5 text-xs font-semibold transition-colors ${
                lang === 'ur'
                  ? 'bg-[#2e3192] text-white dark:bg-indigo-500'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              اردو
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </section>

      {/* Onboarding Banner when Manager WhatsApp or Rep Name is unset */}
      {needsOnboard && (
        <section className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5 dark:border-indigo-900/60 dark:bg-indigo-950/30">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-lg">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {t.welcome}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t.welcomeSub}</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Your Name
                </label>
                <input
                  type="text"
                  value={obRep}
                  onChange={(e) => setObRep(e.target.value)}
                  placeholder="e.g. NaimatUllah"
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Manager WhatsApp
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  value={obMgr}
                  onChange={(e) => setObMgr(e.target.value)}
                  placeholder="923001234567"
                  className="font-mono min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Visits/day
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={obVisits}
                    onChange={(e) => setObVisits(e.target.value)}
                    className="font-mono min-h-[44px] w-20 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Calls/day
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={obCalls}
                    onChange={(e) => setObCalls(e.target.value)}
                    className="font-mono min-h-[44px] w-20 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onSaveOnboarding(
                    obMgr.replace(/\D/g, ''),
                    obRep.trim(),
                    Math.max(0, Number(obVisits) || 0),
                    Math.max(0, Number(obCalls) || 0)
                  )
                }
                className="min-h-[44px] rounded-lg bg-[#2e3192] px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap hover:bg-[#232675] dark:bg-indigo-500 dark:hover:bg-indigo-600"
              >
                Save & Start
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 4-Column KPI Strip + Goal Progress */}
      <section aria-label="Daily overview">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#252A42] dark:bg-[#141728]">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.visitsToday}</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#2e3192] tabular-nums dark:text-indigo-300">
              {visitsToday}
              <span className="text-sm font-normal text-slate-400"> / {targets.visits}</span>
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#252A42] dark:bg-[#141728]">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.callsToday}</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#2e3192] tabular-nums dark:text-indigo-300">
              {callsToday}
              <span className="text-sm font-normal text-slate-400"> / {targets.calls}</span>
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#252A42] dark:bg-[#141728]">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.planCoverage}</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
              {coverage.done}
              <span className="text-sm font-normal text-slate-400"> / {coverage.total}</span>
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#252A42] dark:bg-[#141728]">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t.allTime}</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
              {entries.length}
            </p>
          </div>
        </div>

        <div className="mt-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-[#252A42] dark:bg-[#141728]">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-200">{t.todayGoal}</span>
            <span className="font-mono text-slate-600 tabular-nums dark:text-slate-300">
              {visitsToday}/{targets.visits} visits · {callsToday}/{targets.calls} calls · {goalPercent}%
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-[#6fb03f] transition-[width] duration-300"
              style={{ width: `${goalPercent}%` }}
            />
          </div>
        </div>
      </section>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Column: Log Visit / Call Form */}
        <section
          ref={formRef}
          aria-label="Log visit or call"
          className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-[#252A42] dark:bg-[#141728]"
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {editingId ? 'Edit Logged Entry' : 'New Field Entry'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              >
                {t.cancelEdit}
              </button>
            )}
          </div>

          {/* Visit vs Call Segmented Toggle */}
          <div
            className="grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-[#252A42] dark:bg-[#0B0D18]"
            role="tablist"
            aria-label="Entry type"
          >
            <button
              type="button"
              role="tab"
              aria-selected={entryType === 'Visit'}
              onClick={() => setEntryType('Visit')}
              className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
                entryType === 'Visit'
                  ? 'bg-[#2e3192] text-white dark:bg-indigo-500'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {t.visitBtn}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={entryType === 'Call'}
              onClick={() => setEntryType('Call')}
              className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
                entryType === 'Call'
                  ? 'bg-[#2e3192] text-white dark:bg-indigo-500'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {t.callBtn}
            </button>
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <label htmlFor="doc-name" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.doctor}
              </label>
              <input
                ref={doctorInputRef}
                id="doc-name"
                list="doctor-datalist"
                value={doctor}
                onChange={(e) => handleDoctorInput(e.target.value)}
                placeholder="Doctor name"
                autoComplete="off"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2e3192] focus:bg-white focus:outline-none dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100 dark:focus:border-indigo-400"
              />
              <datalist id="doctor-datalist">
                {doctorDirectory.names.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="clinic-name" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.clinic}
              </label>
              <input
                id="clinic-name"
                value={clinic}
                onChange={(e) => setClinic(e.target.value)}
                placeholder="Clinic, hospital, or area"
                autoComplete="off"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2e3192] focus:bg-white focus:outline-none dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100 dark:focus:border-indigo-400"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.productsDiscussed}
              </span>
              {products.length === 0 ? (
                <p className="text-xs text-slate-400">No products configured. Add products in Settings.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {products.map((prod) => {
                    const active = selectedProds.includes(prod);
                    return (
                      <button
                        key={prod}
                        type="button"
                        onClick={() => toggleProduct(prod)}
                        aria-pressed={active}
                        className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#6fb03f] bg-[#6fb03f] text-slate-950 font-semibold'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {prod.replace(/^ONOS\s+/i, '')}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="visit-notes" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.notes}
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {NOTE_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    onClick={() => appendTemplate(tpl)}
                    className="min-h-[36px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    + {tpl}
                  </button>
                ))}
              </div>
              <textarea
                id="visit-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                placeholder="Doctor feedback, sample requests, stock notes…"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2e3192] focus:bg-white focus:outline-none dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100 dark:focus:border-indigo-400"
              />
            </div>

            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={followUp}
                onChange={(e) => setFollowUp(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#2e3192] focus:ring-[#2e3192]"
              />
              <span>{t.follow}</span>
            </label>

            {/* Photo Upload / Camera */}
            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.picture}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-200 dark:hover:bg-slate-800">
                  <Camera className="h-4 w-4" />
                  <span>Take / Upload photo</span>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => handlePhotoUpload(e.target.files?.[0])}
                    className="sr-only"
                  />
                </label>
                {photo && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhoto(null);
                      if (photoInputRef.current) photoInputRef.current.value = '';
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-[#252A42] dark:text-red-400 dark:hover:bg-red-950/30"
                  >
                    <X className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
              </div>
              {photo && (
                <img
                  src={photo}
                  alt="Visit attachment preview"
                  referrerPolicy="no-referrer"
                  className="mt-3 max-h-44 rounded-xl border border-slate-200 object-cover dark:border-[#252A42]"
                />
              )}
            </div>

            {/* GPS Location Capture */}
            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.location}
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={isWatchingLoc ? onStopLiveLoc : onStartLiveLoc}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                    isWatchingLoc
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{isWatchingLoc ? 'Stop live GPS' : 'Start live GPS'}</span>
                </button>
                <button
                  type="button"
                  onClick={onOneShotLoc}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <LocateFixed className="h-3.5 w-3.5" />
                  <span>One-shot fix</span>
                </button>
                {activePos && (
                  <button
                    type="button"
                    onClick={() => onShareLiveLoc(activePos)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-[#25a244] hover:bg-emerald-50 dark:border-[#252A42] dark:bg-[#0B0D18] dark:hover:bg-emerald-950/30"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send location</span>
                  </button>
                )}
              </div>
              <p
                className={`mt-2 font-mono text-xs tabular-nums ${
                  locError ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {editingPos && !livePos
                  ? `Saved: ${editingPos.lat}, ${editingPos.lng} (±${editingPos.acc} m)`
                  : locMessage}
              </p>
            </div>

            {/* Submit Actions */}
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleSubmitForm}
                className="min-h-[48px] flex-1 rounded-xl bg-[#2e3192] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#232675] dark:bg-indigo-500 dark:hover:bg-indigo-600"
              >
                {editingId ? t.saveChanges : t.saveEntry}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-[48px] rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-[#252A42] dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {t.cancelEdit}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Right Column: Weekly Plan + Activity Feed */}
        <div className="space-y-6 lg:col-span-7">
          {/* Weekly & Today's Route Plan */}
          <section
            aria-label="Route plan"
            className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-[#252A42] dark:bg-[#141728]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {selectedPlanDay === todayDayName
                    ? `${t.todayPlan} (${coverage.done}/${coverage.total})`
                    : `${selectedPlanDay}'s plan`}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Tap Log to auto-fill the form, or Navigate to open Google Maps directions.
                </p>
              </div>
            </div>

            {/* Mon - Sat Tabs */}
            <div className="mt-3 grid grid-cols-6 gap-1.5" role="tablist" aria-label="Days of week">
              {WORK_DAYS.map((day) => {
                const active = selectedPlanDay === day;
                return (
                  <button
                    key={day}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedPlanDay(day)}
                    className={`min-h-[44px] rounded-lg border text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#2e3192] bg-[#2e3192] text-white dark:border-indigo-500 dark:bg-indigo-500'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {day.slice(0, 3)}
                  </button>
                );
              })}
            </div>

            {/* Area-grouped Doctor List */}
            <div className="mt-4 space-y-4">
              {planGroupsForSelectedDay.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                  No doctors scheduled for {selectedPlanDay}.
                </p>
              ) : (
                planGroupsForSelectedDay.map((group) => (
                  <div key={`${group.d}-${group.a}`}>
                    <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-emerald-700 dark:text-emerald-400">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{group.a}</span>
                    </h3>
                    <div className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-[#252A42] dark:border-[#252A42]">
                      {group.l.map((row, idx) => {
                        const [docName, docClinic, docTime] = row;
                        const isToday = selectedPlanDay === todayDayName;
                        const completed = isToday && loggedTodayDoctors.has(norm(docName));
                        const parsedTime = parsePlanTime(docTime);
                        const missed = isToday && !completed && Boolean(parsedTime && new Date() > parsedTime!);
                        const navUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                          `${docClinic} ${group.a}`.trim()
                        )}`;

                        return (
                          <div
                            key={`${docName}-${idx}`}
                            className={`flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between ${
                              missed ? 'opacity-70' : ''
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onOpenDoctorHistory(docName)}
                                  className="text-left text-sm font-semibold text-slate-900 hover:underline dark:text-slate-100"
                                >
                                  {docName}
                                </button>
                                {completed && (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    Completed
                                  </span>
                                )}
                                {missed && (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-400">
                                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                    Missed
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                {docTime || 'No time set'}
                                {docClinic ? ` · ${docClinic}` : ''}
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <a
                                href={navUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Navigate</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => handleQuickLogFromPlan(docName, docClinic)}
                                className="inline-flex min-h-[40px] items-center rounded-lg bg-[#2e3192] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#232675] dark:bg-indigo-500 dark:hover:bg-indigo-600"
                              >
                                Log
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Activity Feed */}
          <section
            aria-label="Activity log"
            className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-[#252A42] dark:bg-[#141728]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {showAllDays ? t.allActivity : t.activity}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAllDays((prev) => !prev)}
                  className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {showAllDays ? t.showTodayOnly : t.showAllDays}
                </button>
                <button
                  type="button"
                  onClick={onExportCsv}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.exportCsv}</span>
                </button>
              </div>
            </div>

            {/* Search & Filter Controls */}
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.search}
                  aria-label="Search activity"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2e3192] focus:bg-white focus:outline-none dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
                />
              </div>

              <div
                className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-[#252A42] dark:bg-[#0B0D18]"
                role="group"
                aria-label="Filter entries"
              >
                {(['All', 'Visit', 'Call', 'Follow-up'] as ActivityFilter[]).map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={filter === item}
                    onClick={() => setFilter(item)}
                    className={`min-h-[36px] rounded-lg px-3 text-xs font-medium whitespace-nowrap transition-colors ${
                      filter === item
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#141728] dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            {/* Entries List */}
            <div className="mt-4 divide-y divide-slate-200 dark:divide-[#252A42]" role="list">
              {filteredActivity.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {entries.length === 0
                      ? 'No visits or calls logged yet. Use the form on the left to log your first visit.'
                      : 'No entries match your current search or filter.'}
                  </p>
                </div>
              ) : (
                filteredActivity.map((entry) => {
                  const dt = new Date(entry.time);
                  return (
                    <article key={entry.id} role="listitem" className="flex gap-3.5 py-4 first:pt-2 last:pb-0">
                      {entry.photo && (
                        <img
                          src={entry.photo}
                          alt={`${entry.doctor} visit`}
                          referrerPolicy="no-referrer"
                          className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover dark:border-[#252A42]"
                        />
                      )}

                      <div className="min-w-0 flex-1">
                        {/* Unboxed clean typographic metadata line */}
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          <span className="font-semibold text-[#2e3192] dark:text-indigo-300">{entry.type}</span>
                          {entry.follow_up && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-amber-700 dark:text-amber-400">
                                Follow-up needed
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>
                            {showAllDays ? `${dt.toLocaleDateString()} ` : ''}
                            {dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          {entry.pos && (
                            <>
                              <span aria-hidden="true">·</span>
                              <a
                                href={`https://www.google.com/maps?q=${entry.pos.lat},${entry.pos.lng}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-medium text-[#2e3192] hover:underline dark:text-indigo-300"
                              >
                                Map
                              </a>
                            </>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenDoctorHistory(entry.doctor)}
                          className="mt-1 text-left font-display text-sm font-bold text-slate-900 hover:underline dark:text-slate-100"
                        >
                          {entry.doctor}
                        </button>

                        {entry.clinic && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">{entry.clinic}</p>
                        )}

                        {entry.notes && (
                          <p className="mt-1 text-sm text-slate-800 dark:text-slate-200">{entry.notes}</p>
                        )}

                        {entry.prods.length > 0 && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Products: {entry.prods.join(', ')}
                          </p>
                        )}

                        {entry.pos && (
                          <p className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
                            {entry.pos.lat}, {entry.pos.lng}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-start gap-1">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(entry)}
                          aria-label={`Edit ${entry.doctor}`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onShareEntryWA(entry)}
                          aria-label={`Send ${entry.doctor} to WhatsApp`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[#25a244] hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                        >
                          <Send className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteEntry(entry)}
                          aria-label={`Delete ${entry.doctor}`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {(todayEntries.length > 0 || Boolean(whatsappGroup?.invite_url)) && (
              <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-[#252A42]">
                {whatsappGroup?.invite_url && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                      <MessageCircle className="h-3.5 w-3.5 text-[#25a244]" />
                      <span>
                        Group: <strong>{whatsappGroup.group_name}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => openWhatsAppGroupInvite(whatsappGroup.invite_url)}
                        className="inline-flex items-center gap-1 font-semibold text-[#25a244] hover:underline"
                      >
                        <span>Open</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>
                    {managerPhone && (
                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-[#252A42] dark:bg-[#0B0D18]">
                        <button
                          type="button"
                          onClick={() => onChangeWhatsAppTarget('group')}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                            whatsappTarget === 'group'
                              ? 'bg-[#25a244] text-white'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Group
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeWhatsAppTarget('manager')}
                          className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                            whatsappTarget === 'manager'
                              ? 'bg-[#2e3192] text-white'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Manager DM
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {todayEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={onSendDailyWA}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#25a244] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1f8a39]"
                  >
                    <Send className="h-4 w-4" />
                    <span>
                      {whatsappGroup?.invite_url && (whatsappTarget === 'group' || !managerPhone)
                        ? `Send today's report → ${whatsappGroup.group_name}`
                        : t.waToday}
                    </span>
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
