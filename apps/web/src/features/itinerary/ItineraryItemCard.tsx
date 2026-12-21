import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Camera,
  Clock,
  Footprints,
  GripVertical,
  Navigation,
  Paperclip,
  Sparkles,
  StickyNote,
  TrainFront,
  Utensils,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  estimateTravelBetween,
  formatDistance,
  formatMoney,
  type DistanceUnit,
  type ItineraryItem,
  type Place,
} from '@bordo/core';
import { StampCheckButton } from '@/components/signature/StampCheckButton';
import { cn } from '@/lib/utils';
import { openExternalNavigation } from '@/map/navigation';

const ITEM_TYPE_ICONS: Record<ItineraryItem['type'], typeof Camera> = {
  visit: Camera,
  meal: Utensils,
  activity: Sparkles,
  transport: TrainFront,
  note: StickyNote,
};

export function TravelConnector({
  from,
  to,
  distanceUnit,
}: {
  from: Place;
  to: Place;
  distanceUnit: DistanceUnit;
}) {
  const { t } = useTranslation();
  const est = estimateTravelBetween(
    { lat: from.lat, lng: from.lng },
    { lat: to.lat, lng: to.lng },
  );
  const distStr = formatDistance(est.straightLineKm, distanceUnit);
  const label =
    est.recommendedMode === 'walk'
      ? t('itinerary.connector.walk', { distance: distStr, minutes: est.walkingMinutes })
      : t('itinerary.connector.drive', { distance: distStr, minutes: est.drivingMinutes });

  return (
    <div className="flex items-center gap-2 py-1 pl-6 text-[11px] text-ink-muted tabular-nums">
      <div className="h-4 w-px border-l border-dashed border-line-strong" />
      <Footprints className="h-3 w-3 text-seagreen shrink-0" />
      <span>{label}</span>
    </div>
  );
}

export function SortableItineraryItemCard({
  item,
  place,
  orderNumber,
  dayColor,
  isSelected,
  multiSelectMode,
  isCheckedForBatch,
  onToggleBatch,
  onSelect,
  onToggleDone,
}: {
  item: ItineraryItem;
  place: Place | null;
  orderNumber: number | null;
  dayColor: string;
  isSelected: boolean;
  multiSelectMode: boolean;
  isCheckedForBatch: boolean;
  onToggleBatch: (id: string) => void;
  onSelect: (id: string) => void;
  onToggleDone: (item: ItineraryItem) => void;
}) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    data: { type: 'item', item },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const Icon = ITEM_TYPE_ICONS[item.type] ?? Camera;
  const isDone = item.status === 'done';

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid={`itinerary-item-${item.id}`}
      data-item-title={item.title}
      onClick={() => (multiSelectMode ? onToggleBatch(item.id) : onSelect(item.id))}
      className={cn(
        'group relative flex items-start gap-2.5 rounded-2xl border bg-surface p-3 transition-all cursor-pointer select-none',
        isSelected
          ? 'border-terracotta ring-2 ring-terracotta/25 shadow-[var(--shadow-paper-md)]'
          : 'border-line hover:border-line-strong shadow-[var(--shadow-paper-sm)]',
        isDragging && 'z-50 opacity-85 shadow-[var(--shadow-paper-lg)] scale-[1.01]',
        isDone && 'opacity-75 bg-surface-muted/50',
      )}
    >
      {/* Handle de arraste (mouse, toque e teclado) */}
      <button
        type="button"
        {...attributes}
        {...listeners}
        data-testid={`drag-handle-${item.id}`}
        onClick={(e) => e.stopPropagation()}
        aria-label={`Arrastar ${item.title}`}
        className="mt-1 inline-flex h-8 w-6 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink cursor-grab active:cursor-grabbing touch-none"
      >
        <GripVertical className="h-4 w-4" />
      </button>

      {multiSelectMode ? (
        <input
          type="checkbox"
          checked={isCheckedForBatch}
          onChange={() => onToggleBatch(item.id)}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Selecionar ${item.title}`}
          className="mt-2 h-5 w-5 accent-terracotta cursor-pointer"
        />
      ) : (
        <div className="flex flex-col items-center gap-1 pt-0.5">
          {orderNumber !== null && (
            <span
              className="tabular-nums inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white"
              style={{ backgroundColor: dayColor }}
            >
              {orderNumber}
            </span>
          )}
          <StampCheckButton
            checked={isDone}
            onToggle={() => onToggleDone(item)}
            label={t('itinerary.actions.markDone')}
            className="h-6 w-6"
          />
        </div>
      )}

      {/* Conteúdo principal do cartão */}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
              <Icon className="h-3.5 w-3.5 text-terracotta shrink-0" />
              <span>{t(`itinerary.itemTypes.${item.type}`)}</span>
              {item.startTime && (
                <span className="tabular-nums rounded-md bg-surface-muted px-1.5 py-0.5 font-semibold text-ink">
                  {item.startTime}
                </span>
              )}
              {item.durationMinutes ? (
                <span className="tabular-nums inline-flex items-center gap-0.5">
                  <Clock className="h-3 w-3" />
                  {item.durationMinutes} min
                </span>
              ) : null}
            </div>

            <h4
              className={cn(
                'mt-0.5 font-serif text-base font-semibold leading-snug text-ink',
                isDone && 'line-through',
              )}
            >
              {item.title}
            </h4>

            {place?.address && (
              <p className="mt-0.5 truncate text-xs text-ink-muted">{place.address}</p>
            )}
          </div>

          {place && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openExternalNavigation(place.lat, place.lng, item.title);
              }}
              aria-label={`${t('itinerary.actions.go')} para ${item.title}`}
              className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl border border-line bg-surface-elevated px-2.5 text-xs font-medium text-seagreen hover:bg-seagreen-soft cursor-pointer"
            >
              <Navigation className="h-3.5 w-3.5" />
              <span>{t('itinerary.actions.go')}</span>
            </button>
          )}
        </div>

        {/* Rodapé discreto: custo, notas, anexos */}
        {(item.cost || item.notes || item.attachmentIds.length > 0) && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            {item.cost && item.currency && (
              <span className="tabular-nums rounded-lg bg-surface-muted px-2 py-0.5 font-semibold text-ink">
                {formatMoney(item.cost, item.currency)}
              </span>
            )}
            {item.notes && (
              <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
                <StickyNote className="h-3 w-3 shrink-0" />
                <span className="truncate">{item.notes}</span>
              </span>
            )}
            {item.attachmentIds.length > 0 && (
              <span className="inline-flex items-center gap-0.5">
                <Paperclip className="h-3 w-3" />
                {item.attachmentIds.length}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
