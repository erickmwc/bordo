import world from 'world-atlas/countries-50m.json?raw';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildRouteMap, type WorldTopology } from '@bordo/core';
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
    expect(estimateBookBytes(twoHundredCameraPhotos, 5)).toBeLessThan(80 * 1024 * 1024);
  });

  it('desenha a rota de 2027 com os contornos de verdade, leve o bastante para o arquivo', () => {
    const route = [
      ['Belgrado', 44.81, 20.46],
      ['Sarajevo', 43.86, 18.41],
      ['Budapeste', 47.5, 19.05],
      ['Cracóvia', 50.06, 19.94],
      ['Praga', 50.08, 14.43],
    ] as const;
    const map = buildRouteMap(
      route.map(([cityName, lat, lng]) => ({
        cityName,
        countryCode: null,
        location: { lat, lng },
        trail: [],
        days: [],
      })),
      JSON.parse(world) as WorldTopology,
    )!;
    expect(map.stops.every((s) => s.label)).toBe(true);
    expect(map.legs).toHaveLength(4);
    expect(map.visited.length).toBeGreaterThan(1000);
    expect(map.land.length + map.visited.length).toBeLessThan(60_000);
  });

  it('guarda as escolhas do livro na cópia de segurança', async () => {
    const saved = { key: bookSettingsKey(TRIP_ID), value: '{"title":"Nosso livro"}' };
    await db.sync_meta.put(saved);
    const backup = await readBackupZip(await exportFullBackupZip());
    expect(backup.meta).toContainEqual(saved);
  });
});
