import frauncesLatin from '@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2?url';
import frauncesLatinExt from '@fontsource-variable/fraunces/files/fraunces-latin-ext-wght-normal.woff2?url';
import interLatin from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';
import interLatinExt from '@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url';
import {
  APP_CONFIG,
  buildTripBook,
  getTodayLocalDate,
  photosOfBookDay,
  planCityMap,
  printedPhotoSides,
  renderTripBook,
  type BookSettings,
  type BookSource,
  type BookText,
  type CityMapView,
  type WorldTopology,
} from '@bordo/core';
import { db } from '@/db/database';
import { blobToBase64 } from '@/storage/saveFile';
import {
  BOOK_PHOTO_MAX_SIDE,
  measurePhoto,
  PRINT_COVER_MAX_SIDE,
  PRINT_DPI,
  shrinkPhoto,
} from './bookPhotos';
import { renderStreetMap } from './streetMap';

const LATIN_RANGE =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122';
/** Letras de tcheco, polonês, húngaro e sérvio (ř, ł, ő, č…) */
const LATIN_EXT_RANGE = 'U+0100-0130,U+0132-0151,U+0154-02BA,U+1E00-1EFF,U+20A0-20AB,U+20AD-20C0';

const BOOK_FONTS = [
  { family: 'Bordo Serif', url: frauncesLatin, range: LATIN_RANGE },
  { family: 'Bordo Serif', url: frauncesLatinExt, range: LATIN_EXT_RANGE },
  { family: 'Bordo Sans', url: interLatin, range: LATIN_RANGE },
  { family: 'Bordo Sans', url: interLatinExt, range: LATIN_EXT_RANGE },
];

/** As letras já vêm guardadas com o app. Se faltarem, o livro usa as do aparelho de quem lê. */
async function loadFontCss(): Promise<string> {
  const faces = await Promise.all(
    BOOK_FONTS.map(async ({ family, url, range }) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return '';
        const data = await blobToBase64(await res.blob());
        return `@font-face{font-family:'${family}';font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,${data}) format('woff2');unicode-range:${range}}`;
      } catch {
        return '';
      }
    }),
  );
  return faces.join('\n');
}

/** Vem como texto: tipar um JSON deste tamanho deixaria a compilação lenta. */
async function loadWorld(): Promise<WorldTopology | null> {
  try {
    const { default: raw } = await import('world-atlas/countries-50m.json?raw');
    return JSON.parse(raw) as WorldTopology;
  } catch {
    return null;
  }
}

export function bookFileName(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
    .replace(/-$/, '');
  return slug ? `livro-de-bordo-${slug}.html` : 'livro-de-bordo.html';
}

/** `screen` é o arquivo para guardar; `print` leva as fotos no tamanho em que vão para o papel. */
export type BookFormat = 'screen' | 'print';

/** Pontos por pixel do mapa de ruas: nítido na tela do celular e no papel (300 dpi). */
const MAP_PIXEL_RATIO = { screen: 2, print: 3.5 };

export interface BookFile {
  format: BookFormat;
  blob: Blob;
  fileName: string;
  /** Fotos que este navegador não conseguiu abrir e ficaram de fora */
  unreadablePhotos: string[];
  /** Os contornos dos países ainda não estavam neste aparelho */
  mapMissing: boolean;
  /** Cidades sem mapa de ruas, por falta de internet e de mapa baixado */
  citiesWithoutMap: string[];
}

/**
 * Monta o arquivo único do livro no próprio aparelho. Uma foto por vez: abrir todas juntas
 * derrubaria o app em celulares simples.
 */
export async function createBookFile(params: {
  source: BookSource;
  settings: BookSettings;
  format: BookFormat;
  text: BookText;
  signal: AbortSignal;
  onProgress: (done: number, total: number) => void;
}): Promise<BookFile> {
  const { source, settings, format, text, signal, onProgress } = params;
  const photoById = new Map(source.photos.map((p) => [p.id, p]));
  const draft = buildTripBook(source, settings);
  const wanted = draft.chapters.flatMap((c) => c.days).flatMap(photosOfBookDay);
  const originalOf = async (id: string): Promise<Blob> => {
    const entry = await db.file_blobs.get(photoById.get(id)!.blobId);
    signal.throwIfAborted();
    if (!entry) throw new Error('Arquivo da foto não encontrado');
    return entry.data;
  };
  // Dentro de um Blob, o texto pode sair da memória e ir para o disco
  const encode = async (photo: Blob) =>
    new Blob(['data:image/jpeg;base64,', await blobToBase64(photo)]);

  const encoded = new Map<string, Blob>();
  const photoSizes = new Map<string, { width: number; height: number }>();
  const unreadable = new Set<string>();
  onProgress(0, wanted.length);
  if (format === 'print') {
    // O tamanho no papel depende das fotos vizinhas: é preciso medir todas antes de reduzir
    for (const { id } of wanted) {
      try {
        photoSizes.set(id, await measurePhoto(await originalOf(id)));
      } catch {
        signal.throwIfAborted();
        unreadable.add(id);
      }
    }
  }
  const withoutUnreadable = () =>
    buildTripBook(
      { ...source, photos: source.photos.filter((p) => !unreadable.has(p.id)) },
      settings,
    );
  const printedSides =
    format === 'print' ? printedPhotoSides(withoutUnreadable(), photoSizes) : null;
  for (const [index, { id }] of wanted.entries()) {
    onProgress(index, wanted.length);
    if (unreadable.has(id)) continue;
    try {
      const maxSide = printedSides
        ? Math.ceil((printedSides.get(id)! / 25.4) * PRINT_DPI)
        : BOOK_PHOTO_MAX_SIDE;
      const { blob, width, height } = await shrinkPhoto(await originalOf(id), maxSide);
      photoSizes.set(id, { width, height });
      encoded.set(id, await encode(blob));
    } catch {
      unreadable.add(id);
    }
    signal.throwIfAborted();
  }
  onProgress(wanted.length, wanted.length);

  // Refeito sem as fotos que não abriram, para a capa e os números continuarem certos
  const book = withoutUnreadable();
  const cover =
    format === 'print' && book.coverPhotoId
      ? await encode(
          (await shrinkPhoto(await originalOf(book.coverPhotoId), PRINT_COVER_MAX_SIDE)).blob,
        )
      : null;
  const cityMaps = new Map<number, { view: CityMapView; credit: string; image: Blob }>();
  const citiesWithoutMap = new Set<string>();
  if (settings.cityMaps) {
    for (const [index, chapter] of book.chapters.entries()) {
      const view = planCityMap(chapter);
      if (!view) continue;
      const map = await renderStreetMap(view, MAP_PIXEL_RATIO[format], signal);
      if (map) cityMaps.set(index, { view, credit: map.credit, image: await encode(map.blob) });
      else citiesWithoutMap.add(chapter.cityName ?? text('onTheRoad'));
    }
  }

  const world = await loadWorld();
  const parts = renderTripBook(book, {
    text,
    locale: APP_CONFIG.defaultLocale,
    fontCss: await loadFontCss(),
    photoSizes,
    world,
    cityMaps,
    generatedOn: getTodayLocalDate(),
  });
  signal.throwIfAborted();

  return {
    format,
    blob: new Blob(
      parts.map((part) => {
        if (typeof part === 'string') return part;
        if ('cityMapOf' in part) return cityMaps.get(part.cityMapOf)!.image;
        return part.cover && cover ? cover : encoded.get(part.photoId)!;
      }),
      { type: 'text/html;charset=utf-8' },
    ),
    fileName: bookFileName(book.title),
    unreadablePhotos: [...unreadable].map((id) => photoById.get(id)!.fileName),
    mapMissing: !world,
    citiesWithoutMap: [...citiesWithoutMap],
  };
}
