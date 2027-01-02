import type JSZip from 'jszip';
import { nowIso, SYNCABLE_TABLES, type SyncTableName } from '@bordo/core';
import { db, type FileBlobEntry, type SyncMetaEntry } from './database';
import { notifyOutboxChanged, undoManager } from './mutations';

const SCHEMA_VERSION = 3;
const LAST_BACKUP_KEY = 'last_backup_at';

/** Mapas baixados ficam de fora: o arquivo deles é grande e só existe no aparelho que o baixou. */
const BACKUP_TABLES = SYNCABLE_TABLES.filter((name) => name !== 'offline_packs');

/**
 * O que vai no backup do `sync_meta`: só o que o viajante digitou ou decidiu. Cursores, conta e
 * identidade do aparelho não podem migrar para outro, e os guias dos países são baixados de novo.
 */
const PORTABLE_META_PREFIXES = ['fx_', 'rainy_plan_b:', 'traveler_prefs:', 'trip_book:', 'surprise_seal'];

interface BackupFileEntry {
  id: string;
  /** Nome do arquivo dentro de `files/` */
  fileName: string;
  originalName?: string;
  mimeType: string;
  size: number;
  localOnly: boolean;
  createdAt?: string;
}

interface BackupManifest {
  exportedAt: string;
  schemaVersion: number;
  counts: Record<string, number>;
  files: BackupFileEntry[];
}

type Row = Record<string, unknown> & { id: string };

export interface ParsedBackup {
  exportedAt: string;
  tripTitles: string[];
  documentCount: number;
  photoCount: number;
  rows: Map<SyncTableName, Row[]>;
  meta: SyncMetaEntry[];
  files: FileBlobEntry[];
}

/** `invalid`: não é um backup do Bordo · `newer`: feito por uma versão mais nova do app. */
export class BackupError extends Error {
  constructor(readonly reason: 'invalid' | 'newer') {
    super(`backup:${reason}`);
  }
}

async function loadZipLibrary(): Promise<typeof JSZip> {
  return (await import('jszip')).default;
}

/** Monta um .ZIP com todo o banco local (JSON por coleção) e todos os arquivos anexados. */
export async function exportFullBackupZip(): Promise<Blob> {
  const zip = new (await loadZipLibrary())();
  const data = zip.folder('data')!;
  const files = zip.folder('files')!;
  const manifest: BackupManifest = {
    exportedAt: nowIso(),
    schemaVersion: SCHEMA_VERSION,
    counts: {},
    files: [],
  };

  for (const tableName of BACKUP_TABLES) {
    const rows = await db.table(tableName).toArray();
    data.file(`${tableName}.json`, JSON.stringify(rows, null, 2));
    manifest.counts[tableName] = rows.length;
  }

  const meta = await db.sync_meta
    .filter((m) => PORTABLE_META_PREFIXES.some((prefix) => m.key.startsWith(prefix)))
    .toArray();
  data.file('meta.json', JSON.stringify(meta, null, 2));

  for (const blob of await db.file_blobs.toArray()) {
    const fileName = `${blob.id}_${blob.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    files.file(fileName, blob.data);
    manifest.files.push({
      id: blob.id,
      fileName,
      originalName: blob.fileName,
      mimeType: blob.mimeType,
      size: blob.size,
      localOnly: blob.localOnly,
      createdAt: blob.createdAt,
    });
  }

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  return zip.generateAsync({ type: 'blob' });
}

export async function getLastBackupAt(): Promise<string | null> {
  return (await db.sync_meta.get(LAST_BACKUP_KEY))?.value ?? null;
}

export async function markBackupDone(): Promise<void> {
  await db.sync_meta.put({ key: LAST_BACKUP_KEY, value: nowIso() });
}

function isRow(value: unknown): value is Row {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Row).id === 'string' &&
    typeof (value as Row)['updatedAt'] === 'string'
  );
}

/** Lê e confere o arquivo inteiro sem gravar nada, para mostrar o conteúdo antes de restaurar. */
export async function readBackupZip(file: Blob): Promise<ParsedBackup> {
  const Zip = await loadZipLibrary();
  const zip = await Zip.loadAsync(file).catch(() => {
    throw new BackupError('invalid');
  });

  const readJson = async (path: string): Promise<unknown> => {
    const entry = zip.file(path);
    if (!entry) return null;
    try {
      return JSON.parse(await entry.async('string')) as unknown;
    } catch {
      throw new BackupError('invalid');
    }
  };

  const manifest = (await readJson('manifest.json')) as Partial<BackupManifest> | null;
  if (!manifest || typeof manifest.schemaVersion !== 'number' || !Array.isArray(manifest.files)) {
    throw new BackupError('invalid');
  }
  if (manifest.schemaVersion > SCHEMA_VERSION) throw new BackupError('newer');

  const rows = new Map<SyncTableName, Row[]>();
  for (const tableName of BACKUP_TABLES) {
    const parsed = (await readJson(`data/${tableName}.json`)) ?? [];
    if (!Array.isArray(parsed) || !parsed.every(isRow)) throw new BackupError('invalid');
    // Arquivo truncado ou adulterado: melhor recusar do que restaurar pela metade
    const expected = manifest.counts?.[tableName];
    if (expected !== undefined && expected !== parsed.length) throw new BackupError('invalid');
    rows.set(tableName, parsed);
  }

  const files: FileBlobEntry[] = [];
  for (const info of manifest.files) {
    const entry = zip.file(`files/${info.fileName}`);
    if (!entry) throw new BackupError('invalid');
    const bytes = await entry.async('arraybuffer');
    files.push({
      id: info.id,
      mimeType: info.mimeType,
      fileName: info.originalName ?? info.fileName.slice(info.id.length + 1),
      size: info.size,
      data: new Blob([bytes], { type: info.mimeType }),
      localOnly: info.localOnly,
      createdAt: info.createdAt ?? manifest.exportedAt ?? nowIso(),
    });
  }

  const meta = ((await readJson('data/meta.json')) ?? []) as SyncMetaEntry[];
  const active = (table: SyncTableName) => (rows.get(table) ?? []).filter((r) => !r['deletedAt']);

  return {
    exportedAt: manifest.exportedAt ?? '',
    tripTitles: active('trips').map((t) => String(t['title'])),
    documentCount: active('documents').length,
    photoCount: active('photos').length,
    rows,
    meta: Array.isArray(meta)
      ? meta.filter(
          (m) =>
            typeof m?.key === 'string' &&
            typeof m.value === 'string' &&
            PORTABLE_META_PREFIXES.some((prefix) => m.key.startsWith(prefix)),
        )
      : [],
    files,
  };
}

/**
 * Substitui os dados deste aparelho pelos do backup em uma única transação: se algo falhar no
 * meio, tudo continua como estava. Mapas e guias já baixados neste aparelho são mantidos.
 */
export async function restoreBackup(backup: ParsedBackup): Promise<void> {
  const tables = BACKUP_TABLES.map((name) => db.table(name));
  await db.transaction('rw', [...tables, db.file_blobs, db.sync_meta, db.outbox], async () => {
    for (const tableName of BACKUP_TABLES) {
      const table = db.table(tableName);
      await table.clear();
      await table.bulkPut(backup.rows.get(tableName) ?? []);
    }
    await db.file_blobs.clear();
    await db.file_blobs.bulkPut(backup.files);
    await db.outbox.clear();
    await db.sync_meta
      .filter((m) => PORTABLE_META_PREFIXES.some((prefix) => m.key.startsWith(prefix)))
      .delete();
    await db.sync_meta.bulkPut(backup.meta);
  });
  undoManager.clear();
  notifyOutboxChanged();
}
