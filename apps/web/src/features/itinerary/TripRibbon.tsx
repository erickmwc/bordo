import { useDroppable } from '@dnd-kit/core';
import { AlertCircle, BedDouble } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  findDestinationForDate,
  formatShortDate,
  formatWeekdayShort,
  getDayColorHex,
  type Destination,
  type HealthAlert,
} from '@bordo/core';
import { cn } from '@/lib/utils';

export interface TripRibbonDayInfo {
  date: string;
  dayNumber: number;
  cityName: string;
  hasLodging: boolean;
  hasAlert: boolean;
  color: string;
}

function RibbonStamp({
  day,
  selected,
  onSelect,
  enableDrop,
}: {
  day: TripRibbonDayInfo;
  selected: boolean;
  onSelect: () => void;
  enableDrop: boolean;
}) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({
    id: `day-drop:${day.date}`,
    disabled: !enableDrop,
    data: { type: 'day', date: day.date },
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      onClick={onSelect}
      data-testid={`ribbon-day-${day.date}`}
      aria-current={selected ? 'date' : undefined}
      className={cn(
        'stamp-border relative flex shrink-0 flex-col items-start justify-between rounded-xl border px-2.5 py-1.5 text-left transition-all cursor-pointer min-w-[84px] sm:min-w-[96px]',
        selected
          ? 'border-ink bg-surface-elevated ring-2 ring-terracotta/40 -translate-y-0.5'
          : 'border-line bg-surface hover:bg-surface-muted/70',
        isOver && 'scale-105 ring-2 ring-terracotta bg-terracotta/15 border-terracotta',
      )}
    >
      {/* Faixa superior na cor do dia */}
      <span
        className="absolute inset-x-2 top-0 h-1 rounded-b-full"
        style={{ backgroundColor: day.color }}
      />

      <div className="mt-0.5 flex w-full items-center justify-between gap-1">
        <span className="tabular-nums text-[11px] font-bold text-ink">
          D{day.dayNumber} · {formatShortDate(day.date)}
        </span>
        {day.hasAlert ? (
          <AlertCircle
            className="h-3.5 w-3.5 shrink-0 text-danger"
            aria-label={t('itinerary.dayAlert')}
          />
        ) : day.hasLodging ? (
          <BedDouble className="h-3 w-3 shrink-0 text-seagreen" aria-label={t('itinerary.dayHasLodging')} />
        ) : null}
      </div>

      <div className="mt-0.5 flex w-full items-center justify-between gap-1">
        <span className="truncate text-[11px] font-medium text-ink-muted max-w-[74px]">
          {day.cityName || formatWeekdayShort(day.date)}
        </span>
      </div>
    </button>
  );
}

/**
 * Elemento de assinatura: Fita da Viagem.
 * Faixa horizontal no topo com carimbos coloridos por dia, cidade, ícone de hospedagem e alerta.
 * Também aceita arrastar e soltar itens de um dia para o carimbo de outro dia.
 */
export function TripRibbon({
  tripDates,
  selectedDate,
  onSelectDate,
  destinations,
  lodgingNightsSet,
  alerts,
  colorSeed,
  enableDrop = true,
}: {
  tripDates: string[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
  destinations: Destination[];
  lodgingNightsSet: Set<string>;
  alerts: HealthAlert[];
  colorSeed: number;
  enableDrop?: boolean;
}) {
  const { t } = useTranslation();
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const alertDates = new Set<string>();
  for (const a of alerts) {
    if (typeof a.params['date'] === 'string') {
      alertDates.add(a.params['date']);
    }
  }

  useEffect(() => {
    const container = scrollerRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(
      `[data-testid="ribbon-day-${selectedDate}"]`,
    );
    activeEl?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [selectedDate]);

  return (
    <div
      className="border-b border-line bg-paper/95 backdrop-blur-sm"
      role="navigation"
      aria-label={t('itinerary.ribbon')}
    >
      <div
        ref={scrollerRef}
        className="thin-scrollbar flex items-center gap-2 overflow-x-auto px-3 py-2"
      >
        {tripDates.map((date, idx) => {
          const dest = findDestinationForDate(date, destinations);
          const dayInfo: TripRibbonDayInfo = {
            date,
            dayNumber: idx + 1,
            cityName: dest?.name ?? '',
            hasLodging: lodgingNightsSet.has(date),
            hasAlert: alertDates.has(date),
            color: getDayColorHex(idx, colorSeed),
          };
          return (
            <RibbonStamp
              key={date}
              day={dayInfo}
              selected={date === selectedDate}
              onSelect={() => onSelectDate(date)}
              enableDrop={enableDrop}
            />
          );
        })}
      </div>
    </div>
  );
}
