import { ArrowLeft, Download } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { haversineKm, type PlaceScoreResult } from '@bordo/core';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  formatPackSize,
  guideCodeOf,
  type CountryIndexEntry,
  type CountryRecommendationCatalog,
  type RecommendationPlace,
} from './catalog';
import { citiesOfGuide, coverOfGuide } from './covers';
import {
  ExploreMap,
  type MapCity,
  type MapGuide,
  type MapTarget,
  type MapView,
} from './ExploreMap';
import type { PlaceActions } from './PlaceCard';
import { boundsOf } from './mapBounds';
import { KIND_COLORS } from './mapPins';
import { PLACE_KINDS, kindOf, type PlaceKind } from './placeKinds';
import { MapPreview, PlacePreview } from './PlacePreview';

/** A partir desta distância do centro do mapa, a cidade mais próxima já não é o que se está vendo */
const NEAR_KM = 120;

type Selection =
  | { kind: 'guide'; code: string }
  | { kind: 'city'; city: MapCity }
  | { kind: 'place'; place: RecommendationPlace };

export function WorldMapPage({
  entries,
  catalogs,
  tripCities,
  scoreOf,
  actions,
  downloadingCode,
  onDownload,
  onBack,
  onOpenGuide,
  onOpenCity,
}: {
  entries: readonly CountryIndexEntry[];
  catalogs: readonly CountryRecommendationCatalog[];
  /** Cidades da viagem, como "HU|Budapeste" */
  tripCities: ReadonlySet<string>;
  scoreOf: (place: RecommendationPlace) => PlaceScoreResult;
  actions: PlaceActions;
  downloadingCode: string | null;
  onDownload: (code: string) => void;
  onBack: () => void;
  onOpenGuide: (code: string) => void;
  onOpenCity: (code: string, city: string) => void;
}) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<PlaceKind | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [target, setTarget] = useState<MapTarget | null>(null);
  const [view, setView] = useState<MapView | null>(null);

  const catalogByCode = useMemo(
    () => new Map(catalogs.map((catalog) => [guideCodeOf(catalog), catalog])),
    [catalogs],
  );
  const guides = useMemo<MapGuide[]>(
    () =>
      entries.map((entry) => ({
        code: entry.code,
        name: entry.name,
        cities: (entry.cities ?? []).map(([name, lat, lng, count]) => ({
          name,
          lat,
          lng,
          count,
          guideCode: entry.code,
          inTrip: tripCities.has(`${entry.code}|${name}`),
        })),
      })),
    [entries, tripCities],
  );
  const places = useMemo(() => {
    const all = catalogs.flatMap((catalog) => catalog.places);
    return kind ? all.filter((place) => kindOf(place) === kind) : all;
  }, [catalogs, kind]);

  const goToGuide = useCallback(
    (code: string) => {
      const guide = guides.find((g) => g.code === code);
      const bounds = guide && boundsOf(guide.cities);
      if (!bounds) return;
      setTarget({ kind: 'bounds', bounds, maxZoom: 9.5 });
      setSelection({ kind: 'guide', code });
    },
    [guides],
  );
  const goToCity = useCallback((city: MapCity) => {
    setTarget({ kind: 'point', lat: city.lat, lng: city.lng, zoom: 12 });
    setSelection({ kind: 'city', city });
  }, []);

  const handleView = useCallback((next: MapView) => {
    setView(next);
    // Quem aproxima com a mão quer ver as atividades: o cartão do país sai da frente
    if (next.byUser && next.level === 'places') {
      setSelection((current) => (current?.kind === 'guide' ? null : current));
    }
  }, []);

  // De perto, sem o guia no aparelho, o mapa ficaria vazio sem explicação
  const missingHere = useMemo(() => {
    if (!view || view.level !== 'places') return null;
    let nearest: { code: string; km: number } | null = null;
    for (const city of guides.flatMap((guide) => guide.cities)) {
      const km = haversineKm(view, city);
      if (km <= NEAR_KM && (!nearest || km < nearest.km)) nearest = { code: city.guideCode, km };
    }
    if (!nearest || catalogByCode.has(nearest.code)) return null;
    return entries.find((entry) => entry.code === nearest.code) ?? null;
  }, [view, guides, catalogByCode, entries]);

  const level = view?.level ?? 'countries';
  const selectedEntry =
    selection?.kind === 'guide' ? entries.find((e) => e.code === selection.code) : undefined;

  return (
    <div className="relative min-h-0 flex-1 pb-16 lg:pb-0" data-testid="world-map">
      <div className="relative h-full overflow-hidden">
        <ExploreMap
          places={places}
          guides={guides}
          selectedPlaceId={selection?.kind === 'place' ? selection.place.wikidataId : null}
          onSelectPlace={(place) => setSelection(place ? { kind: 'place', place } : null)}
          onSelectCity={goToCity}
          onSelectGuide={goToGuide}
          onViewChange={handleView}
          target={target}
        />

        <div className="pointer-events-none absolute inset-x-3 top-3 space-y-2 pr-12 sm:inset-x-4 sm:top-4">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={onBack}
              className="rounded-full"
              data-testid="world-map-back"
            >
              <ArrowLeft className="h-4 w-4" />
              {t('discover.map.back')}
            </Button>
            <select
              value=""
              onChange={(e) => goToGuide(e.target.value)}
              aria-label={t('discover.map.goTo')}
              data-testid="world-map-goto"
              className="min-h-11 max-w-[10.5rem] cursor-pointer rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink shadow-[var(--shadow-paper-sm)]"
            >
              <option value="" disabled>
                {t('discover.map.goTo')}
              </option>
              {[...entries]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((entry) => (
                  <option key={entry.code} value={entry.code}>
                    {entry.name}
                  </option>
                ))}
            </select>
          </div>

          {level === 'places' ? (
            <div className="no-scrollbar pointer-events-auto -mx-3 -mr-15 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0">
              {PLACE_KINDS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={kind === option}
                  onClick={() => setKind(kind === option ? null : option)}
                  data-testid={`world-map-kind-${option}`}
                  className={cn(
                    'inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-medium shadow-[var(--shadow-paper-sm)] sm:min-h-10',
                    kind === option
                      ? 'border-ink bg-ink text-paper'
                      : 'border-line bg-surface text-ink hover:bg-surface-muted',
                  )}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: KIND_COLORS[option] }}
                  />
                  {t(`discover.kinds.${option}`)}
                </button>
              ))}
            </div>
          ) : (
            <p
              className="inline-block rounded-full bg-ink/85 px-4 py-2 text-sm font-medium text-paper"
              data-testid="world-map-hint"
            >
              {t(`discover.map.hints.${level}`)}
            </p>
          )}

          {missingHere && (
            <div className="pointer-events-auto flex max-w-md flex-wrap items-center gap-3 rounded-2xl bg-surface p-3 text-sm text-ink shadow-[var(--shadow-paper-md)]">
              <span className="min-w-0 flex-1 basis-44">
                {t('discover.map.missingGuide', { country: missingHere.name })}
              </span>
              <Button
                type="button"
                size="sm"
                disabled={downloadingCode !== null}
                onClick={() => onDownload(missingHere.code)}
                data-testid="world-map-download"
              >
                <Download className="h-4 w-4" />
                {downloadingCode === missingHere.code
                  ? t('discover.offlinePacks.downloading')
                  : t('discover.map.download', { size: formatPackSize(missingHere.sizeBytes) })}
              </Button>
            </div>
          )}
        </div>

        {selection?.kind === 'place' && (
          <PlacePreview
            place={selection.place}
            score={scoreOf(selection.place)}
            actions={actions}
            onClose={() => setSelection(null)}
          />
        )}
        {selection?.kind === 'city' && (
          <CityPreview
            city={selection.city}
            catalog={catalogByCode.get(selection.city.guideCode) ?? null}
            onOpen={() => onOpenCity(selection.city.guideCode, selection.city.name)}
            onClose={() => setSelection(null)}
          />
        )}
        {selectedEntry && (
          <MapPreview
            coverUrl={coverOfGuide(selectedEntry, catalogByCode.get(selectedEntry.code))?.url}
            name={selectedEntry.name}
            detail={t('discover.placesInCities', {
              places: t('discover.placesCount', { count: selectedEntry.placesCount }),
              cities: t('discover.citiesCount', { count: selectedEntry.cities?.length ?? 0 }),
            })}
            onClose={() => setSelection(null)}
            testId="map-guide-preview"
          >
            <Button
              type="button"
              size="sm"
              onClick={() => onOpenGuide(selectedEntry.code)}
              data-testid="map-guide-open"
            >
              {t('discover.map.openGuide')}
            </Button>
          </MapPreview>
        )}
      </div>
    </div>
  );
}

function CityPreview({
  city,
  catalog,
  onOpen,
  onClose,
}: {
  city: MapCity;
  catalog: CountryRecommendationCatalog | null;
  onOpen: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const cover = catalog && citiesOfGuide(catalog).find((c) => c.name === city.name)?.cover;
  return (
    <MapPreview
      coverUrl={cover?.url}
      name={city.name}
      detail={t('discover.placesCount', { count: city.count })}
      onClose={onClose}
      testId="map-city-preview"
    >
      <Button type="button" size="sm" onClick={onOpen} data-testid="map-city-open">
        {t('discover.map.openCity')}
      </Button>
    </MapPreview>
  );
}
