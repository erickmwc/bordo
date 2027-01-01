import * as Popover from '@radix-ui/react-popover';
import {
  Activity,
  ArrowLeft,
  CheckSquare,
  Compass,
  DownloadCloud,
  FileText,
  Map as MapIcon,
  MoreHorizontal,
  Pencil,
  Sun,
  Ticket,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { AppHeader } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/badge';
import { EditTripModal } from '@/features/trips/EditTripModal';
import { cn } from '@/lib/utils';

interface TripLink {
  to: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  badge?: number;
}

export function TripShellLayout({
  tripId,
  tripTitle,
  alertCount = 0,
  fullHeight = false,
  children,
}: {
  tripId: string;
  tripTitle: string;
  alertCount?: number;
  fullHeight?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const location = useLocation();
  const [editOpen, setEditOpen] = useState(false);
  const base = `/trips/${tripId}`;

  const today = { to: `${base}/today`, label: t('nav.today'), icon: Sun };
  const itinerary = { to: base, label: t('nav.itinerary'), icon: MapIcon, exact: true };
  const overview = {
    to: `${base}/overview`,
    label: t('nav.overview'),
    icon: Activity,
    badge: alertCount,
  };
  const discover = { to: `${base}/discover`, label: t('nav.discover'), icon: Compass };
  const expenses = { to: `${base}/expenses`, label: t('nav.expenses'), icon: Wallet };
  const reservations = { to: `${base}/reservations`, label: t('nav.reservations'), icon: Ticket };
  const documents = { to: `${base}/documents`, label: t('nav.documents'), icon: FileText };
  const checklists = { to: `${base}/checklists`, label: t('nav.checklists'), icon: CheckSquare };
  const offlineMaps = {
    to: `${base}/offline-maps`,
    label: t('nav.offlineMaps'),
    icon: DownloadCloud,
  };
  const desktopLinks: TripLink[] = [
    today,
    itinerary,
    overview,
    discover,
    expenses,
    reservations,
    documents,
    checklists,
    offlineMaps,
  ];
  // Na barra do celular ficam as que se abrem todo dia; o resto, a um toque no "Mais"
  const mobileLinks: TripLink[] = [today, itinerary, discover, expenses];
  const moreLinks: TripLink[] = [overview, reservations, documents, checklists, offlineMaps];

  const isActive = (to: string, exact?: boolean) =>
    exact ? location.pathname === to : location.pathname.startsWith(to);

  return (
    <div className={cn('flex flex-col bg-paper', fullHeight ? 'h-[100dvh] overflow-hidden' : 'min-h-screen')}>
      <AppHeader compact />

      {/* Sub-barra da viagem (desktop e título mobile) */}
      <div className="flex items-center justify-between gap-2 border-b border-line bg-surface px-3 py-1.5 sm:px-5">
        <div className="flex items-center gap-2 min-w-0">
          <Link
            to="/"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label={t('nav.trips')}
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <h1 className="truncate font-serif text-base sm:text-lg font-bold text-ink">
            {tripTitle}
          </h1>
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            aria-label={t('trips.edit.title')}
            title={t('trips.edit.title')}
            data-testid="edit-trip-btn"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <EditTripModal tripId={tripId} open={editOpen} onOpenChange={setEditOpen} />
        </div>

        {/* Navegação de abas da viagem no Desktop */}
        <nav className="hidden lg:flex items-center gap-1" aria-label={t('nav.tripSections')}>
          {desktopLinks.map((item) => {
            const active = isActive(item.to, item.exact);
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative inline-flex min-h-11 items-center gap-1.5 px-2.5 text-sm transition-colors',
                  active
                    ? 'font-semibold text-ink after:absolute after:inset-x-2.5 after:-bottom-1.5 after:h-0.5 after:bg-terracotta'
                    : 'font-medium text-ink-muted hover:text-ink',
                )}
              >
                {item.label}
                {item.badge !== undefined && item.badge > 0 && (
                  <Badge variant="danger" className="px-1.5 py-0 text-[10px]">
                    {item.badge}
                  </Badge>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Conteúdo principal */}
      <div className={cn('flex-1 min-h-0 flex flex-col', !fullHeight && 'pb-20 lg:pb-8')}>
        {children}
      </div>

      {/* Barra inferior no celular: Hoje, Roteiro, Descobrir, Gastos, Mais */}
      <nav
        aria-label={t('nav.bottom')}
        className="lg:hidden fixed inset-x-0 bottom-0 z-40 flex h-16 items-center justify-around border-t border-line bg-surface/95 px-1 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        {mobileLinks.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.to, item.exact);
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              data-testid={item === today ? 'mobile-nav-today' : undefined}
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 min-w-[60px] min-h-11 rounded-xl text-[11px] font-medium',
                active ? 'text-terracotta-ink font-semibold' : 'text-ink-muted',
              )}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </Link>
          );
        })}

        <Popover.Root>
          <Popover.Trigger asChild>
            <button
              type="button"
              data-testid="mobile-nav-more"
              className="relative flex flex-col items-center justify-center gap-0.5 min-w-[60px] min-h-11 rounded-xl text-[11px] font-medium text-ink-muted cursor-pointer"
            >
              <MoreHorizontal className="h-5 w-5" />
              <span>{t('nav.more')}</span>
              {alertCount > 0 && (
                <span className="absolute right-2.5 top-1.5 h-2 w-2 rounded-full bg-danger" />
              )}
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              side="top"
              align="end"
              sideOffset={10}
              className="z-50 w-56 rounded-2xl border border-line bg-surface p-2 shadow-[var(--shadow-paper-lg)] space-y-1"
            >
              {moreLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className="flex min-h-11 items-center justify-between gap-2 rounded-xl px-3 text-sm font-medium text-ink hover:bg-surface-muted"
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-terracotta" />
                      {item.label}
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <Badge variant="danger">{item.badge}</Badge>
                    )}
                  </Link>
                );
              })}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </nav>
    </div>
  );
}
