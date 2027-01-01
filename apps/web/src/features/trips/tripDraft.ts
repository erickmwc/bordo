import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import {
  computeBboxWithMargin,
  orderKeysBetween,
  sortByOrderKey,
  type DayNote,
  type Destination,
  type ItineraryItem,
  type Trip,
} from '@bordo/core';
import type { Operation } from '@/db/mutations';

export const TRIP_CURRENCIES = [
  'BRL', 'EUR', 'USD', 'GBP', 'CHF', 'HUF', 'PLN', 'CZK', 'RSD', 'BAM', 'CVE', 'ARS', 'MKD',
];

export interface DraftCity {
  /** `null` = cidade ainda não gravada */
  id: string | null;
  name: string;
  countryCode: string;
  lat: number;
  lng: number;
  arrivalDate: string;
  departureDate: string;
}

export interface TripDraft {
  title: string;
  startDate: string;
  endDate: string;
  baseCurrency: string;
  cities: DraftCity[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function shiftDate(date: string, days: number): string {
  return format(addDays(parseISO(date), days), 'yyyy-MM-dd');
}

export function daysBetween(from: string, to: string): number {
  return DATE.test(from) && DATE.test(to)
    ? differenceInCalendarDays(parseISO(to), parseISO(from))
    : 0;
}

export type DateErrorKey = 'datesMissing' | 'endBeforeStart';
export type CityErrorKey = 'cityDatesMissing' | 'cityEndBeforeStart' | 'cityOutsideTrip';

export function validateTripDates(startDate: string, endDate: string): DateErrorKey | null {
  if (!DATE.test(startDate) || !DATE.test(endDate)) return 'datesMissing';
  return endDate < startDate ? 'endBeforeStart' : null;
}

export function validateCityDates(
  city: DraftCity,
  startDate: string,
  endDate: string,
): CityErrorKey | null {
  if (!DATE.test(city.arrivalDate) || !DATE.test(city.departureDate)) return 'cityDatesMissing';
  if (city.departureDate < city.arrivalDate) return 'cityEndBeforeStart';
  return city.arrivalDate < startDate || city.departureDate > endDate ? 'cityOutsideTrip' : null;
}

export function isTripDraftValid(draft: TripDraft): boolean {
  return (
    draft.title.trim() !== '' &&
    validateTripDates(draft.startDate, draft.endDate) === null &&
    draft.cities.every((c) => validateCityDates(c, draft.startDate, draft.endDate) === null)
  );
}

/** Uma cidade nova continua de onde a última termina. */
export function nextCityDates(
  cities: readonly DraftCity[],
  startDate: string,
  endDate: string,
): Pick<DraftCity, 'arrivalDate' | 'departureDate'> {
  const lastDeparture = cities.map((c) => c.departureDate).sort().at(-1);
  return { arrivalDate: lastDeparture ?? startDate, departureDate: endDate };
}

/** Operações que deixam as cidades gravadas iguais às do rascunho, em ordem de chegada. */
export function buildCityOperations(
  tripId: string,
  current: readonly Destination[],
  cities: readonly DraftCity[],
): Operation[] {
  const ordered = [...cities].sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate));
  const keys = orderKeysBetween(null, null, ordered.length);
  const kept = new Set(ordered.map((c) => c.id));
  return [
    ...current
      .filter((dest) => !kept.has(dest.id))
      .map((dest): Operation => ({ kind: 'delete', table: 'destinations', id: dest.id })),
    ...ordered.map((city, i): Operation => {
      const dates = {
        arrivalDate: city.arrivalDate,
        departureDate: city.departureDate,
        orderKey: keys[i]!,
      };
      if (city.id) {
        return { kind: 'update', table: 'destinations', id: city.id, changes: dates };
      }
      return {
        kind: 'create',
        table: 'destinations',
        data: {
          tripId,
          name: city.name,
          countryCode: city.countryCode,
          lat: city.lat,
          lng: city.lng,
          bbox: computeBboxWithMargin([city], 3),
          ...dates,
        },
      };
    }),
  ];
}

/** Paradas que ficariam em um dia que a viagem deixou de ter. */
export function findItemsOutsideTrip(
  items: readonly ItineraryItem[],
  shiftDays: number,
  startDate: string,
  endDate: string,
): ItineraryItem[] {
  return items.filter((item) => {
    if (!item.date) return false;
    const date = shiftDate(item.date, shiftDays);
    return date < startDate || date > endDate;
  });
}

/**
 * Traduz a edição da viagem em operações. `shiftDays` move junto as paradas e as notas do dia; as
 * paradas que sobram fora das novas datas vão para o fim do Banco de Ideias, sem se perder.
 * Reservas ficam como estão: a data delas é a que foi comprada.
 */
export function buildTripUpdateOperations(params: {
  trip: Trip;
  destinations: readonly Destination[];
  items: readonly ItineraryItem[];
  dayNotes: readonly DayNote[];
  draft: TripDraft;
  shiftDays: number;
}): Operation[] {
  const { trip, destinations, items, dayNotes, draft, shiftDays } = params;
  const outside = findItemsOutsideTrip(items, shiftDays, draft.startDate, draft.endDate);
  const outsideIds = new Set(outside.map((item) => item.id));
  const lastIdeaKey = sortByOrderKey(items.filter((i) => i.date === null)).at(-1)?.orderKey;
  const ideaKeys = orderKeysBetween(lastIdeaKey ?? null, null, outside.length);

  return [
    {
      kind: 'update',
      table: 'trips',
      id: trip.id,
      changes: {
        title: draft.title.trim(),
        startDate: draft.startDate,
        endDate: draft.endDate,
        baseCurrency: draft.baseCurrency,
      },
    },
    ...buildCityOperations(trip.id, destinations, draft.cities),
    ...outside.map(
      (item, i): Operation => ({
        kind: 'update',
        table: 'itinerary_items',
        id: item.id,
        changes: { date: null, orderKey: ideaKeys[i]! },
      }),
    ),
    ...(shiftDays === 0
      ? []
      : [
          ...items
            .filter((item) => item.date && !outsideIds.has(item.id))
            .map(
              (item): Operation => ({
                kind: 'update',
                table: 'itinerary_items',
                id: item.id,
                changes: { date: shiftDate(item.date!, shiftDays) },
              }),
            ),
          ...dayNotes.map(
            (note): Operation => ({
              kind: 'update',
              table: 'day_notes',
              id: note.id,
              changes: { date: shiftDate(note.date, shiftDays) },
            }),
          ),
        ]),
  ];
}
