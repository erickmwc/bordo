import { haversineKm, type Coordinates } from '../geo/index.js';
import type { BookChapter } from './build.js';
import { MAP_WIDTH, projectToWorld, unprojectFromWorld } from './map.js';

export interface CityMapPin {
  number: number;
  /** Onde o lugar fica */
  x: number;
  y: number;
  /** Onde o número foi desenhado, afastado dos vizinhos para dar para ler */
  labelX: number;
  labelY: number;
}

/** Enquadramento de uma cidade: o app desenha as ruas com ele, e o livro põe os números por cima. */
export interface CityMapView {
  center: Coordinates;
  /** Zoom do MapLibre, em que o mundo mede 512 px no nível 0 */
  zoom: number;
  width: number;
  height: number;
  pins: CityMapPin[];
  trail: string;
  /** Número de cada passo e parada do capítulo que aparece no mapa */
  numbers: ReadonlyMap<string, number>;
  /** Lugares marcados, e os cantos da imagem, para escolher um mapa que cubra a área */
  places: Coordinates[];
  corners: [Coordinates, Coordinates];
}

export const CITY_MAP_HEIGHT = 400;
export const CITY_PIN_RADIUS = 14;
const PADDING = 44;
const TILE_SIZE = 512;
/** Mais perto que isto, faltam referências para reconhecer onde é */
const MAX_ZOOM = 15;
/** Um bate-volta longe faria a cidade virar um ponto: fica só no texto */
const CITY_RADIUS_KM = 15;
/** O GPS nunca marca o mesmo hotel duas vezes no mesmo metro */
const SAME_PLACE_KM = 0.15;
const SAME_SPOT_KM = 0.025;
/** Trechos menores que isto não se veem e só pesariam no arquivo */
const MIN_TRAIL_DETAIL = 1.5;

const round = (value: number) => Number(value.toFixed(1));

function median(values: readonly number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
}

/** Afasta números que ficariam um em cima do outro, sem sair do mapa. */
function spreadPins(pins: CityMapPin[]): void {
  const gap = CITY_PIN_RADIUS * 2 + 2;
  const edge = CITY_PIN_RADIUS + 3;
  for (let round = 0; round < 80; round += 1) {
    let moved = false;
    for (let i = 0; i < pins.length; i += 1) {
      for (let j = i + 1; j < pins.length; j += 1) {
        const a = pins[i]!;
        const b = pins[j]!;
        const dx = b.labelX - a.labelX;
        const dy = b.labelY - a.labelY;
        const distance = Math.hypot(dx, dy);
        if (distance >= gap - 0.1) continue;
        moved = true;
        // No mesmo ponto não há direção: cada número sai para um lado diferente
        const angle = distance > 0.01 ? Math.atan2(dy, dx) : j * 2.4;
        const push = (gap - distance) / 2;
        a.labelX -= Math.cos(angle) * push;
        a.labelY -= Math.sin(angle) * push;
        b.labelX += Math.cos(angle) * push;
        b.labelY += Math.sin(angle) * push;
      }
    }
    for (const pin of pins) {
      pin.labelX = Math.min(MAP_WIDTH - edge, Math.max(edge, pin.labelX));
      pin.labelY = Math.min(CITY_MAP_HEIGHT - edge, Math.max(edge, pin.labelY));
    }
    if (!moved) return;
  }
}

/** Nulo quando o capítulo não tem nenhum lugar com posição conhecida. */
export function planCityMap(chapter: BookChapter): CityMapView | null {
  const located = chapter.days.flatMap((day) =>
    [...day.steps, ...day.stops].flatMap(({ id, title, location }) =>
      location ? [{ id, title, location }] : [],
    ),
  );
  if (located.length === 0) return null;

  const heart = {
    lat: median(located.map((p) => p.location.lat)),
    lng: median(located.map((p) => p.location.lng)),
  };
  const isNearby = (point: Coordinates) => haversineKm(point, heart) <= CITY_RADIUS_KM;

  const numbers = new Map<string, number>();
  const places: Array<{ title: string; location: Coordinates }> = [];
  for (const { id, title, location } of located) {
    if (!isNearby(location)) continue;
    let index = places.findIndex(
      (p) =>
        haversineKm(p.location, location) <= (p.title === title ? SAME_PLACE_KM : SAME_SPOT_KM),
    );
    if (index < 0) index = places.push({ title, location }) - 1;
    numbers.set(id, index + 1);
  }

  const trail = chapter.trail.map((segment) => segment.filter(isNearby));
  const framed = [...places.map((p) => p.location), ...trail.flat()].map(projectToWorld);
  let [minX, minY] = framed[0]!;
  let [maxX, maxY] = framed[0]!;
  for (const [x, y] of framed) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const zoom = Math.min(
    MAX_ZOOM,
    Math.log2((MAP_WIDTH - 2 * PADDING) / Math.max(maxX - minX, 1e-12) / TILE_SIZE),
    Math.log2((CITY_MAP_HEIGHT - 2 * PADDING) / Math.max(maxY - minY, 1e-12) / TILE_SIZE),
  );
  const scale = TILE_SIZE * 2 ** zoom;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const toMap = (point: Coordinates) => {
    const [x, y] = projectToWorld(point);
    return {
      x: (x - centerX) * scale + MAP_WIDTH / 2,
      y: (y - centerY) * scale + CITY_MAP_HEIGHT / 2,
    };
  };

  const pins = places.map(({ location }, i) => {
    const { x, y } = toMap(location);
    return { number: i + 1, x, y, labelX: x, labelY: y };
  });
  spreadPins(pins);

  const trailPath = trail
    .map((segment) => {
      const kept: Array<{ x: number; y: number }> = [];
      segment.map(toMap).forEach((point, i, all) => {
        const last = kept.at(-1);
        const isEnd = i === all.length - 1;
        if (!last || isEnd || Math.hypot(point.x - last.x, point.y - last.y) >= MIN_TRAIL_DETAIL) {
          kept.push(point);
        }
      });
      return kept.length > 1 ? `M${kept.map((p) => `${round(p.x)} ${round(p.y)}`).join('L')}` : '';
    })
    .join('');

  return {
    center: unprojectFromWorld([centerX, centerY]),
    zoom,
    width: MAP_WIDTH,
    height: CITY_MAP_HEIGHT,
    pins: pins.map((pin) => ({
      number: pin.number,
      x: round(pin.x),
      y: round(pin.y),
      labelX: round(pin.labelX),
      labelY: round(pin.labelY),
    })),
    trail: trailPath,
    numbers,
    places: places.map((p) => p.location),
    corners: [
      unprojectFromWorld([
        centerX - MAP_WIDTH / 2 / scale,
        centerY - CITY_MAP_HEIGHT / 2 / scale,
      ]),
      unprojectFromWorld([
        centerX + MAP_WIDTH / 2 / scale,
        centerY + CITY_MAP_HEIGHT / 2 / scale,
      ]),
    ],
  };
}
