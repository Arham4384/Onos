import { useState } from 'react';
import { Download, Menu, Send, X } from 'lucide-react';
import type { AuthUser, Language, ViewTab } from '../types';
import { I18N } from '../data/defaults';

interface HeaderProps {
  user: AuthUser;
  activeTab: ViewTab;
  onSelectTab: (tab: ViewTab) => void;
  onPrimaryAction: () => void;
  lang: Language;
}

export function Header({ user, activeTab, onSelectTab, onPrimaryAction, lang }: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const t = I18N[lang];

  const navItems: { id: ViewTab; label: string }[] =
    user.role === 'manager'
      ? [
          { id: 'manager', label: t.navManager },
          { id: 'log', label: t.navFieldLog },
          { id: 'weekly', label: t.navWeekly },
          { id: 'settings', label: t.navSettings },
        ]
      : [
          { id: 'log', label: t.navFieldLog },
          { id: 'weekly', label: t.navWeekly },
          { id: 'settings', label: t.navSettings },
        ];

  const handleSelect = (tab: ViewTab) => {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-[#252A42] dark:bg-[#0B0D18]/95">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6 lg:gap-8">
        {/* Zone 1: Single-line Brand & Company Logo Lockup */}
        <button
          type="button"
          onClick={() => handleSelect(user.role === 'manager' ? 'manager' : 'log')}
          className="flex min-h-[44px] min-w-0 shrink items-center gap-2 text-left sm:gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2e3192]"
        >
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 border-b-2 border-b-[#6fb03f] bg-white px-2 py-1 dark:border-slate-700 dark:border-b-[#6fb03f]">
            <img
              src="/assets/aistudio/Master-e1782562347328__1__84024231.png"
              alt="ONOS"
              referrerPolicy="no-referrer"
              className="h-4 w-auto object-contain sm:h-5"
            />
            <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
            <img
              src="/src/assets/images/mirik_logo_4k_1796204413019.jpg"
              alt="Mirik Life Sciences"
              referrerPolicy="no-referrer"
              className="h-5 w-5 rounded-sm object-contain sm:h-6 sm:w-6"
            />
          </span>
          <span className="font-display truncate max-w-[148px] text-xs font-bold tracking-tight text-slate-900 whitespace-nowrap sm:max-w-none sm:text-sm lg:text-base dark:text-slate-100">
            {t.brand}
          </span>
        </button>

        {/* Zone 2: Single-line role-aware navigation links */}
        <nav className="hidden items-center gap-4 lg:gap-6 md:flex" aria-label="Primary">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative min-h-[44px] px-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors lg:text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2e3192] ${
                  active
                    ? 'text-[#2e3192] dark:text-indigo-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-[#2e3192] dark:bg-indigo-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary Action + Mobile Menu Trigger */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onPrimaryAction}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-[#25a244] px-2.5 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#1f8a39] sm:gap-2 sm:px-3.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#25a244]"
          >
            {user.role === 'manager' && activeTab === 'manager' ? (
              <>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sm:hidden">CSV</span>
                <span className="hidden sm:inline">Team Report</span>
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sm:hidden">Report</span>
                <span className="hidden sm:inline">{t.sendReport}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 md:hidden dark:border-[#252A42] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-slate-200 bg-white px-4 py-2 md:hidden dark:border-[#252A42] dark:bg-[#141728]"
        >
          <div className="grid grid-cols-2 gap-1.5">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`min-h-[44px] rounded-lg px-3 text-left text-sm font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#2e3192] text-white dark:bg-indigo-500'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
}
