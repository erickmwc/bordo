import { describe, expect, it } from 'vitest';
import {
  buildTripBook,
  collectBookDays,
  createSyncMetadata,
  DEFAULT_BOOK_SETTINGS,
  parseBookSettings,
  renderTripBook,
  type BookSettings,
  type BookSource,
  type DayNote,
  type Destination,
  type ItineraryItem,
  type TrackPoint,
  type Trip,
  type TripPhoto,
  type TripStep,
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
  trackPoints: [],
  today: '2027-05-30',
  ...changes,
});

const settings = (changes: Partial<BookSettings> = {}): BookSettings => ({
  ...DEFAULT_BOOK_SETTINGS,
  ...changes,
});

function renderAsText(book: ReturnType<typeof buildTripBook>): string {
  return renderTripBook(book, {
    text: (key, params) => `${key}${params ? JSON.stringify(params) : ''}`,
    locale: 'pt-BR',
    fontCss: '',
    photoSizes: new Map(),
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
    expect(days[1]).toMatchObject({ dayNumber: 2, stops: ['Museu'] });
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
    expect(day!.stops).toEqual(['Café']);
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
