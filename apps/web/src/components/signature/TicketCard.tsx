import {
  BedDouble,
  Bus,
  Calendar,
  Car,
  Check,
  Copy,
  ExternalLink,
  MapPin,
  Pencil,
  Plane,
  Ticket,
  TrainFront,
  Trash2,
  Utensils,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatMoney, type Reservation, type ReservationType } from '@bordo/core';
import { cn } from '@/lib/utils';
import { Badge } from '../ui/badge';

const TYPE_ICONS: Record<ReservationType, typeof Plane> = {
  flight: Plane,
  lodging: BedDouble,
  train: TrainFront,
  bus: Bus,
  car: Car,
  event: Ticket,
  restaurant: Utensils,
  other: Calendar,
};

function formatIsoTime(iso: string): { date: string; time: string } {
  const datePart = iso.slice(0, 10);
  const timeMatch = iso.match(/T(\d{2}:\d{2})/);
  return {
    date: datePart.split('-').reverse().join('/'),
    time: timeMatch?.[1] ?? '',
  };
}

export function TicketCard({
  reservation,
  onEdit,
  onDelete,
  mapsUrl,
  approximateLocation = false,
  className,
}: {
  reservation: Reservation;
  onEdit?: () => void;
  onDelete?: () => void;
  mapsUrl?: string | null;
  /** A posição é só o centro da cidade */
  approximateLocation?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const Icon = TYPE_ICONS[reservation.type] ?? Ticket;
  const start = formatIsoTime(reservation.startAt);
  const end = formatIsoTime(reservation.endAt);

  const handleCopyCode = async () => {
    if (!reservation.confirmationCode) return;
    try {
      await navigator.clipboard.writeText(reservation.confirmationCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignorar se clipboard indisponível
    }
  };

  return (
    <article
      className={cn(
        'group relative flex flex-col sm:flex-row overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-paper-sm)] transition-shadow hover:shadow-[var(--shadow-paper-md)]',
        className,
      )}
    >
      {/* Corpo principal do bilhete */}
      <div className="flex-1 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-terracotta/15 text-terracotta">
              <Icon className="h-4 w-4" />
            </span>
            <Badge variant={reservation.type === 'lodging' ? 'seagreen' : 'default'}>
              {t(`reservations.types.${reservation.type}`)}
            </Badge>
          </div>
          {reservation.price && reservation.currency && (
            <span className="tabular-nums text-sm font-semibold text-ink">
              {formatMoney(reservation.price, reservation.currency)}
            </span>
          )}
        </div>

        <h3 className="mt-2.5 font-serif text-lg font-semibold leading-snug text-ink">
          {reservation.provider}
        </h3>

        {(reservation.originName || reservation.destinationName || reservation.address) && (
          <p className="mt-1 text-sm text-ink-muted">
            {reservation.originName && reservation.destinationName
              ? `${reservation.originName} → ${reservation.destinationName}`
              : reservation.address || reservation.destinationName || reservation.city}
          </p>
        )}

        <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-surface-muted/70 p-3 text-xs">
          <div>
            <span className="block text-ink-muted">{t('reservations.fields.startAt')}</span>
            <span className="tabular-nums font-semibold text-ink">
              {start.date} {start.time}
            </span>
            <span className="block text-[11px] text-ink-muted">{reservation.startTimeZone}</span>
          </div>
          <div>
            <span className="block text-ink-muted">{t('reservations.fields.endAt')}</span>
            <span className="tabular-nums font-semibold text-ink">
              {end.date} {end.time}
            </span>
            <span className="block text-[11px] text-ink-muted">{reservation.endTimeZone}</span>
          </div>
        </div>

        {reservation.notes && (
          <p className="mt-2.5 text-xs text-ink-muted italic">{reservation.notes}</p>
        )}

        {approximateLocation && (
          <p className="mt-2.5 flex items-start gap-1.5 text-xs text-ink-muted">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-amber" />
            {t('reservations.location.approximateCard')}
          </p>
        )}

        {(mapsUrl || reservation.bookingUrl) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {mapsUrl && (
              <ExternalButton
                href={mapsUrl}
                icon={MapPin}
                label={t('common.openGoogleMaps')}
                testId={`reservation-maps-${reservation.id}`}
              />
            )}
            {reservation.bookingUrl && (
              <ExternalButton
                href={reservation.bookingUrl}
                icon={ExternalLink}
                label={t('reservations.openBooking')}
                testId={`reservation-booking-${reservation.id}`}
              />
            )}
          </div>
        )}
      </div>

      {/* Canhoto destacável com recorte picotado */}
      <div className="ticket-perforation flex flex-row sm:flex-col items-center sm:items-stretch justify-between gap-3 bg-surface-muted/40 p-4 sm:w-44">
        <div className="min-w-0">
          <span className="block text-[10px] font-semibold uppercase tracking-widest text-ink-muted">
            {t('reservations.fields.confirmationCode')}
          </span>
          <div className="mt-1 flex items-center gap-1.5">
            <code className="tabular-nums truncate rounded-lg bg-surface px-2 py-1 font-mono text-xs font-bold text-ink border border-line">
              {reservation.confirmationCode || '—'}
            </code>
            {reservation.confirmationCode && (
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                aria-label={t('common.copy')}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface hover:text-ink cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-seagreen" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            )}
          </div>
          {reservation.gateOrPlatform && (
            <p className="mt-2 text-xs font-medium text-ink-muted">{reservation.gateOrPlatform}</p>
          )}
        </div>

        {(onEdit || onDelete) && (
          <div className="flex shrink-0 flex-col gap-1.5">
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                data-testid={`edit-reservation-${reservation.id}`}
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs text-ink hover:bg-surface-muted cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>{t('common.edit')}</span>
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                data-testid={`delete-reservation-${reservation.id}`}
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs text-danger hover:bg-danger-soft cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t('common.delete')}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

function ExternalButton({
  href,
  icon: Icon,
  label,
  testId,
}: {
  href: string;
  icon: typeof MapPin;
  label: string;
  testId: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-testid={testId}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted"
    >
      <Icon className="h-3.5 w-3.5 text-terracotta" />
      {label}
    </a>
  );
}
