import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Camera,
  Clock,
  Footprints,
  GripVertical,
  MapPin,
  Navigation,
  Paperclip,
  Sparkles,
  StickyNote,
  TrainFront,
  Trash2,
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
import { PlacePhoto } from '@/components/signature/PlacePhoto';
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
  onDelete,
  showDoneCheck,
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
  onDelete: (item: ItineraryItem) => void;
  /** "Já fiz" só faz sentido com a viagem em andamento; antes, o espaço é do planejamento */
  showDoneCheck: boolean;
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
  const snippet = item.notes?.trim() || place?.wikipediaSummary?.trim() || '';

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid={`itinerary-item-${item.id}`}
      data-item-title={item.title}
      onClick={() => (multiSelectMode ? onToggleBatch(item.id) : onSelect(item.id))}
      className={cn(
        'group relative flex items-stretch gap-2.5 rounded-2xl border bg-surface p-2.5 sm:p-3 transition-all cursor-pointer select-none',
        isSelected
          ? 'border-terracotta ring-2 ring-terracotta/25 shadow-[var(--shadow-paper-md)]'
          : 'border-line hover:border-line-strong shadow-[var(--shadow-paper-sm)]',
        isDragging && 'z-50 opacity-85 shadow-[var(--shadow-paper-lg)] scale-[1.01]',
        isDone && 'opacity-75 bg-surface-muted/50',
      )}
    >
      {/* Handle de arraste (mouse, toque e teclado) */}
      <div className="flex flex-col items-center justify-center gap-1.5 shrink-0">
        <button
          type="button"
          {...attributes}
          {...listeners}
          data-testid={`drag-handle-${item.id}`}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Arrastar ${item.title}`}
          className="inline-flex h-8 w-5 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink cursor-grab active:cursor-grabbing touch-none"
        >
          <GripVertical className="h-4 w-4" />
        </button>

        {multiSelectMode && (
          <input
            type="checkbox"
            checked={isCheckedForBatch}
            onChange={() => onToggleBatch(item.id)}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Selecionar ${item.title}`}
            className="h-4 w-4 accent-terracotta cursor-pointer"
          />
        )}
      </div>

      {/* Miniatura fotográfica do lugar com carimbo numerado */}
      {place ? (
        <div
          data-testid={`itinerary-item-photo-${item.id}`}
          className="relative h-[88px] w-[88px] shrink-0 overflow-hidden rounded-xl border border-line bg-surface-muted self-start"
        >
          <PlacePhoto place={place} alt={item.title} />
          {orderNumber !== null && (
            <span
              className="tabular-nums absolute left-1.5 top-1.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white shadow-sm ring-2 ring-white/90"
              style={{ backgroundColor: dayColor }}
            >
              {orderNumber}
            </span>
          )}
        </div>
      ) : orderNumber !== null ? (
        <div className="flex flex-col items-center pt-1 shrink-0">
          <span
            className="tabular-nums inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white"
            style={{ backgroundColor: dayColor }}
          >
            {orderNumber}
          </span>
        </div>
      ) : null}

      {/* Conteúdo principal do cartão */}
      <div className="min-w-0 flex-1 flex flex-col justify-between gap-1.5">
        <div>
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
              <Icon className="h-3.5 w-3.5 text-terracotta shrink-0" />
              <span>{t(`itinerary.itemTypes.${item.type}`)}</span>
              {item.startTime && (
                <span className="tabular-nums rounded-md bg-terracotta/12 px-1.5 py-0.5 font-semibold text-terracotta">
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

            {!multiSelectMode && (
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(item);
                  }}
                  aria-label={t('itinerary.deleteItem', { title: item.title })}
                  title={t('common.delete')}
                  data-testid={`itinerary-item-delete-${item.id}`}
                  className="-mt-1.5 inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                {(showDoneCheck || isDone) && (
                  <StampCheckButton
                    checked={isDone}
                    onToggle={() => onToggleDone(item)}
                    label={t('itinerary.actions.markDone')}
                    className="h-7 w-7 shrink-0"
                  />
                )}
              </div>
            )}
          </div>

          <h4
            className={cn(
              'mt-0.5 font-serif text-[15px] font-bold leading-snug text-ink',
              isDone && 'line-through',
            )}
          >
            {item.title}
          </h4>

          {place?.address && (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted truncate">
              <MapPin className="h-3 w-3 shrink-0 text-terracotta/80" />
              <span className="truncate">{place.address}</span>
            </p>
          )}

          {snippet && (
            <p className="mt-1 text-xs leading-relaxed text-ink-muted/95 line-clamp-2">
              {snippet}
            </p>
          )}
        </div>

        {/* Rodapé limpo: custo, anexos e botão Ir */}
        {(item.cost || item.attachmentIds.length > 0 || place) && (
          <div className="mt-1 flex items-center justify-between gap-2 pt-1.5 border-t border-line/60">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted min-w-0">
              {item.cost && item.currency && (
                <span className="tabular-nums rounded-lg bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-ink">
                  {formatMoney(item.cost, item.currency)}
                </span>
              )}
              {item.attachmentIds.length > 0 && (
                <span className="inline-flex items-center gap-0.5 text-[11px]">
                  <Paperclip className="h-3 w-3" />
                  {item.attachmentIds.length}
                </span>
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
                className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-xl border border-line bg-surface-elevated px-2.5 text-xs font-semibold text-seagreen hover:bg-seagreen-soft cursor-pointer"
              >
                <Navigation className="h-3.5 w-3.5" />
                <span>{t('itinerary.actions.go')}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
