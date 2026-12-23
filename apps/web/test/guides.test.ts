import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { canAutoSuggest, checkOpeningForDate } from '@bordo/core';
import { describe, expect, it } from 'vitest';
import { timeZoneOf } from '@/features/reservations/reservationTimeZones';
import type { CountryRecommendationCatalog } from '@/features/discover/catalog';

const load = (country: string) =>
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL(`../public/recommendations/${country}.json`, import.meta.url)),
      'utf8',
    ),
  ) as CountryRecommendationCatalog;

describe.each(['HU', 'CZ', 'BA', 'PL', 'RS'])('Obras culturais de %s', (country) => {
  const media = load(country).overview?.culturalMedia ?? [];
  const rated = media.flatMap((m) => (m.relevance ? [m.relevance] : []));

  it('têm nota em todas, com soma, grupo e ordem coerentes', () => {
    expect(rated).toHaveLength(media.length);
    for (const r of rated) {
      expect(r.history + r.places + r.importance + r.ease).toBe(r.total);
      expect(r.tier).toBe(r.total >= 75 ? 'essential' : r.total >= 55 ? 'worthwhile' : 'if_time');
    }
    expect(rated.map((r) => r.order).sort((a, b) => a - b)).toEqual(rated.map((_, i) => i + 1));
  });

  it('não repetem a mesma obra', () => {
    const keys = media.map((m) => `${m.type}|${m.originalTitle ?? m.title}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('Lugares da Sérvia que dependem de data ou combinação', () => {
  const places = load('RS').places;
  const find = (slugPart: string) => places.find((p) => p.localName?.includes(slugPart))!;

  it('não entram sozinhos no roteiro', () => {
    for (const name of ['Titov Plavi voz', 'Adligat', 'Svetsko prvenstvo', 'Bitef']) {
      expect(canAutoSuggest(find(name), 4)).toBe(false);
    }
    expect(canAutoSuggest(find('Parfimerija Sava'), 4)).toBe(true);
  });

  it('vila das pimentas só é sugerida no outono', () => {
    expect(canAutoSuggest(find('Donja Lokošnica'), 4)).toBe(false);
    expect(canAutoSuggest(find('Donja Lokošnica'), 10)).toBe(true);
  });

  it('festa da Páscoa não aparece como aberta todo domingo', () => {
    const pattern = find('Svetsko prvenstvo').logistics!.openingPattern;
    expect(checkOpeningForDate(pattern, '2027-04-18').status).toBe('unknown');
  });
});

describe('Guia de Portugal', () => {
  const guide = load('PT');

  it('tem lugares nas 7 regiões, sem repetir', () => {
    expect(new Set(guide.places.map((p) => p.regionId))).toEqual(
      new Set(guide.overview!.regions.map((r) => r.id)),
    );
    expect(new Set(guide.places.map((p) => p.slug)).size).toBe(guide.places.length);
  });

  it('lê os horários: ilha com ferry o ano todo e museu fechado na segunda', () => {
    const opening = (slug: string) =>
      guide.places.find((p) => p.slug === slug)!.logistics!.openingPattern;
    expect(checkOpeningForDate(opening('olhao-ilha-culatra'), '2027-05-05').status).not.toBe('closed');
    expect(checkOpeningForDate(opening('lisboa-mosteiro-jeronimos'), '2027-05-03').status).toBe('closed');
  });

  it('usa o relógio dos Açores só nos Açores', () => {
    expect(timeZoneOf({ countryCode: 'PT', lng: -25.67 })).toBe('Atlantic/Azores');
    expect(timeZoneOf({ countryCode: 'PT', lng: -16.91 })).toBe('Europe/Lisbon');
    expect(timeZoneOf({ countryCode: 'PT', lng: -9.14 })).toBe('Europe/Lisbon');
  });
});
