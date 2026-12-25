import { describe, expect, it } from 'vitest';
import {
  buildRouteMap,
  buildTripBook,
  collectBookDays,
  createSyncMetadata,
  DEFAULT_BOOK_SETTINGS,
  parseBookSettings,
  planCityMap,
  printedPhotoSides,
  renderTripBook,
  splitPhotoRows,
  type BookChapter,
  type BookSettings,
  type BookSource,
  type DayNote,
  type Destination,
  type ItineraryItem,
  type Place,
  type TrackPoint,
  type Trip,
  type TripPhoto,
  type TripStep,
  type WorldTopology,
} from '../src/index.js';

const TRIP_ID = 'viagem';
const meta = (id: string) => createSyncMetadata('eu', [], '2027-01-01T00:00:00.000Z', id);

const trip: Trip = {
  ...meta(TRIP_ID),
  title: 'Bálcãs',
  coverImage: null,
  startDate: '2027-04-17',
  endDate: '2027-04-24',
  baseCurrency: 'BRL',
  colorSeed: 0,
  ownerId: 'eu',
  isDemo: false,
};

const city = (id: string, changes: Partial<Destination>): Destination => ({
  ...meta(id),
  tripId: TRIP_ID,
  name: 'Belgrado',
  countryCode: 'RS',
  lat: 44.81,
  lng: 20.46,
  bbox: null,
  arrivalDate: '2027-04-17',
  departureDate: '2027-04-20',
  orderKey: 'a0',
  ...changes,
});
const belgrado = city('belgrado', {});
const budapeste = city('budapeste', {
  name: 'Budapeste',
  countryCode: 'HU',
  lat: 47.5,
  lng: 19.05,
  arrivalDate: '2027-04-20',
  departureDate: '2027-04-24',
  orderKey: 'a1',
});

const step = (id: string, changes: Partial<TripStep> = {}): TripStep => ({
  ...meta(id),
  tripId: TRIP_ID,
  date: '2027-04-18',
  startedAt: '2027-04-18T10:00:00.000+02:00',
  endedAt: '2027-04-18T11:00:00.000+02:00',
  centerLat: 44.82,
  centerLng: 20.45,
  placeId: null,
  itineraryItemId: null,
  title: 'Fortaleza',
  note: '',
  isAutoDetected: true,
  ...changes,
});

const photo = (id: string, changes: Partial<TripPhoto> = {}): TripPhoto => ({
  ...meta(id),
  tripId: TRIP_ID,
  stepId: null,
  takenAt: '2027-04-18T10:30:00.000+02:00',
  lat: null,
  lng: null,
  blobId: `arquivo-${id}`,
  fileName: `${id}.jpg`,
  mimeType: 'image/jpeg',
  fileSize: 1000,
  localPath: '',
  remoteFile: null,
  caption: '',
  exifSource: 'exif',
  ...changes,
});

const item = (id: string, changes: Partial<ItineraryItem> = {}): ItineraryItem => ({
  ...meta(id),
  tripId: TRIP_ID,
  date: '2027-04-18',
  orderKey: 'a0',
  type: 'visit',
  placeId: null,
  title: 'Museu',
  startTime: null,
  durationMinutes: null,
  cost: null,
  currency: null,
  notes: '',
  links: [],
  attachmentIds: [],
  status: 'done',
  ...changes,
});

const note = (date: string, text: string, title: string | null = null): DayNote => ({
  ...meta(`nota-${date}`),
  tripId: TRIP_ID,
  date,
  title,
  note: text,
});

const point = (id: string, recordedAt: string, lat: number, lng: number): TrackPoint => ({
  ...meta(id),
  tripId: TRIP_ID,
  recordedAt,
  lat,
  lng,
  accuracyMeters: 10,
  altitudeMeters: null,
  speedMps: null,
  source: 'gps',
});

const source = (changes: Partial<BookSource> = {}): BookSource => ({
  trip,
  destinations: [budapeste, belgrado],
  dayNotes: [],
  steps: [],
  photos: [],
  items: [],
  places: [],
  trackPoints: [],
  today: '2027-05-30',
  ...changes,
});

const settings = (changes: Partial<BookSettings> = {}): BookSettings => ({
  ...DEFAULT_BOOK_SETTINGS,
  ...changes,
});

function renderAsText(
  book: ReturnType<typeof buildTripBook>,
  world: WorldTopology | null = null,
): string {
  return renderTripBook(book, {
    text: (key, params) => `${key}${params ? JSON.stringify(params) : ''}`,
    locale: 'pt-BR',
    fontCss: '',
    photoSizes: new Map(),
    world,
    cityMaps: new Map(),
    generatedOn: '2027-05-30',
  })
    .map((part) => (typeof part === 'string' ? part : `[foto:${part.photoId}]`))
    .join('');
}

describe('Livro de Bordo — o que entra', () => {
  it('só conta o que foi vivido: parada planejada e nota de dia futuro ficam de fora', () => {
    const days = collectBookDays(
      source({
        items: [
          item('feita'),
          item('planejada', { date: '2027-04-19', status: 'planned' }),
          item('trem', { date: '2027-04-21', type: 'transport' }),
        ],
        dayNotes: [note('2027-04-17', 'Chegamos!'), note('2027-04-22', 'Comprar bilhete')],
        today: '2027-04-19',
      }),
    );
    expect(days.map((d) => d.date)).toEqual(['2027-04-17', '2027-04-18']);
    expect(days[1]).toMatchObject({ dayNumber: 2, stops: [{ title: 'Museu' }] });
  });

  it('não repete a parada feita que já virou passo', () => {
    const [day] = collectBookDays(
      source({
        steps: [step('p1', { itineraryItemId: 'i1', placeId: 'l2' })],
        items: [
          item('i1', { title: 'Fortaleza' }),
          item('i2', { title: 'Mesmo lugar', placeId: 'l2' }),
          item('i3', { title: 'Café' }),
        ],
      }),
    );
    expect(day!.stops.map((s) => s.title)).toEqual(['Café']);
  });

  it('põe a foto no passo dela, na ordem da câmera, e solta quando o passo foi apagado', () => {
    const [day] = collectBookDays(
      source({
        steps: [step('p1'), step('apagado', { deletedAt: '2027-04-19T00:00:00.000Z' })],
        photos: [
          photo('b', { stepId: 'p1', takenAt: '2027-04-18T10:40:00.000+02:00' }),
          photo('a', { stepId: 'p1', takenAt: '2027-04-18T10:10:00.000+02:00' }),
          photo('solta', { stepId: 'apagado' }),
        ],
      }),
    );
    expect(day!.steps[0]!.photos.map((p) => p.id)).toEqual(['a', 'b']);
    expect(day!.photos.map((p) => p.id)).toEqual(['solta']);
  });

  it('ignora foto com a data da câmera errada, mas aceita a véspera da viagem', () => {
    const days = collectBookDays(
      source({
        photos: [
          photo('errada', { takenAt: '2001-01-01T12:00:00.000+00:00' }),
          photo('aeroporto', { takenAt: '2027-04-16T22:00:00.000-03:00' }),
        ],
      }),
    );
    expect(days.map((d) => [d.date, d.dayNumber])).toEqual([['2027-04-16', null]]);
  });

  it('no dia da mudança, fica na cidade onde o passo aconteceu', () => {
    const book = buildTripBook(
      source({
        steps: [
          step('manha', { date: '2027-04-20', startedAt: '2027-04-20T09:00:00.000+02:00' }),
          step('hungria', { date: '2027-04-21', centerLat: 47.5, centerLng: 19.05 }),
        ],
      }),
      settings(),
    );
    expect(book.chapters.map((c) => [c.cityName, c.days.length])).toEqual([
      ['Belgrado', 1],
      ['Budapeste', 1],
    ]);
    expect(book.stats).toMatchObject({ days: 2, cities: 2, countries: 2, steps: 2 });
  });
});

describe('Livro de Bordo — escolhas e números', () => {
  const full = source({
    steps: [step('p1')],
    photos: [photo('a', { stepId: 'p1' }), photo('b', { takenAt: '2027-04-19T10:00:00.000+02:00' })],
    dayNotes: [note('2027-04-18', 'Lembrar do caixa eletrônico', 'Primeiro dia')],
  });

  it('tira dias, fotos e notas, e a capa troca quando a escolhida sai', () => {
    expect(buildTripBook(full, settings({ coverPhotoId: 'b' })).coverPhotoId).toBe('b');
    const book = buildTripBook(
      full,
      settings({
        coverPhotoId: 'b',
        excludedPhotoIds: ['b'],
        hiddenNoteDates: ['2027-04-18'],
      }),
    );
    // O dia 19 só tinha a foto retirada
    expect(book.chapters.flatMap((c) => c.days).map((d) => d.date)).toEqual(['2027-04-18']);
    expect(book.coverPhotoId).toBe('a');
    expect(renderAsText(book)).not.toContain('caixa eletrônico');
    expect(buildTripBook(full, settings({ excludedDates: ['2027-04-18', '2027-04-19'] })).chapters).toEqual([]);
  });

  it('não soma voo nem trecho sem GPS na distância', () => {
    const book = buildTripBook(
      {
        ...full,
        trackPoints: [
          point('1', '2027-04-18T10:00:00.000+02:00', 44.81, 20.46),
          point('2', '2027-04-18T10:10:00.000+02:00', 44.82, 20.46),
          point('3', '2027-04-18T14:00:00.000+02:00', 47.5, 19.05),
          { ...point('4', '2027-04-18T14:10:00.000+02:00', 47.51, 19.05), source: 'simulated' },
        ],
      },
      settings(),
    );
    expect(book.stats.distanceKm).toBeCloseTo(1.11, 1);
  });

  it('lê escolhas antigas ou estragadas sem quebrar', () => {
    expect(parseBookSettings('{não é json')).toEqual(DEFAULT_BOOK_SETTINGS);
    expect(parseBookSettings('{"title":"Oi","excludedDates":"x"}')).toEqual({
      ...DEFAULT_BOOK_SETTINGS,
      title: 'Oi',
    });
  });
});

describe('Livro de Bordo — arquivo', () => {
  it('trata tudo o que foi digitado como texto, nunca como código', () => {
    const attack = '<img src=x onerror="alert(1)"> & \'aspas\'';
    const html = renderAsText(
      buildTripBook(
        source({
          trip: { ...trip, title: attack },
          destinations: [city('c', { name: attack })],
          steps: [step('p1', { title: attack, note: attack })],
          photos: [photo('a', { stepId: 'p1', caption: attack })],
          items: [item('i', { title: attack })],
          dayNotes: [note('2027-04-18', attack, attack)],
        }),
        settings({ dedication: attack }),
      ),
    );
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('onerror="');
    expect(html).toContain('&lt;img src=x');
  });

  it('é autocontido e legível sem JavaScript', () => {
    const html = renderAsText(
      buildTripBook(source({ steps: [step('p1', { note: 'Linha 1\nLinha 2\n\nOutro parágrafo' })] }), settings()),
    );
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain("default-src 'none'");
    expect(html).toContain('<p>Linha 1<br>Linha 2</p><p>Outro parágrafo</p>');
    expect(html).not.toMatch(/<script|https?:\/\/|<link/);
  });
});

/** Dois países quadrados, lado a lado, com a fronteira em comum no meridiano 20. */
const twoCountries: WorldTopology = {
  transform: { scale: [1, 1], translate: [0, 0] },
  arcs: [
    [[20, 40], [0, 15]],
    [[20, 55], [-15, 0], [0, -15], [15, 0]],
    [[20, 55], [15, 0], [0, -15], [-15, 0]],
  ],
  objects: {
    countries: {
      geometries: [
        { type: 'Polygon', arcs: [[0, 1]] },
        { type: 'MultiPolygon', arcs: [[[0, 2]]] },
      ],
    },
  },
};

const chapter = (cityName: string | null, lat = 0, lng = 0): BookChapter => ({
  cityName,
  countryCode: cityName && 'RS',
  location: cityName ? { lat, lng } : null,
  trail: [],
  days: [],
});

describe('Livro de Bordo — mapa da rota', () => {
  it('liga as cidades na ordem do livro e junta as visitas repetidas', () => {
    const map = buildRouteMap(
      [
        chapter('Praga', 50, 14.4),
        chapter(null),
        chapter('Viena', 48.2, 16.4),
        chapter('Praga', 50, 14.4),
      ],
      twoCountries,
    )!;
    expect(map.stops.map((s) => [s.name, s.chapters])).toEqual([
      ['Praga', [1, 4]],
      ['Viena', [3]],
    ]);
    expect(map.legs.map((l) => [l.from, l.to])).toEqual([[0, 1], [1, 0]]);
    // Ida e volta em curvas diferentes
    expect(map.legs[0]!.path).not.toBe(map.legs[1]!.path);
    for (const stop of map.stops) {
      expect(stop.x).toBeGreaterThan(0);
      expect(stop.x).toBeLessThan(map.width);
      expect(stop.y).toBeGreaterThan(0);
      expect(stop.y).toBeLessThan(map.height);
    }
    // Norte em cima, leste à direita
    expect(map.stops[0]!.y).toBeLessThan(map.stops[1]!.y);
    expect(map.stops[0]!.x).toBeLessThan(map.stops[1]!.x);
  });

  it('pinta o país visitado, mesmo com a cidade caindo um pouco no mar', () => {
    const inland = buildRouteMap([chapter('A', 47, 18)], twoCountries)!;
    expect(inland.visited).toMatch(/^M/);
    expect(inland.land).toMatch(/^M/);
    const coast = buildRouteMap([chapter('A', 47, 4.8)], twoCountries)!;
    expect(coast.visited).toMatch(/^M/);
    const openSea = buildRouteMap([chapter('A', 47, 2)], twoCountries)!;
    expect(openSea.visited).toBe('');
  });

  it('cruza o Pacífico pelo lado curto', () => {
    const map = buildRouteMap([chapter('Tóquio', 35, 140), chapter('Los Angeles', 34, -118)], twoCountries)!;
    expect(map.stops[1]!.x).toBeGreaterThan(map.stops[0]!.x);
  });

  it('nunca escreve um nome por cima de outra cidade', () => {
    const near = Array.from({ length: 9 }, (_, i) =>
      chapter(`Cidade vizinha ${i}`, 48 + Math.floor(i / 3) * 0.12, 16 + (i % 3) * 0.2),
    );
    const map = buildRouteMap(near, twoCountries)!;
    expect(map.stops).toHaveLength(9);
    expect(map.stops.filter((s) => s.label === null).length).toBeGreaterThan(0);
  });

  it('entra no livro com o nome tratado como texto, e o livro existe sem ele', () => {
    const book = buildTripBook(
      source({
        destinations: [city('c', { name: '<b>Belgrado</b>' }), budapeste],
        steps: [step('p1'), step('p2', { date: '2027-04-22' })],
      }),
      settings(),
    );
    const html = renderAsText(book, twoCountries);
    expect(html).toContain('class="leg"');
    expect(html).not.toContain('<b>Belgrado');
    expect(html).not.toMatch(/<script|https?:\/\/|NaN|Infinity/);
    expect(renderAsText(book)).not.toContain('<svg');
  });

  it('sem nenhuma cidade conhecida, não há mapa', () => {
    expect(buildRouteMap([chapter(null)], twoCountries)).toBeNull();
  });
});

describe('Livro de Bordo — impressão em A4', () => {
  const photos = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ id: `f${i}`, caption: '', time: '10:00' }));
  const landscape = { width: 4000, height: 3000 };
  const portrait = { width: 3000, height: 4000 };
  const sizesOf = (sizes: Array<typeof landscape>) =>
    new Map(sizes.map((size, i) => [`f${i}`, size]));

  it('reparte as fotos em linhas sem perder nem trocar a ordem', () => {
    for (const count of [0, 1, 2, 3, 5, 17]) {
      const sizes = sizesOf(
        Array.from({ length: count }, (_, i) => (i % 3 ? landscape : portrait)),
      );
      const rows = splitPhotoRows(photos(count), sizes);
      expect(rows.flat().map((p) => p.id)).toEqual(photos(count).map((p) => p.id));
      expect(rows.every((row) => row.length >= 1 && row.length <= 4)).toBe(true);
    }
    expect(splitPhotoRows(photos(2), sizesOf([landscape, landscape]))).toHaveLength(1);
    expect(splitPhotoRows(photos(3), sizesOf([portrait, portrait, portrait]))).toHaveLength(1);
  });

  it('calcula o tamanho no papel: a foto sozinha sai maior que a dividida', () => {
    const source1 = (count: number) =>
      buildTripBook(
        source({
          steps: [step('p1')],
          photos: photos(count).map((p) => photo(p.id, { stepId: 'p1' })),
        }),
        settings(),
      );
    const alone = printedPhotoSides(source1(1), sizesOf([landscape])).get('f0')!;
    const shared = printedPhotoSides(source1(2), sizesOf([landscape, landscape])).get('f0')!;
    expect(alone).toBeGreaterThan(shared);
    expect(shared).toBeCloseTo(87, 0);
    // Em pé, o lado maior é a altura, e nunca passa do limite da linha
    expect(printedPhotoSides(source1(1), sizesOf([portrait])).get('f0')).toBeLessThanOrEqual(110);
  });
});

describe('Livro de Bordo — mapa de ruas da cidade', () => {
  const place = (id: string, lat: number, lng: number) => ({ ...meta(id), lat, lng }) as Place;
  const chapterOf = (changes: Partial<BookSource>, choices: Partial<BookSettings> = {}) =>
    buildTripBook(source({ destinations: [belgrado], ...changes }), settings(choices)).chapters[0]!;

  it('numera os lugares na ordem do capítulo e repete o número ao voltar ao mesmo lugar', () => {
    const view = planCityMap(
      chapterOf({
        steps: [
          step('hotel', { title: 'Hotel', centerLat: 44.815, centerLng: 20.46 }),
          step('forte', { startedAt: '2027-04-18T12:00:00.000+02:00' }),
          step('volta', {
            title: 'Hotel',
            centerLat: 44.8155,
            centerLng: 20.4605,
            startedAt: '2027-04-18T20:00:00.000+02:00',
          }),
        ],
        items: [
          item('museu', { status: 'done', placeId: 'm' }),
          item('sem-lugar', { status: 'done' }),
        ],
        places: [place('m', 44.8, 20.47)],
      }),
    )!;
    expect([...view.numbers]).toEqual([
      ['hotel', 1],
      ['forte', 2],
      ['volta', 1],
      ['museu', 3],
    ]);
    expect(view.pins).toHaveLength(3);
    for (const pin of view.pins) {
      expect(pin.x).toBeGreaterThan(0);
      expect(pin.x).toBeLessThan(view.width);
      expect(pin.y).toBeGreaterThan(0);
      expect(pin.y).toBeLessThan(view.height);
    }
    expect(view.center.lat).toBeCloseTo(44.81, 1);
    expect(view.center.lng).toBeCloseTo(20.46, 1);
    const [northWest, southEast] = view.corners;
    expect(northWest.lat).toBeGreaterThan(44.82);
    expect(southEast.lat).toBeLessThan(44.8);
    expect(northWest.lng).toBeLessThan(20.45);
    expect(southEast.lng).toBeGreaterThan(20.47);
  });

  it('deixa um bate-volta distante fora do mapa, sem perder a cidade', () => {
    const view = planCityMap(
      chapterOf({
        steps: [
          step('a'),
          step('b', { title: 'Praça', centerLat: 44.816 }),
          step('longe', { title: 'Novi Sad', centerLat: 45.25, centerLng: 19.85 }),
        ],
      }),
    )!;
    expect(view.numbers.has('longe')).toBe(false);
    expect(view.zoom).toBeGreaterThan(12);
  });

  it('separa os números de lugares vizinhos', () => {
    const view = planCityMap(
      chapterOf({
        steps: Array.from({ length: 12 }, (_, i) =>
          step(`v${i}`, { title: `Loja ${i}`, centerLat: 44.82 + i * 0.0003 }),
        ).concat(step('outro', { title: 'Ponte', centerLat: 44.78 })),
      }),
    )!;
    for (const a of view.pins) {
      for (const b of view.pins) {
        if (a === b) continue;
        expect(Math.hypot(a.labelX - b.labelX, a.labelY - b.labelY)).toBeGreaterThan(20);
      }
    }
  });

  it('só leva a trilha do GPS quando a pessoa pede, e a parte onde o sinal sumiu', () => {
    const trackPoints = [44.81, 44.812, 44.814, 44.9, 44.902].map((lat, i) => ({
      ...meta(`t${i}`),
      tripId: TRIP_ID,
      recordedAt: `2027-04-18T10:0${i}:00.000+02:00`,
      lat,
      lng: 20.46,
      accuracyMeters: null,
      altitudeMeters: null,
      speedMps: null,
      source: 'gps' as const,
    }));
    const steps = [step('a')];
    expect(planCityMap(chapterOf({ steps, trackPoints }))!.trail).toBe('');
    const trail = planCityMap(chapterOf({ steps, trackPoints }, { showTrail: true }))!.trail;
    expect(trail.match(/M/g)).toHaveLength(2);
  });

  it('sem nenhum lugar conhecido, não há mapa', () => {
    expect(planCityMap(chapterOf({ photos: [photo('a')] }))).toBeNull();
  });

  it('põe no livro os números do mapa, e nenhum número quando ele falta', () => {
    const book = buildTripBook(
      source({ steps: [step('a', { title: '<i>Forte</i>' })] }),
      settings(),
    );
    const view = planCityMap(book.chapters[0]!)!;
    const render = (cityMaps: Map<number, { view: typeof view; credit: string }>) =>
      renderTripBook(book, {
        text: (key) => key,
        locale: 'pt-BR',
        fontCss: '',
        photoSizes: new Map(),
        world: null,
        cityMaps,
        generatedOn: '2027-05-01',
      });
    const parts = render(new Map([[0, { view, credit: '© <OSM>' }]]));
    expect(parts).toContainEqual({ cityMapOf: 0 });
    const html = parts.filter((p) => typeof p === 'string').join('');
    expect(html).toContain('<b class="pin">1</b> &lt;i&gt;Forte');
    expect(render(new Map()).join('')).not.toContain('class="pin"');
  });
});
