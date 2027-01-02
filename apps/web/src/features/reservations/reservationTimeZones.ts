import type { Destination } from '@bordo/core';

export const COMMON_TIMEZONES = [
  'Europe/Belgrade',
  'Europe/Podgorica',
  'Atlantic/Cape_Verde',
  'Europe/Malta',
  'Europe/Skopje',
  'America/Argentina/Buenos_Aires',
  'Europe/Sarajevo',
  'Europe/Budapest',
  'Europe/Warsaw',
  'Europe/Prague',
  'Europe/Vienna',
  'Europe/Madrid',
  'Atlantic/Canary',
  'America/Sao_Paulo',
  'Europe/Lisbon',
  'Atlantic/Madeira',
  'Atlantic/Azores',
  'UTC',
];

const ZONE_BY_COUNTRY: Record<string, string> = {
  RS: 'Europe/Belgrade',
  ME: 'Europe/Podgorica',
  CV: 'Atlantic/Cape_Verde',
  MT: 'Europe/Malta',
  AR: 'America/Argentina/Buenos_Aires',
  MK: 'Europe/Skopje',
  BA: 'Europe/Sarajevo',
  HU: 'Europe/Budapest',
  PL: 'Europe/Warsaw',
  CZ: 'Europe/Prague',
  AT: 'Europe/Vienna',
  SI: 'Europe/Ljubljana',
  BG: 'Europe/Sofia',
  ES: 'Europe/Madrid',
  BR: 'America/Sao_Paulo',
  PT: 'Europe/Lisbon',
};

/** Os Açores ficam uma hora atrás do resto de Portugal */
const AZORES_EAST_LIMIT_LNG = -24;
/** As Canárias ficam uma hora atrás do resto da Espanha, que acaba em -9,3 */
const CANARIES_EAST_LIMIT_LNG = -13;

/** Fuso da cidade; `null` quando o país não está na lista. */
export function timeZoneOf(place: Pick<Destination, 'countryCode' | 'lng'>): string | null {
  if (place.countryCode === 'PT' && place.lng < AZORES_EAST_LIMIT_LNG) return 'Atlantic/Azores';
  if (place.countryCode === 'ES' && place.lng < CANARIES_EAST_LIMIT_LNG) return 'Atlantic/Canary';
  return ZONE_BY_COUNTRY[place.countryCode] ?? null;
}

/** Fuso da cidade da viagem naquele dia, para já vir preenchido no formulário. */
export function suggestTimeZone(destinations: readonly Destination[], date: string): string {
  const match =
    destinations.find((d) => date >= d.arrivalDate && date <= d.departureDate) ?? destinations[0];
  return (match && timeZoneOf(match)) ?? 'Europe/Prague';
}
