import { MapPin, Search, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { searchCities } from '@/geocoding/cities';
import type { CityResult } from '@/geocoding/guideCities';
import { nextCityDates, validateCityDates, type DraftCity } from './tripDraft';

/** Busca, lista e datas das cidades, usada ao criar e ao editar a viagem. */
export function CityListEditor({
  cities,
  startDate,
  endDate,
  onChange,
}: {
  cities: DraftCity[];
  startDate: string;
  endDate: string;
  onChange: (cities: DraftCity[]) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  // `null` = nenhuma busca concluída para o texto atual
  const [results, setResults] = useState<CityResult[] | null>(null);
  const [failed, setFailed] = useState(false);
  const searching = query.trim().length >= 2 && results === null && !failed;

  useEffect(() => {
    setResults(null);
    setFailed(false);
    if (query.trim().length < 2) return;
    let active = true;
    const timer = setTimeout(() => {
      searchCities(query).then(
        (found) => active && setResults(found),
        () => active && setFailed(true),
      );
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const updateCity = (index: number, changes: Partial<DraftCity>) =>
    onChange(cities.map((city, i) => (i === index ? { ...city, ...changes } : city)));

  const addCity = ({ name, countryCode, lat, lng }: CityResult) => {
    onChange([
      ...cities,
      { id: null, name, countryCode, lat, lng, ...nextCityDates(cities, startDate, endDate) },
    ]);
    setQuery('');
  };

  return (
    <div className="space-y-4">
      <div>
        <Field label={t('trips.wizard.addCityLabel')}>
          <span className="relative block">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-ink-muted" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('trips.wizard.addCityPlaceholder')}
              className="pl-9"
              data-testid="wizard-city-search"
            />
          </span>
        </Field>

        {searching && (
          <p className="mt-2 text-xs text-ink-muted">{t('itinerary.addModal.searching')}</p>
        )}
        {failed && (
          <p className="mt-2 text-xs text-danger">{t('trips.wizard.citySearchFailed')}</p>
        )}
        {results?.length === 0 && (
          <p className="mt-2 text-xs text-ink-muted" data-testid="city-not-found">
            {t(navigator.onLine ? 'trips.wizard.cityNotFound' : 'trips.wizard.cityNotFoundOffline')}
          </p>
        )}
        {results && results.length > 0 && (
          <ul className="mt-2 max-h-44 divide-y divide-line overflow-y-auto rounded-xl border border-line bg-surface-elevated">
            {results.map((city) => (
              <li key={`${city.lat},${city.lng}`}>
                <button
                  type="button"
                  onClick={() => addCity(city)}
                  data-testid="city-result"
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-surface-muted cursor-pointer"
                >
                  <MapPin className="h-4 w-4 shrink-0 text-terracotta" />
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-ink">
                      {city.name} ({city.countryCode})
                    </span>
                    {city.detail && (
                      <span className="block truncate text-xs text-ink-muted">{city.detail}</span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {cities.map((city, index) => {
        const error = validateCityDates(city, startDate, endDate);
        return (
          <div
            key={city.id ?? `${city.name}-${city.lat}-${index}`}
            data-testid={`city-row-${city.name}`}
            className="space-y-2 rounded-xl border border-line bg-surface-muted/50 p-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-ink">{city.name}</span>
              <button
                type="button"
                onClick={() => onChange(cities.filter((_, i) => i !== index))}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:text-danger cursor-pointer"
                aria-label={t('trips.wizard.removeCity', { name: city.name })}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label={t('trips.wizard.arrival')}>
                <Input
                  type="date"
                  value={city.arrivalDate}
                  min={startDate}
                  max={endDate}
                  onChange={(e) => updateCity(index, { arrivalDate: e.target.value })}
                />
              </Field>
              <Field label={t('trips.wizard.departure')}>
                <Input
                  type="date"
                  value={city.departureDate}
                  min={city.arrivalDate}
                  max={endDate}
                  onChange={(e) => updateCity(index, { departureDate: e.target.value })}
                />
              </Field>
            </div>
            {error && <p className="text-xs text-danger">{t(`trips.wizard.errors.${error}`)}</p>}
          </div>
        );
      })}
    </div>
  );
}
