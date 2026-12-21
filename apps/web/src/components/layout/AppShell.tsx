import { Compass, Moon, Palette, Settings, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { APP_CONFIG } from '@bordo/core';
import { cn } from '@/lib/utils';
import { SyncStatusBadge } from '../signature/SyncStatusBadge';
import { useTheme } from '../theme/ThemeProvider';

export function AppHeader({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const { resolvedTheme, toggleTheme } = useTheme();
  const location = useLocation();

  return (
    <header
      className={cn(
        'sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-line bg-surface/95 px-3 sm:px-5 backdrop-blur-sm',
        compact ? 'h-13' : 'h-15',
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        <Link
          to="/"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl px-1.5 text-ink hover:opacity-90"
        >
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-terracotta text-terracotta-fg shadow-[var(--shadow-paper-sm)]">
            <Compass className="h-4 w-4" />
          </span>
          <span className="font-serif text-xl font-bold tracking-tight italic">
            {APP_CONFIG.name}
          </span>
        </Link>

        <nav className="hidden md:flex items-center gap-1" aria-label="Navegação principal">
          <Link
            to="/"
            className={cn(
              'inline-flex min-h-9 items-center rounded-lg px-3 text-sm font-medium transition-colors',
              location.pathname === '/'
                ? 'bg-surface-muted text-ink'
                : 'text-ink-muted hover:bg-surface-muted/60 hover:text-ink',
            )}
          >
            {t('nav.trips')}
          </Link>
          <Link
            to="/design"
            className={cn(
              'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors',
              location.pathname === '/design'
                ? 'bg-surface-muted text-ink'
                : 'text-ink-muted hover:bg-surface-muted/60 hover:text-ink',
            )}
          >
            <Palette className="h-3.5 w-3.5" />
            {t('nav.designSystem')}
          </Link>
        </nav>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        <SyncStatusBadge />
        <button
          type="button"
          onClick={toggleTheme}
          data-testid="theme-toggle"
          aria-label={t('theme.label')}
          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-line bg-surface text-ink hover:bg-surface-muted cursor-pointer"
        >
          {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
        <Link
          to="/settings"
          data-testid="nav-settings"
          aria-label={t('nav.settings')}
          className={cn(
            'inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-line bg-surface text-ink hover:bg-surface-muted',
            location.pathname === '/settings' && 'border-terracotta text-terracotta',
          )}
        >
          <Settings className="h-4 w-4" />
        </Link>
      </div>
    </header>
  );
}

export function PageContainer({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className="min-h-screen flex flex-col notebook-paper">
      <AppHeader />
      <main className={cn('mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8', className)}>
        {children}
      </main>
    </div>
  );
}
