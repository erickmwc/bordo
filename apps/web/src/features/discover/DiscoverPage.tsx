import { useLiveQuery } from 'dexie-react-hooks';
import {
  Award,
  BookOpen,
  CalendarPlus,
  Check,
  Compass,
  ExternalLink,
  Info,
  Lightbulb,
  List,
  Map as MapIcon,
  MapPin,
  Search,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  evaluateTripHealth,
  formatShortDate,
  getTripDates,
  orderKeyBetween,
} from '@bordo/core';
import { EmptyState } from '@/components/signature/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { db } from '@/db/database';
import { createRecord } from '@/db/mutations';
import { TripShellLayout } from '@/features/itinerary/TripShellLayout';
import {
  loadAllRecommendations,
  SUPPORTED_RECOMMENDATION_COUNTRIES,
  type DiscoverCategory,
  type FameTier,
  type RecommendationPlace,
} from './catalog';
import { DiscoverMap } from './DiscoverMap';

const CATEGORIES: DiscoverCategory[] = [
  'attraction',
  'museum',
  'monument',
  'park',
  'viewpoint',
  'church',
  'memorial',
];

const FAME_TIERS: FameTier[] = ['world_famous', 'city_highlight', 'hidden_gem'];

function fameBadgeVariant(tier: FameTier): 'terracotta' | 'seagreen' | 'default' {
  if (tier === 'world_famous') return 'terracotta';
  if (tier === 'city_highlight') return 'seagreen';
  return 'default';
}

function buildGoogleMapsExternalUrl(place: RecommendationPlace): string {
  const query = `${place.name}, ${place.city}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function DiscoverPage() {
  const { tripId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();

  const trip = useLiveQuery(() => db.trips.get(tripId), [tripId]);
  const destinations = useLiveQuery(
    () =>
      db.destinations
        .where('tripId')
        .equals(tripId)
        .filter((d) => !d.deletedAt)
        .sortBy('orderKey'),
    [tripId],
  );
  const itineraryItems = useLiveQuery(
    () =>
      db.itinerary_items
        .where('tripId')
        .equals(tripId)
        .filter((i) => !i.deletedAt)
        .toArray(),
    [tripId],
  );
  const reservations = useLiveQuery(
    () =>
      db.reservations
        .where('tripId')
        .equals(tripId)
        .filter((r) => !r.deletedAt)
        .toArray(),
    [tripId],
  );
  const checklistItems = useLiveQuery(
    () =>
      db.checklist_items
        .where('tripId')
        .equals(tripId)
        .filter((c) => !c.deletedAt)
        .toArray(),
    [tripId],
  );

  const [allPlaces, setAllPlaces] = useState<RecommendationPlace[]>([]);
  const [loading, setLoading] = useState(true);

  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [cityFilter, setCityFilter] = useState<string>(() => searchParams.get('city') || 'all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [fameFilter, setFameFilter] = useState<string>('all');
  const [searchText, setSearchText] = useState('');

  // Modal escolher dia para adicionar ao roteiro
  const [pendingPlace, setPendingPlace] = useState<RecommendationPlace | null>(null);
  const [chosenDay, setChosenDay] = useState('');
  const [savingPlace, setSavingPlace] = useState(false);

  // Feedback após adicionar
  const [toastInfo, setToastInfo] = useState<{
    placeName: string;
    date: string | null;
  } | null>(null);

  // Seleção no mapa
  const [selectedMapPlace, setSelectedMapPlace] = useState<RecommendationPlace | null>(null);

  // Modal de atribuições / licenças
  const [creditsOpen, setCreditsOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      try {
        const catalogs = await loadAllRecommendations();
        if (!active) return;
        const merged = catalogs.flatMap((c) => c.places);
        merged.sort((a, b) => b.fameScore - a.fameScore);
        setAllPlaces(merged);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const tripDates = useMemo(() => {
    if (!trip) return [];
    return getTripDates(trip.startDate, trip.endDate);
  }, [trip]);

  const alertCount = useMemo(() => {
    if (!trip || !destinations || !reservations || !itineraryItems || !checklistItems) return 0;
    return evaluateTripHealth({
      trip,
      destinations,
      reservations,
      itineraryItems,
      checklistItems,
    }).alerts.length;
  }, [trip, destinations, reservations, itineraryItems, checklistItems]);

  // Cidades disponíveis nos catálogos (filtradas pelo país se selecionado)
  const availableCities = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of allPlaces) {
      if (countryFilter !== 'all' && p.countryCode !== countryFilter) continue;
      counts.set(p.city, (counts.get(p.city) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([city]) => city);
  }, [allPlaces, countryFilter]);

  const filteredPlaces = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return allPlaces.filter((p) => {
      if (countryFilter !== 'all' && p.countryCode !== countryFilter) return false;
      if (cityFilter !== 'all' && p.city !== cityFilter) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (fameFilter !== 'all' && p.fameTier !== fameFilter) return false;
      if (q) {
        const hay = `${p.name} ${p.city} ${p.summary ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allPlaces, countryFilter, cityFilter, categoryFilter, fameFilter, searchText]);

  // Reaproveitar ou criar registro em `places` e inserir `itinerary_items`
  const persistRecommendationToTrip = async (
    rec: RecommendationPlace,
    targetDate: string | null,
  ) => {
    setSavingPlace(true);
    try {
      const existingPlace = await db.places
        .filter((p) => !p.deletedAt && p.wikidataId === rec.wikidataId)
        .first();

      let placeId = existingPlace?.id ?? null;
      if (!placeId) {
        const created = await createRecord('places', {
          name: rec.name,
          lat: rec.lat,
          lng: rec.lng,
          address: `${rec.city}, ${t(`discover.countries.${rec.countryCode}`)}`,
          city: rec.city,
          countryCode: rec.countryCode,
          category: rec.category,
          source: 'wikidata',
          osmId: null,
          wikidataId: rec.wikidataId,
          openingHours: null,
          website: rec.wikipediaUrl,
          wikipediaSummary: rec.summary,
          photoUrl: rec.photoUrl,
          photoAuthor: rec.photoAuthor,
          photoLicense: rec.photoLicense,
          popularity: rec.fameScore,
          searchKeys: [rec.name.toLowerCase(), rec.city.toLowerCase()],
        });
        placeId = created.id;
      }

      const dayItems = (itineraryItems ?? [])
        .filter((i) => i.date === targetDate)
        .sort((a, b) => (a.orderKey < b.orderKey ? -1 : a.orderKey > b.orderKey ? 1 : 0));
      const lastKey = dayItems[dayItems.length - 1]?.orderKey ?? null;

      await createRecord(
        'itinerary_items',
        {
          tripId,
          date: targetDate,
          orderKey: orderKeyBetween(lastKey, null),
          type: 'visit',
          placeId,
          title: rec.name,
          startTime: null,
          durationMinutes: 90,
          cost: null,
          currency: null,
          notes: rec.summary ?? '',
          links: rec.wikipediaUrl ? [{ label: 'Wikipedia', url: rec.wikipediaUrl }] : [],
          attachmentIds: [],
          status: 'planned',
        },
        { recordUndo: true, undoLabel: 'add-from-discover' },
      );

      setToastInfo({ placeName: rec.name, date: targetDate });
      setPendingPlace(null);
    } finally {
      setSavingPlace(false);
    }
  };

  const openAddDayModal = (rec: RecommendationPlace) => {
    // Sugerir automaticamente um dia na cidade correspondente da viagem
    const matchingDest = (destinations ?? []).find(
      (d) =>
        d.name.toLowerCase() === rec.city.toLowerCase() ||
        d.countryCode.toUpperCase() === rec.countryCode.toUpperCase(),
    );
    setChosenDay(matchingDest?.arrivalDate || tripDates[0] || '');
    setPendingPlace(rec);
  };

  const getDayLabel = (dateStr: string) => {
    const dest = (destinations ?? []).find(
      (d) => dateStr >= d.arrivalDate && dateStr < d.departureDate,
    ) ?? (destinations ?? []).find((d) => dateStr === d.departureDate);
    return dest ? `${formatShortDate(dateStr)} — ${dest.name}` : formatShortDate(dateStr);
  };

  return (
    <TripShellLayout tripId={tripId} tripTitle={trip?.title ?? 'Viagem'} alertCount={alertCount}>
      <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 space-y-5">
        {/* Cabeçalho */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl font-bold text-ink">{t('discover.title')}</h2>
            <p className="text-sm text-ink-muted mt-0.5">{t('discover.subtitle')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Alternância Lista / Mapa */}
            <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-muted p-1">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                data-testid="discover-view-list"
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-surface text-ink shadow-[var(--shadow-paper-sm)]'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                {t('discover.viewList')}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('map')}
                data-testid="discover-view-map"
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer ${
                  viewMode === 'map'
                    ? 'bg-surface text-ink shadow-[var(--shadow-paper-sm)]'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                {t('discover.viewMap')}
              </button>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setCreditsOpen(true)}
              data-testid="discover-credits-btn"
            >
              <Info className="h-3.5 w-3.5" />
              {t('discover.attribution.button')}
            </Button>
          </div>
        </div>

        {/* Banner de confirmação ao adicionar ao roteiro ou banco de ideias */}
        {toastInfo && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-seagreen/40 bg-seagreen-soft px-4 py-3 text-sm text-ink"
            data-testid="discover-added-toast"
          >
            <div className="flex items-center gap-2 font-medium">
              <Check className="h-4 w-4 text-seagreen shrink-0" />
              <span>
                <strong>{toastInfo.placeName}</strong> —{' '}
                {toastInfo.date
                  ? t('discover.actions.addedToDay', { date: formatShortDate(toastInfo.date) })
                  : t('discover.actions.addedToIdeas')}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button asChild size="sm" variant="secondary">
                <Link
                  to={
                    toastInfo.date
                      ? `/trips/${tripId}?date=${toastInfo.date}`
                      : `/trips/${tripId}`
                  }
                  data-testid="discover-open-itinerary-link"
                >
                  {t('discover.actions.openItineraryDay')}
                </Link>
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setToastInfo(null)}>
                {t('common.close')}
              </Button>
            </div>
          </div>
        )}

        {/* Filtros */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.45fr_1fr_1fr_1fr_1fr] gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
            <Input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={t('discover.searchPlaceholder')}
              className="pl-9"
              data-testid="discover-search-input"
            />
          </div>

          <Select
            value={countryFilter}
            onChange={(e) => {
              setCountryFilter(e.target.value);
              setCityFilter('all');
            }}
            aria-label={t('discover.allCountries')}
            data-testid="discover-country-select"
          >
            <option value="all">{t('discover.allCountries')}</option>
            {SUPPORTED_RECOMMENDATION_COUNTRIES.map((code) => (
              <option key={code} value={code}>
                {t(`discover.countries.${code}`)}
              </option>
            ))}
          </Select>

          <Select
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            aria-label={t('discover.allCities')}
            data-testid="discover-city-select"
          >
            <option value="all">{t('discover.allCities')}</option>
            {availableCities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </Select>

          <Select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label={t('discover.allCategories')}
            data-testid="discover-category-select"
          >
            <option value="all">{t('discover.allCategories')}</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {t(`discover.categories.${cat}`)}
              </option>
            ))}
          </Select>

          <Select
            value={fameFilter}
            onChange={(e) => setFameFilter(e.target.value)}
            aria-label={t('discover.allFame')}
            data-testid="discover-fame-select"
          >
            <option value="all">{t('discover.allFame')}</option>
            {FAME_TIERS.map((tier) => (
              <option key={tier} value={tier}>
                {t(`discover.fame.${tier}`)}
              </option>
            ))}
          </Select>
        </div>

        {/* Contador de resultados */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <span data-testid="discover-results-count">
            {t('discover.resultsCount', { count: filteredPlaces.length })}
          </span>
          {(countryFilter !== 'all' ||
            cityFilter !== 'all' ||
            categoryFilter !== 'all' ||
            fameFilter !== 'all' ||
            searchText) && (
            <button
              type="button"
              onClick={() => {
                setCountryFilter('all');
                setCityFilter('all');
                setCategoryFilter('all');
                setFameFilter('all');
                setSearchText('');
              }}
              className="text-terracotta hover:underline font-medium cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
        </div>

        {/* Conteúdo: Lista ou Mapa */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="h-72 animate-pulse rounded-2xl border border-line bg-surface-muted/60"
              />
            ))}
          </div>
        ) : filteredPlaces.length === 0 ? (
          <EmptyState
            title={t('discover.empty.title')}
            description={t('discover.empty.description')}
            illustration="compass"
          />
        ) : viewMode === 'map' ? (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4 items-start">
            <DiscoverMap
              places={filteredPlaces}
              selectedId={selectedMapPlace?.wikidataId ?? null}
              onSelectPlace={setSelectedMapPlace}
            />
            <div>
              {selectedMapPlace ? (
                <DiscoverPlaceCard
                  place={selectedMapPlace}
                  onAddToItinerary={openAddDayModal}
                  onSendToIdeas={(p) => void persistRecommendationToTrip(p, null)}
                  saving={savingPlace}
                />
              ) : (
                <Card>
                  <CardContent className="p-5 text-center space-y-2">
                    <Compass className="h-8 w-8 text-terracotta mx-auto" />
                    <p className="font-serif text-base font-semibold text-ink">
                      Toque em um marcador no mapa
                    </p>
                    <p className="text-xs text-ink-muted">
                      Veja o resumo, a classificação de fama e adicione direto ao seu roteiro ou banco de ideias.
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        ) : (
          <div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
            data-testid="discover-cards-grid"
          >
            {filteredPlaces.map((place) => (
              <DiscoverPlaceCard
                key={place.wikidataId}
                place={place}
                onAddToItinerary={openAddDayModal}
                onSendToIdeas={(p) => void persistRecommendationToTrip(p, null)}
                saving={savingPlace}
              />
            ))}
          </div>
        )}

        {/* Rodapé obrigatório com atribuições */}
        <footer
          className="rounded-2xl border border-line bg-surface-muted/60 px-4 py-3 text-xs text-ink-muted flex flex-wrap items-center justify-between gap-2"
          data-testid="discover-attribution-footer"
        >
          <span>{t('discover.attribution.footer')}</span>
          <button
            type="button"
            onClick={() => setCreditsOpen(true)}
            className="text-terracotta font-medium hover:underline cursor-pointer"
          >
            {t('discover.attribution.button')}
          </button>
        </footer>
      </div>

      {/* Modal escolher dia para adicionar ao roteiro */}
      <Dialog
        open={pendingPlace !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setPendingPlace(null);
        }}
      >
        <DialogContent
          title={t('discover.addModal.title')}
          description={pendingPlace ? `${pendingPlace.name} · ${pendingPlace.city}` : undefined}
        >
          {pendingPlace && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted" htmlFor="discover-day-select">
                  {t('discover.addModal.chooseDay')}
                </label>
                <Select
                  id="discover-day-select"
                  value={chosenDay}
                  onChange={(e) => setChosenDay(e.target.value)}
                  data-testid="discover-day-select"
                >
                  {tripDates.map((d) => (
                    <option key={d} value={d}>
                      {getDayLabel(d)}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="ghost" onClick={() => setPendingPlace(null)}>
                  {t('common.cancel')}
                </Button>
                <Button
                  type="button"
                  disabled={savingPlace || !chosenDay}
                  onClick={() => void persistRecommendationToTrip(pendingPlace, chosenDay)}
                  data-testid="discover-confirm-add-btn"
                >
                  <CalendarPlus className="h-4 w-4" />
                  {t('discover.addModal.confirm')}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal completo de atribuições e licenças */}
      <Dialog open={creditsOpen} onOpenChange={setCreditsOpen}>
        <DialogContent title={t('discover.attribution.title')}>
          <div className="space-y-3 text-sm text-ink-muted">
            <div className="rounded-xl border border-line bg-paper/60 p-3 space-y-1">
              <p className="font-semibold text-ink">Wikidata (CC0 1.0)</p>
              <p className="text-xs">{t('discover.attribution.wikidata')}</p>
            </div>
            <div className="rounded-xl border border-line bg-paper/60 p-3 space-y-1">
              <p className="font-semibold text-ink">Wikipedia (CC BY-SA 4.0)</p>
              <p className="text-xs">{t('discover.attribution.wikipedia')}</p>
            </div>
            <div className="rounded-xl border border-line bg-paper/60 p-3 space-y-1">
              <p className="font-semibold text-ink">Wikimedia Commons</p>
              <p className="text-xs">{t('discover.attribution.commons')}</p>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </TripShellLayout>
  );
}

function DiscoverPlaceCard({
  place,
  onAddToItinerary,
  onSendToIdeas,
  saving,
}: {
  place: RecommendationPlace;
  onAddToItinerary: (place: RecommendationPlace) => void;
  onSendToIdeas: (place: RecommendationPlace) => void;
  saving: boolean;
}) {
  const { t } = useTranslation();
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <Card
      className="flex flex-col overflow-hidden h-full"
      data-testid={`discover-card-${place.wikidataId}`}
    >
      {/* Foto ou capa editorial offline */}
      <div className="relative h-40 w-full bg-surface-muted overflow-hidden border-b border-line">
        {place.photoUrl && !imgFailed ? (
          <img
            src={place.photoUrl}
            alt={place.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-surface-muted to-paper px-4 text-center">
            <Compass className="h-7 w-7 text-terracotta/70" />
            <span className="font-serif text-xs italic text-ink-muted">{place.city}</span>
          </div>
        )}

        {/* Selos sobre a foto */}
        <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
          <Badge variant={fameBadgeVariant(place.fameTier)} className="bg-surface/95 backdrop-blur-xs">
            <Sparkles className="h-3 w-3" />
            {t(`discover.fame.${place.fameTier}`)}
          </Badge>
          {place.isUnesco && (
            <Badge variant="amber" className="bg-surface/95 backdrop-blur-xs">
              <Award className="h-3 w-3" />
              {t('discover.unescoBadge')}
            </Badge>
          )}
        </div>
      </div>

      <CardContent className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-2">
          <div>
            <h3 className="font-serif text-base font-bold text-ink leading-snug">
              {place.name}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1 font-medium text-ink">
                <MapPin className="h-3 w-3 text-terracotta" />
                {place.city}
              </span>
              <span>·</span>
              <span>{t(`discover.countries.${place.countryCode}`)}</span>
              <span>·</span>
              <span>{t(`discover.categories.${place.category}`)}</span>
            </div>
          </div>

          {place.summary && (
            <p className="text-xs leading-relaxed text-ink-muted line-clamp-4">
              {place.summary}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <BookOpen className="h-3 w-3" />
              {t('discover.languagesCount', { count: place.sitelinks })}
            </span>
          </div>

          {place.photoAuthor && place.photoLicense && (
            <p
              className="text-[10px] text-ink-muted/90 truncate"
              title={t('discover.attribution.photoCredit', {
                author: place.photoAuthor,
                license: place.photoLicense,
              })}
            >
              {t('discover.attribution.photoCredit', {
                author: place.photoAuthor,
                license: place.photoLicense,
              })}
            </p>
          )}
        </div>

        {/* Ações */}
        <div className="space-y-1.5 pt-2 border-t border-line/70">
          <Button
            type="button"
            size="sm"
            className="w-full"
            disabled={saving}
            onClick={() => onAddToItinerary(place)}
            data-testid={`discover-add-itinerary-${place.wikidataId}`}
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            {t('discover.actions.addToItinerary')}
          </Button>
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={saving}
              onClick={() => onSendToIdeas(place)}
              data-testid={`discover-add-ideas-${place.wikidataId}`}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              Ideias
            </Button>
            <Button asChild size="sm" variant="ghost">
              <a
                href={buildGoogleMapsExternalUrl(place)}
                target="_blank"
                rel="noopener noreferrer"
                data-testid={`discover-gmaps-${place.wikidataId}`}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Google Maps
              </a>
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
