import { Search, X } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PlaceScoreResult } from '@bordo/core';
import { Input } from '@/components/ui/input';
import { normalizeQuery } from '@/geocoding/guideCities';
import { cn } from '@/lib/utils';
import type {
  CountryIndexEntry,
  CountryRecommendationCatalog,
  RecommendationPlace,
} from './catalog';
import { citiesOfGuide, type Cover } from './covers';
import { CityCard, CountryCard } from './DestinationCards';
import { PlaceCard, type PlaceActions } from './PlaceCard';
import { searchPlaces } from './searchPlaces';
import { WorldBanner } from './WorldBanner';

const MIN_QUERY = 2;
const MAX_CITIES = 8;
const MAX_PLACES = 12;

export interface HomeCountry {
  code: string;
  name: string;
  continent: string | null;
  /** Zero quando a lista de guias ainda não chegou */
  placesCount: number;
  downloaded: boolean;
  cover: Cover | null;
  /** Nomes das cidades da viagem neste país; vazio se ele não está nela */
  tripCities: string[];
  /** Posição na viagem, a partir de zero; null se o país não está nela */
  tripOrder: number | null;
}

/** Primeira tela do Descobrir: escolher o destino, por foto, pelo nome ou no mapa. */
export function DiscoverHome({
  countries,
  entries,
  catalogs,
  scoreOf,
  actions,
  onOpenCountry,
  onOpenCity,
  onOpenMap,
}: {
  countries: HomeCountry[];
  entries: readonly CountryIndexEntry[];
  catalogs: readonly CountryRecommendationCatalog[];
  scoreOf: (place: RecommendationPlace) => PlaceScoreResult;
  actions: PlaceActions;
  onOpenCountry: (code: string) => void;
  onOpenCity: (code: string, city: string) => void;
  onOpenMap: () => void;
}) {
  const { t } = useTranslation();
  const [searchText, setSearchText] = useState('');
  const query = useDeferredValue(searchText);
  const [continent, setContinent] = useState<string | null>(null);
  const isSearching = normalizeQuery(query).length >= MIN_QUERY;

  const tripCountries = countries
    .filter((c) => c.tripOrder !== null)
    .sort((a, b) => a.tripOrder! - b.tripOrder!);
  const continents = useMemo(
    () =>
      [...new Set(countries.map((c) => c.continent).filter((c): c is string => Boolean(c)))].sort(
        (a, b) => a.localeCompare(b),
      ),
    [countries],
  );
  const listed = countries
    .filter((c) => continent === null || c.continent === continent)
    .sort((a, b) => a.name.localeCompare(b.name));
  const countryDetail = (country: HomeCountry) =>
    country.placesCount > 0
      ? t('discover.placesCount', { count: country.placesCount })
      : t('discover.home.openGuide');

  return (
    <div className="space-y-10 sm:space-y-12">
      <header className="space-y-5">
        <div>
          <h2 className="font-serif text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
            {t('discover.title')}
          </h2>
          <p className="mt-2 max-w-xl text-base text-ink-muted">{t('discover.subtitle')}</p>
        </div>
        <div className="relative max-w-2xl">
          <Search className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-muted" />
          <Input
            type="text"
            inputMode="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={t('discover.home.searchPlaceholder')}
            aria-label={t('discover.home.searchPlaceholder')}
            className="min-h-14 rounded-full pl-13 pr-13 text-base"
            data-testid="discover-home-search"
          />
          {searchText && (
            <button
              type="button"
              onClick={() => setSearchText('')}
              aria-label={t('discover.home.clearSearch')}
              className="absolute right-1.5 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-ink-muted hover:text-ink"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </header>

      {isSearching ? (
        <SearchResults
          query={query}
          countries={countries}
          catalogs={catalogs}
          scoreOf={scoreOf}
          actions={actions}
          onOpenCountry={onOpenCountry}
          onOpenCity={onOpenCity}
        />
      ) : (
        <>
          {tripCountries.length > 0 && (
            <section data-testid="discover-trip-countries">
              <h3 className="mb-4 font-serif text-2xl font-semibold text-ink">
                {t('discover.home.inTrip')}
              </h3>
              {/* No celular correm de lado, para os outros países ficarem a um polegar de distância */}
              <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 lg:grid-cols-3">
                {tripCountries.map((country) => (
                  <div
                    key={country.code}
                    className="w-56 shrink-0 snap-start scroll-ml-4 sm:w-auto"
                  >
                    <CountryCard
                      large
                      code={country.code}
                      name={country.name}
                      cover={country.cover}
                      detail={country.tripCities.join(', ') || countryDetail(country)}
                      onOpen={onOpenCountry}
                      testId={`discover-trip-country-${country.code}`}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          <WorldBanner entries={entries} onOpen={onOpenMap} />

          <section>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-x-8 gap-y-1">
              <h3 className="font-serif text-2xl font-semibold text-ink">
                {t('discover.home.allGuides')}
              </h3>
              {continents.length > 1 && (
                <div className="no-scrollbar -mx-4 flex gap-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                  {[null, ...continents].map((option) => (
                    <button
                      key={option ?? 'all'}
                      type="button"
                      aria-pressed={continent === option}
                      onClick={() => setContinent(option)}
                      className={cn(
                        'min-h-11 shrink-0 cursor-pointer text-sm font-medium underline-offset-8',
                        continent === option
                          ? 'text-ink underline decoration-terracotta decoration-2'
                          : 'text-ink-muted hover:text-ink',
                      )}
                    >
                      {option ?? t('discover.home.allContinents')}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div
              className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4"
              data-testid="discover-countries-grid"
            >
              {listed.map((country) => (
                <CountryCard
                  key={country.code}
                  code={country.code}
                  name={country.name}
                  cover={country.cover}
                  detail={countryDetail(country)}
                  needsDownload={!country.downloaded}
                  onOpen={onOpenCountry}
                  testId={`discover-country-${country.code}`}
                />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function SearchResults({
  query,
  countries,
  catalogs,
  scoreOf,
  actions,
  onOpenCountry,
  onOpenCity,
}: {
  query: string;
  countries: HomeCountry[];
  catalogs: readonly CountryRecommendationCatalog[];
  scoreOf: (place: RecommendationPlace) => PlaceScoreResult;
  actions: PlaceActions;
  onOpenCountry: (code: string) => void;
  onOpenCity: (code: string, city: string) => void;
}) {
  const { t } = useTranslation();
  const found = useMemo(() => {
    const q = normalizeQuery(query);
    const startsFirst = (a: string, b: string) =>
      Number(normalizeQuery(b).startsWith(q)) - Number(normalizeQuery(a).startsWith(q));
    return {
      countries: countries.filter((c) => normalizeQuery(c.name).includes(q)),
      cities: catalogs
        .flatMap(citiesOfGuide)
        .filter((city) => normalizeQuery(city.name).includes(q))
        .sort((a, b) => startsFirst(a.name, b.name) || b.count - a.count)
        .slice(0, MAX_CITIES),
      places: searchPlaces(
        catalogs.flatMap((catalog) => catalog.places),
        query,
      )
        // Quem busca "castelo" quer o lugar com esse nome antes do que só o cita no texto
        .sort(
          (a, b) =>
            Number(normalizeQuery(b.name).includes(q)) -
              Number(normalizeQuery(a.name).includes(q)) || b.fameScore - a.fameScore,
        )
        .slice(0, MAX_PLACES),
    };
  }, [query, countries, catalogs]);

  if (found.countries.length + found.cities.length + found.places.length === 0) {
    return (
      <p className="text-base text-ink-muted" data-testid="discover-home-no-results">
        {t('discover.home.noResults', { query: query.trim() })}
      </p>
    );
  }

  return (
    <div className="space-y-10" data-testid="discover-home-results">
      {found.countries.length > 0 && (
        <section>
          <h3 className="mb-4 font-serif text-2xl font-semibold text-ink">
            {t('discover.home.countries')}
          </h3>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
            {found.countries.map((country) => (
              <CountryCard
                key={country.code}
                code={country.code}
                name={country.name}
                cover={country.cover}
                detail={t('discover.placesCount', { count: country.placesCount })}
                needsDownload={!country.downloaded}
                onOpen={onOpenCountry}
              />
            ))}
          </div>
        </section>
      )}
      {found.cities.length > 0 && (
        <section>
          <h3 className="mb-4 font-serif text-2xl font-semibold text-ink">
            {t('discover.home.cities')}
          </h3>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
            {found.cities.map((city) => (
              <CityCard
                key={`${city.guideCode}-${city.name}`}
                city={city}
                onOpen={() => onOpenCity(city.guideCode, city.name)}
              />
            ))}
          </div>
        </section>
      )}
      {found.places.length > 0 && (
        <section>
          <h3 className="mb-4 font-serif text-2xl font-semibold text-ink">
            {t('discover.home.places')}
          </h3>
          <div className="grid grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
            {found.places.map((place) => (
              <PlaceCard
                key={place.wikidataId}
                place={place}
                score={scoreOf(place)}
                showCity
                actions={actions}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
