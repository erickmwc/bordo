import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  DownloadCloud,
  Globe,
  HardDrive,
  RefreshCw,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import {
  evaluateTripHealth,
  formatBytes,
  type Destination,
  type OfflinePack,
  type Place,
} from '@bordo/core';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { db } from '@/db/database';
import { TripShellLayout } from '@/features/itinerary/TripShellLayout';
import {
  computeDestinationOfflineBbox,
  downloadCityOfflinePack,
  downloadWorldBasePack,
  estimateCityPackSize,
  getTilesServiceUrl,
  removeOfflinePack,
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

  const [estimates, setEstimates] = useState<Record<string, number>>({});
  const [progressByKey, setProgressByKey] = useState<Record<string, number>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sortedDests = useMemo(
    () => [...(destinations ?? [])].sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate)),
    [destinations],
  );

  const placesMap = useMemo(() => {
    const m = new Map<string, Place>();
    for (const p of allPlaces ?? []) m.set(p.id, p);
    return m;
  }, [allPlaces]);

  const packByDestId = useMemo(() => {
    const m = new Map<string, OfflinePack>();
    for (const p of offlinePacks ?? []) {
      if (p.destinationId) m.set(p.destinationId, p);
    }
    return m;
  }, [offlinePacks]);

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

  const handleEstimate = async (dest: Destination) => {
    setErrorMsg(null);
    setBusyKey(`est:${dest.id}`);
    try {
      const bbox = computeDestinationOfflineBbox(
        dest,
        items ?? [],
        placesMap,
        reservations ?? [],
      );
      const res = await estimateCityPackSize(bbox, 14);
      setEstimates((prev) => ({ ...prev, [dest.id]: res.estimatedBytes }));
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('offlineMaps.serviceUnavailable', { url: getTilesServiceUrl() }),
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleDownloadCity = async (dest: Destination) => {
    setErrorMsg(null);
    setBusyKey(dest.id);
    setProgressByKey((p) => ({ ...p, [dest.id]: 5 }));
    try {
      const bbox = computeDestinationOfflineBbox(
        dest,
        items ?? [],
        placesMap,
        reservations ?? [],
      );
      await downloadCityOfflinePack({
        tripId,
        destination: dest,
        bbox,
        maxzoom: 14,
        onProgress: (pct) => setProgressByKey((p) => ({ ...p, [dest.id]: pct })),
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('offlineMaps.serviceUnavailable', { url: getTilesServiceUrl() }),
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleDownloadWorld = async () => {
    setErrorMsg(null);
    setBusyKey('world');
    setProgressByKey((p) => ({ ...p, world: 5 }));
    try {
      await downloadWorldBasePack((pct) => setProgressByKey((p) => ({ ...p, world: pct })));
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('offlineMaps.serviceUnavailable', { url: getTilesServiceUrl() }),
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleDownloadAll = async () => {
    for (const dest of sortedDests) {
      const existing = packByDestId.get(dest.id);
      if (existing?.status === 'ready') continue;
      await handleDownloadCity(dest);
    }
  };

  if (!trip) return null;

  const readyCitiesCount = sortedDests.filter(
    (d) => packByDestId.get(d.id)?.status === 'ready',
  ).length;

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
              disabled={busyKey !== null || readyCitiesCount === sortedDests.length}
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
              <p className="text-xs text-ink-muted">
                Serviço de recorte PMTiles: <code>{getTilesServiceUrl()}</code>
              </p>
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
                  <CardDescription>{t('offlineMaps.worldBaseDesc')}</CardDescription>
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
                      onClick={() => void removeOfflinePack(worldPack.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyKey !== null}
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
          {sortedDests.map((dest) => {
            const pack = packByDestId.get(dest.id);
            const isReady = pack?.status === 'ready';
            const isDownloading = busyKey === dest.id;
            const pct = progressByKey[dest.id] ?? 0;
            const estBytes = estimates[dest.id];
            const bbox = computeDestinationOfflineBbox(
              dest,
              items ?? [],
              placesMap,
              reservations ?? [],
            );

            return (
              <Card key={dest.id} data-testid={`offline-city-card-${dest.name}`}>
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-serif text-lg font-bold text-ink">{dest.name}</h3>
                      <p className="tabular-nums text-[11px] font-mono text-ink-muted">
                        bbox (+3 km): {bbox.map((n) => n.toFixed(2)).join(', ')}
                      </p>
                    </div>
                    {isReady ? (
                      <Badge variant="seagreen" data-testid={`offline-ready-${dest.name}`}>
                        <CheckCircle2 className="h-3 w-3" />
                        {t('offlineMaps.ready')} · {formatBytes(pack.sizeBytes)}
                      </Badge>
                    ) : (
                      <Badge>{t('offlineMaps.notDownloaded')}</Badge>
                    )}
                  </div>

                  {estBytes !== undefined && !isReady && (
                    <p className="tabular-nums text-xs font-medium text-ink">
                      {t('offlineMaps.estimatedSize', {
                        city: dest.name,
                        size: formatBytes(estBytes),
                      })}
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
                    {!isReady && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busyKey !== null}
                        onClick={() => void handleEstimate(dest)}
                        data-testid={`estimate-city-${dest.name}`}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {t('offlineMaps.estimateSize')}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant={isReady ? 'secondary' : 'primary'}
                      disabled={busyKey !== null}
                      onClick={() => void handleDownloadCity(dest)}
                      data-testid={`download-city-${dest.name}`}
                    >
                      <DownloadCloud className="h-3.5 w-3.5" />
                      {isReady ? t('offlineMaps.redownload') : t('offlineMaps.download')}
                    </Button>
                    {isReady && pack && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void removeOfflinePack(pack.id)}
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
