import { MapPin } from 'lucide-react';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useMemo, useRef } from 'react';
import MapGL, { Marker, NavigationControl, type MapRef } from 'react-map-gl/maplibre';
import type { Coordinates, Destination } from '@bordo/core';
import { useTheme } from '@/components/theme/ThemeProvider';
import { resolveMapProvider } from './styles';
import { useOfflineMapSource } from './useOfflineMapSource';

/** Mapa pequeno para marcar um ponto: toque para colocar, arraste para ajustar. */
export function LocationPickerMap({
  value,
  city,
  onChange,
}: {
  value: Coordinates | null;
  city: Destination | null;
  onChange: (location: Coordinates) => void;
}) {
  const { resolvedTheme } = useTheme();
  const { isOnline, offlinePmtilesUrl } = useOfflineMapSource(city);
  const mapRef = useRef<MapRef | null>(null);
  const provider = useMemo(
    () => resolveMapProvider({ theme: resolvedTheme, isOnline, offlinePmtilesUrl }),
    [resolvedTheme, isOnline, offlinePmtilesUrl],
  );
  const center = value ?? city;

  // Acompanha a posição que vem de fora do mapa (link colado, busca pelo endereço)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !value) return;
    if (!map.getBounds().contains([value.lng, value.lat])) {
      map.flyTo({ center: [value.lng, value.lat], zoom: 16, duration: 500 });
    }
  }, [value]);

  return (
    <div
      className="h-64 overflow-hidden rounded-2xl border border-line bg-surface-muted"
      data-testid="location-picker"
    >
      <MapGL
        ref={mapRef}
        initialViewState={{
          longitude: center?.lng ?? 19.04,
          latitude: center?.lat ?? 47.5,
          zoom: value ? 16 : city ? 12.5 : 4,
        }}
        mapStyle={provider.style}
        attributionControl={false}
        style={{ width: '100%', height: '100%' }}
        onClick={(e) => onChange({ lat: e.lngLat.lat, lng: e.lngLat.lng })}
      >
        <NavigationControl position="top-right" showCompass={false} />
        {value && (
          <Marker
            longitude={value.lng}
            latitude={value.lat}
            anchor="bottom"
            draggable
            onDragEnd={(e) => onChange({ lat: e.lngLat.lat, lng: e.lngLat.lng })}
          >
            <MapPin className="h-9 w-9 fill-terracotta text-white drop-shadow" />
          </Marker>
        )}
      </MapGL>
    </div>
  );
}
