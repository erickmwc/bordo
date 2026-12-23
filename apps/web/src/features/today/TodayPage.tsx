import { useLiveQuery } from 'dexie-react-hooks';
import {
  BedDouble,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CloudRain,
  Copy,
  FileText,
  MapPin,
  Navigation,
  Play,
  RotateCcw,
  Square,
  Sun,
  Ticket,
  Umbrella,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import {
  estimateTravelBetween,
  evaluateTripHealth,
  formatDistance,
  formatShortDate,
  getTripDates,
  type ItineraryItem,
  type TripDocument,
  compareOrderKeys,
  getLocalDateFromIso,
  getTodayLocalDate,
} from '@bordo/core';
import { DocumentFullscreenViewer } from '@/components/signature/DocumentFullscreenViewer';
import { PlacePhoto } from '@/components/signature/PlacePhoto';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { db } from '@/db/database';
import { updateRecord } from '@/db/mutations';
import { CapturePanel } from '@/features/capture/CapturePanel';
import { gpsTracker, type GpsTrackerSnapshot } from '@/features/capture/gpsTracker';
import type { TravelerOption } from '@/features/expenses/CurrencyWalletTab';
import { ExpenseFormModal } from '@/features/expenses/ExpenseModals';
import { RainyDayModal } from '@/features/itinerary/RainyDayModal';
import { rainyPlanBKey, revertRainyPlanB } from '@/features/itinerary/rainyPlanStore';
import { useToday } from '@/lib/useToday';
import { TripShellLayout } from '@/features/itinerary/TripShellLayout';
import {
  DEFAULT_MANUAL_EUR_RATES,
  FALLBACK_EUR_RATES,
  getAllKnownCurrencyCodes,
  loadFxRatesSnapshot,
  suggestCurrencyForCountry,
  syncDailyFrankfurterRates,
  type FxRatesSnapshot,
} from '@/fx/frankfurter';
import { openExternalNavigation } from '@/map/navigation';
import { useTripWeather } from '@/weather/useTripWeather';
import { DayWeatherLine } from '@/weather/WeatherViews';

const COUNTRY_TIMEZONES: Record<string, string> = {
  RS: 'Europe/Belgrade',
  BA: 'Europe/Sarajevo',
  HU: 'Europe/Budapest',
  PL: 'Europe/Warsaw',
  CZ: 'Europe/Prague',
  ES: 'Europe/Madrid',
  BR: 'America/Sao_Paulo',
};

const INITIAL_FX_SNAPSHOT: FxRatesSnapshot = {
  source: 'fallback',
  date: getTodayLocalDate(),
  fetchedOn: null,
  ecbRates: { ...FALLBACK_EUR_RATES },
  manualRates: { ...DEFAULT_MANUAL_EUR_RATES },
  table: {
    base: 'EUR',
    rates: { ...FALLBACK_EUR_RATES, ...DEFAULT_MANUAL_EUR_RATES },
  },
};

function formatTimeRange(startAt: string, endAt: string): string {
  const s = startAt.match(/T(\d{2}:\d{2})/)?.[1];
  const e = endAt.match(/T(\d{2}:\d{2})/)?.[1];
  if (s && e) return `${s}–${e}`;
  return s ?? '';
}

export function TodayPage() {
  const { tripId = '' } = useParams();
  const { t } = useTranslation();

  const profile = useLiveQuery(() => db.users.get('local-primary-profile'));
  const trip = useLiveQuery(() => db.trips.get(tripId), [tripId]);
  const tripMembers = useLiveQuery(
    () =>
      db.trip_members
        .where('tripId')
        .equals(tripId)
        .filter((m) => !m.deletedAt)
        .toArray(),
    [tripId],
  );
  const destinations = useLiveQuery(
    () =>
      db.destinations
        .where('tripId')
        .equals(tripId)
        .filter((d) => !d.deletedAt)
        .sortBy('orderKey'),
    [tripId],
  );
  const places = useLiveQuery(() => db.places.filter((p) => !p.deletedAt).toArray(), []);
  const itineraryItems = useLiveQuery(
    () =>
      db.itinerary_items
        .where('tripId')
        .equals(tripId)
        .filter((i) => !i.deletedAt)
        .sortBy('orderKey'),
    [tripId],
  );
  const reservations = useLiveQuery(
    () =>
      db.reservations
        .where('tripId')
        .equals(tripId)
        .filter((r) => !r.deletedAt)
        .sortBy('startAt'),
    [tripId],
  );
  const documents = useLiveQuery(
    () =>
      db.documents
        .where('tripId')
        .equals(tripId)
        .filter((d) => !d.deletedAt)
        .toArray(),
    [tripId],
  );
  const checklistItems = useLiveQuery(
    () =>
      db.checklist_items
        .where('tripId')
        .equals(tripId)
        .filter((c) => !c.deletedAt)
        .toArray(),
    [tripId],
  );
  const paymentMethods = useLiveQuery(
    () => db.payment_methods.filter((pm) => !pm.deletedAt).toArray(),
    [],
  );
  const currencyLots = useLiveQuery(
    () =>
      db.currency_lots
        .filter((l) => !l.deletedAt && (l.tripId === tripId || l.tripId === null))
        .reverse()
        .sortBy('purchasedAt'),
    [tripId],
  );
  const trackPoints = useLiveQuery(
    () =>
      db.track_points
        .where('tripId')
        .equals(tripId)
        .filter((pt) => !pt.deletedAt)
        .sortBy('recordedAt'),
    [tripId],
  );
  const steps = useLiveQuery(
    () =>
      db.steps
        .where('tripId')
        .equals(tripId)
        .filter((s) => !s.deletedAt)
        .sortBy('startedAt'),
    [tripId],
  );
  const photos = useLiveQuery(
    () =>
      db.photos
        .where('tripId')
        .equals(tripId)
        .filter((ph) => !ph.deletedAt)
        .sortBy('takenAt'),
    [tripId],
  );

  // Estado do GPS tracker
  const [trackerState, setTrackerState] = useState<GpsTrackerSnapshot>(() => gpsTracker.getState());
  useEffect(() => gpsTracker.subscribe(setTrackerState), []);

  // Recolher pontos gravados nativamente enquanto o WebView estava suspenso no Android
  useEffect(() => {
    void gpsTracker.drainNativeLocationLog();
  }, []);

  // Cotações offline para o modal rápido de gasto
  const [fxSnapshot, setFxSnapshot] = useState<FxRatesSnapshot>(INITIAL_FX_SNAPSHOT);
  useEffect(() => {
    let active = true;
    void (async () => {
      const local = await loadFxRatesSnapshot();
      if (active) setFxSnapshot(local);
      const synced = await syncDailyFrankfurterRates(false);
      if (active) setFxSnapshot(synced);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Data real vs. "Simular data"
  const realToday = useToday();
  const [simulatedDate, setSimulatedDate] = useState<string>('');
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [rainyDayOpen, setRainyDayOpen] = useState(false);
  const [revertingRainy, setRevertingRainy] = useState(false);
  const [viewerDoc, setViewerDoc] = useState<TripDocument | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const tripDates = useMemo(() => {
    if (!trip) return [];
    return getTripDates(trip.startDate, trip.endDate);
  }, [trip]);

  const isRealTodayInTrip = useMemo(() => {
    if (!trip) return false;
    return realToday >= trip.startDate && realToday <= trip.endDate;
  }, [trip, realToday]);

  const activeDate = useMemo(() => {
    if (simulatedDate) return simulatedDate;
    if (!trip) return realToday;
    if (realToday >= trip.startDate && realToday <= trip.endDate) return realToday;
    if (realToday < trip.startDate) return trip.startDate;
    return trip.endDate;
  }, [simulatedDate, trip, realToday]);

  const activeRainyPlanBRow = useLiveQuery(
    async () =>
      tripId && activeDate
        ? db.sync_meta.get(rainyPlanBKey(tripId, activeDate))
        : undefined,
    [tripId, activeDate],
  );
  const hasActiveRainyPlanB = Boolean(activeRainyPlanBRow?.value);

  const dayNumber = useMemo(() => {
    const idx = tripDates.indexOf(activeDate);
    return idx >= 0 ? idx + 1 : null;
  }, [tripDates, activeDate]);

  const activeDestination = useMemo(() => {
    const list = destinations ?? [];
    return (
      list.find((d) => activeDate >= d.arrivalDate && activeDate < d.departureDate) ??
      list.find((d) => activeDate === d.departureDate) ??
      list[0] ??
      null
    );
  }, [destinations, activeDate]);

  const placesMap = useMemo(() => new Map((places ?? []).map((p) => [p.id, p])), [places]);

  const dayItems = useMemo(
    () =>
      (itineraryItems ?? [])
        .filter((item) => item.date === activeDate)
        .sort((a, b) => compareOrderKeys(a.orderKey, b.orderKey)),
    [itineraryItems, activeDate],
  );

  const nextStop = useMemo<ItineraryItem | null>(
    () => dayItems.find((item) => item.status === 'planned') ?? null,
    [dayItems],
  );
  const nextStopPlace = nextStop?.placeId ? placesMap.get(nextStop.placeId) ?? null : null;

  const nightlyLodging = useMemo(() => {
    const lodgings = (reservations ?? []).filter((r) => r.type === 'lodging');
    return (
      lodgings.find(
        (r) => r.startAt.slice(0, 10) <= activeDate && r.endAt.slice(0, 10) > activeDate,
      ) ??
      lodgings.find(
        (r) => r.startAt.slice(0, 10) <= activeDate && r.endAt.slice(0, 10) >= activeDate,
      ) ??
      null
    );
  }, [reservations, activeDate]);

  const dayReservations = useMemo(
    () =>
      (reservations ?? []).filter(
        (r) =>
          r.type !== 'lodging' &&
          (r.startAt.slice(0, 10) === activeDate || r.endAt.slice(0, 10) === activeDate),
      ),
    [reservations, activeDate],
  );

  const documentsMap = useMemo(() => new Map((documents ?? []).map((d) => [d.id, d])), [documents]);

  const quickBoardingDocs = useMemo(() => {
    const linkedIds = new Set(
      dayReservations.map((r) => r.documentId).filter((id): id is string => Boolean(id)),
    );
    return (documents ?? []).filter(
      (doc) =>
        linkedIds.has(doc.id) ||
        doc.type === 'boarding_pass' ||
        doc.type === 'ticket' ||
        doc.type === 'voucher',
    );
  }, [documents, dayReservations]);

  // Posição GPS atual (ao vivo ou último ponto registrado no dia)
  const latestReferenceCoords = useMemo(() => {
    if (trackerState.lastPosition) {
      return {
        lat: trackerState.lastPosition.lat,
        lng: trackerState.lastPosition.lng,
        source: 'gps' as const,
      };
    }
    const dayPoints = (trackPoints ?? []).filter((p) => getLocalDateFromIso(p.recordedAt) === activeDate);
    const lastPt = dayPoints[dayPoints.length - 1] ?? (trackPoints ?? [])[(trackPoints ?? []).length - 1];
    if (lastPt) {
      return { lat: lastPt.lat, lng: lastPt.lng, source: 'gps' as const };
    }
    if (nightlyLodging?.destinationLat != null && nightlyLodging?.destinationLng != null) {
      return {
        lat: nightlyLodging.destinationLat,
        lng: nightlyLodging.destinationLng,
        source: 'lodging' as const,
      };
    }
    return null;
  }, [trackerState.lastPosition, trackPoints, activeDate, nightlyLodging]);

  const nextStopEstimate = useMemo(() => {
    if (!nextStopPlace || !latestReferenceCoords) return null;
    return {
      ...estimateTravelBetween(latestReferenceCoords, nextStopPlace),
      source: latestReferenceCoords.source,
    };
  }, [nextStopPlace, latestReferenceCoords]);

  const alertCount = useMemo(() => {
    if (!trip || !destinations || !reservations || !itineraryItems || !checklistItems) return 0;
    return evaluateTripHealth({
      trip,
      destinations,
      reservations,
      itineraryItems,
      checklistItems,
    }).alerts.length;
  }, [trip, destinations, reservations, itineraryItems, checklistItems]);

  const weather = useTripWeather(trip, destinations);

  const travelers = useMemo<TravelerOption[]>(() => {
    if (tripMembers && tripMembers.length > 0) {
      return tripMembers.map((m) => ({
        id: m.userId ?? m.id,
        name: m.displayName || m.invitedEmail || t('expenses.unknownTraveler'),
      }));
    }
    return [{ id: trip?.ownerId ?? 'local-user', name: profile?.name ?? t('common.you') }];
  }, [tripMembers, trip?.ownerId, profile?.name, t]);

  const knownCurrencies = useMemo(() => getAllKnownCurrencyCodes(fxSnapshot), [fxSnapshot]);
  const suggestedDayCurrency = suggestCurrencyForCountry(activeDestination?.countryCode, 'EUR');
  const suggestedDayTimeZone = activeDestination?.countryCode
    ? COUNTRY_TIMEZONES[activeDestination.countryCode] ?? 'Europe/Budapest'
    : 'Europe/Budapest';

  const isTrackingThisTrip = trackerState.active && trackerState.tripId === tripId;
  const distanceUnit = profile?.distanceUnit ?? 'km';

  const handleToggleTracking = async () => {
    if (isTrackingThisTrip) {
      await gpsTracker.stop();
    } else {
      await gpsTracker.start(tripId, {
        distanceFilterMeters: 50,
        notificationTitle: t('capture.nativeNotificationTitle'),
        notificationMessage: t('capture.nativeNotificationMessage'),
      });
    }
  };

  const handleMarkNextStopDone = async (item: ItineraryItem) => {
    await updateRecord(
      'itinerary_items',
      item.id,
      { status: item.status === 'done' ? 'planned' : 'done' },
      { recordUndo: true, undoLabel: 'status' },
    );
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1500);
    } catch {
      // Clipboard indisponível
    }
  };

  if (!trip) return null;

  return (
    <TripShellLayout tripId={trip.id} tripTitle={trip.title} alertCount={alertCount}>
      <div className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-6 space-y-6">
        {/* Cabeçalho do Modo Hoje + Seletor Simular Data */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="terracotta" data-testid="today-active-city-badge">
                {activeDestination ? activeDestination.name : trip.title}
              </Badge>
              {dayNumber && (
                <Badge variant="default">
                  {t('trips.countdown.dayOf', { current: dayNumber, total: tripDates.length })}
                </Badge>
              )}
              {simulatedDate ? (
                <Badge variant="amber" data-testid="today-simulated-badge">
                  {t('today.simulatedDateBadge')}
                </Badge>
              ) : !isRealTodayInTrip ? (
                <Badge variant="default">{t('today.previewDateBadge')}</Badge>
              ) : null}
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-ink">
              {t('today.title')} · {formatShortDate(activeDate)}
            </h2>
            <p className="text-sm text-ink-muted">{t('today.subtitle')}</p>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label
                htmlFor="today-simulate-date"
                className="mb-1 flex items-center gap-1 text-xs font-medium text-ink-muted"
              >
                <Calendar className="h-3.5 w-3.5 text-terracotta" />
                {t('today.simulateDate')}
              </label>
              <Input
                id="today-simulate-date"
                type="date"
                value={activeDate}
                min={trip.startDate}
                max={trip.endDate}
                onChange={(e) => setSimulatedDate(e.target.value)}
                data-testid="today-simulate-date-input"
                className="w-44"
              />
            </div>
            {simulatedDate && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setSimulatedDate('')}
                data-testid="today-reset-date-btn"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t('today.useRealDate')}
              </Button>
            )}
          </div>
        </div>

        <DayWeatherLine
          weather={weather.byDate.get(activeDate)}
          onOpenPlanB={() => setRainyDayOpen(true)}
        />

        {/* Barra de ações rápidas de rua (Gasto agora + Choveu? Plano B + Rastreio GPS) */}
        <div className="grid gap-3 sm:grid-cols-3">
          <Button
            type="button"
            size="lg"
            onClick={() => setExpenseModalOpen(true)}
            data-testid="today-quick-expense-btn"
            className="w-full justify-between px-4"
          >
            <span className="flex items-center gap-2">
              <Wallet className="h-5 w-5 shrink-0" />
              <span className="truncate">{t('today.quickExpense')}</span>
            </span>
            <Badge className="bg-white/20 text-white border-0">{suggestedDayCurrency}</Badge>
          </Button>

          <Button
            type="button"
            size="lg"
            variant="secondary"
            onClick={() => setRainyDayOpen(true)}
            data-testid="today-rainy-plan-btn"
            className="w-full justify-between px-4 border-seagreen/45 text-seagreen hover:bg-seagreen-soft/50"
          >
            <span className="flex items-center gap-2">
              <CloudRain className="h-5 w-5 shrink-0" />
              <span className="truncate">{t('rainyDay.button')}</span>
            </span>
            <Badge variant="seagreen">{t('rainyDay.windows.now')}</Badge>
          </Button>

          <Button
            type="button"
            size="lg"
            variant={isTrackingThisTrip ? 'danger' : 'secondary'}
            onClick={() => void handleToggleTracking()}
            data-testid="today-quick-gps-btn"
            className="w-full justify-between px-4"
          >
            <span className="flex items-center gap-2">
              {isTrackingThisTrip ? <Square className="h-4 w-4 shrink-0" /> : <Play className="h-4 w-4 shrink-0 text-seagreen" />}
              <span className="truncate">
                {isTrackingThisTrip ? t('capture.stopTracking') : t('capture.startTracking')}
              </span>
            </span>
            <Badge variant={isTrackingThisTrip ? 'danger' : 'default'}>
              {isTrackingThisTrip ? t('today.gpsLive') : t('today.gpsPaused')}
            </Badge>
          </Button>
        </div>

        {/* Faixa fixa persistente quando Plano B de chuva está ativo (sobrevive a fechar o app!) */}
        {hasActiveRainyPlanB && (
          <div
            data-testid="today-rainy-plan-b-banner"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-seagreen/45 bg-seagreen-soft/65 px-4 py-3 text-sm text-ink shadow-[var(--shadow-paper-sm)]"
          >
            <span className="inline-flex items-center gap-2 font-semibold text-ink">
              <Umbrella className="h-5 w-5 text-seagreen shrink-0" />
              {t('rainyDay.activeBanner')}
            </span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={revertingRainy}
              onClick={async () => {
                setRevertingRainy(true);
                try {
                  await revertRainyPlanB(trip.id, activeDate);
                } finally {
                  setRevertingRainy(false);
                }
              }}
              data-testid="today-rainy-plan-b-revert-btn"
              className="min-h-10"
            >
              <RotateCcw className="h-4 w-4" />
              {t('rainyDay.revertBtn')}
            </Button>
          </div>
        )}

        {/* Grid principal: Próxima Parada + Hospedagem da Noite */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Próxima parada em destaque */}
          <Card
            data-testid="today-next-stop-card"
            className="lg:col-span-7 border-terracotta/30 bg-surface"
          >
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-terracotta">
                  {t('today.nextStopTitle')}
                </span>
                {nextStop?.startTime && (
                  <Badge variant="terracotta" className="tabular-nums">
                    <Clock className="h-3 w-3" />
                    {nextStop.startTime}
                  </Badge>
                )}
              </div>

              {nextStop ? (
                <>
                  <div className="flex flex-col sm:flex-row gap-4 items-start">
                    {nextStopPlace && (
                      <div className="h-36 w-full sm:h-28 sm:w-28 shrink-0 overflow-hidden rounded-2xl border border-line bg-surface-muted">
                        <PlacePhoto place={nextStopPlace} alt={nextStop.title} />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <h3
                        className="font-serif text-2xl font-bold text-ink"
                        data-testid="today-next-stop-title"
                      >
                        {nextStop.title}
                      </h3>
                      {nextStopPlace?.address && (
                        <p className="text-sm text-ink-muted flex items-start gap-1.5">
                          <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-terracotta" />
                          <span>{nextStopPlace.address}</span>
                        </p>
                      )}
                      {nextStopEstimate && (
                        <p
                          className="text-xs font-medium text-seagreen flex flex-wrap items-center gap-2 pt-1"
                          data-testid="today-next-stop-distance"
                        >
                          <span>
                            {t(
                              nextStopEstimate.source === 'gps'
                                ? 'today.distanceFromGps'
                                : 'today.distanceFromHotel',
                              {
                                distance: formatDistance(
                                  nextStopEstimate.straightLineKm,
                                  distanceUnit,
                                ),
                              },
                            )}
                          </span>
                          <span>·</span>
                          <span>
                            {nextStopEstimate.recommendedMode === 'walk'
                              ? t('today.walkMinutes', {
                                  minutes: nextStopEstimate.walkingMinutes,
                                })
                              : t('today.driveMinutes', {
                                  minutes: nextStopEstimate.drivingMinutes,
                                })}
                          </span>
                        </p>
                      )}
                      {nextStop.notes && (
                        <p className="rounded-xl bg-surface-muted/70 px-3 py-2 text-xs text-ink-muted">
                          {nextStop.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2.5 pt-1">
                    {nextStopPlace && (
                      <Button
                        type="button"
                        size="lg"
                        onClick={() =>
                          openExternalNavigation(
                            nextStopPlace.lat,
                            nextStopPlace.lng,
                            nextStop.title,
                          )
                        }
                        data-testid="today-next-stop-go-btn"
                        className="flex-1 sm:flex-none min-w-[140px]"
                      >
                        <Navigation className="h-4 w-4" />
                        {t('today.go')}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="lg"
                      variant="secondary"
                      onClick={() => void handleMarkNextStopDone(nextStop)}
                      data-testid="today-next-stop-done-btn"
                      className="flex-1 sm:flex-none"
                    >
                      <CheckCircle2 className="h-4 w-4 text-seagreen" />
                      {t('today.markDone')}
                    </Button>
                  </div>
                </>
              ) : (
                <div className="py-4 space-y-2">
                  <p className="font-serif text-lg font-bold text-ink">
                    {dayItems.length > 0 ? t('today.allDoneTitle') : t('today.noStopsTitle')}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {dayItems.length > 0
                      ? t('today.allDoneDescription')
                      : t('today.noStopsDescription')}
                  </p>
                  <Link
                    to={`/trips/${trip.id}`}
                    className="inline-flex items-center gap-1 text-sm font-medium text-terracotta hover:underline"
                  >
                    {t('today.openFullItinerary')}
                  </Link>
                </div>
              )}

              {/* Lista resumida das paradas do dia */}
              {dayItems.length > 1 && (
                <div className="pt-3 border-t border-line space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    {t('today.dayScheduleTitle', { count: dayItems.length })}
                  </p>
                  <div className="space-y-1.5">
                    {dayItems.map((item) => {
                      const place = item.placeId ? placesMap.get(item.placeId) : null;
                      const isDone = item.status === 'done';
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-paper/70 px-3 py-2 text-sm"
                        >
                          <button
                            type="button"
                            onClick={() => void handleMarkNextStopDone(item)}
                            className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                          >
                            <span
                              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                                isDone
                                  ? 'border-seagreen bg-seagreen text-white'
                                  : 'border-line-strong bg-surface'
                              }`}
                            >
                              {isDone && <Check className="h-3 w-3" />}
                            </span>
                            <span
                              className={`truncate ${
                                isDone ? 'line-through text-ink-muted' : 'text-ink font-medium'
                              }`}
                            >
                              {item.startTime ? `${item.startTime} · ` : ''}
                              {item.title}
                            </span>
                          </button>
                          {place && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                openExternalNavigation(place.lat, place.lng, item.title)
                              }
                            >
                              <Navigation className="h-3.5 w-3.5 text-terracotta" />
                              {t('today.go')}
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Hospedagem da noite */}
          <Card data-testid="today-lodging-card" className="lg:col-span-5">
            <CardContent className="p-5 flex flex-col justify-between h-full space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                    <BedDouble className="h-4 w-4 text-terracotta" />
                    {t('today.lodgingTitle')}
                  </span>
                  {nightlyLodging?.confirmationCode && (
                    <button
                      type="button"
                      onClick={() => void handleCopyCode(nightlyLodging.confirmationCode!)}
                      className="inline-flex items-center gap-1 rounded-lg bg-surface-muted px-2 py-1 text-xs font-mono font-semibold text-ink hover:bg-terracotta/15 cursor-pointer"
                    >
                      <span>{nightlyLodging.confirmationCode}</span>
                      <Copy className="h-3 w-3 text-ink-muted" />
                      {copiedCode === nightlyLodging.confirmationCode && (
                        <span className="text-[10px] text-seagreen">{t('common.copied')}</span>
                      )}
                    </button>
                  )}
                </div>

                {nightlyLodging ? (
                  <div className="space-y-1.5">
                    <h3
                      className="font-serif text-xl font-bold text-ink"
                      data-testid="today-lodging-name"
                    >
                      {nightlyLodging.provider}
                    </h3>
                    {nightlyLodging.address && (
                      <p className="text-sm text-ink-muted flex items-start gap-1.5">
                        <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-terracotta" />
                        <span>{nightlyLodging.address}</span>
                      </p>
                    )}
                    <p className="text-xs text-ink-muted tabular-nums pt-1">
                      Check-in {formatShortDate(nightlyLodging.startAt.slice(0, 10))} · Check-out{' '}
                      {formatShortDate(nightlyLodging.endAt.slice(0, 10))}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-ink-muted">{t('today.noLodging')}</p>
                )}
              </div>

              {nightlyLodging &&
                nightlyLodging.destinationLat !== null &&
                nightlyLodging.destinationLng !== null && (
                  <Button
                    type="button"
                    size="lg"
                    variant="secondary"
                    onClick={() =>
                      openExternalNavigation(
                        nightlyLodging.destinationLat!,
                        nightlyLodging.destinationLng!,
                        nightlyLodging.provider,
                      )
                    }
                    data-testid="today-lodging-go-btn"
                    className="w-full"
                  >
                    <Navigation className="h-4 w-4 text-terracotta" />
                    {t('today.goToLodging')}
                  </Button>
                )}
            </CardContent>
          </Card>
        </div>

        {/* Reservas e Cartões de Embarque do dia */}
        <Card data-testid="today-reservations-card">
          <CardContent className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif text-lg font-bold text-ink flex items-center gap-2">
                <Ticket className="h-5 w-5 text-terracotta" />
                {t('today.reservationsAndPassesTitle')}
              </h3>
              <Link
                to={`/trips/${trip.id}/documents`}
                className="text-xs font-medium text-terracotta hover:underline"
              >
                {t('today.viewAllDocuments')}
              </Link>
            </div>

            {dayReservations.length === 0 && quickBoardingDocs.length === 0 ? (
              <p className="text-sm text-ink-muted">{t('today.noReservationsToday')}</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {dayReservations.map((res) => {
                  const linkedDoc = res.documentId ? documentsMap.get(res.documentId) ?? null : null;
                  return (
                    <div
                      key={res.id}
                      className="rounded-xl border border-line bg-paper/70 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="default">{t(`reservations.types.${res.type}`)}</Badge>
                        <span className="text-xs text-ink-muted tabular-nums">
                          {formatTimeRange(res.startAt, res.endAt)}
                        </span>
                      </div>
                      <p className="font-serif text-base font-bold text-ink">{res.provider}</p>
                      {(res.originName || res.destinationName) && (
                        <p className="text-xs text-ink-muted">
                          {res.originName ?? ''}
                          {res.originName && res.destinationName ? ' → ' : ''}
                          {res.destinationName ?? ''}
                        </p>
                      )}
                      {res.confirmationCode && (
                        <p className="text-xs font-mono text-ink">
                          {t('reservations.fields.confirmationCode')}: {res.confirmationCode}
                        </p>
                      )}
                      {linkedDoc && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => setViewerDoc(linkedDoc)}
                          className="w-full"
                        >
                          <Sun className="h-3.5 w-3.5" />
                          {t('today.openBoardingPass')}
                        </Button>
                      )}
                    </div>
                  );
                })}

                {quickBoardingDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="rounded-xl border border-line bg-paper/70 p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-terracotta/15 text-terracotta">
                        <FileText className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <Badge variant="amber" className="mb-1 text-[10px]">
                          {t(`documents.types.${doc.type}`)}
                        </Badge>
                        <p className="font-serif text-sm font-bold text-ink truncate">{doc.title}</p>
                        <p className="text-[11px] text-ink-muted truncate">{doc.fileName}</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setViewerDoc(doc)}
                      data-testid={`today-open-doc-${doc.id}`}
                      className="w-full"
                    >
                      <Sun className="h-3.5 w-3.5" />
                      {t('today.openBoardingPass')}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Captura da Viagem (Rastreio GPS, Passos e Fotos EXIF) */}
        <CapturePanel
          tripId={trip.id}
          activeDate={activeDate}
          activeDestination={activeDestination}
          dayItems={dayItems}
          allItems={itineraryItems ?? []}
          places={places ?? []}
          trackPoints={trackPoints ?? []}
          steps={steps ?? []}
          photos={photos ?? []}
          trackerState={trackerState}
          onToggleTracking={handleToggleTracking}
        />
      </div>

      {/* Modal rápido de gasto pré-preenchido com data/cidade/moeda do dia */}
      <ExpenseFormModal
        open={expenseModalOpen}
        onOpenChange={setExpenseModalOpen}
        tripId={trip.id}
        tripStartDate={trip.startDate}
        tripBaseCurrency={trip.baseCurrency}
        homeCurrency={profile?.homeCurrency ?? 'BRL'}
        destinations={destinations ?? []}
        places={places ?? []}
        paymentMethods={paymentMethods ?? []}
        currencyLots={currencyLots ?? []}
        travelers={travelers}
        fxSnapshot={fxSnapshot}
        currencies={knownCurrencies}
        editingExpense={null}
        initialDate={activeDate}
        initialCurrency={suggestedDayCurrency}
        initialTimeZone={suggestedDayTimeZone}
      />

      {/* Visualizador offline em 1 toque já com brilho máximo ativado */}
      <DocumentFullscreenViewer
        document={viewerDoc}
        initialBoardingMode={true}
        onClose={() => setViewerDoc(null)}
      />

      {/* Dia Gêmeo de chuva (100% offline, focado no que ainda vai acontecer hoje) */}
      <RainyDayModal
        open={rainyDayOpen}
        onOpenChange={setRainyDayOpen}
        tripId={trip.id}
        rainyDate={activeDate}
        defaultWindow="now"
        activeDestination={activeDestination}
        allItems={itineraryItems ?? []}
        placesMap={placesMap}
        reservations={reservations ?? []}
        anchorCoordinates={
          latestReferenceCoords
            ? { lat: latestReferenceCoords.lat, lng: latestReferenceCoords.lng }
            : null
        }
      />
    </TripShellLayout>
  );
}
