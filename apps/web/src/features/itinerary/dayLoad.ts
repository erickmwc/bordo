import {
  haversineKm,
  type Coordinates,
  type Destination,
  type ItineraryItem,
  type Place,
  type PlannerDaySlot,
  type PlannerStopInput,
  type Reservation,
} from '@bordo/core';

export function formatMinutesLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

/** Totais do dia são estimativas: arredonda de 5 em 5 minutos. */
export function formatDayTotal(minutes: number): string {
  return formatMinutesLabel(Math.round(minutes / 5) * 5);
}

function findLodgingCoordinates(
  date: string,
  reservations: readonly Reservation[],
): Coordinates | null {
  const lodgings = reservations.filter(
    (r) => r.type === 'lodging' && r.startAt.slice(0, 10) <= date,
  );
  const lodging =
    lodgings.find((r) => r.endAt.slice(0, 10) > date) ??
    lodgings.find((r) => r.endAt.slice(0, 10) >= date);
  return lodging?.destinationLat != null && lodging.destinationLng != null
    ? { lat: lodging.destinationLat, lng: lodging.destinationLng }
    : null;
}

/** De onde o dia parte e quanto cabe nele: chegada e viagem deixam menos tempo para passeios. */
export function buildDaySlot(
  date: string,
  destination: Destination | null,
  reservations: readonly Reservation[],
): PlannerDaySlot {
  const hasTransport = reservations.some(
    (r) => ['flight', 'train', 'bus'].includes(r.type) && r.startAt.slice(0, 10) === date,
  );
  const isArrival = destination !== null && date === destination.arrivalDate;
  return {
    date,
    capacityFactor: hasTransport ? 0.65 : isArrival ? 0.75 : 1,
    lodgingCoordinates: findLodgingCoordinates(date, reservations),
  };
}

export function toPlannerStop(
  item: ItineraryItem,
  place: Place | null,
  cityCenter: Coordinates | null,
): PlannerStopInput {
  const coordinates = place ? { lat: place.lat, lng: place.lng } : null;
  return {
    id: item.id,
    title: item.title,
    type: item.type,
    category: place?.category ?? null,
    date: item.date,
    startTime: item.startTime,
    durationMinutes: item.durationMinutes,
    coordinates,
    distanceFromCityKm: coordinates && cityCenter ? haversineKm(cityCenter, coordinates) : 0,
  };
}
