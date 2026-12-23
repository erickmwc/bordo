import JSZip from 'jszip';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportFullBackupZip, readBackupZip, restoreBackup } from '@/db/backup';
import { db } from '@/db/database';
import { purgeDeletedFiles } from '@/db/maintenance';
import { createRecord, softDeleteRecord } from '@/db/mutations';
import { itemData, TRIP_ID, tripData } from './factories';

const CREATED_AT = '2027-01-01T00:00:00.000Z';

async function addDocument(blobId: string) {
  await db.file_blobs.put({
    id: blobId,
    mimeType: 'application/pdf',
    fileName: 'seguro saúde.pdf',
    size: 4,
    data: new Blob(['%PDF'], { type: 'application/pdf' }),
    localOnly: true,
    createdAt: CREATED_AT,
  });
  return createRecord('documents', {
    tripId: TRIP_ID,
    personName: null,
    type: 'insurance',
    title: 'Seguro',
    fileName: 'seguro saúde.pdf',
    mimeType: 'application/pdf',
    fileSize: 4,
    blobId,
    remoteFile: null,
    localOnly: true,
    expiresAt: null,
  });
}

async function addDownloadedMap(name: string) {
  return createRecord('offline_packs', {
    name,
    tripId: null,
    destinationId: null,
    bbox: [20, 44, 21, 45],
    maxZoom: 14,
    sizeBytes: 10,
    baseVersion: '20261220',
    status: 'ready',
    localPath: 'opfs://bordo-pmtiles/x.pmtiles',
    isWorldBase: false,
  });
}

beforeEach(() => Promise.all(db.tables.map((table) => table.clear())));

describe('backup', () => {
  it('devolve viagens, documentos e taxas, e mantém os mapas deste aparelho', async () => {
    await createRecord('trips', tripData());
    await createRecord('itinerary_items', itemData());
    await addDocument('arquivo-1');
    await addDownloadedMap('Mapa do outro aparelho');
    await db.sync_meta.bulkPut([
      { key: 'fx_manual_rates', value: '{"RSD":"117"}' },
      { key: 'cursor_trips', value: 'x' },
    ]);
    const zip = await exportFullBackupZip();

    await Promise.all(db.tables.map((table) => table.clear()));
    await createRecord('trips', tripData({ id: 'outra', title: 'Será substituída' }));
    await addDownloadedMap('Mapa daqui');

    const backup = await readBackupZip(zip);
    expect(backup.tripTitles).toEqual(['Bálcãs']);
    expect(backup.documentCount).toBe(1);
    await restoreBackup(backup);

    expect((await db.trips.toArray()).map((t) => t.title)).toEqual(['Bálcãs']);
    expect(await db.itinerary_items.count()).toBe(1);
    expect(await db.file_blobs.get('arquivo-1')).toMatchObject({
      fileName: 'seguro saúde.pdf',
      mimeType: 'application/pdf',
    });
    expect((await db.offline_packs.toArray()).map((p) => p.name)).toEqual(['Mapa daqui']);
    expect((await db.sync_meta.get('fx_manual_rates'))?.value).toBe('{"RSD":"117"}');
    expect(await db.sync_meta.get('cursor_trips')).toBeUndefined();
  });

  it('recusa arquivos que não são backup, incompletos ou de versão mais nova', async () => {
    await expect(readBackupZip(new Blob(['oi']))).rejects.toMatchObject({ reason: 'invalid' });

    await createRecord('trips', tripData());
    const tampered = await JSZip.loadAsync(await (await exportFullBackupZip()).arrayBuffer());
    tampered.file('data/trips.json', '[]');
    await expect(
      readBackupZip(await tampered.generateAsync({ type: 'blob' })),
    ).rejects.toMatchObject({ reason: 'invalid' });

    const newer = new JSZip();
    newer.file('manifest.json', JSON.stringify({ schemaVersion: 99, files: [] }));
    await expect(
      readBackupZip(await newer.generateAsync({ type: 'blob' })),
    ).rejects.toMatchObject({ reason: 'newer' });
  });
});

describe('purgeDeletedFiles', () => {
  it('libera só os arquivos de documentos apagados', async () => {
    await createRecord('trips', tripData());
    await addDocument('fica');
    const removed = await addDocument('sai');
    await softDeleteRecord('documents', removed.id);
    expect(await purgeDeletedFiles()).toBe(1);
    expect((await db.file_blobs.toArray()).map((b) => b.id)).toEqual(['fica']);
  });
});
