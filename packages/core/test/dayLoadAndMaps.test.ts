import { describe, expect, it } from 'vitest';
import {
  autoPlanItinerary,
  buildGoogleMapsPlaceUrl,
  estimateDayLoad,
  extractFirstUrl,
  parseGoogleMapsUrl,
  type PlannerStopInput,
} from '../src/index.js';

const HOTEL = { lat: 47.5, lng: 19.05 };
const DAY = { date: '2027-04-26', lodgingCoordinates: HOTEL };
const stop = (id: string, extra: Partial<PlannerStopInput> = {}): PlannerStopInput => ({
  id,
  title: id,
  type: 'visit',
  category: 'attraction',
  date: DAY.date,
  startTime: null,
  durationMinutes: 60,
  coordinates: { lat: 47.5 + (id.length % 3) * 0.006, lng: 19.05 },
  ...extra,
});
const many = (n: number, extra?: Partial<PlannerStopInput>) =>
  Array.from({ length: n }, (_, i) => stop(`p${i}`, extra));

describe('Ritmo do dia', () => {
  it.each(['relaxed', 'balanced', 'intense'] as const)(
    '"Só este dia" respeita o limite do ritmo %s',
    (pace) => {
      const plan = autoPlanItinerary({ days: [DAY], stops: many(14), pace, interests: [] });
      const day = plan.days[0]!;
      expect(day.totalActiveMinutes).toBeLessThanOrEqual(day.budgetMinutes * 1.15);
      expect(day.totalActiveMinutes).toBeGreaterThan(day.budgetMinutes * 0.6);
      expect(day.stops.length + plan.overflowIds.length).toBe(14);
    },
  );

  it('um bate-volta mais longo que o ritmo pode ser o único passeio do dia', () => {
    const plan = autoPlanItinerary({
      days: [DAY],
      stops: [stop('longo', { durationMinutes: 480 }), stop('curto')],
      pace: 'balanced',
      interests: [],
    });
    expect(plan.days[0]!.stops.map((s) => s.id)).toEqual(['longo']);
    expect(plan.overflowIds).toEqual(['curto']);
  });

  it('o roteiro mostra a mesma conta da prévia', () => {
    const stops = many(4);
    const day = autoPlanItinerary({ days: [DAY], stops, pace: 'balanced', interests: [] }).days[0]!;
    const ordered = day.stops.map((s) => stops.find((x) => x.id === s.id)!);
    expect(estimateDayLoad(ordered, HOTEL, 'balanced')).toEqual({
      visitMinutes: day.totalVisitMinutes,
      travelMinutes: day.totalTravelMinutes,
      bufferMinutes: day.totalBufferMinutes,
      activeMinutes: day.totalActiveMinutes,
    });
  });
});

describe('Links do Google Maps', () => {
  const place = { name: 'Parlamento da Hungria', city: 'Budapeste', ...HOTEL };
  const query = (url: string | null) => new URL(url ?? '').searchParams.get('query');

  it('abre a ficha pelo nome local e endereço, sem repetir a cidade', () => {
    expect(
      query(
        buildGoogleMapsPlaceUrl({
          ...place,
          localName: 'Országház',
          address: 'Kossuth Lajos tér 1-3, Budapeste',
        }),
      ),
    ).toBe('Országház, Kossuth Lajos tér 1-3, Budapeste');
    expect(query(buildGoogleMapsPlaceUrl(place))).toBe('Parlamento da Hungria, Budapeste');
  });

  it('cidade de nome comum leva a região e o país: Rabat é em Malta, não no Marrocos', () => {
    const rabat = { name: 'Rabat', city: 'Rabat', lat: 35.8817, lng: 14.3989, countryCode: 'MT' };
    expect(query(buildGoogleMapsPlaceUrl(rabat))).toBe('Rabat, Malta');
    expect(
      query(
        buildGoogleMapsPlaceUrl({ ...rabat, name: 'Victoria', city: 'Victoria', mapsArea: 'Gozo' }),
      ),
    ).toBe('Victoria, Gozo, Malta');
    // O nome do país dentro do nome do lugar não conta como país
    expect(
      query(buildGoogleMapsPlaceUrl({ ...rabat, name: 'Malta Maritime Museum', city: 'Birgu' })),
    ).toBe('Malta Maritime Museum, Birgu, Malta');
  });

  it('fora da cerca não há link, a não ser o que o viajante colou', () => {
    const fora = { ...place, countryCode: 'HU', outsideFence: true };
    expect(buildGoogleMapsPlaceUrl(fora)).toBeNull();
    const mapsUrl = 'https://maps.app.goo.gl/abc123';
    expect(buildGoogleMapsPlaceUrl({ ...fora, mapsUrl })).toBe(mapsUrl);
  });

  it('ponto marcado à mão abre pela posição, e o link do viajante vale mais que tudo', () => {
    expect(query(buildGoogleMapsPlaceUrl({ name: 'Casa da Ana', ...HOTEL }))).toBe('47.5,19.05');
    const mapsUrl = 'https://maps.app.goo.gl/abc123';
    expect(buildGoogleMapsPlaceUrl({ ...place, mapsUrl })).toBe(mapsUrl);
    expect(buildGoogleMapsPlaceUrl({ ...place, mapsUrl: 'javascript:alert(1)' })).toContain(
      'https://www.google.com/maps/search/',
    );
  });

  it('acha o link no meio do texto compartilhado pelo celular', () => {
    expect(extractFirstUrl('Hotel Moskva\nhttps://maps.app.goo.gl/abc123?g_st=ic')).toBe(
      'https://maps.app.goo.gl/abc123?g_st=ic',
    );
    expect(extractFirstUrl('Rua A, 10')).toBeNull();
  });

  it('só aceita endereços do Google', () => {
    expect(parseGoogleMapsUrl('https://www.google.com.br/maps/@44.8,20.4,15z')?.lat).toBe(44.8);
    expect(parseGoogleMapsUrl('https://www.google.golpe.com/maps/@44.8,20.4,15z')).toBeNull();
  });
});
