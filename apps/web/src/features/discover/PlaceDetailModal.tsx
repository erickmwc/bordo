import * as DialogPrimitive from '@radix-ui/react-dialog';
import { AlertTriangle, Bookmark, ChevronDown, ExternalLink, Plus, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { buildGoogleMapsPlaceUrl, getMonthShortLabelPt, type PlaceScoreResult } from '@bordo/core';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { formatCountryNamePt, type RecommendationPlace } from './catalog';
import { formatCostLabel } from './catalogCandidates';
import { CoverImage } from './CoverImage';
import { formatDuration } from './placeFormat';

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

/** Página de um lugar: tela cheia no celular, janela no computador. */
export function PlaceDetailModal({
  open,
  onOpenChange,
  place,
  scoreResult,
  onAddToItinerary,
  onSendToIdeas,
  alreadySaved,
  saving,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  place: RecommendationPlace | null;
  scoreResult: PlaceScoreResult | null;
  onAddToItinerary: (place: RecommendationPlace) => void;
  onSendToIdeas: (place: RecommendationPlace) => void;
  /** Já está no roteiro ou no Banco de Ideias */
  alreadySaved: boolean;
  saving: boolean;
}) {
  const { t } = useTranslation();

  if (!place || !scoreResult) return null;

  const { logistics, seasonality, travelerFit, tide } = place;
  const gmapsUrl = buildGoogleMapsPlaceUrl(place);
  const tag = place.isUnesco
    ? t('discover.unescoBadge')
    : place.gem?.why
      ? t('discover.fame.hidden_gem')
      : null;
  const access = [
    travelerFit?.needsCar && t('discover.score.needsCar'),
    travelerFit?.wheelchairFriendly && t('discover.score.wheelchair'),
  ].filter(Boolean);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/55" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          data-testid="discover-place-detail-modal"
          className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-surface text-ink shadow-[var(--shadow-paper-lg)] sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-h-[90vh] sm:w-[calc(100vw-3rem)] sm:max-w-3xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl"
        >
          <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto">
            <div className="relative h-72 sm:h-96">
              <CoverImage url={place.photoUrl} name={place.name} alt={place.name} eager />
              {tag && (
                <span className="absolute bottom-4 left-5 rounded-md bg-surface/95 px-2.5 py-1 text-sm font-semibold sm:left-8">
                  {tag}
                </span>
              )}
            </div>

            <div className="space-y-8 p-5 sm:p-8">
              <div>
                <DialogPrimitive.Title className="font-serif text-3xl font-semibold leading-tight sm:text-4xl">
                  {place.name}
                </DialogPrimitive.Title>
                <p className="mt-2 text-[15px] text-ink-muted">
                  {[
                    t(`discover.categories.${place.category}`),
                    place.city,
                    formatCountryNamePt(place.countryCode),
                  ].join(' · ')}
                </p>
                {scoreResult.warnings.map((warning) => (
                  <p
                    key={warning}
                    className="mt-2 flex items-center gap-1.5 text-[15px] font-medium text-danger"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {warning}
                  </p>
                ))}
                {place.summary && (
                  <p className="mt-4 text-base leading-relaxed sm:text-lg sm:leading-relaxed">
                    {place.summary}
                  </p>
                )}
              </div>

              {place.gem?.why && (
                <Note title={t('discover.gemWhy')} testId="discover-gem-why">
                  {place.gem.why}
                </Note>
              )}
              {tide && (
                <Note
                  title={
                    tide.maxHeightM === null
                      ? t('discover.tide.badge')
                      : t('discover.tide.maxHeight', {
                          height: tide.maxHeightM.toLocaleString('pt-BR'),
                        })
                  }
                  testId="place-tide"
                >
                  {tide.note}
                </Note>
              )}
              {place.practicalTips && (
                <Note title={t('discover.score.tipsTitle')}>{place.practicalTips}</Note>
              )}

              <dl className="divide-y divide-line border-y border-line text-[15px]">
                {logistics && (
                  <>
                    <Fact label={t('discover.score.durationLabel')}>
                      {formatDuration(logistics.durationMinutes)}
                    </Fact>
                    <Fact label={t('discover.score.costLabel')}>
                      {formatCostLabel(logistics, t)}
                    </Fact>
                    {logistics.openingPattern && (
                      <Fact label={t('discover.score.openingLabel')}>
                        {logistics.openingPattern}
                      </Fact>
                    )}
                    <Fact label={t('discover.score.bookingLabel')}>
                      {t(`discover.score.booking.${logistics.advanceBooking}`)}
                      {logistics.autoSuggest === false && (
                        <span
                          className="mt-1 block text-ink-muted"
                          data-testid="place-needs-planning"
                        >
                          {t('discover.score.needsPlanning')}
                        </span>
                      )}
                    </Fact>
                  </>
                )}
                {access.length > 0 && (
                  <Fact label={t('discover.score.accessLabel')}>{access.join(' · ')}</Fact>
                )}
                {(place.address || place.distanceFromBaseKm) && (
                  <Fact label={t('discover.score.addressLabel')}>
                    {place.address}
                    {place.isOutsideBaseCity && place.baseCity && place.distanceFromBaseKm ? (
                      <span className="block text-ink-muted">
                        {t('discover.score.outsideCity', {
                          km: place.distanceFromBaseKm.toLocaleString('pt-BR'),
                          base: place.baseCity,
                        })}
                      </span>
                    ) : null}
                  </Fact>
                )}
              </dl>

              {seasonality && (
                <section>
                  <h3 className="font-serif text-xl font-semibold">
                    {t('discover.score.whenTitle')}
                  </h3>
                  {scoreResult.seasonNote && (
                    <p className="mt-1.5 text-[15px] leading-relaxed">
                      <span className="text-ink-muted">{t('discover.score.seasonNoteTitle')}:</span>{' '}
                      {scoreResult.seasonNote}
                    </p>
                  )}
                  <ol className="mt-4 grid grid-cols-6 gap-x-1.5 gap-y-3 sm:grid-cols-12">
                    {MONTHS.map((month) => {
                      const rating = seasonality.bestMonths.includes(month)
                        ? 'best'
                        : seasonality.avoidMonths.includes(month)
                          ? 'avoid'
                          : 'ok';
                      return (
                        <li
                          key={month}
                          className={cn(
                            'text-center text-sm',
                            rating === 'ok' ? 'text-ink-muted' : 'font-semibold',
                          )}
                        >
                          <span
                            className={cn(
                              'mb-1.5 block h-1.5 rounded-full',
                              rating === 'best'
                                ? 'bg-seagreen'
                                : rating === 'avoid'
                                  ? 'bg-danger'
                                  : 'bg-line-strong',
                            )}
                          />
                          {getMonthShortLabelPt(month)}
                          <span className="sr-only">
                            {': '}
                            {t(`discover.score.month.${rating}`)}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                  <ul
                    aria-hidden="true"
                    className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted"
                  >
                    {seasonality.bestMonths.length > 0 && (
                      <Legend color="bg-seagreen">{t('discover.score.month.best')}</Legend>
                    )}
                    {seasonality.avoidMonths.length > 0 && (
                      <Legend color="bg-danger">{t('discover.score.month.avoid')}</Legend>
                    )}
                  </ul>
                </section>
              )}

              <details className="group border-t border-line pt-2">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
                  {t('discover.score.breakdownTitle', { score: scoreResult.total })}
                  <ChevronDown className="h-5 w-5 shrink-0 text-ink-muted transition-transform group-open:rotate-180" />
                </summary>
                <div className="space-y-3 pb-2 pt-1 text-sm text-ink-muted">
                  {scoreResult.reasons.length > 0 && <p>{scoreResult.reasons.join(' · ')}</p>}
                  <ul className="grid gap-x-10 gap-y-3 sm:grid-cols-2">
                    <ScoreBar
                      label={t('discover.score.importance')}
                      value={scoreResult.breakdown.importance}
                      max={40}
                    />
                    <ScoreBar
                      label={t('discover.score.interests')}
                      value={scoreResult.breakdown.interests}
                      max={30}
                    />
                    <ScoreBar
                      label={t('discover.score.seasonality')}
                      value={scoreResult.breakdown.seasonality}
                      max={18}
                    />
                    <ScoreBar
                      label={t('discover.score.fit')}
                      value={scoreResult.breakdown.fit}
                      max={12}
                    />
                  </ul>
                  {scoreResult.breakdown.penalties > 0 && (
                    <p>
                      {t('discover.score.penalties')}: −{scoreResult.breakdown.penalties}{' '}
                      {t('discover.score.penaltiesHint')}
                    </p>
                  )}
                </div>
              </details>

              {place.photoAuthor && place.photoLicense && (
                <p className="text-xs text-ink-muted">
                  {t('discover.attribution.photoCredit', {
                    author: place.photoAuthor,
                    license: place.photoLicense,
                  })}
                </p>
              )}
              {!gmapsUrl && (
                <p className="text-sm text-ink-muted">{t('common.mapsUnderReview')}</p>
              )}
            </div>
          </div>

          <DialogPrimitive.Close
            aria-label={t('common.close')}
            className="absolute right-3 top-3 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-surface text-ink shadow-[var(--shadow-paper-md)] hover:bg-surface-muted"
          >
            <X className="h-5 w-5" />
          </DialogPrimitive.Close>

          <div className="flex items-center gap-2 border-t border-line bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-8 sm:py-4">
            <Button
              type="button"
              className="min-w-0 flex-1 sm:flex-none sm:px-6"
              disabled={saving}
              onClick={() => {
                onOpenChange(false);
                onAddToItinerary(place);
              }}
            >
              <Plus className="h-4 w-4" />
              <span className="sm:hidden">{t('discover.map.addPlace')}</span>
              <span className="hidden sm:inline">{t('discover.actions.addToItinerary')}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={saving || alreadySaved}
              title={t('discover.actions.saveIdeaHint')}
              onClick={() => {
                onSendToIdeas(place);
                onOpenChange(false);
              }}
            >
              <Bookmark className={cn('h-4 w-4', alreadySaved && 'fill-current')} />
              {t(alreadySaved ? 'discover.actions.savedShort' : 'discover.actions.saveShort')}
            </Button>
            {gmapsUrl && (
              <Button asChild variant="outline" className="sm:ml-auto">
                <a
                  href={gmapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t('discover.actions.viewGoogleMaps')}
                  data-testid={`discover-gmaps-${place.wikidataId}`}
                >
                  <ExternalLink className="h-4 w-4" />
                  <span className="sm:hidden">{t('discover.viewMap')}</span>
                  <span className="hidden sm:inline">{t('discover.actions.viewGoogleMaps')}</span>
                </a>
              </Button>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </Dialog>
  );
}

function Note({
  title,
  testId,
  children,
}: {
  title: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <section data-testid={testId}>
      <h3 className="font-serif text-xl font-semibold">{title}</h3>
      <p className="mt-1.5 text-[15px] leading-relaxed">{children}</p>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-6 py-3 sm:grid-cols-[11rem_1fr]">
      <dt className="text-ink-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Legend({ color, children }: { color: string; children: ReactNode }) {
  return (
    <li className="inline-flex items-center gap-2">
      <span className={cn('h-1.5 w-5 rounded-full', color)} />
      {children}
    </li>
  );
}

function ScoreBar({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = Math.max(0, Math.min(100, Math.round((value / max) * 100)));
  return (
    <li>
      <div className="flex items-center justify-between">
        <span>{label}</span>
        <span className="font-semibold tabular-nums text-ink">
          {value}/{max}
        </span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
        <div className="h-full rounded-full bg-seagreen" style={{ width: `${pct}%` }} />
      </div>
    </li>
  );
}
