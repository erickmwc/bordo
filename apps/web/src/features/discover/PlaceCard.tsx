import { AlertTriangle, Bookmark, Check, Plus, Waves } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatShortDate, type PlaceScoreResult } from '@bordo/core';
import { cn } from '@/lib/utils';
import type { RecommendationPlace } from './catalog';
import { CoverImage } from './CoverImage';
import { placeFacts } from './placeFormat';

export interface PlaceActions {
  onOpen: (place: RecommendationPlace, score: PlaceScoreResult) => void;
  onAddToItinerary: (place: RecommendationPlace) => void;
  onSaveIdea: (place: RecommendationPlace) => void;
  /** Dia em que o lugar já está, `null` se está nas ideias, ausente se não foi salvo */
  savedDates: ReadonlyMap<string, string | null>;
  saving: boolean;
}

export function PlaceCard({
  place,
  score,
  showCity,
  actions,
}: {
  place: RecommendationPlace;
  score: PlaceScoreResult;
  /** Falso na página da cidade, onde repetir o nome dela em cada cartão é ruído */
  showCity: boolean;
  actions: PlaceActions;
}) {
  const { t } = useTranslation();
  const id = place.wikidataId;
  const savedDate = actions.savedDates.get(id);
  const isSaved = savedDate !== undefined;
  const tag = place.isUnesco
    ? t('discover.unescoTag')
    : place.gem?.why
      ? t('discover.fame.hidden_gem')
      : null;
  const warning = score.warnings[0];

  return (
    <article className="group flex h-full min-w-0 flex-col" data-testid={`discover-card-${id}`}>
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-surface-muted">
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onClick={() => actions.onOpen(place, score)}
          className="absolute inset-0 cursor-pointer"
        >
          <CoverImage
            url={place.photoUrl}
            name={place.name}
            className="transition-transform duration-500 group-hover:scale-[1.03]"
          />
        </button>
        {tag && (
          <span className="pointer-events-none absolute left-3 top-3 rounded-md bg-surface/95 px-2 py-1 text-xs font-semibold text-ink">
            {tag}
          </span>
        )}
        <button
          type="button"
          disabled={actions.saving || isSaved}
          onClick={() => actions.onSaveIdea(place)}
          aria-label={t(isSaved ? 'discover.actions.savedIdea' : 'discover.actions.saveIdea')}
          title={t(isSaved ? 'discover.actions.savedIdea' : 'discover.actions.saveIdeaHint')}
          data-testid={`discover-add-ideas-${id}`}
          className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-full bg-surface/95 text-ink shadow-[var(--shadow-paper-sm)] transition-colors hover:text-terracotta disabled:cursor-default enabled:cursor-pointer"
        >
          <Bookmark className={cn('h-5 w-5', isSaved && 'fill-terracotta text-terracotta')} />
        </button>
      </div>

      <div className="flex flex-1 flex-col pt-3">
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => actions.onOpen(place, score)}
            data-testid={`discover-details-${id}`}
            className="min-w-0 cursor-pointer text-left decoration-1 underline-offset-4 hover:underline"
          >
            <h3 className="font-serif text-lg font-semibold leading-snug text-ink">{place.name}</h3>
          </button>
          <span
            title={t('discover.score.hint')}
            data-testid={`discover-score-badge-${id}`}
            className="mt-0.5 shrink-0 text-sm font-semibold tabular-nums text-seagreen-ink"
          >
            {t('discover.score.short', { score: score.total })}
          </span>
        </div>
        <p className="mt-1 text-sm text-ink-muted">{placeFacts(place, t, { showCity })}</p>

        {warning && (
          <p className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-danger">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {warning}
          </p>
        )}
        {place.tide && (
          <p className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-ink">
            <Waves className="h-4 w-4 shrink-0 text-seagreen" />
            {t('discover.tide.badge')}
          </p>
        )}
        {place.summary && (
          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-ink-muted">{place.summary}</p>
        )}

        <div className="mt-auto pt-2">
          {savedDate ? (
            <span className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-seagreen-ink">
              <Check className="h-4 w-4" />
              {t('discover.actions.inItinerary', { date: formatShortDate(savedDate) })}
            </span>
          ) : (
            <button
              type="button"
              disabled={actions.saving}
              onClick={() => actions.onAddToItinerary(place)}
              data-testid={`discover-add-itinerary-${id}`}
              className="-ml-2 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-terracotta-ink hover:bg-terracotta/10 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {t('discover.actions.addToItinerary')}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
