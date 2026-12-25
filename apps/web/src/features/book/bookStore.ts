import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useMemo } from 'react';
import { parseBookSettings, type BookSettings, type BookSource } from '@bordo/core';
import { db } from '@/db/database';
import { useToday } from '@/lib/useToday';

export function bookSettingsKey(tripId: string): string {
  return `trip_book:${tripId}`;
}

export function useBookSettings(tripId: string): {
  /** `null` enquanto carrega */
  settings: BookSettings | null;
  update: (changes: Partial<BookSettings>) => Promise<void>;
} {
  const raw = useLiveQuery(
    async () => (await db.sync_meta.get(bookSettingsKey(tripId)))?.value ?? null,
    [tripId],
  );
  const settings = useMemo(() => (raw === undefined ? null : parseBookSettings(raw)), [raw]);
  const update = useCallback(
    (changes: Partial<BookSettings>) =>
      // Lê e grava na mesma transação: dois toques seguidos não se sobrescrevem
      db.transaction('rw', db.sync_meta, async () => {
        const key = bookSettingsKey(tripId);
        const current = parseBookSettings((await db.sync_meta.get(key))?.value);
        await db.sync_meta.put({ key, value: JSON.stringify({ ...current, ...changes }) });
      }),
    [tripId],
  );
  return { settings, update };
}

/** Tudo o que pode entrar no livro. Documentos, reservas e gastos nem são lidos. */
export function useBookSource(tripId: string): {
  source: BookSource | null;
  /** Fotos cujo arquivo está em outro aparelho */
  missingPhotoCount: number;
} {
  const today = useToday();
  const data = useLiveQuery(async () => {
    const trip = await db.trips.get(tripId);
    if (!trip || trip.deletedAt) return null;
    const ofTrip = { tripId };
    const [destinations, dayNotes, steps, photos, items, trackPoints] = await Promise.all([
      db.destinations.where(ofTrip).toArray(),
      db.day_notes.where(ofTrip).toArray(),
      db.steps.where(ofTrip).toArray(),
      db.photos
        .where(ofTrip)
        .filter((p) => !p.deletedAt)
        .toArray(),
      db.itinerary_items.where(ofTrip).toArray(),
      db.track_points.where(ofTrip).toArray(),
    ]);
    const placeIds = new Set(items.map((i) => i.placeId).filter((id) => id !== null));
    const places = await db.places.where('id').anyOf([...placeIds]).toArray();
    const storedFiles = new Set(
      await db.file_blobs
        .where('id')
        .anyOf(photos.map((p) => p.blobId))
        .primaryKeys(),
    );
    const available = photos.filter((p) => storedFiles.has(p.blobId));
    return {
      base: { trip, destinations, dayNotes, steps, photos: available, items, places, trackPoints },
      missingPhotoCount: photos.length - available.length,
    };
  }, [tripId]);

  return useMemo(
    () => ({
      source: data ? { ...data.base, today } : null,
      missingPhotoCount: data?.missingPhotoCount ?? 0,
    }),
    [data, today],
  );
}
