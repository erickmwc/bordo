import type { WorldTopology } from '@bordo/core';

type Position = [lng: number, lat: number];

export interface CountryShape {
  type: 'Feature';
  id: number;
  properties: { id: number };
  geometry: { type: 'MultiPolygon'; coordinates: Position[][][] };
}

export interface CountryShapes {
  type: 'FeatureCollection';
  features: CountryShape[];
}

/** Parte do anel a oeste (ou a leste) de um meridiano, cortada nele. */
function clipAt(ring: Position[], limit: number, keepWest: boolean): Position[] {
  const inside = ([lng]: Position) => (keepWest ? lng <= limit : lng >= limit);
  const clipped: Position[] = [];
  ring.forEach((point, i) => {
    const previous = ring[(i + ring.length - 1) % ring.length]!;
    if (inside(point) !== inside(previous)) {
      const ratio = (limit - previous[0]) / (point[0] - previous[0]);
      clipped.push([limit, previous[1] + ratio * (point[1] - previous[1])]);
    }
    if (inside(point)) clipped.push(point);
  });
  return clipped;
}

/**
 * Corta na linha de data o contorno que a cruza (Rússia, Fiji, Antártida). O arquivo traz o anel
 * inteiro, pensado para uma esfera; num mapa de tiles ele viraria uma faixa de um lado ao outro.
 */
export function cutAtAntimeridian(ring: Position[]): Position[][] {
  let shift = 0;
  const unrolled = ring.map(([lng, lat], i): Position => {
    const step = i === 0 ? 0 : lng - ring[i - 1]![0];
    if (step > 180) shift -= 360;
    else if (step < -180) shift += 360;
    return [lng + shift, lat];
  });
  const first = unrolled[0]!;
  const last = unrolled[unrolled.length - 1]!;
  // O anel que dá a volta inteira cerca o polo: fecha por baixo dele
  if (Math.abs(last[0] - first[0]) > 180) {
    const pole = first[1] < 0 ? -90 : 90;
    unrolled.push([last[0], pole], [first[0], pole]);
  }
  const lngs = unrolled.map(([lng]) => lng);
  const pieces: Position[][] = [];
  for (
    let turn = Math.floor((Math.min(...lngs) + 180) / 360);
    turn * 360 - 180 < Math.max(...lngs);
    turn += 1
  ) {
    const piece = clipAt(clipAt(unrolled, turn * 360 - 180, false), turn * 360 + 180, true);
    if (piece.length < 3) continue;
    const moved = piece.map(([lng, lat]): Position => [lng - turn * 360, lat]);
    const [start, end] = [moved[0]!, moved[moved.length - 1]!];
    if (start[0] !== end[0] || start[1] !== end[1]) moved.push(start);
    pieces.push(moved);
  }
  return pieces;
}

/** Contornos dos países que vêm com o app: o mapa-múndi abre sem internet. */
export function shapesFromTopology(topology: WorldTopology): CountryShapes {
  const { scale, translate } = topology.transform;
  // Em TopoJSON cada ponto é a diferença para o anterior, em unidades da grade
  const arcs = topology.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map((delta): Position => {
      x += delta[0]!;
      y += delta[1]!;
      return [x * scale[0]! + translate[0]!, y * scale[1]! + translate[1]!];
    });
  });
  const ring = (indexes: number[]): Position[] => {
    const points: Position[] = [];
    for (const index of indexes) {
      const arc = index < 0 ? [...arcs[~index]!].reverse() : arcs[index]!;
      // A emenda repete o último ponto do trecho anterior
      for (let i = points.length > 0 ? 1 : 0; i < arc.length; i += 1) points.push(arc[i]!);
    }
    return points;
  };

  const features: CountryShape[] = [];
  topology.objects.countries.geometries.forEach((geometry, id) => {
    const polygons =
      geometry.type === 'Polygon'
        ? [geometry.arcs as number[][]]
        : geometry.type === 'MultiPolygon'
          ? (geometry.arcs as number[][][])
          : [];
    if (polygons.length === 0) return;
    features.push({
      type: 'Feature',
      id,
      properties: { id },
      geometry: {
        type: 'MultiPolygon',
        coordinates: polygons.flatMap((polygon) => {
          const [outer, ...holes] = polygon.map(ring);
          const pieces = cutAtAntimeridian(outer!);
          // Nenhum país com buraco (Itália, África do Sul) cruza a linha de data
          return pieces.length === 1 ? [[pieces[0]!, ...holes]] : pieces.map((piece) => [piece]);
        }),
      },
    });
  });
  return { type: 'FeatureCollection', features };
}

function isInsideRing([x, y]: Position, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function shapeAt(shapes: CountryShapes, lng: number, lat: number): CountryShape | null {
  return (
    shapes.features.find((feature) =>
      feature.geometry.coordinates.some(
        ([outer, ...holes]) =>
          isInsideRing([lng, lat], outer!) && !holes.some((hole) => isInsideRing([lng, lat], hole)),
      ),
    ) ?? null
  );
}

/**
 * Contorno do país de cada guia, pela posição das cidades: um guia novo se acende no mapa sem
 * ninguém cadastrar nada. Cidade litorânea pode cair no mar no contorno simplificado, daí a lista.
 */
export function shapeIdsOfGuides(
  shapes: CountryShapes,
  guides: ReadonlyArray<{ code: string; cities: ReadonlyArray<{ lat: number; lng: number }> }>,
): Map<number, string> {
  const ids = new Map<number, string>();
  for (const { code, cities } of guides) {
    // Guia de um estado não pode acender o país inteiro
    if (code.includes('-')) continue;
    for (const city of cities.slice(0, 8)) {
      const shape = shapeAt(shapes, city.lng, city.lat);
      if (!shape) continue;
      if (!ids.has(shape.properties.id)) ids.set(shape.properties.id, code);
      break;
    }
  }
  return ids;
}

let loading: Promise<CountryShapes> | null = null;

export function loadCountryShapes(): Promise<CountryShapes> {
  loading ??= import('world-atlas/countries-50m.json?raw')
    .then(({ default: raw }) => shapesFromTopology(JSON.parse(raw) as WorldTopology))
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}
