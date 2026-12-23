import {
  AlertTriangle,
  ArrowRight,
  Check,
  CloudRain,
  Lock,
  Plus,
  ShieldCheck,
  Sparkles,
  Umbrella,
  Unlock,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  buildRainyDayPlan,
  formatShortDate,
  getTripDates,
  normalizeToPlaceCategory,
  orderKeyBetween,
  type CatalogPlaceCandidate,
  type Coordinates,
  type Destination,
  type ItineraryItem,
  type Place,
  type RainWindow,
  type RainyDaySlot,
  type RainyStopInput,
  type Reservation,
} from '@bordo/core';
import { PlacePhoto } from '@/components/signature/PlacePhoto';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { db } from '@/db/database';
import { batchUpdateRecords, createRecord } from '@/db/mutations';
import { loadDownloadedRecommendations } from '@/features/discover/catalog';
import { cn } from '@/lib/utils';
import { saveRainyPlanBSnapshot, type RainyPlanBSnapshot } from './rainyPlanStore';

const RAIN_WINDOWS: RainWindow[] = ['now', 'afternoon', 'full_day'];

export function RainyDayModal({
  open,
  onOpenChange,
  tripId,
  rainyDate,
  defaultWindow = 'full_day',
  activeDestination,
  allItems,
  placesMap,
  reservations,
  anchorCoordinates = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  rainyDate: string;
  defaultWindow?: RainWindow;
  activeDestination: Destination | null;
  allItems: ItineraryItem[];
  placesMap: Map<string, Place>;
  reservations: Reservation[];
  anchorCoordinates?: Coordinates | null;
}) {
  const { t } = useTranslation();

  const [windowMode, setWindowMode] = useState<RainWindow>(defaultWindow);
  const [userLockedIds, setUserLockedIds] = useState<Set<string>>(new Set());
  const [declinedMoveIds, setDeclinedMoveIds] = useState<Set<string>>(new Set());
  const [selectedSuggestionIds, setSelectedSuggestionIds] = useState<Set<string>>(new Set());
  const [catalogPlaces, setCatalogPlaces] = useState<CatalogPlaceCandidate[]>([]);
  const [applying, setApplying] = useState(false);

  // Carregar pacotes já baixados no aparelho (100% offline e instantâneo!)
  useEffect(() => {
    if (!open) return;
    setWindowMode(defaultWindow);
    setUserLockedIds(new Set());
    setDeclinedMoveIds(new Set());
    setSelectedSuggestionIds(new Set());

    let active = true;
    void (async () => {
      const catalogs = await loadDownloadedRecommendations();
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
        })),
      );
      setCatalogPlaces(merged);
    })();
    return () => {
      active = false;
    };
  }, [open, defaultWindow]);

  const catalogByWikidata = useMemo(
    () => new Map(catalogPlaces.map((c) => [c.wikidataId, c])),
    [catalogPlaces],
  );

  const cityDays = useMemo<RainyDaySlot[]>(() => {
    if (!activeDestination) return [{ date: rainyDate, budgetMinutes: 450 }];
    const dates = getTripDates(activeDestination.arrivalDate, activeDestination.departureDate);
    const effective = dates.length > 1 ? dates.slice(0, dates.length - 1) : dates;
    const unique = Array.from(new Set([rainyDate, ...effective])).sort();
    return unique.map((d) => ({ date: d, budgetMinutes: 450 }));
  }, [activeDestination, rainyDate]);

  const cityDateSet = useMemo(() => new Set(cityDays.map((d) => d.date)), [cityDays]);

  const reservationDates = useMemo(() => {
    const set = new Set<string>();
    for (const r of reservations) {
      if (r.type === 'flight' || r.type === 'train' || r.type === 'bus' || r.type === 'event') {
        const day = r.startAt.slice(0, 10);
        if (r.provider) set.add(`${day}:${r.provider.toLowerCase()}`);
        if (r.destinationName) set.add(`${day}:${r.destinationName.toLowerCase()}`);
      }
    }
    return set;
  }, [reservations]);

  const allCityStops = useMemo<RainyStopInput[]>(() => {
    const list: RainyStopInput[] = [];
    for (const item of allItems) {
      if (!item.date || !cityDateSet.has(item.date)) continue;
      const place = item.placeId ? placesMap.get(item.placeId) ?? null : null;
      const catEntry = place?.wikidataId ? catalogByWikidata.get(place.wikidataId) ?? null : null;

      list.push({
        id: item.id,
        title: item.title,
        date: item.date,
        type: item.type,
        status: item.status,
        startTime: item.startTime,
        durationMinutes: item.durationMinutes ?? 75,
        category: place?.category ?? null,
        coordinates: place ? { lat: place.lat, lng: place.lng } : null,
        openingHours: place?.openingHours ?? catEntry?.logistics?.openingPattern ?? null,
        indoor: place?.indoor ?? catEntry?.seasonality?.indoor ?? null,
        goodOnRainyDay: place?.goodOnRainyDay ?? catEntry?.seasonality?.goodOnRainyDay ?? null,
        weatherSensitivity:
          place?.weatherSensitivity ?? catEntry?.seasonality?.weatherSensitivity ?? null,
        hasPaidTicket: item.cost !== null && Number(item.cost) > 0,
        isReservationLinked: reservationDates.has(`${item.date}:${item.title.toLowerCase()}`),
      });
    }
    return list;
  }, [allItems, cityDateSet, placesMap, catalogByWikidata, reservationDates]);

  const plan = useMemo(
    () =>
      buildRainyDayPlan({
        rainyDate,
        window: windowMode,
        cityDays,
        allCityStops,
        catalog: catalogPlaces,
        userLockedIds: Array.from(userLockedIds),
        anchorCoordinates:
          anchorCoordinates ??
          (activeDestination ? { lat: activeDestination.lat, lng: activeDestination.lng } : null),
        maxSuggestions: 5,
      }),
    [
      rainyDate,
      windowMode,
      cityDays,
      allCityStops,
      catalogPlaces,
      userLockedIds,
      anchorCoordinates,
      activeDestination,
    ],
  );

  const toggleUserLock = (stopId: string) => {
    setUserLockedIds((prev) => {
      const next = new Set(prev);
      if (next.has(stopId)) next.delete(stopId);
      else next.add(stopId);
      return next;
    });
  };

  const toggleDeclineMove = (proposalId: string) => {
    setDeclinedMoveIds((prev) => {
      const next = new Set(prev);
      if (next.has(proposalId)) next.delete(proposalId);
      else next.add(proposalId);
      return next;
    });
  };

  const toggleSuggestion = (wikidataId: string) => {
    setSelectedSuggestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(wikidataId)) next.delete(wikidataId);
      else next.add(wikidataId);
      return next;
    });
  };

  const acceptedMoves = useMemo(
    () => plan.moves.filter((m) => !declinedMoveIds.has(m.proposalId)),
    [plan.moves, declinedMoveIds],
  );

  const hasChangesToApply = acceptedMoves.length > 0 || selectedSuggestionIds.size > 0;

  const handleApplyPlanB = async () => {
    if (!hasChangesToApply) return;
    setApplying(true);
    try {
      const itemMap = new Map(allItems.map((i) => [i.id, i]));
      const updates: Array<{ id: string; changes: Partial<ItineraryItem> }> = [];
      const movedSnapshot: RainyPlanBSnapshot['movedItems'] = [];

      const getLastKeyForDate = (targetDate: string | null) => {
        const list = allItems
          .filter((i) => i.date === targetDate)
          .sort((a, b) => (a.orderKey < b.orderKey ? -1 : a.orderKey > b.orderKey ? 1 : 0));
        return list[list.length - 1]?.orderKey ?? null;
      };

      const runningLastKeys = new Map<string, string | null>();
      const nextOrderKey = (targetDate: string | null) => {
        const key = targetDate ?? '__ideas__';
        const prev = runningLastKeys.has(key)
          ? runningLastKeys.get(key) ?? null
          : getLastKeyForDate(targetDate);
        const created = orderKeyBetween(prev, null);
        runningLastKeys.set(key, created);
        return created;
      };

      for (const move of acceptedMoves) {
        const outOrig = itemMap.get(move.outdoorStop.id);
        if (outOrig) {
          movedSnapshot.push({
            id: outOrig.id,
            prevDate: outOrig.date,
            prevOrderKey: outOrig.orderKey,
          });
          updates.push({
            id: outOrig.id,
            changes: {
              date: move.targetDate,
              orderKey: nextOrderKey(move.targetDate),
            },
          });
        }

        if (move.incomingIndoorStop) {
          const inOrig = itemMap.get(move.incomingIndoorStop.id);
          if (inOrig) {
            movedSnapshot.push({
              id: inOrig.id,
              prevDate: inOrig.date,
              prevOrderKey: inOrig.orderKey,
            });
            updates.push({
              id: inOrig.id,
              changes: {
                date: rainyDate,
                orderKey: nextOrderKey(rainyDate),
              },
            });
          }
        }
      }

      if (updates.length > 0) {
        await batchUpdateRecords('itinerary_items', updates, {
          recordUndo: true,
          undoLabel: 'rainy_plan_b_apply',
        });
      }

      // Criar sugestões cobertas selecionadas pelo viajante
      const addedItemIds: string[] = [];
      for (const wikidataId of selectedSuggestionIds) {
        const rec = catalogByWikidata.get(wikidataId);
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
            indoor: rec.seasonality?.indoor ?? true,
            goodOnRainyDay: rec.seasonality?.goodOnRainyDay ?? true,
            weatherSensitivity: rec.seasonality?.weatherSensitivity ?? 'low',
          });
          placeId = createdPlace.id;
        }

        const createdItem = await createRecord(
          'itinerary_items',
          {
            tripId,
            date: rainyDate,
            orderKey: nextOrderKey(rainyDate),
            type: rec.category === 'restaurant' || rec.category === 'cafe' ? 'meal' : 'visit',
            placeId,
            title: rec.name,
            startTime: null,
            durationMinutes: rec.logistics?.durationMinutes ?? 90,
            cost: null,
            currency: null,
            notes: [rec.summary, rec.practicalTips ? `Dica: ${rec.practicalTips}` : null]
              .filter(Boolean)
              .join('\n\n'),
            links: rec.wikipediaUrl ? [{ label: 'Wikipedia', url: rec.wikipediaUrl }] : [],
            attachmentIds: [],
            status: 'planned',
          },
          { recordUndo: false },
        );
        addedItemIds.push(createdItem.id);
      }

      await saveRainyPlanBSnapshot({
        tripId,
        date: rainyDate,
        window: windowMode,
        appliedAt: new Date().toISOString(),
        movedItems: movedSnapshot,
        addedItemIds,
      });

      onOpenChange(false);
    } finally {
      setApplying(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('rainyDay.title', { date: formatShortDate(rainyDate) })}
        description={t('rainyDay.subtitle')}
        className="max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden"
      >
        <div
          className="thin-scrollbar flex-1 overflow-y-auto pr-1 space-y-4"
          data-testid="rainy-day-modal-body"
        >
          {/* 1. Janela de chuva: Agora / Tarde / Dia todo */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {t('rainyDay.windowLabel')}
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {RAIN_WINDOWS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWindowMode(w)}
                  data-testid={`rainy-window-${w}`}
                  className={cn(
                    'min-h-11 rounded-xl border px-3 py-2 text-center text-xs font-semibold transition-colors cursor-pointer',
                    windowMode === w
                      ? 'border-seagreen bg-seagreen text-white shadow-xs'
                      : 'border-line bg-surface text-ink hover:bg-surface-muted',
                  )}
                >
                  {t(`rainyDay.windows.${w}`)}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Paradas mantidas / protegidas (com aviso de capa e trava manual em 1 toque) */}
          {plan.protectedStops.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {t('rainyDay.keptSectionTitle', { count: plan.protectedStops.length })}
              </p>
              <div className="space-y-1.5">
                {plan.protectedStops.map((p) => {
                  const canUnlock = p.lockReason === 'user_locked';
                  return (
                    <div
                      key={p.stop.id}
                      data-testid={`rainy-protected-${p.stop.id}`}
                      className={cn(
                        'rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 text-xs',
                        p.needsRaincoatWarning
                          ? 'border-amber-500/45 bg-amber-500/10'
                          : 'border-line bg-paper/60',
                      )}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-ink truncate">{p.stop.title}</span>
                          {p.stop.startTime && (
                            <Badge variant="default" className="text-[10px]">
                              {p.stop.startTime}
                            </Badge>
                          )}
                          {p.needsRaincoatWarning ? (
                            <Badge
                              variant="amber"
                              className="text-[10px]"
                              data-testid={`rainy-cape-warning-${p.stop.id}`}
                            >
                              <Lock className="h-2.5 w-2.5" />
                              {t('rainyDay.keptRaincoatBadge')}
                            </Badge>
                          ) : p.exposure === 'unknown' ? (
                            <Badge variant="default" className="text-[10px]">
                              {t('rainyDay.unknownIndoorBadge')}
                            </Badge>
                          ) : (
                            <Badge variant="seagreen" className="text-[10px]">
                              <ShieldCheck className="h-2.5 w-2.5" />
                              {t(`rainyDay.lockReasons.${p.lockReason}`)}
                            </Badge>
                          )}
                        </div>
                        {p.openingCheck.status === 'unknown' && p.lockReason !== 'done' && (
                          <p className="text-[11px] text-ink-muted">{p.openingCheck.note}</p>
                        )}
                      </div>

                      {canUnlock && (
                        <button
                          type="button"
                          onClick={() => toggleUserLock(p.stop.id)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-[11px] font-medium text-ink-muted hover:text-ink cursor-pointer shrink-0"
                        >
                          <Unlock className="h-3 w-3" />
                          {t('rainyDay.unlockBtn')}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Trocas propostas (Antes → Depois, com opção de recusar cada troca ou travar a parada) */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {t('rainyDay.movesSectionTitle')}
            </p>
            {plan.moves.length === 0 ? (
              <div className="rounded-xl border border-seagreen/30 bg-seagreen-soft/40 p-3.5 text-xs text-ink flex items-center gap-2">
                <Umbrella className="h-4 w-4 text-seagreen shrink-0" />
                <span>{t('rainyDay.noExposedMoves')}</span>
              </div>
            ) : (
              <div className="space-y-2">
                {plan.moves.map((move) => {
                  const accepted = !declinedMoveIds.has(move.proposalId);
                  return (
                    <div
                      key={move.proposalId}
                      data-testid={`rainy-move-${move.outdoorStop.id}`}
                      className={cn(
                        'rounded-2xl border p-3 space-y-2 transition-colors',
                        accepted
                          ? 'border-terracotta/45 bg-terracotta/5'
                          : 'border-line bg-surface-muted/40 opacity-70',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 text-xs min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                            <span>{move.outdoorStop.title}</span>
                            <ArrowRight className="h-3.5 w-3.5 text-terracotta shrink-0" />
                            <span className="text-terracotta">
                              {move.targetDate
                                ? formatShortDate(move.targetDate)
                                : t('rainyDay.savedForLater')}
                            </span>
                          </div>
                          {move.incomingIndoorStop && (
                            <p className="text-seagreen font-medium">
                              + {move.incomingIndoorStop.title} ({t('rainyDay.comesToToday')})
                            </p>
                          )}
                          <p className="text-[11px] text-ink-muted">{move.humanReason}</p>
                          {move.openingWarning && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              {move.openingWarning}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleUserLock(move.outdoorStop.id)}
                            title={t('rainyDay.lockBtn')}
                            data-testid={`rainy-lock-${move.outdoorStop.id}`}
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface px-2 text-[11px] text-ink-muted hover:text-ink cursor-pointer"
                          >
                            <Lock className="h-3 w-3" />
                            {t('rainyDay.lockShort')}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleDeclineMove(move.proposalId)}
                            data-testid={`rainy-toggle-move-${move.outdoorStop.id}`}
                            className={cn(
                              'inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold cursor-pointer',
                              accepted
                                ? 'border-terracotta bg-terracotta text-white'
                                : 'border-line bg-surface text-ink-muted',
                            )}
                          >
                            {accepted ? <Check className="h-3.5 w-3.5" /> : null}
                            {accepted ? t('rainyDay.accepted') : t('rainyDay.declined')}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4. Sugestões cobertas próximas (explicação humana clara, sem nota opaca) */}
          {plan.indoorSuggestions.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-line bg-paper/70 p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-seagreen" />
                {t('rainyDay.indoorSuggestionsTitle')}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {plan.indoorSuggestions.map((s) => {
                  const picked = selectedSuggestionIds.has(s.place.wikidataId);
                  return (
                    <button
                      key={s.place.wikidataId}
                      type="button"
                      onClick={() => toggleSuggestion(s.place.wikidataId)}
                      data-testid={`rainy-suggestion-${s.place.wikidataId}`}
                      className={cn(
                        'flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all cursor-pointer min-h-16',
                        picked
                          ? 'border-seagreen bg-seagreen/15 ring-1 ring-seagreen/40'
                          : 'border-line bg-surface hover:border-line-strong',
                      )}
                    >
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-muted">
                        <PlacePhoto place={s.place} />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-xs font-semibold text-ink truncate">{s.place.name}</p>
                        <p className="text-[11px] text-seagreen font-medium line-clamp-2">
                          {s.humanReason}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border',
                          picked
                            ? 'border-seagreen bg-seagreen text-white'
                            : 'border-line text-ink-muted',
                        )}
                      >
                        {picked ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Rodapé grande para usar com 1 mão na rua */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-line">
          <span className="text-[11px] text-ink-muted">{t('rainyDay.revertHint')}</span>
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              size="lg"
              disabled={applying || !hasChangesToApply}
              onClick={() => void handleApplyPlanB()}
              data-testid="rainy-apply-btn"
              className="min-h-11"
            >
              <CloudRain className="h-4 w-4" />
              {applying ? t('common.loading') : t('rainyDay.applyBtn')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
