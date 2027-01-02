import { fromZonedTime } from 'date-fns-tz';
import {
  ChecklistItemSchema,
  ChecklistSchema,
  DayNoteSchema,
  DestinationSchema,
  getTripDates,
  ItineraryItemSchema,
  PlaceSchema,
  ReservationSchema,
  TripSchema,
  type Destination,
} from '@bordo/core';
import { db, getCurrentActorId } from '@/db/database';
import { commitOperations, type Operation } from '@/db/mutations';
import { timeZoneOf } from '@/features/reservations/reservationTimeZones';
import { convertAmountWithTable, loadFxRatesSnapshot } from '@/fx/frankfurter';
import type { ExpenseKind, ItineraryMode } from './api';
import { toCents } from './amounts';

/** O que vai de um aparelho para o outro. Gastos, documentos, fotos e pagamentos nunca entram. */
const SCHEMAS = {
  trips: TripSchema,
  destinations: DestinationSchema,
  places: PlaceSchema,
  day_notes: DayNoteSchema,
  itinerary_items: ItineraryItemSchema,
  reservations: ReservationSchema,
  checklists: ChecklistSchema,
  checklist_items: ChecklistItemSchema,
} as const;

/** Só o que se usa dos esquemas do núcleo */
interface RowSchema {
  safeParse: (value: unknown) => { success: true; data: unknown } | { success: false };
}

type TableName = keyof typeof SCHEMAS;
const TABLES = Object.keys(SCHEMAS) as TableName[];
type Row = Record<string, unknown> & { id: string };
type Rows = Partial<Record<TableName, Row[]>>;

export interface PackagePart {
  /** `null` = base da viagem, que sai já na revelação */
  date: string | null;
  releaseAt: number | null;
  hintAt: number | null;
  rows: Rows;
}

export interface TripPackage {
  mode: ItineraryMode;
  tripId: string;
  title: string;
  digest: string;
  parts: PackagePart[];
  expenses: Array<{ description: string; amount: number; category: ExpenseKind }>;
}

const SYNC_FIELDS = ['createdAt', 'updatedAt', 'updatedBy', 'deletedAt', 'fieldUpdatedAt'];
/** Preços estragariam a prestação de contas da volta; anexos só existem no aparelho de origem. */
const PRIVATE_FIELDS: Record<string, unknown> = {
  cost: null,
  price: null,
  currency: null,
  documentId: null,
  attachmentIds: [],
};

function clean(row: object): Row {
  const copy = { ...row } as Row;
  for (const field of SYNC_FIELDS) delete copy[field];
  for (const [field, empty] of Object.entries(PRIVATE_FIELDS)) {
    if (field in copy) copy[field] = empty;
  }
  if (typeof copy['photoUrl'] === 'string' && copy['photoUrl'].startsWith('blob:')) {
    copy['photoUrl'] = null;
  }
  return copy;
}

const EXPENSE_KINDS: Record<string, ExpenseKind> = {
  lodging: 'lodging',
  food: 'food',
  transport: 'transport',
  activities: 'activities',
};

/** Muda quando o conteúdo muda: evita mandar de novo o mesmo roteiro. */
function digestOf(value: unknown): string {
  const text = JSON.stringify(value);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${text.length}`;
}

/**
 * Monta a viagem do anfitrião para o serviço guardar. No modo dia a dia, cada dia vira uma parte
 * que só é entregue à meia-noite dele, no fuso da cidade; cidades futuras, ideias e checklists
 * não entram antes da hora, porque contariam o que vem depois.
 */
export async function buildTripPackage(
  tripId: string,
  mode: ItineraryMode,
  currency: string,
): Promise<TripPackage | null> {
  const trip = await db.trips.get(tripId);
  if (!trip || trip.deletedAt) return null;
  const active = <T extends { deletedAt?: string | null }>(rows: T[]) =>
    rows.filter((r) => !r.deletedAt);
  const byTrip = { tripId };
  const [destinations, notes, items, reservations, checklists, checklistItems, expenses] =
    await Promise.all([
      db.destinations.where(byTrip).sortBy('arrivalDate').then(active),
      db.day_notes.where(byTrip).sortBy('id').then(active),
      db.itinerary_items.where(byTrip).sortBy('id').then(active),
      db.reservations.where(byTrip).sortBy('id').then(active),
      db.checklists.where(byTrip).sortBy('id').then(active),
      db.checklist_items.where(byTrip).sortBy('id').then(active),
      db.expenses.where(byTrip).sortBy('occurredAt').then(active),
    ]);
  const places = new Map(
    (
      await db.places.bulkGet([
        ...new Set([...items, ...reservations].flatMap((r) => r.placeId ?? [])),
      ])
    ).flatMap((place) => (place && !place.deletedAt ? [[place.id, place] as const] : [])),
  );
  const placesOf = (rows: ReadonlyArray<{ placeId: string | null }>) =>
    [...new Set(rows.flatMap((r) => r.placeId ?? []))].flatMap((id) => places.get(id) ?? []);

  const days = getTripDates(trip.startDate, trip.endDate);
  const dayOfReservation = (startAt: string) => {
    const date = startAt.slice(0, 10);
    if (date < trip.startDate) return null;
    return date > trip.endDate ? trip.endDate : date;
  };
  const rowsFor = (date: string | null): Rows => {
    const everything = mode === 'all';
    const inPart = (value: string | null) => everything || value === date;
    const partItems = items.filter((i) => inPart(i.date) && (everything || i.date !== null));
    const partReservations = reservations.filter((r) => inPart(dayOfReservation(r.startAt)));
    return {
      trips: date === null ? [clean(trip)] : [],
      destinations: destinations
        .filter((d) => inPart(d.arrivalDate <= trip.startDate ? null : d.arrivalDate))
        .map(clean),
      places: placesOf([...partItems, ...partReservations]).map(clean),
      day_notes: notes.filter((n) => inPart(n.date)).map(clean),
      itinerary_items: partItems.map(clean),
      reservations: partReservations.map(clean),
      checklists: everything ? checklists.map(clean) : [],
      checklist_items: everything ? checklistItems.map(clean) : [],
    };
  };

  const base: PackagePart = { date: null, releaseAt: null, hintAt: null, rows: rowsFor(null) };
  const parts =
    mode === 'all'
      ? [base]
      : [
          base,
          ...days.map((date): PackagePart => {
            const releaseAt = dayStart(date, destinations);
            return { date, releaseAt, hintAt: releaseAt - 12 * 3_600_000, rows: rowsFor(date) };
          }),
        ];

  const { table } = await loadFxRatesSnapshot();
  const summary = expenses.flatMap((e) => {
    const amount = convertAmountWithTable(
      ...([e.conversion.amountCharged, e.conversion.billingCurrency] as const),
      ...([currency, table] as const),
    );
    return amount
      ? [
          {
            description: e.description.slice(0, 120),
            amount: toCents(amount.toFixed()),
            category: EXPENSE_KINDS[e.category] ?? 'other',
          },
        ]
      : [];
  });
  const content = { mode, tripId, title: trip.title, parts, expenses: summary };
  return { ...content, digest: digestOf(content) };
}

function dayStart(date: string, destinations: readonly Destination[]): number {
  const city =
    destinations.find((d) => date >= d.arrivalDate && date < d.departureDate) ??
    destinations.at(-1);
  const zone = (city && timeZoneOf(city)) ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  return fromZonedTime(`${date}T00:00:00`, zone).getTime();
}

/** Link que outra pessoa mandou: só os de internet, nunca um que rode código. */
const isWebLink = (url: unknown) => typeof url === 'string' && /^https?:\/\//i.test(url);

/**
 * Grava uma parte recebida no Bordo deste aparelho. Linha fora do formato é deixada de fora, e
 * nada que já existe aqui é tocado: o que o passageiro editou ou apagou fica como está.
 */
export async function importPart(rows: unknown): Promise<void> {
  if (typeof rows !== 'object' || rows === null) return;
  const actorId = await getCurrentActorId();
  const operations: Operation[] = [];
  const now = new Date().toISOString();
  for (const table of TABLES) {
    const list = (rows as Record<string, unknown>)[table];
    if (!Array.isArray(list)) continue;
    for (const raw of list as unknown[]) {
      const filled = { createdAt: now, updatedAt: now, updatedBy: actorId, ...(raw as object) };
      const parsed = (SCHEMAS[table] as RowSchema).safeParse(filled);
      if (!parsed.success) continue;
      const data = clean(parsed.data as Row);
      for (const field of ['mapsUrl', 'bookingUrl', 'website']) {
        if (field in data && !isWebLink(data[field])) data[field] = null;
      }
      if (Array.isArray(data['links'])) {
        data['links'] = (data['links'] as Array<{ url: string }>).filter((l) => isWebLink(l.url));
      }
      if (table === 'trips') Object.assign(data, { ownerId: actorId, isDemo: false });
      if (await db.table(table).get(data.id)) continue;
      operations.push({ kind: 'create', table, data } as unknown as Operation);
    }
  }
  await commitOperations(operations);
}
