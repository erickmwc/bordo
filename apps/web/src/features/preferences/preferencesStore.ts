import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useMemo } from 'react';
import {
  DEFAULT_TRAVELER_PREFERENCES,
  parseTravelerPreferences,
  type TravelerPreferences,
} from '@bordo/core';
import { db } from '@/db/database';

export function travelerPreferencesKey(tripId: string): string {
  return `traveler_prefs:${tripId}`;
}

/**
 * Gosto e limites de quem viaja, por viagem. O Descobrir, o Autoplanejar e o Plano B leem o mesmo
 * registro: marcar "sem esqui" uma vez vale em todos. `ready` evita piscar o padrão ao abrir.
 */
export function useTravelerPreferences(tripId: string): {
  prefs: TravelerPreferences;
  ready: boolean;
  update: (change: (current: TravelerPreferences) => TravelerPreferences) => Promise<void>;
} {
  const raw = useLiveQuery(
    async () => (await db.sync_meta.get(travelerPreferencesKey(tripId)))?.value ?? null,
    [tripId],
  );
  const prefs = useMemo(
    () => (raw ? parseTravelerPreferences(raw) : DEFAULT_TRAVELER_PREFERENCES),
    [raw],
  );
  const update = useCallback(
    (change: (current: TravelerPreferences) => TravelerPreferences) =>
      // Lê e grava na mesma transação: dois toques seguidos não se sobrescrevem
      db.transaction('rw', db.sync_meta, async () => {
        const key = travelerPreferencesKey(tripId);
        const current = parseTravelerPreferences((await db.sync_meta.get(key))?.value);
        await db.sync_meta.put({ key, value: JSON.stringify(change(current)) });
      }),
    [tripId],
  );
  return { prefs, ready: raw !== undefined, update };
}
