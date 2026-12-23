import {
  buildGoogleMapsSearchUrl,
  joinAddress,
  type Coordinates,
  type Destination,
  type Reservation,
} from '@bordo/core';
import { openExternalNavigation } from '@/map/navigation';

/**
 * Sem posição informada, a reserva recebe o centro da cidade só para aparecer no mapa. Aqui esse
 * caso devolve `null`: não é o endereço de verdade.
 */
export function getExactLocation(
  reservation: Reservation,
  destinations: readonly Destination[],
): Coordinates | null {
  const { destinationLat: lat, destinationLng: lng } = reservation;
  if (lat === null || lng === null) return null;
  return destinations.some((d) => d.lat === lat && d.lng === lng) ? null : { lat, lng };
}

/** Link que abre o local no Google Maps, do mais confiável para o menos. */
export function getReservationMapsUrl(
  reservation: Reservation,
  destinations: readonly Destination[],
): string | null {
  if (reservation.mapsUrl) return reservation.mapsUrl;
  const exact = getExactLocation(reservation, destinations);
  if (exact) return buildGoogleMapsSearchUrl(`${exact.lat},${exact.lng}`);
  if (reservation.address) {
    return buildGoogleMapsSearchUrl(joinAddress([reservation.address, reservation.city]));
  }
  // Nome do hotel + cidade costuma bastar; em transportes o nome é o da empresa
  return reservation.type === 'lodging' && reservation.city
    ? buildGoogleMapsSearchUrl(joinAddress([reservation.provider, reservation.city]))
    : null;
}

export function openReservationLocation(
  reservation: Reservation,
  destinations: readonly Destination[],
): void {
  const exact = getExactLocation(reservation, destinations);
  if (exact) {
    openExternalNavigation(exact.lat, exact.lng, reservation.provider);
    return;
  }
  const url = getReservationMapsUrl(reservation, destinations);
  if (url) window.open(url, '_blank', 'noopener,noreferrer');
}
