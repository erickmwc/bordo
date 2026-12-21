import { addDays, format, parseISO } from 'date-fns';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';
import { evaluateTripHealth, type Reservation, type ReservationType } from '@bordo/core';
import { EmptyState } from '@/components/signature/EmptyState';
import { TicketCard } from '@/components/signature/TicketCard';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select, Textarea } from '@/components/ui/input';
import { db } from '@/db/database';
import { createRecord, softDeleteRecord } from '@/db/mutations';
import { TripShellLayout } from '@/features/itinerary/TripShellLayout';

const RESERVATION_TYPES: ReservationType[] = [
  'lodging',
  'flight',
  'train',
  'bus',
  'car',
  'event',
  'restaurant',
  'other',
];

const COMMON_TIMEZONES = [
  'Europe/Belgrade',
  'Europe/Sarajevo',
  'Europe/Budapest',
  'Europe/Warsaw',
  'Europe/Prague',
  'Europe/Madrid',
  'America/Sao_Paulo',
  'Europe/Lisbon',
  'UTC',
];

export function ReservationsPage() {
  const { tripId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();

  const trip = useLiveQuery(() => db.trips.get(tripId), [tripId]);
  const destinations = useLiveQuery(
    () =>
      db.destinations
        .where('tripId')
        .equals(tripId)
        .filter((d) => !d.deletedAt)
        .toArray(),
    [tripId],
  );
  const reservations = useLiveQuery(
    () =>
      db.reservations
        .where('tripId')
        .equals(tripId)
        .filter((r) => !r.deletedAt)
        .sortBy('startAt'),
    [tripId],
  );
  const items = useLiveQuery(
    () =>
      db.itinerary_items
        .where('tripId')
        .equals(tripId)
        .filter((i) => !i.deletedAt)
        .toArray(),
    [tripId],
  );
  const checklistItems = useLiveQuery(
    () =>
      db.checklist_items
        .where('tripId')
        .equals(tripId)
        .filter((c) => !c.deletedAt)
        .toArray(),
    [tripId],
  );

  const [filterType, setFilterType] = useState<'all' | ReservationType>('all');
  const [modalOpen, setModalOpen] = useState(false);

  // Campos do formulário
  const [type, setType] = useState<ReservationType>('lodging');
  const [provider, setProvider] = useState('');
  const [confirmationCode, setConfirmationCode] = useState('');
  const [startAt, setStartAt] = useState('');
  const [startTimeZone, setStartTimeZone] = useState('Europe/Prague');
  const [endAt, setEndAt] = useState('');
  const [endTimeZone, setEndTimeZone] = useState('Europe/Prague');
  const [originName, setOriginName] = useState('');
  const [destinationName, setDestinationName] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [gateOrPlatform, setGateOrPlatform] = useState('');
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState('EUR');
  const [notes, setNotes] = useState('');

  // Auto-abrir modal pré-preenchido ao vir de um alerta do Painel de Saúde (?new=1&type=lodging&date=...&city=...)
  useEffect(() => {
    const qType = searchParams.get('type') as ReservationType | null;
    const qDate = searchParams.get('date');
    const qCity = searchParams.get('city');
    const qNew = searchParams.get('new');

    if (qNew === '1' || qType || qDate) {
      if (qType && RESERVATION_TYPES.includes(qType)) setType(qType);
      if (qCity) {
        setCity(qCity);
        setDestinationName(qCity);
      }
      if (qDate && /^\d{4}-\d{2}-\d{2}$/.test(qDate)) {
        const nextDay = format(addDays(parseISO(qDate), 1), 'yyyy-MM-dd');
        setStartAt(`${qDate}T15:00`);
        setEndAt(`${nextDay}T10:00`);
      }
      setModalOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const health = useMemo(() => {
    if (!trip) return null;
    return evaluateTripHealth({
      trip,
      destinations: destinations ?? [],
      reservations: reservations ?? [],
      itineraryItems: items ?? [],
      checklistItems: checklistItems ?? [],
    });
  }, [trip, destinations, reservations, items, checklistItems]);

  const filtered = useMemo(() => {
    const list = reservations ?? [];
    if (filterType === 'all') return list;
    return list.filter((r) => r.type === filterType);
  }, [reservations, filterType]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!provider.trim() || !startAt || !endAt) return;

    // Se for hospedagem numa cidade conhecida, herdar coordenadas da cidade para aparecer como pino no mapa
    const matchedDest = (destinations ?? []).find(
      (d) => d.name.toLowerCase() === (city || destinationName).trim().toLowerCase(),
    );

    const cleanPrice = price.trim().replace(',', '.');
    const validPrice = /^\d+(\.\d+)?$/.test(cleanPrice) ? cleanPrice : null;

    await createRecord('reservations', {
      tripId,
      type,
      provider: provider.trim(),
      confirmationCode: confirmationCode.trim() || null,
      startAt: startAt.length === 16 ? `${startAt}:00` : startAt,
      startTimeZone,
      endAt: endAt.length === 16 ? `${endAt}:00` : endAt,
      endTimeZone,
      originName: originName.trim() || null,
      originLat: null,
      originLng: null,
      destinationName: destinationName.trim() || city.trim() || null,
      destinationLat: matchedDest?.lat ?? null,
      destinationLng: matchedDest?.lng ?? null,
      placeId: null,
      address: address.trim() || null,
      city: city.trim() || destinationName.trim() || null,
      gateOrPlatform: gateOrPlatform.trim() || null,
      travelers: ['Viajante Principal'],
      price: validPrice,
      currency: validPrice ? currency.toUpperCase() : null,
      documentId: null,
      notes: notes.trim(),
      parsedBy: 'manual',
    });

    setProvider('');
    setConfirmationCode('');
    setNotes('');
    setModalOpen(false);
  };

  if (!trip) return null;

  const isTransport = type === 'flight' || type === 'train' || type === 'bus' || type === 'car';

  return (
    <TripShellLayout tripId={trip.id} tripTitle={trip.title} alertCount={health?.alerts.length ?? 0}>
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-bold text-ink">
              {t('reservations.title')}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">{t('reservations.subtitle')}</p>
          </div>
          <Button onClick={() => setModalOpen(true)} data-testid="new-reservation-btn">
            <Plus className="h-4 w-4" />
            {t('reservations.newReservation')}
          </Button>
        </div>

        {/* Filtros por tipo */}
        <div className="flex flex-wrap gap-1.5">
          <Button
            size="sm"
            variant={filterType === 'all' ? 'primary' : 'secondary'}
            onClick={() => setFilterType('all')}
          >
            Todas ({reservations?.length ?? 0})
          </Button>
          {RESERVATION_TYPES.map((tp) => {
            const count = (reservations ?? []).filter((r) => r.type === tp).length;
            if (count === 0) return null;
            return (
              <Button
                key={tp}
                size="sm"
                variant={filterType === tp ? 'primary' : 'secondary'}
                onClick={() => setFilterType(tp)}
              >
                {t(`reservations.types.${tp}`)} ({count})
              </Button>
            );
          })}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title={t('reservations.empty.title')}
            description={t('reservations.empty.description')}
            illustration="tickets"
            action={
              <Button onClick={() => setModalOpen(true)}>
                <Plus className="h-4 w-4" />
                {t('reservations.newReservation')}
              </Button>
            }
          />
        ) : (
          <div className="space-y-4">
            {filtered.map((res: Reservation) => (
              <TicketCard
                key={res.id}
                reservation={res}
                onDelete={(id) => void softDeleteRecord('reservations', id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Modal de nova reserva */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent title={t('reservations.newReservation')} className="max-w-xl">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  {t('reservations.fields.type')}
                </label>
                <Select
                  value={type}
                  onChange={(e) => setType(e.target.value as ReservationType)}
                  data-testid="res-type-select"
                >
                  {RESERVATION_TYPES.map((tp) => (
                    <option key={tp} value={tp}>
                      {t(`reservations.types.${tp}`)}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  {t('reservations.fields.confirmationCode')}
                </label>
                <Input
                  value={confirmationCode}
                  onChange={(e) => setConfirmationCode(e.target.value)}
                  placeholder="Ex.: PRG-8421"
                  data-testid="res-code-input"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {t('reservations.fields.provider')}
              </label>
              <Input
                required
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                placeholder={type === 'lodging' ? 'Ex.: Hotel Boutique Praga' : 'Ex.: Iberia IB3141'}
                data-testid="res-provider-input"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  {t('reservations.fields.startAt')}
                </label>
                <Input
                  type="datetime-local"
                  required
                  value={startAt}
                  onChange={(e) => setStartAt(e.target.value)}
                  data-testid="res-start-input"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  {t('reservations.fields.startTimeZone')}
                </label>
                <Select value={startTimeZone} onChange={(e) => setStartTimeZone(e.target.value)}>
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  {t('reservations.fields.endAt')}
                </label>
                <Input
                  type="datetime-local"
                  required
                  value={endAt}
                  onChange={(e) => setEndAt(e.target.value)}
                  data-testid="res-end-input"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  {t('reservations.fields.endTimeZone')}
                </label>
                <Select value={endTimeZone} onChange={(e) => setEndTimeZone(e.target.value)}>
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {isTransport ? (
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">
                    {t('reservations.fields.origin')}
                  </label>
                  <Input
                    value={originName}
                    onChange={(e) => setOriginName(e.target.value)}
                    placeholder="Ex.: Praga"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">
                    {t('reservations.fields.destination')}
                  </label>
                  <Input
                    value={destinationName}
                    onChange={(e) => setDestinationName(e.target.value)}
                    placeholder="Ex.: Madri"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">
                    {t('reservations.fields.gateOrPlatform')}
                  </label>
                  <Input
                    value={gateOrPlatform}
                    onChange={(e) => setGateOrPlatform(e.target.value)}
                    placeholder="Portão B4"
                  />
                </div>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">
                    {t('reservations.fields.city')}
                  </label>
                  <Input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Ex.: Praga"
                    data-testid="res-city-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">
                    {t('reservations.fields.address')}
                  </label>
                  <Input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Rua e número"
                  />
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  {t('reservations.fields.price')}
                </label>
                <Input value={price} onChange={(e) => setPrice(e.target.value)} placeholder="150.00" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  {t('reservations.fields.currency')}
                </label>
                <Input
                  value={currency}
                  maxLength={3}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {t('reservations.fields.notes')}
              </label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" data-testid="res-submit-btn">
                {t('common.save')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </TripShellLayout>
  );
}
