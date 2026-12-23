import { CheckCircle2, MapPin, MapPinned, Search } from 'lucide-react';
import { lazy, Suspense, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  joinAddress,
  type Coordinates,
  type Destination,
} from '@bordo/core';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  readGoogleMapsLink,
  resolveGoogleMapsLink,
  searchPhoton,
  throttleOnePerSecond,
} from '@/geocoding/search';

const LocationPickerMap = lazy(() =>
  import('@/map/LocationPickerMap').then((m) => ({ default: m.LocationPickerMap })),
);

/** Onde fica: link do Maps, busca pelo endereço ou ponto marcado à mão. */
export function ReservationLocationFields({
  mapsText,
  location,
  address,
  cityName,
  city,
  onMapsTextChange,
  onLocationChange,
}: {
  mapsText: string;
  /** Posição exata; `null` = só sabemos a cidade */
  location: Coordinates | null;
  address: string;
  cityName: string;
  city: Destination | null;
  onMapsTextChange: (text: string) => void;
  onLocationChange: (location: Coordinates) => void;
}) {
  const { t } = useTranslation();
  const [mapOpen, setMapOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const latestText = useRef(mapsText);

  const handleLink = async (text: string) => {
    onMapsTextChange(text);
    latestText.current = text;
    setMessage(null);
    const url = readGoogleMapsLink(text);
    if (!url) return;
    const found = await resolveGoogleMapsLink(url).catch(() => null);
    if (latestText.current !== text) return;
    if (found) onLocationChange(found);
    else if (!location) setMessage(t('reservations.location.linkWithoutPosition'));
  };

  const handleSearchAddress = async () => {
    setSearching(true);
    setMessage(null);
    try {
      await throttleOnePerSecond();
      const query = joinAddress([address, cityName]);
      const [found] = await searchPhoton(query, city?.lat, city?.lng, 1);
      if (found) {
        onLocationChange({ lat: found.lat, lng: found.lng });
        setMapOpen(true);
        setMessage(t('reservations.location.checkResult'));
      } else {
        setMessage(t('reservations.location.addressNotFound'));
      }
    } catch {
      setMessage(t('reservations.location.searchFailed'));
    } finally {
      setSearching(false);
    }
  };

  const linkInvalid = mapsText.trim() !== '' && !readGoogleMapsLink(mapsText);

  return (
    <div className="space-y-2.5 rounded-2xl border border-line bg-surface-muted/50 p-3">
      <Field
        label={t('reservations.fields.mapsUrl')}
        error={linkInvalid ? t('reservations.location.invalidMapsLink') : null}
      >
        <Input
          value={mapsText}
          onChange={(e) => void handleLink(e.target.value)}
          placeholder={t('reservations.placeholders.mapsUrl')}
          data-testid="res-maps-input"
        />
      </Field>

      <p
        className="flex items-start gap-1.5 text-xs text-ink"
        data-testid={location ? 'res-location-exact' : 'res-location-approximate'}
      >
        {location ? (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-seagreen" />
        ) : (
          <MapPin className="h-4 w-4 shrink-0 text-amber" />
        )}
        {t(location ? 'reservations.location.exact' : 'reservations.location.approximate')}
      </p>
      {message && (
        <p className="text-xs text-ink-muted" role="status">
          {message}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={searching || address.trim().length < 4}
          onClick={() => void handleSearchAddress()}
        >
          <Search className="h-3.5 w-3.5" />
          {t(searching ? 'common.loading' : 'reservations.location.searchAddress')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => setMapOpen((open) => !open)}
          data-testid="res-pick-on-map-btn"
        >
          <MapPinned className="h-3.5 w-3.5" />
          {t(mapOpen ? 'reservations.location.hideMap' : 'reservations.location.pickOnMap')}
        </Button>
      </div>

      {mapOpen && (
        <Suspense fallback={<p className="text-xs text-ink-muted">{t('common.loading')}</p>}>
          <p className="text-xs text-ink-muted">{t('reservations.location.pickHint')}</p>
          <LocationPickerMap
            value={location}
            city={city}
            onChange={(point) => {
              setMessage(null);
              onLocationChange(point);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
