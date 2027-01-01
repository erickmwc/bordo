import { differenceInCalendarDays, parseISO } from 'date-fns';
import { useLiveQuery } from 'dexie-react-hooks';
import { Calendar, Compass, LockKeyhole, MapPin, Plus, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import {
  formatShortDate,
  getDayColorHex,
  getTripDates,
  type Destination,
  type Trip,
} from '@bordo/core';
import { PageContainer } from '@/components/layout/AppShell';
import { EmptyState } from '@/components/signature/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { db } from '@/db/database';
import { loadOrResetDemoTrip } from '@/db/demo';
import { SurpriseBanner } from '@/features/surprise/SurpriseBanner';
import { useSurpriseStore } from '@/features/surprise/surpriseStore';
import { useSealedTripId } from '@/features/surprise/useTripSeal';
import { useToday } from '@/lib/useToday';
import { NewTripWizardModal } from './NewTripWizardModal';

function classifyTrip(trip: Trip, todayStr: string): 'ongoing' | 'upcoming' | 'past' {
  if (todayStr >= trip.startDate && todayStr <= trip.endDate) return 'ongoing';
  if (todayStr < trip.startDate) return 'upcoming';
  return 'past';
}

export function TripsHomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const trips = useLiveQuery(() =>
    db.trips
      .filter((tr) => !tr.deletedAt)
      .sortBy('startDate'),
  );
  const destinations = useLiveQuery(() =>
    db.destinations.filter((d) => !d.deletedAt).toArray(),
  );

  const todayStr = useToday();
  const sealedTripId = useSealedTripId();
  const { unlocked } = useSurpriseStore();

  const destsByTrip = useMemo(() => {
    const map = new Map<string, Destination[]>();
    for (const d of destinations ?? []) {
      const list = map.get(d.tripId) ?? [];
      list.push(d);
      map.set(d.tripId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate));
    }
    return map;
  }, [destinations]);

  const grouped = useMemo(() => {
    const ongoing: Trip[] = [];
    const upcoming: Trip[] = [];
    const past: Trip[] = [];
    for (const tr of trips ?? []) {
      const bucket = classifyTrip(tr, todayStr);
      if (bucket === 'ongoing') ongoing.push(tr);
      else if (bucket === 'upcoming') upcoming.push(tr);
      else past.push(tr);
    }
    past.reverse();
    return { ongoing, upcoming, past };
  }, [trips, todayStr]);

  const handleLoadDemo = async () => {
    setDemoLoading(true);
    try {
      const id = await loadOrResetDemoTrip();
      navigate(`/trips/${id}`);
    } finally {
      setDemoLoading(false);
    }
  };

  const renderTripCard = (trip: Trip, status: 'ongoing' | 'upcoming' | 'past') => {
    // Viagem surpresa em segredo: sem nome nem cidades até a pasta ser aberta
    const sealed = trip.id === sealedTripId;
    const masked = sealed && !unlocked;
    const tripDests = masked ? [] : (destsByTrip.get(trip.id) ?? []);
    const totalDays = getTripDates(trip.startDate, trip.endDate).length;
    const accent = getDayColorHex(0, trip.colorSeed);
    const accent2 = getDayColorHex(1, trip.colorSeed);

    let countdownLabel = t('trips.countdown.finished');
    if (status === 'ongoing') {
      const currentDay = differenceInCalendarDays(parseISO(todayStr), parseISO(trip.startDate)) + 1;
      countdownLabel = t('trips.countdown.dayOf', { current: currentDay, total: totalDays });
    } else if (status === 'upcoming') {
      const daysUntil = differenceInCalendarDays(parseISO(trip.startDate), parseISO(todayStr));
      if (daysUntil === 0) countdownLabel = t('trips.countdown.startsToday');
      else if (daysUntil === 1) countdownLabel = t('trips.countdown.startsTomorrow');
      else countdownLabel = t('trips.countdown.startsIn', { days: daysUntil });
    }

    return (
      <Link
        key={trip.id}
        to={`/trips/${trip.id}`}
        data-testid={`trip-card-${trip.id}`}
        className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-paper-sm)] transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-paper-md)]"
      >
        {/* Capa editorial estilo carimbo postal */}
        <div
          className="relative h-32 p-4 flex flex-col justify-between text-white"
          style={{
            background: `linear-gradient(135deg, ${accent} 0%, ${accent2} 100%)`,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-black/25 px-2.5 py-0.5 text-xs font-semibold backdrop-blur-xs tabular-nums">
              {countdownLabel}
            </span>
            {sealed && (
              <span className="inline-flex items-center gap-1 rounded-full bg-black/25 px-2.5 py-0.5 text-xs font-semibold">
                <LockKeyhole className="h-3 w-3" />
                {t('surprise.sealed.badge')}
              </span>
            )}
            {trip.isDemo && (
              <span className="rounded-full bg-white/25 px-2 py-0.5 text-[11px] font-semibold">
                {t('trips.demoBadge')}
              </span>
            )}
          </div>
          <div>
            <h3 className="font-serif text-xl font-bold leading-tight drop-shadow-xs line-clamp-2">
              {masked ? t('surprise.title') : trip.title}
            </h3>
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5 text-terracotta" />
              {formatShortDate(trip.startDate)} — {formatShortDate(trip.endDate)}
            </span>
            <span>·</span>
            <span>{t('trips.countdown.daysCount', { count: totalDays })}</span>
            {!masked && (
              <>
                <span>·</span>
                <Badge className="text-[10px] py-0">{trip.baseCurrency}</Badge>
              </>
            )}
          </div>

          {tripDests.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-seagreen" />
              <p className="text-xs text-ink line-clamp-2">
                {tripDests.map((d) => d.name).join(' · ')}
              </p>
            </div>
          )}
        </div>
      </Link>
    );
  };

  return (
    <PageContainer className="space-y-8">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-6">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold tracking-tight text-ink">
            {t('trips.title')}
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">{t('trips.subtitle')}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() => void handleLoadDemo()}
            disabled={demoLoading}
            data-testid="home-load-demo-btn"
          >
            <Sparkles className="h-4 w-4 text-terracotta" />
            {t('trips.loadDemo')}
          </Button>
          <Button onClick={() => setWizardOpen(true)} data-testid="new-trip-btn">
            <Plus className="h-4 w-4" />
            {t('trips.newTrip')}
          </Button>
        </div>
      </section>

      <SurpriseBanner />

      {trips === undefined || sealedTripId === undefined ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-60" />
          <Skeleton className="h-60" />
        </div>
      ) : trips.length === 0 ? (
        <EmptyState
          title={t('trips.empty.title')}
          description={t('trips.empty.description')}
          illustration="compass"
          action={
            <>
              <Button onClick={() => setWizardOpen(true)}>
                <Plus className="h-4 w-4" />
                {t('trips.newTrip')}
              </Button>
              <Button variant="secondary" onClick={() => void handleLoadDemo()} disabled={demoLoading}>
                <Compass className="h-4 w-4 text-seagreen" />
                {t('trips.loadDemo')}
              </Button>
            </>
          }
        />
      ) : (
        <div className="space-y-8">
          {grouped.ongoing.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-serif text-xl font-semibold text-ink">
                {t('trips.sections.ongoing')}
              </h2>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {grouped.ongoing.map((tr) => renderTripCard(tr, 'ongoing'))}
              </div>
            </section>
          )}

          {grouped.upcoming.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-serif text-xl font-semibold text-ink">
                {t('trips.sections.upcoming')}
              </h2>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {grouped.upcoming.map((tr) => renderTripCard(tr, 'upcoming'))}
              </div>
            </section>
          )}

          {grouped.past.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-serif text-xl font-semibold text-ink">
                {t('trips.sections.past')}
              </h2>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {grouped.past.map((tr) => renderTripCard(tr, 'past'))}
              </div>
            </section>
          )}
        </div>
      )}

      <NewTripWizardModal
        open={wizardOpen}
        onOpenChange={setWizardOpen}
        onCreated={(id) => navigate(`/trips/${id}`)}
      />
    </PageContainer>
  );
}
