import { addDays, eachDayOfInterval, format, parseISO } from 'date-fns';
import { compareOrderKeys } from '../ordering/index.js';
import type {
  ChecklistItem,
  Destination,
  ItineraryItem,
  Reservation,
  Trip,
} from '../schemas/entities.js';

export type HealthAlertType =
  | 'missing_lodging'
  | 'duplicate_lodging'
  | 'lodging_city_mismatch'
  | 'missing_intercity_transport'
  | 'checkin_before_arrival'
  | 'checkout_after_departure'
  | 'item_outside_trip_dates'
  | 'pending_required_document';

export type HealthAlertSeverity = 'error' | 'warning';

export interface HealthAlertAction {
  kind: 'open_reservations' | 'open_itinerary_day' | 'open_checklists';
  date?: string;
  city?: string;
  checklistId?: string;
  itemId?: string;
}

export interface HealthAlert {
  id: string;
  type: HealthAlertType;
  severity: HealthAlertSeverity;
  /** Chave de tradução i18next */
  titleKey: string;
  descriptionKey: string;
  params: Record<string, string | number>;
  action: HealthAlertAction;
}

export interface TripHealthSummary {
  totalDays: number;
  totalNights: number;
  coveredNights: number;
  cityCount: number;
  alerts: HealthAlert[];
  errorCount: number;
  warningCount: number;
}

export interface TripHealthInput {
  trip: Trip;
  destinations: readonly Destination[];
  reservations: readonly Reservation[];
  itineraryItems: readonly ItineraryItem[];
  checklistItems: readonly ChecklistItem[];
}

function datePart(isoOrDate: string): string {
  return isoOrDate.slice(0, 10);
}

function normalizeCity(name: string | null | undefined): string {
  if (!name) return '';
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Gera todas as datas da viagem (inclusive startDate e endDate).
 */
export function getTripDates(startDate: string, endDate: string): string[] {
  const start = parseISO(startDate);
  const end = parseISO(endDate);
  if (end < start) return [startDate];
  return eachDayOfInterval({ start, end }).map((d) => format(d, 'yyyy-MM-dd'));
}

/**
 * Retorna todas as noites ocupadas por uma reserva de hospedagem:
 * cada data >= check-in e < check-out.
 */
export function getLodgingNights(reservation: Reservation): string[] {
  const startStr = datePart(reservation.startAt);
  const endStr = datePart(reservation.endAt);
  const start = parseISO(startStr);
  const end = parseISO(endStr);
  if (end <= start) return [];

  const nights: string[] = [];
  let cursor = start;
  while (cursor < end) {
    nights.push(format(cursor, 'yyyy-MM-dd'));
    cursor = addDays(cursor, 1);
  }
  return nights;
}

/**
 * Encontra o destino (cidade) correspondente a uma noite da viagem.
 * Em dias de transição (saída de A e chegada em B), a noite pertence à cidade B.
 */
export function findDestinationForDate(
  date: string,
  destinations: readonly Destination[],
): Destination | null {
  const active = destinations.filter((d) => !d.deletedAt);
  // Prioridade: cidade cuja chegada <= date < saída (ou igual à saída se for o último dia)
  const staying = active.find((d) => date >= d.arrivalDate && date < d.departureDate);
  if (staying) return staying;
  const exactEnd = active.find((d) => date === d.departureDate);
  return exactEnd ?? null;
}

/**
 * Motor completo de regras do Painel de Saúde da viagem (puro e 100% testável).
 */
export function evaluateTripHealth(input: TripHealthInput): TripHealthSummary {
  const { trip } = input;
  const destinations = input.destinations
    .filter((d) => !d.deletedAt)
    .sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate) || compareOrderKeys(a.orderKey, b.orderKey));
  const reservations = input.reservations.filter((r) => !r.deletedAt);
  const items = input.itineraryItems.filter((i) => !i.deletedAt);
  const checklistItems = input.checklistItems.filter((c) => !c.deletedAt);

  const allDates = getTripDates(trip.startDate, trip.endDate);
  // Noites da viagem = todas as datas exceto o último dia (volta para casa)
  const tripNights = allDates.length > 1 ? allDates.slice(0, -1) : [];

  const alerts: HealthAlert[] = [];

  const lodgings = reservations.filter((r) => r.type === 'lodging');
  const transports = reservations.filter(
    (r) => r.type === 'flight' || r.type === 'train' || r.type === 'bus' || r.type === 'car',
  );

  // Mapa noite -> hospedagens que cobrem aquela noite
  const nightsMap = new Map<string, Reservation[]>();
  for (const night of tripNights) {
    nightsMap.set(night, []);
  }
  for (const lodg of lodgings) {
    for (const night of getLodgingNights(lodg)) {
      const list = nightsMap.get(night);
      if (list) list.push(lodg);
    }
  }

  let coveredNights = 0;

  // Regras 1, 2 e 3: noite sem hospedagem, dupla hospedagem, hospedagem em outra cidade
  for (const night of tripNights) {
    const nightLodgings = nightsMap.get(night) ?? [];
    const expectedDest = findDestinationForDate(night, destinations);
    const cityName = expectedDest?.name ?? '';

    if (nightLodgings.length === 0) {
      alerts.push({
        id: `missing_lodging:${night}`,
        type: 'missing_lodging',
        severity: 'error',
        titleKey: 'health.alerts.missing_lodging.title',
        descriptionKey: 'health.alerts.missing_lodging.description',
        params: { date: night, city: cityName || '—' },
        action: { kind: 'open_reservations', date: night, city: cityName },
      });
    } else {
      coveredNights++;
      if (nightLodgings.length > 1) {
        alerts.push({
          id: `duplicate_lodging:${night}`,
          type: 'duplicate_lodging',
          severity: 'warning',
          titleKey: 'health.alerts.duplicate_lodging.title',
          descriptionKey: 'health.alerts.duplicate_lodging.description',
          params: {
            date: night,
            count: nightLodgings.length,
            providers: nightLodgings.map((l) => l.provider).join(', '),
          },
          action: { kind: 'open_reservations', date: night, city: cityName },
        });
      }

      if (expectedDest) {
        for (const lodg of nightLodgings) {
          const lodgCity = lodg.city ?? lodg.destinationName;
          if (lodgCity && normalizeCity(lodgCity) !== normalizeCity(expectedDest.name)) {
            alerts.push({
              id: `lodging_city_mismatch:${night}:${lodg.id}`,
              type: 'lodging_city_mismatch',
              severity: 'warning',
              titleKey: 'health.alerts.lodging_city_mismatch.title',
              descriptionKey: 'health.alerts.lodging_city_mismatch.description',
              params: {
                date: night,
                expectedCity: expectedDest.name,
                lodgingCity: lodgCity,
                provider: lodg.provider,
              },
              action: { kind: 'open_reservations', date: night, city: expectedDest.name },
            });
          }
        }
      }
    }
  }

  // Regra 4: troca de cidade sem transporte cadastrado (reserva de transporte ou item transport no dia)
  for (let i = 0; i < destinations.length - 1; i++) {
    const fromDest = destinations[i]!;
    const toDest = destinations[i + 1]!;
    if (normalizeCity(fromDest.name) === normalizeCity(toDest.name)) continue;

    const transferDate = toDest.arrivalDate;
    const fromNorm = normalizeCity(fromDest.name);
    const toNorm = normalizeCity(toDest.name);

    const hasTransportReservation = transports.some((t) => {
      const tStart = datePart(t.startAt);
      const tEnd = datePart(t.endAt);
      const matchesDate = tStart === transferDate || tEnd === transferDate || tStart === fromDest.departureDate;
      if (!matchesDate) return false;
      const origNorm = normalizeCity(t.originName);
      const destNorm = normalizeCity(t.destinationName);
      // Se tiver origem/destino preenchidos, verifica correspondência; senão aceita transporte na data
      if (origNorm && destNorm) {
        return origNorm.includes(fromNorm) || destNorm.includes(toNorm);
      }
      return true;
    });

    const hasTransportItem = items.some(
      (it) =>
        it.type === 'transport' &&
        (it.date === transferDate || it.date === fromDest.departureDate),
    );

    if (!hasTransportReservation && !hasTransportItem) {
      alerts.push({
        id: `missing_intercity_transport:${fromDest.id}:${toDest.id}`,
        type: 'missing_intercity_transport',
        severity: 'warning',
        titleKey: 'health.alerts.missing_intercity_transport.title',
        descriptionKey: 'health.alerts.missing_intercity_transport.description',
        params: {
          fromCity: fromDest.name,
          toCity: toDest.name,
          date: transferDate,
        },
        action: { kind: 'open_reservations', date: transferDate, city: toDest.name },
      });
    }
  }

  // Regras 5 e 6: check-in antes da chegada do transporte; check-out depois da partida
  for (const lodg of lodgings) {
    const checkInDate = datePart(lodg.startAt);
    const checkOutDate = datePart(lodg.endAt);
    const lodgCityNorm = normalizeCity(lodg.city ?? lodg.destinationName);
    const checkInMs = Date.parse(lodg.startAt);
    const checkOutMs = Date.parse(lodg.endAt);

    if (!Number.isNaN(checkInMs)) {
      const arrivingTransports = transports.filter((t) => {
        if (datePart(t.endAt) !== checkInDate) return false;
        const tDestNorm = normalizeCity(t.destinationName);
        return !lodgCityNorm || !tDestNorm || tDestNorm.includes(lodgCityNorm) || lodgCityNorm.includes(tDestNorm);
      });

      for (const tr of arrivingTransports) {
        const arrivalMs = Date.parse(tr.endAt);
        if (!Number.isNaN(arrivalMs) && checkInMs < arrivalMs) {
          alerts.push({
            id: `checkin_before_arrival:${lodg.id}:${tr.id}`,
            type: 'checkin_before_arrival',
            severity: 'warning',
            titleKey: 'health.alerts.checkin_before_arrival.title',
            descriptionKey: 'health.alerts.checkin_before_arrival.description',
            params: {
              provider: lodg.provider,
              transport: tr.provider,
              date: checkInDate,
            },
            action: { kind: 'open_reservations', date: checkInDate },
          });
        }
      }
    }

    if (!Number.isNaN(checkOutMs)) {
      const departingTransports = transports.filter((t) => {
        if (datePart(t.startAt) !== checkOutDate) return false;
        const tOrigNorm = normalizeCity(t.originName);
        return !lodgCityNorm || !tOrigNorm || tOrigNorm.includes(lodgCityNorm) || lodgCityNorm.includes(tOrigNorm);
      });

      for (const tr of departingTransports) {
        const departureMs = Date.parse(tr.startAt);
        if (!Number.isNaN(departureMs) && checkOutMs > departureMs) {
          alerts.push({
            id: `checkout_after_departure:${lodg.id}:${tr.id}`,
            type: 'checkout_after_departure',
            severity: 'warning',
            titleKey: 'health.alerts.checkout_after_departure.title',
            descriptionKey: 'health.alerts.checkout_after_departure.description',
            params: {
              provider: lodg.provider,
              transport: tr.provider,
              date: checkOutDate,
            },
            action: { kind: 'open_reservations', date: checkOutDate },
          });
        }
      }
    }
  }

  // Regra 7: item agendado fora das datas da viagem
  for (const item of items) {
    if (!item.date) continue; // Banco de ideias (date === null) é válido
    if (item.date < trip.startDate || item.date > trip.endDate) {
      alerts.push({
        id: `item_outside_trip_dates:${item.id}`,
        type: 'item_outside_trip_dates',
        severity: 'error',
        titleKey: 'health.alerts.item_outside_trip_dates.title',
        descriptionKey: 'health.alerts.item_outside_trip_dates.description',
        params: {
          title: item.title,
          date: item.date,
          startDate: trip.startDate,
          endDate: trip.endDate,
        },
        action: { kind: 'open_itinerary_day', date: item.date, itemId: item.id },
      });
    }
  }

  // Regra 8: documento obrigatório pendente no checklist
  for (const cItem of checklistItems) {
    if (cItem.isRequiredDocument && !cItem.done) {
      alerts.push({
        id: `pending_required_document:${cItem.id}`,
        type: 'pending_required_document',
        severity: 'warning',
        titleKey: 'health.alerts.pending_required_document.title',
        descriptionKey: 'health.alerts.pending_required_document.description',
        params: {
          text: cItem.text,
          assignee: cItem.assignee ?? '',
        },
        action: { kind: 'open_checklists', checklistId: cItem.checklistId, itemId: cItem.id },
      });
    }
  }

  const errorCount = alerts.filter((a) => a.severity === 'error').length;
  const warningCount = alerts.filter((a) => a.severity === 'warning').length;

  return {
    totalDays: allDates.length,
    totalNights: tripNights.length,
    coveredNights,
    cityCount: destinations.length,
    alerts,
    errorCount,
    warningCount,
  };
}
