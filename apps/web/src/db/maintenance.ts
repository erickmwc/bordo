import { db } from './database';

/**
 * Pede ao navegador que não apague os dados do Bordo quando faltar espaço no aparelho.
 * Só depois que existe uma viagem de verdade: alguns navegadores perguntam ao usuário.
 */
export async function protectLocalData(): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return;
  const ownTrips = await db.trips.filter((t) => !t.deletedAt && !t.isDemo).count();
  if (ownTrips === 0 || (await navigator.storage.persisted?.())) return;
  await navigator.storage.persist();
}

/**
 * Libera os arquivos de documentos, fotos e viagens apagados. Roda só na abertura do app: durante
 * a sessão o arquivo continua guardado para que "Desfazer" devolva o documento inteiro.
 */
export async function purgeDeletedFiles(): Promise<number> {
  const deletedTrips = new Set(
    (await db.trips.filter((t) => Boolean(t.deletedAt)).toArray()).map((t) => t.id),
  );
  const orphanIds = new Set<string>();
  const usedIds = new Set<string>();
  for (const rows of [await db.documents.toArray(), await db.photos.toArray()]) {
    for (const row of rows) {
      const gone = Boolean(row.deletedAt) || deletedTrips.has(row.tripId);
      (gone ? orphanIds : usedIds).add(row.blobId);
    }
  }
  const toDelete = [...orphanIds].filter((id) => !usedIds.has(id));
  await db.file_blobs.bulkDelete(toDelete);
  return toDelete.length;
}

/** Sem conta conectada, a fila de envio só ocupa espaço (no login ela é refeita do zero). */
export async function dropUnusedOutbox(hasAccount: boolean): Promise<void> {
  if (!hasAccount) await db.outbox.clear();
}
