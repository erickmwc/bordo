import { useLiveQuery } from 'dexie-react-hooks';
import { Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';
import { evaluateTripHealth, type Reservation, type ReservationType } from '@bordo/core';
import { deleteWithFeedback } from '@/components/feedback/feedback';
import { EmptyState } from '@/components/signature/EmptyState';
import { TicketCard } from '@/components/signature/TicketCard';
import { Button } from '@/components/ui/button';
import { db } from '@/db/database';
import { TripShellLayout } from '@/features/itinerary/TripShellLayout';
import {
  RESERVATION_TYPES,
  ReservationFormModal,
  type ReservationPrefill,
} from './ReservationFormModal';
import { getExactLocation, getReservationMapsUrl } from './reservationLocation';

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

  const documents = useLiveQuery(
    () =>
      db.documents
        .where('tripId')
        .equals(tripId)
        .filter((d) => !d.deletedAt)
        .sortBy('title'),
    [tripId],
  );
  const travelerNames = useLiveQuery(
    () =>
      db.trip_members
        .where('tripId')
        .equals(tripId)
        .filter((m) => !m.deletedAt && Boolean(m.displayName))
        .toArray()
        .then((members) => members.map((m) => m.displayName!)),
    [tripId],
  );

  const [filterType, setFilterType] = useState<'all' | ReservationType>('all');
  // Formulário aberto: `reservation` nula cria uma nova
  const [form, setForm] = useState<{
    reservation: Reservation | null;
    prefill: ReservationPrefill;
  } | null>(null);
  const openNew = (prefill: ReservationPrefill = {}) => setForm({ reservation: null, prefill });

  // Auto-abrir modal pré-preenchido ao vir de um alerta do Painel de Saúde (?new=1&type=lodging&date=...&city=...)
  useEffect(() => {
    const qType = searchParams.get('type') as ReservationType | null;
    const qDate = searchParams.get('date');
    const qCity = searchParams.get('city');
    const qNew = searchParams.get('new');

    if (qNew === '1' || qType || qDate) {
      setForm({
        reservation: null,
        prefill: {
          type: qType && RESERVATION_TYPES.includes(qType) ? qType : undefined,
          date: qDate ?? undefined,
          city: qCity ?? undefined,
        },
      });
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

  const handleDelete = (reservation: Reservation) =>
    deleteWithFeedback(
      { kind: 'delete', table: 'reservations', id: reservation.id },
      {
        undoLabel: 'delete_reservation',
        toast: t('reservations.deleted'),
        confirm: {
          title: t('reservations.deleteConfirm.title', { provider: reservation.provider }),
          description: t('reservations.deleteConfirm.description'),
          confirmLabel: t('common.delete'),
        },
      },
    );

  if (!trip) return null;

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
          <Button onClick={() => openNew()} data-testid="new-reservation-btn">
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
            {t('reservations.all')} ({reservations?.length ?? 0})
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
              <Button onClick={() => openNew()}>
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
                mapsUrl={getReservationMapsUrl(res, destinations ?? [])}
                approximateLocation={
                  res.type === 'lodging' && !getExactLocation(res, destinations ?? [])
                }
                onEdit={() => setForm({ reservation: res, prefill: {} })}
                onDelete={() => void handleDelete(res)}
              />
            ))}
          </div>
        )}
      </div>

      {form && destinations && (
        <ReservationFormModal
          tripId={tripId}
          reservation={form.reservation}
          prefill={form.prefill}
          destinations={destinations}
          documents={documents ?? []}
          travelerNames={travelerNames ?? []}
          onClose={() => setForm(null)}
        />
      )}
    </TripShellLayout>
  );
}
