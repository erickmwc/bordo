import { BedDouble, Clock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  findDestinationForDate,
  formatShortDate,
  formatWeekdayShort,
  getDayColorHex,
  type Destination,
  type ItineraryItem,
} from '@bordo/core';
import { cn } from '@/lib/utils';

const HOURS = Array.from({ length: 17 }, (_, i) => i + 7); // 07:00 .. 23:00

export function DayTimelineView({
  items,
  dayColor,
  onSelectItem,
}: {
  items: ItineraryItem[];
  dayColor: string;
  onSelectItem: (id: string) => void;
}) {
  const { t } = useTranslation();
  const timed = items.filter((i) => Boolean(i.startTime));
  const untimed = items.filter((i) => !i.startTime);

  return (
    <div className="space-y-4 pb-6" data-testid="itinerary-timeline-view">
      {untimed.length > 0 && (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface-muted/40 p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            {t('itinerary.untimed')} ({untimed.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {untimed.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectItem(item.id)}
                className="rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-terracotta cursor-pointer"
              >
                {item.title}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-line bg-surface divide-y divide-line">
        {HOURS.map((hour) => {
          const prefix = String(hour).padStart(2, '0');
          const slotItems = timed.filter((it) => it.startTime?.startsWith(prefix));
          return (
            <div key={hour} className="flex min-h-14 items-stretch">
              <div className="w-16 shrink-0 border-r border-line px-2.5 py-2 text-right tabular-nums text-xs font-medium text-ink-muted">
                {prefix}:00
              </div>
              <div className="flex-1 p-2 space-y-1.5">
                {slotItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectItem(item.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors hover:opacity-90 cursor-pointer"
                    style={{
                      borderColor: dayColor,
                      backgroundColor: `color-mix(in srgb, ${dayColor} 12%, var(--color-surface))`,
                    }}
                  >
                    <div className="min-w-0">
                      <span className="tabular-nums text-xs font-bold mr-2" style={{ color: dayColor }}>
                        {item.startTime}
                      </span>
                      <span className="font-medium text-ink">{item.title}</span>
                    </div>
                    {item.durationMinutes ? (
                      <span className="tabular-nums inline-flex shrink-0 items-center gap-1 text-xs text-ink-muted">
                        <Clock className="h-3 w-3" />
                        {item.durationMinutes}m
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TripCalendarView({
  tripDates,
  selectedDate,
  destinations,
  itemsByDate,
  lodgingNightsSet,
  colorSeed,
  onSelectDay,
}: {
  tripDates: string[];
  selectedDate: string;
  destinations: Destination[];
  itemsByDate: Map<string, ItineraryItem[]>;
  lodgingNightsSet: Set<string>;
  colorSeed: number;
  onSelectDay: (date: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 p-4 overflow-y-auto thin-scrollbar h-full"
      data-testid="itinerary-calendar-view"
    >
      {tripDates.map((date, idx) => {
        const dest = findDestinationForDate(date, destinations);
        const dayItems = itemsByDate.get(date) ?? [];
        const color = getDayColorHex(idx, colorSeed);
        const isSelected = date === selectedDate;
        const hasLodging = lodgingNightsSet.has(date);
        const isLastDay = idx === tripDates.length - 1;

        return (
          <button
            key={date}
            type="button"
            onClick={() => onSelectDay(date)}
            className={cn(
              'flex flex-col rounded-2xl border bg-surface p-3.5 text-left transition-all cursor-pointer hover:shadow-[var(--shadow-paper-md)]',
              isSelected ? 'border-terracotta ring-2 ring-terracotta/30' : 'border-line',
            )}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-line">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: color }}
                />
                <span className="tabular-nums text-xs font-bold text-ink">
                  {t('itinerary.dayNumber', { number: idx + 1 })} · {formatShortDate(date)}
                </span>
              </div>
              <span className="text-[11px] uppercase text-ink-muted">
                {formatWeekdayShort(date)}
              </span>
            </div>

            <div className="mt-2 flex items-center justify-between gap-1 text-xs">
              <span className="font-serif font-semibold text-ink truncate">
                {dest?.name ?? t('itinerary.inTransit')}
              </span>
              {!isLastDay && (
                <BedDouble
                  className={cn(
                    'h-3.5 w-3.5 shrink-0',
                    hasLodging ? 'text-seagreen' : 'text-danger',
                  )}
                />
              )}
            </div>

            <ul className="mt-2.5 flex-1 space-y-1 text-xs text-ink-muted">
              {dayItems.length === 0 ? (
                <li className="italic opacity-70">{t('itinerary.noStops')}</li>
              ) : (
                dayItems.slice(0, 4).map((it) => (
                  <li key={it.id} className="truncate text-ink">
                    {it.startTime ? (
                      <span className="tabular-nums font-semibold mr-1 text-ink-muted">
                        {it.startTime}
                      </span>
                    ) : (
                      '• '
                    )}
                    {it.title}
                  </li>
                ))
              )}
              {dayItems.length > 4 && (
                <li className="text-[11px] font-medium text-terracotta">
                  {t('itinerary.moreStops', { count: dayItems.length - 4 })}
                </li>
              )}
            </ul>
          </button>
        );
      })}
    </div>
  );
}
