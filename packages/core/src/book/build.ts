import { z } from 'zod';
import { haversineKm, type Coordinates } from '../geo/index.js';
import { getTripDates } from '../health/index.js';
import { compareInstants, getLocalDateFromIso, getLocalTimeFromIso } from '../intl/time.js';
import { DateStringSchema } from '../schemas/common.js';
import type {
  DayNote,
  Destination,
  ItineraryItem,
  Place,
  TrackPoint,
  Trip,
  TripPhoto,
  TripStep,
} from '../schemas/entities.js';

/** Escolhas do viajante para o livro, guardadas por viagem neste aparelho. */
const BookSettingsSchema = z.object({
  /** Vazio = título da viagem */
  title: z.string().catch(''),
  dedication: z.string().catch(''),
  /** Nulo = primeira foto do livro */
  coverPhotoId: z.string().nullable().catch(null),
  excludedDates: z.array(DateStringSchema).catch([]),
  excludedPhotoIds: z.array(z.string()).catch([]),
  /** Dias que entram sem a nota: muitas são lembretes do planejamento, não diário */
  hiddenNoteDates: z.array(DateStringSchema).catch([]),
  /** Mapa de ruas com os lugares de cada cidade */
  cityMaps: z.boolean().catch(true),
  /** Caminho do GPS no mapa de ruas. Só entra se a pessoa pedir: mostra cada rua por onde passou */
  showTrail: z.boolean().catch(false),
});
export type BookSettings = z.infer<typeof BookSettingsSchema>;

export const DEFAULT_BOOK_SETTINGS: BookSettings = BookSettingsSchema.parse({});

export function parseBookSettings(raw: string | null | undefined): BookSettings {
  if (!raw) return DEFAULT_BOOK_SETTINGS;
  try {
    const parsed = BookSettingsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_BOOK_SETTINGS;
  } catch {
    return DEFAULT_BOOK_SETTINGS;
  }
}

export interface BookSource {
  trip: Trip;
  destinations: readonly Destination[];
  dayNotes: readonly DayNote[];
  steps: readonly TripStep[];
  /** Só as fotos cujo arquivo está neste aparelho */
  photos: readonly TripPhoto[];
  items: readonly ItineraryItem[];
  /** Lugares do roteiro, para marcar no mapa as paradas feitas */
  places: readonly Place[];
  trackPoints: readonly TrackPoint[];
  /** YYYY-MM-DD no relógio do aparelho */
  today: string;
}

export interface BookPhoto {
  id: string;
  caption: string;
  time: string;
}

export interface BookStep {
  id: string;
  title: string;
  note: string;
  startTime: string;
  endTime: string;
  location: Coordinates;
  photos: BookPhoto[];
}

export interface BookStop {
  id: string;
  title: string;
  location: Coordinates | null;
}

export interface BookDay {
  date: string;
  /** 1 = primeiro dia da viagem; nulo para a véspera ou o dia seguinte */
  dayNumber: number | null;
  destination: Destination | null;
  title: string;
  note: string;
  steps: BookStep[];
  /** Paradas marcadas como feitas que nenhum passo registrou */
  stops: BookStop[];
  /** Fotos do dia sem passo */
  photos: BookPhoto[];
}

export interface BookChapter {
  /** Nulo quando o dia não cai em nenhuma cidade da viagem */
  cityName: string | null;
  countryCode: string | null;
  /** Centro da cidade, para o mapa da rota */
  location: Coordinates | null;
  /** Trechos do GPS nestes dias; vazio quando o viajante não pediu a trilha */
  trail: Coordinates[][];
  days: BookDay[];
}

export interface TripBook {
  title: string;
  dedication: string;
  startDate: string;
  endDate: string;
  coverPhotoId: string | null;
  chapters: BookChapter[];
  stats: {
    days: number;
    cities: number;
    countries: number;
    steps: number;
    photos: number;
    distanceKm: number;
  };
}

/** O rastreio grava a cada 50 m: um salto maior que isto é voo ou GPS desligado, não caminho. */
const MAX_RECORDED_JUMP_KM = 5;
const VISITED_TYPES = new Set(['visit', 'meal', 'activity']);

const isActive = (row: { deletedAt: string | null }) => !row.deletedAt;

function shiftDate(date: string, days: number): string {
  const shifted = new Date(`${date}T12:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

function groupBy<T>(rows: readonly T[], keyOf: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

function toBookPhoto(photo: TripPhoto): BookPhoto {
  return {
    id: photo.id,
    caption: photo.caption.trim(),
    time: getLocalTimeFromIso(photo.takenAt),
  };
}

/** No dia da mudança valem duas cidades: fica a mais perto do que foi registrado, ou a de chegada. */
function destinationForDay(
  date: string,
  destinations: readonly Destination[],
  seenAt: Coordinates | null,
): Destination | null {
  const matching = destinations.filter((d) => date >= d.arrivalDate && date <= d.departureDate);
  if (matching.length < 2 || !seenAt) return matching.at(-1) ?? null;
  return matching.reduce((best, d) =>
    haversineKm(d, seenAt) < haversineKm(best, seenAt) ? d : best,
  );
}

/**
 * Tudo o que foi vivido, dia a dia, antes das escolhas do viajante. O que só foi planejado não
 * entra: um dia aparece se tem passo, foto, parada feita ou, se já passou, nota.
 */
export function collectBookDays(source: BookSource): BookDay[] {
  const { trip, today } = source;
  const tripDates = getTripDates(trip.startDate, trip.endDate);
  // A véspera e o dia seguinte cobrem voos noturnos; fora disso a data da câmera está errada
  const firstDate = shiftDate(trip.startDate, -1);
  const lastDate = shiftDate(trip.endDate, 1);

  const destinations = source.destinations
    .filter(isActive)
    .sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate) || (a.orderKey < b.orderKey ? -1 : 1));
  const steps = source.steps.filter(isActive);
  const stepById = new Map(steps.map((s) => [s.id, s]));
  const photos = source.photos
    .filter(isActive)
    .sort((a, b) => compareInstants(a.takenAt, b.takenAt));
  const photosByStep = groupBy(
    photos.filter((p) => p.stepId && stepById.has(p.stepId)),
    (p) => p.stepId!,
  );
  const loosePhotosByDate = groupBy(
    photos.filter((p) => !p.stepId || !stepById.has(p.stepId)),
    (p) => getLocalDateFromIso(p.takenAt),
  );
  const stepsByDate = groupBy(steps, (s) => s.date);
  const doneByDate = groupBy(
    source.items.filter(
      (i) => isActive(i) && i.date && i.status === 'done' && VISITED_TYPES.has(i.type),
    ),
    (i) => i.date!,
  );
  const placeById = new Map(source.places.map((p) => [p.id, p]));
  const notesByDate = groupBy(source.dayNotes.filter(isActive), (n) => n.date);

  const dates = new Set([
    ...stepsByDate.keys(),
    ...loosePhotosByDate.keys(),
    ...doneByDate.keys(),
    ...[...notesByDate.keys()].filter((date) => date <= today),
  ]);

  const days: BookDay[] = [];
  for (const date of [...dates].sort()) {
    if (date < firstDate || date > lastDate) continue;
    const daySteps = (stepsByDate.get(date) ?? []).sort((a, b) =>
      compareInstants(a.startedAt, b.startedAt),
    );
    const loosePhotos = loosePhotosByDate.get(date) ?? [];
    const recordedItems = new Set(daySteps.map((s) => s.itineraryItemId).filter(Boolean));
    const recordedPlaces = new Set(daySteps.map((s) => s.placeId).filter(Boolean));
    const stops = (doneByDate.get(date) ?? [])
      .filter((i) => !recordedItems.has(i.id) && !(i.placeId && recordedPlaces.has(i.placeId)))
      .sort((a, b) => (a.orderKey < b.orderKey ? -1 : 1))
      .map((i) => {
        const place = i.placeId ? placeById.get(i.placeId) : undefined;
        return {
          id: i.id,
          title: i.title,
          location: place ? { lat: place.lat, lng: place.lng } : null,
        };
      });
    const notes = notesByDate.get(date) ?? [];
    const title = notes.map((n) => n.title?.trim()).find(Boolean) ?? '';
    const note = notes
      .map((n) => n.note.trim())
      .filter(Boolean)
      .join('\n\n');
    if (daySteps.length + loosePhotos.length + stops.length === 0 && !title && !note) continue;

    const firstStep = daySteps[0];
    const placedPhoto = loosePhotos.find((p) => p.lat !== null && p.lng !== null);
    const seenAt = firstStep
      ? { lat: firstStep.centerLat, lng: firstStep.centerLng }
      : placedPhoto
        ? { lat: placedPhoto.lat!, lng: placedPhoto.lng! }
        : null;
    const dayIndex = tripDates.indexOf(date);

    days.push({
      date,
      dayNumber: dayIndex >= 0 ? dayIndex + 1 : null,
      destination: destinationForDay(date, destinations, seenAt),
      title,
      note,
      steps: daySteps.map((s) => ({
        id: s.id,
        title: s.title,
        note: s.note.trim(),
        startTime: getLocalTimeFromIso(s.startedAt),
        endTime: getLocalTimeFromIso(s.endedAt),
        location: { lat: s.centerLat, lng: s.centerLng },
        photos: (photosByStep.get(s.id) ?? []).map(toBookPhoto),
      })),
      stops,
      photos: loosePhotos.map(toBookPhoto),
    });
  }
  return days;
}

export function photosOfBookDay(day: BookDay): BookPhoto[] {
  return [...day.steps.flatMap((s) => s.photos), ...day.photos];
}

/** Caminho gravado nestes dias, partido onde o GPS ficou desligado ou houve voo. */
function recordedTrail(
  trackPoints: readonly TrackPoint[],
  dates: ReadonlySet<string>,
  includeSimulated: boolean,
): Coordinates[][] {
  const points = trackPoints
    .filter(
      (p) =>
        isActive(p) &&
        (includeSimulated || p.source !== 'simulated') &&
        dates.has(getLocalDateFromIso(p.recordedAt)),
    )
    .sort((a, b) => compareInstants(a.recordedAt, b.recordedAt));
  const segments: Coordinates[][] = [];
  for (const { lat, lng } of points) {
    const segment = segments.at(-1);
    const point = { lat, lng };
    if (segment && haversineKm(segment.at(-1)!, point) <= MAX_RECORDED_JUMP_KM) segment.push(point);
    else segments.push([point]);
  }
  return segments;
}

function trailLengthKm(segments: readonly Coordinates[][]): number {
  return segments
    .flatMap((points) => points.slice(1).map((point, i) => haversineKm(points[i]!, point)))
    .reduce((sum, km) => sum + km, 0);
}

/** Monta o livro com as escolhas do viajante. Os números contam só o que ficou nele. */
export function buildTripBook(source: BookSource, settings: BookSettings): TripBook {
  const excludedDates = new Set(settings.excludedDates);
  const excludedPhotos = new Set(settings.excludedPhotoIds);
  const hiddenNotes = new Set(settings.hiddenNoteDates);
  const keep = (photos: BookPhoto[]) => photos.filter((p) => !excludedPhotos.has(p.id));

  const days = collectBookDays(source)
    .filter((day) => !excludedDates.has(day.date))
    .map((day) => ({
      ...day,
      title: hiddenNotes.has(day.date) ? '' : day.title,
      note: hiddenNotes.has(day.date) ? '' : day.note,
      steps: day.steps.map((s) => ({ ...s, photos: keep(s.photos) })),
      photos: keep(day.photos),
    }))
    // Um dia só de fotos ou só de nota pode ter ficado vazio
    .filter((day) => day.title || day.note || day.steps.length + day.stops.length + day.photos.length);

  const chapters: BookChapter[] = [];
  let openChapterId: string | null | undefined;
  for (const day of days) {
    const id = day.destination?.id ?? null;
    if (id !== openChapterId || chapters.length === 0) {
      chapters.push({
        cityName: day.destination?.name ?? null,
        countryCode: day.destination?.countryCode ?? null,
        location: day.destination ? { lat: day.destination.lat, lng: day.destination.lng } : null,
        trail: [],
        days: [],
      });
      openChapterId = id;
    }
    chapters.at(-1)!.days.push(day);
  }

  const trailOf = (dates: readonly BookDay[]) =>
    recordedTrail(source.trackPoints, new Set(dates.map((d) => d.date)), source.trip.isDemo);
  if (settings.showTrail) {
    for (const chapter of chapters) chapter.trail = trailOf(chapter.days);
  }

  const photoIds = days.flatMap(photosOfBookDay).map((p) => p.id);
  const cities = new Set<string>();
  const countries = new Set<string>();
  for (const chapter of chapters) {
    if (!chapter.cityName) continue;
    cities.add(`${chapter.countryCode}:${chapter.cityName}`);
    countries.add(chapter.countryCode!);
  }

  return {
    title: settings.title.trim() || source.trip.title,
    dedication: settings.dedication.trim(),
    startDate: source.trip.startDate,
    endDate: source.trip.endDate,
    coverPhotoId:
      settings.coverPhotoId && photoIds.includes(settings.coverPhotoId)
        ? settings.coverPhotoId
        : (photoIds[0] ?? null),
    chapters,
    stats: {
      days: days.length,
      cities: cities.size,
      countries: countries.size,
      steps: days.reduce((sum, day) => sum + day.steps.length + day.stops.length, 0),
      photos: photoIds.length,
      distanceKm: trailLengthKm(trailOf(days)),
    },
  };
}
