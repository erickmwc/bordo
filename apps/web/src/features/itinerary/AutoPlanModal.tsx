import {
  AlertTriangle,
  Bus,
  Check,
  Clock,
  Footprints,
  MapPin,
  Mountain,
  Plus,
  Route,
  Sparkles,
  SlidersHorizontal,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  autoPlanItinerary,
  classifyPlaceThemes,
  findInterestSuggestionsForCity,
  formatDistance,
  formatShortDate,
  formatWeekdayShort,
  getTripDates,
  haversineKm,
  isHiddenGem,
  isSamePlace,
  matchesPreferences,
  orderKeysBetween,
  planValueForSuggestion,
  preferencesToScoringProfile,
  scorePlaceForTraveler,
  themesToInterests,
  sortByOrderKey,
  type CatalogPlaceCandidate,
  type Destination,
  type DistanceUnit,
  type ItineraryItem,
  type Place,
  type PlannerDaySlot,
  type PlannerFillCandidate,
  type PlannerStopInput,
  type RankedPlaceSuggestion,
  type Reservation,
  type TripPace,
} from '@bordo/core';
import { showToast } from '@/components/feedback/feedback';
import { PlacePhoto } from '@/components/signature/PlacePhoto';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { db } from '@/db/database';
import { commitOperations, undoManager, type Operation } from '@/db/mutations';
import { loadAllRecommendations } from '@/features/discover/catalog';
import { placeForCandidate, toCatalogCandidates } from '@/features/discover/catalogCandidates';
import { PreferencesPanel, PreferencesSummary } from '@/features/preferences/PreferencesPanel';
import { useTravelerPreferences } from '@/features/preferences/preferencesStore';
import { cn } from '@/lib/utils';

const CATALOG_PREFIX = 'catalog:';
/** O que a pessoa já guardou passa na frente de uma sugestão nova parecida */
const IDEA_BONUS = 15;
/** Joias pedidas pela pessoa passam na frente dos lugares comuns */
const GEM_BONUS = 25;
/** Nota de uma ideia que não está no guia (lugar criado à mão) */
const UNRATED_IDEA_VALUE = 60;
/** Sugestões automáticas ficam perto da base; bate-volta longo só entra se a pessoa escolher */
const AUTO_FILL_MAX_KM = 25;
/** Até onde um lugar ainda pertence a esta cidade-base (bate-volta) */
const REACH_KM = 130;
const SUGGESTIONS_SHOWN = 6;
/** Quem viaja com mais calma caminha menos entre uma parada e outra */
const EASY_WALK_KM = 1.1;
/** Trecho entre paradas a partir do qual vale oferecer para refazer o dia */
const FAR_APART_KM = 2.5;

const PACE_OPTIONS: TripPace[] = ['relaxed', 'balanced', 'intense'];

function formatMinutesLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

function itemTypeFor(category: CatalogPlaceCandidate['category']): ItineraryItem['type'] {
  return category === 'restaurant' || category === 'cafe' ? 'meal' : 'visit';
}

/** Um lugar do guia que a pessoa pode garantir no plano com um toque. */
function SuggestionCard({
  suggestion,
  picked,
  detail,
  testId,
  onToggle,
}: {
  suggestion: RankedPlaceSuggestion;
  picked: boolean;
  detail: string;
  testId: string;
  onToggle: () => void;
}) {
  const { place, scoreResult: score } = suggestion;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={picked}
      data-testid={testId}
      className={cn(
        'flex items-center gap-2.5 rounded-xl border p-2 text-left transition-all cursor-pointer',
        picked
          ? 'border-terracotta bg-terracotta/10 ring-1 ring-terracotta/40'
          : 'border-line bg-surface hover:border-line-strong',
      )}
    >
      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-muted">
        <PlacePhoto place={place} />
      </div>
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center gap-1.5">
          <p className="text-xs font-semibold text-ink truncate">{place.name}</p>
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
        <p className="text-[11px] text-ink-muted truncate">{detail}</p>
        {score?.warnings[0] && (
          <p className="text-[10px] text-danger flex items-center gap-1 truncate">
            <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
            {score.warnings[0]}
          </p>
        )}
      </div>
      <span
        className={cn(
          'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
          picked ? 'border-terracotta bg-terracotta text-white' : 'border-line text-ink-muted',
        )}
      >
        {picked ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
      </span>
    </button>
  );
}

function catalogStop(
  rec: CatalogPlaceCandidate,
  cityCenter: { lat: number; lng: number } | null,
): PlannerStopInput {
  const km = cityCenter ? haversineKm(cityCenter, rec) : 0;
  return {
    id: `${CATALOG_PREFIX}${rec.wikidataId}`,
    title: rec.name,
    type: itemTypeFor(rec.category),
    category: rec.category,
    date: null,
    startTime: null,
    durationMinutes: rec.logistics?.durationMinutes ?? (km >= 8 ? 150 : null),
    bestTimeOfDay: rec.logistics?.bestTimeOfDay ?? null,
    coordinates: { lat: rec.lat, lng: rec.lng },
    distanceFromCityKm: km,
  };
}

export function AutoPlanModal({
  open,
  onOpenChange,
  tripId,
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
  selectedDate: string;
  activeDestination: Destination | null;
  allItems: ItineraryItem[];
  placesMap: Map<string, Place>;
  reservations: Reservation[];
  distanceUnit: DistanceUnit;
}) {
  const { t } = useTranslation();

  const [scope, setScope] = useState<'city' | 'day'>('day');
  const [pace, setPace] = useState<TripPace>('balanced');
  const { prefs, ready: prefsReady, update: updatePrefs } = useTravelerPreferences(tripId);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [fillFreeTime, setFillFreeTime] = useState(true);
  const [includeIdeas, setIncludeIdeas] = useState(true);
  const [applySuggestedTimes, setApplySuggestedTimes] = useState(false);
  const [selectedCatalogIds, setSelectedCatalogIds] = useState<Set<string>>(new Set());
  /** Desmonta os dias escolhidos (menos o que tem horário) e escolhe tudo de novo */
  const [startOver, setStartOver] = useState(false);
  /** Sugestões automáticas recusadas: o planejador põe a próxima melhor no lugar */
  const [rejectedIds, setRejectedIds] = useState<Set<string>>(new Set());
  const [catalogPlaces, setCatalogPlaces] = useState<CatalogPlaceCandidate[] | null>(null);
  const [applying, setApplying] = useState(false);

  // Carregar catálogo offline de recomendações ao abrir o modal
  useEffect(() => {
    if (!open) return;
    setSelectedCatalogIds(new Set());
    setRejectedIds(new Set());
    setStartOver(false);
    setScope('day');
    setPrefsOpen(false);
    let active = true;
    void loadAllRecommendations()
      .catch(() => [])
      .then((catalogs) => {
        if (active) setCatalogPlaces(toCatalogCandidates(catalogs));
      });
    return () => {
      active = false;
    };
  }, [open]);

  const toggleCatalogSuggestion = (wikidataId: string) => {
    setSelectedCatalogIds((prev) => {
      const next = new Set(prev);
      if (next.has(wikidataId)) next.delete(wikidataId);
      else next.add(wikidataId);
      return next;
    });
  };

  // Dias da cidade, sem o da partida (que já é da próxima cidade)
  const cityDates = useMemo(() => {
    if (!activeDestination) return [];
    const dates = getTripDates(activeDestination.arrivalDate, activeDestination.departureDate);
    return dates.length > 1 ? dates.slice(0, -1) : dates;
  }, [activeDestination]);

  // Dias alvo conforme escopo (dia atual vs. todos os dias da cidade ativa)
  const targetDaySlots = useMemo<PlannerDaySlot[]>(() => {
    const lodgings = reservations.filter((r) => r.type === 'lodging');
    const transports = reservations.filter(
      (r) => r.type === 'flight' || r.type === 'train' || r.type === 'bus',
    );

    const findLodgingCoords = (date: string) => {
      const lodg =
        lodgings.find((r) => r.startAt.slice(0, 10) <= date && r.endAt.slice(0, 10) > date) ??
        lodgings.find((r) => r.startAt.slice(0, 10) <= date && r.endAt.slice(0, 10) >= date);
      if (lodg?.destinationLat != null && lodg?.destinationLng != null) {
        return { lat: lodg.destinationLat, lng: lodg.destinationLng };
      }
      return null;
    };

    if (scope === 'day' || !activeDestination) {
      const hasTransport = transports.some((tr) => tr.startAt.slice(0, 10) === selectedDate);
      return [
        {
          date: selectedDate,
          capacityFactor: hasTransport ? 0.7 : 1,
          lodgingCoordinates: findLodgingCoords(selectedDate),
        },
      ];
    }

    return cityDates.map((d, idx) => {
      const isArrival = idx === 0 && cityDates.length > 1;
      const hasTransport = transports.some((tr) => tr.startAt.slice(0, 10) === d);
      const capacityFactor = hasTransport ? 0.65 : isArrival ? 0.75 : 1;
      return {
        date: d,
        capacityFactor,
        lodgingCoordinates: findLodgingCoords(d),
      };
    });
  }, [scope, activeDestination, cityDates, selectedDate, reservations]);

  const targetDateSet = useMemo(
    () => new Set(targetDaySlots.map((d) => d.date)),
    [targetDaySlots],
  );

  // Lugares que já estão na viagem (roteiro ou ideias): nunca são sugeridos de novo
  const alreadyInTrip = useMemo(() => {
    const places = allItems.flatMap((item) => {
      const place = item.placeId ? placesMap.get(item.placeId) : undefined;
      return place ? [place] : [];
    });
    const ids = new Set(places.map((p) => p.wikidataId).filter(Boolean));
    return (candidate: CatalogPlaceCandidate) =>
      ids.has(candidate.wikidataId) ||
      // Os do guia já se reconhecem pelo código; nome e posição valem para os cadastrados à mão
      places.some((p) =>
        p.wikidataId ? haversineKm(p, candidate) < 0.03 : isSamePlace(p, candidate),
      );
  }, [allItems, placesMap]);

  const tripMonth = useMemo(() => {
    const raw = Number((selectedDate || '').slice(5, 7));
    return raw >= 1 && raw <= 12 ? raw : null;
  }, [selectedDate]);

  const scoringProfile = useMemo(
    () => preferencesToScoringProfile(prefs, tripMonth),
    [prefs, tripMonth],
  );

  const interests = useMemo(() => themesToInterests(prefs.liked), [prefs.liked]);

  const catalogById = useMemo(
    () => new Map((catalogPlaces ?? []).map((place) => [place.wikidataId, place])),
    [catalogPlaces],
  );

  // Joias são poucas: com elas marcadas o plano as põe na frente, sem deixar o dia vazio
  const wantsGems = prefs.popularity === 'hidden_gems';
  const planPrefs = useMemo(
    () => (wantsGems ? { ...prefs, popularity: 'any' as const } : prefs),
    [prefs, wantsGems],
  );

  // Lugares do guia que passam nos filtros da pessoa, do melhor para o pior
  const suggestions = useMemo(() => {
    if (!activeDestination || !catalogPlaces) return { inCity: [], nearbyDayTrips: [] };
    return findInterestSuggestionsForCity({
      cityCenter: { lat: activeDestination.lat, lng: activeDestination.lng },
      catalog: catalogPlaces.filter(
        (place) =>
          // O dia precisa de almoço mesmo quando os temas marcados são outros
          matchesPreferences(
            place,
            place.category === 'restaurant' ? { ...planPrefs, liked: [] } : planPrefs,
            tripMonth,
          ) && !alreadyInTrip(place),
      ),
      interests,
      scoringProfile,
      // Sem corte: restaurantes e vizinhos de bairros afastados têm nota menor, mas completam o dia
      maxInCity: Infinity,
      maxNearbyDayTrips: 40,
      nearbyMaxKm: REACH_KM,
    });
  }, [activeDestination, catalogPlaces, planPrefs, tripMonth, alreadyInTrip, interests, scoringProfile]);

  const cityCenter = useMemo(
    () =>
      activeDestination ? { lat: activeDestination.lat, lng: activeDestination.lng } : null,
    [activeDestination],
  );

  // Paradas que "refazer do zero" solta: as sem horário, ainda não feitas, com lugar no mapa
  const releasableIds = useMemo(
    () =>
      new Set(
        allItems
          .filter((item) => {
            const place = item.placeId ? placesMap.get(item.placeId) : undefined;
            return (
              item.date !== null &&
              targetDateSet.has(item.date) &&
              !item.startTime &&
              item.status !== 'done' &&
              place !== undefined &&
              cityCenter !== null &&
              haversineKm(cityCenter, place) <= REACH_KM &&
              ['visit', 'meal', 'activity'].includes(item.type)
            );
          })
          .map((item) => item.id),
      ),
    [allItems, placesMap, targetDateSet, cityCenter],
  );
  const releasedIds = useMemo(
    () => (startOver ? releasableIds : new Set<string>()),
    [startOver, releasableIds],
  );

  // Paradas obrigatórias: o que já está nos dias escolhidos + o que a pessoa marcou à mão
  const plannerStops = useMemo<PlannerStopInput[]>(() => {
    const planned = sortByOrderKey(
      allItems.filter(
        (item) =>
          item.date !== null && targetDateSet.has(item.date) && !releasedIds.has(item.id),
      ),
    ).map((item): PlannerStopInput => {
      const place = item.placeId ? placesMap.get(item.placeId) ?? null : null;
      return {
        id: item.id,
        title: item.title,
        type: item.type,
        category: place?.category ?? null,
        date: item.date,
        startTime: item.startTime,
        durationMinutes: item.durationMinutes,
        coordinates: place ? { lat: place.lat, lng: place.lng } : null,
        distanceFromCityKm: place && cityCenter ? haversineKm(cityCenter, place) : 0,
      };
    });
    const picked = [...selectedCatalogIds].flatMap((id): PlannerStopInput[] => {
      const rec = catalogById.get(id);
      return rec ? [{ ...catalogStop(rec, cityCenter), pinned: true }] : [];
    });
    return [...planned, ...picked];
  }, [allItems, placesMap, targetDateSet, releasedIds, cityCenter, selectedCatalogIds, catalogById]);

  // O que pode completar o tempo livre: ideias guardadas primeiro, depois o guia offline
  const fillCandidates = useMemo<PlannerFillCandidate[]>(() => {
    const list: PlannerFillCandidate[] = [];
    if (cityCenter) {
      for (const item of allItems) {
        const place = item.placeId ? placesMap.get(item.placeId) : undefined;
        const released = releasedIds.has(item.id);
        const isIdea = includeIdeas && item.date === null;
        if (!place || (!released && !isIdea) || rejectedIds.has(item.id)) continue;
        const km = haversineKm(cityCenter, place);
        if (km > REACH_KM) continue;
        const rec = place.wikidataId ? catalogById.get(place.wikidataId) : undefined;
        const value = rec
          ? planValueForSuggestion({
              place: rec,
              interestScore: scorePlaceForTraveler(
                { ...rec, isOutsideBaseCity: km >= 8, distanceFromBaseKm: km },
                scoringProfile,
              ).total,
            })
          : UNRATED_IDEA_VALUE;
        list.push({
          id: item.id,
          title: item.title,
          type: item.type,
          category: place.category,
          date: null,
          startTime: null,
          durationMinutes: item.durationMinutes ?? rec?.logistics?.durationMinutes ?? null,
          coordinates: { lat: place.lat, lng: place.lng },
          distanceFromCityKm: km,
          bestTimeOfDay: rec?.logistics?.bestTimeOfDay ?? null,
          value: value + (released ? 0 : IDEA_BONUS),
          theme: rec ? classifyPlaceThemes(rec)[0] ?? null : null,
          openingPattern: place.openingHours ?? rec?.logistics?.openingPattern ?? null,
        });
      }
    }
    if (fillFreeTime) {
      for (const entry of [...suggestions.inCity, ...suggestions.nearbyDayTrips]) {
        const rec = entry.place;
        if (
          entry.distanceFromCityKm > AUTO_FILL_MAX_KM ||
          selectedCatalogIds.has(rec.wikidataId) ||
          rejectedIds.has(`${CATALOG_PREFIX}${rec.wikidataId}`)
        ) {
          continue;
        }
        list.push({
          ...catalogStop(rec, cityCenter),
          value: planValueForSuggestion(entry) + (wantsGems && isHiddenGem(rec) ? GEM_BONUS : 0),
          theme: classifyPlaceThemes(rec)[0] ?? null,
          openingPattern: rec.logistics?.openingPattern ?? null,
        });
      }
    }
    return list;
  }, [
    includeIdeas,
    fillFreeTime,
    allItems,
    placesMap,
    cityCenter,
    rejectedIds,
    catalogById,
    scoringProfile,
    suggestions,
    selectedCatalogIds,
    wantsGems,
    releasedIds,
  ]);

  const stopTitleMap = useMemo(
    () =>
      new Map(
        [...allItems, ...plannerStops, ...fillCandidates].map((s) => [s.id, s.title] as const),
      ),
    [allItems, plannerStops, fillCandidates],
  );

  const easyWalk = prefs.party === 'seniors' || prefs.effort === 'easy';

  // Rodar o Autoplanejador em tempo real (instantâneo, 0 tokens!)
  const plan = useMemo(
    () =>
      autoPlanItinerary({
        days: targetDaySlots,
        stops: plannerStops,
        pace,
        interests,
        fillCandidates,
        maxWalkKm: easyWalk ? EASY_WALK_KM : undefined,
      }),
    [targetDaySlots, plannerStops, pace, interests, fillCandidates, easyWalk],
  );
  /** Só o que é novo no dia: parada solta que voltou não conta */
  const filledIds = useMemo(
    () => new Set(plan.filledIds.filter((id) => !releasedIds.has(id))),
    [plan.filledIds, releasedIds],
  );
  /** Paradas soltas que o novo plano não aproveitou: vão para o Banco de Ideias */
  const droppedIds = useMemo(() => {
    const kept = new Set(plan.days.flatMap((day) => day.stops.map((st) => st.id)));
    return [...releasedIds].filter((id) => !kept.has(id));
  }, [plan.days, releasedIds]);
  const leftoverIds = [...plan.overflowIds, ...droppedIds];
  const farApart =
    !startOver &&
    releasableIds.size > 0 &&
    // Só entre paradas: hotel longe não se resolve trocando os lugares
    plan.days.some((day) => day.stops.some((st, i) => i > 0 && st.travelFromPrevKm > FAR_APART_KM));

  /** Quantos lugares entram no roteiro ao aplicar (sugestões, ideias e escolhas à mão) */
  const addedCount = plan.days
    .flatMap((day) => day.stops)
    .filter((st) => filledIds.has(st.id) || st.id.startsWith(CATALOG_PREFIX)).length;
  const loading = catalogPlaces === null || !prefsReady;
  const canApply =
    !loading &&
    (plan.changed ||
      droppedIds.length > 0 ||
      selectedCatalogIds.size > 0 ||
      (applySuggestedTimes && plan.days.some((day) => day.stops.length > 0)));
  const hasGuide =
    Boolean(activeDestination) &&
    (catalogPlaces ?? []).some((p) => cityCenter && haversineKm(cityCenter, p) <= REACH_KM);
  const hasSuggestions = suggestions.inCity.length + suggestions.nearbyDayTrips.length > 0;

  // Fora da lista: o que o plano já usa sozinho. Escolhidos à mão ficam, para poder desmarcar.
  const notAutoUsed = (s: RankedPlaceSuggestion) =>
    !filledIds.has(`${CATALOG_PREFIX}${s.place.wikidataId}`);
  const shownInCity = suggestions.inCity.filter(notAutoUsed).slice(0, SUGGESTIONS_SHOWN);
  const shownDayTrips = suggestions.nearbyDayTrips.filter(notAutoUsed).slice(0, SUGGESTIONS_SHOWN);

  const rejectSuggestion = (id: string) => {
    if (id.startsWith(CATALOG_PREFIX)) {
      const wikidataId = id.slice(CATALOG_PREFIX.length);
      setSelectedCatalogIds((prev) => new Set([...prev].filter((entry) => entry !== wikidataId)));
    }
    setRejectedIds((prev) => new Set(prev).add(id));
  };

  const handleApplyPlan = async () => {
    setApplying(true);
    try {
      const operations: Operation[] = [];

      // 1. Lugares novos do guia, com a parada correspondente
      const createFromCatalog = async (
        stopId: string,
        slot: Pick<ItineraryItem, 'date' | 'orderKey' | 'startTime' | 'durationMinutes'>,
      ) => {
        const rec = catalogById.get(stopId.slice(CATALOG_PREFIX.length));
        if (!rec) return;
        const place = await placeForCandidate(db, rec);
        operations.push(...place.operations, {
          kind: 'create',
          table: 'itinerary_items',
          data: {
            ...slot,
            tripId,
            type: itemTypeFor(rec.category),
            placeId: place.placeId,
            title: rec.name,
            cost: null,
            currency: null,
            notes: [
              rec.summary,
              rec.practicalTips ? t('autoPlan.tip', { tip: rec.practicalTips }) : null,
            ]
              .filter(Boolean)
              .join('\n\n'),
            links: rec.wikipediaUrl ? [{ label: 'Wikipedia', url: rec.wikipediaUrl }] : [],
            attachmentIds: [],
            status: 'planned',
          },
        });
      };

      for (const day of plan.days) {
        const keys = orderKeysBetween(null, null, Math.max(1, day.stops.length));
        for (const [idx, st] of day.stops.entries()) {
          if (!st.id.startsWith(CATALOG_PREFIX)) continue;
          await createFromCatalog(st.id, {
            date: day.date,
            orderKey: keys[idx]!,
            startTime: applySuggestedTimes ? st.suggestedStartTime : null,
            durationMinutes: st.durationMinutes,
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
      const overflowIds = leftoverIds;
      const lastIdeaKey = sortByOrderKey(
        allItems.filter((i) => i.date === null && !overflowIds.includes(i.id)),
      ).at(-1)?.orderKey;
      const overflowKeys = orderKeysBetween(lastIdeaKey ?? null, null, overflowIds.length);
      for (const [idx, id] of overflowIds.entries()) {
        const orderKey = overflowKeys[idx]!;
        if (id.startsWith(CATALOG_PREFIX)) {
          await createFromCatalog(id, {
            date: null,
            orderKey,
            startTime: null,
            durationMinutes: null,
          });
        } else {
          updateItem(id, { date: null, orderKey });
        }
      }

      // Uma única ação, para um só "Desfazer" devolver o roteiro como estava
      await commitOperations(operations, {
        recordUndo: true,
        undoLabel: 'auto_plan_itinerary',
      });
      showToast(
        addedCount > 0 ? t('autoPlan.appliedAdded', { count: addedCount }) : t('autoPlan.applied'),
        undoManager.peekUndoId(),
      );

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
          className="thin-scrollbar flex-1 overflow-y-auto overflow-x-hidden pr-1 space-y-5"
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
                      {activeDestination.name} ({cityDates.length}d)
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

          {/* 2. Gosto e limites de quem viaja (os mesmos do Descobrir) */}
          <div className="space-y-2.5 rounded-xl border border-line bg-surface-muted/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <PreferencesSummary prefs={prefs} />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                aria-expanded={prefsOpen}
                onClick={() => setPrefsOpen((prev) => !prev)}
                data-testid="auto-plan-preferences-toggle"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {t(prefsOpen ? 'preferences.close' : 'preferences.open')}
              </Button>
            </div>
            {prefsOpen && <PreferencesPanel prefs={prefs} onUpdate={updatePrefs} />}
          </div>

          {/* 3. De onde vêm as paradas */}
          <div className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
            {(
              [
                ...(releasableIds.size > 0
                  ? ([
                      ['startOver', startOver, setStartOver, 'auto-plan-start-over-checkbox'],
                    ] as const)
                  : []),
                ['fillFreeTime', fillFreeTime, setFillFreeTime, 'auto-plan-fill-free-checkbox'],
                ['includeIdeas', includeIdeas, setIncludeIdeas, 'auto-plan-ideas-checkbox'],
                [
                  'fillSuggestedTimes',
                  applySuggestedTimes,
                  setApplySuggestedTimes,
                  'auto-plan-fill-times-checkbox',
                ],
              ] as const
            ).map(([key, checked, setChecked, testId]) => (
              <label key={key} className="inline-flex min-h-9 items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                  data-testid={testId}
                  className="h-4 w-4 shrink-0 accent-terracotta"
                />
                <span className="text-ink">{t(`autoPlan.${key}`)}</span>
              </label>
            ))}
          </div>

          {/* 4. Prévia do plano calculado */}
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

            {!loading && fillFreeTime && (!hasGuide || !hasSuggestions) && (
              <p
                className="rounded-xl border border-amber/40 bg-amber-soft/60 px-3.5 py-2.5 text-xs text-ink"
                data-testid="auto-plan-guide-notice"
              >
                {t(hasGuide ? 'autoPlan.noMatches' : 'autoPlan.noCatalog')}
              </p>
            )}
            {farApart && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber/40 bg-amber-soft/60 px-3.5 py-2.5 text-xs text-ink"
                data-testid="auto-plan-far-notice"
              >
                <span className="min-w-0 flex-1 basis-48">{t('autoPlan.farApart')}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setStartOver(true)}
                  data-testid="auto-plan-start-over-btn"
                >
                  {t('autoPlan.startOverBtn')}
                </Button>
              </div>
            )}
            {rejectedIds.size > 0 && (
              <p className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                {t('autoPlan.swapped', { count: rejectedIds.size })}
                <button
                  type="button"
                  onClick={() => setRejectedIds(new Set())}
                  className="min-h-9 font-semibold text-terracotta underline underline-offset-2 cursor-pointer"
                >
                  {t('autoPlan.restoreSwapped')}
                </button>
              </p>
            )}

            <div className={cn('grid grid-cols-1 gap-3', plan.days.length > 1 && 'sm:grid-cols-2')}>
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
                        <p className="text-[11px] text-ink-muted tabular-nums flex flex-wrap items-center gap-1">
                          <Clock className="h-3 w-3" />
                          <strong data-testid={`auto-plan-load-${day.date}`}>
                            {t('autoPlan.dayLoad', {
                              used: formatMinutesLabel(day.totalActiveMinutes),
                              budget: formatMinutesLabel(day.budgetMinutes),
                            })}
                          </strong>
                          {' · '}
                          {t('autoPlan.visitTime', {
                            time: formatMinutesLabel(day.totalVisitMinutes),
                          })}
                          {day.totalTravelMinutes > 0 &&
                            ` + ${t('autoPlan.travelTime', {
                              time: formatMinutesLabel(day.totalTravelMinutes),
                            })}`}
                        </p>
                      </div>
                      <Badge variant={comfortVariant} className="text-[10px]">
                        {t(`autoPlan.comfort.${day.comfortLevel}`)}
                      </Badge>
                    </div>

                    {day.stops.length === 0 ? (
                      <p className="text-xs italic text-ink-muted py-2">
                        {t(loading ? 'autoPlan.loading' : 'autoPlan.freeDay')}
                      </p>
                    ) : (
                      <ol className="space-y-1.5">
                        {day.stops.map((st, idx) => (
                          <li key={st.id} className="space-y-0.5">
                            {idx > 0 && st.travelFromPrevMinutes > 0 && (
                              <div className="flex items-center gap-1 pl-5 text-[10px] text-ink-muted">
                                {st.travelMode === 'walk' ? (
                                  <Footprints className="h-2.5 w-2.5 text-seagreen" />
                                ) : (
                                  <Bus className="h-2.5 w-2.5 text-terracotta" />
                                )}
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
                                {(filledIds.has(st.id) || st.id.startsWith(CATALOG_PREFIX)) && (
                                  <Badge
                                    variant={
                                      st.id.startsWith(CATALOG_PREFIX) ? 'seagreen' : 'amber'
                                    }
                                    className="shrink-0 px-1.5 py-0 text-[10px]"
                                  >
                                    {t(
                                      st.id.startsWith(CATALOG_PREFIX)
                                        ? 'autoPlan.newBadge'
                                        : 'autoPlan.ideaBadge',
                                    )}
                                  </Badge>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <span className="tabular-nums text-[10px] text-ink-muted">
                                  {st.suggestedStartTime} ({formatMinutesLabel(st.durationMinutes)})
                                </span>
                                {(filledIds.has(st.id) || st.id.startsWith(CATALOG_PREFIX)) && (
                                  <button
                                    type="button"
                                    onClick={() => rejectSuggestion(st.id)}
                                    aria-label={t('autoPlan.swap', {
                                      title: stopTitleMap.get(st.id) ?? '',
                                    })}
                                    title={t('autoPlan.swap', {
                                      title: stopTitleMap.get(st.id) ?? '',
                                    })}
                                    data-testid="auto-plan-swap-btn"
                                    className="-my-1 -mr-1.5 inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                );
              })}
            </div>

            {leftoverIds.length > 0 && (
              <div className="rounded-xl border border-amber/40 bg-amber-soft/60 px-3.5 py-2.5 text-xs text-ink">
                <p className="font-semibold flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-amber" />
                  {t('autoPlan.overflowTitle', { count: leftoverIds.length })}
                </p>
                <p className="mt-1 text-ink-muted">
                  {leftoverIds.map((id) => stopTitleMap.get(id) ?? id).join(' · ')}
                </p>
              </div>
            )}
          </div>

          {/* 5. Garantir um lugar específico */}
          {hasSuggestions && (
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

              {shownInCity.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-ink-muted">
                    {t('autoPlan.inCitySuggestions', { city: activeDestination?.name ?? '' })}
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {shownInCity.map((s) => (
                      <SuggestionCard
                        key={s.place.wikidataId}
                        suggestion={s}
                        picked={selectedCatalogIds.has(s.place.wikidataId)}
                        testId={`auto-plan-suggestion-${s.place.wikidataId}`}
                        onToggle={() => toggleCatalogSuggestion(s.place.wikidataId)}
                        detail={[
                          t(`discover.categories.${s.place.category}`),
                          formatDistance(s.distanceFromCityKm, distanceUnit),
                          s.place.logistics &&
                            formatMinutesLabel(s.place.logistics.durationMinutes),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      />
                    ))}
                  </div>
                </div>
              )}

              {shownDayTrips.length > 0 && (
                <div
                  className="space-y-1.5 rounded-xl bg-surface-muted/40 p-2.5"
                  data-testid="auto-plan-nearby-daytrips"
                >
                  <p className="text-[11px] font-semibold text-ink flex items-center gap-1.5">
                    <Mountain className="h-3.5 w-3.5 text-seagreen" />
                    {t('autoPlan.nearbyDayTripsTitle', { city: activeDestination?.name ?? '' })}
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {shownDayTrips.map((s) => (
                      <SuggestionCard
                        key={s.place.wikidataId}
                        suggestion={s}
                        picked={selectedCatalogIds.has(s.place.wikidataId)}
                        testId={`auto-plan-nearby-${s.place.wikidataId}`}
                        onToggle={() => toggleCatalogSuggestion(s.place.wikidataId)}
                        detail={`${s.place.city} · ${formatDistance(s.distanceFromCityKm, distanceUnit)} · ~${formatMinutesLabel(s.estimatedDriveMinutes)}`}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Rodapé de confirmação */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 mt-2">
          <span className="hidden text-[11px] text-ink-muted sm:inline">
            {t('autoPlan.zeroTokensNote')}
          </span>
          {!loading && !canApply && (
            <p className="w-full text-xs text-ink-muted" data-testid="auto-plan-nothing">
              {t('autoPlan.nothingToApply')}
            </p>
          )}
          <div className="ml-auto flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              disabled={applying || !canApply}
              onClick={() => void handleApplyPlan()}
              data-testid="auto-plan-apply-btn"
            >
              <Wand2 className="h-4 w-4" />
              {addedCount > 0
                ? t('autoPlan.applyWithCount', { count: addedCount })
                : t('autoPlan.applyBtn')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
