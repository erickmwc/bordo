import { ArrowRight, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  formatDistance,
  formatShortDate,
  type DayOptimizationResult,
  type DistanceUnit,
  type ItineraryItem,
} from '@bordo/core';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';

export function OptimizeDayModal({
  open,
  onOpenChange,
  date,
  result,
  itemsById,
  distanceUnit,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  result: DayOptimizationResult | null;
  itemsById: Map<string, ItineraryItem>;
  distanceUnit: DistanceUnit;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();

  if (!result) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('itinerary.optimizeModal.title', { date: formatShortDate(date) })}
        description={t('itinerary.optimizeModal.subtitle')}
        className="max-w-2xl"
      >
        {!result.changed ? (
          <div className="space-y-4">
            <p className="rounded-xl bg-seagreen-soft px-4 py-3 text-sm font-medium text-ink">
              {t('itinerary.optimizeModal.alreadyOptimal')}
            </p>
            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => onOpenChange(false)}>
                {t('common.close')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <Badge variant="seagreen" className="text-xs">
              <Sparkles className="h-3.5 w-3.5" />
              {t('itinerary.optimizeModal.saved', {
                distance: formatDistance(result.savedKm, distanceUnit),
              })}
            </Badge>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-surface-muted/50 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted tabular-nums">
                  {t('itinerary.optimizeModal.before', {
                    distance: formatDistance(result.originalDistanceKm, distanceUnit),
                  })}
                </p>
                <ol className="space-y-1.5 text-sm">
                  {result.originalOrderIds.map((id, idx) => {
                    const it = itemsById.get(id);
                    return (
                      <li key={id} className="flex items-center gap-2">
                        <span className="tabular-nums text-xs font-bold text-ink-muted">
                          {idx + 1}.
                        </span>
                        <span className="truncate text-ink">{it?.title ?? id}</span>
                        {it?.startTime && (
                          <span className="tabular-nums text-[10px] rounded bg-surface px-1.5 py-0.5 text-ink-muted">
                            {it.startTime}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>

              <div className="rounded-xl border border-seagreen/40 bg-seagreen-soft/40 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-seagreen tabular-nums">
                  {t('itinerary.optimizeModal.after', {
                    distance: formatDistance(result.optimizedDistanceKm, distanceUnit),
                  })}
                </p>
                <ol className="space-y-1.5 text-sm">
                  {result.optimizedOrderIds.map((id, idx) => {
                    const it = itemsById.get(id);
                    return (
                      <li key={id} className="flex items-center gap-2">
                        <span className="tabular-nums text-xs font-bold text-seagreen">
                          {idx + 1}.
                        </span>
                        <span className="truncate font-medium text-ink">{it?.title ?? id}</span>
                        {it?.startTime && (
                          <span className="tabular-nums text-[10px] rounded bg-surface px-1.5 py-0.5 text-ink-muted">
                            {it.startTime}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => onOpenChange(false)}>
                {t('common.cancel')}
              </Button>
              <Button onClick={onConfirm} data-testid="confirm-optimize-btn">
                <ArrowRight className="h-4 w-4" />
                {t('itinerary.optimizeModal.apply')}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
