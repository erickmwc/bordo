import { Bell, CloudOff, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useParams } from 'react-router';
import { PageContainer } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatCents } from './amounts';
import { request, type Handover, type Notice, type SurpriseState } from './api';
import { CardsTab, useCardText } from './CardsTab';
import { DossierHome } from './DossierHome';
import { InviteShare } from './InviteShare';
import { PassengerHome } from './PassengerHome';
import { PassportTab } from './PassportTab';
import { SavingsTab } from './SavingsTab';
import { SettingsTab } from './SettingsTab';
import './surprise.css';
import { refreshSurprise, useSurpriseStore } from './surpriseStore';
import { flightOf } from './visuals';
import { Welcome } from './Welcome';

const TABS = ['inicio', 'caixinha', 'cartas', 'passaporte', 'ajustes'] as const;
type Tab = (typeof TABS)[number];
const REFRESH_MS = 60_000;

export function SurprisePage() {
  const { t } = useTranslation();
  const { tab = 'inicio' } = useParams();
  const { status, surprise, stale, unlocked } = useSurpriseStore();
  const [invite, setInvite] = useState<{ invite: string; name: string } | null>(null);

  useEffect(() => {
    void refreshSurprise();
    const timer = setInterval(
      () => document.visibilityState === 'visible' && void refreshSurprise(),
      REFRESH_MS,
    );
    return () => clearInterval(timer);
  }, []);

  if (!TABS.includes(tab as Tab)) return <Navigate to="/surpresa" replace />;
  return (
    <PageContainer className="space-y-6">
      {status === 'loading' && <Skeleton className="h-96" />}
      {status === 'none' && <Welcome onInvite={(key, name) => setInvite({ invite: key, name })} />}
      {status === 'unreachable' && (
        <div className="rounded-2xl border border-line bg-surface p-10 text-center">
          <CloudOff className="mx-auto h-8 w-8 text-ink-muted" aria-hidden="true" />
          <p className="mt-3 text-ink">{t('surprise.errors.offline')}</p>
          <Button variant="secondary" className="mt-4" onClick={() => void refreshSurprise()}>
            {t('surprise.retry')}
          </Button>
        </div>
      )}
      {status === 'ready' && surprise && (
        <>
          <SurpriseHeader surprise={surprise} tab={tab as Tab} stale={stale} />
          <Notices notices={surprise.notices} partner={surprise.partner.name} />
          {tab === 'inicio' &&
            (surprise.view.role === 'passenger' ? (
              <PassengerHome
                view={surprise.view}
                roundId={surprise.roundId}
                meId={surprise.me.id}
                currency={surprise.currency}
              />
            ) : (
              <DossierHome surprise={surprise} unlocked={unlocked} />
            ))}
          {tab === 'caixinha' && <SavingsTab meId={surprise.me.id} currency={surprise.currency} />}
          {tab === 'cartas' && <CardsTab />}
          {tab === 'passaporte' && <PassportTab currency={surprise.currency} />}
          {tab === 'ajustes' && <SettingsTab meId={surprise.me.id} partner={surprise.partner} />}
          {surprise.handover && (
            <HandoverDialog handover={surprise.handover} currency={surprise.currency} />
          )}
        </>
      )}
      <Dialog
        open={invite !== null && status === 'ready'}
        onOpenChange={(open) => !open && setInvite(null)}
      >
        {invite && (
          <DialogContent
            title={t('surprise.invite.title', { name: invite.name })}
            description={t('surprise.invite.firstHint', { name: invite.name })}
          >
            <InviteShare {...invite} />
          </DialogContent>
        )}
      </Dialog>
    </PageContainer>
  );
}

function SurpriseHeader({
  surprise,
  tab,
  stale,
}: {
  surprise: SurpriseState;
  tab: Tab;
  stale: boolean;
}) {
  const { t } = useTranslation();
  const { view } = surprise;
  return (
    <header>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="font-serif text-3xl font-bold text-ink sm:text-4xl">
          {t('surprise.title')}
        </h1>
        <p className="text-sm tabular-nums text-ink-muted">
          {flightOf(view.number)}, {view.host} {t('surprise.plans')} {view.passenger}
        </p>
      </div>
      {stale && (
        <p
          className="mt-3 flex items-center gap-2 text-sm text-ink-muted"
          role="status"
          data-testid="surprise-stale"
        >
          <CloudOff className="h-4 w-4 shrink-0" />
          {t('surprise.stale')}
        </p>
      )}
      <nav
        aria-label={t('surprise.title')}
        className="no-scrollbar -mx-4 mt-5 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0"
      >
        {TABS.map((key) => {
          const label = key === 'inicio' ? (view.role === 'host' ? 'dossier' : 'ticket') : key;
          return (
            <Link
              key={key}
              to={key === 'inicio' ? '/surpresa' : `/surpresa/${key}`}
              aria-current={tab === key ? 'page' : undefined}
              data-testid={`surprise-tab-${key}`}
              className={cn(
                'inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm',
                tab === key
                  ? 'border-terracotta font-semibold text-ink'
                  : 'border-transparent font-medium text-ink-muted hover:text-ink',
              )}
            >
              {t(`surprise.tabs.${label}`)}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}

/** Avisos do topo: o app não manda notificação, então tudo que mudou aparece ao abrir. */
function Notices({ notices, partner }: { notices: Notice[]; partner: string }) {
  const { t } = useTranslation();
  const cardText = useCardText();
  if (notices.length === 0) return null;
  const dismiss = (key: string) =>
    void request('POST', '/visto', { key })
      .then(refreshSurprise)
      .catch(() => {});
  return (
    <ul
      className="divide-y divide-line rounded-2xl border border-line bg-surface px-4"
      data-testid="surprise-notices"
    >
      {notices.map((notice) => (
        <li
          key={notice.key ?? notice.kind}
          className="flex min-h-12 items-center gap-3 py-1.5 text-sm text-ink"
        >
          <Bell className="h-4 w-4 shrink-0 text-terracotta" aria-hidden="true" />
          <span className="flex-1">
            {t(`surprise.notices.${notice.kind}`, {
              ...{ count: notice.count, day: notice.day, name: notice.name ?? partner },
              card:
                notice.kind === 'cardUsed'
                  ? cardText({ preset: notice.preset ?? null, text: notice.text ?? null })
                  : '',
            })}
          </span>
          {notice.key && (
            <button
              type="button"
              onClick={() => dismiss(notice.key!)}
              aria-label={t('common.close')}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function HandoverDialog({ handover, currency }: { handover: Handover; currency: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const close = () => {
    setOpen(false);
    void request('POST', '/visto', { key: handover.key })
      .then(refreshSurprise)
      .catch(() => {});
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent title={t('surprise.handover.title')} data-testid="handover">
        <div className="space-y-5 text-center">
          <p className="flex items-center justify-center gap-4 font-serif text-2xl font-semibold text-ink">
            <span className="text-ink-muted">{handover.from}</span>
            <span aria-hidden="true">→</span>
            <span className="surprise-rises text-terracotta-ink">{handover.to}</span>
          </p>
          <p className="text-ink">
            {t(handover.myTurn ? 'surprise.handover.myTurn' : 'surprise.handover.theirTurn', {
              name: handover.to,
            })}
          </p>
          {handover.carryOver > 0 && (
            <p className="text-sm text-ink-muted">
              {t('surprise.handover.carryOver', {
                amount: formatCents(handover.carryOver, currency),
              })}
            </p>
          )}
          <Button onClick={close} className="w-full">
            {t('surprise.handover.ok')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
