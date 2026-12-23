import {
  computeBboxWithMargin,
  haversineKm,
  isPointInBbox,
  type Coordinates,
  type Destination,
  type ItineraryItem,
  type OfflinePack,
  type Place,
  type Reservation,
} from '@bordo/core';
import { OFFLINE_MAPS_BASE_URL, TILES_SERVICE_URL } from '@/config/services';
import { db } from '@/db/database';
import { createRecord, updateRecord } from '@/db/mutations';
import { deleteOfflinePackFile, saveOfflinePackFile } from '@/storage/offlineFiles';

const INDEX_META_KEY = 'offline_maps_index';
const CITY_MAX_ZOOM = 14;

type Bbox = [number, number, number, number];

interface PublishedMap {
  file: string;
  sizeBytes: number;
  sha256: string;
}

export interface PublishedCityMap extends PublishedMap {
  id: string;
  name: string;
  countryCode: string;
  lat: number;
  lng: number;
  bbox: Bbox;
  maxZoom: number;
}

/** Lista dos mapas prontos publicados com o site (gerada por `scripts/build-offline-maps.mjs`). */
export interface OfflineMapsIndex {
  schemaVersion: 1;
  baseVersion: string;
  world: PublishedMap | null;
  cities: PublishedCityMap[];
}

export type OfflineMapErrorReason = 'connection' | 'unavailable' | 'corrupted' | 'noSpace';

export class OfflineMapError extends Error {
  constructor(readonly reason: OfflineMapErrorReason) {
    super(`offline-map:${reason}`);
  }
}

function isMapsIndex(value: unknown): value is OfflineMapsIndex {
  const candidate = value as Partial<OfflineMapsIndex> | null;
  return candidate?.schemaVersion === 1 && Array.isArray(candidate.cities);
}

/** Índice publicado; sem internet, a última cópia vista. `null` = nenhum mapa pronto publicado. */
export async function loadOfflineMapsIndex(): Promise<OfflineMapsIndex | null> {
  try {
    const res = await fetch(`${OFFLINE_MAPS_BASE_URL}/index.json`, { cache: 'no-cache' });
    const parsed = res.ok ? ((await res.json()) as unknown) : null;
    if (isMapsIndex(parsed)) {
      await db.sync_meta.put({ key: INDEX_META_KEY, value: JSON.stringify(parsed) });
      return parsed;
    }
  } catch {
    // Sem internet ou sem índice publicado: usa a cópia guardada
  }
  const stored = await db.sync_meta.get(INDEX_META_KEY);
  const cached = stored ? (JSON.parse(stored.value) as unknown) : null;
  return isMapsIndex(cached) ? cached : null;
}

/** Mapa publicado que cobre o ponto (o de centro mais próximo, se houver mais de um). */
export function findPublishedCityMap(
  index: OfflineMapsIndex | null,
  point: Coordinates,
): PublishedCityMap | null {
  const covering = (index?.cities ?? []).filter((city) => isPointInBbox(point, city.bbox));
  covering.sort((a, b) => haversineKm(a, point) - haversineKm(b, point));
  return covering[0] ?? null;
}

/** Mapa já baixado que serve para a cidade, mesmo que tenha sido baixado em outra viagem. */
export function findPackForDestination(
  packs: readonly OfflinePack[],
  dest: Pick<Destination, 'id' | 'lat' | 'lng'>,
): OfflinePack | null {
  const cityPacks = packs.filter((p) => p.status === 'ready' && !p.isWorldBase);
  return (
    cityPacks.find((p) => p.destinationId === dest.id && isPointInBbox(dest, p.bbox)) ??
    cityPacks.find((p) => isPointInBbox(dest, p.bbox)) ??
    null
  );
}

/**
 * Área de uma cidade quando há serviço de recorte próprio: lugares do roteiro, hospedagens e o
 * centro do destino + 3 km de margem.
 */
export function computeDestinationOfflineBbox(
  dest: Destination,
  items: ItineraryItem[],
  placesMap: Map<string, Place>,
  reservations: Reservation[],
): Bbox {
  const points: Coordinates[] = [{ lat: dest.lat, lng: dest.lng }];

  for (const item of items) {
    if (!item.placeId || !item.date) continue;
    if (item.date >= dest.arrivalDate && item.date <= dest.departureDate) {
      const p = placesMap.get(item.placeId);
      if (p) points.push({ lat: p.lat, lng: p.lng });
    }
  }

  for (const r of reservations) {
    if (r.type !== 'lodging') continue;
    if (r.city && r.city.toLowerCase() === dest.name.toLowerCase()) {
      const lat = r.destinationLat ?? (r.placeId ? placesMap.get(r.placeId)?.lat : null);
      const lng = r.destinationLng ?? (r.placeId ? placesMap.get(r.placeId)?.lng : null);
      if (lat != null && lng != null) points.push({ lat, lng });
    }
  }

  return computeBboxWithMargin(points, 3);
}

async function request(url: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new OfflineMapError('connection');
  }
  if (!res.ok) throw new OfflineMapError('unavailable');
  return res;
}

async function fetchMapFile(
  url: string,
  expected: { sizeBytes: number; sha256?: string } | null,
  onProgress?: (percent: number) => void,
): Promise<Blob> {
  const res = await request(url);
  const total = expected?.sizeBytes || Number(res.headers.get('content-length') || 0);
  const chunks: BlobPart[] = [];
  let received = 0;

  try {
    const reader = res.body!.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value as BlobPart);
      received += value.byteLength;
      if (total > 0) onProgress?.(Math.min(99, Math.round((received / total) * 100)));
    }
  } catch {
    throw new OfflineMapError('connection');
  }

  const blob = new Blob(chunks, { type: 'application/vnd.pmtiles' });
  if (expected?.sha256) {
    const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (hex !== expected.sha256) throw new OfflineMapError('corrupted');
  }
  return blob;
}

async function saveMapFile(fileName: string, blob: Blob): Promise<string> {
  try {
    return await saveOfflinePackFile(fileName, blob);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'QuotaExceededError') {
      throw new OfflineMapError('noSpace');
    }
    throw err;
  }
}

/** Só troca o registro quando o arquivo novo já está salvo: se falhar, o mapa antigo continua. */
async function storePack(
  existing: OfflinePack | null,
  data: Omit<OfflinePack, 'id' | 'createdAt' | 'updatedAt' | 'updatedBy' | 'deletedAt' | 'fieldUpdatedAt'>,
): Promise<void> {
  if (!existing) {
    await createRecord('offline_packs', data);
    return;
  }
  await updateRecord('offline_packs', existing.id, data);
  if (existing.localPath && existing.localPath !== data.localPath) {
    await deleteOfflinePackFile(existing.localPath);
  }
}

/**
 * Baixa o mapa da cidade: o pronto, publicado com o site, ou, se não houver, um recorte sob medida
 * do serviço próprio de mapas (quando configurado).
 */
export async function downloadCityOfflinePack(options: {
  tripId: string;
  destination: Destination;
  published: PublishedCityMap | null;
  baseVersion: string;
  /** Área a recortar no serviço próprio */
  customBbox: Bbox;
  onProgress?: (percent: number) => void;
}): Promise<void> {
  const { destination, published, onProgress } = options;
  let blob: Blob;
  let fileName: string;
  let baseVersion = options.baseVersion;

  if (published) {
    blob = await fetchMapFile(`${OFFLINE_MAPS_BASE_URL}/${published.file}`, published, onProgress);
    fileName = `${published.id}-${published.sha256.slice(0, 12)}.pmtiles`;
  } else if (TILES_SERVICE_URL) {
    const res = await request(`${TILES_SERVICE_URL}/packs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bbox: options.customBbox, maxzoom: CITY_MAX_ZOOM, dryRun: false }),
    });
    const meta = (await res.json()) as {
      id: string;
      sizeBytes: number;
      baseVersion: string;
      downloadUrl: string;
    };
    blob = await fetchMapFile(`${TILES_SERVICE_URL}${meta.downloadUrl}`, meta, onProgress);
    fileName = `${meta.id}.pmtiles`;
    baseVersion = meta.baseVersion;
  } else {
    throw new OfflineMapError('unavailable');
  }

  const localPath = await saveMapFile(fileName, blob);
  const packs = await db.offline_packs.filter((p) => !p.deletedAt).toArray();
  await storePack(findPackForDestination(packs, destination), {
    tripId: options.tripId,
    destinationId: destination.id,
    name: destination.name,
    bbox: published?.bbox ?? options.customBbox,
    maxZoom: published?.maxZoom ?? CITY_MAX_ZOOM,
    sizeBytes: blob.size,
    baseVersion,
    status: 'ready',
    localPath,
    isWorldBase: false,
  });
}

export async function downloadWorldBasePack(
  index: OfflineMapsIndex | null,
  name: string,
  onProgress?: (percent: number) => void,
): Promise<void> {
  const published = index?.world ?? null;
  if (!published && !TILES_SERVICE_URL) throw new OfflineMapError('unavailable');
  const blob = published
    ? await fetchMapFile(`${OFFLINE_MAPS_BASE_URL}/${published.file}`, published, onProgress)
    : await fetchMapFile(`${TILES_SERVICE_URL}/packs/world.pmtiles`, null, onProgress);

  const version = published ? published.sha256.slice(0, 12) : 'z6';
  const localPath = await saveMapFile(`world-${version}.pmtiles`, blob);
  const existing = await db.offline_packs.filter((p) => !p.deletedAt && p.isWorldBase).first();
  await storePack(existing ?? null, {
    tripId: null,
    destinationId: null,
    name,
    bbox: [-180, -85, 180, 85],
    maxZoom: 6,
    sizeBytes: blob.size,
    baseVersion: index?.baseVersion ?? 'world-z6',
    status: 'ready',
    localPath,
    isWorldBase: true,
  });
}

export async function removeOfflinePack(packId: string): Promise<void> {
  const pack = await db.offline_packs.get(packId);
  if (!pack) return;
  // O registro sai primeiro para que nenhum mapa aberto tente ler o arquivo apagado
  await db.offline_packs.delete(packId);
  if (pack.localPath) await deleteOfflinePackFile(pack.localPath);
}
