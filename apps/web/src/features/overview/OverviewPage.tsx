import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BedDouble,
  BookOpen,
  CheckCircle2,
  DownloadCloud,
  MapPin,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { evaluateTripHealth, formatShortDate, type HealthAlert } from '@bordo/core';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { db } from '@/db/database';
import { TripShellLayout } from '@/features/itinerary/TripShellLayout';
import { findPackForDestination } from '@/map/offlinePacks';
import { useTripWeather } from '@/weather/useTripWeather';
import { TripWeatherCard } from '@/weather/WeatherViews';

export function OverviewPage() {
  const { tripId = '' } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const trip = useLiveQuery(() => db.trips.get(tripId), [tripId]);
  const destinations = useLiveQuery(
    () =>
      db.destinations
        .where('tripId')
        .equals(tripId)
        .filter((d) => !d.deletedAt)
        .toArray(),
    [tripId],
  );
  const reservations = useLiveQuery(
    () =>
      db.reservations
        .where('tripId')
        .equals(tripId)
        .filter((r) => !r.deletedAt)
        .toArray(),
    [tripId],
  );
  const items = useLiveQuery(
    () =>
      db.itinerary_items
        .where('tripId')
        .equals(tripId)
        .filter((i) => !i.deletedAt)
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
  const offlinePacks = useLiveQuery(() =>
    db.offline_packs.filter((p) => !p.deletedAt).toArray(),
  );

  const sortedDests = useMemo(
    () => [...(destinations ?? [])].sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate)),
    [destinations],
  );

  const health = useMemo(() => {
    if (
      !trip ||
      destinations === undefined ||
      reservations === undefined ||
      items === undefined ||
      checklistItems === undefined
    ) {
      return null;
    }
    return evaluateTripHealth({
      trip,
      destinations: sortedDests,
      reservations,
      itineraryItems: items,
      checklistItems,
    });
  }, [trip, destinations, sortedDests, reservations, items, checklistItems]);

  const offlineReadiness = useMemo(() => {
    const missingCities = sortedDests.filter(
      (d) => !findPackForDestination(offlinePacks ?? [], d),
    );
    return {
      readyCount: sortedDests.length - missingCities.length,
      totalCount: sortedDests.length,
      missingCities,
    };
  }, [sortedDests, offlinePacks]);

  const weather = useTripWeather(trip, destinations);

  const handleFixAlert = (alert: HealthAlert) => {
    if (alert.action.kind === 'open_reservations') {
      const qs = new URLSearchParams();
      if (alert.type === 'missing_lodging') qs.set('type', 'lodging');
      if (alert.type === 'missing_intercity_transport') qs.set('type', 'train');
      if (alert.action.date) qs.set('date', alert.action.date);
      if (alert.action.city) qs.set('city', alert.action.city);
      qs.set('new', '1');
      navigate(`/trips/${tripId}/reservations?${qs.toString()}`);
      return;
    }
    if (alert.action.kind === 'open_checklists') {
      navigate(`/trips/${tripId}/checklists`);
      return;
    }
    if (alert.action.kind === 'open_itinerary_day') {
      const qs = alert.action.date ? `?date=${alert.action.date}` : '';
      navigate(`/trips/${tripId}${qs}`);
    }
  };

  if (!trip || !health) return null;

  return (
    <TripShellLayout tripId={trip.id} tripTitle={trip.title} alertCount={health.alerts.length}>
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-ink">
              {t('overview.title')}
            </h2>
            <p className="mt-1 text-sm text-ink-muted tabular-nums">
              {formatShortDate(trip.startDate)} — {formatShortDate(trip.endDate)} ·{' '}
              {t('overview.daysCount', { count: health.totalDays })} ·{' '}
              {t('overview.citiesCount', { count: health.cityCount })}
            </p>
          </div>
          <Button variant="secondary" asChild>
            <Link to={`/trips/${trip.id}`}>{t('nav.itinerary')}</Link>
          </Button>
        </div>

        {/* Cartões de resumo + Selo de Prontidão Offline */}
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5">
                <BedDouble className="h-4 w-4 text-seagreen" />
                {t('overview.lodging')}
              </CardDescription>
              <CardTitle className="tabular-nums text-2xl">
                {t('overview.nightsCovered', {
                  covered: health.coveredNights,
                  total: health.totalNights,
                })}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-ink-muted">
              {health.coveredNights === health.totalNights
                ? t('overview.allNightsCovered')
                : t('overview.nightsMissing', { count: health.totalNights - health.coveredNights })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-terracotta" />
                {t('overview.cities')}
              </CardDescription>
              <CardTitle className="tabular-nums text-2xl">
                {t('overview.citiesCount', { count: health.cityCount })}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-ink-muted line-clamp-2">
              {sortedDests.map((d) => d.name).join(' → ') || t('overview.noCities')}
            </CardContent>
          </Card>

          {/* Inovação: Selo de Prontidão Offline */}
          <Card className="border-seagreen/40 bg-seagreen-soft/30" data-testid="offline-readiness-card">
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5 text-seagreen font-medium">
                <WifiOff className="h-4 w-4" />
                {t('overview.offlineReadiness.title')}
              </CardDescription>
              <CardTitle className="text-lg leading-snug">
                {t('overview.offlineReadiness.badge', {
                  ready: offlineReadiness.readyCount,
                  total: offlineReadiness.totalCount,
                })}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {offlineReadiness.missingCities.length === 0 && offlineReadiness.totalCount > 0 ? (
                <p className="text-xs font-medium text-seagreen">
                  {t('overview.offlineReadiness.allReady', { total: offlineReadiness.totalCount })}
                </p>
              ) : (
                <p className="text-xs text-ink-muted">
                  {t('overview.offlineReadiness.missingList', {
                    cities: offlineReadiness.missingCities.map((c) => c.name).join(', '),
                  })}
                </p>
              )}
              <Button size="sm" variant="seagreen" asChild>
                <Link to={`/trips/${trip.id}/offline-maps`}>
                  <DownloadCloud className="h-4 w-4" />
                  {t('overview.offlineReadiness.downloadAll')}
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>

        <TripWeatherCard tripId={trip.id} weather={weather} />

        {/* Painel de Saúde do Roteiro */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-terracotta" />
                {t('overview.healthTitle')}
              </CardTitle>
              <div className="flex items-center gap-2">
                {health.errorCount > 0 && (
                  <Badge variant="danger">{t('overview.criticalCount', { count: health.errorCount })}</Badge>
                )}
                {health.warningCount > 0 && (
                  <Badge variant="amber">{t('overview.warningCount', { count: health.warningCount })}</Badge>
                )}
                {health.alerts.length === 0 && <Badge variant="seagreen">{t('overview.healthyBadge')}</Badge>}
              </div>
            </div>
          </CardHeader>

          <CardContent>
            {health.alerts.length === 0 ? (
              <div className="flex items-center gap-3 rounded-xl bg-seagreen-soft p-4 text-sm font-medium text-ink">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-seagreen" />
                <span>{t('overview.allHealthy')}</span>
              </div>
            ) : (
              <ul className="space-y-2.5" data-testid="health-alerts-list">
                {health.alerts.map((alert) => {
                  const isError = alert.severity === 'error';
                  return (
                    <li
                      key={alert.id}
                      data-testid={`health-alert-${alert.type}`}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border p-4 ${
                        isError
                          ? 'border-danger/40 bg-danger-soft/60'
                          : 'border-amber/40 bg-amber-soft/50'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {isError ? (
                          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
                        ) : (
                          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber" />
                        )}
                        <div>
                          <p className="font-semibold text-sm text-ink">
                            {t(alert.titleKey, alert.params)}
                          </p>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            {t(alert.descriptionKey, alert.params)}
                          </p>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant={isError ? 'primary' : 'secondary'}
                        onClick={() => handleFixAlert(alert)}
                        data-testid={`fix-alert-${alert.type}`}
                        className="shrink-0"
                      >
                        {t('overview.fixAction')}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card data-testid="book-card">
          <CardContent className="flex flex-col gap-4 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-terracotta" />
                {t('book.title')}
              </CardTitle>
              <CardDescription className="mt-1">{t('book.card.description')}</CardDescription>
            </div>
            <Button variant="secondary" asChild className="shrink-0">
              <Link to={`/trips/${trip.id}/book`}>{t('book.card.open')}</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </TripShellLayout>
  );
}
