import {
  AlertTriangle,
  Car,
  Check,
  Clock,
  Compass,
  Footprints,
  Landmark,
  MapPin,
  Mountain,
  Plus,
  Route,
  Sparkles,
  Trees,
  Utensils,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  autoPlanItinerary,
  checkOpeningForDate,
  findInterestSuggestionsForCity,
  formatDistance,
  formatShortDate,
  formatWeekdayShort,
  getDayBudgetMinutes,
  getTripDates,
  haversineKm,
  normalizeToPlaceCategory,
  orderKeysBetween,
  pickStopsToFillDays,
  sortByOrderKey,
  type CatalogPlaceCandidate,
  type Coordinates,
  type Destination,
  type DistanceUnit,
  type ItineraryItem,
  type Place,
  type PlannerDaySlot,
  type PlannerStopInput,
  type Reservation,
  type TravelerInterest,
  type TripPace,
} from '@bordo/core';
import { showToast } from '@/components/feedback/feedback';
import { PlacePhoto } from '@/components/signature/PlacePhoto';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { db } from '@/db/database';
import { commitOperations, createRecord, undoManager, type Operation } from '@/db/mutations';
import { loadAllRecommendations } from '@/features/discover/catalog';
import { cn } from '@/lib/utils';
import { buildDaySlot, formatDayTotal, formatMinutesLabel, toPlannerStop } from './dayLoad';

const INTEREST_OPTIONS: Array<{
  id: TravelerInterest;
  icon: typeof Landmark;
}> = [
  { id: 'museums', icon: Landmark },
  { id: 'panoramics', icon: Mountain },
  { id: 'monuments', icon: Compass },
  { id: 'food', icon: Utensils },
  { id: 'nature_daytrips', icon: Trees },
];

const PACE_OPTIONS: TripPace[] = ['relaxed', 'balanced', 'intense'];

const CATALOG_PREFIX = 'catalog:';

function catalogToStop(
  place: CatalogPlaceCandidate,
  cityCenter: Coordinates | null,
): PlannerStopInput {
  const distanceFromCityKm = cityCenter ? haversineKm(cityCenter, place) : 0;
  return {
    id: `${CATALOG_PREFIX}${place.wikidataId}`,
    title: place.name,
    type: 'visit',
    category: place.category,
    date: null,
    startTime: null,
    durationMinutes: place.logistics?.durationMinutes ?? (distanceFromCityKm >= 8 ? 150 : 90),
    coordinates: { lat: place.lat, lng: place.lng },
    distanceFromCityKm,
  };
}

export function AutoPlanModal({
  open,
  onOpenChange,
  tripId,
  savedPace,
  selectedDate,
  activeDestination,
  allItems,
  placesMap,
  reservations,
  distanceUnit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  /** Ritmo usado da última vez nesta viagem */
  savedPace: TripPace | undefined;
  selectedDate: string;
  activeDestination: Destination | null;
  allItems: ItineraryItem[];
  placesMap: Map<string, Place>;
  reservations: Reservation[];
  distanceUnit: DistanceUnit;
}) {
  const { t } = useTranslation();

  const [scope, setScope] = useState<'city' | 'day'>('city');
  const [pace, setPace] = useState<TripPace>(savedPace ?? 'balanced');
  const [interests, setInterests] = useState<TravelerInterest[]>(['monuments', 'panoramics']);
  const [includeIdeas, setIncludeIdeas] = useState(true);
  const [applySuggestedTimes, setApplySuggestedTimes] = useState(false);
  const [hasCar, setHasCar] = useState(false);
  const [selectedCatalogIds, setSelectedCatalogIds] = useState<Set<string>>(new Set());
  const [catalogPlaces, setCatalogPlaces] = useState<CatalogPlaceCandidate[]>([]);
  const [applying, setApplying] = useState(false);
  const [fillMessage, setFillMessage] = useState<string | null>(null);

  // Carregar catálogo offline de recomendações ao abrir o modal
  useEffect(() => {
    if (!open) return;
    setSelectedCatalogIds(new Set());
    setFillMessage(null);
    let active = true;
    void (async () => {
      const catalogs = await loadAllRecommendations();
      if (!active) return;
      const merged: CatalogPlaceCandidate[] = catalogs.flatMap((cat) =>
        cat.places.map((p) => ({
          wikidataId: p.wikidataId,
          name: p.name,
          city: p.city,
          countryCode: p.countryCode,
          category: normalizeToPlaceCategory(p.category),
          lat: p.lat,
          lng: p.lng,
          fameScore: p.fameScore,
          isUnesco: p.isUnesco,
          summary: p.summary,
          wikipediaUrl: p.wikipediaUrl,
          photoUrl: p.photoUrl,
          photoAuthor: p.photoAuthor,
          photoLicense: p.photoLicense,
          scores: p.scores ?? null,
          seasonality: p.seasonality ?? null,
          travelerFit: p.travelerFit ?? null,
          logistics: p.logistics ?? null,
          practicalTips: p.practicalTips ?? null,
          localName: p.localName ?? null,
          address: p.address ?? null,
        })),
      );
      setCatalogPlaces(merged);
    })();
    return () => {
      active = false;
    };
  }, [open]);

  const toggleInterest = (id: TravelerInterest) => {
    setInterests((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleCatalogSuggestion = (wikidataId: string) => {
    setSelectedCatalogIds((prev) => {
      const next = new Set(prev);
      if (next.has(wikidataId)) next.delete(wikidataId);
      else next.add(wikidataId);
      return next;
    });
  };

  // Dias alvo conforme escopo (dia atual vs. todos os dias da cidade ativa)
  const targetDaySlots = useMemo<PlannerDaySlot[]>(() => {
    if (scope === 'day' || !activeDestination) {
      return [buildDaySlot(selectedDate, activeDestination, reservations)];
    }
    const cityDates = getTripDates(activeDestination.arrivalDate, activeDestination.departureDate);
    // O dia da partida já é da próxima cidade
    const effectiveDates = cityDates.length > 1 ? cityDates.slice(0, -1) : cityDates;
    return effectiveDates.map((date) => buildDaySlot(date, activeDestination, reservations));
  }, [scope, activeDestination, selectedDate, reservations]);

  const targetDateSet = useMemo(
    () => new Set(targetDaySlots.map((d) => d.date)),
    [targetDaySlots],
  );

  // Coordenadas já existentes no roteiro (para não sugerir duplicatas)
  const existingCoords = useMemo(() => {
    const coords: Array<{ lat: number; lng: number }> = [];
    for (const item of allItems) {
      if (!item.placeId) continue;
      const p = placesMap.get(item.placeId);
      if (p) coords.push({ lat: p.lat, lng: p.lng });
    }
    return coords;
  }, [allItems, placesMap]);

  const tripMonth = useMemo(() => {
    const raw = Number((selectedDate || '').slice(5, 7));
    return raw >= 1 && raw <= 12 ? raw : null;
  }, [selectedDate]);

  // Sugestões do catálogo offline conforme interesses e mês (dentro da cidade + roteiros próximos / bate-voltas)
  const allSuggestions = useMemo(() => {
    if (!activeDestination || catalogPlaces.length === 0) {
      return { inCity: [], nearbyDayTrips: [] };
    }
    return findInterestSuggestionsForCity({
      cityCenter: { lat: activeDestination.lat, lng: activeDestination.lng },
      catalog: catalogPlaces,
      interests,
      scoringProfile: {
        month: tripMonth,
        hasCar,
      },
      existingCoordinates: existingCoords,
      maxInCity: 60,
      maxNearbyDayTrips: 5,
      nearbyMaxKm: 130,
    });
  }, [activeDestination, catalogPlaces, interests, tripMonth, hasCar, existingCoords]);

  // Mostra as melhores e tudo o que já foi escolhido, para dar para retirar
  const suggestions = useMemo(
    () => ({
      ...allSuggestions,
      inCity: allSuggestions.inCity.filter(
        (s, idx) => idx < 5 || selectedCatalogIds.has(s.place.wikidataId),
      ),
    }),
    [allSuggestions, selectedCatalogIds],
  );

  const catalogById = useMemo(() => {
    const map = new Map<string, CatalogPlaceCandidate>();
    for (const r of allSuggestions.inCity) map.set(r.place.wikidataId, r.place);
    for (const r of allSuggestions.nearbyDayTrips) map.set(r.place.wikidataId, r.place);
    return map;
  }, [allSuggestions]);

  // Montar lista de paradas para o planejador
  const plannerStops = useMemo<PlannerStopInput[]>(() => {
    const cityCenter = activeDestination
      ? { lat: activeDestination.lat, lng: activeDestination.lng }
      : null;

    const list: PlannerStopInput[] = [];

    for (const item of allItems) {
      const place = item.placeId ? placesMap.get(item.placeId) ?? null : null;
      const inTargetDays = item.date !== null && targetDateSet.has(item.date);
      const isCityIdea =
        scope === 'city' &&
        includeIdeas &&
        item.date === null &&
        place !== null &&
        cityCenter !== null &&
        haversineKm(cityCenter, { lat: place.lat, lng: place.lng }) <= 130;

      if (!inTargetDays && !isCityIdea) continue;

      list.push(toPlannerStop(item, place, cityCenter));
    }

    // Incluir sugestões do catálogo selecionadas pelo usuário
    for (const wikidataId of selectedCatalogIds) {
      const rec = catalogById.get(wikidataId);
      if (!rec) continue;
      list.push(catalogToStop(rec, cityCenter));
    }

    return list;
  }, [
    allItems,
    placesMap,
    targetDateSet,
    scope,
    includeIdeas,
    activeDestination,
    selectedCatalogIds,
    catalogById,
  ]);

  /** Marca sugestões próximas até ocupar o tempo livre; o viajante confere antes de aplicar. */
  const handleFillDays = () => {
    const anchors = [
      ...targetDaySlots.map((d) => d.lodgingCoordinates),
      ...plannerStops.map((s) => s.coordinates),
    ].filter((c) => c != null);
    const kmToPlans = (place: CatalogPlaceCandidate) =>
      anchors.length > 0 ? Math.min(...anchors.map((a) => haversineKm(a, place))) : 0;

    const candidates = allSuggestions.inCity
      .filter((s) => s.scoreResult?.tier !== 'caution' && !selectedCatalogIds.has(s.place.wikidataId))
      // Perto do que já está no plano vale mais que uma nota um pouco maior do outro lado da cidade
      .map((s) => ({ place: s.place, rank: s.interestScore - kmToPlans(s.place) * 5 }))
      .sort((a, b) => b.rank - a.rank)
      .map((s) => catalogToStop(s.place, activeDestination));

    const picked = pickStopsToFillDays({
      days: targetDaySlots,
      stops: plannerStops,
      candidates,
      pace,
      interests,
      canVisitOn: (id, date) => {
        const pattern = catalogById.get(id.slice(CATALOG_PREFIX.length))?.logistics?.openingPattern;
        return checkOpeningForDate(pattern, date).status !== 'closed';
      },
    });
    setSelectedCatalogIds(
      (prev) => new Set([...prev, ...picked.map((id) => id.slice(CATALOG_PREFIX.length))]),
    );
    setFillMessage(
      picked.length > 0
        ? t('autoPlan.filled', { count: picked.length })
        : t('autoPlan.filledNone'),
    );
  };

  const stopTitleMap = useMemo(
    () => new Map(plannerStops.map((s) => [s.id, s.title])),
    [plannerStops],
  );

  // Rodar o Autoplanejador em tempo real (instantâneo, 0 tokens!)
  const plan = useMemo(
    () =>
      autoPlanItinerary({
        days: targetDaySlots,
        stops: plannerStops,
        pace,
        interests,
      }),
    [targetDaySlots, plannerStops, pace, interests],
  );

  const wantsNearbyHighlight =
    interests.includes('panoramics') || interests.includes('nature_daytrips');

  const handleApplyPlan = async () => {
    setApplying(true);
    try {
      // 1. Criar itens novos vindos das sugestões selecionadas do catálogo offline
      const operations: Operation[] = [];
      if (pace !== savedPace) {
        operations.push({ kind: 'update', table: 'trips', id: tripId, changes: { pace } });
      }
      for (const day of plan.days) {
        const dayOrderKeys = orderKeysBetween(null, null, Math.max(1, day.stops.length));
        for (let idx = 0; idx < day.stops.length; idx += 1) {
          const st = day.stops[idx]!;
          if (!st.id.startsWith(CATALOG_PREFIX)) continue;
          const wikidataId = st.id.slice(CATALOG_PREFIX.length);
          const rec = catalogById.get(wikidataId);
          if (!rec) continue;

          const existingPlace = await db.places
            .filter((p) => !p.deletedAt && p.wikidataId === rec.wikidataId)
            .first();
          let placeId = existingPlace?.id ?? null;
          if (!placeId) {
            const createdPlace = await createRecord('places', {
              name: rec.name,
              lat: rec.lat,
              lng: rec.lng,
              localName: rec.localName ?? null,
              address: rec.address ?? rec.city,
              city: rec.city,
              countryCode: rec.countryCode,
              category: rec.category,
              source: 'wikidata',
              osmId: null,
              wikidataId: rec.wikidataId,
              openingHours: rec.logistics?.openingPattern ?? null,
              website: rec.wikipediaUrl,
              wikipediaSummary: rec.summary,
              photoUrl: rec.photoUrl,
              photoAuthor: rec.photoAuthor,
              photoLicense: rec.photoLicense,
              popularity: rec.fameScore,
              searchKeys: [rec.name.toLowerCase(), rec.city.toLowerCase()],
              indoor: rec.seasonality?.indoor ?? null,
              goodOnRainyDay: rec.seasonality?.goodOnRainyDay ?? null,
              weatherSensitivity: rec.seasonality?.weatherSensitivity ?? null,
            });
            placeId = createdPlace.id;
          }

          operations.push({
            kind: 'create',
            table: 'itinerary_items',
            data: {
              tripId,
              date: day.date,
              orderKey: dayOrderKeys[idx]!,
              type: 'visit',
              placeId,
              title: rec.name,
              startTime: applySuggestedTimes ? st.suggestedStartTime : null,
              durationMinutes: st.durationMinutes,
              cost: null,
              currency: null,
              notes: [rec.summary, rec.practicalTips ? t('autoPlan.tip', { tip: rec.practicalTips }) : null]
                .filter(Boolean)
                .join('\n\n'),
              links: rec.wikipediaUrl ? [{ label: 'Wikipedia', url: rec.wikipediaUrl }] : [],
              attachmentIds: [],
              status: 'planned',
            },
          });
        }
      }

      // 2. Atualizar em lote todos os itens existentes (nova data, nova ordem, horário opcional)
      const updateItem = (id: string, changes: Partial<ItineraryItem>) =>
        operations.push({ kind: 'update', table: 'itinerary_items', id, changes });
      const itemMap = new Map(allItems.map((i) => [i.id, i]));

      for (const day of plan.days) {
        const keys = orderKeysBetween(null, null, Math.max(1, day.stops.length));
        day.stops.forEach((st, idx) => {
          if (st.id.startsWith(CATALOG_PREFIX)) return;
          const orig = itemMap.get(st.id);
          if (!orig) return;
          const nextStartTime = orig.startTime
            ? orig.startTime
            : applySuggestedTimes
              ? st.suggestedStartTime
              : orig.startTime;
          updateItem(st.id, {
            date: day.date,
            orderKey: keys[idx]!,
            startTime: nextStartTime,
          });
        });
      }

      // Itens excedentes vão para o fim do Banco de Ideias
      const overflowIds = plan.overflowIds.filter((id) => !id.startsWith(CATALOG_PREFIX));
      const lastIdeaKey = sortByOrderKey(
        allItems.filter((i) => i.date === null && !overflowIds.includes(i.id)),
      ).at(-1)?.orderKey;
      const overflowKeys = orderKeysBetween(lastIdeaKey ?? null, null, overflowIds.length);
      overflowIds.forEach((id, idx) =>
        updateItem(id, { date: null, orderKey: overflowKeys[idx]! }),
      );

      // Uma única ação, para um só "Desfazer" devolver o roteiro como estava
      await commitOperations(operations, {
        recordUndo: true,
        undoLabel: 'auto_plan_itinerary',
      });
      showToast(t('autoPlan.applied'), undoManager.peekUndoId());

      onOpenChange(false);
    } finally {
      setApplying(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('autoPlan.title')}
        description={t('autoPlan.subtitle')}
        className="max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden"
      >
        <div
          className="thin-scrollbar flex-1 overflow-y-auto pr-1 space-y-5"
          data-testid="auto-plan-modal-body"
        >
          {/* 1. Escopo e Ritmo */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {t('autoPlan.scopeLabel')}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setScope('city')}
                  data-testid="auto-plan-scope-city"
                  disabled={!activeDestination}
                  className={cn(
                    'rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer disabled:opacity-50',
                    scope === 'city'
                      ? 'border-terracotta bg-terracotta/12 text-terracotta font-semibold'
                      : 'border-line bg-surface text-ink hover:bg-surface-muted',
                  )}
                >
                  <span className="block">{t('autoPlan.scopeCity')}</span>
                  {activeDestination && (
                    <span className="text-[11px] font-normal text-ink-muted">
                      {activeDestination.name} ({targetDaySlots.length}d)
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setScope('day')}
                  data-testid="auto-plan-scope-day"
                  className={cn(
                    'rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
                    scope === 'day'
                      ? 'border-terracotta bg-terracotta/12 text-terracotta font-semibold'
                      : 'border-line bg-surface text-ink hover:bg-surface-muted',
                  )}
                >
                  <span className="block">{t('autoPlan.scopeDay')}</span>
                  <span className="text-[11px] font-normal text-ink-muted">
                    {formatShortDate(selectedDate)}
                  </span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {t('autoPlan.paceLabel')}
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {PACE_OPTIONS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPace(p)}
                    data-testid={`auto-plan-pace-${p}`}
                    className={cn(
                      'rounded-xl border px-2.5 py-2 text-center text-xs font-medium transition-colors cursor-pointer',
                      pace === p
                        ? 'border-seagreen bg-seagreen-soft text-seagreen font-semibold'
                        : 'border-line bg-surface text-ink hover:bg-surface-muted',
                    )}
                  >
                    <span className="block">{t(`autoPlan.paces.${p}.label`)}</span>
                    <span className="text-[10px] font-normal text-ink-muted">
                      {t(`autoPlan.paces.${p}.hours`)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 2. Interesses do viajante */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {t('autoPlan.interestsLabel')}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {INTEREST_OPTIONS.map(({ id, icon: Icon }) => {
                const active = interests.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleInterest(id)}
                    data-testid={`auto-plan-interest-${id}`}
                    className={cn(
                      'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                      active
                        ? 'border-terracotta bg-terracotta text-white shadow-xs'
                        : 'border-line bg-surface text-ink hover:bg-surface-muted',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{t(`autoPlan.interests.${id}`)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Opções adicionais */}
          <div className="flex flex-wrap gap-4 rounded-xl border border-line bg-surface-muted/50 px-3.5 py-2.5 text-xs">
            {scope === 'city' && (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeIdeas}
                  onChange={(e) => setIncludeIdeas(e.target.checked)}
                  className="h-4 w-4 accent-terracotta"
                />
                <span className="text-ink">{t('autoPlan.includeIdeas')}</span>
              </label>
            )}
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={applySuggestedTimes}
                onChange={(e) => setApplySuggestedTimes(e.target.checked)}
                data-testid="auto-plan-fill-times-checkbox"
                className="h-4 w-4 accent-terracotta"
              />
              <span className="text-ink">{t('autoPlan.fillSuggestedTimes')}</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hasCar}
                onChange={(e) => setHasCar(e.target.checked)}
                data-testid="auto-plan-has-car-checkbox"
                className="h-4 w-4 accent-seagreen"
              />
              <span className="inline-flex items-center gap-1 text-ink">
                <Car className="h-3.5 w-3.5 text-seagreen" />
                {t('discover.profile.hasCar')}
              </span>
            </label>
          </div>

          {/* 4. Sugestões personalizadas (na cidade + bate-voltas panorâmicos próximos fora da cidade) */}
          {(suggestions.inCity.length > 0 || suggestions.nearbyDayTrips.length > 0) && (
            <div className="space-y-3 rounded-2xl border border-line bg-paper/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-terracotta" />
                  {t('autoPlan.suggestionsTitle')}
                </p>
                {selectedCatalogIds.size > 0 && (
                  <Badge variant="terracotta" className="text-[10px]">
                    {t('autoPlan.selectedCount', { count: selectedCatalogIds.size })}
                  </Badge>
                )}
              </div>

              {suggestions.inCity.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-ink-muted">
                    {t('autoPlan.inCitySuggestions', { city: activeDestination?.name ?? '' })}
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {suggestions.inCity.map((s) => {
                      const picked = selectedCatalogIds.has(s.place.wikidataId);
                      const score = s.scoreResult;
                      return (
                        <button
                          key={s.place.wikidataId}
                          type="button"
                          onClick={() => toggleCatalogSuggestion(s.place.wikidataId)}
                          data-testid={`auto-plan-suggestion-${s.place.wikidataId}`}
                          className={cn(
                            'flex items-center gap-2.5 rounded-xl border p-2 text-left transition-all cursor-pointer',
                            picked
                              ? 'border-terracotta bg-terracotta/10 ring-1 ring-terracotta/40'
                              : 'border-line bg-surface hover:border-line-strong',
                          )}
                        >
                          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-muted">
                            <PlacePhoto place={s.place} />
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <p className="text-xs font-semibold text-ink truncate">
                                {s.place.name}
                              </p>
                              {score && (
                                <Badge
                                  variant={
                                    score.tier === 'perfect'
                                      ? 'seagreen'
                                      : score.tier === 'caution'
                                        ? 'danger'
                                        : 'terracotta'
                                  }
                                  className="shrink-0 text-[10px] px-1.5 py-0"
                                >
                                  {score.total}/100
                                </Badge>
                              )}
                            </div>
                            <p className="text-[11px] text-ink-muted truncate">
                              {t(`discover.categories.${s.place.category}`)} ·{' '}
                              {formatDistance(s.distanceFromCityKm, distanceUnit)}
                              {s.place.logistics
                                ? ` · ${formatMinutesLabel(s.place.logistics.durationMinutes)}`
                                : ''}
                            </p>
                            {score && score.warnings.length > 0 && (
                              <p className="text-[10px] text-danger flex items-center gap-1 truncate">
                                <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                {score.warnings[0]}
                              </p>
                            )}
                          </div>
                          <span
                            className={cn(
                              'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
                              picked
                                ? 'border-terracotta bg-terracotta text-white'
                                : 'border-line text-ink-muted',
                            )}
                          >
                            {picked ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {suggestions.nearbyDayTrips.length > 0 && (
                <div
                  className={cn(
                    'space-y-1.5 rounded-xl p-2.5',
                    wantsNearbyHighlight
                      ? 'bg-seagreen-soft/60 border border-seagreen/30'
                      : 'bg-surface-muted/40',
                  )}
                  data-testid="auto-plan-nearby-daytrips"
                >
                  <p className="text-[11px] font-semibold text-ink flex items-center gap-1.5">
                    <Mountain className="h-3.5 w-3.5 text-seagreen" />
                    {t('autoPlan.nearbyDayTripsTitle', { city: activeDestination?.name ?? '' })}
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {suggestions.nearbyDayTrips.map((s) => {
                      const picked = selectedCatalogIds.has(s.place.wikidataId);
                      const score = s.scoreResult;
                      return (
                        <button
                          key={s.place.wikidataId}
                          type="button"
                          onClick={() => toggleCatalogSuggestion(s.place.wikidataId)}
                          data-testid={`auto-plan-nearby-${s.place.wikidataId}`}
                          className={cn(
                            'flex items-center gap-2.5 rounded-xl border p-2 text-left transition-all cursor-pointer',
                            picked
                              ? 'border-seagreen bg-seagreen/15 ring-1 ring-seagreen/40'
                              : 'border-line bg-surface hover:border-line-strong',
                          )}
                        >
                          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-muted">
                            <PlacePhoto place={s.place} />
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <p className="text-xs font-semibold text-ink truncate">
                                {s.place.name}
                              </p>
                              {score && (
                                <Badge
                                  variant={
                                    score.tier === 'perfect'
                                      ? 'seagreen'
                                      : score.tier === 'caution'
                                        ? 'danger'
                                        : 'terracotta'
                                  }
                                  className="shrink-0 text-[10px] px-1.5 py-0"
                                >
                                  {score.total}/100
                                </Badge>
                              )}
                            </div>
                            <p className="text-[11px] text-ink-muted truncate">
                              {s.place.city} · {formatDistance(s.distanceFromCityKm, distanceUnit)} · ~
                              {formatMinutesLabel(s.estimatedDriveMinutes)}
                            </p>
                            {score && score.warnings.length > 0 && (
                              <p className="text-[10px] text-danger flex items-center gap-1 truncate">
                                <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                {score.warnings[0]}
                              </p>
                            )}
                          </div>
                          <span
                            className={cn(
                              'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
                              picked
                                ? 'border-seagreen bg-seagreen text-white'
                                : 'border-line text-ink-muted',
                            )}
                          >
                            {picked ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 5. Prévia do plano calculado */}
          <div className="space-y-3" data-testid="auto-plan-preview">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-serif text-base font-bold text-ink flex items-center gap-1.5">
                <Route className="h-4 w-4 text-seagreen" />
                {t('autoPlan.previewTitle')}
              </h4>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {plan.savedKm > 0.1 && (
                  <Badge variant="seagreen">
                    {t('itinerary.optimizeModal.saved', {
                      distance: formatDistance(plan.savedKm, distanceUnit),
                    })}
                  </Badge>
                )}
                <Badge variant="default" className="tabular-nums">
                  {formatDistance(plan.plannedDistanceKm, distanceUnit)}
                </Badge>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <Button
                type="button"
                size="sm"
                variant="seagreen"
                disabled={allSuggestions.inCity.length === 0}
                onClick={handleFillDays}
                data-testid="auto-plan-fill-btn"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t(plan.days.length > 1 ? 'autoPlan.fillDays' : 'autoPlan.fillDay')}
              </Button>
              <p className="flex-1 basis-48 text-xs text-ink-muted" role="status">
                {fillMessage ?? t('autoPlan.fillHint')}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {plan.days.map((day) => {
                const comfortVariant =
                  day.comfortLevel === 'packed'
                    ? 'amber'
                    : day.comfortLevel === 'light'
                      ? 'default'
                      : 'seagreen';
                return (
                  <div
                    key={day.date}
                    data-testid={`auto-plan-day-${day.date}`}
                    className="rounded-2xl border border-line bg-surface p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-serif text-sm font-bold text-ink">
                          {formatWeekdayShort(day.date)}, {formatShortDate(day.date)}
                        </p>
                        <p
                          className="flex items-center gap-1.5 text-xs font-semibold tabular-nums text-ink"
                          data-testid={`auto-plan-load-${day.date}`}
                        >
                          <Clock className="h-3 w-3" />
                          {t('autoPlan.dayLoad', {
                            time: formatDayTotal(day.totalActiveMinutes),
                            budget: formatDayTotal(day.budgetMinutes),
                          })}
                        </p>
                        {day.stops.length > 0 && (
                          <p className="text-[11px] text-ink-muted tabular-nums">
                            {[
                              ['autoPlan.visitTime', day.totalVisitMinutes] as const,
                              ['autoPlan.travelTime', day.totalTravelMinutes] as const,
                              ['autoPlan.bufferTime', day.totalBufferMinutes] as const,
                            ]
                              .filter(([, minutes]) => minutes > 0)
                              .map(([key, minutes]) => t(key, { time: formatMinutesLabel(minutes) }))
                              .join(' + ')}
                          </p>
                        )}
                        {day.budgetMinutes < getDayBudgetMinutes(pace) && (
                          <p className="text-[11px] text-ink-muted">{t('autoPlan.shorterDay')}</p>
                        )}
                      </div>
                      <Badge variant={comfortVariant} className="text-[10px]">
                        {t(`autoPlan.comfort.${day.comfortLevel}`)}
                      </Badge>
                    </div>

                    {day.stops.length === 0 ? (
                      <p className="text-xs italic text-ink-muted py-2">
                        {t('autoPlan.freeDay')}
                      </p>
                    ) : (
                      <ol className="space-y-1.5">
                        {day.stops.map((st, idx) => (
                          <li key={st.id} className="space-y-0.5">
                            {idx > 0 && st.travelFromPrevMinutes > 0 && (
                              <div className="flex items-center gap-1 pl-5 text-[10px] text-ink-muted">
                                <Footprints className="h-2.5 w-2.5 text-seagreen" />
                                <span>
                                  {formatDistance(st.travelFromPrevKm, distanceUnit)} · ~
                                  {st.travelFromPrevMinutes} min
                                </span>
                              </div>
                            )}
                            {st.conflictsWithPrevious && (
                              <p className="flex items-center gap-1 pl-5 text-[10px] font-medium text-danger">
                                <AlertTriangle className="h-2.5 w-2.5" />
                                {t('autoPlan.timeConflict')}
                              </p>
                            )}
                            <div className="flex items-center justify-between gap-2 rounded-lg bg-paper/80 px-2.5 py-1.5 text-xs">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="tabular-nums text-[10px] font-bold text-terracotta">
                                  {idx + 1}.
                                </span>
                                <span className="truncate font-medium text-ink">
                                  {stopTitleMap.get(st.id) ?? st.id}
                                </span>
                                {st.interestMatch && (
                                  <Sparkles className="h-3 w-3 shrink-0 text-amber" />
                                )}
                              </div>
                              <span className="tabular-nums shrink-0 text-[10px] text-ink-muted">
                                {st.suggestedStartTime} ({st.durationMinutes}m)
                              </span>
                              {st.id.startsWith(CATALOG_PREFIX) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleCatalogSuggestion(st.id.slice(CATALOG_PREFIX.length))
                                  }
                                  aria-label={t('autoPlan.removeSuggestion', {
                                    name: stopTitleMap.get(st.id),
                                  })}
                                  data-testid="auto-plan-remove-suggestion"
                                  className="-my-1.5 -mr-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:text-danger cursor-pointer"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                );
              })}
            </div>

            {plan.overflowIds.length > 0 && (
              <div className="rounded-xl border border-amber/40 bg-amber-soft/60 px-3.5 py-2.5 text-xs text-ink">
                <p className="font-semibold flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-amber" />
                  {t('autoPlan.overflowTitle', { count: plan.overflowIds.length })}
                </p>
                <p className="mt-1 text-ink-muted">
                  {plan.overflowIds.map((id) => stopTitleMap.get(id) ?? id).join(' · ')}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Rodapé de confirmação */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 mt-2">
          <span className="text-[11px] text-ink-muted">{t('autoPlan.zeroTokensNote')}</span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              disabled={applying || (!plan.changed && selectedCatalogIds.size === 0 && !applySuggestedTimes)}
              onClick={() => void handleApplyPlan()}
              data-testid="auto-plan-apply-btn"
            >
              <Wand2 className="h-4 w-4" />
              {t('autoPlan.applyBtn')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
