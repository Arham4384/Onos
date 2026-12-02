import { useState } from 'react';
import { MapPin, X } from 'lucide-react';
import type { VisitEntry } from '../types';
import { norm } from '../utils/helpers';

interface DoctorHistoryModalProps {
  doctorName: string | null;
  entries: VisitEntry[];
  onClose: () => void;
}

export function DoctorHistoryModal({ doctorName, entries, onClose }: DoctorHistoryModalProps) {
  const [enlargedPhoto, setEnlargedPhoto] = useState<string | null>(null);

  if (!doctorName) return null;

  const q = norm(doctorName);
  const history = entries
    .filter((entry) => norm(entry.doctor) === q)
    .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
    .slice(0, 30);

  const photos = history.filter((entry) => Boolean(entry.photo)).slice(0, 12);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-history-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#252A42] dark:bg-[#141728]">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#252A42]">
          <div>
            <h2 id="doc-history-heading" className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              {doctorName}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {history.length} logged {history.length === 1 ? 'interaction' : 'interactions'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-[#252A42] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 divide-y divide-slate-200 dark:divide-[#252A42]">
          {history.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No logged visits or calls for this doctor yet.
            </p>
          ) : (
            history.map((item) => {
              const dt = new Date(item.time);
              return (
                <div key={item.id} className="py-3.5 first:pt-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{item.type}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {dt.toLocaleDateString()} {dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {item.follow_up && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-amber-700 dark:text-amber-400">Follow-up needed</span>
                      </>
                    )}
                    {item.pos && (
                      <>
                        <span aria-hidden="true">·</span>
                        <a
                          href={`https://www.google.com/maps?q=${item.pos.lat},${item.pos.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#2e3192] hover:underline dark:text-indigo-300"
                        >
                          <MapPin className="h-3 w-3" />
                          Map
                        </a>
                      </>
                    )}
                  </div>
                  {item.clinic && (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{item.clinic}</p>
                  )}
                  <p className="mt-1 text-sm text-slate-800 dark:text-slate-200">{item.notes || 'No notes recorded.'}</p>
                  {item.prods.length > 0 && (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Products: {item.prods.join(', ')}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>

        {photos.length > 0 && (
          <div className="mt-5 border-t border-slate-200 pt-4 dark:border-[#252A42]">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Visit Photos ({photos.length})
            </h3>
            <div className="mt-2.5 grid grid-cols-4 gap-2">
              {photos.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setEnlargedPhoto(item.photo)}
                  className="overflow-hidden rounded-lg border border-slate-200 focus-visible:outline-2 focus-visible:outline-[#2e3192] dark:border-[#252A42]"
                >
                  <img
                    src={item.photo ?? ''}
                    alt={`${doctorName} visit`}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="aspect-square w-full object-cover transition-transform hover:scale-105"
                  />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {enlargedPhoto && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setEnlargedPhoto(null)}
        >
          <img
            src={enlargedPhoto}
            alt="Enlarged visit attachment"
            referrerPolicy="no-referrer"
            className="max-h-[90vh] max-w-full rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
