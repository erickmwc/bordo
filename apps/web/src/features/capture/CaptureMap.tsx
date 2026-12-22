import { useLiveQuery } from 'dexie-react-hooks';
import { WifiOff } from 'lucide-react';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import MapGL, { Layer, Marker, NavigationControl, Source, type MapRef } from 'react-map-gl/maplibre';
import {
  isPointInBbox,
  type Destination,
  type TrackPoint,
  type TripPhoto,
  type TripStep,
} from '@bordo/core';
import { useTheme } from '@/components/theme/ThemeProvider';
import { db } from '@/db/database';
import { resolveMapProvider } from '@/map/styles';
import { ensurePMTilesProtocol, mountLocalPMTilesArchive } from '@/storage/offlineFiles';

export function CaptureMap({
  tripId,
  activeDestination,
  trackPoints,
  steps,
  photos,
  selectedStepId,
  onSelectStep,
}: {
  tripId: string;
  activeDestination: Destination | null;
  trackPoints: TrackPoint[];
  steps: TripStep[];
  photos: TripPhoto[];
  selectedStepId: string | null;
  onSelectStep?: (stepId: string) => void;
}) {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const mapRef = useRef<MapRef | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [mountedOfflineUrl, setMountedOfflineUrl] = useState<string | null>(null);

  useEffect(() => {
    ensurePMTilesProtocol();
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const offlinePacks = useLiveQuery(
    () =>
      db.offline_packs
        .filter((p) => !p.deletedAt && p.status === 'ready' && (p.tripId === tripId || p.isWorldBase))
        .toArray(),
    [tripId],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (isOnline || !offlinePacks || offlinePacks.length === 0) {
        setMountedOfflineUrl(null);
        return;
      }
      const cityPack = activeDestination
        ? offlinePacks.find(
            (p) =>
              !p.isWorldBase &&
              (p.destinationId === activeDestination.id ||
                isPointInBbox({ lat: activeDestination.lat, lng: activeDestination.lng }, p.bbox)),
          )
        : undefined;
      const chosen = cityPack ?? offlinePacks.find((p) => !p.isWorldBase) ?? offlinePacks[0];
      if (!chosen?.localPath) return;
      const url = await mountLocalPMTilesArchive(chosen.id, chosen.localPath);
      if (!cancelled && url) setMountedOfflineUrl(url);
    })();
    return () => {
      cancelled = true;
    };
  }, [isOnline, offlinePacks, activeDestination]);

  const mapProvider = useMemo(
    () =>
      resolveMapProvider({
        theme: resolvedTheme,
        isOnline,
        offlinePmtilesUrl: mountedOfflineUrl,
      }),
    [resolvedTheme, isOnline, mountedOfflineUrl],
  );

  const sortedTrack = useMemo(
    () =>
      [...trackPoints].sort(
        (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime(),
      ),
    [trackPoints],
  );

  const trackGeoJson = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features:
        sortedTrack.length >= 2
          ? [
              {
                type: 'Feature' as const,
                properties: {},
                geometry: {
                  type: 'LineString' as const,
                  coordinates: sortedTrack.map((p) => [p.lng, p.lat]),
                },
              },
            ]
          : [],
    }),
    [sortedTrack],
  );

  const initialCenter = useMemo(() => {
    if (steps[0]) return { latitude: steps[0].centerLat, longitude: steps[0].centerLng, zoom: 14 };
    if (sortedTrack[0])
      return { latitude: sortedTrack[0].lat, longitude: sortedTrack[0].lng, zoom: 14 };
    if (activeDestination)
      return { latitude: activeDestination.lat, longitude: activeDestination.lng, zoom: 13 };
    return { latitude: 47.4979, longitude: 19.0402, zoom: 12 };
  }, [steps, sortedTrack, activeDestination]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const coords: Array<[number, number]> = [
      ...sortedTrack.map((p) => [p.lng, p.lat] as [number, number]),
      ...steps.map((s) => [s.centerLng, s.centerLat] as [number, number]),
      ...photos
        .filter((ph) => ph.lat !== null && ph.lng !== null)
        .map((ph) => [ph.lng!, ph.lat!] as [number, number]),
    ];
    if (coords.length === 0) return;
    if (coords.length === 1) {
      map.flyTo({ center: coords[0], zoom: 15, duration: 500 });
      return;
    }
    let minLng = Infinity;
    let minLat = Infinity;
    let maxLng = -Infinity;
    let maxLat = -Infinity;
    for (const [lng, lat] of coords) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    try {
      map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        { padding: 48, maxZoom: 16, duration: 500 },
      );
    } catch {
      // Ignora bounds degenerados
    }
  }, [sortedTrack, steps, photos]);

  const gpsPhotos = useMemo(
    () => photos.filter((ph) => ph.lat !== null && ph.lng !== null),
    [photos],
  );

  return (
    <div
      data-testid="capture-map-container"
      className="relative h-64 sm:h-72 w-full overflow-hidden rounded-2xl border border-line bg-surface-muted"
    >
      <MapGL
        ref={mapRef}
        initialViewState={initialCenter}
        mapStyle={mapProvider.style}
        attributionControl={false}
        style={{ width: '100%', height: '100%' }}
      >
        <NavigationControl position="top-right" showCompass={false} />

        <Source id="capture-track-line" type="geojson" data={trackGeoJson}>
          <Layer
            id="capture-track-line-layer"
            type="line"
            paint={{
              'line-color': '#B85437',
              'line-width': 3.5,
              'line-opacity': 0.85,
              'line-dasharray': [2, 1.2],
            }}
          />
        </Source>

        {steps.map((step, idx) => {
          const isSelected = step.id === selectedStepId;
          return (
            <Marker
              key={step.id}
              longitude={step.centerLng}
              latitude={step.centerLat}
              anchor="center"
            >
              <button
                type="button"
                onClick={() => onSelectStep?.(step.id)}
                title={step.title}
                className={`flex h-8 w-8 items-center justify-center rounded-full border-2 border-white text-xs font-bold shadow-md transition-transform cursor-pointer ${
                  isSelected
                    ? 'scale-115 bg-terracotta text-white ring-4 ring-terracotta/30'
                    : 'bg-seagreen text-white hover:scale-105'
                }`}
              >
                {idx + 1}
              </button>
            </Marker>
          );
        })}

        {gpsPhotos.map((ph) => (
          <Marker key={ph.id} longitude={ph.lng!} latitude={ph.lat!} anchor="bottom">
            <span
              title={ph.caption || ph.fileName}
              className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-amber text-[10px] font-bold text-white shadow"
            >
              📷
            </span>
          </Marker>
        ))}
      </MapGL>

      {!isOnline && (
        <div className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-surface/95 px-2.5 py-1 text-[11px] font-medium text-ink shadow">
          <WifiOff className="h-3.5 w-3.5 text-terracotta" />
          <span>{t('capture.mapOfflineNote')}</span>
        </div>
      )}
    </div>
  );
}
