import { Award, Compass, WifiOff } from 'lucide-react';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import MapGL, { Marker, NavigationControl, type MapRef } from 'react-map-gl/maplibre';
import { useTheme } from '@/components/theme/ThemeProvider';
import { cn } from '@/lib/utils';
import { resolveMapProvider } from '@/map/styles';
import { ensurePMTilesProtocol } from '@/storage/offlineFiles';
import type { FameTier, RecommendationPlace } from './catalog';

function famePinColor(tier: FameTier): string {
  switch (tier) {
    case 'world_famous':
      return '#D9643A'; // Terracota
    case 'city_highlight':
      return '#2A9D8F'; // Verde-mar
    case 'hidden_gem':
      return '#3B6EA5'; // Azul-marinho suave
  }
}

export function DiscoverMap({
  places,
  selectedId,
  onSelectPlace,
  className,
}: {
  places: RecommendationPlace[];
  selectedId: string | null;
  onSelectPlace: (place: RecommendationPlace) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const mapRef = useRef<MapRef | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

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

  const mapProvider = useMemo(
    () =>
      resolveMapProvider({
        theme: resolvedTheme,
        isOnline,
        offlinePmtilesUrl: null,
      }),
    [resolvedTheme, isOnline],
  );

  // Ajustar enquadramento quando a lista filtrada mudar
  useEffect(() => {
    if (!mapRef.current || places.length === 0) return;

    if (places.length === 1) {
      mapRef.current.flyTo({
        center: [places[0]!.lng, places[0]!.lat],
        zoom: 13.5,
        duration: 500,
      });
      return;
    }

    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;

    for (const p of places) {
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
    }

    mapRef.current.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding: 56, maxZoom: 13.5, duration: 550 },
    );
  }, [places]);

  useEffect(() => {
    if (!selectedId || !mapRef.current) return;
    const found = places.find((p) => p.wikidataId === selectedId);
    if (!found) return;
    mapRef.current.flyTo({
      center: [found.lng, found.lat],
      zoom: 14,
      duration: 500,
    });
  }, [selectedId, places]);

  return (
    <div
      className={cn(
        'relative h-[520px] w-full overflow-hidden rounded-2xl border border-line bg-paper shadow-[var(--shadow-paper-sm)]',
        className,
      )}
      data-testid="discover-map-container"
    >
      <MapGL
        ref={mapRef}
        initialViewState={{ longitude: 18.6, latitude: 47.4, zoom: 5 }}
        mapStyle={mapProvider.style}
        style={{ width: '100%', height: '100%' }}
      >
        <NavigationControl position="bottom-right" showCompass />

        {places.map((place) => {
          const isSelected = place.wikidataId === selectedId;
          return (
            <Marker
              key={place.wikidataId}
              longitude={place.lng}
              latitude={place.lat}
              anchor="center"
              onClick={(e) => {
                e.originalEvent.stopPropagation();
                onSelectPlace(place);
              }}
            >
              <button
                type="button"
                title={`${place.name} (${place.city})`}
                data-testid={`discover-pin-${place.wikidataId}`}
                className={cn(
                  'flex items-center justify-center rounded-full border-2 border-surface text-white shadow-md transition-transform cursor-pointer',
                  isSelected ? 'h-9 w-9 scale-115 ring-4 ring-terracotta/30' : 'h-7 w-7 hover:scale-110',
                )}
                style={{ backgroundColor: famePinColor(place.fameTier) }}
              >
                {place.isUnesco ? (
                  <Award className="h-3.5 w-3.5" />
                ) : (
                  <Compass className="h-3.5 w-3.5" />
                )}
              </button>
            </Marker>
          );
        })}
      </MapGL>

      {/* Legenda dos níveis de fama */}
      <div className="pointer-events-none absolute left-3 top-3 right-3 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto inline-flex flex-wrap items-center gap-2.5 rounded-xl border border-line bg-surface/95 px-3 py-1.5 text-[11px] font-medium text-ink shadow-[var(--shadow-paper-sm)] backdrop-blur-sm">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-terracotta" />
            {t('discover.fame.world_famous')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-seagreen" />
            {t('discover.fame.city_highlight')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#3B6EA5]" />
            {t('discover.fame.hidden_gem')}
          </span>
        </div>

        {!isOnline && (
          <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border border-seagreen/40 bg-surface/95 px-3 py-1.5 text-xs font-medium text-ink shadow-[var(--shadow-paper-sm)]">
            <WifiOff className="h-3.5 w-3.5 text-seagreen" />
            <span>{t('discover.offlineReadyBadge')}</span>
          </div>
        )}
      </div>
    </div>
  );
}
