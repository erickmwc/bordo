import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Clapperboard,
  Compass,
  CreditCard,
  ExternalLink,
  Film,
  Globe,
  Headphones,
  Landmark,
  MapPin,
  Music,
  Play,
  ShieldAlert,
  Sparkles,
  Thermometer,
  Train,
  Tv,
  Utensils,
  Waves,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getMonthShortLabelPt } from '@bordo/core';
import { photoSrc } from '@/config/services';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import {
  guideCodeOf,
  type CountryCulturalMediaItem,
  type CountryFoodCultureItem,
  type CountryRecommendationCatalog,
} from './catalog';

type GuideTab = 'calendar' | 'regions' | 'practical' | 'food' | 'history' | 'media';

const FOOD_TYPES: Array<'all' | CountryFoodCultureItem['type']> = [
  'all',
  'dish',
  'dessert',
  'coffee',
  'drink',
  'shopping',
  'experience',
];

const MEDIA_TYPES = ['all', 'film', 'series', 'documentary', 'book', 'music'] as const;
const MEDIA_TIERS = ['essential', 'worthwhile', 'if_time', null] as const;

/** "2026-12-23" → "Dez/2026" */
function monthAndYear(date: string): string {
  return `${getMonthShortLabelPt(Number(date.slice(5, 7)))}/${date.slice(0, 4)}`;
}

export function CountryGuideModal({
  open,
  onOpenChange,
  catalog,
  initialMonth,
  onSelectRegion,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  catalog: CountryRecommendationCatalog | null;
  initialMonth: number | null;
  onSelectRegion: (guideCode: string, regionId: string) => void;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<GuideTab>('calendar');
  const [selectedMonth, setSelectedMonth] = useState<number>(initialMonth ?? 5);
  const [foodFilter, setFoodFilter] = useState<'all' | CountryFoodCultureItem['type']>('all');
  const [mediaFilter, setMediaFilter] = useState<string>('all');

  const overview = catalog?.overview;
  const culturalMedia = useMemo<CountryCulturalMediaItem[]>(
    () => overview?.culturalMedia ?? [],
    [overview?.culturalMedia],
  );
  const history = overview?.historyTimeline ?? [];
  const historyCount = history.length;

  // Ao trocar de país no modal, evitar ficar preso numa aba que o outro guia não tem
  useEffect(() => {
    if (
      (tab === 'media' && culturalMedia.length === 0) ||
      (tab === 'history' && historyCount === 0)
    ) {
      setTab('calendar');
    }
    setMediaFilter('all');
  }, [catalog, culturalMedia.length, historyCount, tab]);

  const activeMonthInfo = useMemo(() => {
    if (!overview) return null;
    return (
      overview.monthlyCalendar.find((m) => m.month === selectedMonth) ??
      overview.monthlyCalendar[0] ??
      null
    );
  }, [overview, selectedMonth]);

  const filteredFood = useMemo(() => {
    if (!overview) return [];
    if (foodFilter === 'all') return overview.localFoodAndCulture;
    return overview.localFoodAndCulture.filter((item) => item.type === foodFilter);
  }, [overview, foodFilter]);

  const availableMediaTypes = useMemo(() => {
    const present = new Set(culturalMedia.map((m) => m.type));
    return MEDIA_TYPES.filter((mt) => mt === 'all' || present.has(mt));
  }, [culturalMedia]);

  /** Obras em grupos de relevância; país ainda sem notas fica num grupo só, sem título */
  const mediaGroups = useMemo(() => {
    const shown =
      mediaFilter === 'all' ? culturalMedia : culturalMedia.filter((m) => m.type === mediaFilter);
    const sorted = [...shown].sort(
      (a, b) => (a.relevance?.order ?? 999) - (b.relevance?.order ?? 999),
    );
    return MEDIA_TIERS.map((tier) => ({
      tier,
      items: sorted.filter((m) => (m.relevance?.tier ?? null) === tier),
    })).filter((group) => group.items.length > 0);
  }, [culturalMedia, mediaFilter]);
  const hasRelevance = culturalMedia.some((m) => m.relevance);

  if (!catalog || !overview) return null;

  const tabs: Array<readonly [GuideTab, typeof Calendar]> = [
    ['calendar', Calendar],
    ['regions', Compass],
    ['practical', ShieldAlert],
    ['food', Utensils],
    ...(historyCount > 0 ? ([['history', Landmark]] as const) : []),
    ...(culturalMedia.length > 0 ? ([['media', Clapperboard]] as const) : []),
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('discover.guide.bannerTitle', { country: catalog.countryName })}
        description={t('discover.guide.bannerSubtitle', {
          regionCount: overview.regions.length,
          foodCount: overview.localFoodAndCulture.length,
        })}
        className="max-w-3xl max-h-[88vh] overflow-y-auto"
      >
        <div className="space-y-4" data-testid="country-guide-modal">
          {/* Abas */}
          <div className="flex flex-wrap gap-1.5 border-b border-line pb-3">
            {tabs.map(([key, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                data-testid={`guide-tab-${key}`}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors cursor-pointer ${
                  tab === key
                    ? 'bg-terracotta text-white shadow-[var(--shadow-paper-sm)]'
                    : 'bg-surface-muted text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t(`discover.guide.tabs.${key}`)}
              </button>
            ))}
          </div>

          {/* 1. Mês a mês */}
          {tab === 'calendar' && activeMonthInfo && (
            <div className="space-y-4">
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                {overview.monthlyCalendar.map((m) => {
                  const isSelected = m.month === activeMonthInfo.month;
                  const scoreTone =
                    m.overallScore >= 8
                      ? 'text-seagreen'
                      : m.overallScore >= 6
                        ? 'text-ink'
                        : 'text-terracotta';
                  return (
                    <button
                      key={m.month}
                      type="button"
                      onClick={() => setSelectedMonth(m.month)}
                      data-testid={`guide-month-${m.month}`}
                      className={`rounded-xl border px-2 py-2 text-center transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-terracotta bg-terracotta/10 ring-1 ring-terracotta'
                          : 'border-line bg-paper/60 hover:bg-surface-muted'
                      }`}
                    >
                      <div className="text-[11px] font-semibold uppercase text-ink">
                        {getMonthShortLabelPt(m.month)}
                      </div>
                      <div className={`text-xs font-bold ${scoreTone}`}>{m.overallScore}/10</div>
                      <div className="text-[10px] text-ink-muted">
                        {m.avgTempC.min}°/{m.avgTempC.max}°
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-2xl border border-line bg-paper/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-serif text-lg font-bold text-ink">
                    {t(`discover.guide.months.${activeMonthInfo.month}`)} ·{' '}
                    {t('discover.guide.overallScore', { score: activeMonthInfo.overallScore })}
                  </h4>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="default">
                      <Thermometer className="h-3 w-3" />
                      {activeMonthInfo.avgTempC.min} °C a {activeMonthInfo.avgTempC.max} °C
                    </Badge>
                    <Badge
                      variant={
                        activeMonthInfo.crowdLevel === 'high'
                          ? 'terracotta'
                          : activeMonthInfo.crowdLevel === 'medium'
                            ? 'amber'
                            : 'seagreen'
                      }
                    >
                      {t(`discover.guide.crowd.${activeMonthInfo.crowdLevel}`)}
                    </Badge>
                    <Badge variant="default">
                      {t(`discover.guide.price.${activeMonthInfo.priceLevel}`)}
                    </Badge>
                  </div>
                </div>

                {activeMonthInfo.highlights.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-seagreen flex items-center gap-1">
                      <Sparkles className="h-3.5 w-3.5" />
                      {t('discover.guide.highlights')}
                    </p>
                    <ul className="list-disc pl-5 text-xs text-ink space-y-1">
                      {activeMonthInfo.highlights.map((h) => (
                        <li key={h}>{h}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {activeMonthInfo.warnings.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-terracotta flex items-center gap-1">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {t('discover.guide.warnings')}
                    </p>
                    <ul className="list-disc pl-5 text-xs text-ink-muted space-y-1">
                      {activeMonthInfo.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {activeMonthInfo.events.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-ink flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      {t('discover.guide.events')}
                    </p>
                    <ul className="list-disc pl-5 text-xs text-ink-muted space-y-1">
                      {activeMonthInfo.events.map((ev) => (
                        <li key={ev}>{ev}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. Regiões */}
          {tab === 'regions' && (
            <div className="space-y-3">
              {overview.regions.map((region) => (
                <div
                  key={region.id}
                  className="rounded-2xl border border-line bg-paper/70 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="font-serif text-base font-bold text-ink">{region.name}</h4>
                      <p className="text-xs text-ink-muted flex items-center gap-1 mt-0.5">
                        <MapPin className="h-3 w-3 text-terracotta" />
                        {t('discover.guide.bases')}: {region.baseCities.join(' · ')}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant="default">
                        {t('discover.guide.daysQuick', { days: region.recommendedDays.quick })}
                      </Badge>
                      <Badge variant="seagreen">
                        {t('discover.guide.daysIdeal', { days: region.recommendedDays.ideal })}
                      </Badge>
                      <Badge variant="default">
                        {t('discover.guide.daysDeep', { days: region.recommendedDays.deep })}
                      </Badge>
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-ink">{region.vibeSummary}</p>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    <strong>{t('discover.guide.transport')}:</strong> {region.transportFromCapital}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-ink-muted">
                      {t('discover.guide.bestMonths')}:{' '}
                      <strong className="text-ink">
                        {region.bestMonths.map((m) => getMonthShortLabelPt(m)).join(', ')}
                      </strong>
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        onSelectRegion(guideCodeOf(catalog), region.id);
                        onOpenChange(false);
                      }}
                    >
                      <Compass className="h-3.5 w-3.5" />
                      {t('discover.guide.filterRegionBtn')}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 3. Prático e dinheiro */}
          {tab === 'practical' && (
            <div className="space-y-3 text-xs leading-relaxed">
              <div className="rounded-2xl border border-line bg-paper/70 p-4 space-y-1.5">
                <h4 className="font-serif text-sm font-bold text-ink flex items-center gap-1.5">
                  <CreditCard className="h-4 w-4 text-terracotta" />
                  {t('discover.guide.currencyTitle')} ({overview.currency.code} /{' '}
                  {overview.currency.symbol}
                  {overview.currency.fixedPegToEur
                    ? ` · 1 EUR = ${overview.currency.fixedPegToEur} ${overview.currency.symbol}`
                    : ''}
                  )
                </h4>
                <p className="text-ink-muted">{overview.currency.cashVsCardNotes}</p>
              </div>

              <div className="rounded-2xl border border-line bg-paper/70 p-4 space-y-1.5">
                <h4 className="font-serif text-sm font-bold text-ink flex items-center gap-1.5">
                  <Train className="h-4 w-4 text-terracotta" />
                  {t('discover.guide.transportTitle')}
                </h4>
                <p className="text-ink-muted">{overview.practicalInfo.intercityTransport}</p>
              </div>

              <div className="rounded-2xl border border-line bg-paper/70 p-4 space-y-1.5">
                <h4 className="font-serif text-sm font-bold text-ink flex items-center gap-1.5">
                  <Globe className="h-4 w-4 text-terracotta" />
                  {t('discover.guide.borderTitle')}
                </h4>
                <p className="text-ink-muted">{overview.practicalInfo.borderAndVisaNotes}</p>
              </div>

              <div className="rounded-2xl border border-terracotta/30 bg-terracotta/5 p-4 space-y-1.5">
                <h4 className="font-serif text-sm font-bold text-ink flex items-center gap-1.5">
                  <ShieldAlert className="h-4 w-4 text-terracotta" />
                  {t('discover.guide.safetyTitle')}
                </h4>
                <p className="whitespace-pre-line text-ink">{overview.practicalInfo.safetyNotes}</p>
              </div>

              {overview.practicalInfo.tideGuide && (
                <div
                  className="rounded-2xl border border-line bg-paper/70 p-4 space-y-1.5"
                  data-testid="guide-tide"
                >
                  <h4 className="font-serif text-sm font-bold text-ink flex items-center gap-1.5">
                    <Waves className="h-4 w-4 text-terracotta" />
                    {t('discover.guide.tideTitle')}
                  </h4>
                  <p className="whitespace-pre-line text-ink-muted">
                    {overview.practicalInfo.tideGuide}
                  </p>
                </div>
              )}

              <div className="rounded-2xl border border-line bg-paper/70 p-4 space-y-1.5">
                <h4 className="font-serif text-sm font-bold text-ink">
                  {t('discover.guide.connectivityTitle')}
                </h4>
                <p className="text-ink-muted">
                  <strong>{t('discover.guide.languages')}:</strong>{' '}
                  {overview.practicalInfo.languages.join(', ')} —{' '}
                  {overview.practicalInfo.englishLevel}
                </p>
                <p className="text-ink-muted">
                  <strong>{t('discover.guide.plugs')}:</strong>{' '}
                  {overview.practicalInfo.plugTypes.join(' / ')} ({overview.practicalInfo.voltage})
                  {catalog.countryCode !== 'BR' && (
                    <>
                      {' '}
                      · <strong>{t('discover.guide.euRoaming')}:</strong>{' '}
                      {t(
                        overview.practicalInfo.euRoamingIncluded
                          ? 'discover.guide.included'
                          : 'discover.guide.notIncluded',
                      )}
                    </>
                  )}
                </p>
                <p className="text-ink-muted">{overview.practicalInfo.esimOrSimTip}</p>
              </div>
            </div>
          )}

          {/* 4. Comida e cultura */}
          {tab === 'food' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {FOOD_TYPES.map((ft) => (
                  <button
                    key={ft}
                    type="button"
                    onClick={() => setFoodFilter(ft)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      foodFilter === ft
                        ? 'border-terracotta bg-terracotta text-white'
                        : 'border-line bg-surface-muted text-ink-muted hover:text-ink'
                    }`}
                  >
                    {t(`discover.guide.foodTypes.${ft}`)}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredFood.map((item) => {
                  const priceStr = item.avgPriceBam
                    ? `${item.avgPriceBam} KM`
                    : (item.avgPriceLocal ?? null);
                  return (
                    <div
                      key={item.name}
                      className="rounded-2xl border border-line bg-paper/70 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-serif text-sm font-bold text-ink">{item.name}</h4>
                        {priceStr && <Badge variant="seagreen">{priceStr}</Badge>}
                      </div>
                      <p className="text-xs leading-relaxed text-ink-muted">{item.description}</p>
                      {item.whereToTry && (
                        <p className="text-[11px] text-ink">
                          <strong>{t('discover.guide.whereToTry')}:</strong> {item.whereToTry}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5. História em ordem, com o que dá para visitar */}
          {tab === 'history' && (
            <ol className="space-y-3" data-testid="guide-history-panel">
              {history.map((item) => (
                <li
                  key={`${item.period}-${item.title}`}
                  className="rounded-2xl border border-line bg-paper/70 p-4 space-y-1.5"
                >
                  <p className="text-[11px] font-semibold text-terracotta">{item.period}</p>
                  <h4 className="font-serif text-base font-bold text-ink">{item.title}</h4>
                  <p className="text-xs leading-relaxed text-ink">{item.summary}</p>
                  {item.whereToSee && (
                    <p className="text-xs text-ink-muted flex items-start gap-1">
                      <MapPin className="h-3 w-3 mt-0.5 shrink-0 text-terracotta" />
                      <span>
                        <strong>{t('discover.guide.whereToSee')}:</strong> {item.whereToSee}
                      </span>
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}

          {/* 6. Filmes, livros e música (Para entrar no clima) */}
          {tab === 'media' && culturalMedia.length > 0 && (
            <div className="space-y-3" data-testid="guide-media-panel">
              <p className="text-xs text-ink-muted">{t('discover.guide.mediaSubtitle')}</p>

              <div className="flex flex-wrap gap-1.5">
                {availableMediaTypes.map((mt) => (
                  <button
                    key={mt}
                    type="button"
                    onClick={() => setMediaFilter(mt)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      mediaFilter === mt
                        ? 'border-terracotta bg-terracotta text-white'
                        : 'border-line bg-surface-muted text-ink-muted hover:text-ink'
                    }`}
                  >
                    {t(`discover.guide.mediaTypes.${mt}`)}
                  </button>
                ))}
              </div>

              {hasRelevance && (
                <p className="text-xs text-ink-muted" data-testid="media-order-hint">
                  {t('discover.guide.mediaOrderHint')}
                </p>
              )}

              {mediaGroups.map(({ tier, items }) => (
                <section key={tier ?? 'none'} className="space-y-2">
                  {tier && (
                    <div data-testid={`media-tier-${tier}`}>
                      <h3 className="font-serif text-base font-bold text-ink">
                        {t(`discover.guide.mediaTiers.${tier}.title`)}
                      </h3>
                      <p className="text-xs text-ink-muted">
                        {t(`discover.guide.mediaTiers.${tier}.hint`)}
                      </p>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {items.map((item) => {
                      const TypeIcon =
                        item.type === 'book' ? BookOpen : item.type === 'music' ? Music : Film;
                      const typeLabel =
                        item.type === 'film' ||
                        item.type === 'series' ||
                        item.type === 'documentary' ||
                        item.type === 'book' ||
                        item.type === 'music'
                          ? t(`discover.guide.mediaTypes.${item.type}`)
                          : item.type;

                      const isVideo =
                        item.type === 'film' ||
                        item.type === 'series' ||
                        item.type === 'documentary';
                      const isBook = item.type === 'book';
                      const isMusic = item.type === 'music';

                      const searchTitle = item.title.trim();
                      const searchOriginalOrTitle = (item.originalTitle || item.title).trim();
                      const creatorClean = (item.creator || '').trim();
                      const justWatchUrl = `https://www.justwatch.com/br/busca?q=${encodeURIComponent(
                        item.searchTitle ?? searchTitle,
                      )}`;
                      const trailerUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
                        [searchTitle, item.year, 'trailer'].filter(Boolean).join(' '),
                      )}`;
                      const goodreadsUrl = `https://www.goodreads.com/search?q=${encodeURIComponent(
                        [searchOriginalOrTitle, creatorClean].filter(Boolean).join(' '),
                      )}`;
                      const spotifyUrl = `https://open.spotify.com/search/${encodeURIComponent(
                        [searchOriginalOrTitle, creatorClean].filter(Boolean).join(' '),
                      )}`;
                      const ytMusicUrl = `https://music.youtube.com/search?q=${encodeURIComponent(
                        [searchOriginalOrTitle, creatorClean].filter(Boolean).join(' '),
                      )}`;

                      return (
                        <div
                          key={`${item.type}-${item.title}`}
                          className="rounded-2xl border border-line bg-paper/70 p-3.5 flex flex-col justify-between gap-2.5"
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-start gap-3">
                              <MediaCoverThumb
                                coverUrl={item.coverUrl}
                                title={item.title}
                                isSquare={isMusic}
                                FallbackIcon={TypeIcon}
                              />

                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-start justify-between gap-1.5">
                                  <h4 className="font-serif text-sm font-bold text-ink leading-snug">
                                    {item.relevance && `${item.relevance.order}. `}
                                    {item.title}
                                    {item.year ? (
                                      <span className="font-sans text-xs font-normal text-ink-muted">
                                        {' '}
                                        ({item.year})
                                      </span>
                                    ) : null}
                                  </h4>
                                  <Badge variant="seagreen" className="shrink-0 text-[10px]">
                                    <TypeIcon className="h-3 w-3" />
                                    {typeLabel}
                                  </Badge>
                                </div>
                                {item.originalTitle && item.originalTitle !== item.title && (
                                  <p className="text-[11px] italic text-ink-muted truncate">
                                    {item.originalTitle}
                                  </p>
                                )}
                                {item.creator && (
                                  <p className="text-[11px] font-medium text-ink-muted">
                                    {item.creator}
                                  </p>
                                )}
                                {(item.relevance || item.episodes) && (
                                  <p className="text-[11px] text-ink-muted">
                                    {[
                                      item.relevance &&
                                        t('discover.guide.mediaScore', {
                                          score: item.relevance.total,
                                        }),
                                      item.episodes &&
                                        (item.episodeMinutes
                                          ? t('discover.guide.episodesWithMinutes', {
                                              count: item.episodes,
                                              minutes: item.episodeMinutes,
                                            })
                                          : t('discover.guide.episodes', { count: item.episodes })),
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </p>
                                )}
                              </div>
                            </div>

                            <p className="text-xs leading-relaxed text-ink">
                              {item.whyWatchOrRead}
                            </p>

                            {item.relatedPlaces && item.relatedPlaces.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                <span className="text-[10px] font-semibold text-ink-muted">
                                  {t('discover.guide.relatedPlaces')}
                                </span>
                                {item.relatedPlaces.map((rp) => (
                                  <span
                                    key={rp}
                                    className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[10px] text-ink"
                                  >
                                    {rp}
                                  </span>
                                ))}
                              </div>
                            )}

                            {item.availability && (
                              <p
                                className="text-[11px] text-ink-muted"
                                data-testid="media-availability"
                              >
                                <strong className="text-ink">
                                  {t('discover.guide.whereToFind')}
                                </strong>{' '}
                                {item.availability.br ?? t('discover.guide.notFoundInBrazil')}{' '}
                                {t('discover.guide.checkedAt', {
                                  date: monthAndYear(item.availability.checkedAt),
                                })}
                              </p>
                            )}

                            {item.contentWarning && (
                              <p className="text-[11px] text-terracotta flex items-start gap-1">
                                <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
                                <span>
                                  <strong>{t('discover.guide.contentWarning')}</strong>{' '}
                                  {item.contentWarning}
                                </span>
                              </p>
                            )}
                          </div>

                          {/* Botões externos diretos por tipo de obra */}
                          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-line/70">
                            {isVideo && (
                              <>
                                <a
                                  href={justWatchUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-testid="media-justwatch-link"
                                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-terracotta/40 bg-terracotta/10 px-2.5 py-1 text-[11px] font-semibold text-terracotta hover:bg-terracotta/20 transition-colors"
                                >
                                  <Tv className="h-3 w-3 shrink-0" />
                                  {t('discover.guide.watchOnJustWatch')}
                                  <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-75" />
                                </a>
                                <a
                                  href={trailerUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-testid="media-trailer-link"
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-muted transition-colors"
                                >
                                  <Play className="h-3 w-3 shrink-0 text-terracotta" />
                                  {t('discover.guide.watchTrailer')}
                                </a>
                              </>
                            )}

                            {isBook && (
                              <a
                                href={goodreadsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                data-testid="media-goodreads-link"
                                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-seagreen/40 bg-seagreen-soft/60 px-2.5 py-1 text-[11px] font-semibold text-seagreen hover:bg-seagreen-soft transition-colors"
                              >
                                <BookOpen className="h-3 w-3 shrink-0" />
                                {t('discover.guide.viewOnGoodreads')}
                                <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-75" />
                              </a>
                            )}

                            {isMusic && (
                              <>
                                <a
                                  href={spotifyUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-testid="media-spotify-link"
                                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-seagreen/40 bg-seagreen-soft/60 px-2.5 py-1 text-[11px] font-semibold text-seagreen hover:bg-seagreen-soft transition-colors"
                                >
                                  <Headphones className="h-3 w-3 shrink-0" />
                                  {t('discover.guide.listenSpotify')}
                                  <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-75" />
                                </a>
                                <a
                                  href={ytMusicUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-testid="media-ytmusic-link"
                                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-muted transition-colors"
                                >
                                  <Play className="h-3 w-3 shrink-0 text-terracotta" />
                                  {t('discover.guide.listenYouTubeMusic')}
                                  <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-75" />
                                </a>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function MediaCoverThumb({
  coverUrl,
  title,
  isSquare,
  FallbackIcon,
}: {
  coverUrl?: string | null;
  title: string;
  isSquare: boolean;
  FallbackIcon: typeof Film;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={`shrink-0 overflow-hidden rounded-xl border border-line bg-surface-muted flex items-center justify-center ${
        isSquare ? 'h-20 w-20' : 'h-24 w-16'
      }`}
    >
      {coverUrl && !failed ? (
        <img
          src={photoSrc(coverUrl)}
          alt={title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <FallbackIcon className="h-6 w-6 text-ink-muted/60" />
      )}
    </div>
  );
}
