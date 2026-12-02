import { useRef, useState } from 'react';
import {
  Bell,
  Download,
  ExternalLink,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  DayName,
  Language,
  PlanGroup,
  Targets,
  WhatsAppGroupConfig,
  WhatsAppTargetMode,
} from '../types';
import { I18N, WORK_DAYS } from '../data/defaults';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  norm,
  normalizeWhatsAppGroupUrl,
  openWhatsAppGroupInvite,
  time12From24,
} from '../utils/helpers';

interface SettingsViewProps {
  products: string[];
  plan: PlanGroup[];
  targets: Targets;
  repName: string;
  managerPhone: string;
  whatsappGroup: WhatsAppGroupConfig | null;
  whatsappTarget: WhatsAppTargetMode;
  isManager: boolean;
  hasPin: boolean;
  notificationsEnabled: boolean;
  syncStatus: string;
  isSyncing: boolean;
  lang: Language;
  onUpdateProducts: (next: string[]) => void;
  onUpdatePlan: (next: PlanGroup[]) => void;
  onSaveProfileAndTargets: (repName: string, managerPhone: string, targets: Targets) => void;
  onSaveWhatsAppGroup: (
    next: {
      group_name: string;
      invite_url: string;
      default_target: WhatsAppTargetMode;
    } | null
  ) => Promise<boolean>;
  onChangeWhatsAppTarget: (next: WhatsAppTargetMode) => void;
  onSyncNow: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onEnablePin: () => void;
  onDisablePin: () => void;
  onToggleNotifications: (enabled: boolean) => void;
  onRequestResetDefaults: () => void;
  onOpenAndroidInstall: () => void;
  onDone: () => void;
}

export function SettingsView({
  products,
  plan,
  targets,
  repName,
  managerPhone,
  whatsappGroup,
  whatsappTarget,
  isManager,
  hasPin,
  notificationsEnabled,
  syncStatus,
  isSyncing,
  lang,
  onUpdateProducts,
  onUpdatePlan,
  onSaveProfileAndTargets,
  onSaveWhatsAppGroup,
  onChangeWhatsAppTarget,
  onSyncNow,
  onExportBackup,
  onImportBackup,
  onEnablePin,
  onDisablePin,
  onToggleNotifications,
  onRequestResetDefaults,
  onOpenAndroidInstall,
  onDone,
}: SettingsViewProps) {
  const t = I18N[lang];
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [newProduct, setNewProduct] = useState('');
  const [selectedDay, setSelectedDay] = useState<Exclude<DayName, 'Sunday'>>('Monday');
  const [newDocName, setNewDocName] = useState('');
  const [newDocClinic, setNewDocClinic] = useState('');
  const [newDocArea, setNewDocArea] = useState('');
  const [newDocTime, setNewDocTime] = useState('');
  const [newDocDays, setNewDocDays] = useState<Exclude<DayName, 'Sunday'>[]>([]);

  const [editRepName, setEditRepName] = useState(repName);
  const [editMgrPhone, setEditMgrPhone] = useState(managerPhone);
  const [editVisitsTarget, setEditVisitsTarget] = useState(String(targets.visits));
  const [editCallsTarget, setEditCallsTarget] = useState(String(targets.calls));
  const [editWaGroupName, setEditWaGroupName] = useState(whatsappGroup?.group_name ?? 'ONOS Field Team Group');
  const [editWaInviteUrl, setEditWaInviteUrl] = useState(whatsappGroup?.invite_url ?? '');
  const [savingWa, setSavingWa] = useState(false);
  const [feedback, setFeedback] = useState('');

  const importInputRef = useRef<HTMLInputElement>(null);

  const handleAddProduct = () => {
    const clean = newProduct.trim();
    if (!clean) return;
    if (!products.includes(clean)) {
      onUpdateProducts([...products, clean]);
    }
    setNewProduct('');
    setFeedback('Product added.');
  };

  const handleRemoveProduct = (index: number) => {
    const next = products.filter((_, idx) => idx !== index);
    onUpdateProducts(next);
  };

  const toggleTargetDay = (day: Exclude<DayName, 'Sunday'>) => {
    setNewDocDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  const handleAddDoctorToPlan = () => {
    const name = newDocName.trim();
    if (!name) {
      setFeedback('Enter a doctor name before adding to the plan.');
      return;
    }
    const targetDays = newDocDays.length > 0 ? newDocDays : [selectedDay];
    const area = newDocArea.trim() || 'My area';
    const row: [string, string, string] = [name, newDocClinic.trim(), time12From24(newDocTime)];

    const nextPlan = plan.map((g) => ({ ...g, l: g.l.map((r) => [...r] as [string, string, string]) }));
    for (const day of targetDays) {
      const existingGroup = nextPlan.find((g) => g.d === day && norm(g.a) === norm(area));
      if (existingGroup) {
        existingGroup.l.push([...row]);
      } else {
        nextPlan.push({ d: day, a: area, l: [[...row]] });
      }
    }

    onUpdatePlan(nextPlan);
    setNewDocName('');
    setNewDocClinic('');
    setNewDocTime('');
    setNewDocDays([]);
    setFeedback(`Added to ${targetDays.length} day${targetDays.length > 1 ? 's' : ''}.`);
  };

  const handleRemovePlannedDoctor = (groupIdx: number, rowIdx: number) => {
    const nextPlan: PlanGroup[] = [];
    plan.forEach((group, gIdx) => {
      if (gIdx !== groupIdx) {
        nextPlan.push(group);
        return;
      }
      const remaining = group.l.filter((_, rIdx) => rIdx !== rowIdx);
      if (remaining.length > 0) {
        nextPlan.push({ ...group, l: remaining });
      }
    });
    onUpdatePlan(nextPlan);
  };

  const handleSaveTargets = () => {
    onSaveProfileAndTargets(editRepName.trim(), editMgrPhone.replace(/\D/g, ''), {
      visits: Math.max(0, Number(editVisitsTarget) || 0),
      calls: Math.max(0, Number(editCallsTarget) || 0),
    });
    setFeedback('Targets and profile saved.');
  };

  const handleSaveGroup = async () => {
    const cleanName = editWaGroupName.trim();
    const validUrl = normalizeWhatsAppGroupUrl(editWaInviteUrl);
    if (!cleanName || !validUrl) {
      setFeedback('Enter a group name and a valid WhatsApp invite link (https://chat.whatsapp.com/...).');
      return;
    }
    setSavingWa(true);
    const ok = await onSaveWhatsAppGroup({
      group_name: cleanName,
      invite_url: validUrl,
      default_target: whatsappTarget,
    });
    setSavingWa(false);
    if (ok) {
      setEditWaInviteUrl(validUrl);
      setFeedback(
        isManager
          ? `Team WhatsApp group "${cleanName}" saved & synced.`
          : `WhatsApp group "${cleanName}" connected on this device.`
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#252A42]">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Configure catalog, routes, targets, backup, and security
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t.settings}
          </h1>
        </div>
        <button
          type="button"
          onClick={onDone}
          className="min-h-[44px] rounded-xl bg-[#2e3192] px-5 py-2 text-sm font-semibold text-white hover:bg-[#232675] dark:bg-indigo-500 dark:hover:bg-indigo-600"
        >
          Done
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
        >
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Targets, Profile & Sync */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-6 dark:border-[#252A42] dark:bg-[#141728]">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            {t.targets}
          </h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Your Name
              </label>
              <input
                type="text"
                value={editRepName}
                onChange={(e) => setEditRepName(e.target.value)}
                placeholder="e.g. NaimatUllah"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Manager WhatsApp
              </label>
              <input
                type="tel"
                inputMode="tel"
                value={editMgrPhone}
                onChange={(e) => setEditMgrPhone(e.target.value)}
                placeholder="923001234567"
                className="font-mono min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Visits / day target
              </label>
              <input
                type="number"
                min={0}
                value={editVisitsTarget}
                onChange={(e) => setEditVisitsTarget(e.target.value)}
                className="font-mono min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Calls / day target
              </label>
              <input
                type="number"
                min={0}
                value={editCallsTarget}
                onChange={(e) => setEditCallsTarget(e.target.value)}
                className="font-mono min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleSaveTargets}
            className="min-h-[44px] w-full rounded-xl bg-[#2e3192] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#232675] dark:bg-indigo-500 dark:hover:bg-indigo-600"
          >
            Save targets & profile
          </button>

          {/* Connect WhatsApp Group */}
          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-[#252A42]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <MessageCircle className="h-3.5 w-3.5 text-[#25a244]" />
                <span>WhatsApp Group Connection</span>
              </h3>
              {whatsappGroup?.invite_url && (
                <button
                  type="button"
                  onClick={() => openWhatsAppGroupInvite(whatsappGroup.invite_url)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#25a244] hover:underline"
                >
                  <span>Open Group</span>
                  <ExternalLink className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Group Name
                </label>
                <input
                  type="text"
                  value={editWaGroupName}
                  onChange={(e) => setEditWaGroupName(e.target.value)}
                  placeholder="ONOS Field Team Group"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Group Invite Link
                </label>
                <input
                  type="url"
                  value={editWaInviteUrl}
                  onChange={(e) => setEditWaInviteUrl(e.target.value)}
                  placeholder="https://chat.whatsapp.com/..."
                  className="font-mono min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-[#252A42] dark:bg-[#0B0D18]"
                role="group"
                aria-label="WhatsApp report destination"
              >
                <button
                  type="button"
                  onClick={() => onChangeWhatsAppTarget('group')}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                    whatsappTarget === 'group'
                      ? 'bg-[#25a244] text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  Send to Group
                </button>
                <button
                  type="button"
                  onClick={() => onChangeWhatsAppTarget('manager')}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                    whatsappTarget === 'manager'
                      ? 'bg-[#2e3192] text-white dark:bg-indigo-500'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  Manager DM
                </button>
              </div>

              <div className="flex items-center gap-2">
                {whatsappGroup && (
                  <button
                    type="button"
                    disabled={savingWa}
                    onClick={async () => {
                      setSavingWa(true);
                      await onSaveWhatsAppGroup(null);
                      setEditWaInviteUrl('');
                      setSavingWa(false);
                      setFeedback('WhatsApp group disconnected.');
                    }}
                    className="min-h-[40px] rounded-xl border border-red-200 px-3 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400"
                  >
                    Disconnect
                  </button>
                )}
                <button
                  type="button"
                  disabled={savingWa}
                  onClick={() => void handleSaveGroup()}
                  className="min-h-[40px] rounded-xl bg-[#25a244] px-4 text-xs font-semibold text-white hover:bg-[#1f8a39] disabled:opacity-60"
                >
                  {savingWa ? 'Saving…' : 'Connect Group'}
                </button>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 dark:border-[#252A42]">
            <p className="text-xs text-slate-500 dark:text-slate-400">{syncStatus}</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onSyncNow}
                disabled={isSyncing}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>Sync now</span>
              </button>
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Backup JSON</span>
              </button>
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:text-slate-200 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                <span>Restore JSON</span>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportBackup(file);
                    if (importInputRef.current) importInputRef.current.value = '';
                  }}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* Security & Reminders */}
          <div className="border-t border-slate-200 pt-4 dark:border-[#252A42]">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Security & Reminders
            </h3>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onEnablePin}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{hasPin ? 'Change 4-digit PIN' : 'Set 4-digit PIN'}</span>
              </button>
              {hasPin && (
                <button
                  type="button"
                  onClick={onDisablePin}
                  className="min-h-[44px] rounded-xl border border-red-200 px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30"
                >
                  Disable PIN
                </button>
              )}
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:text-slate-200 dark:hover:bg-slate-800">
                <input
                  type="checkbox"
                  checked={notificationsEnabled}
                  onChange={(e) => onToggleNotifications(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#2e3192]"
                />
                <Bell className="h-3.5 w-3.5" />
                <span>Evening Reminders (5–9 PM)</span>
              </label>
            </div>
          </div>

          {/* Android App & APK */}
          <div className="border-t border-slate-200 pt-4 dark:border-[#252A42]">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Android App &amp; APK
            </h3>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              {!isInstalled && isInstallable && (
                <button
                  type="button"
                  onClick={() => void install()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#2e3192] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#232675] dark:bg-indigo-500 dark:hover:bg-indigo-600"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>Install Android App</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenAndroidInstall}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Android Install &amp; APK Package</span>
              </button>
            </div>
          </div>
        </section>

        {/* Products Catalog */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-6 dark:border-[#252A42] dark:bg-[#141728]">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            {t.products}
          </h2>
          <div className="mt-3 divide-y divide-slate-200 border-t border-slate-200 dark:divide-[#252A42] dark:border-[#252A42]">
            {products.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                No products configured.
              </p>
            ) : (
              products.map((prod, idx) => (
                <div key={prod} className="flex items-center justify-between py-2.5">
                  <span className="text-sm font-medium text-slate-800 dark:text-slate-200">{prod}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveProduct(idx)}
                    aria-label={`Remove ${prod}`}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
          <div className="mt-4 flex gap-2">
            <input
              type="text"
              value={newProduct}
              onChange={(e) => setNewProduct(e.target.value)}
              placeholder="New product name"
              aria-label="New product name"
              className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100"
            />
            <button
              type="button"
              onClick={handleAddProduct}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#2e3192] px-4 py-2 text-sm font-semibold text-white hover:bg-[#232675] dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              <Plus className="h-4 w-4" />
              <span>Add</span>
            </button>
          </div>
        </section>
      </div>

      {/* Weekly Plan & Doctors Editor */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-[#252A42] dark:bg-[#141728]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            {t.weeklyPlan}
          </h2>
          <button
            type="button"
            onClick={onRequestResetDefaults}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-[#252A42] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset plan & products to original</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Existing Plan Viewer */}
          <div className="lg:col-span-7">
            <div className="grid grid-cols-6 gap-1.5" role="tablist">
              {WORK_DAYS.map((day) => (
                <button
                  key={day}
                  type="button"
                  role="tab"
                  aria-selected={selectedDay === day}
                  onClick={() => setSelectedDay(day)}
                  className={`min-h-[44px] rounded-lg border text-xs font-semibold transition-colors ${
                    selectedDay === day
                      ? 'border-[#2e3192] bg-[#2e3192] text-white dark:border-indigo-500 dark:bg-indigo-500'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-300'
                  }`}
                >
                  {day.slice(0, 3)}
                </button>
              ))}
            </div>

            <div className="mt-4 space-y-4">
              {plan.filter((g) => g.d === selectedDay).length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                  Nothing planned for {selectedDay}.
                </p>
              ) : (
                plan.map((group, gIdx) => {
                  if (group.d !== selectedDay) return null;
                  return (
                    <div key={`${group.d}-${group.a}-${gIdx}`}>
                      <h3 className="mb-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {group.a}
                      </h3>
                      <div className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-[#252A42] dark:border-[#252A42]">
                        {group.l.map((row, rIdx) => (
                          <div key={`${row[0]}-${rIdx}`} className="flex items-center justify-between py-2.5">
                            <div>
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{row[0]}</p>
                              <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                {row[2] || 'No time'}
                                {row[1] ? ` · ${row[1]}` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemovePlannedDoctor(gIdx, rIdx)}
                              aria-label={`Remove ${row[0]}`}
                              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Add Doctor Form */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 lg:col-span-5 dark:border-[#252A42] dark:bg-[#0B0D18]">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Add a doctor to route
            </h3>
            <input
              type="text"
              value={newDocName}
              onChange={(e) => setNewDocName(e.target.value)}
              placeholder="Doctor name"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-100"
            />
            <input
              type="text"
              value={newDocClinic}
              onChange={(e) => setNewDocClinic(e.target.value)}
              placeholder="Clinic / location"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-100"
            />
            <input
              type="text"
              value={newDocArea}
              onChange={(e) => setNewDocArea(e.target.value)}
              placeholder="Area / city (e.g. Gujranwala)"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-100"
            />
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Visit time
              </label>
              <input
                type="time"
                value={newDocTime}
                onChange={(e) => setNewDocTime(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-100"
              />
            </div>
            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Add to days (leave empty for {selectedDay})
              </span>
              <div className="grid grid-cols-6 gap-1">
                {WORK_DAYS.map((day) => {
                  const active = newDocDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleTargetDay(day)}
                      className={`min-h-[40px] rounded-lg border text-xs font-semibold ${
                        active
                          ? 'border-[#6fb03f] bg-[#6fb03f] text-slate-950'
                          : 'border-slate-200 bg-white text-slate-700 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-300'
                      }`}
                    >
                      {day.slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={handleAddDoctorToPlan}
              className="min-h-[44px] w-full rounded-xl bg-[#2e3192] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#232675] dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              Add to plan
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
