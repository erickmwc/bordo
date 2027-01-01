import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { getMonthShortLabelPt } from '@bordo/core';
import { cn } from '@/lib/utils';
import type { CountryRecommendationCatalog } from './catalog';
import { CitiesSection } from './CitiesSection';
import { citiesOfGuide, type Cover, type GuideCity } from './covers';
import { DestinationHero } from './DestinationHero';
import {
  FoodSection,
  HistorySection,
  MediaSection,
  PracticalSection,
  WhenToGoSection,
} from './GuideSections';
import type { PlaceActions } from './PlaceCard';
import { monthRating } from './placeFormat';
import { PlacesBrowser, type TravelerFilters } from './PlacesBrowser';
import type { CountryTab } from './useDiscoverRoute';

/** O guia de um país, uma parte por vez. */
export function CountryPage({
  catalog,
  cover,
  tab,
  regionId,
  filters,
  actions,
  onTab,
  onOpenCity,
  onRegion,
  onHome,
}: {
  catalog: CountryRecommendationCatalog;
  cover: Cover | null;
  tab: CountryTab;
  regionId: string | null;
  filters: TravelerFilters;
  actions: PlaceActions;
  onTab: (tab: CountryTab) => void;
  onOpenCity: (city: GuideCity) => void;
  onRegion: (regionId: string | null) => void;
  onHome: () => void;
}) {
  const { t } = useTranslation();
  const { overview } = catalog;
  const tabsRef = useRef<HTMLDivElement | null>(null);

  const tabs = useMemo<CountryTab[]>(() => {
    if (!overview) return ['cities', 'places'];
    return [
      'cities',
      'places',
      ...(overview.monthlyCalendar.length > 0 ? (['calendar'] as const) : []),
      ...(overview.localFoodAndCulture.length > 0 ? (['food'] as const) : []),
      ...((overview.culturalMedia?.length ?? 0) > 0 ? (['media'] as const) : []),
      ...((overview.historyTimeline?.length ?? 0) > 0 ? (['history'] as const) : []),
      'practical',
    ];
  }, [overview]);
  const current = tabs.includes(tab) ? tab : 'cities';

  // A aba escolhida pode estar fora da tela do celular, na faixa que corre de lado
  useEffect(() => {
    const list = tabsRef.current;
    const active = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !active) return;
    list.scrollTo({ left: active.offsetLeft - 16, behavior: 'smooth' });
  }, [current]);

  const region = overview?.regions.find((r) => r.id === regionId);
  const places = useMemo(
    () => (region ? catalog.places.filter((p) => p.regionId === region.id) : catalog.places),
    [catalog, region],
  );

  const bestMonths = (overview?.monthlyCalendar ?? [])
    .filter((m) => monthRating(m.overallScore) === 'great')
    .map((m) => getMonthShortLabelPt(m.month));
  const subtitle = [
    t('discover.placesInCities', {
      places: t('discover.placesCount', { count: catalog.places.length }),
      cities: t('discover.citiesCount', { count: citiesOfGuide(catalog).length }),
    }),
    // Com quase todos os meses ótimos, a lista não ajuda a escolher
    bestMonths.length > 0 && bestMonths.length <= 7
      ? t('discover.guide.bestIn', { months: bestMonths.join(', ') })
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div data-testid="country-page">
      <DestinationHero
        title={catalog.countryName}
        subtitle={subtitle}
        cover={cover}
        crumbs={[{ label: t('nav.discover'), onClick: onHome, testId: 'discover-crumb-home' }]}
      />

      <div className="sticky top-13 z-20 -mx-4 mt-3 border-b border-line bg-paper px-4 sm:-mx-6 sm:px-6">
        <div
          ref={tabsRef}
          role="tablist"
          aria-label={t('discover.guide.tabsLabel', { country: catalog.countryName })}
          className="no-scrollbar relative flex gap-6 overflow-x-auto"
        >
          {tabs.map((key) => (
            <button
              key={key}
              id={`guide-tab-${key}`}
              type="button"
              role="tab"
              aria-selected={current === key}
              aria-controls="guide-panel"
              onClick={() => onTab(key)}
              data-testid={`guide-tab-${key}`}
              className={cn(
                'min-h-13 shrink-0 cursor-pointer border-b-2 text-[15px] font-medium transition-colors',
                current === key
                  ? 'border-terracotta text-ink'
                  : 'border-transparent text-ink-muted hover:text-ink',
              )}
            >
              {t(`discover.guide.tabs.${key}`)}
            </button>
          ))}
        </div>
      </div>

      <div
        id="guide-panel"
        role="tabpanel"
        aria-labelledby={`guide-tab-${current}`}
        data-testid="country-guide-panel"
        className="pt-7"
      >
        {current === 'cities' && (
          <CitiesSection catalog={catalog} onOpenCity={onOpenCity} onOpenRegion={onRegion} />
        )}
        {current === 'places' && (
          <PlacesBrowser
            key={region?.id ?? 'all'}
            places={places}
            showCity
            filters={filters}
            actions={actions}
            region={region && { name: region.name, onClear: () => onRegion(null) }}
          />
        )}
        {overview && current === 'calendar' && (
          <WhenToGoSection months={overview.monthlyCalendar} initialMonth={filters.month} />
        )}
        {overview && current === 'food' && <FoodSection items={overview.localFoodAndCulture} />}
        {overview && current === 'media' && <MediaSection items={overview.culturalMedia ?? []} />}
        {overview && current === 'history' && (
          <HistorySection items={overview.historyTimeline ?? []} />
        )}
        {overview && current === 'practical' && (
          <PracticalSection overview={overview} countryCode={catalog.countryCode} />
        )}
      </div>
    </div>
  );
}
