import { computeBboxWithMargin } from '../geo/index.js';
import { DEMO_PLACE_PHOTOS } from './balkans2027Photos.js';
import {
  calculateLotEffectiveRate,
  confirmExpenseWithStatement,
  consumeCurrencyLotsWeightedAverage,
  estimateExpenseConversion,
} from '../money/index.js';
import { orderKeysBetween } from '../ordering/index.js';
import { createSyncMetadata, newId, nowIso } from '../schemas/common.js';
import type {
  Checklist,
  ChecklistItem,
  CurrencyLot,
  DayNote,
  Destination,
  Expense,
  ItineraryItem,
  PaymentMethod,
  Place,
  PlaceCategory,
  Reservation,
  Trip,
  TripMember,
} from '../schemas/entities.js';

export interface DemoTripDataset {
  trip: Trip;
  tripMembers: TripMember[];
  destinations: Destination[];
  places: Place[];
  itineraryItems: ItineraryItem[];
  reservations: Reservation[];
  dayNotes: DayNote[];
  checklists: Checklist[];
  checklistItems: ChecklistItem[];
  paymentMethods: PaymentMethod[];
  currencyLots: CurrencyLot[];
  expenses: Expense[];
}

interface DemoPlaceSeed {
  name: string;
  lat: number;
  lng: number;
  category: PlaceCategory;
  address: string;
  day: string | null;
  type: ItineraryItem['type'];
  startTime?: string;
  durationMinutes: number;
  cost?: string;
  currency?: string;
  notes?: string;
}

interface DemoCitySeed {
  name: string;
  countryCode: string;
  lat: number;
  lng: number;
  arrivalDate: string;
  departureDate: string;
  timeZone: string;
  lodging: {
    provider: string;
    address: string;
    lat: number;
    lng: number;
    checkIn: string;
    checkOut: string;
    confirmationCode: string;
    price: string;
    currency: string;
  };
  places: DemoPlaceSeed[];
}

const CITIES: DemoCitySeed[] = [
  {
    name: 'Belgrado',
    countryCode: 'RS',
    lat: 44.8125,
    lng: 20.4612,
    arrivalDate: '2027-04-17',
    departureDate: '2027-04-21',
    timeZone: 'Europe/Belgrade',
    lodging: {
      provider: 'Hotel Moskva Belgrado',
      address: 'Balkanska 1, 11000 Beograd, Sérvia',
      lat: 44.8132,
      lng: 20.4605,
      checkIn: '2027-04-17T15:00:00+02:00',
      checkOut: '2027-04-21T07:30:00+02:00',
      confirmationCode: 'BG-MSK-2741',
      price: '420.00',
      currency: 'EUR',
    },
    places: [
      {
        name: 'Fortaleza de Kalemegdan',
        lat: 44.823,
        lng: 20.4503,
        category: 'monument',
        address: 'Kalemegdan bb, Beograd',
        day: '2027-04-18',
        type: 'visit',
        startTime: '09:30',
        durationMinutes: 120,
        notes: 'Ver o encontro dos rios Sava e Danúbio no mirante Pobednik.',
      },
      {
        name: 'Rua Knez Mihailova',
        lat: 44.8178,
        lng: 20.4569,
        category: 'attraction',
        address: 'Kneza Mihaila, Beograd',
        day: '2027-04-18',
        type: 'visit',
        durationMinutes: 60,
        notes: 'Calçadão histórico com livrarias e cafés.',
      },
      {
        name: 'Bairro Boêmio de Skadarlija',
        lat: 44.8181,
        lng: 20.4644,
        category: 'restaurant',
        address: 'Skadarska, Beograd',
        day: '2027-04-18',
        type: 'meal',
        startTime: '19:30',
        durationMinutes: 90,
        cost: '4800',
        currency: 'RSD',
        notes: 'Jantar tradicional sérvio com música ao vivo.',
      },
      {
        name: 'Templo de São Sava',
        lat: 44.7981,
        lng: 20.4685,
        category: 'church',
        address: 'Krušedolska 2a, Beograd',
        day: '2027-04-19',
        type: 'visit',
        durationMinutes: 75,
        notes: 'Cripta dourada impressionante; entrada gratuita.',
      },
      {
        name: 'Museu Nikola Tesla',
        lat: 44.8051,
        lng: 20.4707,
        category: 'museum',
        address: 'Krunska 51, Beograd',
        day: '2027-04-19',
        type: 'visit',
        startTime: '14:00',
        durationMinutes: 60,
        cost: '800',
        currency: 'RSD',
        notes: 'Visita guiada de hora em hora; levar dinheiro vivo em RSD.',
      },
      {
        name: 'Zemun e Torre Gardoš',
        lat: 44.8482,
        lng: 20.4096,
        category: 'viewpoint',
        address: 'Grobljanska bb, Zemun',
        day: '2027-04-20',
        type: 'visit',
        durationMinutes: 120,
        notes: 'Pôr do sol às margens do Danúbio.',
      },
    ],
  },
  {
    name: 'Sarajevo',
    countryCode: 'BA',
    lat: 43.8563,
    lng: 18.4131,
    arrivalDate: '2027-04-21',
    departureDate: '2027-04-25',
    timeZone: 'Europe/Sarajevo',
    lodging: {
      provider: 'Hotel Isa Begov Hamam',
      address: 'Bistrik 1, Sarajevo 71000',
      lat: 43.8571,
      lng: 18.4317,
      checkIn: '2027-04-21T16:00:00+02:00',
      checkOut: '2027-04-25T10:00:00+02:00',
      confirmationCode: 'SJJ-IBH-8812',
      price: '380.00',
      currency: 'EUR',
    },
    places: [
      {
        name: 'Baščaršija e Fonte Sebilj',
        lat: 43.8597,
        lng: 18.4313,
        category: 'attraction',
        address: 'Baščaršija, Sarajevo',
        day: '2027-04-22',
        type: 'visit',
        durationMinutes: 90,
        notes: 'Coração otomano; provar café bósnio e burek.',
      },
      {
        name: 'Ponte Latina',
        lat: 43.8578,
        lng: 18.4289,
        category: 'monument',
        address: 'Obala Kulina bana, Sarajevo',
        day: '2027-04-22',
        type: 'visit',
        durationMinutes: 40,
        notes: 'Local histórico de 1914 e Museu de Sarajevo ao lado.',
      },
      {
        name: 'Teleférico do Monte Trebević',
        lat: 43.8555,
        lng: 18.4337,
        category: 'viewpoint',
        address: 'Hrvatin 1, Sarajevo',
        day: '2027-04-22',
        type: 'activity',
        startTime: '15:00',
        durationMinutes: 120,
        cost: '30',
        currency: 'BAM',
        notes: 'Caminhar até a antiga pista olímpica de bobsled de 1984.',
      },
      {
        name: 'Túnel da Esperança (Tunel Spasa)',
        lat: 43.8197,
        lng: 18.3375,
        category: 'memorial',
        address: 'Tuneli 1, Ilidža',
        day: '2027-04-23',
        type: 'visit',
        startTime: '10:00',
        durationMinutes: 90,
        cost: '15',
        currency: 'BAM',
      },
      {
        name: 'Bastião Amarelo (Žuta Tabija)',
        lat: 43.8619,
        lng: 18.4372,
        category: 'viewpoint',
        address: 'Jekovac, Sarajevo',
        day: '2027-04-23',
        type: 'visit',
        durationMinutes: 60,
        notes: 'Melhor vista panorâmica da cidade ao entardecer.',
      },
    ],
  },
  {
    name: 'Budapeste',
    countryCode: 'HU',
    lat: 47.4979,
    lng: 19.0402,
    arrivalDate: '2027-04-25',
    departureDate: '2027-05-01',
    timeZone: 'Europe/Budapest',
    lodging: {
      provider: 'Callas House Budapeste',
      address: 'Andrássy út 20, 1061 Budapest',
      lat: 47.5023,
      lng: 19.0579,
      checkIn: '2027-04-25T15:00:00+02:00',
      checkOut: '2027-05-01T07:45:00+02:00',
      confirmationCode: 'BUD-CLS-5509',
      price: '690.00',
      currency: 'EUR',
    },
    places: [
      {
        name: 'Parlamento da Hungria',
        lat: 47.5071,
        lng: 19.0457,
        category: 'monument',
        address: 'Kossuth Lajos tér 1-3, Budapest',
        day: '2027-04-26',
        type: 'visit',
        startTime: '10:00',
        durationMinutes: 90,
        cost: '13000',
        currency: 'HUF',
        notes: 'Comprar ingresso com antecedência; levar passaporte.',
      },
      {
        name: 'Bastião dos Pescadores',
        lat: 47.5022,
        lng: 19.0348,
        category: 'viewpoint',
        address: 'Szentháromság tér, Budapest',
        day: '2027-04-26',
        type: 'visit',
        durationMinutes: 90,
        notes: 'Subir pelo lado de Buda para vista clássica do Parlamento.',
      },
      {
        name: 'Termas Széchenyi',
        lat: 47.5186,
        lng: 19.0823,
        category: 'attraction',
        address: 'Állatkerti krt. 9-11, Budapest',
        day: '2027-04-27',
        type: 'activity',
        startTime: '09:00',
        durationMinutes: 150,
        cost: '11500',
        currency: 'HUF',
        notes: 'Levar chinelo e roupa de banho.',
      },
      {
        name: 'Mercado Central (Nagyvásárcsarnok)',
        lat: 47.487,
        lng: 19.0585,
        category: 'restaurant',
        address: 'Vámház krt. 1-3, Budapest',
        day: '2027-04-27',
        type: 'meal',
        durationMinutes: 75,
        cost: '5500',
        currency: 'HUF',
        notes: 'Almoçar lángos e comprar páprica no térreo.',
      },
      {
        name: 'Sinagoga da Rua Dohány',
        lat: 47.4959,
        lng: 19.0607,
        category: 'church',
        address: 'Dohány u. 2, Budapest',
        day: '2027-04-28',
        type: 'visit',
        durationMinutes: 90,
        cost: '10800',
        currency: 'HUF',
      },
      {
        name: 'Szimpla Kert (Ruin Bar)',
        lat: 47.4969,
        lng: 19.0633,
        category: 'restaurant',
        address: 'Kazinczy u. 14, Budapest',
        day: null,
        type: 'meal',
        durationMinutes: 90,
        notes: 'Guardar no banco de ideias para uma noite livre no Bairro Judeu.',
      },
    ],
  },
  {
    name: 'Cracóvia',
    countryCode: 'PL',
    lat: 50.0647,
    lng: 19.945,
    arrivalDate: '2027-05-01',
    departureDate: '2027-05-05',
    timeZone: 'Europe/Warsaw',
    lodging: {
      provider: 'PURO Kraków Stare Miasto',
      address: 'Ogrodowa 10, 31-155 Kraków',
      lat: 50.0686,
      lng: 19.9445,
      checkIn: '2027-05-01T15:00:00+02:00',
      checkOut: '2027-05-05T07:00:00+02:00',
      confirmationCode: 'KRK-PUR-3190',
      price: '1950.00',
      currency: 'PLN',
    },
    places: [
      {
        name: 'Praça do Mercado (Rynek Główny)',
        lat: 50.0619,
        lng: 19.9368,
        category: 'attraction',
        address: 'Rynek Główny, Kraków',
        day: '2027-05-02',
        type: 'visit',
        durationMinutes: 90,
        notes: 'Ouvir o toque do trompete Hejnał na Basílica de Santa Maria.',
      },
      {
        name: 'Castelo Real de Wawel',
        lat: 50.054,
        lng: 19.9354,
        category: 'monument',
        address: 'Wawel 5, Kraków',
        day: '2027-05-02',
        type: 'visit',
        startTime: '13:30',
        durationMinutes: 120,
        cost: '45',
        currency: 'PLN',
      },
      {
        name: 'Bairro Judeu de Kazimierz',
        lat: 50.0515,
        lng: 19.9449,
        category: 'attraction',
        address: 'Plac Nowy, Kraków',
        day: '2027-05-03',
        type: 'visit',
        durationMinutes: 120,
        notes: 'Provar zapiekanka na Plac Nowy.',
      },
      {
        name: 'Fábrica de Oskar Schindler',
        lat: 50.0474,
        lng: 19.9618,
        category: 'museum',
        address: 'Lipowa 4, Kraków',
        day: '2027-05-03',
        type: 'visit',
        startTime: '14:00',
        durationMinutes: 110,
        cost: '40',
        currency: 'PLN',
      },
      {
        name: 'Mina de Sal de Wieliczka',
        lat: 49.9835,
        lng: 20.0537,
        category: 'attraction',
        address: 'Daniłowicza 10, Wieliczka',
        day: null,
        type: 'activity',
        durationMinutes: 180,
        cost: '126',
        currency: 'PLN',
        notes: 'Passeio de meio dia saindo de trem da estação Kraków Główny.',
      },
    ],
  },
  {
    name: 'Praga',
    countryCode: 'CZ',
    lat: 50.0755,
    lng: 14.4378,
    arrivalDate: '2027-05-05',
    departureDate: '2027-05-08',
    timeZone: 'Europe/Prague',
    // Intencionalmente cobre apenas 05/05 e 06/05 (deixando a noite de 07/05 descoberta para demonstrar o alerta!)
    lodging: {
      provider: 'Hotel Josef Praga',
      address: 'Rybná 20, 110 00 Staré Město, Praha',
      lat: 50.0897,
      lng: 14.4272,
      checkIn: '2027-05-05T15:00:00+02:00',
      checkOut: '2027-05-07T11:00:00+02:00',
      confirmationCode: 'PRG-JSF-6042',
      price: '9800.00',
      currency: 'CZK',
    },
    places: [
      {
        name: 'Ponte Carlos (Karlův most)',
        lat: 50.0865,
        lng: 14.4114,
        category: 'monument',
        address: 'Karlův most, Praha 1',
        day: '2027-05-06',
        type: 'visit',
        startTime: '07:30',
        durationMinutes: 60,
        notes: 'Ir bem cedo para atravessar com pouca gente.',
      },
      {
        name: 'Castelo de Praga e Catedral de São Vito',
        lat: 50.0909,
        lng: 14.4005,
        category: 'monument',
        address: 'Hradčany, Praha 1',
        day: '2027-05-06',
        type: 'visit',
        durationMinutes: 150,
        cost: '450',
        currency: 'CZK',
      },
      {
        name: 'Relógio Astronômico (Praça da Cidade Velha)',
        lat: 50.087,
        lng: 14.4207,
        category: 'attraction',
        address: 'Staroměstské nám. 1, Praha 1',
        day: '2027-05-06',
        type: 'visit',
        durationMinutes: 45,
      },
      {
        name: 'Biblioteca do Clementinum',
        lat: 50.0866,
        lng: 14.4163,
        category: 'museum',
        address: 'Mariánské nám. 5, Praha 1',
        day: '2027-05-07',
        type: 'visit',
        startTime: '10:30',
        durationMinutes: 60,
        cost: '380',
        currency: 'CZK',
      },
      {
        name: 'Parque Letná (Metrônomo e Mirante)',
        lat: 50.0951,
        lng: 14.4159,
        category: 'park',
        address: 'Letenské sady, Praha 7',
        day: '2027-05-07',
        type: 'visit',
        durationMinutes: 75,
        notes: 'Vista das pontes sobre o rio Vltava.',
      },
    ],
  },
  {
    name: 'Madri',
    countryCode: 'ES',
    lat: 40.4168,
    lng: -3.7038,
    arrivalDate: '2027-05-08',
    departureDate: '2027-05-11',
    timeZone: 'Europe/Madrid',
    lodging: {
      provider: 'Room Mate Alba Madri',
      address: 'Calle de las Huertas 16, 28012 Madrid',
      lat: 40.4143,
      lng: -3.6995,
      checkIn: '2027-05-08T15:00:00+02:00',
      checkOut: '2027-05-11T11:00:00+02:00',
      confirmationCode: 'MAD-RMA-9120',
      price: '480.00',
      currency: 'EUR',
    },
    places: [
      {
        name: 'Museu do Prado',
        lat: 40.4138,
        lng: -3.6921,
        category: 'museum',
        address: 'Calle de Ruiz de Alarcón 23, Madrid',
        day: '2027-05-09',
        type: 'visit',
        startTime: '10:00',
        durationMinutes: 150,
        cost: '15',
        currency: 'EUR',
        notes: 'Ver Las Meninas de Velázquez e as Pinturas Negras de Goya.',
      },
      {
        name: 'Parque do Retiro e Palácio de Cristal',
        lat: 40.4153,
        lng: -3.6845,
        category: 'park',
        address: 'Plaza de la Independencia 7, Madrid',
        day: '2027-05-09',
        type: 'visit',
        durationMinutes: 90,
      },
      {
        name: 'Mercado de San Miguel',
        lat: 40.4154,
        lng: -3.7089,
        category: 'restaurant',
        address: 'Plaza de San Miguel, Madrid',
        day: '2027-05-09',
        type: 'meal',
        durationMinutes: 75,
        cost: '32',
        currency: 'EUR',
        notes: 'Tapas e vermute no fim da tarde.',
      },
      {
        name: 'Palácio Real de Madri',
        lat: 40.418,
        lng: -3.7143,
        category: 'monument',
        address: 'Calle de Bailén, Madrid',
        day: '2027-05-10',
        type: 'visit',
        startTime: '10:30',
        durationMinutes: 110,
        cost: '14',
        currency: 'EUR',
      },
      {
        name: 'Templo de Debod',
        lat: 40.424,
        lng: -3.7178,
        category: 'viewpoint',
        address: 'Calle de Ferraz 1, Madrid',
        day: '2027-05-10',
        type: 'visit',
        durationMinutes: 60,
        notes: 'Último pôr do sol da viagem.',
      },
    ],
  },
];

/**
 * Gera o conjunto completo de dados fictícios da viagem de demonstração
 * "Bálcãs e Europa Central — abr/mai 2027" (seção 9.1).
 */
export function buildBalkans2027DemoTrip(actorId: string, baseCurrency = 'BRL'): DemoTripDataset {
  const ts = nowIso();
  const tripId = newId();

  const trip: Trip = {
    ...createSyncMetadata(
      actorId,
      ['title', 'coverImage', 'startDate', 'endDate', 'baseCurrency', 'colorSeed', 'ownerId', 'isDemo'],
      ts,
      tripId,
    ),
    title: 'Bálcãs e Europa Central — abr/mai 2027',
    coverImage: null,
    startDate: '2027-04-17',
    endDate: '2027-05-11',
    baseCurrency,
    colorSeed: 0,
    ownerId: actorId,
    isDemo: true,
  };

  const destOrderKeys = orderKeysBetween(null, null, CITIES.length);
  const destinations: Destination[] = [];
  const places: Place[] = [];
  const itineraryItems: ItineraryItem[] = [];
  const reservations: Reservation[] = [];
  const dayNotes: DayNote[] = [];

  // Contador por data para gerar chaves fracionárias limpas
  const itemsByDaySeed = new Map<string, Array<{ seed: DemoPlaceSeed; placeId: string }>>();

  CITIES.forEach((city, idx) => {
    const cityPoints = [
      { lat: city.lat, lng: city.lng },
      { lat: city.lodging.lat, lng: city.lodging.lng },
      ...city.places.map((p) => ({ lat: p.lat, lng: p.lng })),
    ];

    const dest: Destination = {
      ...createSyncMetadata(
        actorId,
        ['tripId', 'name', 'countryCode', 'lat', 'lng', 'bbox', 'arrivalDate', 'departureDate', 'orderKey'],
        ts,
      ),
      tripId,
      name: city.name,
      countryCode: city.countryCode,
      lat: city.lat,
      lng: city.lng,
      bbox: computeBboxWithMargin(cityPoints, 3),
      arrivalDate: city.arrivalDate,
      departureDate: city.departureDate,
      orderKey: destOrderKeys[idx]!,
    };
    destinations.push(dest);

    // Hospedagem da cidade (como Place + Reservation)
    const lodgPlaceId = newId();
    places.push({
      ...createSyncMetadata(
        actorId,
        ['name', 'lat', 'lng', 'address', 'city', 'countryCode', 'category', 'source'],
        ts,
        lodgPlaceId,
      ),
      name: city.lodging.provider,
      lat: city.lodging.lat,
      lng: city.lodging.lng,
      address: city.lodging.address,
      city: city.name,
      countryCode: city.countryCode,
      category: 'lodging',
      source: 'manual',
      osmId: null,
      wikidataId: null,
      openingHours: null,
      website: null,
      wikipediaSummary: null,
      photoUrl: null,
      photoAuthor: null,
      photoLicense: null,
      popularity: 0,
      searchKeys: [city.lodging.provider.toLowerCase(), city.name.toLowerCase()],
    });

    reservations.push({
      ...createSyncMetadata(
        actorId,
        [
          'tripId',
          'type',
          'provider',
          'confirmationCode',
          'startAt',
          'startTimeZone',
          'endAt',
          'endTimeZone',
          'destinationName',
          'destinationLat',
          'destinationLng',
          'placeId',
          'address',
          'city',
          'price',
          'currency',
        ],
        ts,
      ),
      tripId,
      type: 'lodging',
      provider: city.lodging.provider,
      confirmationCode: city.lodging.confirmationCode,
      startAt: city.lodging.checkIn,
      startTimeZone: city.timeZone,
      endAt: city.lodging.checkOut,
      endTimeZone: city.timeZone,
      originName: null,
      originLat: null,
      originLng: null,
      destinationName: city.name,
      destinationLat: city.lodging.lat,
      destinationLng: city.lodging.lng,
      placeId: lodgPlaceId,
      address: city.lodging.address,
      city: city.name,
      gateOrPlatform: null,
      travelers: ['Viajante Principal'],
      price: city.lodging.price,
      currency: city.lodging.currency,
      documentId: null,
      notes: '',
      parsedBy: 'manual',
    });

    // Lugares da cidade
    for (const pSeed of city.places) {
      const placeId = newId();
      const photoInfo = DEMO_PLACE_PHOTOS[pSeed.name];
      places.push({
        ...createSyncMetadata(
          actorId,
          [
            'name',
            'lat',
            'lng',
            'address',
            'city',
            'countryCode',
            'category',
            'source',
            'photoUrl',
            'photoAuthor',
            'photoLicense',
            'wikipediaSummary',
            'website',
          ],
          ts,
          placeId,
        ),
        name: pSeed.name,
        lat: pSeed.lat,
        lng: pSeed.lng,
        address: pSeed.address,
        city: city.name,
        countryCode: city.countryCode,
        category: pSeed.category,
        source: photoInfo ? 'wikidata' : 'manual',
        osmId: null,
        wikidataId: null,
        openingHours: null,
        website: photoInfo?.website ?? null,
        wikipediaSummary: photoInfo?.wikipediaSummary ?? null,
        photoUrl: photoInfo?.photoUrl ?? null,
        photoAuthor: photoInfo?.photoAuthor ?? null,
        photoLicense: photoInfo?.photoLicense ?? null,
        popularity: 50,
        searchKeys: [pSeed.name.toLowerCase(), city.name.toLowerCase()],
      });

      const dayKey = pSeed.day ?? '__ideas__';
      const bucket = itemsByDaySeed.get(dayKey) ?? [];
      bucket.push({ seed: pSeed, placeId });
      itemsByDaySeed.set(dayKey, bucket);
    }
  });

  // Criar itens do roteiro com chaves fracionárias limpas
  for (const [dayKey, entries] of itemsByDaySeed.entries()) {
    const keys = orderKeysBetween(null, null, entries.length);
    entries.forEach(({ seed, placeId }, idx) => {
      itineraryItems.push({
        ...createSyncMetadata(
          actorId,
          ['tripId', 'date', 'orderKey', 'type', 'placeId', 'title', 'startTime', 'durationMinutes', 'cost', 'currency', 'notes', 'status'],
          ts,
        ),
        tripId,
        date: dayKey === '__ideas__' ? null : dayKey,
        orderKey: keys[idx]!,
        type: seed.type,
        placeId,
        title: seed.name,
        startTime: seed.startTime ?? null,
        durationMinutes: seed.durationMinutes,
        cost: seed.cost ?? null,
        currency: seed.currency ?? null,
        notes: seed.notes ?? '',
        links: [],
        attachmentIds: [],
        status: 'planned',
      });
    });
  }

  // Transportes entre as cidades (para manter saúde limpa exceto a noite sem hospedagem em Praga)
  const intercityTransports: Array<{
    type: Reservation['type'];
    provider: string;
    code: string;
    from: string;
    to: string;
    startAt: string;
    endAt: string;
    tz: string;
    gate: string;
    price: string;
    currency: string;
  }> = [
    {
      type: 'bus',
      provider: 'Lasta / Centrotrans (Belgrado → Sarajevo)',
      code: 'BUS-BG-SJJ-21',
      from: 'Belgrado',
      to: 'Sarajevo',
      startAt: '2027-04-21T08:00:00+02:00',
      endAt: '2027-04-21T14:30:00+02:00',
      tz: 'Europe/Belgrade',
      gate: 'Plataforma 12',
      price: '28.00',
      currency: 'EUR',
    },
    {
      type: 'flight',
      provider: 'Air Serbia / Wizz Air (Sarajevo → Budapeste)',
      code: 'W6-4210',
      from: 'Sarajevo',
      to: 'Budapeste',
      startAt: '2027-04-25T11:30:00+02:00',
      endAt: '2027-04-25T12:45:00+02:00',
      tz: 'Europe/Budapest',
      gate: 'Portão A4',
      price: '65.00',
      currency: 'EUR',
    },
    {
      type: 'bus',
      provider: 'FlixBus (Budapeste → Cracóvia)',
      code: 'FLX-99301',
      from: 'Budapeste',
      to: 'Cracóvia',
      startAt: '2027-05-01T08:15:00+02:00',
      endAt: '2027-05-01T14:15:00+02:00',
      tz: 'Europe/Warsaw',
      gate: 'Népliget B7',
      price: '29.00',
      currency: 'EUR',
    },
    {
      type: 'train',
      provider: 'PKP Intercity / České dráhy (Cracóvia → Praga)',
      code: 'IC-114-CRACOVIA',
      from: 'Cracóvia',
      to: 'Praga',
      startAt: '2027-05-05T07:30:00+02:00',
      endAt: '2027-05-05T14:10:00+02:00',
      tz: 'Europe/Prague',
      gate: 'Plataforma 3 · Vagão 6',
      price: '165.00',
      currency: 'PLN',
    },
    {
      type: 'flight',
      provider: 'Iberia IB3141 (Praga → Madri)',
      code: 'IB-3141-PRGMAD',
      from: 'Praga',
      to: 'Madri',
      startAt: '2027-05-08T10:20:00+02:00',
      endAt: '2027-05-08T13:20:00+02:00',
      tz: 'Europe/Madrid',
      gate: 'Terminal 2 · C14',
      price: '118.00',
      currency: 'EUR',
    },
  ];

  for (const tr of intercityTransports) {
    reservations.push({
      ...createSyncMetadata(
        actorId,
        ['tripId', 'type', 'provider', 'confirmationCode', 'startAt', 'startTimeZone', 'endAt', 'endTimeZone', 'originName', 'destinationName', 'gateOrPlatform', 'price', 'currency'],
        ts,
      ),
      tripId,
      type: tr.type,
      provider: tr.provider,
      confirmationCode: tr.code,
      startAt: tr.startAt,
      startTimeZone: tr.tz,
      endAt: tr.endAt,
      endTimeZone: tr.tz,
      originName: tr.from,
      originLat: null,
      originLng: null,
      destinationName: tr.to,
      destinationLat: null,
      destinationLng: null,
      placeId: null,
      address: null,
      city: tr.to,
      gateOrPlatform: tr.gate,
      travelers: ['Viajante Principal'],
      price: tr.price,
      currency: tr.currency,
      documentId: null,
      notes: '',
      parsedBy: 'manual',
    });
  }

  // Nota de exemplo no primeiro dia útil
  dayNotes.push({
    ...createSyncMetadata(actorId, ['tripId', 'date', 'title', 'note'], ts),
    tripId,
    date: '2027-04-18',
    title: 'Primeiro dia completo nos Bálcãs',
    note: 'Sacar dinares sérvios (RSD) no caixa eletrônico do banco oficial; evitar casas de câmbio no aeroporto.',
  });

  // Checklist Schengen pronto (com itens obrigatórios para o Painel de Saúde)
  const checklistId = newId();
  const checklists: Checklist[] = [
    {
      ...createSyncMetadata(actorId, ['tripId', 'title', 'templateSource', 'orderKey'], ts, checklistId),
      tripId,
      title: 'Documentos para o espaço Schengen',
      templateSource: 'schengen',
      orderKey: orderKeysBetween(null, null, 1)[0]!,
    },
  ];

  const schengenSeeds: Array<{ text: string; done: boolean }> = [
    { text: 'Passaporte válido (com pelo menos 3 meses após a volta)', done: true },
    { text: 'Seguro viagem com cobertura mínima de € 30.000', done: false },
    { text: 'Comprovantes de hospedagem de todas as cidades', done: false },
    { text: 'Passagem aérea de volta confirmada', done: true },
    { text: 'Comprovação financeira (cartões e extrato/limite)', done: true },
  ];

  const schengenOrderKeys = orderKeysBetween(null, null, schengenSeeds.length);
  const checklistItems: ChecklistItem[] = schengenSeeds.map((item, idx) => ({
    ...createSyncMetadata(
      actorId,
      ['tripId', 'checklistId', 'text', 'assignee', 'dueDate', 'done', 'isRequiredDocument', 'orderKey'],
      ts,
    ),
    tripId,
    checklistId,
    text: item.text,
    assignee: 'Viajante Principal',
    dueDate: '2027-04-10',
    done: item.done,
    isRequiredDocument: true,
    orderKey: schengenOrderKeys[idx]!,
  }));

  // Membros da viagem (para divisão de gastos e acerto de contas)
  const memberOwnerId = actorId;
  const memberAnaId = `demo-ana-${tripId.slice(-6)}`;
  const tripMembers: TripMember[] = [
    {
      ...createSyncMetadata(
        actorId,
        ['tripId', 'userId', 'invitedEmail', 'displayName', 'role', 'status'],
        ts,
      ),
      tripId,
      userId: memberOwnerId,
      invitedEmail: null,
      displayName: 'Você',
      role: 'owner',
      status: 'accepted',
    },
    {
      ...createSyncMetadata(
        actorId,
        ['tripId', 'userId', 'invitedEmail', 'displayName', 'role', 'status'],
        ts,
      ),
      tripId,
      userId: memberAnaId,
      invitedEmail: null,
      displayName: 'Ana',
      role: 'editor',
      status: 'accepted',
    },
  ];

  // Meios de pagamento de exemplo
  const pmCreditId = newId();
  const pmWiseId = newId();
  const pmCashEurId = newId();

  const paymentMethods: PaymentMethod[] = [
    {
      ...createSyncMetadata(
        actorId,
        ['userId', 'name', 'type', 'billingCurrency', 'defaultFeePercent', 'defaultFeeFixed', 'countryCode'],
        ts,
        pmCreditId,
      ),
      userId: actorId,
      name: 'Cartão de Crédito (BRL)',
      type: 'credit_card',
      billingCurrency: 'BRL',
      defaultFeePercent: '5.38',
      defaultFeeFixed: '0',
      countryCode: 'BR',
    },
    {
      ...createSyncMetadata(
        actorId,
        ['userId', 'name', 'type', 'billingCurrency', 'defaultFeePercent', 'defaultFeeFixed', 'countryCode'],
        ts,
        pmWiseId,
      ),
      userId: actorId,
      name: 'Cartão Multimoeda (Wise EUR)',
      type: 'prepaid_multicurrency',
      billingCurrency: 'EUR',
      defaultFeePercent: '0.60',
      defaultFeeFixed: '0',
      countryCode: 'BR',
    },
    {
      ...createSyncMetadata(
        actorId,
        ['userId', 'name', 'type', 'billingCurrency', 'defaultFeePercent', 'defaultFeeFixed', 'countryCode'],
        ts,
        pmCashEurId,
      ),
      userId: actorId,
      name: 'Dinheiro vivo (EUR)',
      type: 'cash',
      billingCurrency: 'EUR',
      defaultFeePercent: '0',
      defaultFeeFixed: '0',
      countryCode: 'BR',
    },
  ];

  // 1 lote de câmbio inicial: 500 EUR comprados por 3.150 BRL (taxa efetiva 6,30)
  const initialLot: CurrencyLot = {
    ...createSyncMetadata(
      actorId,
      ['userId', 'tripId', 'currency', 'amountPurchased', 'amountRemaining', 'totalPaid', 'paidCurrency', 'effectiveRate', 'purchasedAt', 'notes'],
      ts,
    ),
    userId: memberOwnerId,
    tripId,
    currency: 'EUR',
    amountPurchased: '500.00',
    amountRemaining: '500.00',
    totalPaid: '3150.00',
    paidCurrency: 'BRL',
    effectiveRate: calculateLotEffectiveRate('3150.00', '500.00'),
    purchasedAt: '2027-04-05T10:00:00Z',
    notes: 'Compra antecipada em espécie antes da viagem',
  };

  // Consumir 45 EUR do lote no gasto em dinheiro vivo de Sarajevo
  const cashConsumption = consumeCurrencyLotsWeightedAverage(
    [initialLot],
    '45.00',
    'EUR',
    'BRL',
    '6.10',
  );
  const currencyLots: CurrencyLot[] = cashConsumption.updatedLots;

  const findPlaceId = (fragment: string): string | null =>
    places.find((p) => p.name.toLowerCase().includes(fragment.toLowerCase()))?.id ?? null;

  const equalSplit = [
    { memberId: memberOwnerId, mode: 'shares' as const, value: '1' },
    { memberId: memberAnaId, mode: 'shares' as const, value: '1' },
  ];

  const expenseFieldNames = [
    'tripId',
    'occurredAt',
    'timeZone',
    'description',
    'category',
    'placeId',
    'originalAmount',
    'originalCurrency',
    'paymentMethodId',
    'paidBy',
    'splits',
    'receiptDocumentId',
    'conversion',
  ];

  // Gastos de exemplo em RSD, EUR, HUF, PLN e CZK (estimados + confirmados pela fatura + dinheiro vivo)
  const rsdConfirmed = confirmExpenseWithStatement('4800', '266.00', 'BRL', '0.053', '5.38', '0');
  const hufConfirmed = confirmExpenseWithStatement('26000', '416.80', 'BRL', '0.01525', '5.38', '0');
  const hufEstimated = estimateExpenseConversion({
    originalAmount: '23000',
    originalCurrency: 'HUF',
    billingCurrency: 'EUR',
    referenceRate: '0.0025',
    feesPercent: '0.60',
    feesFixed: '0',
  });
  const plnConfirmed = confirmExpenseWithStatement('240', '56.60', 'EUR', '0.233', '0.60', '0');
  const czkEstimated = estimateExpenseConversion({
    originalAmount: '1660',
    originalCurrency: 'CZK',
    billingCurrency: 'BRL',
    referenceRate: '0.244',
    feesPercent: '5.38',
    feesFixed: '0',
  });
  const eurConfirmed = confirmExpenseWithStatement('62', '62.00', 'EUR', '1', '0', '0');

  const expenses: Expense[] = [
    {
      ...createSyncMetadata(actorId, expenseFieldNames, ts),
      tripId,
      occurredAt: '2027-04-18T20:15:00+02:00',
      timeZone: 'Europe/Belgrade',
      description: 'Jantar tradicional em Skadarlija',
      category: 'food',
      placeId: findPlaceId('Skadarlija'),
      originalAmount: '4800',
      originalCurrency: 'RSD',
      paymentMethodId: pmCreditId,
      paidBy: memberOwnerId,
      splits: equalSplit,
      receiptDocumentId: null,
      conversion: rsdConfirmed.conversion,
    },
    {
      ...createSyncMetadata(actorId, expenseFieldNames, ts),
      tripId,
      occurredAt: '2027-04-22T12:30:00+02:00',
      timeZone: 'Europe/Sarajevo',
      description: 'Café bósnio, burek e lembranças na Baščaršija',
      category: 'food',
      placeId: findPlaceId('Baščaršija'),
      originalAmount: '45.00',
      originalCurrency: 'EUR',
      paymentMethodId: pmCashEurId,
      paidBy: memberOwnerId,
      splits: equalSplit,
      receiptDocumentId: null,
      conversion: cashConsumption.conversion,
    },
    {
      ...createSyncMetadata(actorId, expenseFieldNames, ts),
      tripId,
      occurredAt: '2027-04-26T10:15:00+02:00',
      timeZone: 'Europe/Budapest',
      description: 'Ingressos Parlamento da Hungria',
      category: 'activities',
      placeId: findPlaceId('Parlamento'),
      originalAmount: '26000',
      originalCurrency: 'HUF',
      paymentMethodId: pmCreditId,
      paidBy: memberOwnerId,
      splits: equalSplit,
      receiptDocumentId: null,
      conversion: hufConfirmed.conversion,
    },
    {
      ...createSyncMetadata(actorId, expenseFieldNames, ts),
      tripId,
      occurredAt: '2027-04-27T09:30:00+02:00',
      timeZone: 'Europe/Budapest',
      description: 'Termas Széchenyi (2 entradas)',
      category: 'activities',
      placeId: findPlaceId('Széchenyi'),
      originalAmount: '23000',
      originalCurrency: 'HUF',
      paymentMethodId: pmWiseId,
      paidBy: memberAnaId,
      splits: equalSplit,
      receiptDocumentId: null,
      conversion: hufEstimated,
    },
    {
      ...createSyncMetadata(actorId, expenseFieldNames, ts),
      tripId,
      occurredAt: '2027-05-02T14:00:00+02:00',
      timeZone: 'Europe/Warsaw',
      description: 'Castelo Real de Wawel e almoço na Rynek',
      category: 'activities',
      placeId: findPlaceId('Wawel'),
      originalAmount: '240',
      originalCurrency: 'PLN',
      paymentMethodId: pmWiseId,
      paidBy: memberAnaId,
      splits: equalSplit,
      receiptDocumentId: null,
      conversion: plnConfirmed.conversion,
    },
    {
      ...createSyncMetadata(actorId, expenseFieldNames, ts),
      tripId,
      occurredAt: '2027-05-06T11:00:00+02:00',
      timeZone: 'Europe/Prague',
      description: 'Castelo de Praga e Biblioteca Clementinum',
      category: 'activities',
      placeId: findPlaceId('Castelo de Praga'),
      originalAmount: '1660',
      originalCurrency: 'CZK',
      paymentMethodId: pmCreditId,
      paidBy: memberOwnerId,
      splits: equalSplit,
      receiptDocumentId: null,
      conversion: czkEstimated,
    },
    {
      ...createSyncMetadata(actorId, expenseFieldNames, ts),
      tripId,
      occurredAt: '2027-05-09T18:30:00+02:00',
      timeZone: 'Europe/Madrid',
      description: 'Museu do Prado e tapas no Mercado de San Miguel',
      category: 'food',
      placeId: findPlaceId('Prado'),
      originalAmount: '62',
      originalCurrency: 'EUR',
      paymentMethodId: pmWiseId,
      paidBy: memberOwnerId,
      splits: equalSplit,
      receiptDocumentId: null,
      conversion: eurConfirmed.conversion,
    },
  ];

  return {
    trip,
    tripMembers,
    destinations,
    places,
    itineraryItems,
    reservations,
    dayNotes,
    checklists,
    checklistItems,
    paymentMethods,
    currencyLots,
    expenses,
  };
}
