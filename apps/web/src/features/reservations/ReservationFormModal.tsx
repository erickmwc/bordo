import { addDays, format, parseISO } from 'date-fns';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  formatAmountForInput,
  parseAmountInput,
  extractFirstUrl,
  type Coordinates,
  type Destination,
  type Reservation,
  type ReservationType,
  type TripDocument,
} from '@bordo/core';
import { AmountInput } from '@/components/ui/amount-input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { commitOperations } from '@/db/mutations';
import { readGoogleMapsLink } from '@/geocoding/search';
import { ReservationLocationFields } from './ReservationLocationFields';
import { getExactLocation } from './reservationLocation';
import { COMMON_TIMEZONES, suggestTimeZone } from './reservationTimeZones';

export const RESERVATION_TYPES: ReservationType[] = [
  'lodging',
  'flight',
  'train',
  'bus',
  'car',
  'event',
  'restaurant',
  'other',
];

const TRANSPORT_TYPES: ReservationType[] = ['flight', 'train', 'bus', 'car'];

/** Valores que já vêm preenchidos ao criar a partir de um alerta do Painel de Saúde. */
export interface ReservationPrefill {
  type?: ReservationType;
  date?: string;
  city?: string;
}

function buildInitialFields(
  reservation: Reservation | null,
  prefill: ReservationPrefill,
  destinations: readonly Destination[],
) {
  if (reservation) {
    return {
      type: reservation.type,
      provider: reservation.provider,
      confirmationCode: reservation.confirmationCode ?? '',
      startAt: reservation.startAt.slice(0, 16),
      startTimeZone: reservation.startTimeZone,
      endAt: reservation.endAt.slice(0, 16),
      endTimeZone: reservation.endTimeZone,
      originName: reservation.originName ?? '',
      destinationName: reservation.destinationName ?? '',
      city: reservation.city ?? '',
      address: reservation.address ?? '',
      gateOrPlatform: reservation.gateOrPlatform ?? '',
      price: formatAmountForInput(reservation.price),
      currency: reservation.currency ?? 'EUR',
      notes: reservation.notes,
      documentId: reservation.documentId ?? '',
      mapsText: reservation.mapsUrl ?? '',
      bookingText: reservation.bookingUrl ?? '',
    };
  }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(prefill.date ?? '') ? prefill.date! : '';
  const zone = suggestTimeZone(destinations, date);
  return {
    type: prefill.type ?? 'lodging',
    provider: '',
    confirmationCode: '',
    startAt: date && `${date}T15:00`,
    startTimeZone: zone,
    endAt: date && `${format(addDays(parseISO(date), 1), 'yyyy-MM-dd')}T10:00`,
    endTimeZone: zone,
    originName: '',
    destinationName: prefill.city ?? '',
    city: prefill.city ?? '',
    address: '',
    gateOrPlatform: '',
    price: '',
    currency: 'EUR',
    notes: '',
    documentId: '',
    mapsText: '',
    bookingText: '',
  };
}

/** Cria (`reservation` nula) ou edita uma reserva. */
export function ReservationFormModal({
  onClose,
  ...props
}: {
  tripId: string;
  reservation: Reservation | null;
  prefill: ReservationPrefill;
  destinations: Destination[];
  documents: TripDocument[];
  travelerNames: string[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={t(props.reservation ? 'reservations.editReservation' : 'reservations.newReservation')}
        className="max-w-xl"
      >
        <ReservationForm {...props} onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}

function ReservationForm({
  tripId,
  reservation,
  prefill,
  destinations,
  documents,
  travelerNames,
  onClose,
}: Parameters<typeof ReservationFormModal>[0]) {
  const { t } = useTranslation();
  const [fields, setFields] = useState(() =>
    buildInitialFields(reservation, prefill, destinations),
  );
  const [location, setLocation] = useState<Coordinates | null>(() =>
    reservation ? getExactLocation(reservation, destinations) : null,
  );
  const [saving, setSaving] = useState(false);
  const set = (changes: Partial<typeof fields>) => setFields((prev) => ({ ...prev, ...changes }));

  const isTransport = TRANSPORT_TYPES.includes(fields.type);
  const price = fields.price.trim() ? parseAmountInput(fields.price) : null;
  const priceInvalid = fields.price.trim() !== '' && price === null;
  // Com fusos diferentes, chegar "antes" de sair no relógio é possível (ex.: voo para oeste)
  const endBeforeStart =
    fields.startAt !== '' &&
    fields.endAt !== '' &&
    fields.startTimeZone === fields.endTimeZone &&
    fields.endAt < fields.startAt;

  const mapsUrl = readGoogleMapsLink(fields.mapsText);
  const mapsInvalid = !isTransport && fields.mapsText.trim() !== '' && !mapsUrl;
  const bookingUrl = extractFirstUrl(fields.bookingText);
  const bookingInvalid = fields.bookingText.trim() !== '' && !bookingUrl;
  const findCity = (name: string | null | undefined) =>
    destinations.find((d) => d.name.toLowerCase() === name?.trim().toLowerCase()) ?? null;
  const isInvalid = endBeforeStart || priceInvalid || mapsInvalid || bookingInvalid;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fields.provider.trim() || !fields.startAt || !fields.endAt) return;
    if (isInvalid) return;

    const text = (value: string) => value.trim() || null;
    const city = isTransport
      ? (text(fields.destinationName) ?? text(fields.city))
      : text(fields.city);
    const destinationName = isTransport ? text(fields.destinationName) : city;
    const placeChanged =
      destinationName !== (reservation?.destinationName ?? null) ||
      city !== (reservation?.city ?? null);
    // Sem posição exata, o centro da cidade serve só para a reserva aparecer no mapa
    const position = (isTransport ? null : location) ?? findCity(city);
    const positionChanged =
      placeChanged ||
      (!isTransport &&
        (position?.lat !== reservation?.destinationLat ||
          position?.lng !== reservation?.destinationLng));

    const data = {
      type: fields.type,
      provider: fields.provider.trim(),
      confirmationCode: text(fields.confirmationCode),
      startAt: `${fields.startAt}:00`,
      startTimeZone: fields.startTimeZone,
      endAt: `${fields.endAt}:00`,
      endTimeZone: fields.endTimeZone,
      originName: isTransport ? text(fields.originName) : null,
      destinationName,
      city,
      address: text(fields.address),
      gateOrPlatform: isTransport ? text(fields.gateOrPlatform) : null,
      price,
      currency: price ? fields.currency.toUpperCase() : null,
      notes: fields.notes.trim(),
      documentId: fields.documentId || null,
      mapsUrl: isTransport ? null : mapsUrl,
      bookingUrl,
      ...(positionChanged
        ? {
            destinationLat: position?.lat ?? null,
            destinationLng: position?.lng ?? null,
            placeId: null,
          }
        : {}),
      ...(reservation && text(fields.originName) !== reservation.originName
        ? { originLat: null, originLng: null }
        : {}),
    };

    setSaving(true);
    try {
      await commitOperations(
        [
          reservation
            ? { kind: 'update', table: 'reservations', id: reservation.id, changes: data }
            : {
                kind: 'create',
                table: 'reservations',
                data: {
                  tripId,
                  originLat: null,
                  originLng: null,
                  destinationLat: null,
                  destinationLng: null,
                  placeId: null,
                  travelers: travelerNames,
                  parsedBy: 'manual',
                  ...data,
                },
              },
        ],
        { recordUndo: true, undoLabel: reservation ? 'edit_reservation' : 'create_reservation' },
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const zoneOptions = [
    ...new Set([fields.startTimeZone, fields.endTimeZone, ...COMMON_TIMEZONES]),
  ].map((tz) => (
    <option key={tz} value={tz}>
      {tz}
    </option>
  ));

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('reservations.fields.type')}>
          <Select
            value={fields.type}
            onChange={(e) => set({ type: e.target.value as ReservationType })}
            data-testid="res-type-select"
          >
            {RESERVATION_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`reservations.types.${type}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('reservations.fields.confirmationCode')}>
          <Input
            value={fields.confirmationCode}
            onChange={(e) => set({ confirmationCode: e.target.value })}
            placeholder={t('reservations.placeholders.code')}
            data-testid="res-code-input"
          />
        </Field>
      </div>

      <Field label={t('reservations.fields.provider')}>
        <Input
          required
          value={fields.provider}
          onChange={(e) => set({ provider: e.target.value })}
          placeholder={t(
            fields.type === 'lodging'
              ? 'reservations.placeholders.lodging'
              : 'reservations.placeholders.provider',
          )}
          data-testid="res-provider-input"
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('reservations.fields.startAt')}>
          <Input
            type="datetime-local"
            required
            value={fields.startAt}
            onChange={(e) => set({ startAt: e.target.value })}
            data-testid="res-start-input"
          />
        </Field>
        <Field label={t('reservations.fields.startTimeZone')}>
          <Select
            value={fields.startTimeZone}
            onChange={(e) => set({ startTimeZone: e.target.value })}
          >
            {zoneOptions}
          </Select>
        </Field>
        <Field
          label={t('reservations.fields.endAt')}
          error={endBeforeStart ? t('reservations.endBeforeStart') : null}
        >
          <Input
            type="datetime-local"
            required
            value={fields.endAt}
            onChange={(e) => set({ endAt: e.target.value })}
            data-testid="res-end-input"
          />
        </Field>
        <Field label={t('reservations.fields.endTimeZone')}>
          <Select value={fields.endTimeZone} onChange={(e) => set({ endTimeZone: e.target.value })}>
            {zoneOptions}
          </Select>
        </Field>
      </div>

      {isTransport ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t('reservations.fields.origin')}>
            <Input
              value={fields.originName}
              onChange={(e) => set({ originName: e.target.value })}
              placeholder={t('reservations.placeholders.origin')}
            />
          </Field>
          <Field label={t('reservations.fields.destination')}>
            <Input
              value={fields.destinationName}
              onChange={(e) => set({ destinationName: e.target.value })}
              placeholder={t('reservations.placeholders.destination')}
            />
          </Field>
          <Field label={t('reservations.fields.gateOrPlatform')}>
            <Input
              value={fields.gateOrPlatform}
              onChange={(e) => set({ gateOrPlatform: e.target.value })}
              placeholder={t('reservations.placeholders.gate')}
            />
          </Field>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('reservations.fields.city')}>
            <Input
              value={fields.city}
              onChange={(e) => {
                set({ city: e.target.value });
                // Outra cidade: a posição marcada antes deixa de valer
                if (!mapsUrl) setLocation(null);
              }}
              placeholder={t('reservations.placeholders.origin')}
              data-testid="res-city-input"
            />
          </Field>
          <Field label={t('reservations.fields.address')}>
            <Input
              value={fields.address}
              onChange={(e) => set({ address: e.target.value })}
              placeholder={t('reservations.placeholders.address')}
            />
          </Field>
        </div>
      )}

      {!isTransport && (
        <ReservationLocationFields
          mapsText={fields.mapsText}
          location={location}
          address={fields.address}
          cityName={fields.city}
          city={findCity(fields.city)}
          onMapsTextChange={(mapsText) => set({ mapsText })}
          onLocationChange={setLocation}
        />
      )}

      <Field
        label={t('reservations.fields.bookingUrl')}
        error={bookingInvalid ? t('reservations.location.invalidLink') : null}
      >
        <Input
          value={fields.bookingText}
          onChange={(e) => set({ bookingText: e.target.value })}
          placeholder={t('reservations.placeholders.bookingUrl')}
          data-testid="res-booking-input"
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('reservations.fields.price')}>
          <AmountInput
            value={fields.price}
            currency={fields.currency}
            onValueChange={(value) => set({ price: value })}
            data-testid="res-price-input"
          />
        </Field>
        <Field label={t('reservations.fields.currency')}>
          <Input
            value={fields.currency}
            maxLength={3}
            pattern="[A-Za-z]{3}"
            onChange={(e) => set({ currency: e.target.value.toUpperCase() })}
          />
        </Field>
      </div>

      {documents.length > 0 && (
        <Field label={t('reservations.fields.document')}>
          <Select value={fields.documentId} onChange={(e) => set({ documentId: e.target.value })}>
            <option value="">{t('common.none')}</option>
            {documents.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.title}
              </option>
            ))}
          </Select>
        </Field>
      )}

      <Field label={t('reservations.fields.notes')}>
        <Textarea value={fields.notes} onChange={(e) => set({ notes: e.target.value })} />
      </Field>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button
          type="submit"
          disabled={saving || isInvalid}
          data-testid="res-submit-btn"
        >
          {t('common.save')}
        </Button>
      </div>
    </form>
  );
}
