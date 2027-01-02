import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TRAVELER_PROFILE,
  findInterestSuggestionsForCity,
  monthToSeason,
  normalizeToPlaceCategory,
  scorePlaceForTraveler,
  type CatalogPlaceCandidate,
  type ScorablePlace,
} from '../src/index.js';

const MUSEUM_PLACE: ScorablePlace = {
  category: 'museum',
  isUnesco: false,
  scores: {
    historyAndCulture: 10,
    museums: 10,
    panoramicsAndPhoto: 2,
    natureAndOutdoors: 1,
    architectureAndTowns: 6,
    foodAndCoffee: 0,
    adventureAndSports: 0,
    relaxAndSlow: 3,
    nightlifeAndVibe: 0,
    iconicMustSee: 8,
    hiddenGem: 2,
  },
  seasonality: {
    bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    okMonths: [],
    avoidMonths: [],
    indoor: true,
    weatherSensitivity: 'low',
    goodOnRainyDay: true,
    seasonalNotes: {
      spring: 'Bom o ano todo.',
      summer: 'Ótimo refúgio do calor.',
      autumn: 'Tranquilo.',
      winter: 'Ideal para dias frios.',
    },
  },
  travelerFit: {
    solo: 9,
    couple: 8,
    familyKids: 6,
    seniors: 8,
    budgetTier: 'low',
    physicalEffort: 2,
    needsCar: false,
    publicTransportAccess: 'tram',
    wheelchairFriendly: true,
  },
};

const MOUNTAIN_VILLAGE_PLACE: ScorablePlace = {
  category: 'village',
  isUnesco: false,
  isOutsideBaseCity: true,
  distanceFromBaseKm: 48,
  scores: {
    historyAndCulture: 8,
    museums: 0,
    panoramicsAndPhoto: 10,
    natureAndOutdoors: 10,
    architectureAndTowns: 8,
    foodAndCoffee: 4,
    adventureAndSports: 8,
    relaxAndSlow: 7,
    nightlifeAndVibe: 0,
    iconicMustSee: 7,
    hiddenGem: 9,
  },
  seasonality: {
    bestMonths: [6, 7, 8, 9],
    okMonths: [5, 10],
    avoidMonths: [1, 2, 3, 4, 11, 12],
    indoor: false,
    weatherSensitivity: 'high',
    goodOnRainyDay: false,
    seasonalNotes: {
      spring: 'Ainda com neve até abril.',
      summer: 'Acesso aberto e trilhas verdes.',
      autumn: 'Belo outono antes das nevascas.',
      winter: 'Inacessível de carro comum por neve.',
    },
  },
  travelerFit: {
    solo: 7,
    couple: 9,
    familyKids: 5,
    seniors: 3,
    budgetTier: 'low',
    physicalEffort: 7,
    needsCar: true,
    publicTransportAccess: 'none',
    wheelchairFriendly: false,
  },
};

describe('Motor de pontuação personalizada 0-100 (zero IA)', () => {
  it('pontua alto um museu para viajante focado em museus e baixa para quem quer só aventura', () => {
    const museumLover = scorePlaceForTraveler(MUSEUM_PLACE, {
      ...DEFAULT_TRAVELER_PROFILE,
      interests: ['museums'],
      month: 4,
    });
    const adventureLover = scorePlaceForTraveler(MUSEUM_PLACE, {
      ...DEFAULT_TRAVELER_PROFILE,
      interests: ['adventure'],
      month: 4,
    });

    expect(museumLover.total).toBeGreaterThanOrEqual(85);
    expect(museumLover.tier).toBe('perfect');
    expect(adventureLover.total).toBeLessThan(55);
  });

  it('sem gosto marcado, o imperdível vem antes do prédio bonito que só se olha por fora', () => {
    const landmark: ScorablePlace = {
      ...MUSEUM_PLACE,
      category: 'monument',
      scores: { ...MUSEUM_PLACE.scores!, museums: 0, architectureAndTowns: 10, iconicMustSee: 4 },
    };
    const glacier: ScorablePlace = {
      ...MUSEUM_PLACE,
      category: 'park',
      scores: {
        ...MUSEUM_PLACE.scores!,
        museums: 0,
        historyAndCulture: 1,
        architectureAndTowns: 0,
        natureAndOutdoors: 9,
        iconicMustSee: 10,
      },
    };
    const neutral = DEFAULT_TRAVELER_PROFILE;
    const gap = scorePlaceForTraveler(glacier, neutral).total - scorePlaceForTraveler(landmark, neutral).total;
    expect(gap).toBeGreaterThan(30);

    // Quem gosta de arquitetura sobe o prédio, sem o deixar com nota de imperdível
    const fan = scorePlaceForTraveler(landmark, { ...neutral, likedThemes: ['architecture'] });
    expect(fan.total).toBeGreaterThan(scorePlaceForTraveler(landmark, neutral).total);
    expect(fan.tier).not.toBe('perfect');
  });

  it('penaliza fortemente e limita teto para meses em avoidMonths (ex.: Lukomir em janeiro vs julho)', () => {
    const winterScore = scorePlaceForTraveler(MOUNTAIN_VILLAGE_PLACE, {
      ...DEFAULT_TRAVELER_PROFILE,
      interests: ['panoramics', 'nature_daytrips'],
      month: 1,
      hasCar: true,
      maxEffort: 'challenging',
    });
    const summerScore = scorePlaceForTraveler(MOUNTAIN_VILLAGE_PLACE, {
      ...DEFAULT_TRAVELER_PROFILE,
      interests: ['panoramics', 'nature_daytrips'],
      month: 7,
      hasCar: true,
      maxEffort: 'challenging',
    });

    expect(winterScore.seasonStatus).toBe('avoid');
    expect(winterScore.total).toBeLessThanOrEqual(42);
    expect(winterScore.warnings.some((w) => /Evitar em jan/i.test(w))).toBe(true);

    expect(summerScore.seasonStatus).toBe('best');
    expect(summerScore.total).toBeGreaterThanOrEqual(85);
    expect(summerScore.seasonNote).toContain('Acesso aberto');
  });

  it('penaliza quando precisa de carro e o viajante está sem carro, e valoriza modo dia de chuva', () => {
    const withoutCar = scorePlaceForTraveler(MOUNTAIN_VILLAGE_PLACE, {
      ...DEFAULT_TRAVELER_PROFILE,
      interests: ['panoramics'],
      month: 7,
      hasCar: false,
      maxEffort: 'challenging',
    });
    const withCar = scorePlaceForTraveler(MOUNTAIN_VILLAGE_PLACE, {
      ...DEFAULT_TRAVELER_PROFILE,
      interests: ['panoramics'],
      month: 7,
      hasCar: true,
      maxEffort: 'challenging',
    });
    expect(withoutCar.total).toBeLessThan(withCar.total - 10);
    expect(withoutCar.warnings.some((w) => /carro/i.test(w))).toBe(true);

    const rainyMuseum = scorePlaceForTraveler(MUSEUM_PLACE, {
      ...DEFAULT_TRAVELER_PROFILE,
      interests: ['museums'],
      month: 7,
      rainyDayMode: true,
    });
    const rainyMountain = scorePlaceForTraveler(MOUNTAIN_VILLAGE_PLACE, {
      ...DEFAULT_TRAVELER_PROFILE,
      interests: ['panoramics'],
      month: 7,
      hasCar: true,
      rainyDayMode: true,
    });
    expect(rainyMuseum.total).toBeGreaterThan(rainyMountain.total);
    expect(rainyMountain.warnings.some((w) => /chuva/i.test(w))).toBe(true);
  });

  it('normaliza categorias ricas v2 para PlaceCategory válido no Dexie', () => {
    expect(normalizeToPlaceCategory('experience')).toBe('attraction');
    expect(normalizeToPlaceCategory('village')).toBe('attraction');
    expect(normalizeToPlaceCategory('scenic_drive')).toBe('viewpoint');
    expect(normalizeToPlaceCategory('museum')).toBe('museum');
  });

  it('integra pontuação 0-100 nas sugestões por cidade do Autoplanejador', () => {
    const catalog: CatalogPlaceCandidate[] = [
      {
        wikidataId: 'sarajevo-museu',
        name: 'Museu Nacional',
        city: 'Sarajevo',
        countryCode: 'BA',
        category: 'museum',
        lat: 43.8545,
        lng: 18.4025,
        fameScore: 75,
        summary: 'Museu principal.',
        wikipediaUrl: null,
        photoUrl: null,
        photoAuthor: null,
        photoLicense: null,
        scores: MUSEUM_PLACE.scores,
        seasonality: MUSEUM_PLACE.seasonality,
        travelerFit: MUSEUM_PLACE.travelerFit,
      },
      {
        wikidataId: 'sarajevo-lukomir',
        name: 'Vila Lukomir',
        city: 'Konjic',
        countryCode: 'BA',
        category: 'attraction',
        lat: 43.6368,
        lng: 18.1818,
        fameScore: 68,
        summary: 'Vila de montanha.',
        wikipediaUrl: null,
        photoUrl: null,
        photoAuthor: null,
        photoLicense: null,
        scores: MOUNTAIN_VILLAGE_PLACE.scores,
        seasonality: MOUNTAIN_VILLAGE_PLACE.seasonality,
        travelerFit: MOUNTAIN_VILLAGE_PLACE.travelerFit,
      },
    ];

    const res = findInterestSuggestionsForCity({
      cityCenter: { lat: 43.8563, lng: 18.4131 },
      catalog,
      interests: ['museums', 'panoramics'],
      scoringProfile: { month: 4, hasCar: false },
    });

    expect(res.inCity[0]?.place.wikidataId).toBe('sarajevo-museu');
    expect(res.inCity[0]?.scoreResult?.total).toBeGreaterThan(75);
    expect(res.nearbyDayTrips[0]?.place.wikidataId).toBe('sarajevo-lukomir');
    expect(res.nearbyDayTrips[0]?.scoreResult?.seasonStatus).toBe('avoid');
  });

  it('usa a estação do hemisfério do lugar', () => {
    expect([1, 4, 7, 10].map((m) => monthToSeason(m, 47.5))).toEqual([
      'winter',
      'spring',
      'summer',
      'autumn',
    ]);
    expect([12, 1, 4, 7, 10].map((m) => monthToSeason(m, -9.6))).toEqual([
      'summer',
      'summer',
      'autumn',
      'winter',
      'spring',
    ]);
  });
});
