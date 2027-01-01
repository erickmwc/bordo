import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { guideCodeOf, type CountryRecommendationCatalog } from './catalog';
import { citiesOfGuide, cityOf, type GuideCity } from './covers';
import { CityCard } from './DestinationCards';
import { DestinationHero } from './DestinationHero';
import type { PlaceActions } from './PlaceCard';
import { PlacesBrowser, type TravelerFilters } from './PlacesBrowser';

const MAX_NEIGHBORS = 4;

export function CityPage({
  catalog,
  cityName,
  stay,
  filters,
  actions,
  onHome,
  onOpenCountry,
  onOpenCity,
}: {
  catalog: CountryRecommendationCatalog;
  cityName: string;
  /** "25 a 30 de abr.", quando a cidade está na viagem */
  stay: string | null;
  filters: TravelerFilters;
  actions: PlaceActions;
  onHome: () => void;
  onOpenCountry: (code: string) => void;
  onOpenCity: (city: GuideCity) => void;
}) {
  const { t } = useTranslation();
  const cities = citiesOfGuide(catalog);
  const city = cities.find((c) => c.name === cityName);
  const places = useMemo(
    () => catalog.places.filter((p) => cityOf(p) === cityName || p.city === cityName),
    [catalog, cityName],
  );
  const neighbors = cities
    .filter((c) => c.name !== cityName && c.regionId === city?.regionId)
    .slice(0, MAX_NEIGHBORS);

  return (
    <div data-testid="city-page">
      <DestinationHero
        title={cityName}
        subtitle={
          [
            t('discover.placesCount', { count: places.length }),
            stay && t('discover.city.inTrip', { dates: stay }),
          ]
            .filter(Boolean)
            .join(' · ') || null
        }
        cover={city?.cover ?? null}
        crumbs={[
          { label: t('nav.discover'), onClick: onHome, testId: 'discover-crumb-home' },
          {
            label: catalog.countryName,
            onClick: () => onOpenCountry(guideCodeOf(catalog)),
            testId: 'discover-crumb-country',
          },
        ]}
      />
      <div className="pt-6">
        <PlacesBrowser places={places} showCity={false} filters={filters} actions={actions} />
      </div>
      {neighbors.length > 0 && (
        <section className="mt-14">
          <h3 className="mb-4 font-serif text-2xl font-semibold text-ink">
            {t('discover.city.nearby')}
          </h3>
          <div className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
            {neighbors.map((neighbor) => (
              <CityCard key={neighbor.name} city={neighbor} onOpen={onOpenCity} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
