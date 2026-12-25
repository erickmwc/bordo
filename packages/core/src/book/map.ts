import type { Coordinates } from '../geo/index.js';
import type { BookChapter } from './build.js';

/** Contornos dos países em TopoJSON (Natural Earth, domínio público, pelo pacote `world-atlas`). */
export interface WorldTopology {
  transform: { scale: number[]; translate: number[] };
  arcs: number[][][];
  objects: { countries: { geometries: WorldGeometry[] } };
}

interface WorldGeometry {
  type: string;
  /** Polygon: `number[][]`; MultiPolygon: `number[][][]`. Índice negativo = trecho ao contrário */
  arcs?: unknown;
}

type Point = [number, number];

export interface RouteMapStop {
  x: number;
  y: number;
  name: string;
  /** Capítulos do livro nesta cidade; mais de um quando a viagem volta a ela */
  chapters: number[];
  /** Nulo quando o nome cobriria outra cidade: resta o número, explicado na lista de capítulos */
  label: { x: number; y: number; anchor: 'start' | 'middle' | 'end' } | null;
}

export interface RouteMapLeg {
  path: string;
  /** Posições, em `stops`, de onde sai e aonde chega */
  from: number;
  to: number;
}

export interface RouteMap {
  width: number;
  height: number;
  land: string;
  visited: string;
  stops: RouteMapStop[];
  legs: RouteMapLeg[];
}

/** Medidas do desenho. Largura próxima à de um celular, para as letras continuarem legíveis lá. */
export const MAP_WIDTH = 600;
export const MAP_LABEL_SIZE = 19;
export const MAP_MARKER_RADIUS = 14;
const MIN_HEIGHT = 380;
const MAX_HEIGHT = 640;
const PADDING = 70;
/** Uma cidade só, ou cidades vizinhas, ainda precisam mostrar em que parte do mundo estão */
const MIN_SPAN_KM = 700;
/** Quanto o contorno passa da borda, para o traço do corte não aparecer */
const CLIP_MARGIN = 6;
/** Detalhe menor que isto não se vê e só pesaria no arquivo */
const MIN_DETAIL = 0.7;
const EARTH_CIRCUMFERENCE_KM = 40_075;
/** Cidade litorânea pode cair no mar no contorno simplificado; aceita terra até esta distância */
const COAST_TOLERANCE_KM = 40;

/** Mercator com o mundo de 0 a 1: preserva o formato dos países que as pessoas reconhecem. */
function project(lng: number, lat: number): Point {
  const clamped = Math.max(-85, Math.min(85, lat));
  const sin = Math.sin((clamped * Math.PI) / 180);
  return [(lng + 180) / 360, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)];
}

export function projectToWorld({ lat, lng }: Coordinates): Point {
  return project(lng, lat);
}

export function unprojectFromWorld([x, y]: Point): Coordinates {
  return {
    lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
    lng: x * 360 - 180,
  };
}

/** Uma rota Brasil–Japão pelo Pacífico não pode atravessar o mapa inteiro: gira no maior vazio. */
function startLongitude(lngs: readonly number[]): number {
  const sorted = [...lngs].sort((a, b) => a - b);
  let start = sorted[0]!;
  let widest = start + 360 - sorted.at(-1)!;
  for (let i = 1; i < sorted.length; i += 1) {
    const gap = sorted[i]! - sorted[i - 1]!;
    if (gap > widest) {
      widest = gap;
      start = sorted[i]!;
    }
  }
  return start;
}

/** Países vizinhos usam o mesmo trecho de fronteira: simplificar por trecho não abre frestas. */
function simplify(points: Point[]): Point[] {
  const kept: Point[] = [points[0]!];
  for (const point of points.slice(1, -1)) {
    const last = kept.at(-1)!;
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) >= MIN_DETAIL) kept.push(point);
  }
  kept.push(points.at(-1)!);
  return kept;
}

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Corta o contorno no retângulo do mapa, um lado por vez (Sutherland–Hodgman). */
function clipRing(ring: Point[], box: Box): Point[] {
  const sides: Array<{ inside: (p: Point) => boolean; cross: (a: Point, b: Point) => Point }> = [
    ...([0, 1] as const).flatMap((axis) =>
      [
        { limit: axis === 0 ? box.minX : box.minY, sign: 1 },
        { limit: axis === 0 ? box.maxX : box.maxY, sign: -1 },
      ].map(({ limit, sign }) => ({
        inside: (p: Point) => (p[axis] - limit) * sign >= 0,
        cross: (a: Point, b: Point): Point => {
          const t = (limit - a[axis]) / (b[axis] - a[axis]);
          const other = axis === 0 ? 1 : 0;
          const value = a[other] + (b[other] - a[other]) * t;
          return axis === 0 ? [limit, value] : [value, limit];
        },
      })),
    ),
  ];
  let output = ring;
  for (const { inside, cross } of sides) {
    const input = output;
    output = [];
    for (let i = 0; i < input.length; i += 1) {
      const current = input[i]!;
      const previous = input[(i + input.length - 1) % input.length]!;
      if (inside(current)) {
        if (!inside(previous)) output.push(cross(previous, current));
        output.push(current);
      } else if (inside(previous)) {
        output.push(cross(previous, current));
      }
    }
  }
  return output;
}

function isInsideRing([x, y]: Point, ring: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distanceToRing([x, y]: Point, ring: readonly Point[]): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [ax, ay] = ring[j]!;
    const [bx, by] = ring[i]!;
    const length = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
  }
  return best;
}

/** Ilhas sobre a linha de data (Fiji) saltam de um lado ao outro do mundo; aqui elas se juntam. */
function joinAcrossDateLine(ring: Point[], worldWidth: number, polarY: number): Point[] {
  // O contorno da Antártida dá a volta no polo de propósito
  if (ring.some(([, y]) => y > polarY)) return ring;
  let shift = 0;
  return ring.map(([x, y], i) => {
    const jump = i > 0 ? x - ring[i - 1]![0] : 0;
    if (Math.abs(jump) > worldWidth / 2) shift -= Math.sign(jump) * worldWidth;
    return [x + shift, y];
  });
}

const round = (value: number) => Number(value.toFixed(1));

function ringPath(ring: readonly Point[]): string {
  return `M${ring.map(([x, y]) => `${round(x)} ${round(y)}`).join('L')}Z`;
}

function outlineCountries(
  world: WorldTopology,
  toMap: (point: Point) => Point,
  box: Box,
  stops: readonly RouteMapStop[],
  coastTolerance: number,
): { land: string; visited: string } {
  const {
    scale: [scaleX = 1, scaleY = 1],
    translate: [translateX = 0, translateY = 0],
  } = world.transform;
  // O mundo se repete para os lados: a rota pode cruzar a linha de data
  const copies = [-1, 0, 1].map((turn) => {
    const cache = new Map<number, Point[]>();
    return (index: number): Point[] => {
      let points = cache.get(index);
      if (!points) {
        let x = 0;
        let y = 0;
        points = simplify(
          world.arcs[index]!.map(([dx = 0, dy = 0]) => {
            x += dx;
            y += dy;
            const [px, py] = project(x * scaleX + translateX, y * scaleY + translateY);
            return toMap([px + turn, py]);
          }),
        );
        cache.set(index, points);
      }
      return points;
    };
  });

  const worldWidth = toMap([1, 0])[0] - toMap([0, 0])[0];
  const polarY = toMap(project(0, -80))[1];
  const countries: Array<{ path: string; rings: Point[][][] }> = [];
  for (const geometry of world.objects.countries.geometries) {
    const polygons = (
      geometry.type === 'Polygon'
        ? [geometry.arcs]
        : geometry.type === 'MultiPolygon'
          ? geometry.arcs
          : []
    ) as number[][][];
    let path = '';
    const visible: Point[][][] = [];
    for (const arcOf of copies) {
      for (const polygon of polygons) {
        const rings = polygon
          .map((arcs) =>
            arcs.flatMap((arc, i) => {
              const points = arc < 0 ? [...arcOf(~arc)].reverse() : arcOf(arc);
              return i === 0 ? points : points.slice(1);
            }),
          )
          .map((ring) => clipRing(joinAcrossDateLine(ring, worldWidth, polarY), box))
          .filter((ring) => ring.length > 2);
        if (rings.length === 0) continue;
        visible.push(rings);
        path += rings.map(ringPath).join('');
      }
    }
    if (path) countries.push({ path, rings: visible });
  }

  const visited = new Set<string>();
  for (const stop of stops) {
    const at: Point = [stop.x, stop.y];
    const inside = countries.find((c) =>
      c.rings.some((rings) => rings.filter((ring) => isInsideRing(at, ring)).length % 2 === 1),
    );
    if (inside) {
      visited.add(inside.path);
      continue;
    }
    let nearest: { path: string; distance: number } | null = null;
    for (const country of countries) {
      const distance = Math.min(...country.rings.flat().map((ring) => distanceToRing(at, ring)));
      if (!nearest || distance < nearest.distance) nearest = { path: country.path, distance };
    }
    if (nearest && nearest.distance <= coastTolerance) visited.add(nearest.path);
  }
  return {
    land: countries.filter((c) => !visited.has(c.path)).map((c) => c.path).join(''),
    visited: [...visited].join(''),
  };
}

/** Largura do marcador, que alarga quando a cidade tem mais de um capítulo ("1·4"). */
export function markerWidth(stop: Pick<RouteMapStop, 'chapters'>): number {
  const text = stop.chapters.join('·');
  return Math.max(MAP_MARKER_RADIUS * 2, 12 + text.length * 9);
}

const overlaps = (a: Box, b: Box) =>
  a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;

/** Põe cada nome onde não cubra outra cidade nem saia do mapa, de preferência fora da rota. */
function placeLabels(stops: RouteMapStop[], routePoints: readonly Point[], height: number): void {
  const taken: Box[] = stops.map((s) => ({
    minX: s.x - markerWidth(s) / 2,
    maxX: s.x + markerWidth(s) / 2,
    minY: s.y - MAP_MARKER_RADIUS,
    maxY: s.y + MAP_MARKER_RADIUS,
  }));
  for (const stop of stops) {
    const width = stop.name.length * MAP_LABEL_SIZE * 0.58;
    const side = markerWidth(stop) / 2 + 6;
    const vertical = MAP_MARKER_RADIUS + 4;
    const half = MAP_LABEL_SIZE * 0.6;
    const options = [
      { x: stop.x + side, y: stop.y, anchor: 'start' as const, left: stop.x + side },
      { x: stop.x - side, y: stop.y, anchor: 'end' as const, left: stop.x - side - width },
      { x: stop.x, y: stop.y + vertical + half, anchor: 'middle' as const, left: stop.x - width / 2 },
      { x: stop.x, y: stop.y - vertical - half, anchor: 'middle' as const, left: stop.x - width / 2 },
    ];
    let best: { option: (typeof options)[number]; box: Box; covered: number } | null = null;
    for (const option of options) {
      const box = {
        minX: option.left,
        maxX: option.left + width,
        minY: option.y - half,
        maxY: option.y + half,
      };
      const fits =
        box.minX >= 4 && box.maxX <= MAP_WIDTH - 4 && box.minY >= 4 && box.maxY <= height - 4;
      if (!fits || taken.some((other) => overlaps(box, other))) continue;
      const covered = routePoints.filter(
        ([x, y]) => x > box.minX && x < box.maxX && y > box.minY && y < box.maxY,
      ).length;
      if (!best || covered < best.covered) best = { option, box, covered };
    }
    if (!best) continue;
    taken.push(best.box);
    const { x, y, anchor } = best.option;
    // A linha de base fica um pouco abaixo do meio das letras
    stop.label = { x: round(x), y: round(y + MAP_LABEL_SIZE * 0.35), anchor };
  }
}

/** Mapa da rota entre as cidades do livro. Nulo quando nenhum capítulo tem lugar no mundo. */
export function buildRouteMap(
  chapters: readonly BookChapter[],
  world: WorldTopology,
): RouteMap | null {
  const located = chapters
    .map((chapter, i) => ({ number: i + 1, name: chapter.cityName, at: chapter.location }))
    .filter((c): c is { number: number; name: string; at: Coordinates } => Boolean(c.name && c.at));
  if (located.length === 0) return null;

  const start = startLongitude(located.map((c) => c.at.lng));
  const projected = located.map((c) =>
    project(c.at.lng < start ? c.at.lng + 360 : c.at.lng, c.at.lat),
  );
  const xs = projected.map((p) => p[0]);
  const ys = projected.map((p) => p[1]);
  const centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const centerY = (Math.min(...ys) + Math.max(...ys)) / 2;
  const centerLat = located.reduce((sum, c) => sum + c.at.lat, 0) / located.length;
  const unitsPerKm =
    1 / (EARTH_CIRCUMFERENCE_KM * Math.max(0.1, Math.cos((centerLat * Math.PI) / 180)));
  const spanX = Math.max(Math.max(...xs) - Math.min(...xs), 1e-9);
  const spanY = Math.max(Math.max(...ys) - Math.min(...ys), 1e-9);

  const scale = Math.min(
    (MAP_WIDTH - 2 * PADDING) / spanX,
    (MAX_HEIGHT - 2 * PADDING) / spanY,
    MAP_WIDTH / (MIN_SPAN_KM * unitsPerKm),
  );
  const height = Math.round(
    Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, spanY * scale + 2 * PADDING)),
  );
  const toMap = ([x, y]: Point): Point => [
    (x - centerX) * scale + MAP_WIDTH / 2,
    (y - centerY) * scale + height / 2,
  ];

  const stops: RouteMapStop[] = [];
  const visits = located.map((chapter, i) => {
    const [x, y] = toMap(projected[i]!);
    let index = stops.findIndex((s) => s.name === chapter.name && Math.hypot(s.x - x, s.y - y) < 4);
    if (index < 0) {
      index = stops.length;
      stops.push({ x: round(x), y: round(y), name: chapter.name, chapters: [], label: null });
    }
    stops[index]!.chapters.push(chapter.number);
    return index;
  });

  const legs: RouteMapLeg[] = [];
  const routePoints: Point[] = [];
  for (let i = 1; i < visits.length; i += 1) {
    const from = visits[i - 1]!;
    const to = visits[i]!;
    if (from === to) continue;
    const a = stops[from]!;
    const b = stops[to]!;
    // Curva leve, sempre para o mesmo lado: ida e volta não ficam uma em cima da outra
    const cx = (a.x + b.x) / 2 + (b.y - a.y) * 0.14;
    const cy = (a.y + b.y) / 2 - (b.x - a.x) * 0.14;
    legs.push({ path: `M${a.x} ${a.y}Q${round(cx)} ${round(cy)} ${b.x} ${b.y}`, from, to });
    for (let t = 0; t <= 1; t += 0.05) {
      const u = 1 - t;
      routePoints.push([
        u * u * a.x + 2 * u * t * cx + t * t * b.x,
        u * u * a.y + 2 * u * t * cy + t * t * b.y,
      ]);
    }
  }
  placeLabels(stops, routePoints, height);

  const box = {
    minX: -CLIP_MARGIN,
    minY: -CLIP_MARGIN,
    maxX: MAP_WIDTH + CLIP_MARGIN,
    maxY: height + CLIP_MARGIN,
  };
  return {
    width: MAP_WIDTH,
    height,
    ...outlineCountries(world, toMap, box, stops, COAST_TOLERANCE_KM * unitsPerKm * scale),
    stops,
    legs,
  };
}
