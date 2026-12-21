import { useLiveQuery } from 'dexie-react-hooks';
import { BedDouble, Layers, WifiOff } from 'lucide-react';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import MapGL, { Layer, Marker, NavigationControl, Source, type MapRef } from 'react-map-gl/maplibre';
import {
  getDayColorHex,
  isPointInBbox,
  type Destination,
  type ItineraryItem,
  type Place,
  type Reservation,
} from '@bordo/core';
import { useTheme } from '@/components/theme/ThemeProvider';
import { db } from '@/db/database';
import { cn } from '@/lib/utils';
import { ensurePMTilesProtocol, mountLocalPMTilesArchive } from '@/storage/offlineFiles';
import { resolveMapProvider } from './styles';

export type MapFilterMode = 'day' | 'city' | 'trip';

export interface TripMapProps {
  tripId: string;
  selectedDate: string;
  tripDates: string[];
  colorSeed: number;
  destinations: Destination[];
  items: ItineraryItem[];
  placesMap: Map<string, Place>;
  lodgings: Reservation[];
  selectedItemId: string | null;
  onSelectItem: (itemId: string) => void;
  onMapLongPress?: (coords: { lat: number; lng: number }) => void;
  className?: string;
}

export function TripMap({
  tripId,
  selectedDate,
  tripDates,
  colorSeed,
  destinations,
  items,
  placesMap,
  lodgings,
  selectedItemId,
  onSelectItem,
  onMapLongPress,
  className,
}: TripMapProps) {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const mapRef = useRef<MapRef | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [filterMode, setFilterMode] = useState<MapFilterMode>('day');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [mountedOfflineUrl, setMountedOfflineUrl] = useState<string | null>(null);
  const [offlineCityName, setOfflineCityName] = useState<string | null>(null);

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

  // Cidade ativa no dia selecionado
  const activeDestination = useMemo(() => {
    return (
      destinations.find(
        (d) => selectedDate >= d.arrivalDate && selectedDate < d.departureDate,
      ) ??
      destinations.find((d) => selectedDate === d.departureDate) ??
      destinations[0] ??
      null
    );
  }, [destinations, selectedDate]);

  // Montar automaticamente o pacote offline PMTiles da cidade ativa (ou mapa-múndi) quando sem conexão
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (isOnline || !offlinePacks || offlinePacks.length === 0) {
        setMountedOfflineUrl(null);
        setOfflineCityName(null);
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
      if (!cancelled && url) {
        setMountedOfflineUrl(url);
        setOfflineCityName(chosen.isWorldBase ? null : chosen.name);
      }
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

  // Filtrar itens visíveis conforme modo (dia / cidade / viagem inteira)
  const visibleStops = useMemo(() => {
    const dayIndexMap = new Map(tripDates.map((d, idx) => [d, idx]));

    const filtered = items.filter((item) => {
      if (!item.placeId || !item.date) return false;
      const place = placesMap.get(item.placeId);
      if (!place) return false;
      if (filterMode === 'day') return item.date === selectedDate;
      if (filterMode === 'city' && activeDestination) {
        return (
          item.date >= activeDestination.arrivalDate &&
          item.date <= activeDestination.departureDate
        );
      }
      return true;
    });

    // Numeração por dia
    const perDayCounter = new Map<string, number>();
    return filtered.map((item) => {
      const place = placesMap.get(item.placeId!)!;
      const dayKey = item.date!;
      const num = (perDayCounter.get(dayKey) ?? 0) + 1;
      perDayCounter.set(dayKey, num);
      const dayIdx = dayIndexMap.get(dayKey) ?? 0;
      return {
        item,
        place,
        orderNumber: num,
        color: getDayColorHex(dayIdx, colorSeed),
      };
    });
  }, [items, placesMap, filterMode, selectedDate, activeDestination, tripDates, colorSeed]);

  // GeoJSON da linha do dia (traço de caneta conectando paradas na ordem)
  const routeGeoJson = useMemo(() => {
    const byDay = new Map<string, { color: string; coords: [number, number][] }>();
    for (const stop of visibleStops) {
      const key = stop.item.date ?? 'other';
      const entry = byDay.get(key) ?? { color: stop.color, coords: [] };
      entry.coords.push([stop.place.lng, stop.place.lat]);
      byDay.set(key, entry);
    }

    const features = Array.from(byDay.entries())
      .filter(([, entry]) => entry.coords.length >= 2)
      .map(([day, entry]) => ({
        type: 'Feature' as const,
        properties: { day, color: entry.color },
        geometry: {
          type: 'LineString' as const,
          coordinates: entry.coords,
        },
      }));

    return {
      type: 'FeatureCollection' as const,
      features,
    };
  }, [visibleStops]);

  // Hospedagens com coordenadas
  const visibleLodgings = useMemo(() => {
    return lodgings
      .map((r) => {
        const place = r.placeId ? placesMap.get(r.placeId) : null;
        const lat = r.destinationLat ?? place?.lat ?? null;
        const lng = r.destinationLng ?? place?.lng ?? null;
        if (lat === null || lng === null) return null;
        if (filterMode === 'day') {
          const start = r.startAt.slice(0, 10);
          const end = r.endAt.slice(0, 10);
          if (!(selectedDate >= start && selectedDate <= end)) return null;
        } else if (filterMode === 'city' && activeDestination) {
          if (r.city && r.city.toLowerCase() !== activeDestination.name.toLowerCase()) {
            return null;
          }
        }
        return { reservation: r, lat, lng };
      })
      .filter((x): x is { reservation: Reservation; lat: number; lng: number } => x !== null);
  }, [lodgings, placesMap, filterMode, selectedDate, activeDestination]);

  // Voar automaticamente ao selecionar um item específico
  useEffect(() => {
    if (!selectedItemId || !mapRef.current) return;
    const item = items.find((i) => i.id === selectedItemId);
    const place = item?.placeId ? placesMap.get(item.placeId) : null;
    if (!place) return;
    mapRef.current.flyTo({
      center: [place.lng, place.lat],
      zoom: 14.5,
      duration: 650,
    });
  }, [selectedItemId, items, placesMap]);

  // Ajustar enquadramento ao trocar de dia ou modo de filtro
  useEffect(() => {
    if (!mapRef.current) return;
    const coords: [number, number][] = visibleStops.map((s) => [s.place.lng, s.place.lat]);
    for (const l of visibleLodgings) {
      coords.push([l.lng, l.lat]);
    }

    if (coords.length === 1) {
      mapRef.current.flyTo({ center: coords[0], zoom: 13.5, duration: 600 });
      return;
    }

    if (coords.length > 1) {
      let minLng = Infinity;
      let maxLng = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      for (const [lng, lat] of coords) {
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
      mapRef.current.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        { padding: 72, maxZoom: 14.5, duration: 650 },
      );
      return;
    }

    if (activeDestination) {
      mapRef.current.flyTo({
        center: [activeDestination.lng, activeDestination.lat],
        zoom: 12.5,
        duration: 600,
      });
    }
  }, [selectedDate, filterMode, activeDestination?.id, visibleStops.length]);

  const initialCenter = activeDestination
    ? { longitude: activeDestination.lng, latitude: activeDestination.lat, zoom: 12.5 }
    : { longitude: 19.0402, latitude: 47.4979, zoom: 5 };

  return (
    <div
      className={cn('relative h-full w-full overflow-hidden bg-paper', className)}
      data-testid="trip-map-container"
      data-map-provider={mapProvider.kind}
    >
      <MapGL
        ref={mapRef}
        initialViewState={initialCenter}
        mapStyle={mapProvider.style}
        style={{ width: '100%', height: '100%' }}
        onContextMenu={(e) => {
          e.preventDefault();
          onMapLongPress?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
        }}
        onTouchStart={(e) => {
          if (!onMapLongPress) return;
          const lngLat = e.lngLat;
          longPressTimerRef.current = setTimeout(() => {
            onMapLongPress({ lat: lngLat.lat, lng: lngLat.lng });
          }, 600);
        }}
        onTouchMove={() => {
          if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
        }}
        onTouchEnd={() => {
          if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
        }}
      >
        <NavigationControl position="bottom-right" showCompass />

        {/* Traço de caneta conectando paradas do dia */}
        <Source id="bordo-day-route" type="geojson" data={routeGeoJson}>
          <Layer
            id="bordo-day-route-halo"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color': resolvedTheme === 'dark' ? '#0F2A33' : '#FFFDF8',
              'line-width': 6,
              'line-opacity': 0.85,
            }}
          />
          <Layer
            id="bordo-day-route-stroke"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color': ['get', 'color'],
              'line-width': 3.2,
              'line-dasharray': [2.2, 1.3],
            }}
          />
        </Source>

        {/* Marcadores de hospedagem (ícone de cama) */}
        {visibleLodgings.map(({ reservation, lat, lng }) => (
          <Marker key={`lodg-${reservation.id}`} longitude={lng} latitude={lat} anchor="center">
            <div
              title={reservation.provider}
              className="flex h-8 w-8 items-center justify-center rounded-xl border-2 border-surface bg-seagreen text-white shadow-md"
            >
              <BedDouble className="h-4 w-4" />
            </div>
          </Marker>
        ))}

        {/* Pinos numerados tipo carimbo na cor do dia */}
        {visibleStops.map((stop) => {
          const isSelected = stop.item.id === selectedItemId;
          return (
            <Marker
              key={stop.item.id}
              longitude={stop.place.lng}
              latitude={stop.place.lat}
              anchor="center"
              onClick={(e) => {
                e.originalEvent.stopPropagation();
                onSelectItem(stop.item.id);
              }}
            >
              <button
                type="button"
                data-testid={`map-pin-${stop.item.id}`}
                title={`${stop.orderNumber}. ${stop.item.title}`}
                className={cn(
                  'tabular-nums flex items-center justify-center rounded-full border-2 border-surface font-bold text-white shadow-md transition-transform cursor-pointer',
                  isSelected ? 'h-9 w-9 text-sm scale-115 ring-4 ring-terracotta/30' : 'h-7 w-7 text-xs hover:scale-110',
                )}
                style={{ backgroundColor: stop.color }}
              >
                {stop.orderNumber}
              </button>
            </Marker>
          );
        })}
      </MapGL>

      {/* Filtros flutuantes (Dia / Cidade / Viagem) */}
      <div className="pointer-events-none absolute left-3 top-3 right-3 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto inline-flex items-center gap-1 rounded-xl border border-line bg-surface/95 p-1 shadow-[var(--shadow-paper-md)] backdrop-blur-sm">
          <Layers className="ml-1.5 h-3.5 w-3.5 text-ink-muted hidden sm:block" />
          {(['day', 'city', 'trip'] as MapFilterMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilterMode(mode)}
              className={cn(
                'min-h-8 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer',
                filterMode === mode
                  ? 'bg-terracotta text-terracotta-fg'
                  : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
              )}
            >
              {t(`map.filter${mode.charAt(0).toUpperCase() + mode.slice(1)}`)}
            </button>
          ))}
        </div>

        {/* Banner de status offline do mapa */}
        {!isOnline && (
          <div
            data-testid="map-offline-banner"
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border border-seagreen/40 bg-surface/95 px-3 py-1.5 text-xs font-medium text-ink shadow-[var(--shadow-paper-md)]"
          >
            <WifiOff className="h-3.5 w-3.5 text-seagreen" />
            <span>
              {offlineCityName
                ? t('map.offlineBanner', { city: offlineCityName })
                : t('map.offlineFallbackBanner')}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
