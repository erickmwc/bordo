import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import type { DayNote, Destination, ItineraryItem, Trip, TripMember } from '@bordo/core';
import { confirmAction, deleteWithFeedback, showToast } from '@/components/feedback/feedback';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { db } from '@/db/database';
import { commitOperations, undoManager, type Operation } from '@/db/mutations';
import { CityListEditor } from './CityListEditor';
import {
  buildTripUpdateOperations,
  daysBetween,
  findItemsOutsideTrip,
  isTripDraftValid,
  shiftDate,
  TRIP_CURRENCIES,
  validateTripDates,
  type DraftCity,
} from './tripDraft';

interface TripData {
  trip: Trip;
  destinations: Destination[];
  items: ItineraryItem[];
  dayNotes: DayNote[];
  members: TripMember[];
  /** Pessoas citadas em gastos ou na carteira: apagá-las deixaria valores sem dono */
  peopleInUse: Set<string>;
}

async function loadTripData(tripId: string): Promise<TripData | null> {
  const trip = await db.trips.get(tripId);
  if (!trip) return null;
  const active = <T extends { deletedAt?: string | null }>(rows: T[]) =>
    rows.filter((row) => !row.deletedAt);
  const byTrip = { tripId };
  const [destinations, items, dayNotes, members, expenses, lots] = await Promise.all([
    db.destinations.where(byTrip).toArray().then(active),
    db.itinerary_items.where(byTrip).toArray().then(active),
    db.day_notes.where(byTrip).toArray().then(active),
    db.trip_members.where(byTrip).toArray().then(active),
    db.expenses.where(byTrip).toArray().then(active),
    db.currency_lots.toArray().then(active),
  ]);
  const peopleInUse = new Set([
    ...expenses.flatMap((e) => [e.paidBy, ...e.splits.map((s) => s.memberId)]),
    ...lots.map((lot) => lot.userId),
  ]);
  destinations.sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate));
  return { trip, destinations, items, dayNotes, members, peopleInUse };
}

export function EditTripModal({
  tripId,
  open,
  onOpenChange,
}: {
  tripId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const data = useLiveQuery(() => (open ? loadTripData(tripId) : null), [tripId, open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('trips.edit.title')} className="max-w-xl">
        {data && <EditTripForm initial={data} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function EditTripForm({ initial, onClose }: { initial: TripData; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // Fotografia dos dados na abertura: o formulário não muda enquanto a pessoa edita
  const [{ trip, destinations, items, dayNotes, members, peopleInUse }] = useState(initial);

  const [title, setTitle] = useState(trip.title);
  const [startDate, setStartDate] = useState(trip.startDate);
  const [endDate, setEndDate] = useState(trip.endDate);
  const [baseCurrency, setBaseCurrency] = useState(trip.baseCurrency);
  const [cities, setCities] = useState<DraftCity[]>(destinations);
  const [people, setPeople] = useState(
    members.map((m) => ({ id: m.id as string | null, name: m.displayName ?? '' })),
  );
  const [moveTogether, setMoveTogether] = useState(true);
  const [shiftDays, setShiftDays] = useState(0);
  const [saving, setSaving] = useState(false);
  const lastValidStart = useRef(trip.startDate);

  const draft = { title, startDate, endDate, baseCurrency, cities };
  const datesError = validateTripDates(startDate, endDate);
  const outsideCount = datesError
    ? 0
    : findItemsOutsideTrip(items, shiftDays, startDate, endDate).length;
  const canSave = isTripDraftValid(draft) && people.every((p) => p.name.trim() !== '');

  const handleStartChange = (next: string) => {
    setStartDate(next);
    // O campo fica vazio enquanto a pessoa digita; só uma data completa move o resto
    const delta = daysBetween(lastValidStart.current, next);
    if (!next) return;
    lastValidStart.current = next;
    if (!moveTogether || delta === 0) return;
    setShiftDays((days) => days + delta);
    if (endDate) setEndDate(shiftDate(endDate, delta));
    setCities((list) =>
      list.map((city) => ({
        ...city,
        arrivalDate: city.arrivalDate && shiftDate(city.arrivalDate, delta),
        departureDate: city.departureDate && shiftDate(city.departureDate, delta),
      })),
    );
  };

  const buildPeopleOperations = (): Operation[] => {
    const kept = new Set(people.map((p) => p.id));
    return [
      ...members
        .filter((m) => !kept.has(m.id))
        .map((m): Operation => ({ kind: 'delete', table: 'trip_members', id: m.id })),
      ...people.map((person): Operation => {
        const displayName = person.name.trim();
        if (person.id) {
          return { kind: 'update', table: 'trip_members', id: person.id, changes: { displayName } };
        }
        return {
          kind: 'create',
          table: 'trip_members',
          data: {
            tripId: trip.id,
            userId: null,
            invitedEmail: null,
            displayName,
            role: 'editor',
            status: 'accepted',
          },
        };
      }),
    ];
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    if (
      outsideCount > 0 &&
      !(await confirmAction({
        title: t('trips.edit.outsideConfirm.title', { count: outsideCount }),
        description: t('trips.edit.outsideConfirm.description'),
        confirmLabel: t('trips.edit.outsideConfirm.accept'),
      }))
    ) {
      return;
    }
    setSaving(true);
    try {
      await commitOperations(
        [
          ...buildTripUpdateOperations({ trip, destinations, items, dayNotes, draft, shiftDays }),
          ...buildPeopleOperations(),
        ],
        { recordUndo: true, undoLabel: 'edit_trip' },
      );
      showToast(t('trips.edit.saved'), undoManager.peekUndoId());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const deleted = await deleteWithFeedback(
      { kind: 'delete', table: 'trips', id: trip.id },
      {
        undoLabel: 'delete_trip',
        toast: t('trips.edit.deleted', { title: trip.title }),
        confirm: {
          title: t('trips.edit.deleteConfirm.title', { title: trip.title }),
          description: t('trips.edit.deleteConfirm.description'),
          confirmLabel: t('trips.edit.deleteTrip'),
        },
      },
    );
    if (deleted) void navigate('/');
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-5"
      data-testid="edit-trip-form"
    >
      <Field label={t('trips.wizard.tripTitleLabel')}>
        <Input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          data-testid="edit-trip-title"
        />
      </Field>

      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('trips.wizard.startDate')}>
            <Input
              type="date"
              required
              value={startDate}
              onChange={(e) => handleStartChange(e.target.value)}
              data-testid="edit-trip-start"
            />
          </Field>
          <Field label={t('trips.wizard.endDate')}>
            <Input
              type="date"
              required
              value={endDate}
              min={startDate}
              onChange={(e) => setEndDate(e.target.value)}
              data-testid="edit-trip-end"
            />
          </Field>
        </div>
        {datesError && (
          <p className="text-xs text-danger">{t(`trips.wizard.errors.${datesError}`)}</p>
        )}
        <label className="flex cursor-pointer items-start gap-2 text-xs text-ink">
          <input
            type="checkbox"
            checked={moveTogether}
            onChange={(e) => setMoveTogether(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-terracotta"
          />
          <span>
            {t('trips.edit.moveTogether')}
            <span className="block text-ink-muted">{t('trips.edit.reservationsStay')}</span>
          </span>
        </label>
        {outsideCount > 0 && (
          <p className="text-xs font-medium text-ink" data-testid="edit-trip-outside">
            {t('trips.edit.outsideHint', { count: outsideCount })}
          </p>
        )}
      </div>

      <section className="space-y-3">
        <h3 className="font-serif text-base font-semibold text-ink">{t('trips.edit.cities')}</h3>
        <CityListEditor
          cities={cities}
          startDate={startDate}
          endDate={endDate}
          onChange={setCities}
        />
      </section>

      <section className="space-y-2">
        <h3 className="font-serif text-base font-semibold text-ink">{t('trips.edit.people')}</h3>
        {people.map((person, index) => {
          const member = members.find((m) => m.id === person.id);
          const inUse =
            member !== undefined &&
            (member.role === 'owner' || peopleInUse.has(member.userId ?? member.id));
          return (
            <div key={person.id ?? `new-${index}`} className="flex items-center gap-2">
              <Input
                value={person.name}
                aria-label={t('trips.edit.personName')}
                placeholder={t('trips.edit.personName')}
                onChange={(e) =>
                  setPeople((list) =>
                    list.map((p, i) => (i === index ? { ...p, name: e.target.value } : p)),
                  )
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={inUse}
                title={inUse ? t('trips.edit.personInUse') : undefined}
                aria-label={t('trips.edit.removePerson', { name: person.name })}
                onClick={() => setPeople((list) => list.filter((_, i) => i !== index))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          );
        })}
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => setPeople((list) => [...list, { id: null, name: '' }])}
        >
          <Plus className="h-3.5 w-3.5" />
          {t('trips.edit.addPerson')}
        </Button>
        <p className="text-xs text-ink-muted">{t('trips.edit.personInUse')}</p>
      </section>

      <Field label={t('trips.wizard.baseCurrency')}>
        <Select value={baseCurrency} onChange={(e) => setBaseCurrency(e.target.value)}>
          {[...new Set([trip.baseCurrency, ...TRIP_CURRENCIES])].map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </Select>
      </Field>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={() => void handleDelete()}
          data-testid="delete-trip-btn"
        >
          <Trash2 className="h-4 w-4 text-danger" />
          {t('trips.edit.deleteTrip')}
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" disabled={!canSave || saving} data-testid="edit-trip-save">
            {t('common.save')}
          </Button>
        </div>
      </div>
    </form>
  );
}
