import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarPlus, Check, Download } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import {
  evaluateTripHealth,
  formatShortDate,
  getTripDates,
  normalizeToPlaceCategory,
  orderKeyBetween,
  preferencesToScoringProfile,
  scorePlaceForTraveler,
  type PlaceScoreResult,
} from '@bordo/core';
import { showToast } from '@/components/feedback/feedback';
import { EmptyState } from '@/components/signature/EmptyState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Select } from '@/components/ui/input';
import { db } from '@/db/database';
import { createRecord } from '@/db/mutations';
import { useTravelerPreferences } from '@/features/preferences/preferencesStore';
import { TripShellLayout } from '@/features/itinerary/TripShellLayout';
import { guideCityFor } from '@/geocoding/guideCities';
import {
  detectNetworkAutoDownloadPolicy,
  detectTripCountryCodes,
  downloadCountryPack,
  formatCountryNamePt,
  formatPackSize,
  getLocalCountryPack,
  guideCodeOf,
  guideCodesForPoint,
  listDownloadedCountryPacks,
  loadAllRecommendations,
  loadCountriesIndex,
  loadDownloadedRecommendations,
  SUPPORTED_RECOMMENDATION_COUNTRIES,
  type CountryIndexEntry,
  type CountryRecommendationCatalog,
  type DownloadedPackMeta,
  type RecommendationPlace,
} from './catalog';
import { guideNotes } from './catalogCandidates';
import { CityPage } from './CityPage';
import { CountryPage } from './CountryPage';
import { citiesOfGuide, coverOfGuide } from './covers';
import { DiscoverHome, type HomeCountry } from './DiscoverHome';
import { OfflineGuidesModal } from './OfflineGuidesModal';
import type { PlaceActions } from './PlaceCard';
import { PlaceDetailModal } from './PlaceDetailModal';
import type { TravelerFilters } from './PlacesBrowser';
import { useDiscoverRoute } from './useDiscoverRoute';
import { WorldMapPage } from './WorldMapPage';

interface ScoredDiscoverPlace {
  place: RecommendationPlace;
  score: PlaceScoreResult;
}

export function DiscoverPage() {
  const { tripId = '' } = useParams();
  const { route, go } = useDiscoverRoute();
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
  const [loading, setLoading] = useState(true);
  const [offlineGuidesOpen, setOfflineGuidesOpen] = useState(false);
  const [downloadingCountry, setDownloadingCountry] = useState<string | null>(null);

  // Gosto e limites de quem viaja (salvos na viagem e usados também no Autoplanejar)
  const { prefs, update: updatePrefs } = useTravelerPreferences(tripId);
  const [profileMonth, setProfileMonth] = useState<number | null>(null);
  const [monthInitialized, setMonthInitialized] = useState(false);
  const [rainyDayMode, setRainyDayMode] = useState(false);

  // Modal escolher dia para adicionar ao roteiro
  const [pendingPlace, setPendingPlace] = useState<RecommendationPlace | null>(null);
  const [chosenDay, setChosenDay] = useState('');
  const [savingPlace, setSavingPlace] = useState(false);

  const [detailTarget, setDetailTarget] = useState<ScoredDiscoverPlace | null>(null);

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

  const scoreOf = useCallback(
    (place: RecommendationPlace) => scorePlaceForTraveler(place, scoringProfile),
    [scoringProfile],
  );

  const catalogByCode = useMemo(
    () => new Map(catalogs.map((catalog) => [guideCodeOf(catalog), catalog])),
    [catalogs],
  );

  /** Cidades da viagem com o nome e o guia em que o Descobrir as conhece */
  const tripStays = useMemo(
    () =>
      (destinations ?? []).map((destination) => {
        const codes = guideCodesForPoint(destination, indexEntries);
        const code = codes.find((c) => catalogByCode.has(c)) ?? codes[0]!;
        const places = catalogByCode.get(code)?.places;
        return {
          destination,
          code,
          city: (places && guideCityFor(destination, places)) ?? destination.name,
        };
      }),
    [destinations, indexEntries, catalogByCode],
  );
  const tripCityKeys = useMemo(
    () => new Set(tripStays.map((stay) => `${stay.code}|${stay.city}`)),
    [tripStays],
  );

  // "Descobrir em…" do roteiro traz só a cidade, com o nome salvo na viagem
  const { guideCode, cityName } = useMemo(() => {
    if (route.guide || !route.city) return { guideCode: route.guide, cityName: route.city };
    const stay = tripStays.find(
      ({ destination, city }) => destination.name === route.city || city === route.city,
    );
    if (stay) return { guideCode: stay.code, cityName: stay.city };
    const owner = catalogs.find((c) => citiesOfGuide(c).some((city) => city.name === route.city));
    return { guideCode: owner ? guideCodeOf(owner) : null, cityName: route.city };
  }, [route.guide, route.city, tripStays, catalogs]);
  const activeCatalog = guideCode ? (catalogByCode.get(guideCode) ?? null) : null;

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
            rec.address ?? `${rec.city}, ${formatCountryNamePt(rec.countryCode)}`,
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

  const [downloadingAllMissing, setDownloadingAllMissing] = useState(false);

  const handleDownloadAllMissingTrip = async () => {
    if (tripOfflineSummary.missing.length === 0 || downloadingAllMissing) return;
    setDownloadingAllMissing(true);
    try {
      for (const entry of tripOfflineSummary.missing) {
        setDownloadingCountry(entry.code);
        await downloadCountryPack(entry.code, entry);
      }
      await reloadCatalogsState({ allowAutoDownload: false });
    } finally {
      setDownloadingCountry(null);
      setDownloadingAllMissing(false);
    }
  };

  const downloadGuide = useCallback(
    async (code: string, name: string) => {
      setDownloadingCountry(code);
      try {
        // Sem passar a entrada da lista: ela pode nem ter chegado, e o download busca a sua. Logo ao
        // abrir a tela, o guia também pode já estar no aparelho e só não ter sido lido ainda.
        if (!(await getLocalCountryPack(code))) await downloadCountryPack(code);
        await reloadCatalogsState({ allowAutoDownload: false });
      } catch {
        showToast(t('discover.offlinePacks.countryDownloadFailed', { country: name }));
      } finally {
        // Se a pessoa já escolheu outro país, o aviso na tela é o dele
        setDownloadingCountry((current) => (current === code ? null : current));
      }
    },
    [reloadCatalogsState, t],
  );

  // Abrir um país é pedir o guia dele. Uma tentativa por abertura: se falhar, a tela oferece outra.
  // A cidade vinda do roteiro não pede nada sozinha: ali a pessoa escolheu a cidade, não o download.
  const askedGuide = useRef<string | null>(null);
  const openGuideName = route.guide ? countryName(route.guide) : '';
  useEffect(() => {
    if (!route.guide) {
      askedGuide.current = null;
      return;
    }
    if (askedGuide.current === route.guide || catalogByCode.has(route.guide)) return;
    askedGuide.current = route.guide;
    void downloadGuide(route.guide, openGuideName);
  }, [route.guide, catalogByCode, downloadGuide, openGuideName]);

  const homeCountries = useMemo<HomeCountry[]>(() => {
    const inTrip = new Set(tripCountryCodes);
    // Os países da viagem seguem a ordem das cidades dela, não a da lista de guias
    const stayOrder = new Map<string, number>();
    for (const [index, stay] of tripStays.entries()) {
      if (!stayOrder.has(stay.code)) stayOrder.set(stay.code, index);
    }
    return countryOptions.map(({ code, name, downloaded, entry }) => ({
      code,
      name,
      continent: entry?.continent ?? null,
      placesCount: entry?.placesCount ?? catalogByCode.get(code)?.places.length ?? 0,
      downloaded: downloaded || indexEntries.length === 0,
      cover: coverOfGuide(entry, catalogByCode.get(code)),
      tripOrder: inTrip.has(code) ? (stayOrder.get(code) ?? tripStays.length) : null,
      tripCities: [
        ...new Set(tripStays.filter((stay) => stay.code === code).map((stay) => stay.city)),
      ],
    }));
  }, [countryOptions, tripCountryCodes, tripStays, catalogByCode, indexEntries]);

  const filters: TravelerFilters = {
    prefs,
    updatePrefs,
    month: profileMonth,
    setMonth: setProfileMonth,
    rainyDay: rainyDayMode,
    setRainyDay: setRainyDayMode,
  };
  const actions: PlaceActions = {
    onOpen: (place, score) => setDetailTarget({ place, score }),
    onAddToItinerary: openAddDayModal,
    onSaveIdea: (place) => void persistRecommendationToTrip(place, null),
    savedDates,
    saving: savingPlace,
  };

  const goHome = () => go({});
  const openCountry = (code: string) => go({ guide: code });
  const openCity = (code: string, city: string) => go({ guide: code, city });

  const renderPage = (): ReactNode => {
    if (!route.guide && !route.city) {
      return (
        <DiscoverHome
          countries={homeCountries}
          entries={indexEntries}
          catalogs={catalogs}
          scoreOf={scoreOf}
          actions={actions}
          onOpenCountry={openCountry}
          onOpenCity={openCity}
          onOpenMap={() => go({ world: true })}
        />
      );
    }
    if (activeCatalog && cityName) {
      const stay = tripStays.find((s) => s.code === guideCode && s.city === cityName);
      return (
        <CityPage
          key={`${guideCode}|${cityName}`}
          catalog={activeCatalog}
          cityName={cityName}
          stay={
            stay
              ? t('discover.city.dates', {
                  from: formatShortDate(stay.destination.arrivalDate),
                  to: formatShortDate(stay.destination.departureDate),
                })
              : null
          }
          filters={filters}
          actions={actions}
          onHome={goHome}
          onOpenCountry={openCountry}
          onOpenCity={(city) => openCity(city.guideCode, city.name)}
        />
      );
    }
    if (activeCatalog) {
      const code = guideCodeOf(activeCatalog);
      return (
        <CountryPage
          key={code}
          catalog={activeCatalog}
          cover={coverOfGuide(
            indexEntries.find((entry) => entry.code === code),
            activeCatalog,
          )}
          tab={route.tab}
          regionId={route.region}
          filters={filters}
          actions={actions}
          onTab={(tab) => go({ guide: code, tab }, { replace: true })}
          onOpenCity={(city) => openCity(code, city.name)}
          onRegion={(region) => go({ guide: code, tab: 'places', region })}
          onHome={goHome}
        />
      );
    }
    if (loading || (guideCode && downloadingCountry === guideCode)) {
      return (
        <div className="space-y-6" aria-busy="true">
          {guideCode && downloadingCountry === guideCode && (
            <p className="text-base text-ink-muted" role="status">
              {t('discover.offlinePacks.downloadingCountry', { country: countryName(guideCode) })}
            </p>
          )}
          <div className="h-64 animate-pulse rounded-3xl bg-surface-muted sm:h-80" />
          <div className="grid grid-cols-2 gap-5 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="aspect-[4/3] animate-pulse rounded-2xl bg-surface-muted" />
            ))}
          </div>
        </div>
      );
    }
    const missing = indexEntries.find((entry) => entry.code === guideCode);
    return (
      <div data-testid="discover-country-needs-download">
        <EmptyState
          title={
            guideCode
              ? t('discover.offlinePacks.countryMissingTitle', { country: countryName(guideCode) })
              : t('discover.city.unknownTitle', { city: cityName })
          }
          description={
            guideCode
              ? t('discover.offlinePacks.countryMissingDesc')
              : t('discover.city.unknownText')
          }
          illustration="compass"
          action={
            <>
              {guideCode && (
                <Button
                  type="button"
                  size="lg"
                  onClick={() => void downloadGuide(guideCode, countryName(guideCode))}
                  data-testid="discover-country-download-btn"
                >
                  <Download className="h-4 w-4" />
                  {missing
                    ? t('discover.offlinePacks.downloadNowShort', {
                        size: formatPackSize(missing.sizeBytes),
                      })
                    : t('discover.offlinePacks.countryDownloadBtn')}
                </Button>
              )}
              <Button type="button" size="lg" variant="outline" onClick={goHome}>
                {t('discover.city.seeAllGuides')}
              </Button>
            </>
          }
        />
      </div>
    );
  };

  return (
    <TripShellLayout
      tripId={tripId}
      tripTitle={trip?.title ?? t('discover.tripFallback')}
      alertCount={alertCount}
      fullHeight={route.world}
    >
      {route.world ? (
        <WorldMapPage
          entries={indexEntries}
          catalogs={catalogs}
          tripCities={tripCityKeys}
          scoreOf={scoreOf}
          actions={actions}
          downloadingCode={downloadingCountry}
          onDownload={(code) => void downloadGuide(code, countryName(code))}
          onBack={goHome}
          onOpenGuide={openCountry}
          onOpenCity={openCity}
        />
      ) : (
        <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5 sm:px-6 sm:py-8">
          {tripOfflineSummary.missing.length > 0 && (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-soft px-4 py-3 text-sm text-ink"
              data-testid="discover-offline-missing-banner"
            >
              <span className="min-w-0 flex-1 basis-64">
                {t(
                  tripOfflineSummary.networkPolicy === 'ask_cellular'
                    ? 'discover.offlinePacks.cellularPrompt'
                    : 'discover.offlinePacks.askDownloadPrompt',
                  {
                    countries: tripOfflineSummary.missing.map((e) => e.name).join(', '),
                    size: formatPackSize(tripOfflineSummary.missingBytes),
                  },
                )}
              </span>
              <span className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={downloadingAllMissing}
                  onClick={() => void handleDownloadAllMissingTrip()}
                  data-testid="discover-offline-download-now-btn"
                >
                  <Download className="h-4 w-4" />
                  {downloadingAllMissing
                    ? t('discover.offlinePacks.downloading')
                    : t('discover.offlinePacks.downloadNowShort', {
                        size: formatPackSize(tripOfflineSummary.missingBytes),
                      })}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setOfflineGuidesOpen(true)}
                >
                  {t('discover.offlinePacks.openManagerShort')}
                </Button>
              </span>
            </div>
          )}

          {renderPage()}

          <footer
            className="mt-16 space-y-3 border-t border-line pt-6 text-sm text-ink-muted"
            data-testid="discover-attribution-footer"
          >
            {tripOfflineSummary.allReady && (
              <p data-testid="discover-offline-ready-pill">
                {t('discover.offlinePacks.readyBanner', {
                  countries: tripOfflineSummary.available.map((e) => e.name).join(', '),
                })}
              </p>
            )}
            {tripOfflineSummary.unsupported.length > 0 && (
              <p>
                {t('discover.offlinePacks.unsupportedNotice', {
                  countries: tripOfflineSummary.unsupported.map(formatCountryNamePt).join(', '),
                })}
              </p>
            )}
            <p>{t('discover.attribution.footer')}</p>
            <p className="flex flex-wrap gap-x-6">
              <button
                type="button"
                onClick={() => setOfflineGuidesOpen(true)}
                data-testid="discover-offline-guides-btn"
                className="min-h-11 cursor-pointer font-semibold text-ink underline-offset-4 hover:underline"
              >
                {t('discover.offlinePacks.button')}
              </button>
              <button
                type="button"
                onClick={() => setCreditsOpen(true)}
                data-testid="discover-credits-btn"
                className="min-h-11 cursor-pointer font-semibold text-ink underline-offset-4 hover:underline"
              >
                {t('discover.attribution.button')}
              </button>
            </p>
          </footer>
        </div>
      )}

      {/* Confirmação flutuante: os cartões ficam longe do topo e um aviso lá em cima não era visto */}
      {toastInfo && (
        <div
          role="status"
          className="fixed inset-x-3 bottom-20 z-[60] mx-auto flex max-w-xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-elevated px-4 py-3 text-sm text-ink shadow-[var(--shadow-paper-lg)] lg:bottom-6"
          data-testid="discover-added-toast"
        >
          <div className="flex min-w-0 items-center gap-2 font-medium">
            <Check className="h-4 w-4 shrink-0 text-seagreen" />
            <span>
              <strong>{toastInfo.placeName}</strong>:{' '}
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
                {t(
                  toastInfo.date
                    ? 'discover.actions.openItineraryDay'
                    : 'discover.actions.openIdeas',
                )}
              </Link>
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setToastInfo(null)}>
              {t('common.close')}
            </Button>
          </div>
        </div>
      )}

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
            <div>
              <p className="font-semibold text-ink">{t('discover.attribution.covers')}</p>
              <ul className="mt-1 space-y-1 text-xs">
                {homeCountries.map(
                  ({ code, name, cover }) =>
                    cover && (
                      <li key={code}>
                        {name}: {cover.place}.{' '}
                        {t('discover.attribution.photoCredit', {
                          author: cover.author ?? t('discover.attribution.unknownAuthor'),
                          license: cover.license ?? '',
                        })}
                      </li>
                    ),
                )}
              </ul>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </TripShellLayout>
  );
}
