import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  DownloadCloud,
  Globe,
  HardDrive,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import {
  evaluateTripHealth,
  formatBytes,
  type OfflinePack,
  type Place,
} from '@bordo/core';
import { confirmAction } from '@/components/feedback/feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { TILES_SERVICE_URL } from '@/config/services';
import { db } from '@/db/database';
import { TripShellLayout } from '@/features/itinerary/TripShellLayout';
import {
  computeDestinationOfflineBbox,
  downloadCityOfflinePack,
  downloadWorldBasePack,
  findPackForDestination,
  findPublishedCityMap,
  loadOfflineMapsIndex,
  OfflineMapError,
  type OfflineMapErrorReason,
  removeOfflinePack,
  type OfflineMapsIndex,
} from '@/map/offlinePacks';

export function OfflineMapsPage() {
  const { tripId = '' } = useParams();
  const { t } = useTranslation();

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
  const items = useLiveQuery(
    () =>
      db.itinerary_items
        .where('tripId')
        .equals(tripId)
        .filter((i) => !i.deletedAt)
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
  const checklistItems = useLiveQuery(
    () =>
      db.checklist_items
        .where('tripId')
        .equals(tripId)
        .filter((c) => !c.deletedAt)
        .toArray(),
    [tripId],
  );
  const allPlaces = useLiveQuery(() => db.places.filter((p) => !p.deletedAt).toArray());
  const offlinePacks = useLiveQuery(() =>
    db.offline_packs.filter((p) => !p.deletedAt).toArray(),
  );

  // undefined = ainda consultando a lista de mapas publicados
  const [mapsIndex, setMapsIndex] = useState<OfflineMapsIndex | null | undefined>(undefined);
  const [progressByKey, setProgressByKey] = useState<Record<string, number>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void loadOfflineMapsIndex().then((index) => active && setMapsIndex(index));
    return () => {
      active = false;
    };
  }, []);

  const sortedDests = useMemo(
    () => [...(destinations ?? [])].sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate)),
    [destinations],
  );

  const placesMap = useMemo(() => {
    const m = new Map<string, Place>();
    for (const p of allPlaces ?? []) m.set(p.id, p);
    return m;
  }, [allPlaces]);

  const cities = useMemo(
    () =>
      sortedDests.map((dest) => ({
        dest,
        pack: findPackForDestination(offlinePacks ?? [], dest),
        published: findPublishedCityMap(mapsIndex ?? null, dest),
      })),
    [sortedDests, offlinePacks, mapsIndex],
  );

  const worldPack = useMemo(
    () => (offlinePacks ?? []).find((p) => p.isWorldBase) ?? null,
    [offlinePacks],
  );

  const totalStorageBytes = useMemo(
    () =>
      (offlinePacks ?? [])
        .filter((p) => p.status === 'ready')
        .reduce((acc, p) => acc + (p.sizeBytes || 0), 0),
    [offlinePacks],
  );

  const health = useMemo(() => {
    if (!trip) return null;
    return evaluateTripHealth({
      trip,
      destinations: sortedDests,
      reservations: reservations ?? [],
      itineraryItems: items ?? [],
      checklistItems: checklistItems ?? [],
    });
  }, [trip, sortedDests, reservations, items, checklistItems]);

  /** Devolve o motivo da falha, ou `null` se baixou. */
  const runDownload = async (
    key: string,
    download: (onProgress: (percent: number) => void) => Promise<void>,
  ): Promise<OfflineMapErrorReason | 'unknown' | null> => {
    setErrorMsg(null);
    setBusyKey(key);
    setProgressByKey((prev) => ({ ...prev, [key]: 0 }));
    try {
      await download((pct) => setProgressByKey((prev) => ({ ...prev, [key]: pct })));
      return null;
    } catch (err) {
      const reason = err instanceof OfflineMapError ? err.reason : 'unknown';
      setErrorMsg(t(`offlineMaps.errors.${reason}`));
      return reason;
    } finally {
      setBusyKey(null);
    }
  };

  const handleDownloadCity = ({ dest, published }: (typeof cities)[number]) =>
    runDownload(dest.id, (onProgress) =>
      downloadCityOfflinePack({
        tripId,
        destination: dest,
        published,
        baseVersion: mapsIndex?.baseVersion ?? '',
        customBbox: computeDestinationOfflineBbox(dest, items ?? [], placesMap, reservations ?? []),
        onProgress,
      }),
    );

  const handleDownloadWorld = () =>
    runDownload('world', (onProgress) =>
      downloadWorldBasePack(mapsIndex ?? null, t('offlineMaps.worldBase'), onProgress),
    );

  const canDownload = (city: (typeof cities)[number]) =>
    mapsIndex !== undefined && (city.published !== null || TILES_SERVICE_URL !== null);
  const pendingCities = cities.filter((city) => !city.pack && canDownload(city));
  const canDownloadWorld =
    mapsIndex !== undefined && (Boolean(mapsIndex?.world) || TILES_SERVICE_URL !== null);

  const handleDownloadAll = async () => {
    for (const city of pendingCities) {
      const failure = await handleDownloadCity(city);
      // Sem conexão ou sem espaço, as próximas falhariam igual
      if (failure === 'connection' || failure === 'noSpace') return;
    }
  };

  const handleRemove = async (pack: OfflinePack) => {
    const accepted = await confirmAction({
      title: t('offlineMaps.removeConfirm.title', { name: pack.name }),
      description: t('offlineMaps.removeConfirm.description'),
      confirmLabel: t('offlineMaps.remove'),
    });
    if (accepted) await removeOfflinePack(pack.id);
  };

  if (!trip) return null;

  const readyCitiesCount = cities.filter((city) => city.pack).length;

  return (
    <TripShellLayout tripId={trip.id} tripTitle={trip.title} alertCount={health?.alerts.length ?? 0}>
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-ink">
              {t('offlineMaps.title')}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">{t('offlineMaps.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="seagreen" className="tabular-nums">
              <HardDrive className="h-3.5 w-3.5" />
              {t('offlineMaps.storageTotal', { size: formatBytes(totalStorageBytes) })}
            </Badge>
            <Button
              variant="seagreen"
              disabled={busyKey !== null || pendingCities.length === 0}
              onClick={() => void handleDownloadAll()}
              data-testid="download-all-cities-btn"
            >
              <DownloadCloud className="h-4 w-4" />
              {t('overview.offlineReadiness.downloadAll')}
            </Button>
          </div>
        </div>

        {/* Selo de prontidão offline */}
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-seagreen/40 bg-seagreen-soft/40 p-4">
          <div className="flex items-center gap-3">
            <WifiOff className="h-5 w-5 text-seagreen shrink-0" />
            <div>
              <p className="font-semibold text-sm text-ink">
                {t('overview.offlineReadiness.badge', {
                  ready: readyCitiesCount,
                  total: sortedDests.length,
                })}
              </p>
              <p className="text-xs text-ink-muted">{t('offlineMaps.readinessHint')}</p>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-2xl border border-danger/40 bg-danger-soft px-4 py-3 text-xs text-danger">
            {errorMsg}
          </div>
        )}

        {/* Mapa-múndi leve z0-z6 */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="h-5 w-5 text-seagreen" />
                <div>
                  <CardTitle className="text-base">{t('offlineMaps.worldBase')}</CardTitle>
                  <CardDescription>
                    {t('offlineMaps.worldBaseDesc')}
                    {mapsIndex?.world && !worldPack && ` ${formatBytes(mapsIndex.world.sizeBytes)}.`}
                  </CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {worldPack?.status === 'ready' ? (
                  <>
                    <Badge variant="seagreen" className="tabular-nums">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {formatBytes(worldPack.sizeBytes)}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleRemove(worldPack)}
                      aria-label={t('offlineMaps.remove')}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyKey !== null || !canDownloadWorld}
                    onClick={() => void handleDownloadWorld()}
                    data-testid="download-world-btn"
                  >
                    <DownloadCloud className="h-4 w-4" />
                    {busyKey === 'world'
                      ? t('offlineMaps.downloading', { progress: progressByKey['world'] ?? 0 })
                      : t('offlineMaps.download')}
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
        </Card>

        {/* Lista de cidades da viagem */}
        <div className="grid gap-4 sm:grid-cols-2">
          {cities.map((city) => {
            const { dest, pack, published } = city;
            const isDownloading = busyKey === dest.id;
            const pct = progressByKey[dest.id] ?? 0;

            return (
              <Card key={dest.id} data-testid={`offline-city-card-${dest.name}`}>
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-serif text-lg font-bold text-ink">{dest.name}</h3>
                    {pack ? (
                      <Badge variant="seagreen" data-testid={`offline-ready-${dest.name}`}>
                        <CheckCircle2 className="h-3 w-3" />
                        {t('offlineMaps.ready')} · {formatBytes(pack.sizeBytes)}
                      </Badge>
                    ) : (
                      <Badge>{t('offlineMaps.notDownloaded')}</Badge>
                    )}
                  </div>

                  {!pack && mapsIndex !== undefined && (
                    <p className="text-xs text-ink-muted" data-testid={`offline-info-${dest.name}`}>
                      {published
                        ? t('offlineMaps.publishedInfo', {
                            area: published.name,
                            size: formatBytes(published.sizeBytes),
                          })
                        : canDownload(city)
                          ? t('offlineMaps.customInfo')
                          : mapsIndex === undefined
                            ? t('common.loading')
                            : mapsIndex
                              ? t('offlineMaps.cityUnavailable')
                              : t('offlineMaps.nothingPublished')}
                    </p>
                  )}

                  {isDownloading && (
                    <div className="space-y-1">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="h-full rounded-full bg-seagreen transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="tabular-nums text-xs text-ink-muted">
                        {t('offlineMaps.downloading', { progress: pct })}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      size="sm"
                      variant={pack ? 'secondary' : 'primary'}
                      disabled={busyKey !== null || !canDownload(city)}
                      onClick={() => void handleDownloadCity(city)}
                      data-testid={`download-city-${dest.name}`}
                    >
                      <DownloadCloud className="h-3.5 w-3.5" />
                      {pack ? t('offlineMaps.redownload') : t('offlineMaps.download')}
                    </Button>
                    {pack && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleRemove(pack)}
                        data-testid={`remove-city-${dest.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-danger" />
                        {t('offlineMaps.remove')}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </TripShellLayout>
  );
}
