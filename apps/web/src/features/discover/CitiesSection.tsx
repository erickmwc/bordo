import { ChevronDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getMonthShortLabelPt } from '@bordo/core';
import type { CountryRecommendationCatalog, CountryRegionInfo } from './catalog';
import { citiesOfGuide, type GuideCity } from './covers';
import { CityCard } from './DestinationCards';

/** No computador cabem quatro por linha; duas linhas bastam antes de "ver todas". */
const FIRST_CITIES = 8;

/** Cidades do guia, agrupadas pelas regiões dele. */
export function CitiesSection({
  catalog,
  onOpenCity,
  onOpenRegion,
}: {
  catalog: CountryRecommendationCatalog;
  onOpenCity: (city: GuideCity) => void;
  onOpenRegion: (regionId: string) => void;
}) {
  const { t } = useTranslation();
  const groups = useMemo(() => {
    const cities = citiesOfGuide(catalog);
    const regions = catalog.overview?.regions ?? [];
    const grouped: Array<{ region: CountryRegionInfo | null; cities: GuideCity[] }> = regions
      .map((region) => ({ region, cities: cities.filter((c) => c.regionId === region.id) }))
      .filter((group) => group.cities.length > 0);
    const known = new Set(regions.map((region) => region.id));
    const others = cities.filter((c) => !c.regionId || !known.has(c.regionId));
    if (others.length > 0) grouped.push({ region: null, cities: others });
    return grouped;
  }, [catalog]);

  return (
    <div className="space-y-12" data-testid="guide-cities-panel">
      {groups.map(({ region, cities }) => (
        <RegionGroup
          key={region?.id ?? 'others'}
          region={region}
          cities={cities}
          title={region?.name ?? (groups.length > 1 ? t('discover.guide.otherCities') : null)}
          onOpenCity={onOpenCity}
          onOpenRegion={onOpenRegion}
        />
      ))}
    </div>
  );
}

function RegionGroup({
  region,
  cities,
  title,
  onOpenCity,
  onOpenRegion,
}: {
  region: CountryRegionInfo | null;
  cities: GuideCity[];
  title: string | null;
  onOpenCity: (city: GuideCity) => void;
  onOpenRegion: (regionId: string) => void;
}) {
  const { t } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  const hidden = showAll ? 0 : Math.max(0, cities.length - FIRST_CITIES);
  const placesCount = cities.reduce((sum, city) => sum + city.count, 0);

  return (
    <section>
      {title && (
        <div className="mb-4">
          <h3 className="font-serif text-2xl font-semibold text-ink sm:text-3xl">{title}</h3>
          {region && <RegionAbout region={region} />}
        </div>
      )}
      {/* No celular as cidades correm de lado: em coluna, a Espanha teria mais de 40 cartões */}
      <ul className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-x-5 sm:gap-y-7 sm:overflow-visible sm:px-0 lg:grid-cols-4">
        {cities.map((city, i) => (
          <li
            key={city.name}
            className={
              i >= FIRST_CITIES && !showAll
                ? 'w-44 shrink-0 snap-start scroll-ml-4 sm:hidden'
                : 'w-44 shrink-0 snap-start scroll-ml-4 sm:w-auto'
            }
          >
            <CityCard city={city} onOpen={onOpenCity} className="w-full" />
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-x-6">
        {hidden > 0 && (
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="hidden min-h-11 cursor-pointer items-center text-sm font-semibold text-terracotta-ink underline-offset-4 hover:underline sm:inline-flex"
          >
            {t('discover.guide.showAllCities', { count: cities.length })}
          </button>
        )}
        {region && (
          <button
            type="button"
            onClick={() => onOpenRegion(region.id)}
            data-testid={`discover-region-${region.id}`}
            className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-terracotta-ink underline-offset-4 hover:underline"
          >
            {t('discover.guide.seeRegionPlaces', { count: placesCount })}
          </button>
        )}
      </div>
    </section>
  );
}

/** O texto da região passa de 400 letras: a linha de dias e meses decide, e o resto abre. */
function RegionAbout({ region }: { region: CountryRegionInfo }) {
  const { t } = useTranslation();
  return (
    <details className="group mt-1 max-w-3xl">
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2 text-sm text-ink-muted sm:text-[15px] [&::-webkit-details-marker]:hidden">
        <span>
          {[
            t('discover.guide.idealDays', { count: region.recommendedDays.ideal }),
            region.bestMonths.length > 0 && region.bestMonths.length < 12
              ? t('discover.guide.bestIn', {
                  months: region.bestMonths.map((m) => getMonthShortLabelPt(m)).join(', '),
                })
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        <span className="inline-flex items-center gap-0.5 font-semibold text-terracotta-ink">
          {t('discover.guide.aboutRegion')}
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <div className="space-y-3 pb-3 text-[15px] leading-relaxed text-ink">
        <p>{region.vibeSummary}</p>
        <p>
          <strong>{t('discover.guide.transport')}:</strong> {region.transportFromCapital}
        </p>
        <p className="text-ink-muted">
          {t('discover.guide.daysRange', {
            quick: region.recommendedDays.quick,
            deep: region.recommendedDays.deep,
          })}
        </p>
      </div>
    </details>
  );
}
