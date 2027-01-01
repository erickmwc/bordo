import { List, Map as MapIcon, Search, SlidersHorizontal, X } from 'lucide-react';
import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  classifyPlaceThemes,
  countActivePreferences,
  DEFAULT_TRAVELER_PREFERENCES,
  getMonthShortLabelPt,
  matchesPreferences,
  preferencesToScoringProfile,
  respectsLimits,
  scorePlaceForTraveler,
  type PlaceScoreResult,
  type PlaceTheme,
  type TravelerPreferences,
} from '@bordo/core';
import { EmptyState } from '@/components/signature/EmptyState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { PreferencesPanel } from '@/features/preferences/PreferencesPanel';
import { cn } from '@/lib/utils';
import type { RecommendationPlace } from './catalog';
import { PlaceCard, type PlaceActions } from './PlaceCard';
import { PlacePreview } from './PlacePreview';
import { kindOf, kindsIn, type PlaceKind } from './placeKinds';
import { searchPlaces } from './searchPlaces';

const ExploreMap = lazy(() => import('./ExploreMap').then((m) => ({ default: m.ExploreMap })));

const PAGE_SIZE = 24;
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export interface TravelerFilters {
  prefs: TravelerPreferences;
  updatePrefs: (
    change: (current: TravelerPreferences) => TravelerPreferences,
  ) => void | Promise<void>;
  month: number | null;
  setMonth: (month: number | null) => void;
  rainyDay: boolean;
  setRainyDay: (rainy: boolean) => void;
}

interface ScoredPlace {
  place: RecommendationPlace;
  score: PlaceScoreResult;
}

function Chip({
  active,
  onClick,
  testId,
  children,
}: {
  active: boolean;
  onClick: () => void;
  testId?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        'inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-full border px-4 text-sm font-medium transition-colors sm:min-h-10',
        active
          ? 'border-ink bg-ink text-paper'
          : 'border-line-strong bg-transparent text-ink hover:border-ink',
      )}
    >
      {children}
    </button>
  );
}

/** Lista (ou mapa) dos lugares de um país ou de uma cidade, com busca, tipo e filtros. */
export function PlacesBrowser({
  places,
  showCity,
  filters,
  actions,
  region,
}: {
  /** Já recortados para o país ou a cidade da página */
  places: readonly RecommendationPlace[];
  showCity: boolean;
  filters: TravelerFilters;
  actions: PlaceActions;
  /** Região escolhida em "Cidades", com o jeito de sair dela */
  region?: { name: string; onClear: () => void };
}) {
  const { t } = useTranslation();
  const { prefs, updatePrefs, month, setMonth, rainyDay, setRainyDay } = filters;

  const [searchText, setSearchText] = useState('');
  const query = useDeferredValue(searchText);
  const [kind, setKind] = useState<PlaceKind | null>(null);
  const [includeDayTrips, setIncludeDayTrips] = useState(true);
  const [sortBy, setSortBy] = useState<'score' | 'fame'>('score');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<RecommendationPlace | null>(null);

  const kinds = useMemo(() => kindsIn(places), [places]);
  const hasDayTrips = useMemo(
    () => !showCity && places.some((p) => p.isOutsideBaseCity),
    [places, showCity],
  );

  const located = useMemo(
    () =>
      searchPlaces(places, query).filter(
        (p) =>
          (kind === null || kindOf(p) === kind) && (includeDayTrips || !p.isOutsideBaseCity),
      ),
    [places, query, kind, includeDayTrips],
  );

  // Quantos lugares cada tema renderia agora, para a pessoa não marcar um tema vazio
  const themeCounts = useMemo(() => {
    const counts = new Map<PlaceTheme, number>();
    if (!filtersOpen) return counts;
    for (const p of located) {
      if (!respectsLimits(p, prefs, month)) continue;
      for (const theme of classifyPlaceThemes(p)) counts.set(theme, (counts.get(theme) ?? 0) + 1);
    }
    return counts;
  }, [filtersOpen, located, prefs, month]);

  const scoringProfile = useMemo(
    () => preferencesToScoringProfile(prefs, month, rainyDay),
    [prefs, month, rainyDay],
  );

  const results = useMemo<ScoredPlace[]>(() => {
    const list = located
      .filter((p) => matchesPreferences(p, prefs, month))
      .map((place) => ({ place, score: scorePlaceForTraveler(place, scoringProfile) }));
    const byScore = (a: ScoredPlace, b: ScoredPlace) => b.score.total - a.score.total;
    const byFame = (a: ScoredPlace, b: ScoredPlace) => b.place.fameScore - a.place.fameScore;
    const [first, second] = sortBy === 'score' ? [byScore, byFame] : [byFame, byScore];
    return list.sort(
      (a, b) => first(a, b) || second(a, b) || a.place.name.localeCompare(b.place.name),
    );
  }, [located, prefs, month, scoringProfile, sortBy]);

  const resultPlaces = useMemo(() => results.map((r) => r.place), [results]);
  const selectedResult = selected
    ? (results.find((r) => r.place.wikidataId === selected.wikidataId) ?? null)
    : null;

  useEffect(() => setLimit(PAGE_SIZE), [query, kind, includeDayTrips, prefs, sortBy, places]);

  const activeFilters = countActivePreferences(prefs) + (rainyDay ? 1 : 0) + (prefs.hasCar ? 1 : 0);
  const isFiltered = activeFilters > 0 || kind !== null || searchText !== '' || !includeDayTrips;
  const clearFilters = () => {
    setSearchText('');
    setKind(null);
    setIncludeDayTrips(true);
    setRainyDay(false);
    void updatePrefs(() => DEFAULT_TRAVELER_PREFERENCES);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <Input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={t('discover.searchPlaceholder')}
            aria-label={t('discover.searchPlaceholder')}
            className="rounded-full pl-11 text-base sm:text-sm"
            data-testid="discover-search-input"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => setFiltersOpen(true)}
          aria-label={t('discover.filters')}
          className="rounded-full px-3.5 sm:px-4"
          data-testid="discover-preferences-toggle"
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span className="hidden sm:inline">{t('discover.filters')}</span>
          {activeFilters > 0 && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-terracotta px-1 text-xs font-semibold text-terracotta-fg">
              {activeFilters}
            </span>
          )}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => setViewMode((mode) => (mode === 'list' ? 'map' : 'list'))}
          aria-label={t(viewMode === 'list' ? 'discover.viewMap' : 'discover.viewList')}
          className="rounded-full px-3.5 sm:px-4"
          data-testid={viewMode === 'list' ? 'discover-view-map' : 'discover-view-list'}
        >
          {viewMode === 'list' ? <MapIcon className="h-4 w-4" /> : <List className="h-4 w-4" />}
          <span className="hidden sm:inline">
            {t(viewMode === 'list' ? 'discover.viewMap' : 'discover.viewList')}
          </span>
        </Button>
      </div>

      {kinds.length > 1 && (
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          <Chip active={kind === null} onClick={() => setKind(null)}>
            {t('discover.kinds.all')}
          </Chip>
          {kinds.map((option) => (
            <Chip
              key={option}
              active={kind === option}
              onClick={() => setKind(kind === option ? null : option)}
              testId={`discover-kind-${option}`}
            >
              {t(`discover.kinds.${option}`)}
            </Chip>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-ink-muted">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span data-testid="discover-results-count">
            {t('discover.placesCount', { count: results.length })}
          </span>
          {region && (
            <button
              type="button"
              onClick={region.onClear}
              data-testid="discover-clear-region"
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 font-medium text-ink"
            >
              {region.name}
              <X className="h-4 w-4" aria-label={t('discover.clearRegion')} />
            </button>
          )}
          {hasDayTrips && (
            <label
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-ink"
              data-testid="discover-include-daytrips-toggle"
            >
              <input
                type="checkbox"
                checked={includeDayTrips}
                onChange={(e) => setIncludeDayTrips(e.target.checked)}
                className="h-4 w-4 accent-terracotta"
              />
              {t('discover.includeDayTrips')}
            </label>
          )}
          {isFiltered && (
            <button
              type="button"
              onClick={clearFilters}
              className="min-h-11 cursor-pointer font-medium text-terracotta-ink hover:underline"
            >
              {t('discover.clearFilters')}
            </button>
          )}
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'score' | 'fame')}
          aria-label={t('discover.sortLabel')}
          className="-ml-1 min-h-11 cursor-pointer rounded-lg bg-transparent font-medium text-ink"
          data-testid="discover-sort-select"
        >
          <option value="score">{t('discover.sortByScore')}</option>
          <option value="fame">{t('discover.sortByFame')}</option>
        </select>
      </div>

      {results.length === 0 ? (
        <EmptyState
          title={t('discover.empty.title')}
          description={t('discover.empty.description')}
          illustration="compass"
        />
      ) : viewMode === 'map' ? (
        <Suspense fallback={<div className="h-[70vh] animate-pulse rounded-3xl bg-surface-muted" />}>
          <div className="relative h-[70vh] min-h-[420px] overflow-hidden rounded-3xl border border-line">
            <ExploreMap
              places={resultPlaces}
              selectedPlaceId={selectedResult?.place.wikidataId ?? null}
              onSelectPlace={setSelected}
            />
            {selectedResult && (
              <PlacePreview
                place={selectedResult.place}
                score={selectedResult.score}
                actions={actions}
                onClose={() => setSelected(null)}
              />
            )}
          </div>
        </Suspense>
      ) : (
        <>
          <div
            className="grid grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3"
            data-testid="discover-cards-grid"
          >
            {results.slice(0, limit).map(({ place, score }) => (
              <PlaceCard
                key={place.wikidataId}
                place={place}
                score={score}
                showCity={showCity}
                actions={actions}
              />
            ))}
          </div>
          {results.length > limit && (
            <div className="flex justify-center pt-4">
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="rounded-full"
                onClick={() => setLimit((current) => current + PAGE_SIZE)}
                data-testid="discover-show-more-btn"
              >
                {t('discover.showMore', { remaining: results.length - limit })}
              </Button>
            </div>
          )}
        </>
      )}

      <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
        <DialogContent
          title={t('preferences.title')}
          description={t('preferences.subtitle')}
          className="max-w-2xl"
        >
          <div className="space-y-5" data-testid="discover-scoring-panel">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={month === null ? 'any' : String(month)}
                onChange={(e) =>
                  setMonth(e.target.value === 'any' ? null : Number(e.target.value))
                }
                aria-label={t('discover.profile.monthLabel')}
                className="w-auto min-w-[150px]"
                data-testid="discover-profile-month-select"
              >
                <option value="any">{t('discover.profile.anyMonth')}</option>
                {MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {t('discover.profile.month')}: {getMonthShortLabelPt(m)}
                  </option>
                ))}
              </Select>
              <Chip
                active={prefs.hasCar}
                onClick={() => void updatePrefs((c) => ({ ...c, hasCar: !c.hasCar }))}
                testId="discover-toggle-car"
              >
                {t('discover.profile.hasCar')}
              </Chip>
              <Chip
                active={rainyDay}
                onClick={() => setRainyDay(!rainyDay)}
                testId="discover-toggle-rain"
              >
                {t('discover.profile.rainyDay')}
              </Chip>
            </div>
            <PreferencesPanel prefs={prefs} onUpdate={updatePrefs} themeCounts={themeCounts} />
            <div className="sticky -bottom-6 -mx-6 -mb-6 border-t border-line bg-surface px-6 py-3">
              <Button
                type="button"
                className="w-full"
                onClick={() => setFiltersOpen(false)}
                data-testid="discover-filters-apply"
              >
                {t('discover.seeResults', { count: results.length })}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
