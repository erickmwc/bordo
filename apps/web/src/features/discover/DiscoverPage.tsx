import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CalendarPlus,
  Car,
  Check,
  CheckCircle2,
  Clock,
  CloudRain,
  Compass,
  Download,
  ExternalLink,
  Info,
  Lightbulb,
  List,
  Map as MapIcon,
  MapPin,
  Search,
  SlidersHorizontal,
  Sparkles,
  Waves,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  buildGoogleMapsPlaceUrl,
  classifyPlaceThemes,
  countActivePreferences,
  DEFAULT_TRAVELER_PREFERENCES,
  evaluateTripHealth,
  formatShortDate,
  getMonthShortLabelPt,
  getTripDates,
  matchesPreferences,
  normalizeToPlaceCategory,
  orderKeyBetween,
  preferencesToScoringProfile,
  respectsLimits,
  scorePlaceForTraveler,
  type PlaceTheme,
  type PlaceScoreResult,
} from '@bordo/core';
import { EmptyState } from '@/components/signature/EmptyState';
import { showToast } from '@/components/feedback/feedback';
import { photoSrc } from '@/config/services';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { db } from '@/db/database';
import { createRecord } from '@/db/mutations';
import { guideCityFor } from '@/geocoding/guideCities';
import { TripShellLayout } from '@/features/itinerary/TripShellLayout';
import { PreferencesPanel, PreferencesSummary } from '@/features/preferences/PreferencesPanel';
import { useTravelerPreferences } from '@/features/preferences/preferencesStore';
import {
  displayFameTier,
  detectNetworkAutoDownloadPolicy,
  detectTripCountryCodes,
  downloadCountryPack,
  formatCountryNamePt,
  guideCodeOf,
  getLocalCountryPack,
  guideCodesForPoint,
  formatPackSize,
  listDownloadedCountryPacks,
  loadAllRecommendations,
  loadCountriesIndex,
  loadDownloadedRecommendations,
  SUPPORTED_RECOMMENDATION_COUNTRIES,
  type CountryIndexEntry,
  type CountryRecommendationCatalog,
  type DownloadedPackMeta,
  type FameTier,
  type RecommendationPlace,
} from './catalog';
import { formatCostLabel, guideNotes } from './catalogCandidates';
import { CountryGuideModal } from './CountryGuideModal';
import { DiscoverMap } from './DiscoverMap';
import { OfflineGuidesModal } from './OfflineGuidesModal';
import { PlaceDetailModal } from './PlaceDetailModal';

const MONTH_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

function fameBadgeVariant(tier: FameTier): 'terracotta' | 'seagreen' | 'default' {
  if (tier === 'world_famous') return 'terracotta';
  if (tier === 'city_highlight') return 'seagreen';
  return 'default';
}

function scoreBadgeVariant(score: PlaceScoreResult): 'seagreen' | 'terracotta' | 'danger' | 'default' {
  if (score.tier === 'perfect') return 'seagreen';
  if (score.tier === 'caution') return 'danger';
  if (score.tier === 'great') return 'terracotta';
  return 'default';
}

function formatDurationShort(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

interface ScoredDiscoverPlace {
  place: RecommendationPlace;
  score: PlaceScoreResult;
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

  const places = useLiveQuery(() => db.places.filter((p) => !p.deletedAt).toArray(), []);

  const [indexEntries, setIndexEntries] = useState<CountryIndexEntry[]>([]);
  const [downloadedMetas, setDownloadedMetas] = useState<Map<string, DownloadedPackMeta>>(
    () => new Map(),
  );
  const [catalogs, setCatalogs] = useState<CountryRecommendationCatalog[]>([]);
  const [allPlaces, setAllPlaces] = useState<RecommendationPlace[]>([]);
  const [loading, setLoading] = useState(true);
  const [offlineGuidesOpen, setOfflineGuidesOpen] = useState(false);
  const [downloadingCountry, setDownloadingCountry] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [cityFilter, setCityFilter] = useState<string>(() => searchParams.get('city') || 'all');
  const [includeDayTrips, setIncludeDayTrips] = useState(true);
  const [sortBy, setSortBy] = useState<'score' | 'fame'>('score');
  const [searchText, setSearchText] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(36);

  // Gosto e limites de quem viaja (salvos na viagem e usados também no Autoplanejar)
  const { prefs, update: updatePrefs } = useTravelerPreferences(tripId);
  const [showPreferences, setShowPreferences] = useState(false);
  const [profileMonth, setProfileMonth] = useState<number | null>(null);
  const [monthInitialized, setMonthInitialized] = useState(false);
  const [rainyDayMode, setRainyDayMode] = useState(false);

  // Modal escolher dia para adicionar ao roteiro
  const [pendingPlace, setPendingPlace] = useState<RecommendationPlace | null>(null);
  const [chosenDay, setChosenDay] = useState('');
  const [savingPlace, setSavingPlace] = useState(false);

  // Modal detalhes do lugar e Guia Completo do País
  const [detailTarget, setDetailTarget] = useState<ScoredDiscoverPlace | null>(null);
  const [guideCatalog, setGuideCatalog] = useState<CountryRecommendationCatalog | null>(null);

  // Feedback após adicionar
  const [toastInfo, setToastInfo] = useState<{
    placeName: string;
    date: string | null;
  } | null>(null);

  useEffect(() => {
    if (!toastInfo) return;
    const timer = setTimeout(() => setToastInfo(null), 8000);
    return () => clearTimeout(timer);
  }, [toastInfo]);

  // Seleção no mapa
  const [selectedMapPlace, setSelectedMapPlace] = useState<RecommendationPlace | null>(null);

  // Modal de atribuições / licenças
  const [creditsOpen, setCreditsOpen] = useState(false);

  // Países necessários pela viagem (destinos + paradas individuais!)
  const { tripCodesKey, tripStopsByCountry } = useMemo(() => {
    const placeMap = new Map((places ?? []).map((p) => [p.id, p]));
    const tripPlaces: typeof places = [];
    const stopsCount = new Map<string, number>();

    for (const item of itineraryItems ?? []) {
      if (!item.placeId) continue;
      const pl = placeMap.get(item.placeId);
      if (!pl) continue;
      tripPlaces.push(pl);
      if (pl.countryCode) {
        for (const code of guideCodesForPoint(
          { countryCode: pl.countryCode, lat: pl.lat, lng: pl.lng },
          indexEntries,
        )) {
          stopsCount.set(code, (stopsCount.get(code) ?? 0) + 1);
        }
      }
    }

    return {
      tripCodesKey: detectTripCountryCodes(destinations ?? [], tripPlaces, indexEntries).join(','),
      tripStopsByCountry: stopsCount,
    };
  }, [destinations, itineraryItems, places, indexEntries]);
  // Só muda quando os guias da viagem mudam: recarregar o índice não pode recomeçar a carga
  const tripCountryCodes = useMemo(() => tripCodesKey.split(',').filter(Boolean), [tripCodesKey]);

  const latestRead = useRef(0);
  const reloadCatalogsState = useCallback(
    async (opts?: { allowAutoDownload?: boolean }) => {
      setLoading(true);
      try {
        const idx = await loadCountriesIndex();
        if (idx) setIndexEntries(idx.countries);
        await loadAllRecommendations({
          countryCodes: tripCountryCodes.length > 0 ? tripCountryCodes : undefined,
          allowAutoDownload: opts?.allowAutoDownload,
        });
        // Cargas podem se cruzar (a da viagem e a do país escolhido): vale o que está no aparelho
        // agora, lido por último, e não a lista de quando cada carga começou
        const read = (latestRead.current += 1);
        const metas = await listDownloadedCountryPacks();
        const loaded = await loadDownloadedRecommendations();
        if (read !== latestRead.current) return;
        setDownloadedMetas(metas);
        setCatalogs(loaded);
        const merged = loaded.flatMap((c) => c.places);
        merged.sort((a, b) => b.fameScore - a.fameScore);
        setAllPlaces(merged);
      } finally {
        setLoading(false);
      }
    },
    [tripCountryCodes],
  );

  // Inicializar mês do perfil com o mês da viagem (ex.: abril na Bálcãs 2027)
  useEffect(() => {
    if (monthInitialized || !trip?.startDate) return;
    const m = Number(trip.startDate.slice(5, 7));
    if (m >= 1 && m <= 12) {
      setProfileMonth(m);
    }
    setMonthInitialized(true);
  }, [trip?.startDate, monthInitialized]);

  useEffect(() => {
    void reloadCatalogsState();
  }, [reloadCatalogsState]);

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

  const scoringProfile = useMemo(
    () => preferencesToScoringProfile(prefs, profileMonth, rainyDayMode),
    [prefs, profileMonth, rainyDayMode],
  );

  // Catálogos com guia completo v2 (ex.: Bósnia e Herzegovina)
  const richCatalogs = useMemo(
    () => catalogs.filter((c) => Boolean(c.overview)),
    [catalogs],
  );

  const activeCountryCatalog = useMemo(() => {
    if (countryFilter === 'all') return null;
    return catalogs.find((c) => guideCodeOf(c) === countryFilter) ?? null;
  }, [catalogs, countryFilter]);

  const availableRegions = useMemo(() => {
    return activeCountryCatalog?.overview?.regions ?? [];
  }, [activeCountryCatalog]);

  // Cidades-base disponíveis nos catálogos (agrupando bairros e arredores na cidade-base)
  const availableCities = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of allPlaces) {
      if (countryFilter !== 'all' && guideCodeOf(p) !== countryFilter) continue;
      if (regionFilter !== 'all' && p.regionId !== regionFilter) continue;
      const key = p.baseCity || p.city;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [allPlaces, countryFilter, regionFilter]);

  // O link "Descobrir em…" traz o nome salvo na viagem, que pode não ser o do guia. Espera o guia
  // chegar e só mexe enquanto a pessoa não escolheu outra cidade.
  const requestedCity = searchParams.get('city');
  useEffect(() => {
    if (!requestedCity || cityFilter !== requestedCity) return;
    if (allPlaces.some((p) => (p.baseCity || p.city) === requestedCity)) return;
    const destination = destinations?.find((d) => d.name === requestedCity);
    const guideCity = destination && guideCityFor(destination, allPlaces);
    if (guideCity) setCityFilter(guideCity);
  }, [requestedCity, cityFilter, allPlaces, destinations]);

  // Cidade pedida que nenhum guia do aparelho tem: a tela precisa dizer isso, e não "Todas"
  const cityIsMissing =
    cityFilter !== 'all' && !availableCities.some((city) => city.name === cityFilter);

  const selectedCityHasDayTrips = useMemo(() => {
    if (cityFilter === 'all') return false;
    return allPlaces.some(
      (p) =>
        (countryFilter === 'all' || guideCodeOf(p) === countryFilter) &&
        ((p.baseCity || p.city) === cityFilter || p.city === cityFilter) &&
        p.isOutsideBaseCity,
    );
  }, [allPlaces, countryFilter, cityFilter]);

  // 1. Onde e o quê a pessoa está procurando (país, cidade, texto)
  const locatedPlaces = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return allPlaces.filter((p) => {
      if (countryFilter !== 'all' && guideCodeOf(p) !== countryFilter) return false;
      if (regionFilter !== 'all' && p.regionId !== regionFilter) return false;
      if (cityFilter !== 'all') {
        const matchesBase = (p.baseCity || p.city) === cityFilter || p.city === cityFilter;
        if (!matchesBase) return false;
        if (!includeDayTrips && p.isOutsideBaseCity) return false;
      }
      if (!q) return true;
      return `${p.name} ${p.localName ?? ''} ${p.city} ${p.baseCity ?? ''} ${p.regionName ?? ''} ${p.summary ?? ''} ${p.practicalTips ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [allPlaces, countryFilter, regionFilter, cityFilter, includeDayTrips, searchText]);

  // Quantos lugares cada tema renderia agora, para a pessoa não marcar um tema vazio
  const themeCounts = useMemo(() => {
    const counts = new Map<PlaceTheme, number>();
    for (const p of locatedPlaces) {
      if (!respectsLimits(p, prefs, profileMonth)) continue;
      for (const theme of classifyPlaceThemes(p)) counts.set(theme, (counts.get(theme) ?? 0) + 1);
    }
    return counts;
  }, [locatedPlaces, prefs, profileMonth]);

  // 2. O que combina com quem viaja, com a nota de cada lugar
  const scoredFilteredPlaces = useMemo<ScoredDiscoverPlace[]>(() => {
    const list = locatedPlaces
      .filter((p) => matchesPreferences(p, prefs, profileMonth))
      .map((place) => ({ place, score: scorePlaceForTraveler(place, scoringProfile) }));

    if (sortBy === 'score') {
      list.sort(
        (a, b) =>
          Number(Boolean(a.place.automatic)) - Number(Boolean(b.place.automatic)) ||
          Number(Boolean(b.place.highlight)) - Number(Boolean(a.place.highlight)) ||
          b.score.total - a.score.total ||
          b.place.fameScore - a.place.fameScore ||
          a.place.name.localeCompare(b.place.name),
      );
    } else {
      list.sort(
        (a, b) =>
          b.place.fameScore - a.place.fameScore ||
          b.score.total - a.score.total ||
          a.place.name.localeCompare(b.place.name),
      );
    }

    return list;
  }, [locatedPlaces, prefs, profileMonth, scoringProfile, sortBy]);

  const filteredPlaces = useMemo(
    () => scoredFilteredPlaces.map((entry) => entry.place),
    [scoredFilteredPlaces],
  );

  const selectedMapScored = useMemo(() => {
    if (!selectedMapPlace) return null;
    return (
      scoredFilteredPlaces.find((e) => e.place.wikidataId === selectedMapPlace.wikidataId) ?? {
        place: selectedMapPlace,
        score: scorePlaceForTraveler(selectedMapPlace, scoringProfile),
      }
    );
  }, [selectedMapPlace, scoredFilteredPlaces, scoringProfile]);

  // Onde cada lugar do guia já está nesta viagem: dia marcado ou Banco de Ideias (null)
  const savedDates = useMemo(() => {
    const guideIds = new Map((places ?? []).map((p) => [p.id, p.wikidataId]));
    const result = new Map<string, string | null>();
    for (const item of itineraryItems ?? []) {
      const guideId = item.placeId ? guideIds.get(item.placeId) : null;
      if (guideId && !result.get(guideId)) result.set(guideId, item.date);
    }
    return result;
  }, [places, itineraryItems]);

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

      const validCategory = normalizeToPlaceCategory(rec.category);

      let placeId = existingPlace?.id ?? null;
      if (!placeId) {
        const created = await createRecord('places', {
          name: rec.name,
          lat: rec.lat,
          lng: rec.lng,
          localName: rec.localName ?? null,
          address:
            rec.address ?? `${rec.city}, ${t(`discover.countries.${rec.countryCode}`)}`,
          city: rec.city,
          countryCode: rec.countryCode,
          category: validCategory,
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
          searchKeys: [
            rec.name.toLowerCase(),
            rec.city.toLowerCase(),
            ...(rec.localName ? [rec.localName.toLowerCase()] : []),
          ],
          indoor: rec.seasonality?.indoor ?? null,
          goodOnRainyDay: rec.seasonality?.goodOnRainyDay ?? null,
          weatherSensitivity: rec.seasonality?.weatherSensitivity ?? null,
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
          type: rec.category === 'restaurant' || rec.category === 'cafe' ? 'meal' : 'visit',
          placeId,
          title: rec.name,
          startTime: null,
          durationMinutes: rec.logistics?.durationMinutes ?? 90,
          cost: null,
          currency: null,
          notes: guideNotes(rec, t),
          links: rec.wikipediaUrl ? [{ label: 'Wikipedia', url: rec.wikipediaUrl }] : [],
          attachmentIds: [],
          status: 'planned',
        },
        { recordUndo: true, undoLabel: 'add-from-discover' },
      );

      setToastInfo({ placeName: rec.name, date: targetDate });
      setPendingPlace(null);
      setDetailTarget(null);
    } finally {
      setSavingPlace(false);
    }
  };

  const openAddDayModal = (rec: RecommendationPlace) => {
    // Sugerir automaticamente um dia na cidade correspondente da viagem
    const matchingDest = (destinations ?? []).find(
      (d) =>
        d.name.toLowerCase() === (rec.baseCity ?? rec.city).toLowerCase() ||
        d.name.toLowerCase() === rec.city.toLowerCase() ||
        d.countryCode.toUpperCase() === rec.countryCode.toUpperCase(),
    );
    setChosenDay(matchingDest?.arrivalDate || tripDates[0] || '');
    setPendingPlace(rec);
  };

  const getDayLabel = (dateStr: string) => {
    const dest =
      (destinations ?? []).find((d) => dateStr >= d.arrivalDate && dateStr < d.departureDate) ??
      (destinations ?? []).find((d) => dateStr === d.departureDate);
    return dest ? `${formatShortDate(dateStr)} — ${dest.name}` : formatShortDate(dateStr);
  };

  useEffect(() => {
    setVisibleLimit(36);
  }, [
    countryFilter,
    regionFilter,
    cityFilter,
    includeDayTrips,
    prefs,
    searchText,
    sortBy,
  ]);

  const countryOptions = useMemo(() => {
    if (indexEntries.length > 0) {
      return indexEntries.map((e) => ({
        code: e.code,
        name: e.name,
        downloaded: downloadedMetas.has(e.code),
        entry: e,
      }));
    }
    return SUPPORTED_RECOMMENDATION_COUNTRIES.map((code) => ({
      code,
      name: t(`discover.countries.${code}`),
      downloaded: downloadedMetas.has(code),
      entry: null as CountryIndexEntry | null,
    }));
  }, [indexEntries, downloadedMetas, t]);

  const countryName = (code: string) => countryOptions.find((o) => o.code === code)?.name ?? code;

  const tripOfflineSummary = useMemo(() => {
    const indexMap = new Map(indexEntries.map((e) => [e.code, e]));
    const available = tripCountryCodes
      .map((cc) => indexMap.get(cc))
      .filter((e): e is CountryIndexEntry => Boolean(e));
    const missing = available.filter((e) => {
      const m = downloadedMetas.get(e.code);
      return !m || m.contentHash !== e.contentHash;
    });
    const unsupported = tripCountryCodes.filter((cc) => indexEntries.length > 0 && !indexMap.has(cc));
    const missingBytes = missing.reduce((acc, e) => acc + e.sizeBytes, 0);
    return {
      available,
      missing,
      unsupported,
      missingBytes,
      allReady: available.length > 0 && missing.length === 0,
      networkPolicy: detectNetworkAutoDownloadPolicy(),
    };
  }, [indexEntries, tripCountryCodes, downloadedMetas]);

  // Outros guias baixados não ajudam quando falta justamente o da cidade pedida
  const missingCity = cityIsMissing ? destinations?.find((d) => d.name === cityFilter) : undefined;
  const cityGuideIsMissing =
    missingCity !== undefined &&
    guideCodesForPoint(missingCity, indexEntries).some((code) =>
      tripOfflineSummary.missing.some((e) => e.code === code),
    );

  const [downloadingAllMissing, setDownloadingAllMissing] = useState(false);

  const handleDownloadAllMissingTrip = async () => {
    if (tripOfflineSummary.missing.length === 0 || downloadingAllMissing) return;
    setDownloadingAllMissing(true);
    try {
      for (const entry of tripOfflineSummary.missing) {
        setDownloadingCountry(entry.name);
        await downloadCountryPack(entry.code, entry);
      }
      await reloadCatalogsState({ allowAutoDownload: false });
    } finally {
      setDownloadingCountry(null);
      setDownloadingAllMissing(false);
    }
  };

  const selectedGuideIsMissing = countryFilter !== 'all' && !activeCountryCatalog;

  const downloadSelectedCountry = async (code: string) => {
    const name = countryName(code);
    setDownloadingCountry(name);
    try {
      // Sem passar a entrada da lista: ela pode nem ter chegado, e o download busca a sua. Logo ao
      // abrir a tela, o guia também pode já estar no aparelho e só não ter sido lido ainda.
      if (!(await getLocalCountryPack(code))) await downloadCountryPack(code);
      await reloadCatalogsState({ allowAutoDownload: false });
    } catch {
      showToast(t('discover.offlinePacks.countryDownloadFailed', { country: name }));
    } finally {
      // Se a pessoa já escolheu outro país, o aviso na tela é o dele
      setDownloadingCountry((current) => (current === name ? null : current));
    }
  };

  const handleSelectCountry = async (nextCode: string) => {
    setCountryFilter(nextCode);
    setRegionFilter('all');
    setCityFilter('all');
    if (nextCode === 'all') return;

    if (catalogs.some((c) => guideCodeOf(c) === nextCode)) return;
    await downloadSelectedCountry(nextCode);
  };

  return (
    <TripShellLayout tripId={tripId} tripTitle={trip?.title ?? 'Viagem'} alertCount={alertCount}>
      <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 space-y-4">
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
              onClick={() => setOfflineGuidesOpen(true)}
              data-testid="discover-offline-guides-btn"
            >
              {tripOfflineSummary.allReady ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-seagreen" />
              ) : (
                <Download className="h-3.5 w-3.5 text-terracotta" />
              )}
              {t('discover.offlinePacks.button')}
              {tripOfflineSummary.missing.length > 0 && (
                <Badge variant="amber" className="ml-0.5 px-1.5 py-0 text-[10px]">
                  {tripOfflineSummary.missing.length}
                </Badge>
              )}
            </Button>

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

        {/* Selo único de prontidão offline OU alerta anti-roaming para baixar sob demanda */}
        {tripOfflineSummary.allReady && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-seagreen/30 bg-seagreen-soft/45 px-3.5 py-2 text-xs text-ink"
            data-testid="discover-offline-ready-pill"
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="h-3.5 w-3.5 text-seagreen shrink-0" />
              {t('discover.offlinePacks.readyBanner', {
                countries: tripOfflineSummary.available.map((e) => e.name).join(', '),
              })}
            </span>
            <button
              type="button"
              onClick={() => setOfflineGuidesOpen(true)}
              className="text-seagreen font-semibold hover:underline cursor-pointer"
            >
              {t('discover.offlinePacks.manageShort')}
            </button>
          </div>
        )}

        {tripOfflineSummary.missing.length > 0 && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-ink"
            data-testid="discover-offline-missing-banner"
          >
            <span className="inline-flex items-center gap-1.5">
              <Download className="h-3.5 w-3.5 text-terracotta shrink-0" />
              {tripOfflineSummary.networkPolicy === 'ask_cellular'
                ? t('discover.offlinePacks.cellularPrompt', {
                    countries: tripOfflineSummary.missing.map((e) => e.name).join(', '),
                    size: formatPackSize(tripOfflineSummary.missingBytes),
                  })
                : t('discover.offlinePacks.askDownloadPrompt', {
                    countries: tripOfflineSummary.missing.map((e) => e.name).join(', '),
                    size: formatPackSize(tripOfflineSummary.missingBytes),
                  })}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                disabled={downloadingAllMissing}
                onClick={() => void handleDownloadAllMissingTrip()}
                data-testid="discover-offline-download-now-btn"
              >
                <Download className="h-3.5 w-3.5" />
                {downloadingAllMissing
                  ? t('discover.offlinePacks.downloading')
                  : t('discover.offlinePacks.downloadNowShort', {
                      size: formatPackSize(tripOfflineSummary.missingBytes),
                    })}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setOfflineGuidesOpen(true)}
              >
                {t('discover.offlinePacks.openManagerShort')}
              </Button>
            </div>
          </div>
        )}

        {tripOfflineSummary.unsupported.length > 0 && (
          <div className="rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2 text-xs text-ink-muted">
            {t('discover.offlinePacks.unsupportedNotice', {
              countries: tripOfflineSummary.unsupported.map(formatCountryNamePt).join(', '),
            })}
          </div>
        )}

        {downloadingCountry && (
          <div className="rounded-xl border border-line bg-surface px-3.5 py-2 text-xs text-ink-muted">
            {t('discover.offlinePacks.downloadingCountry', { country: downloadingCountry })}
          </div>
        )}

        {/* Banner dos Guias Completos dos Países (v2: Bósnia, Sérvia, Polônia...) */}
        {activeCountryCatalog?.overview ? (
          <div
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-seagreen/35 bg-seagreen-soft/60 px-4 py-3"
            data-testid="discover-country-guide-banner"
          >
            <div className="space-y-0.5">
              <p className="font-serif text-base font-bold text-ink flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-seagreen shrink-0" />
                {t('discover.guide.bannerTitle', { country: activeCountryCatalog.countryName })}
              </p>
              <p className="text-xs text-ink-muted">
                {t('discover.guide.bannerSubtitle', {
                  regionCount: activeCountryCatalog.overview.regions.length,
                  foodCount: activeCountryCatalog.overview.localFoodAndCulture.length,
                })}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => setGuideCatalog(activeCountryCatalog)}
              data-testid="discover-open-country-guide-btn"
              className="shrink-0"
            >
              <Compass className="h-3.5 w-3.5" />
              {t('discover.guide.openButton', { country: activeCountryCatalog.countryName })}
            </Button>
          </div>
        ) : richCatalogs.length > 0 ? (
          // Os botões só ficam ao lado do texto quando cabem todos; senão descem e quebram de linha
          <div
            className="flex flex-wrap items-center gap-3 rounded-2xl border border-seagreen/35 bg-seagreen-soft/60 px-4 py-3"
            data-testid="discover-country-guide-banner"
          >
            <div className="min-w-0 flex-[1_1_20rem] space-y-0.5">
              <p className="font-serif text-base font-bold text-ink flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-seagreen shrink-0" />
                {t('discover.guide.availableGuidesTitle')}
              </p>
              <p className="text-xs text-ink-muted">
                {t('discover.guide.availableGuidesSubtitle')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {richCatalogs.map((cat) => (
                <Button
                  key={guideCodeOf(cat)}
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setGuideCatalog(cat)}
                  data-testid={`discover-open-country-guide-${guideCodeOf(cat)}`}
                >
                  <Compass className="h-3.5 w-3.5" />
                  {cat.countryName}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        {/* Filtros de quem viaja: com quem, o que quer, o que não quer e os limites */}
        <section
          className="rounded-2xl border border-line bg-surface p-3.5 sm:p-4 shadow-[var(--shadow-paper-sm)] space-y-3"
          data-testid="discover-scoring-panel"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-serif text-base font-bold text-ink flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-terracotta" />
                {t('preferences.title')}
              </h3>
              <p className="text-[11px] text-ink-muted">{t('preferences.subtitle')}</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant={showPreferences ? 'secondary' : 'primary'}
              aria-expanded={showPreferences}
              onClick={() => setShowPreferences((v) => !v)}
              data-testid="discover-preferences-toggle"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {t(showPreferences ? 'preferences.close' : 'preferences.open')}
            </Button>
          </div>

          {showPreferences ? (
            <PreferencesPanel prefs={prefs} onUpdate={updatePrefs} themeCounts={themeCounts} />
          ) : (
            <PreferencesSummary prefs={prefs} />
          )}

          <div className="flex flex-wrap items-center gap-1.5 border-t border-line/70 pt-3">
            <Select
              value={profileMonth === null ? 'any' : String(profileMonth)}
              onChange={(e) =>
                setProfileMonth(e.target.value === 'any' ? null : Number(e.target.value))
              }
              aria-label={t('discover.profile.monthLabel')}
              className="h-9 w-auto min-w-[130px] text-xs"
              data-testid="discover-profile-month-select"
            >
              <option value="any">{t('discover.profile.anyMonth')}</option>
              {MONTH_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {t('discover.profile.month')}: {getMonthShortLabelPt(m).toUpperCase()}
                </option>
              ))}
            </Select>

            <button
              type="button"
              aria-pressed={prefs.hasCar}
              onClick={() => void updatePrefs((c) => ({ ...c, hasCar: !c.hasCar }))}
              data-testid="discover-toggle-car"
              className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer ${
                prefs.hasCar
                  ? 'border-seagreen bg-seagreen text-white'
                  : 'border-line bg-surface-muted text-ink-muted hover:text-ink'
              }`}
            >
              <Car className="h-3.5 w-3.5" />
              {t('discover.profile.hasCar')}
            </button>

            <button
              type="button"
              aria-pressed={rainyDayMode}
              onClick={() => setRainyDayMode((v) => !v)}
              data-testid="discover-toggle-rain"
              className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer ${
                rainyDayMode
                  ? 'border-seagreen bg-seagreen text-white'
                  : 'border-line bg-surface-muted text-ink-muted hover:text-ink'
              }`}
            >
              <CloudRain className="h-3.5 w-3.5" />
              {t('discover.profile.rainyDay')}
            </button>
          </div>
        </section>

        {/* Confirmação flutuante: os cartões ficam longe do topo e um aviso lá em cima não era visto */}
        {toastInfo && (
          <div
            role="status"
            className="fixed inset-x-3 bottom-20 z-[60] mx-auto flex max-w-xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-seagreen/40 bg-surface-elevated px-4 py-3 text-sm text-ink shadow-[var(--shadow-paper-lg)] lg:bottom-6"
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
                      : `/trips/${tripId}?ideas=1`
                  }
                  data-testid="discover-open-itinerary-link"
                >
                  {t(toastInfo.date ? 'discover.actions.openItineraryDay' : 'discover.actions.openIdeas')}
                </Link>
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setToastInfo(null)}>
                {t('common.close')}
              </Button>
            </div>
          </div>
        )}

        {/* Filtros */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative sm:col-span-2 lg:col-span-2">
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
            onChange={(e) => void handleSelectCountry(e.target.value)}
            aria-label={t('discover.allCountries')}
            data-testid="discover-country-select"
          >
            <option value="all">{t('discover.allCountries')}</option>
            {countryOptions.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.name}
                {!opt.downloaded && indexEntries.length > 0 ? ' (baixar)' : ''}
              </option>
            ))}
          </Select>

          {availableRegions.length > 0 ? (
            <Select
              value={regionFilter}
              onChange={(e) => {
                setRegionFilter(e.target.value);
                setCityFilter('all');
              }}
              aria-label={t('discover.allRegions')}
              data-testid="discover-region-select"
            >
              <option value="all">{t('discover.allRegions')}</option>
              {availableRegions.map((reg) => (
                <option key={reg.id} value={reg.id}>
                  {reg.name}
                </option>
              ))}
            </Select>
          ) : (
            <Select
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              aria-label={t('discover.allCities')}
              data-testid="discover-city-select"
            >
              <option value="all">{t('discover.allCities')}</option>
              {cityIsMissing && <option value={cityFilter}>{cityFilter}</option>}
              {availableCities.map((city) => (
                <option key={city.name} value={city.name}>
                  {city.name} ({city.count})
                </option>
              ))}
            </Select>
          )}

        </div>

        {/* Se o país tiver regiões (ex.: Bósnia), ainda manter seletor de cidade + ordenação */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <div className="flex flex-wrap items-center gap-2.5">
            <span data-testid="discover-results-count">
              {t('discover.resultsCount', { count: scoredFilteredPlaces.length })}
            </span>

            {availableRegions.length > 0 && (
              <Select
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                aria-label={t('discover.allCities')}
                className="h-8 w-auto min-w-[160px] text-xs"
                data-testid="discover-city-select"
              >
                <option value="all">{t('discover.allCities')}</option>
                {cityIsMissing && <option value={cityFilter}>{cityFilter}</option>}
                {availableCities.map((city) => (
                  <option key={city.name} value={city.name}>
                    {city.name} ({city.count})
                  </option>
                ))}
              </Select>
            )}

            {selectedCityHasDayTrips && (
              <label
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink cursor-pointer"
                data-testid="discover-include-daytrips-toggle"
              >
                <input
                  type="checkbox"
                  checked={includeDayTrips}
                  onChange={(e) => setIncludeDayTrips(e.target.checked)}
                  className="h-3.5 w-3.5 accent-terracotta"
                />
                <span>{t('discover.includeDayTrips')}</span>
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'score' | 'fame')}
              aria-label={t('discover.sortLabel')}
              className="h-8 w-auto text-xs"
              data-testid="discover-sort-select"
            >
              <option value="score">{t('discover.sortByScore')}</option>
              <option value="fame">{t('discover.sortByFame')}</option>
            </Select>

            {(countryFilter !== 'all' ||
              regionFilter !== 'all' ||
              cityFilter !== 'all' ||
              countActivePreferences(prefs) > 0 ||
              searchText) && (
              <button
                type="button"
                onClick={() => {
                  setCountryFilter('all');
                  setRegionFilter('all');
                  setCityFilter('all');
                  setSearchText('');
                  void updatePrefs(() => DEFAULT_TRAVELER_PREFERENCES);
                }}
                className="text-terracotta hover:underline font-medium cursor-pointer"
              >
                {t('discover.clearFilters')}
              </button>
            )}
          </div>
        </div>

        {/* Conteúdo: Lista ou Mapa */}
        {loading || (selectedGuideIsMissing && downloadingCountry) ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="h-72 animate-pulse rounded-2xl border border-line bg-surface-muted/60"
              />
            ))}
          </div>
        ) : selectedGuideIsMissing ? (
          <div data-testid="discover-country-needs-download">
            <EmptyState
              title={t('discover.offlinePacks.countryMissingTitle', {
                country: countryName(countryFilter),
              })}
              description={t('discover.offlinePacks.countryMissingDesc')}
              illustration="compass"
              action={
                <Button
                  type="button"
                  size="lg"
                  onClick={() => void downloadSelectedCountry(countryFilter)}
                  data-testid="discover-country-download-btn"
                >
                  <Download className="h-4 w-4" />
                  {t('discover.offlinePacks.countryDownloadBtn')}
                </Button>
              }
            />
          </div>
        ) : (allPlaces.length === 0 || cityGuideIsMissing) &&
          tripOfflineSummary.missing.length > 0 ? (
          <Card data-testid="discover-empty-needs-download">
            <CardContent className="p-6 sm:p-8 text-center max-w-xl mx-auto space-y-4">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-terracotta/15 text-terracotta">
                <Download className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-serif text-xl font-bold text-ink">
                  {t('discover.offlinePacks.emptyNeedsDownloadTitle')}
                </h3>
                <p className="text-sm text-ink-muted">
                  {t('discover.offlinePacks.emptyNeedsDownloadDesc', {
                    countries: tripOfflineSummary.missing.map((e) => e.name).join(', '),
                    size: formatPackSize(tripOfflineSummary.missingBytes),
                  })}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Button
                  type="button"
                  size="lg"
                  disabled={downloadingAllMissing}
                  onClick={() => void handleDownloadAllMissingTrip()}
                  data-testid="discover-empty-download-all-btn"
                >
                  <Download className="h-4 w-4" />
                  {downloadingAllMissing
                    ? t('discover.offlinePacks.downloading')
                    : t('discover.offlinePacks.downloadTripBtn', {
                        size: formatPackSize(tripOfflineSummary.missingBytes),
                      })}
                </Button>
                <Button
                  type="button"
                  size="lg"
                  variant="secondary"
                  onClick={() => setOfflineGuidesOpen(true)}
                >
                  {t('discover.offlinePacks.openManagerShort')}
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : scoredFilteredPlaces.length === 0 ? (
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
              {selectedMapScored ? (
                <DiscoverPlaceCard
                  place={selectedMapScored.place}
                  scoreResult={selectedMapScored.score}
                  onOpenDetails={() => setDetailTarget(selectedMapScored)}
                  onAddToItinerary={openAddDayModal}
                  onSendToIdeas={(p) => void persistRecommendationToTrip(p, null)}
                  savedDate={savedDates.get(selectedMapScored.place.wikidataId)}
                  saving={savingPlace}
                />
              ) : (
                <Card>
                  <CardContent className="p-5 text-center space-y-2">
                    <Compass className="h-8 w-8 text-terracotta mx-auto" />
                    <p className="font-serif text-base font-semibold text-ink">
                      {t('discover.mapHint.title')}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {t('discover.mapHint.description')}
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
              data-testid="discover-cards-grid"
            >
              {scoredFilteredPlaces.slice(0, visibleLimit).map((entry) => (
                <DiscoverPlaceCard
                  key={entry.place.wikidataId}
                  place={entry.place}
                  scoreResult={entry.score}
                  onOpenDetails={() => setDetailTarget(entry)}
                  onAddToItinerary={openAddDayModal}
                  onSendToIdeas={(p) => void persistRecommendationToTrip(p, null)}
                  savedDate={savedDates.get(entry.place.wikidataId)}
                  saving={savingPlace}
                />
              ))}
            </div>
            {scoredFilteredPlaces.length > visibleLimit && (
              <div className="flex justify-center pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setVisibleLimit((prev) => prev + 36)}
                  data-testid="discover-show-more-btn"
                >
                  {t('discover.showMore', {
                    remaining: scoredFilteredPlaces.length - visibleLimit,
                  })}
                </Button>
              </div>
            )}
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

      {/* Modal Gerenciar Guias Offline por País */}
      <OfflineGuidesModal
        open={offlineGuidesOpen}
        onOpenChange={setOfflineGuidesOpen}
        indexEntries={indexEntries}
        downloadedMetas={downloadedMetas}
        tripCountryCodes={tripCountryCodes}
        tripStopsByCountry={tripStopsByCountry}
        onPacksChanged={() => reloadCatalogsState({ allowAutoDownload: false })}
      />

      {/* Modal Guia Completo do País (Mês a mês, Regiões, Prático, Comida, Filmes/Livros) */}
      <CountryGuideModal
        open={guideCatalog !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setGuideCatalog(null);
        }}
        catalog={guideCatalog}
        initialMonth={profileMonth}
        onSelectRegion={(cc, regId) => {
          setCountryFilter(cc);
          setRegionFilter(regId);
          setCityFilter('all');
        }}
      />

      {/* Modal Detalhes do Lugar + Composição da Nota 0-100 */}
      <PlaceDetailModal
        open={detailTarget !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDetailTarget(null);
        }}
        place={detailTarget?.place ?? null}
        scoreResult={detailTarget?.score ?? null}
        onAddToItinerary={openAddDayModal}
        onSendToIdeas={(p) => void persistRecommendationToTrip(p, null)}
        alreadySaved={detailTarget ? savedDates.has(detailTarget.place.wikidataId) : false}
        saving={savingPlace}
      />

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
  scoreResult,
  onOpenDetails,
  onAddToItinerary,
  onSendToIdeas,
  savedDate,
  saving,
}: {
  place: RecommendationPlace;
  scoreResult: PlaceScoreResult;
  onOpenDetails: () => void;
  onAddToItinerary: (place: RecommendationPlace) => void;
  onSendToIdeas: (place: RecommendationPlace) => void;
  /** Dia em que o lugar já está, `null` se está nas ideias, `undefined` se não foi salvo */
  savedDate: string | null | undefined;
  saving: boolean;
}) {
  const { t } = useTranslation();
  const [imgFailed, setImgFailed] = useState(false);

  const gmapsUrl = buildGoogleMapsPlaceUrl(place);
  const costLabel = place.logistics ? formatCostLabel(place.logistics, t) : null;

  return (
    <Card
      className="flex flex-col overflow-hidden h-full"
      data-testid={`discover-card-${place.wikidataId}`}
    >
      {/* Foto ou capa editorial offline */}
      <button
        type="button"
        onClick={onOpenDetails}
        className="relative h-44 w-full bg-surface-muted overflow-hidden border-b border-line text-left cursor-pointer group"
      >
        {place.photoUrl && !imgFailed ? (
          <img
            src={photoSrc(place.photoUrl)}
            alt={place.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-surface-muted to-paper px-4 text-center">
            <Compass className="h-7 w-7 text-terracotta/70" />
            <span className="font-serif text-xs italic text-ink-muted">{place.city}</span>
          </div>
        )}

        {/* Selos esquerda (fama / UNESCO) */}
        <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5 max-w-[70%]">
          {place.automatic ? (
            <Badge variant="default" className="bg-surface/95 backdrop-blur-xs">
              {t(place.highlight ? 'discover.automatic.highlight' : 'discover.automatic.badge')}
            </Badge>
          ) : (
            <Badge variant={fameBadgeVariant(displayFameTier(place))} className="bg-surface/95 backdrop-blur-xs">
              <Sparkles className="h-3 w-3" />
              {t(`discover.fame.${displayFameTier(place)}`)}
            </Badge>
          )}
          {place.isUnesco && (
            <Badge variant="amber" className="bg-surface/95 backdrop-blur-xs">
              <Award className="h-3 w-3" />
              UNESCO
            </Badge>
          )}
        </div>

        {/* Nota personalizada 0-100 no canto superior direito */}
        {!place.automatic && (
          <div className="absolute right-2.5 top-2.5">
            <Badge
              variant={scoreBadgeVariant(scoreResult)}
              className="font-bold shadow-sm backdrop-blur-xs"
              data-testid={`discover-score-badge-${place.wikidataId}`}
            >
              {t('discover.score.badge', { score: scoreResult.total })}
            </Badge>
          </div>
        )}
      </button>

      <CardContent className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-2">
          <div>
            <button
              type="button"
              onClick={onOpenDetails}
              className="text-left hover:text-terracotta transition-colors cursor-pointer"
            >
              <h3 className="font-serif text-base font-bold text-ink leading-snug">
                {place.name}
              </h3>
            </button>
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
            {place.tide && (
              <Badge variant="amber" className="mt-1.5 text-[10px]">
                <Waves className="h-2.5 w-2.5" />
                {t('discover.tide.badge')}
              </Badge>
            )}
          </div>

          {/* Motivos e alertas da nota 0-100 */}
          {(scoreResult.reasons.length > 0 || scoreResult.warnings.length > 0) && (
            <div className="flex flex-wrap gap-1">
              {scoreResult.warnings.map((w) => (
                <Badge key={w} variant="danger" className="text-[10px]">
                  <AlertTriangle className="h-2.5 w-2.5" />
                  {w}
                </Badge>
              ))}
              {scoreResult.reasons.slice(0, 2).map((r) => (
                <Badge key={r} variant="seagreen" className="text-[10px]">
                  {r}
                </Badge>
              ))}
            </div>
          )}

          {place.summary && (
            <p className="text-xs leading-relaxed text-ink-muted line-clamp-3">
              {place.summary}
            </p>
          )}

          {/* Metadados logísticos (duração, custo, distância bate-volta ou sitelinks v1) */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
            {place.logistics ? (
              <>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {formatDurationShort(place.logistics.durationMinutes)}
                </span>
                {costLabel && (
                  <>
                    <span>·</span>
                    <span>{costLabel}</span>
                  </>
                )}
                {place.isOutsideBaseCity && place.baseCity && place.distanceFromBaseKm ? (
                  <>
                    <span>·</span>
                    <span>
                      {t('discover.score.outsideCity', {
                        km: place.distanceFromBaseKm,
                        base: place.baseCity,
                      })}
                    </span>
                  </>
                ) : null}
              </>
            ) : (
              <span className="inline-flex items-center gap-1">
                <BookOpen className="h-3 w-3" />
                {t('discover.languagesCount', { count: place.sitelinks })}
              </span>
            )}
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
          <div className="grid grid-cols-[1fr_auto] gap-1.5">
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
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={onOpenDetails}
              data-testid={`discover-details-${place.wikidataId}`}
            >
              <Info className="h-3.5 w-3.5" />
              {t('discover.score.detailsBtn')}
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={saving || savedDate !== undefined}
              onClick={() => onSendToIdeas(place)}
              title={t('discover.actions.saveIdeaHint')}
              data-testid={`discover-add-ideas-${place.wikidataId}`}
            >
              {savedDate === undefined ? (
                <Lightbulb className="h-3.5 w-3.5" />
              ) : (
                <Check className="h-3.5 w-3.5 text-seagreen" />
              )}
              {savedDate === undefined
                ? t('discover.actions.saveIdea')
                : savedDate === null
                  ? t('discover.actions.savedIdea')
                  : t('discover.actions.inItinerary', { date: formatShortDate(savedDate) })}
            </Button>
            {gmapsUrl && (
              <Button asChild size="sm" variant="ghost">
                <a
                  href={gmapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid={`discover-gmaps-${place.wikidataId}`}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Google Maps
                </a>
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
