import type { BookDay, BookPhoto, TripBook } from './build.js';

/** Folha A4 (210 mm) menos as margens laterais da impressão (ver `@page` em `styles.ts`). */
export const PRINT_CONTENT_WIDTH_MM = 178;
/** Limite para uma foto sozinha: deixa lugar para o texto dela na mesma página */
export const PRINT_ROW_MAX_HEIGHT_MM = 110;
export const PRINT_ROW_GAP_MM = 4;
/** Altura em que uma foto se vê bem sem gastar papel demais */
const IDEAL_ROW_HEIGHT_MM = 85;
const MAX_PHOTOS_PER_ROW = 4;
/** Sem a medida da foto, supõe a proporção mais comum das câmeras */
const DEFAULT_SIZE = { width: 4, height: 3 };

export type PhotoSizes = ReadonlyMap<string, { width: number; height: number }>;

export function photoRatio(id: string, sizes: PhotoSizes): number {
  const { width, height } = sizes.get(id) ?? DEFAULT_SIZE;
  return width / height;
}

function rowHeight(ratios: readonly number[]): number {
  const free = PRINT_CONTENT_WIDTH_MM - PRINT_ROW_GAP_MM * (ratios.length - 1);
  return Math.min(PRINT_ROW_MAX_HEIGHT_MM, free / ratios.reduce((sum, r) => sum + r, 0));
}

/**
 * Reparte as fotos em linhas de mesma altura, sem mudar a ordem. No papel, a linha inteira vai
 * para a página seguinte quando não cabe: é o que impede uma foto cortada ao meio.
 */
export function splitPhotoRows(photos: readonly BookPhoto[], sizes: PhotoSizes): BookPhoto[][] {
  const ratios = photos.map((p) => photoRatio(p.id, sizes));
  // best[i] = melhor divisão das primeiras i fotos; o custo é o quanto cada linha foge do ideal
  const best = [{ cost: 0, start: 0 }];
  for (let end = 1; end <= photos.length; end += 1) {
    let choice = { cost: Infinity, start: end - 1 };
    for (let start = Math.max(0, end - MAX_PHOTOS_PER_ROW); start < end; start += 1) {
      const height = rowHeight(ratios.slice(start, end));
      const cost = best[start]!.cost + Math.log(height / IDEAL_ROW_HEIGHT_MM) ** 2;
      if (cost < choice.cost) choice = { cost, start };
    }
    best.push(choice);
  }
  const rows: BookPhoto[][] = [];
  for (let end = photos.length; end > 0; end = best[end]!.start) {
    rows.unshift(photos.slice(best[end]!.start, end));
  }
  return rows;
}

const photoGroups = (day: BookDay) => [...day.steps.map((s) => s.photos), day.photos];

/** Lado maior de cada foto no papel, em milímetros: com ele cada uma vai só com o que se imprime. */
export function printedPhotoSides(book: TripBook, sizes: PhotoSizes): Map<string, number> {
  const sides = new Map<string, number>();
  for (const group of book.chapters.flatMap((c) => c.days).flatMap(photoGroups)) {
    for (const row of splitPhotoRows(group, sizes)) {
      const ratios = row.map((p) => photoRatio(p.id, sizes));
      const height = rowHeight(ratios);
      row.forEach((photo, i) => sides.set(photo.id, height * Math.max(1, ratios[i]!)));
    }
  }
  return sides;
}
