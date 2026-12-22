import { haversineKm, type Coordinates } from '../geo/index.js';

export interface OptimizableStop {
  id: string;
  coordinates: Coordinates | null;
  /** Quando preenchido (ex.: "14:00"), este item permanece fixo em sua posição relativa */
  startTime: string | null;
}

export interface DayOptimizationResult {
  originalOrderIds: string[];
  optimizedOrderIds: string[];
  originalDistanceKm: number;
  optimizedDistanceKm: number;
  savedKm: number;
  changed: boolean;
}

function routeDistanceKm(stops: readonly OptimizableStop[]): number {
  let total = 0;
  let prev: Coordinates | null = null;
  for (const s of stops) {
    if (!s.coordinates) continue;
    if (prev) {
      total += haversineKm(prev, s.coordinates);
    }
    prev = s.coordinates;
  }
  return total;
}

/**
 * Otimiza um segmento contíguo de paradas flexíveis (sem horário fixo) usando
 * Vizinho Mais Próximo seguido de refinamento 2-opt, respeitando âncoras opcionalmente
 * antes (`anchorBefore`) e depois (`anchorAfter`) do segmento.
 */
export function optimizeSegment(
  segment: readonly OptimizableStop[],
  anchorBefore: Coordinates | null,
  anchorAfter: Coordinates | null,
): OptimizableStop[] {
  const withCoords = segment.filter((s) => s.coordinates !== null);
  const withoutCoords = segment.filter((s) => s.coordinates === null);

  if (withCoords.length <= 1) {
    return [...withCoords, ...withoutCoords];
  }

  // 1. Heurística Vizinho Mais Próximo
  const unvisited = [...withCoords];
  const route: OptimizableStop[] = [];

  if (anchorBefore) {
    // Escolhe o mais próximo da âncora anterior
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < unvisited.length; i++) {
      const d = haversineKm(anchorBefore, unvisited[i]!.coordinates!);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    route.push(unvisited.splice(bestIdx, 1)[0]!);
  } else {
    // Sem âncora anterior: mantém o primeiro ponto como partida (ou testa todos como ponto inicial)
    let bestFullRoute: OptimizableStop[] = [...withCoords];
    let bestFullDist = Infinity;
    for (let startIdx = 0; startIdx < withCoords.length; startIdx++) {
      const pool = [...withCoords];
      const candidate: OptimizableStop[] = [pool.splice(startIdx, 1)[0]!];
      while (pool.length > 0) {
        const last = candidate[candidate.length - 1]!.coordinates!;
        let nextIdx = 0;
        let nextDist = Infinity;
        for (let i = 0; i < pool.length; i++) {
          const d = haversineKm(last, pool[i]!.coordinates!);
          if (d < nextDist) {
            nextDist = d;
            nextIdx = i;
          }
        }
        candidate.push(pool.splice(nextIdx, 1)[0]!);
      }
      let dist = routeDistanceKm(candidate);
      if (anchorAfter) {
        dist += haversineKm(candidate[candidate.length - 1]!.coordinates!, anchorAfter);
      }
      if (dist < bestFullDist) {
        bestFullDist = dist;
        bestFullRoute = candidate;
      }
    }
    route.push(...bestFullRoute);
    unvisited.length = 0;
  }

  while (unvisited.length > 0) {
    const last = route[route.length - 1]!.coordinates!;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < unvisited.length; i++) {
      const d = haversineKm(last, unvisited[i]!.coordinates!);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    route.push(unvisited.splice(bestIdx, 1)[0]!);
  }

  // 2. Refinamento 2-opt (respeitando anchorBefore e anchorAfter)
  const segCost = (arr: readonly OptimizableStop[]): number => {
    let cost = routeDistanceKm(arr);
    if (anchorBefore && arr.length > 0) {
      cost += haversineKm(anchorBefore, arr[0]!.coordinates!);
    }
    if (anchorAfter && arr.length > 0) {
      cost += haversineKm(arr[arr.length - 1]!.coordinates!, anchorAfter);
    }
    return cost;
  };

  let improved = true;
  let currentCost = segCost(route);
  let iterations = 0;
  const maxIterations = 200;

  while (improved && iterations < maxIterations) {
    improved = false;
    iterations++;
    for (let i = 0; i < route.length - 1; i++) {
      for (let k = i + 1; k < route.length; k++) {
        const candidate = [
          ...route.slice(0, i),
          ...route.slice(i, k + 1).reverse(),
          ...route.slice(k + 1),
        ];
        const candidateCost = segCost(candidate);
        if (candidateCost + 1e-6 < currentCost) {
          route.splice(0, route.length, ...candidate);
          currentCost = candidateCost;
          improved = true;
        }
      }
    }
  }

  return [...route, ...withoutCoords];
}

/**
 * Otimiza a ordem das paradas de um dia com Vizinho Mais Próximo + 2-opt,
 * mantendo fixos em seus slots exatos todos os itens que possuem `startTime`.
 */
export function optimizeDayOrder(
  stops: readonly OptimizableStop[],
  startAnchor: Coordinates | null = null,
): DayOptimizationResult {
  const originalOrderIds = stops.map((s) => s.id);
  const originalDistanceKm = routeDistanceKm(stops);

  if (stops.length <= 2) {
    return {
      originalOrderIds,
      optimizedOrderIds: [...originalOrderIds],
      originalDistanceKm,
      optimizedDistanceKm: originalDistanceKm,
      savedKm: 0,
      changed: false,
    };
  }

  // Índices dos itens fixos (com startTime)
  const fixedIndices: number[] = [];
  for (let i = 0; i < stops.length; i++) {
    if (stops[i]!.startTime) {
      fixedIndices.push(i);
    }
  }

  const result: OptimizableStop[] = [];
  let cursor = 0;
  let prevAnchor: Coordinates | null = startAnchor;

  for (const fixedIdx of fixedIndices) {
    const fixedStop = stops[fixedIdx]!;
    const flexSlice = stops.slice(cursor, fixedIdx);
    if (flexSlice.length > 0) {
      const opt = optimizeSegment(flexSlice, prevAnchor, fixedStop.coordinates);
      result.push(...opt);
      const lastWithCoord = [...opt].reverse().find((s) => s.coordinates !== null);
      if (lastWithCoord?.coordinates) prevAnchor = lastWithCoord.coordinates;
    }
    result.push(fixedStop);
    if (fixedStop.coordinates) prevAnchor = fixedStop.coordinates;
    cursor = fixedIdx + 1;
  }

  if (cursor < stops.length) {
    const tailSlice = stops.slice(cursor);
    const opt = optimizeSegment(tailSlice, prevAnchor, null);
    result.push(...opt);
  }

  const optimizedDistanceKm = routeDistanceKm(result);
  const optimizedOrderIds = result.map((s) => s.id);
  const savedKm = Math.max(0, originalDistanceKm - optimizedDistanceKm);

  // Só recomenda troca se realmente reduziu distância ou manteve igual sem piorar
  if (optimizedDistanceKm > originalDistanceKm + 1e-6) {
    return {
      originalOrderIds,
      optimizedOrderIds: [...originalOrderIds],
      originalDistanceKm,
      optimizedDistanceKm: originalDistanceKm,
      savedKm: 0,
      changed: false,
    };
  }

  const changed = optimizedOrderIds.some((id, idx) => id !== originalOrderIds[idx]);

  return {
    originalOrderIds,
    optimizedOrderIds,
    originalDistanceKm,
    optimizedDistanceKm,
    savedKm,
    changed,
  };
}
