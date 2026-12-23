import type { Destination } from '@bordo/core';

export const COMMON_TIMEZONES = [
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

const ZONE_BY_COUNTRY: Record<string, string> = {
  RS: 'Europe/Belgrade',
  BA: 'Europe/Sarajevo',
  HU: 'Europe/Budapest',
  PL: 'Europe/Warsaw',
  CZ: 'Europe/Prague',
  ES: 'Europe/Madrid',
  BR: 'America/Sao_Paulo',
  PT: 'Europe/Lisbon',
};

/** Fuso da cidade da viagem naquele dia, para já vir preenchido no formulário. */
export function suggestTimeZone(destinations: readonly Destination[], date: string): string {
  const match =
    destinations.find((d) => date >= d.arrivalDate && date <= d.departureDate) ?? destinations[0];
  return ZONE_BY_COUNTRY[match?.countryCode ?? ''] ?? 'Europe/Prague';
}
