import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computePackHash,
  createTilesApp,
  isAllowedResolveUrl,
  parseDryRunSizeBytes,
} from '../src/app.js';

describe('services/tiles', () => {
  it('valida domínios permitidos no /resolve contra SSRF', () => {
    expect(isAllowedResolveUrl('https://maps.app.goo.gl/abc123')).not.toBeNull();
    expect(isAllowedResolveUrl('https://goo.gl/maps/xyz')).not.toBeNull();
    expect(isAllowedResolveUrl('http://127.0.0.1:8090/admin')).toBeNull();
    expect(isAllowedResolveUrl('https://evil.example.com/maps')).toBeNull();
  });

  it('gera hash determinístico por (bbox, maxzoom, baseVersion)', () => {
    const h1 = computePackHash([18.9, 47.4, 19.2, 47.6], 14, '20261220');
    const h2 = computePackHash([18.9, 47.4, 19.2, 47.6], 14, '20261220');
    const h3 = computePackHash([18.9, 47.4, 19.2, 47.6], 14, '20261221');
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).toHaveLength(16);
  });

  it('interpreta tamanhos do pmtiles extract --dry-run', () => {
    expect(parseDryRunSizeBytes('total size: 38.5 MB')).toBe(Math.round(38.5 * 1024 * 1024));
    expect(parseDryRunSizeBytes('142000 bytes')).toBe(142000);
    expect(parseDryRunSizeBytes('512 KB')).toBe(512 * 1024);
  });

  it('responde /health e rejeita domínio não permitido no /resolve', async () => {
    const app = createTilesApp({
      pmtilesSource: '',
      baseVersion: 'test',
      cacheDir: path.join(os.tmpdir(), 'bordo-tiles-test'),
      pmtilesBin: 'pmtiles',
      corsOrigins: ['*'],
    });

    const healthRes = await app.request('/health');
    expect(healthRes.status).toBe(200);
    const body = (await healthRes.json()) as { ok: boolean };
    expect(body.ok).toBe(true);

    const badResolve = await app.request('/resolve?url=http://169.254.169.254/latest');
    expect(badResolve.status).toBe(400);
  });
});
