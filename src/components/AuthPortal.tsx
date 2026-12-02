import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { AuthStatusResponse, AuthUser, UserRole } from '../types';

interface AuthPortalProps {
  initialRole?: UserRole;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onAuthSuccess: (token: string, user: AuthUser) => void;
  onOpenAndroidInstall: () => void;
}

type AuthMode = 'login' | 'register';

export function AuthPortal({
  initialRole = 'rep',
  darkMode,
  onToggleDarkMode,
  onAuthSuccess,
  onOpenAndroidInstall,
}: AuthPortalProps) {
  const [role, setRole] = useState<UserRole>(initialRole);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [useAccessCode, setUseAccessCode] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);

  // Form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [territory, setTerritory] = useState('Gujranwala');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AuthStatusResponse | null) => {
        if (active && data) setAuthStatus(data);
      })
      .catch(() => {
        // Ignore transient network errors; form stays usable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setAccessCode('');
    setUseAccessCode(false);
  };

  const handleModeChange = (nextMode: AuthMode) => {
    setAuthMode(nextMode);
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setAccessCode('');
    setUseAccessCode(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (authMode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);

    try {
      let endpoint = '/api/auth/rep/login';
      let payload: Record<string, string | boolean> = { email, password };

      if (role === 'rep') {
        if (authMode === 'register') {
          endpoint = '/api/auth/rep/register';
          payload = { name, email, territory, password };
        } else {
          endpoint = '/api/auth/rep/login';
          payload = { email, password };
        }
      } else {
        if (authMode === 'register') {
          endpoint = '/api/auth/manager/register';
          payload = { name, email, password, accessCode };
        } else {
          endpoint = '/api/auth/manager/login';
          payload = useAccessCode
            ? { email, password, useAccessCode: true }
            : { email, password };
        }
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const body = (await res.json()) as {
        token?: string;
        user?: AuthUser;
        error?: string;
      };

      if (!res.ok || !body.token || !body.user) {
        setError(body.error || 'Authentication failed. Please check your credentials.');
        return;
      }

      onAuthSuccess(body.token, body.user);
    } catch {
      setError('Unable to reach authentication server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const managerCount = authStatus?.managerCount ?? 0;
  const needsInviteCodeForManagerSignup =
    role === 'manager' && authMode === 'register' && managerCount > 0 && Boolean(authStatus?.managerEnvOverride);
  const managerSignupLocked =
    role === 'manager' && authMode === 'register' && managerCount > 0 && !authStatus?.managerEnvOverride;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0D18] dark:text-slate-100">
      <div className="mx-auto grid min-h-screen max-w-7xl grid-cols-1 lg:grid-cols-12">
        {/* Left Editorial Brand Showcase */}
        <aside className="relative flex flex-col justify-between overflow-hidden bg-[#1D2068] px-6 py-10 text-white sm:px-10 lg:col-span-6 lg:px-14 lg:py-14">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-15"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.22) 1px, transparent 1px)',
              backgroundSize: '48px 48px',
            }}
          />

          <div className="relative z-10">
            <div className="inline-flex items-center gap-3 rounded-xl border border-white/20 border-b-4 border-b-[#6fb03f] bg-white px-4 py-2.5 shadow-sm">
              <img
                src="/assets/aistudio/Master-e1782562347328__1__84024231.png"
                alt="ONOS"
                referrerPolicy="no-referrer"
                className="h-7 w-auto object-contain"
              />
              <span className="h-6 w-px bg-slate-200" aria-hidden="true" />
              <img
                src="/src/assets/images/mirik_logo_4k_1796204413019.jpg"
                alt="Mirik Life Sciences"
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded object-contain"
              />
            </div>

            <p className="mt-8 text-xs font-semibold tracking-widest text-emerald-300 uppercase">
              ONOS BY MIRIK LIFE SCIENCES
            </p>
            <h1
              className="font-display mt-3 max-w-lg text-3xl font-bold tracking-tight text-white sm:text-4xl"
              style={{ textWrap: 'balance' }}
            >
              Clinical Field Operations &amp; Territory Intelligence
            </h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-indigo-100/90">
              Dedicated portal for Mirik Life Sciences dermatology representatives and area managers to plan clinic routes, verify doctor visits, and review weekly territory coverage.
            </p>
          </div>

          <div className="relative z-10 mt-10 space-y-4 border-t border-white/15 pt-8">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <p className="font-mono text-xs text-emerald-300">01</p>
                <p className="mt-1 text-sm font-semibold text-white">Weekly Doctor Routes</p>
                <p className="mt-0.5 text-xs text-indigo-200/80">
                  Monday–Saturday city schedules with Google Maps navigation.
                </p>
              </div>
              <div>
                <p className="font-mono text-xs text-emerald-300">02</p>
                <p className="mt-1 text-sm font-semibold text-white">Verified Visit Proof</p>
                <p className="mt-0.5 text-xs text-indigo-200/80">
                  GPS capture, ONOS product detailing, photos, and WhatsApp dispatch.
                </p>
              </div>
              <div>
                <p className="font-mono text-xs text-emerald-300">03</p>
                <p className="mt-1 text-sm font-semibold text-white">Real-Time Manager DB</p>
                <p className="mt-0.5 text-xs text-indigo-200/80">
                  Live rep coverage metrics, daily targets, and team visit database.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/15 pt-4 text-xs text-indigo-200/80">
              <span>Gujranwala</span>
              <span aria-hidden="true">·</span>
              <span>Wazirabad</span>
              <span aria-hidden="true">·</span>
              <span>Hafizabad</span>
              <span aria-hidden="true">·</span>
              <span>Sheikhpura</span>
              <span aria-hidden="true">·</span>
              <span>Kamoki</span>
            </div>
          </div>
        </aside>

        {/* Right Interactive Login / Sign Up Form */}
        <main className="relative flex flex-col justify-center overflow-hidden px-6 py-10 sm:px-12 lg:col-span-6 lg:px-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 select-none"
          >
            <img
              src="/src/assets/images/mirik_bg_4k_1796204413566.jpg"
              alt=""
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-center opacity-85 dark:opacity-10"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-white/30 via-transparent to-slate-50/70 dark:from-[#0B0D18]/45 dark:via-transparent dark:to-[#0B0D18]/85" />
          </div>
          <div className="relative z-10 mx-auto w-full max-w-md rounded-2xl border border-slate-200/80 bg-white/88 p-6 shadow-xs backdrop-blur-md sm:p-8 dark:border-[#252A42] dark:bg-[#141728]/90">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Portal Access
              </p>
              <button
                type="button"
                onClick={onToggleDarkMode}
                aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>

            {/* Step 1: Role Switcher */}
            <div
              className="mt-4 grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-[#252A42] dark:bg-[#141728]"
              role="tablist"
              aria-label="Select portal role"
            >
              <button
                type="button"
                role="tab"
                aria-selected={role === 'rep'}
                onClick={() => handleRoleChange('rep')}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors ${
                  role === 'rep'
                    ? 'bg-white text-[#2e3192] shadow-xs dark:bg-[#2e3192] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <UserCheck className="h-4 w-4" />
                <span>Medical Rep</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={role === 'manager'}
                onClick={() => handleRoleChange('manager')}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors ${
                  role === 'manager'
                    ? 'bg-white text-[#2e3192] shadow-xs dark:bg-[#2e3192] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Manager</span>
              </button>
            </div>

            {/* Step 2: Sign In / Sign Up Switcher */}
            <div
              className="mt-3 grid grid-cols-2 border-b border-slate-200 dark:border-[#252A42]"
              role="tablist"
              aria-label="Select sign in or sign up"
            >
              <button
                type="button"
                role="tab"
                aria-selected={authMode === 'login'}
                onClick={() => handleModeChange('login')}
                className={`relative min-h-[44px] text-sm font-semibold transition-colors ${
                  authMode === 'login'
                    ? 'text-[#2e3192] dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <span>Sign In</span>
                {authMode === 'login' && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-[#2e3192] dark:bg-indigo-400"
                  />
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authMode === 'register'}
                onClick={() => handleModeChange('register')}
                className={`relative inline-flex min-h-[44px] items-center justify-center gap-1.5 text-sm font-semibold transition-colors ${
                  authMode === 'register'
                    ? 'text-[#2e3192] dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Sign Up</span>
                {authMode === 'register' && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-[#2e3192] dark:bg-indigo-400"
                  />
                )}
              </button>
            </div>

            {/* Context Title */}
            <div className="mt-5">
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                {role === 'rep'
                  ? authMode === 'login'
                    ? 'Medical Representative Login'
                    : 'Medical Representative Sign Up'
                  : authMode === 'login'
                    ? 'Manager Email Login'
                    : 'Create Manager Account'}
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {role === 'rep'
                  ? authMode === 'login'
                    ? 'Sign in with your rep email and password to access daily routes and visit logs.'
                    : 'Register your Medical Representative account with territory and email login.'
                  : authMode === 'login'
                    ? useAccessCode
                      ? 'Sign in using the configured Manager Access Code.'
                      : 'Sign in with your manager email and password for real-time database access.'
                    : 'Create a Manager login with your work email and password.'}
              </p>
            </div>

            {role === 'manager' && authMode === 'login' && managerCount === 0 && !useAccessCode && (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-900 dark:border-indigo-900/50 dark:bg-indigo-950/30 dark:text-indigo-200">
                <span>No manager email account created yet.</span>
                <button
                  type="button"
                  onClick={() => handleModeChange('register')}
                  className="shrink-0 font-semibold text-[#2e3192] underline dark:text-indigo-300"
                >
                  Create one now
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
              >
                {error}
              </div>
            )}

            {managerSignupLocked ? (
              <div className="mt-5 space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#252A42] dark:bg-[#141728]">
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  A primary manager account is already active. For security, additional managers are added by an existing manager inside <strong>Manager Command Center → Add Account</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => handleModeChange('login')}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#2e3192] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#232675] dark:bg-indigo-500 dark:hover:bg-indigo-600"
                >
                  <span>Back to Manager Sign In</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                {authMode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={role === 'manager' ? 'e.g. Area Sales Manager' : 'e.g. NaimatUllah'}
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-[#2e3192] focus:outline-none dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-100"
                    />
                  </div>
                )}

                {role === 'rep' && authMode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-territory"
                      className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Assigned Territory
                    </label>
                    <input
                      id="auth-territory"
                      type="text"
                      required
                      list="territory-options"
                      value={territory}
                      onChange={(e) => setTerritory(e.target.value)}
                      placeholder="Gujranwala"
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-[#2e3192] focus:outline-none dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-100"
                    />
                    <datalist id="territory-options">
                      <option value="Gujranwala" />
                      <option value="Wazirabad" />
                      <option value="Hafizabad" />
                      <option value="Sheikhpura" />
                      <option value="Kamoki" />
                    </datalist>
                  </div>
                )}

                {!(role === 'manager' && authMode === 'login' && useAccessCode) && (
                  <div>
                    <label
                      htmlFor="auth-email"
                      className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Work Email
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={
                        role === 'manager' ? 'manager@miriklifesciences.com' : 'rep@miriklifesciences.com'
                      }
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-[#2e3192] focus:outline-none dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-100"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-password"
                    className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    {role === 'manager' && authMode === 'login' && useAccessCode
                      ? 'Manager Access Code'
                      : 'Password'}
                  </label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={role === 'manager' && authMode === 'login' && useAccessCode ? 1 : 6}
                      autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={authMode === 'register' ? 'Minimum 6 characters' : 'Enter password'}
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-11 pl-3.5 text-sm text-slate-900 focus:border-[#2e3192] focus:outline-none dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute top-1/2 right-1 flex min-h-[40px] min-w-[40px] -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {authMode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-confirm-password"
                      className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-[#2e3192] focus:outline-none dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-100"
                    />
                  </div>
                )}

                {needsInviteCodeForManagerSignup && (
                  <div>
                    <label
                      htmlFor="auth-access-code"
                      className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Manager Access Code
                    </label>
                    <input
                      id="auth-access-code"
                      type="password"
                      required
                      value={accessCode}
                      onChange={(e) => setAccessCode(e.target.value)}
                      placeholder="Required to authorize additional manager"
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-[#2e3192] focus:outline-none dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-100"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#2e3192] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#232675] disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-600"
                >
                  <span>
                    {submitting
                      ? 'Authenticating…'
                      : role === 'manager'
                        ? authMode === 'register'
                          ? 'Create Manager Account'
                          : 'Sign In to Manager Portal'
                        : authMode === 'register'
                          ? 'Create Rep Account & Sign In'
                          : 'Sign In to Field Log'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>

                {role === 'manager' && authMode === 'login' && authStatus?.managerEnvOverride && (
                  <button
                    type="button"
                    onClick={() => {
                      setUseAccessCode((prev) => !prev);
                      setPassword('');
                      setError(null);
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 py-1 text-xs font-medium text-slate-500 hover:text-[#2e3192] dark:text-slate-400 dark:hover:text-indigo-300"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {useAccessCode
                        ? 'Use Manager Email & Password instead'
                        : 'Or sign in with Manager Access Code'}
                    </span>
                  </button>
                )}
              </form>
            )}

            <div className="mt-6 border-t border-slate-200 pt-5 dark:border-[#252A42]">
              <button
                type="button"
                onClick={onOpenAndroidInstall}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-[#252A42] dark:bg-[#141728] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Smartphone className="h-4 w-4 text-[#2e3192] dark:text-indigo-300" aria-hidden="true" />
                <span>Install on Android / Download APK Project</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
