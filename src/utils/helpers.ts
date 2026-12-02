import type { ManagerDashboardData, PlanGroup, VisitEntry } from '../types';
import { DAYS } from '../data/defaults';

export function dayStr(input: string | Date): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function norm(s: string | null | undefined): string {
  return String(s ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function hashStr(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h << 5) - h + s.charCodeAt(i);
    h |= 0;
  }
  return `h${Math.abs(h)}`;
}

export function parsePlanTime(s: string | undefined): Date | null {
  if (!s) return null;
  const m = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(s);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (/PM/i.test(m[3])) h += 12;
  const d = new Date();
  d.setHours(h, Number(m[2]), 0, 0);
  return d;
}

export function time12From24(v: string): string {
  if (!v) return '';
  const [hh, mm] = v.split(':');
  const h = Number(hh);
  if (Number.isNaN(h) || !mm) return '';
  return `${(h % 12) || 12}:${mm}${h < 12 ? ' AM' : ' PM'}`;
}

export function formatEntryLine(x: VisitEntry): string {
  const d = new Date(x.time);
  const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const parts = [
    `${x.type === 'Visit' ? '🏥 Visit' : '📞 Call'} – ${x.doctor}${x.clinic ? ` (${x.clinic})` : ''} – ${timeStr}`,
  ];
  if (x.notes) parts.push(`Notes: ${x.notes}`);
  if (x.prods && x.prods.length) parts.push(`Products: ${x.prods.join(', ')}`);
  if (x.follow_up) parts.push('Follow-up: Yes');
  if (x.pos) parts.push(`📍 https://www.google.com/maps?q=${x.pos.lat},${x.pos.lng}`);
  return parts.join('\n');
}

export function computeTodayCoverage(plan: PlanGroup[], entries: VisitEntry[]): { done: number; total: number } {
  const todayDay = DAYS[new Date().getDay()];
  const td = dayStr(new Date());
  const loggedDoctors = new Set(entries.filter((e) => dayStr(e.time) === td).map((e) => norm(e.doctor)));
  let total = 0;
  let done = 0;
  for (const g of plan) {
    if (g.d === todayDay) {
      for (const row of g.l) {
        total += 1;
        if (loggedDoctors.has(norm(row[0]))) done += 1;
      }
    }
  }
  return { done, total };
}

export function safeJsonLoad<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return structuredClone(fallback);
    const parsed = JSON.parse(raw) as T | null;
    return parsed == null ? structuredClone(fallback) : parsed;
  } catch {
    return structuredClone(fallback);
  }
}

export function safeJsonSave(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function persistEntriesWithQuotaGuard(key: string, entries: VisitEntry[]): { ok: boolean; entries: VisitEntry[]; strippedPhotos: boolean } {
  if (safeJsonSave(key, entries)) {
    return { ok: true, entries, strippedPhotos: false };
  }
  const copy = entries.map((e) => ({ ...e }));
  let stripped = false;
  for (let i = copy.length - 1; i >= 0; i--) {
    if (copy[i].photo) {
      copy[i].photo = null;
      stripped = true;
      if (safeJsonSave(key, copy)) {
        return { ok: true, entries: copy, strippedPhotos: stripped };
      }
    }
  }
  return { ok: false, entries, strippedPhotos: stripped };
}

export function compressPhotoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image'));
      img.onload = () => {
        const scale = Math.min(1, 720 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.6));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function dataUrlToFile(dataUrl: string): File {
  const parts = dataUrl.split(',');
  const bytes = atob(parts[1] ?? '');
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  return new File([arr], 'visit.jpg', { type: 'image/jpeg' });
}

export function triggerExternalLink(url: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function normalizeWhatsAppGroupUrl(raw: string | null | undefined): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  const withProtocol = /^(chat\.whatsapp\.com|wa\.me|api\.whatsapp\.com)\//i.test(trimmed)
    ? `https://${trimmed}`
    : trimmed;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host === 'chat.whatsapp.com' && parsed.pathname.length > 1) {
      return parsed.toString();
    }
    if ((host === 'wa.me' || host === 'api.whatsapp.com') && parsed.pathname.length >= 1) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function openWhatsAppGroupInvite(inviteUrl: string): boolean {
  const normalized = normalizeWhatsAppGroupUrl(inviteUrl);
  if (!normalized) return false;
  triggerExternalLink(normalized);
  return true;
}

export async function shareViaWhatsApp(
  options: {
    managerDigits?: string;
    groupUrl?: string | null;
    target?: 'group' | 'manager';
  },
  text: string,
  photoDataUrl?: string | null
): Promise<{ sent: boolean; mode?: 'group' | 'manager' | 'share'; copied?: boolean; reason?: string }> {
  const cleanPhone = (options.managerDigits ?? '').replace(/\D/g, '');
  const normalizedGroup = normalizeWhatsAppGroupUrl(options.groupUrl);
  const effectiveMode: 'group' | 'manager' | null =
    options.target === 'group' && normalizedGroup
      ? 'group'
      : options.target === 'manager' && cleanPhone
        ? 'manager'
        : normalizedGroup
          ? 'group'
          : cleanPhone
            ? 'manager'
            : null;

  if (!effectiveMode) {
    return { sent: false, reason: 'missing_destination' };
  }

  if (photoDataUrl && typeof navigator !== 'undefined' && navigator.canShare) {
    try {
      const file = dataUrlToFile(photoDataUrl);
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text });
        return { sent: true, mode: 'share' };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { sent: false, reason: 'aborted' };
      }
    }
  }

  if (effectiveMode === 'group') {
    let copied = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        // Ignore clipboard permission errors
      }
    }
    triggerExternalLink(`https://wa.me/?text=${encodeURIComponent(text)}`);
    return { sent: true, mode: 'group', copied };
  }

  triggerExternalLink(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`);
  return { sent: true, mode: 'manager' };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportEntriesCsv(entries: VisitEntry[], repName: string): void {
  const headers = [
    'Date',
    'Time',
    'Type',
    'Doctor',
    'Clinic',
    'Notes',
    'Products',
    'FollowUp',
    'Latitude',
    'Longitude',
    'Map link',
    'Rep',
  ];
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = entries.map((x) => {
    const d = new Date(x.time);
    return [
      dayStr(x.time),
      d.toLocaleTimeString(),
      x.type,
      x.doctor,
      x.clinic,
      x.notes,
      (x.prods ?? []).join('; '),
      x.follow_up ? 'Yes' : '',
      x.pos ? x.pos.lat : '',
      x.pos ? x.pos.lng : '',
      x.pos ? `https://www.google.com/maps?q=${x.pos.lat},${x.pos.lng}` : '',
      repName,
    ]
      .map(q)
      .join(',');
  });
  const csv = [headers.map(q).join(','), ...rows].join('\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `onos-visits-${dayStr(new Date())}.csv`);
}

export function exportManagerCsv(data: ManagerDashboardData): void {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    ['Rep', 'Territory', '7d Total', '7d Visits', '7d Calls', 'FollowUps', 'All Time'].map(q).join(','),
    ...data.reps.map((r) =>
      [r.rep_name || r.rep_id, r.territory ?? '', r.total, r.visits, r.calls, r.follow_ups, r.all_time ?? r.total]
        .map(q)
        .join(',')
    ),
  ];
  downloadBlob(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }), `manager-summary-${dayStr(new Date())}.csv`);
}

export function exportManagerEntriesCsv(rows: ManagerDashboardData['recent']): void {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = ['ID', 'Timestamp', 'Rep', 'Type', 'Doctor', 'Clinic', 'Products', 'FollowUp', 'Notes', 'Latitude', 'Longitude'];
  const lines = [
    headers.map(q).join(','),
    ...rows.map((r) =>
      [
        r.id,
        r.created_at,
        r.rep_name || r.rep_id,
        r.type,
        r.doctor,
        r.clinic,
        (r.prods ?? []).join('; '),
        r.follow_up ? 'Yes' : 'No',
        r.notes ?? '',
        r.lat ?? '',
        r.lng ?? '',
      ]
        .map(q)
        .join(',')
    ),
  ];
  downloadBlob(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }), `onos-team-database-${dayStr(new Date())}.csv`);
}
