import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CityMapView } from '@bordo/core';
import { db } from '@/db/database';
import { createRecord } from '@/db/mutations';
import { renderStreetMap } from '@/features/book/streetMap';

const opened = vi.hoisted((): string[] => []);
vi.mock('maplibre-gl', () => ({
  Map: class {
    constructor({ style }: { style: { sources: Record<string, { url: string }> } }) {
      opened.push(Object.values(style.sources)[0]!.url);
    }
    on() {}
    once(_: string, done: () => void) {
      setTimeout(done);
    }
    getCanvas() {
      return { toBlob: (use: (blob: Blob) => void) => use(new Blob(['mapa'])) };
    }
    remove() {}
  },
}));
vi.mock('@/storage/offlineFiles', () => ({
  mountLocalPMTilesArchive: (path: string) => Promise.resolve(`pmtiles://${path}`),
}));

const view: CityMapView = {
  center: { lat: 47.5, lng: 19.05 },
  zoom: 13,
  width: 600,
  height: 400,
  pins: [],
  trail: '',
  numbers: new Map(),
  places: [{ lat: 47.5, lng: 19.05 }],
  corners: [
    { lat: 47.52, lng: 19 },
    { lat: 47.48, lng: 19.1 },
  ],
};

const addPack = (localPath: string, bbox: [number, number, number, number]) =>
  createRecord('offline_packs', {
    tripId: null,
    destinationId: null,
    name: 'Budapeste',
    bbox,
    maxZoom: 14,
    sizeBytes: 1,
    baseVersion: 'teste',
    status: 'ready',
    localPath,
    isWorldBase: false,
  });

const draw = () => renderStreetMap(view, 2, new AbortController().signal);

afterAll(() => vi.unstubAllGlobals());

beforeEach(async () => {
  opened.length = 0;
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', {
    createElement: () => ({ style: {}, setAttribute() {}, remove() {} }),
    body: { append() {} },
  });
  await Promise.all(db.tables.map((table) => table.clear()));
});

describe('mapa de ruas do livro', () => {
  it('usa o mapa baixado que cobre a imagem toda, mesmo com internet', async () => {
    await addPack('inteiro', [18.9, 47.4, 19.2, 47.6]);
    expect((await draw())?.credit).toContain('Protomaps');
    expect(opened).toEqual(['pmtiles://inteiro']);
  });

  it('com mapa baixado incompleto, prefere a internet; sem ela, usa o que tem', async () => {
    await addPack('pedaço', [19.04, 47.49, 19.06, 47.51]);
    expect((await draw())?.credit).toContain('OpenFreeMap');
    vi.stubGlobal('navigator', { onLine: false });
    expect(await draw()).not.toBeNull();
    expect(opened.at(-1)).toBe('pmtiles://pedaço');
  });

  it('sem internet e sem mapa da cidade, fica sem mapa', async () => {
    await addPack('outra cidade', [14, 50, 15, 51]);
    vi.stubGlobal('navigator', { onLine: false });
    expect(await draw()).toBeNull();
    expect(opened).toEqual([]);
  });
});
