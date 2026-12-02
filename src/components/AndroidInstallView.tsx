import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Download, ExternalLink, FolderArchive, Smartphone, Terminal } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface AndroidInstallViewProps {
  onBack: () => void;
  onNotify?: (message: string) => void;
}

export function AndroidInstallView({ onBack, onNotify }: AndroidInstallViewProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showChromeSteps, setShowChromeSteps] = useState(false);

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        onNotify?.('ONOS Visit Log installed to home screen.');
      }
      return;
    }
    setShowChromeSteps((prev) => !prev);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#252A42]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[#2e3192] hover:underline dark:text-indigo-300"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back</span>
        </button>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Package ID: <span className="font-mono">com.mirik.onos</span>
        </p>
      </div>

      {/* Primary Card: Instant Android App Install (WebAPK) */}
      <article className="rounded-2xl border border-slate-200 border-t-4 border-t-[#2e3192] bg-white p-6 shadow-xs sm:p-8 dark:border-[#252A42] dark:border-t-indigo-400 dark:bg-[#141728]">
        <div className="flex flex-wrap items-center gap-4">
          <div className="inline-flex shrink-0 items-center gap-2.5 rounded-xl border border-slate-200 border-b-4 border-b-[#6fb03f] bg-white px-3 py-2 dark:border-slate-700 dark:border-b-[#6fb03f]">
            <img
              src="/pwa-192x192.png"
              alt="ONOS"
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded object-contain"
            />
            <span className="h-7 w-px bg-slate-200" aria-hidden="true" />
            <img
              src="/src/assets/images/mirik_logo_4k_1796204413019.jpg"
              alt="Mirik Life Sciences"
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded object-contain"
            />
          </div>

          <div>
            <p className="text-xs font-bold tracking-widest text-[#2e3192] uppercase dark:text-indigo-300">
              ONOS BY MIRIK LIFE SCIENCES
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Install ONOS Visit Log for Android
            </h1>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Install directly onto any Android phone for full-screen app launch, home screen icon, offline route access, GPS visit verification, camera photo capture, and WhatsApp reporting.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          {isInstalled ? (
            <div className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-3 text-sm font-semibold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Already installed on this device</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleInstallClick}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#2e3192] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#232675] dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              <span>
                {isInstallable
                  ? 'Install App on Android Now'
                  : isIOS
                    ? 'How to Install on iPhone / iPad'
                    : 'Show Android Chrome Install Steps'}
              </span>
            </button>
          )}
        </div>

        {(showChromeSteps || (!isInstallable && !isInstalled)) && (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-[#252A42] dark:bg-[#0B0D18]">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              {isIOS ? 'Install on iPhone / iPad (Safari)' : 'Install directly via Android Chrome (No APK sideload needed)'}
            </h2>
            {isIOS ? (
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-slate-600 dark:text-slate-300">
                <li>Tap the <strong>Share</strong> button in Safari.</li>
                <li>Scroll down and choose <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> to launch <strong>ONOS Visit</strong> full-screen.</li>
              </ol>
            ) : (
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-slate-600 dark:text-slate-300">
                <li>Open this link in <strong>Google Chrome</strong> on your Android phone.</li>
                <li>Tap Chrome&apos;s top-right menu (<strong>⋮</strong>) and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>Android generates and installs a signed WebAPK icon for <strong>ONOS Visit</strong> with offline support.</li>
              </ol>
            )}
          </div>
        )}
      </article>

      {/* Secondary Card: Native Android APK Source Package */}
      <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8 dark:border-[#252A42] dark:bg-[#141728]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase dark:text-emerald-400">
              Android Studio &amp; GitHub CI Package
            </p>
            <h2 className="font-display mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
              Compile Native Android APK (<span className="font-mono text-sm">app-debug.apk</span>)
            </h2>
          </div>
          <Terminal className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
        </div>

        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          This runtime environment runs Node.js without JDK or the Android SDK, so a binary <span className="font-mono">.apk</span> cannot be compiled inside this browser sandbox. Instead, a complete, pre-configured Kotlin Android WebView project (<span className="font-mono">android-apk/</span>) with GPS, camera photo upload, WhatsApp, and Google Maps support is ready to download and compile cleanly.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <a
            href="/api/android-project.zip"
            download="onos-android-apk-project.zip"
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#25a244] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1f8a39]"
          >
            <FolderArchive className="h-4 w-4" aria-hidden="true" />
            <span>Download Android APK Project (.zip)</span>
            <Download className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 sm:grid-cols-2 dark:border-[#252A42]">
          <div>
            <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              Build in Android Studio / CLI
            </h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <li>Unzip <span className="font-mono">onos-android-apk-project.zip</span> and open it in Android Studio (or terminal with JDK 17 + Android SDK 34).</li>
              <li>Run <span className="font-mono font-semibold">gradle assembleDebug</span> inside the folder.</li>
              <li>Copy <span className="font-mono">app/build/outputs/apk/debug/app-debug.apk</span> to any Android 8.0+ phone and install.</li>
            </ol>
          </div>
          <div>
            <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              Auto-Build via GitHub Actions
            </h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <li>Workflow included at <span className="font-mono">.github/workflows/build-android-apk.yml</span>.</li>
              <li>Push this project to GitHub and open the <strong>Actions</strong> tab.</li>
              <li>Run <strong>Build Android APK</strong> to download the compiled <span className="font-mono">.apk</span> artifact with zero local setup.</li>
            </ol>
          </div>
        </div>

        <p className="mt-4 flex items-center gap-1.5 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-[#252A42] dark:text-slate-400">
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Browser visits stay in browser storage; export a JSON backup from Settings before switching between browser and standalone APK.
          </span>
        </p>
      </article>
    </div>
  );
}
