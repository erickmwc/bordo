import { describe, expect, it } from 'vitest';
import {
  autoPlanItinerary,
  findInterestSuggestionsForCity,
  type CatalogPlaceCandidate,
  type PlannerStopInput,
} from '../src/index.js';

describe('Autoplanejador determinístico (0 tokens) — Proximidade, Tempo, Interesses e Bate-Voltas', () => {
  it('agrupa atrações próximas no mesmo dia e reduz a distância total entre os dias da cidade', () => {
    // 2 pontos em Buda (lado oeste do Danúbio) e 2 pontos em Peste (lado leste) misturados nos dias
    const stops: PlannerStopInput[] = [
      {
        id: 'buda-castle',
        title: 'Castelo de Buda',
        type: 'visit',
        category: 'monument',
        date: '2027-04-26',
        startTime: null,
        durationMinutes: 90,
        coordinates: { lat: 47.4961, lng: 19.0397 },
      },
      {
        id: 'szechenyi',
        title: 'Termas Széchenyi',
        type: 'activity',
        category: 'attraction',
        date: '2027-04-26',
        startTime: null,
        durationMinutes: 120,
        coordinates: { lat: 47.5186, lng: 19.0823 },
      },
      {
        id: 'fisherman-bastion',
        title: 'Bastião dos Pescadores',
        type: 'visit',
        category: 'viewpoint',
        date: '2027-04-27',
        startTime: null,
        durationMinutes: 60,
        coordinates: { lat: 47.5022, lng: 19.0348 },
      },
      {
        id: 'heroes-square',
        title: 'Praça dos Heróis',
        type: 'visit',
        category: 'monument',
        date: '2027-04-27',
        startTime: null,
        durationMinutes: 60,
        coordinates: { lat: 47.5153, lng: 19.0781 },
      },
    ];

    const plan = autoPlanItinerary({
      days: [{ date: '2027-04-26' }, { date: '2027-04-27' }],
      stops,
      pace: 'balanced',
      interests: ['monuments', 'panoramics'],
    });

    expect(plan.days).toHaveLength(2);
    expect(plan.overflowIds).toHaveLength(0);
    expect(plan.plannedDistanceKm).toBeLessThan(plan.originalDistanceKm);

    const day1Ids = plan.days[0]!.stops.map((s) => s.id);
    const day2Ids = plan.days[1]!.stops.map((s) => s.id);
    // Buda fica junto em um dia e Peste fica junto no outro
    const budaTogether =
      (day1Ids.includes('buda-castle') && day1Ids.includes('fisherman-bastion')) ||
      (day2Ids.includes('buda-castle') && day2Ids.includes('fisherman-bastion'));
    expect(budaTogether).toBe(true);
  });

  it('prioriza atrações que combinam com o interesse "museus" quando o tempo do ritmo Tranquilo não comporta tudo', () => {
    const stops: PlannerStopInput[] = [
      {
        id: 'museum-1',
        title: 'Museu Nacional',
        type: 'visit',
        category: 'museum',
        date: '2027-04-26',
        startTime: null,
        durationMinutes: 150,
        coordinates: { lat: 47.491, lng: 19.062 },
      },
      {
        id: 'museum-2',
        title: 'Museu de História',
        type: 'visit',
        category: 'museum',
        date: '2027-04-26',
        startTime: null,
        durationMinutes: 150,
        coordinates: { lat: 47.492, lng: 19.063 },
      },
      {
        id: 'shop-1',
        title: 'Shopping Center',
        type: 'visit',
        category: 'shopping',
        date: '2027-04-26',
        startTime: null,
        durationMinutes: 180,
        coordinates: { lat: 47.493, lng: 19.064 },
      },
      {
        id: 'shop-2',
        title: 'Feira de Souvenirs',
        type: 'visit',
        category: 'shopping',
        date: '2027-04-27',
        startTime: null,
        durationMinutes: 180,
        coordinates: { lat: 47.494, lng: 19.065 },
      },
      {
        id: 'memorial-1',
        title: 'Memorial Histórico',
        type: 'visit',
        category: 'memorial',
        date: '2027-04-27',
        startTime: null,
        durationMinutes: 150,
        coordinates: { lat: 47.495, lng: 19.066 },
      },
    ];

    const plan = autoPlanItinerary({
      days: [
        { date: '2027-04-26', capacityFactor: 1.0 },
        { date: '2027-04-27', capacityFactor: 1.0 },
      ],
      stops,
      pace: 'relaxed',
      interests: ['museums'],
    });

    const scheduledIds = plan.days.flatMap((d) => d.stops.map((s) => s.id));
    expect(scheduledIds).toContain('museum-1');
    expect(scheduledIds).toContain('museum-2');
    expect(scheduledIds).toContain('memorial-1');
    // O excedente removido deve ser de categoria fora do interesse (shopping)
    expect(plan.overflowIds.length).toBeGreaterThan(0);
    expect(plan.overflowIds.every((id) => id.startsWith('shop-'))).toBe(true);
  });

  it('respeita paradas com horário fixo (startTime) no seu dia original', () => {
    const stops: PlannerStopInput[] = [
      {
        id: 'parl-fixed',
        title: 'Parlamento da Hungria',
        type: 'visit',
        category: 'monument',
        date: '2027-04-26',
        startTime: '10:00',
        durationMinutes: 90,
        coordinates: { lat: 47.5071, lng: 19.0457 },
      },
      {
        id: 'flex-1',
        title: 'Mercado Central',
        type: 'meal',
        category: 'restaurant',
        date: '2027-04-27',
        startTime: null,
        durationMinutes: 75,
        coordinates: { lat: 47.487, lng: 19.0585 },
      },
    ];

    const plan = autoPlanItinerary({
      days: [{ date: '2027-04-26' }, { date: '2027-04-27' }],
      stops,
      pace: 'balanced',
      interests: [],
    });

    const day26 = plan.days.find((d) => d.date === '2027-04-26')!;
    const parl = day26.stops.find((s) => s.id === 'parl-fixed');
    expect(parl).toBeDefined();
    expect(parl?.suggestedStartTime).toBe('10:00');
  });

  it('sugere roteiros próximos fora da cidade (bate-voltas panorâmicos) saindo de Sarajevo', () => {
    const catalog: CatalogPlaceCandidate[] = [
      {
        wikidataId: 'Q1',
        name: 'Museu de Sarajevo',
        city: 'Sarajevo',
        countryCode: 'BA',
        category: 'museum',
        lat: 43.858,
        lng: 18.429,
        fameScore: 40,
        summary: null,
        wikipediaUrl: null,
        photoUrl: null,
        photoAuthor: null,
        photoLicense: null,
      },
      {
        wikidataId: 'Q2',
        name: 'Stari Most (Mostar)',
        city: 'Mostar',
        countryCode: 'BA',
        category: 'monument',
        lat: 43.33728,
        lng: 17.81503,
        fameScore: 95,
        isUnesco: true,
        summary: null,
        wikipediaUrl: null,
        photoUrl: null,
        photoAuthor: null,
        photoLicense: null,
      },
      {
        wikidataId: 'Q3',
        name: 'Parque Nacional Sutjeska',
        city: 'Foča',
        countryCode: 'BA',
        category: 'park',
        lat: 43.337,
        lng: 18.684,
        fameScore: 65,
        summary: null,
        wikipediaUrl: null,
        photoUrl: null,
        photoAuthor: null,
        photoLicense: null,
      },
    ];

    const res = findInterestSuggestionsForCity({
      cityCenter: { lat: 43.8563, lng: 18.4131 },
      catalog,
      interests: ['panoramics', 'nature_daytrips'],
    });

    expect(res.inCity.map((r) => r.place.name)).toContain('Museu de Sarajevo');
    expect(res.nearbyDayTrips).toHaveLength(2);
    expect(res.nearbyDayTrips[0]!.distanceFromCityKm).toBeGreaterThan(50);
    expect(res.nearbyDayTrips[0]!.estimatedDriveMinutes).toBeGreaterThan(60);
  });
});
