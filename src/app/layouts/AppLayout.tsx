import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Cpu, LayoutDashboard, Languages, Menu, Moon, Sun, X } from 'lucide-react';
import { DedicationToggle } from '@/shared/components/Dedication';
import { useI18n } from '@/i18n/I18nProvider';
import { useTheme } from '@/shared/hooks/useTheme';
import { CurriculumSidebar } from '../navigation/CurriculumSidebar';

export function AppLayout() {
  const { t, locale, locales, setLocale } = useI18n();
  const { dark, toggle } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const focusMode = location.pathname.startsWith('/lab/');

  // Close the mobile drawer and return to the top on navigation.
  useEffect(() => {
    setMenuOpen(false);
    document.getElementById('main')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const navCls = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium ${isActive ? 'bg-surface-2 text-text' : 'text-muted hover:text-text'}`;

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:p-2">
        {t('app.skipToContent')}
      </a>

      {!focusMode && (
      <header className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur">
        <div className="flex h-14 items-center gap-2 px-4">
          <button
            className={`rounded-lg p-2 hover:bg-surface-2 ${focusMode ? '' : 'lg:hidden'}`}
            onClick={() => setMenuOpen((o) => !o)}
            aria-label={menuOpen ? t('nav.closeMenu') : t('nav.openMenu')}
            aria-expanded={menuOpen}
            aria-controls="curriculum-sidebar"
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-cpu text-white">
              <Cpu size={16} aria-hidden />
            </span>
            <span className="hidden sm:inline">{t('app.name')}</span>
          </Link>

          <nav className="ms-4 hidden items-center gap-1 md:flex" aria-label="Main">
            <NavLink to="/dashboard" className={navCls}>
              <LayoutDashboard size={16} aria-hidden /> {t('nav.dashboard')}
            </NavLink>
            <NavLink to="/lab/cpu-scheduling" className={navCls}>
              <Cpu size={16} aria-hidden /> {t('nav.labs')}
            </NavLink>
          </nav>

          <div className="ms-auto flex items-center gap-1">
            {locales.length > 1 && (
              <label className="flex items-center gap-1 text-sm text-muted">
                <Languages size={16} aria-hidden />
                <span className="sr-only">{t('nav.language')}</span>
                <select
                  value={locale.code}
                  onChange={(e) => setLocale(e.target.value)}
                  className="rounded-md border border-border bg-surface px-1.5 py-1 text-sm text-text"
                >
                  {locales.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nativeName}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <DedicationToggle label={t('nav.prayer')} className="text-muted" />
            <button onClick={toggle} className="rounded-lg p-2 hover:bg-surface-2" aria-label={t('nav.theme')} title={t('nav.theme')}>
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </div>
      </header>
      )}

      <div className="flex">
        {/* Desktop sidebar */}
        {!focusMode && (
          <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-72 shrink-0 overflow-y-auto border-e border-border bg-surface lg:block">
            <CurriculumSidebar id="curriculum-sidebar-desktop" />
          </aside>
        )}

        {/* Mobile drawer */}
        {menuOpen && (
          <>
            <div className={`fixed inset-0 top-14 z-20 bg-black/40 ${focusMode ? '' : 'lg:hidden'}`} onClick={() => setMenuOpen(false)} aria-hidden />
            <aside id="curriculum-sidebar" className={`fixed inset-y-0 start-0 top-14 z-30 w-80 max-w-[85vw] overflow-y-auto border-e border-border bg-surface ${focusMode ? '' : 'lg:hidden'}`}>
              <nav className="flex gap-1 border-b border-border p-2 md:hidden" aria-label="Main">
                <NavLink to="/dashboard" className={navCls}>
                  <LayoutDashboard size={16} aria-hidden /> {t('nav.dashboard')}
                </NavLink>
                <NavLink to="/lab/cpu-scheduling" className={navCls}>
                  <Cpu size={16} aria-hidden /> {t('nav.labs')}
                </NavLink>
              </nav>
              <CurriculumSidebar id="curriculum-sidebar-mobile" />
            </aside>
          </>
        )}

        <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
