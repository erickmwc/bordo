import {
  Accessibility,
  AlertTriangle,
  Award,
  CalendarPlus,
  Car,
  Clock,
  Coins,
  ExternalLink,
  Lightbulb,
  MapPin,
  Sparkles,
  Ticket,
  Gem,
  Waves,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { buildGoogleMapsPlaceUrl, getMonthShortLabelPt, type PlaceScoreResult } from '@bordo/core';
import { photoSrc } from '@/config/services';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import type { RecommendationPlace } from './catalog';
import { formatCostLabel } from './catalogCandidates';

function formatMinutesLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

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

  const gmapsUrl = buildGoogleMapsPlaceUrl(place);
  const costLabel = place.logistics ? formatCostLabel(place.logistics, t) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={place.name}
        description={`${place.city} · ${t(`discover.countries.${place.countryCode}`)} · ${t(`discover.categories.${place.category}`)}`}
        className="max-w-2xl max-h-[88vh] overflow-y-auto"
      >
        <div className="space-y-4" data-testid="discover-place-detail-modal">
          {/* Foto */}
          {place.photoUrl && (
            <div className="relative overflow-hidden rounded-xl border border-line bg-surface-muted h-52 sm:h-60">
              <img
                src={photoSrc(place.photoUrl)}
                alt={place.name}
                className="h-full w-full object-cover"
              />
              {!place.automatic && (
                <div className="absolute right-3 top-3">
                  <Badge
                    variant={
                      scoreResult.tier === 'perfect'
                        ? 'seagreen'
                        : scoreResult.tier === 'caution'
                          ? 'danger'
                          : 'terracotta'
                    }
                    className="text-xs font-bold px-2.5 py-1 shadow-sm"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {t('discover.score.badge', { score: scoreResult.total })}
                  </Badge>
                </div>
              )}
              {place.isUnesco && (
                <div className="absolute left-3 top-3">
                  <Badge variant="amber" className="bg-surface/95">
                    <Award className="h-3 w-3" />
                    {t('discover.unescoBadge')}
                  </Badge>
                </div>
              )}
            </div>
          )}

          {/* Resumo + endereço */}
          {place.summary && <p className="text-sm leading-relaxed text-ink">{place.summary}</p>}
          {place.automatic && (
            <p className="text-xs text-ink-muted" data-testid="discover-automatic-credit">
              {t(
                place.textTranslated
                  ? 'discover.automatic.creditTranslated'
                  : 'discover.automatic.credit',
              )}{' '}
              {place.wikipediaUrl && (
                <a
                  href={place.wikipediaUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  {t('discover.automatic.article')}
                </a>
              )}
            </p>
          )}
          {place.gem?.why && (
            <div
              className="rounded-2xl border border-amber/40 bg-amber-soft/60 px-3.5 py-3 text-sm text-ink"
              data-testid="discover-gem-why"
            >
              <p className="flex items-center gap-1.5 font-semibold">
                <Gem className="h-4 w-4 text-amber" />
                {t('discover.gemWhy')}
              </p>
              <p className="mt-1 leading-relaxed">{place.gem.why}</p>
            </div>
          )}
          {place.address && (
            <p className="text-xs text-ink-muted flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-terracotta shrink-0" />
              {place.address}
              {place.isOutsideBaseCity && place.baseCity && place.distanceFromBaseKm ? (
                <span className="text-ink font-medium">
                  ·{' '}
                  {t('discover.score.outsideCity', {
                    km: place.distanceFromBaseKm,
                    base: place.baseCity,
                  })}
                </span>
              ) : null}
            </p>
          )}

          {/* Detalhamento da nota 0-100 */}
          {!place.automatic && (
            <div className="rounded-2xl border border-line bg-paper/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink">
                  {t('discover.score.breakdownTitle', { score: scoreResult.total })}
                </p>
                <div className="flex flex-wrap gap-1">
                  {scoreResult.reasons.map((r) => (
                    <Badge key={r} variant="seagreen">
                      {r}
                    </Badge>
                  ))}
                  {scoreResult.warnings.map((w) => (
                    <Badge key={w} variant="danger">
                      <AlertTriangle className="h-3 w-3" />
                      {w}
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <ScoreBar
                  label={t('discover.score.interests')}
                  value={scoreResult.breakdown.interests}
                  max={50}
                />
                <ScoreBar
                  label={t('discover.score.seasonality')}
                  value={scoreResult.breakdown.seasonality}
                  max={25}
                />
                <ScoreBar
                  label={t('discover.score.fit')}
                  value={scoreResult.breakdown.fit}
                  max={15}
                />
                <ScoreBar
                  label={t('discover.score.style')}
                  value={scoreResult.breakdown.style}
                  max={10}
                />
              </div>
              {scoreResult.breakdown.penalties > 0 && (
                <p className="text-[11px] text-terracotta">
                  {t('discover.score.penalties')}: −{scoreResult.breakdown.penalties}{' '}
                  {t('discover.score.penaltiesHint')}
                </p>
              )}
            </div>
          )}

          {/* Nota da estação + calendário dos 12 meses */}
          {place.seasonality && (
            <div className="rounded-2xl border border-line bg-paper/70 p-3.5 space-y-2">
              {scoreResult.seasonNote && (
                <p className="text-xs text-ink">
                  <strong>{t('discover.score.seasonNoteTitle')}:</strong> {scoreResult.seasonNote}
                </p>
              )}
              <div className="grid grid-cols-6 sm:grid-cols-12 gap-1">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => {
                  const isBest = place.seasonality!.bestMonths.includes(m);
                  const isAvoid = place.seasonality!.avoidMonths.includes(m);
                  const cls = isBest
                    ? 'bg-seagreen/20 text-seagreen border-seagreen/40 font-semibold'
                    : isAvoid
                      ? 'bg-danger/15 text-danger border-danger/30 line-through'
                      : 'bg-surface-muted text-ink-muted border-line';
                  return (
                    <span
                      key={m}
                      className={`rounded-md border py-1 text-center text-[10px] uppercase ${cls}`}
                    >
                      {getMonthShortLabelPt(m)}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Logística prática */}
          {place.logistics && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-line bg-surface-muted/40 p-3 space-y-1">
                <p className="font-semibold text-ink flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-terracotta" />
                  {t('discover.score.durationLabel')}:{' '}
                  {formatMinutesLabel(place.logistics.durationMinutes)}
                </p>
                <p className="text-ink-muted">
                  <strong>{t('discover.score.openingLabel')}:</strong>{' '}
                  {place.logistics.openingPattern}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-muted/40 p-3 space-y-1">
                <p className="font-semibold text-ink flex items-center gap-1.5">
                  <Coins className="h-3.5 w-3.5 text-terracotta" />
                  {t('discover.score.costLabel')}: {costLabel}
                </p>
                <p className="text-ink-muted flex items-center gap-1.5">
                  <Ticket className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                  {t(`discover.score.booking.${place.logistics.advanceBooking}`)}
                </p>
                {place.logistics.autoSuggest === false && (
                  <p className="text-ink" data-testid="place-needs-planning">
                    {t('discover.score.needsPlanning')}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {place.travelerFit?.needsCar && (
                    <Badge variant="amber">
                      <Car className="h-3 w-3" />
                      {t('discover.score.needsCar')}
                    </Badge>
                  )}
                  {place.travelerFit?.wheelchairFriendly && (
                    <Badge variant="seagreen">
                      <Accessibility className="h-3 w-3" />
                      {t('discover.score.wheelchair')}
                    </Badge>
                  )}
                </div>
              </div>
            </div>
          )}

          {place.tide && (
            <div
              className="rounded-2xl border border-amber/40 bg-amber-soft/60 p-3.5 space-y-1 text-xs"
              data-testid="place-tide"
            >
              <p className="flex items-center gap-1.5 font-semibold text-ink">
                <Waves className="h-3.5 w-3.5 text-amber" />
                {place.tide.maxHeightM === null
                  ? t('discover.tide.badge')
                  : t('discover.tide.maxHeight', {
                      height: place.tide.maxHeightM.toLocaleString('pt-BR'),
                    })}
              </p>
              <p className="leading-relaxed text-ink">{place.tide.note}</p>
            </div>
          )}

          {/* Dicas práticas */}
          {place.practicalTips && (
            <div className="rounded-2xl border border-terracotta/25 bg-terracotta/5 p-3.5 space-y-1">
              <p className="text-xs font-semibold text-ink">{t('discover.score.tipsTitle')}</p>
              <p className="text-xs leading-relaxed text-ink-muted">{place.practicalTips}</p>
            </div>
          )}

          {place.photoAuthor && place.photoLicense && (
            <p className="text-[11px] text-ink-muted">
              {t('discover.attribution.photoCredit', {
                author: place.photoAuthor,
                license: place.photoLicense,
              })}
            </p>
          )}

          {/* Ações */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-line">
            {gmapsUrl ? (
              <Button asChild size="sm" variant="ghost">
                <a href={gmapsUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Google Maps
                </a>
              </Button>
            ) : (
              <p className="mr-auto text-xs text-ink-muted">{t('common.mapsUnderReview')}</p>
            )}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={saving || alreadySaved}
              title={t('discover.actions.saveIdeaHint')}
              onClick={() => {
                onSendToIdeas(place);
                onOpenChange(false);
              }}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              {t(alreadySaved ? 'discover.actions.savedIdea' : 'discover.actions.saveIdea')}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => {
                onOpenChange(false);
                onAddToItinerary(place);
              }}
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              {t('discover.actions.addToItinerary')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ScoreBar({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = Math.max(0, Math.min(100, Math.round((value / max) * 100)));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-ink-muted">{label}</span>
        <span className="font-semibold text-ink">
          {value}/{max}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
        <div
          className="h-full rounded-full bg-terracotta transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
