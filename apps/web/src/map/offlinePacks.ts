import { computeBboxWithMargin, type Destination, type ItineraryItem, type Place, type Reservation } from '@bordo/core';
import { db } from '@/db/database';
import { createRecord, updateRecord } from '@/db/mutations';
import { deleteOfflinePackFile, saveOfflinePackFile } from '@/storage/offlineFiles';

const TILES_SERVICE_URL =
  import.meta.env.VITE_TILES_SERVICE_URL?.trim() ||
  (typeof window !== 'undefined' && window.location.origin
    ? `${window.location.origin}/tiles`
    : 'http://127.0.0.1:8787');

export function getTilesServiceUrl(): string {
  return TILES_SERVICE_URL;
}

/**
 * Calcula o bbox de uma cidade somando todos os lugares do roteiro daquela cidade,
 * hospedagens e o centro do destino + 3 km de margem.
 */
export function computeDestinationOfflineBbox(
  dest: Destination,
  items: ItineraryItem[],
  placesMap: Map<string, Place>,
  reservations: Reservation[],
): [number, number, number, number] {
  const points: Array<{ lat: number; lng: number }> = [{ lat: dest.lat, lng: dest.lng }];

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

export async function estimateCityPackSize(
  bbox: [number, number, number, number],
  maxzoom = 14,
): Promise<{ id: string; estimatedBytes: number; baseVersion: string; cached: boolean }> {
  const res = await fetch(`${TILES_SERVICE_URL}/packs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bbox, maxzoom, dryRun: true }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    id: string;
    estimatedBytes?: number;
    sizeBytes?: number;
    baseVersion: string;
    cached?: boolean;
  };
  return {
    id: data.id,
    estimatedBytes: data.sizeBytes ?? data.estimatedBytes ?? 0,
    baseVersion: data.baseVersion,
    cached: Boolean(data.cached),
  };
}

async function fetchBlobWithProgress(
  url: string,
  onProgress?: (percent: number) => void,
): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} ao baixar pacote`);

  const contentLength = Number(res.headers.get('content-length') || 0);
  if (!res.body) {
    const blob = await res.blob();
    onProgress?.(100);
    return blob;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      if (contentLength > 0) {
        onProgress?.(Math.min(99, Math.round((received / contentLength) * 100)));
      }
    }
  }

  onProgress?.(100);
  return new Blob(chunks as BlobPart[], { type: 'application/vnd.pmtiles' });
}

/**
 * Solicita extração real ao `services/tiles`, baixa com barra de progresso
 * e grava o `.pmtiles` no OPFS (web) ou Filesystem (Android).
 */
export async function downloadCityOfflinePack(options: {
  tripId: string;
  destination: Destination;
  bbox: [number, number, number, number];
  maxzoom?: number;
  onProgress?: (percent: number) => void;
}): Promise<void> {
  const maxzoom = options.maxzoom ?? 14;
  const existing = await db.offline_packs
    .filter((p) => !p.deletedAt && p.destinationId === options.destination.id)
    .first();

  let packId = existing?.id;
  if (!packId) {
    const created = await createRecord('offline_packs', {
      tripId: options.tripId,
      destinationId: options.destination.id,
      name: options.destination.name,
      bbox: options.bbox,
      maxZoom: maxzoom,
      sizeBytes: 0,
      baseVersion: 'pending',
      status: 'downloading',
      localPath: null,
      isWorldBase: false,
    });
    packId = created.id;
  } else {
    await updateRecord('offline_packs', packId, { status: 'downloading' });
  }

  try {
    options.onProgress?.(5);
    const metaRes = await fetch(`${TILES_SERVICE_URL}/packs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bbox: options.bbox, maxzoom, dryRun: false }),
    });
    if (!metaRes.ok) {
      const err = await metaRes.json().catch(() => ({}));
      throw new Error((err as { error?: string }).error || `HTTP ${metaRes.status}`);
    }
    const meta = (await metaRes.json()) as {
      id: string;
      sizeBytes: number;
      baseVersion: string;
      downloadUrl: string;
    };

    const blob = await fetchBlobWithProgress(`${TILES_SERVICE_URL}${meta.downloadUrl}`, (pct) => {
      options.onProgress?.(Math.max(10, pct));
    });

    const localPath = await saveOfflinePackFile(`${meta.id}.pmtiles`, blob);

    await updateRecord('offline_packs', packId, {
      bbox: options.bbox,
      maxZoom: maxzoom,
      sizeBytes: blob.size || meta.sizeBytes,
      baseVersion: meta.baseVersion,
      status: 'ready',
      localPath,
    });
  } catch (err) {
    await updateRecord('offline_packs', packId, { status: 'error' });
    throw err;
  }
}

export async function downloadWorldBasePack(
  onProgress?: (percent: number) => void,
): Promise<void> {
  const existing = await db.offline_packs.filter((p) => !p.deletedAt && p.isWorldBase).first();
  let packId = existing?.id;
  if (!packId) {
    const created = await createRecord('offline_packs', {
      tripId: null,
      destinationId: null,
      name: 'Mapa-múndi (z0–z6)',
      bbox: [-180, -85, 180, 85],
      maxZoom: 6,
      sizeBytes: 0,
      baseVersion: 'world-z6',
      status: 'downloading',
      localPath: null,
      isWorldBase: true,
    });
    packId = created.id;
  } else {
    await updateRecord('offline_packs', packId, { status: 'downloading' });
  }

  try {
    const blob = await fetchBlobWithProgress(`${TILES_SERVICE_URL}/packs/world.pmtiles`, onProgress);
    const localPath = await saveOfflinePackFile('world-z6.pmtiles', blob);
    await updateRecord('offline_packs', packId, {
      sizeBytes: blob.size,
      status: 'ready',
      localPath,
    });
  } catch (err) {
    await updateRecord('offline_packs', packId, { status: 'error' });
    throw err;
  }
}

export async function removeOfflinePack(packId: string): Promise<void> {
  const pack = await db.offline_packs.get(packId);
  if (!pack) return;
  if (pack.localPath) {
    await deleteOfflinePackFile(pack.localPath);
  }
  await db.offline_packs.delete(packId);
}
