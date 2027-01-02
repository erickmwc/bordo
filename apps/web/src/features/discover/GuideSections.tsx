import { AlertTriangle, BookOpen, ChevronDown, Film, MapPin, Music } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { getMonthShortLabelPt } from '@bordo/core';
import { photoSrc } from '@/config/services';
import { cn } from '@/lib/utils';
import type {
  CountryCulturalMediaItem,
  CountryFoodCultureItem,
  CountryMasterOverview,
  CountryMonthlyInfo,
} from './catalog';
import { researched, splitGuideNotes } from './guideNotesText';
import { monthRating } from './placeFormat';

const FOOD_TYPES = [
  'dish',
  'snack',
  'dessert',
  'coffee',
  'drink',
  'product',
  'shopping',
  'experience',
] as const;
const MEDIA_TYPES = ['film', 'series', 'documentary', 'book', 'music'] as const;
const MEDIA_TIERS = ['essential', 'worthwhile', 'if_time', null] as const;

/** "2026-12-23" → "Dez/2026" */
function monthAndYear(date: string): string {
  return `${getMonthShortLabelPt(Number(date.slice(5, 7)))}/${date.slice(0, 4)}`;
}

const RATING_COLORS = { great: 'bg-seagreen', good: 'bg-amber', poor: 'bg-line-strong' } as const;

function FilterRow<T extends string>({
  options,
  value,
  labelFor,
  onChange,
}: {
  options: readonly T[];
  value: T | null;
  labelFor: (option: T | null) => string;
  onChange: (option: T | null) => void;
}) {
  if (options.length < 2) return null;
  return (
    <div className="no-scrollbar -mx-4 flex gap-5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
      {[null, ...options].map((option) => (
        <button
          key={option ?? 'all'}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            'min-h-11 shrink-0 cursor-pointer text-sm font-medium underline-offset-8',
            value === option
              ? 'text-ink underline decoration-terracotta decoration-2'
              : 'text-ink-muted hover:text-ink',
          )}
        >
          {labelFor(option)}
        </button>
      ))}
    </div>
  );
}

function BulletList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="font-serif text-lg font-semibold text-ink">{title}</h4>
      <ul className="mt-2 space-y-2 text-[15px] leading-relaxed text-ink">
        {items.map((item) => (
          <li key={item} className="border-l-2 border-line-strong pl-3">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WhenToGoSection({
  months,
  initialMonth,
}: {
  months: CountryMonthlyInfo[];
  initialMonth: number | null;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(initialMonth ?? 5);
  const info = months.find((m) => m.month === selected) ?? months[0];
  if (!info) return null;

  return (
    <div className="space-y-8">
      <div>
        <div className="grid grid-cols-6 gap-1.5 lg:grid-cols-12">
          {months.map((m) => {
            const rating = monthRating(m.overallScore);
            const isSelected = m.month === info.month;
            return (
              <button
                key={m.month}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelected(m.month)}
                data-testid={`guide-month-${m.month}`}
                aria-label={`${t(`discover.guide.months.${m.month}`)}: ${t(`discover.guide.rating.${rating}`)}`}
                className={cn(
                  'flex min-h-16 cursor-pointer flex-col items-center justify-between rounded-xl px-1 py-2.5 transition-colors',
                  isSelected ? 'bg-ink text-paper' : 'bg-surface-muted/60 text-ink hover:bg-surface-muted',
                )}
              >
                <span className="text-sm font-semibold">{getMonthShortLabelPt(m.month)}</span>
                <span
                  className={cn('mt-2 h-1.5 w-8 max-w-full rounded-full', RATING_COLORS[rating])}
                />
              </button>
            );
          })}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
          {(['great', 'good', 'poor'] as const).map((rating) => (
            <li key={rating} className="inline-flex items-center gap-2">
              <span className={cn('h-1.5 w-5 rounded-full', RATING_COLORS[rating])} />
              {t(`discover.guide.rating.${rating}`)}
            </li>
          ))}
        </ul>
      </div>

      <div aria-live="polite">
        <h3 className="font-serif text-3xl font-semibold text-ink">
          {t(`discover.guide.months.${info.month}`)}
        </h3>
        <p className="mt-1 text-[15px] text-ink-muted">
          {[
            t(`discover.guide.rating.${monthRating(info.overallScore)}`),
            t('discover.guide.temperature', info.avgTempC),
            t(`discover.guide.crowd.${info.crowdLevel}`),
            t(`discover.guide.price.${info.priceLevel}`),
          ].join(' · ')}
        </p>
        <div className="mt-6 grid gap-8 md:grid-cols-3">
          <BulletList title={t('discover.guide.highlights')} items={info.highlights} />
          <BulletList title={t('discover.guide.warnings')} items={info.warnings} />
          <BulletList title={t('discover.guide.events')} items={info.events} />
        </div>
      </div>
    </div>
  );
}

export function FoodSection({ items }: { items: CountryFoodCultureItem[] }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<CountryFoodCultureItem['type'] | null>(null);
  const types = FOOD_TYPES.filter((type) => items.some((item) => item.type === type));
  const shown = filter ? items.filter((item) => item.type === filter) : items;

  return (
    <div className="space-y-4">
      <FilterRow
        options={types}
        value={filter}
        labelFor={(type) => t(`discover.guide.foodTypes.${type ?? 'all'}`)}
        onChange={setFilter}
      />
      <ul className="grid gap-x-12 md:grid-cols-2">
        {shown.map((item) => {
          const price = item.avgPriceBam ? `${item.avgPriceBam} KM` : item.avgPriceLocal;
          return (
            <li key={item.name} className="border-t border-line py-5">
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="font-serif text-xl font-semibold text-ink">{item.name}</h3>
                {price && (
                  <span className="shrink-0 text-sm font-medium tabular-nums text-ink-muted">
                    {price}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-[15px] leading-relaxed text-ink">{item.description}</p>
              {item.whereToTry && (
                <p className="mt-2 text-sm text-ink-muted">
                  {t('discover.guide.whereToTry')}: {item.whereToTry}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function HistorySection({
  items,
}: {
  items: NonNullable<CountryMasterOverview['historyTimeline']>;
}) {
  const { t } = useTranslation();
  return (
    <ol className="max-w-3xl border-l border-line-strong" data-testid="guide-history-panel">
      {items.map((item) => (
        <li key={`${item.period}-${item.title}`} className="relative pb-9 pl-6 last:pb-0 sm:pl-8">
          <span className="absolute -left-[5px] top-2 h-2.5 w-2.5 rounded-full bg-terracotta" />
          <p className="text-sm font-semibold text-terracotta-ink">{item.period}</p>
          <h3 className="mt-0.5 font-serif text-xl font-semibold text-ink">{item.title}</h3>
          <p className="mt-1.5 text-[15px] leading-relaxed text-ink">{item.summary}</p>
          {item.whereToSee && (
            <p className="mt-2 flex items-start gap-1.5 text-sm text-ink-muted">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {t('discover.guide.whereToSee')}: {item.whereToSee}
              </span>
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

function Topic({
  title,
  open = false,
  testId,
  children,
}: {
  title: string;
  open?: boolean;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <details open={open} data-testid={testId} className="group border-t border-line last:border-b">
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
        <h3 className="font-serif text-xl font-semibold text-ink">{title}</h3>
        <ChevronDown className="h-5 w-5 shrink-0 text-ink-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="max-w-3xl space-y-4 pb-7 text-[15px] leading-relaxed text-ink">{children}</div>
    </details>
  );
}

function Notes({ text }: { text: string }) {
  return splitGuideNotes(text).map((block, i) => (
    <div key={i}>
      {block.label && <h4 className="mb-0.5 font-semibold text-ink">{block.label}</h4>}
      <div className="space-y-2">
        {block.paragraphs.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
    </div>
  ));
}

export function PracticalSection({
  overview,
  countryCode,
}: {
  overview: CountryMasterOverview;
  countryCode: string;
}) {
  const { t } = useTranslation();
  const { currency, practicalInfo: info } = overview;
  const money = researched(currency.cashVsCardNotes);
  const border = researched(info.borderAndVisaNotes);
  const safety = researched(info.safetyNotes);
  const transport = researched(info.intercityTransport);
  const tide = researched(info.tideGuide);
  const english = researched(info.englishLevel);
  const voltage = researched(info.voltage);
  const sim = researched(info.esimOrSimTip);
  const plugs = info.plugTypes.filter((plug) => researched(plug));

  return (
    <div>
      <Topic title={t('discover.guide.currencyTitle')} open>
        <p className="font-semibold">
          {currency.code} ({currency.symbol})
          {currency.fixedPegToEur
            ? `. 1 EUR = ${currency.fixedPegToEur.toLocaleString('pt-BR')} ${currency.symbol}`
            : ''}
        </p>
        {money && <Notes text={money} />}
      </Topic>
      {border && (
        <Topic title={t('discover.guide.borderTitle')}>
          <Notes text={border} />
        </Topic>
      )}
      {safety && (
        <Topic title={t('discover.guide.safetyTitle')}>
          <Notes text={safety} />
        </Topic>
      )}
      {transport && (
        <Topic title={t('discover.guide.transportTitle')}>
          <Notes text={transport} />
        </Topic>
      )}
      {tide && (
        <Topic title={t('discover.guide.tideTitle')} testId="guide-tide" open>
          <Notes text={tide} />
        </Topic>
      )}
      <Topic title={t('discover.guide.languageTitle')}>
        <p>
          <strong>{info.languages.join(', ')}.</strong> {english}
        </p>
      </Topic>
      {(plugs.length > 0 || sim) && (
        <Topic title={t('discover.guide.connectivityTitle')}>
          {plugs.length > 0 && (
            <p>
              <strong>{t('discover.guide.plugs')}:</strong> {plugs.join(' / ')}
              {voltage && ` (${voltage})`}
            </p>
          )}
          {countryCode !== 'BR' && sim && (
            <p>
              <strong>{t('discover.guide.euRoaming')}:</strong>{' '}
              {t(info.euRoamingIncluded ? 'discover.guide.included' : 'discover.guide.notIncluded')}
            </p>
          )}
          {sim && <Notes text={sim} />}
        </Topic>
      )}
    </div>
  );
}

export function MediaSection({ items }: { items: CountryCulturalMediaItem[] }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<string | null>(null);
  const types = MEDIA_TYPES.filter((type) => items.some((item) => item.type === type));

  /** Obras em grupos de relevância; país ainda sem notas fica num grupo só, sem título */
  const groups = useMemo(() => {
    const shown = filter ? items.filter((item) => item.type === filter) : items;
    const sorted = [...shown].sort(
      (a, b) => (a.relevance?.order ?? 999) - (b.relevance?.order ?? 999),
    );
    return MEDIA_TIERS.map((tier) => ({
      tier,
      items: sorted.filter((item) => (item.relevance?.tier ?? null) === tier),
    })).filter((group) => group.items.length > 0);
  }, [items, filter]);
  const hasRelevance = items.some((item) => item.relevance);

  return (
    <div className="space-y-4" data-testid="guide-media-panel">
      <p className="max-w-2xl text-[15px] leading-relaxed text-ink-muted">
        {t('discover.guide.mediaSubtitle')}
        {hasRelevance && (
          <span data-testid="media-order-hint"> {t('discover.guide.mediaOrderHint')}</span>
        )}
      </p>
      <FilterRow
        options={types}
        value={filter as (typeof MEDIA_TYPES)[number] | null}
        labelFor={(type) => t(`discover.guide.mediaTypes.${type ?? 'all'}`)}
        onChange={setFilter}
      />
      <div className="space-y-12">
        {groups.map(({ tier, items: works }) => (
          <section key={tier ?? 'none'}>
            {tier && (
              <div data-testid={`media-tier-${tier}`} className="mb-4">
                <h3 className="font-serif text-2xl font-semibold text-ink">
                  {t(`discover.guide.mediaTiers.${tier}.title`)}
                </h3>
                <p className="text-sm text-ink-muted">
                  {t(`discover.guide.mediaTiers.${tier}.hint`)}
                </p>
              </div>
            )}
            <div className="grid gap-x-12 md:grid-cols-2">
              {works.map((item) => (
                <MediaItem key={`${item.type}-${item.title}`} item={item} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function MediaItem({ item }: { item: CountryCulturalMediaItem }) {
  const { t } = useTranslation();
  const isBook = item.type === 'book';
  const isMusic = item.type === 'music';
  const typeLabel = (MEDIA_TYPES as readonly string[]).includes(item.type)
    ? t(`discover.guide.mediaTypeOne.${item.type}`)
    : item.type;
  const episodes =
    item.episodes &&
    (item.episodeMinutes
      ? t('discover.guide.episodesWithMinutes', {
          count: item.episodes,
          minutes: item.episodeMinutes,
        })
      : t('discover.guide.episodes', { count: item.episodes }));

  return (
    <article className="flex gap-4 border-t border-line py-6">
      <MediaCover
        coverUrl={item.coverUrl}
        title={item.title}
        isSquare={isMusic}
        FallbackIcon={isBook ? BookOpen : isMusic ? Music : Film}
      />
      <div className="min-w-0 flex-1">
        <h4 className="font-serif text-lg font-semibold leading-snug text-ink">
          {item.relevance && `${item.relevance.order}. `}
          {item.title}
        </h4>
        <p className="mt-0.5 text-sm text-ink-muted">
          {[typeLabel, item.year, item.creator, episodes].filter(Boolean).join(' · ')}
        </p>
        {item.originalTitle && item.originalTitle !== item.title && (
          <p className="text-sm italic text-ink-muted">{item.originalTitle}</p>
        )}
        <p className="mt-2 text-[15px] leading-relaxed text-ink">{item.whyWatchOrRead}</p>

        {item.relatedPlaces && item.relatedPlaces.length > 0 && (
          <p className="mt-2 text-sm text-ink-muted">
            {t('discover.guide.relatedPlaces')} {item.relatedPlaces.join(', ')}
          </p>
        )}
        {item.availability && (
          <p className="mt-2 text-sm text-ink-muted" data-testid="media-availability">
            {t('discover.guide.whereToFind')}{' '}
            {item.availability.br ?? t('discover.guide.notFoundInBrazil')}{' '}
            {t('discover.guide.checkedAt', { date: monthAndYear(item.availability.checkedAt) })}
          </p>
        )}
        {item.contentWarning && (
          <p className="mt-2 flex items-start gap-1.5 text-sm text-ink">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-terracotta" />
            <span>
              {t('discover.guide.contentWarning')} {item.contentWarning}
            </span>
          </p>
        )}
        <div className="mt-1 flex flex-wrap gap-x-5">
          {mediaLinks(item).map(({ key, url, testId }) => (
            <a
              key={key}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={testId}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-terracotta-ink underline-offset-4 hover:underline"
            >
              {t(`discover.guide.${key}`)}
            </a>
          ))}
        </div>
      </div>
    </article>
  );
}

function mediaLinks(
  item: CountryCulturalMediaItem,
): Array<{ key: string; url: string; testId: string }> {
  const q = (...parts: Array<string | number | null | undefined>) =>
    encodeURIComponent(
      parts
        .map((part) => String(part ?? '').trim())
        .filter(Boolean)
        .join(' '),
    );
  const original = item.originalTitle || item.title;
  if (item.type === 'book') {
    return [
      {
        key: 'viewOnGoodreads',
        url: `https://www.goodreads.com/search?q=${q(original, item.creator)}`,
        testId: 'media-goodreads-link',
      },
    ];
  }
  if (item.type === 'music') {
    return [
      {
        key: 'listenSpotify',
        url: `https://open.spotify.com/search/${q(original, item.creator)}`,
        testId: 'media-spotify-link',
      },
      {
        key: 'listenYouTubeMusic',
        url: `https://music.youtube.com/search?q=${q(original, item.creator)}`,
        testId: 'media-ytmusic-link',
      },
    ];
  }
  if (!['film', 'series', 'documentary'].includes(item.type)) return [];
  return [
    {
      key: 'watchOnJustWatch',
      url: `https://www.justwatch.com/br/busca?q=${q(item.searchTitle ?? item.title)}`,
      testId: 'media-justwatch-link',
    },
    {
      key: 'watchTrailer',
      url: `https://www.youtube.com/results?search_query=${q(item.title, item.year, 'trailer')}`,
      testId: 'media-trailer-link',
    },
  ];
}

function MediaCover({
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
      className={cn(
        'flex w-20 shrink-0 items-center justify-center self-start overflow-hidden rounded-lg bg-surface-muted sm:w-24',
        isSquare ? 'aspect-square' : 'aspect-[2/3]',
      )}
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
        <FallbackIcon className="h-7 w-7 text-ink-muted/60" />
      )}
    </div>
  );
}
