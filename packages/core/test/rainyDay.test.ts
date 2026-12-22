import { describe, expect, it } from 'vitest';
import {
  buildRainyDayPlan,
  checkOpeningForDate,
  classifyRainExposure,
  type CatalogPlaceCandidate,
  type RainyStopInput,
} from '../src/index.js';

// 2027-04-26 é segunda-feira; 2027-04-27 é terça-feira
const MONDAY = '2027-04-26';
const TUESDAY = '2027-04-27';

function makeStop(overrides: Partial<RainyStopInput> & { id: string; title: string }): RainyStopInput {
  return {
    date: MONDAY,
    type: 'visit',
    status: 'planned',
    startTime: null,
    durationMinutes: 90,
    category: 'attraction',
    coordinates: { lat: 47.4979, lng: 19.0402 },
    openingHours: null,
    indoor: null,
    goodOnRainyDay: null,
    weatherSensitivity: null,
    ...overrides,
  };
}

describe('Dia Gêmeo de Chuva (motor puro e determinístico)', () => {
  it('valida dia da semana em horários em português e bloqueia museus fechados às segundas', () => {
    const monCheck = checkOpeningForDate('Ter–dom 10h–18h; fechado às segundas', MONDAY);
    expect(monCheck.status).toBe('closed');

    const tueCheck = checkOpeningForDate('Ter–dom 10h–18h; fechado às segundas', TUESDAY);
    expect(tueCheck.status).toBe('open');
    expect(tueCheck.closingTimeLabel).toBe('aberto até 18h');

    const unknownCheck = checkOpeningForDate(null, MONDAY);
    expect(unknownCheck.status).toBe('unknown');
    expect(unknownCheck.note).toMatch(/Confirme o horário/i);
  });

  it('nunca assume que indoor ausente em atração genérica é coberto', () => {
    expect(classifyRainExposure({ category: 'attraction', indoor: null, goodOnRainyDay: null })).toBe('unknown');
    expect(classifyRainExposure({ category: 'viewpoint', indoor: null })).toBe('outdoor_exposed');
    expect(classifyRainExposure({ category: 'museum', indoor: null })).toBe('indoor_safe');
    expect(classifyRainExposure({ category: 'museum', indoor: false })).toBe('outdoor_exposed');
  });

  it('protege reserva ao ar livre com horário fixo ou ingresso pago e aciona aviso de capa', () => {
    const auschwitz = makeStop({
      id: 'auschwitz',
      title: 'Auschwitz-Birkenau',
      startTime: '10:00',
      hasPaidTicket: true,
      indoor: false,
      goodOnRainyDay: false,
      weatherSensitivity: 'high',
    });
    const park = makeStop({
      id: 'park-1',
      title: 'Parque Margarida',
      category: 'park',
      indoor: false,
      goodOnRainyDay: false,
    });

    const plan = buildRainyDayPlan({
      rainyDate: MONDAY,
      window: 'full_day',
      cityDays: [{ date: MONDAY }, { date: TUESDAY }],
      allCityStops: [auschwitz, park],
      catalog: [],
    });

    const protectedAuschwitz = plan.protectedStops.find((p) => p.stop.id === 'auschwitz');
    expect(protectedAuschwitz).toBeDefined();
    expect(protectedAuschwitz?.needsRaincoatWarning).toBe(true);
    expect(plan.moves.some((m) => m.outdoorStop.id === 'auschwitz')).toBe(false);
    expect(plan.moves.some((m) => m.outdoorStop.id === 'park-1')).toBe(true);
  });

  it('não puxa museu fechado às segundas para uma segunda chuvosa e prefere museu aberto', () => {
    const viewpointMon = makeStop({
      id: 'view-mon',
      title: 'Bastião dos Pescadores',
      date: MONDAY,
      category: 'viewpoint',
      indoor: false,
      goodOnRainyDay: false,
    });
    const closedMondayMuseum = makeStop({
      id: 'mus-closed-mon',
      title: 'Museu Fechado Segunda',
      date: TUESDAY,
      category: 'museum',
      indoor: true,
      goodOnRainyDay: true,
      openingHours: 'Ter–dom 10h–18h; fechado às segundas',
    });
    const openDailyMuseum = makeStop({
      id: 'mus-open-mon',
      title: 'Museu Aberto Todos os Dias',
      date: TUESDAY,
      category: 'museum',
      indoor: true,
      goodOnRainyDay: true,
      openingHours: 'Todos os dias, 9h–18h',
    });

    const plan = buildRainyDayPlan({
      rainyDate: MONDAY,
      window: 'full_day',
      cityDays: [{ date: MONDAY }, { date: TUESDAY }],
      allCityStops: [viewpointMon, closedMondayMuseum, openDailyMuseum],
      catalog: [],
    });

    expect(plan.moves).toHaveLength(1);
    expect(plan.moves[0]?.kind).toBe('swap_with_day');
    expect(plan.moves[0]?.incomingIndoorStop?.id).toBe('mus-open-mon');
    expect(plan.moves[0]?.humanReason).toContain('aberto até 18h');
  });

  it('não estraga outro dia já lotado e guarda a parada em Para depois (Banco de Ideias)', () => {
    const viewpointMon = makeStop({
      id: 'view-mon',
      title: 'Mirante Citadella',
      date: MONDAY,
      category: 'viewpoint',
      durationMinutes: 120,
      indoor: false,
      goodOnRainyDay: false,
    });
    const packedTue = makeStop({
      id: 'tue-full',
      title: 'Passeio dia inteiro',
      date: TUESDAY,
      startTime: '09:00',
      durationMinutes: 460,
      indoor: true,
    });

    const plan = buildRainyDayPlan({
      rainyDate: MONDAY,
      window: 'full_day',
      cityDays: [{ date: MONDAY }, { date: TUESDAY, budgetMinutes: 450 }],
      allCityStops: [viewpointMon, packedTue],
      catalog: [],
    });

    expect(plan.moves[0]?.kind).toBe('move_to_ideas');
    expect(plan.moves[0]?.targetDate).toBeNull();
  });

  it('sugere locais cobertos próximos com explicação humana e exclui os fechados naquele dia', () => {
    const catalog: CatalogPlaceCandidate[] = [
      {
        wikidataId: 'cat-closed-mon',
        name: 'Galeria Fechada Segunda',
        city: 'Budapeste',
        countryCode: 'HU',
        category: 'museum',
        lat: 47.4985,
        lng: 19.041,
        fameScore: 90,
        summary: 'Galeria.',
        wikipediaUrl: null,
        photoUrl: null,
        photoAuthor: null,
        photoLicense: null,
        seasonality: {
          bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
          okMonths: [],
          avoidMonths: [],
          indoor: true,
          weatherSensitivity: 'low',
          goodOnRainyDay: true,
          seasonalNotes: { spring: '', summer: '', autumn: '', winter: '' },
        },
        logistics: {
          durationMinutes: 90,
          tripBlock: 'quick',
          bestTimeOfDay: ['afternoon'],
          crowdingLevel: 'low',
          estimatedCost: '3000',
          currency: 'HUF',
          advanceBooking: 'none',
          openingPattern: 'Ter–dom 10h–18h; fechado às segundas',
          pairWellWithSlugs: [],
        },
      },
      {
        wikidataId: 'cat-open-mon',
        name: 'Banho Termal Széchenyi',
        city: 'Budapeste',
        countryCode: 'HU',
        category: 'attraction',
        lat: 47.5005,
        lng: 19.044,
        fameScore: 95,
        summary: 'Termas.',
        wikipediaUrl: null,
        photoUrl: null,
        photoAuthor: null,
        photoLicense: null,
        seasonality: {
          bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
          okMonths: [],
          avoidMonths: [],
          indoor: true,
          weatherSensitivity: 'low',
          goodOnRainyDay: true,
          seasonalNotes: { spring: '', summer: '', autumn: '', winter: '' },
        },
        logistics: {
          durationMinutes: 120,
          tripBlock: 'half_day',
          bestTimeOfDay: ['afternoon'],
          crowdingLevel: 'medium',
          estimatedCost: '11000',
          currency: 'HUF',
          advanceBooking: 'none',
          openingPattern: 'Todos os dias, 7h–20h',
          pairWellWithSlugs: [],
        },
      },
    ];

    const plan = buildRainyDayPlan({
      rainyDate: MONDAY,
      window: 'now',
      cityDays: [{ date: MONDAY }],
      allCityStops: [
        makeStop({
          id: 'view-1',
          title: 'Mirante',
          category: 'viewpoint',
          indoor: false,
          goodOnRainyDay: false,
        }),
      ],
      catalog,
      anchorCoordinates: { lat: 47.498, lng: 19.0405 },
    });

    expect(plan.indoorSuggestions.map((s) => s.place.wikidataId)).toEqual(['cat-open-mon']);
    expect(plan.indoorSuggestions[0]?.humanReason).toMatch(/Coberto/);
    expect(plan.indoorSuggestions[0]?.humanReason).toMatch(/min a pé/);
    expect(plan.indoorSuggestions[0]?.humanReason).toMatch(/aberto até 20h/);
  });
});
