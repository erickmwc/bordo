import { beforeEach, describe, expect, it } from 'vitest';
import { exportFullBackupZip, readBackupZip } from '@/db/backup';
import { db } from '@/db/database';
import { bookFileName } from '@/features/book/bookFile';
import { estimateBookBytes, fitWithin } from '@/features/book/bookPhotos';
import { bookSettingsKey } from '@/features/book/bookStore';
import { TRIP_ID } from './factories';

beforeEach(() => Promise.all(db.tables.map((table) => table.clear())));

describe('livro de bordo', () => {
  it('reduz pelo lado maior, sem ampliar foto pequena', () => {
    expect(fitWithin(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 });
    expect(fitWithin(3000, 4000, 1280)).toEqual({ width: 960, height: 1280 });
    expect(fitWithin(800, 600, 1280)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(9000, 2, 1280)).toEqual({ width: 1280, height: 1 });
  });

  it('dá ao arquivo um nome que qualquer aparelho aceita', () => {
    expect(bookFileName('Bálcãs e Europa — abr/mai 2027')).toBe(
      'livro-de-bordo-balcas-e-europa-abr-mai-2027.html',
    );
    expect(bookFileName('🌍')).toBe('livro-de-bordo.html');
  });

  it('estima pelo tamanho reduzido, não pelo original', () => {
    const twoHundredCameraPhotos = Array.from({ length: 200 }, () => 6 * 1024 * 1024);
    expect(estimateBookBytes(twoHundredCameraPhotos)).toBeLessThan(80 * 1024 * 1024);
  });

  it('guarda as escolhas do livro na cópia de segurança', async () => {
    const saved = { key: bookSettingsKey(TRIP_ID), value: '{"title":"Nosso livro"}' };
    await db.sync_meta.put(saved);
    const backup = await readBackupZip(await exportFullBackupZip());
    expect(backup.meta).toContainEqual(saved);
  });
});
