import { useMemo } from 'react';
import { Printer, Send } from 'lucide-react';
import type { Language, VisitEntry } from '../types';
import { I18N } from '../data/defaults';
import { dayStr } from '../utils/helpers';

interface WeeklySummaryViewProps {
  entries: VisitEntry[];
  repName: string;
  lang: Language;
  onShareWeeklyWA: (summaryText: string) => void;
}

export function WeeklySummaryView({
  entries,
  repName,
  lang,
  onShareWeeklyWA,
}: WeeklySummaryViewProps) {
  const t = I18N[lang];

  const days = useMemo(() => {
    const today = new Date();
    const list: {
      ds: string;
      label: string;
      fullDate: string;
      visits: number;
      calls: number;
      total: number;
      isToday: boolean;
    }[] = [];

    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const ds = dayStr(d);
      const dayEntries = entries.filter((item) => dayStr(item.time) === ds);
      const visits = dayEntries.filter((item) => item.type === 'Visit').length;
      const calls = dayEntries.filter((item) => item.type === 'Call').length;
      list.push({
        ds,
        label: d.toLocaleDateString(undefined, { weekday: 'short' }),
        fullDate: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        visits,
        calls,
        total: visits + calls,
        isToday: i === 0,
      });
    }
    return list;
  }, [entries]);

  const maxCount = Math.max(1, ...days.map((d) => d.total));
  const totalVisits = days.reduce((sum, d) => sum + d.visits, 0);
  const totalCalls = days.reduce((sum, d) => sum + d.calls, 0);
  const pendingFollowUps = useMemo(() => {
    const cutoff = Date.now() - 30 * 864e5;
    return entries.filter((e) => e.follow_up && new Date(e.time).getTime() >= cutoff).length;
  }, [entries]);
  const avgVisits = (totalVisits / 7).toFixed(1);

  const handleShareWeekly = () => {
    const lines = days.map((d) => `${d.label} ${d.ds}: ${d.total} (${d.visits}V/${d.calls}C)`);
    const summary = `*ONOS – Weekly Summary*\n${repName || 'Field Rep'}\n${lines.join('\n')}\n\nFollow-ups pending (30d): ${pendingFollowUps} · Avg/day: ${avgVisits} visits`;
    onShareWeeklyWA(summary);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#252A42]">
        <div className="flex items-center gap-3">
          <img
            src="/src/assets/images/mirik_logo_4k_1796204413019.jpg"
            alt="Mirik Life Sciences"
            referrerPolicy="no-referrer"
            className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-0.5 dark:border-[#252A42]"
          />
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              ONOS BY MIRIK LIFE SCIENCES · Last 7 Days · {repName || 'Field Representative'}
            </p>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t.weekly}
            </h1>
          </div>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleShareWeekly}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#25a244] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1f8a39]"
          >
            <Send className="h-4 w-4" />
            <span>Share weekly (WhatsApp)</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            <span>Print / PDF report</span>
          </button>
        </div>
      </div>

      {/* 4 Summary Metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#252A42] dark:bg-[#141728]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">7-Day Visits</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#2e3192] tabular-nums dark:text-indigo-300">
            {totalVisits}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#252A42] dark:bg-[#141728]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">7-Day Calls</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#2e3192] tabular-nums dark:text-indigo-300">
            {totalCalls}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#252A42] dark:bg-[#141728]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Avg Visits / Day</p>
          <p className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
            {avgVisits}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#252A42] dark:bg-[#141728]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Follow-ups (30d)</p>
          <p className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums dark:text-amber-400">
            {pendingFollowUps}
          </p>
        </div>
      </div>

      {/* 7-Day Bar Chart */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-[#252A42] dark:bg-[#141728]">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Daily Activity Volume
          </h2>
          <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {totalVisits} visits · {totalCalls} calls
          </span>
        </div>

        <div className="mt-6 grid h-48 grid-cols-7 items-end gap-3">
          {days.map((d) => {
            const heightPct = Math.max(6, Math.round((100 * d.total) / maxCount));
            return (
              <div key={d.ds} className="flex h-full flex-col items-center justify-end gap-2">
                <span className="font-mono text-xs font-bold text-slate-700 tabular-nums dark:text-slate-200">
                  {d.total}
                </span>
                <div className="flex w-full max-w-[52px] flex-1 items-end">
                  <div
                    className={`w-full rounded-t-lg transition-all ${
                      d.isToday ? 'bg-[#6fb03f]' : 'bg-[#2e3192] dark:bg-indigo-500'
                    }`}
                    style={{ height: `${d.total === 0 ? 4 : heightPct}%` }}
                    title={`${d.fullDate}: ${d.visits} visits, ${d.calls} calls`}
                  />
                </div>
                <div className="text-center">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">{d.label}</div>
                  <div className="text-[11px] text-slate-400 tabular-nums">{d.fullDate}</div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Breakdown Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-[#252A42] dark:bg-[#141728]">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-[#252A42]">
          <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            7-Day Breakdown Table
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-semibold">Date</th>
                <th className="px-5 py-3 font-semibold">Day</th>
                <th className="px-5 py-3 text-right font-semibold">Visits</th>
                <th className="px-5 py-3 text-right font-semibold">Calls</th>
                <th className="px-5 py-3 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#252A42]">
              {days.map((d) => (
                <tr key={d.ds} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                    {d.ds}
                  </td>
                  <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">
                    {d.label}
                    {d.isToday ? ' (Today)' : ''}
                  </td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    {d.visits}
                  </td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    {d.calls}
                  </td>
                  <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-[#2e3192] dark:text-indigo-300">
                    {d.total}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
