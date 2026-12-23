import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import type { Destination } from '@bordo/core';
import { db } from '@/db/database';
import { mountLocalPMTilesArchive } from '@/storage/offlineFiles';
import { findPackForDestination } from './offlinePacks';

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return isOnline;
}

/**
 * Sem internet, abre o mapa baixado da cidade; se não houver, o mapa-múndi. O mapa de outra cidade
 * só apareceria em branco, então não é usado.
 */
export function useOfflineMapSource(destination: Destination | null): {
  isOnline: boolean;
  offlinePmtilesUrl: string | null;
  offlineCityName: string | null;
} {
  const isOnline = useOnlineStatus();
  const packs = useLiveQuery(() => db.offline_packs.filter((p) => !p.deletedAt).toArray());
  const [mounted, setMounted] = useState<{ url: string; cityName: string | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const cityPack = destination ? findPackForDestination(packs ?? [], destination) : null;
      const pack = cityPack ?? packs?.find((p) => p.isWorldBase && p.status === 'ready');
      const url =
        !isOnline && pack?.localPath ? await mountLocalPMTilesArchive(pack.localPath) : null;
      if (!cancelled) setMounted(url ? { url, cityName: cityPack?.name ?? null } : null);
    })();
    return () => {
      cancelled = true;
    };
  }, [isOnline, packs, destination]);

  return {
    isOnline,
    offlinePmtilesUrl: mounted?.url ?? null,
    offlineCityName: mounted?.cityName ?? null,
  };
}
