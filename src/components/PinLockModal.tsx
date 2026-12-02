import { useState } from 'react';
import { Delete } from 'lucide-react';
import { hashStr } from '../utils/helpers';

export type PinMode = 'verify' | 'set' | 'confirm';

interface PinLockModalProps {
  open: boolean;
  initialMode: PinMode;
  storedPinHash: string | null;
  onUnlock: () => void;
  onSetPinSuccess: (pinHash: string) => void;
  onCancelSet: () => void;
  onClearPinAndUnlock: () => void;
}

export function PinLockModal({
  open,
  initialMode,
  storedPinHash,
  onUnlock,
  onSetPinSuccess,
  onCancelSet,
  onClearPinAndUnlock,
}: PinLockModalProps) {
  const [mode, setMode] = useState<PinMode>(initialMode);
  const [buf, setBuf] = useState('');
  const [tempPin, setTempPin] = useState<string | null>(null);
  const [hint, setHint] = useState(
    initialMode === 'set' ? 'Create a 4-digit PIN' : 'Enter your 4-digit PIN to unlock'
  );

  if (!open) return null;

  const handleDigit = (digit: string) => {
    if (buf.length >= 4) return;
    const next = buf + digit;
    setBuf(next);

    if (next.length === 4) {
      if (mode === 'set') {
        setTempPin(next);
        setMode('confirm');
        setBuf('');
        setHint('Repeat the 4-digit PIN to confirm');
        return;
      }
      if (mode === 'confirm') {
        if (next === tempPin) {
          onSetPinSuccess(hashStr(next));
          setBuf('');
          setTempPin(null);
        } else {
          setTempPin(null);
          setMode('set');
          setBuf('');
          setHint('PINs did not match — try again');
        }
        return;
      }
      if (storedPinHash && hashStr(next) === storedPinHash) {
        setBuf('');
        onUnlock();
      } else {
        setBuf('');
        setHint('Incorrect PIN — try again');
      }
    }
  };

  const handleBackspace = () => {
    setBuf((prev) => prev.slice(0, -1));
  };

  const handleCancel = () => {
    setBuf('');
    setTempPin(null);
    if (mode === 'set' || mode === 'confirm') {
      onCancelSet();
    } else {
      onClearPinAndUnlock();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-modal-title"
    >
      <div className="w-full max-w-xs rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl dark:border-[#252A42] dark:bg-[#141728]">
        <div className="mx-auto mb-3 inline-flex items-center justify-center gap-2.5 rounded-xl border border-slate-200 border-b-2 border-b-[#6fb03f] bg-white px-3.5 py-2 dark:border-slate-700 dark:border-b-[#6fb03f]">
          <img
            src="/assets/aistudio/Master-e1782562347328__1__84024231.png"
            alt="ONOS"
            referrerPolicy="no-referrer"
            className="h-6 w-auto object-contain"
          />
          <span className="h-5 w-px bg-slate-200" aria-hidden="true" />
          <img
            src="/src/assets/images/mirik_logo_4k_1796204413019.jpg"
            alt="Mirik Life Sciences"
            referrerPolicy="no-referrer"
            className="h-7 w-7 rounded object-contain"
          />
        </div>
        <h2 id="pin-modal-title" className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
          ONOS BY MIRIK LIFE SCIENCES
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{hint}</p>

        <div className="my-5 flex items-center justify-center gap-4" aria-label={`${buf.length} of 4 digits entered`}>
          {[0, 1, 2, 3].map((idx) => (
            <span
              key={idx}
              className={`h-3.5 w-3.5 rounded-full border transition-colors ${
                idx < buf.length
                  ? 'border-[#2e3192] bg-[#2e3192] dark:border-indigo-400 dark:bg-indigo-400'
                  : 'border-slate-300 bg-transparent dark:border-slate-600'
              }`}
            />
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              className="font-mono min-h-[52px] rounded-xl border border-slate-200 bg-slate-50 text-lg font-semibold text-slate-900 transition-colors hover:bg-slate-100 active:bg-slate-200 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100 dark:hover:bg-slate-800"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="Backspace"
            className="flex min-h-[52px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Delete className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="font-mono min-h-[52px] rounded-xl border border-slate-200 bg-slate-50 text-lg font-semibold text-slate-900 transition-colors hover:bg-slate-100 active:bg-slate-200 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-100 dark:hover:bg-slate-800"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleCancel}
            className="min-h-[52px] rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 dark:border-[#252A42] dark:bg-[#0B0D18] dark:text-slate-400 dark:hover:bg-slate-800"
          >
            {mode === 'verify' ? 'Reset PIN' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
}
