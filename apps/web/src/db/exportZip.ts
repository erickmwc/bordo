import JSZip from 'jszip';
import { SYNCABLE_TABLES } from '@bordo/core';
import { db } from './database';

/**
 * Exporta todo o banco local (JSON por coleção) + todos os anexos/PDFs armazenados
 * em `file_blobs` num único arquivo .ZIP baixado diretamente do aparelho (100% offline).
 */
export async function exportFullBackupZip(): Promise<Blob> {
  const zip = new JSZip();
  const dataFolder = zip.folder('data');
  const filesFolder = zip.folder('files');

  const manifest: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    schemaVersion: 1,
    counts: {} as Record<string, number>,
  };

  for (const tableName of SYNCABLE_TABLES) {
    const rows = await db.table(tableName).toArray();
    dataFolder?.file(`${tableName}.json`, JSON.stringify(rows, null, 2));
    (manifest['counts'] as Record<string, number>)[tableName] = rows.length;
  }

  const offlinePacks = await db.offline_packs.toArray();
  dataFolder?.file('offline_packs.json', JSON.stringify(offlinePacks, null, 2));

  const blobs = await db.file_blobs.toArray();
  const filesIndex: Array<{
    id: string;
    fileName: string;
    mimeType: string;
    size: number;
    localOnly: boolean;
  }> = [];

  for (const b of blobs) {
    const safeName = `${b.id}_${b.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    filesFolder?.file(safeName, b.data);
    filesIndex.push({
      id: b.id,
      fileName: safeName,
      mimeType: b.mimeType,
      size: b.size,
      localOnly: b.localOnly,
    });
  }

  manifest['files'] = filesIndex;
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  return zip.generateAsync({ type: 'blob' });
}
