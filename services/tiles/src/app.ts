import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';

const execFileAsync = promisify(execFile);

/**
 * Domínios permitidos para expansão de links curtos do Google Maps (GET /resolve?url=).
 * Evita SSRF bloqueando qualquer host fora desta lista explícita.
 */
export const ALLOWED_RESOLVE_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'g.co',
  'maps.google.com',
  'www.google.com',
  'google.com',
]);

export interface TilesServiceConfig {
  pmtilesSource: string;
  baseVersion: string;
  cacheDir: string;
  pmtilesBin: string;
  corsOrigins: string[];
}

export function loadTilesConfig(env = process.env): TilesServiceConfig {
  const originsRaw =
    env.TILES_CORS_ORIGINS ||
    'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173,capacitor://localhost,http://localhost';
  return {
    pmtilesSource: env.PMTILES_SOURCE || '',
    baseVersion: env.PMTILES_BASE_VERSION || 'latest',
    cacheDir: path.resolve(env.TILES_CACHE_DIR || './cache'),
    pmtilesBin: env.PMTILES_BIN || 'pmtiles',
    corsOrigins: originsRaw.split(',').map((s) => s.trim()).filter(Boolean),
  };
}

const PackRequestSchema = z.object({
  bbox: z.tuple([
    z.number().min(-180).max(180),
    z.number().min(-85).max(85),
    z.number().min(-180).max(180),
    z.number().min(-85).max(85),
  ]),
  maxzoom: z.number().int().min(1).max(16).default(14),
  dryRun: z.boolean().optional().default(false),
});

export function computePackHash(
  bbox: [number, number, number, number],
  maxzoom: number,
  baseVersion: string,
): string {
  const normalized = `${bbox.map((n) => n.toFixed(4)).join(',')}|z${maxzoom}|${baseVersion}`;
  return createHash('sha256').update(normalized).digest('hex').slice(0, 16);
}

/**
 * Interpreta o tamanho estimado impresso pelo `pmtiles extract --dry-run`.
 * Exemplo de saída do go-pmtiles: "total size: 38.4 MB" ou "bytes: 123456" ou "38 MB".
 */
export function parseDryRunSizeBytes(output: string): number | null {
  const archiveMatch = output.match(/archive size of\s+(\d+(?:\.\d+)?)\s*(GB|MB|KB|B)\b/i);
  if (archiveMatch?.[1] && archiveMatch?.[2]) {
    const val = Number(archiveMatch[1]);
    const unit = archiveMatch[2].toUpperCase();
    const mult =
      unit === 'GB'
        ? 1024 ** 3
        : unit === 'MB'
          ? 1024 ** 2
          : unit === 'KB'
            ? 1024
            : 1;
    return Math.round(val * mult);
  }

  const bytesExplicit = output.match(/(\d[\d,]*)\s*bytes/i);
  if (bytesExplicit?.[1]) {
    return Number(bytesExplicit[1].replace(/,/g, ''));
  }

  const unitMatch = output.match(/(\d+(?:\.\d+)?)\s*(GB|MB|KB|B)\b/i);
  if (unitMatch?.[1] && unitMatch?.[2]) {
    const val = Number(unitMatch[1]);
    const unit = unitMatch[2].toUpperCase();
    const mult =
      unit === 'GB'
        ? 1024 ** 3
        : unit === 'MB'
          ? 1024 ** 2
          : unit === 'KB'
            ? 1024
            : 1;
    return Math.round(val * mult);
  }
  return null;
}

export function isAllowedResolveUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!ALLOWED_RESOLVE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createTilesApp(config: TilesServiceConfig) {
  const app = new Hono();
  mkdirSync(config.cacheDir, { recursive: true });

  app.use(
    '*',
    cors({
      origin: (origin) => {
        if (!origin) return '*';
        if (config.corsOrigins.includes('*') || config.corsOrigins.includes(origin)) {
          return origin;
        }
        return config.corsOrigins[0] ?? '*';
      },
      allowMethods: ['GET', 'POST', 'HEAD', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Range'],
      exposeHeaders: ['Content-Length', 'Content-Range', 'Accept-Ranges'],
    }),
  );

  app.get('/health', (c) => {
    return c.json({
      ok: true,
      baseVersion: config.baseVersion,
      hasSource: Boolean(config.pmtilesSource),
    });
  });

  /**
   * Expande links curtos do Google Maps (maps.app.goo.gl, goo.gl/maps)
   * seguindo redirecionamentos HTTP apenas dentro da lista de domínios permitidos.
   */
  app.get('/resolve', async (c) => {
    const rawUrl = c.req.query('url') ?? '';
    const allowed = isAllowedResolveUrl(rawUrl);
    if (!allowed) {
      return c.json(
        { error: 'URL inválida ou domínio não permitido para expansão.' },
        400,
      );
    }

    try {
      let currentUrl = allowed.toString();
      for (let hops = 0; hops < 5; hops++) {
        const res = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': 'BordoTravelApp/0.1 (+https://bordo.local)',
          },
        });
        const loc = res.headers.get('location');
        if (!loc) break;
        const nextUrl = new URL(loc, currentUrl).toString();
        const checked = isAllowedResolveUrl(nextUrl);
        if (!checked) break;
        currentUrl = checked.toString();
      }
      return c.json({ resolvedUrl: currentUrl });
    } catch (err) {
      return c.json(
        {
          error: 'Falha ao expandir link curto',
          detail: err instanceof Error ? err.message : String(err),
        },
        502,
      );
    }
  });

  /**
   * POST /packs — Estima tamanho (dryRun=true) ou gera um recorte .pmtiles via go-pmtiles CLI.
   * Cache em disco por hash de (bbox, maxzoom, baseVersion).
   */
  app.post('/packs', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = PackRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Parâmetros inválidos', issues: parsed.error.issues }, 400);
    }

    if (!config.pmtilesSource) {
      return c.json(
        {
          error:
            'PMTILES_SOURCE não configurado no servidor de tiles. Defina a variável no .env.',
        },
        503,
      );
    }

    const { bbox, maxzoom, dryRun } = parsed.data;
    const packId = computePackHash(bbox, maxzoom, config.baseVersion);
    const outFile = path.join(config.cacheDir, `${packId}.pmtiles`);
    const bboxStr = bbox.join(',');

    // Se já existe em cache no disco, retornar imediatamente
    if (existsSync(outFile)) {
      const stats = statSync(outFile);
      return c.json({
        id: packId,
        cached: true,
        sizeBytes: stats.size,
        baseVersion: config.baseVersion,
        downloadUrl: `/packs/${packId}.pmtiles`,
      });
    }

    try {
      // Sempre executar dry-run primeiro conforme especificação para devolver tamanho estimado
      const dryArgs = [
        'extract',
        config.pmtilesSource,
        outFile,
        `--bbox=${bboxStr}`,
        `--maxzoom=${maxzoom}`,
        '--dry-run',
      ];
      const { stdout: dryOut, stderr: dryErr } = await execFileAsync(config.pmtilesBin, dryArgs, {
        timeout: 60_000,
      });
      const estimatedBytes = parseDryRunSizeBytes(`${dryOut}\n${dryErr}`) ?? 0;

      if (dryRun) {
        return c.json({
          id: packId,
          cached: false,
          dryRun: true,
          estimatedBytes,
          baseVersion: config.baseVersion,
        });
      }

      // Geração real do arquivo .pmtiles em arquivo temporário e rename atômico
      const tmpFile = `${outFile}.tmp`;
      const extractArgs = [
        'extract',
        config.pmtilesSource,
        tmpFile,
        `--bbox=${bboxStr}`,
        `--maxzoom=${maxzoom}`,
      ];
      await execFileAsync(config.pmtilesBin, extractArgs, { timeout: 300_000 });

      const { renameSync } = await import('node:fs');
      renameSync(tmpFile, outFile);
      const stats = statSync(outFile);
      await writeFile(
        path.join(config.cacheDir, `${packId}.meta.json`),
        JSON.stringify({ packId, bbox, maxzoom, baseVersion: config.baseVersion, sizeBytes: stats.size }),
      );

      return c.json({
        id: packId,
        cached: false,
        sizeBytes: stats.size,
        estimatedBytes,
        baseVersion: config.baseVersion,
        downloadUrl: `/packs/${packId}.pmtiles`,
      });
    } catch (err) {
      return c.json(
        {
          error: 'Falha ao executar pmtiles extract',
          detail: err instanceof Error ? err.message : String(err),
        },
        500,
      );
    }
  });

  /**
   * GET /packs/world.pmtiles — Mapa-múndi leve (z0 a z6), gerado e cacheado uma única vez.
   */
  app.get('/packs/world.pmtiles', async (c) => {
    const worldFile = path.join(config.cacheDir, `world-z6-${config.baseVersion}.pmtiles`);
    if (!existsSync(worldFile)) {
      if (!config.pmtilesSource) {
        return c.json({ error: 'PMTILES_SOURCE não configurado' }, 503);
      }
      try {
        const tmpFile = `${worldFile}.tmp`;
        await execFileAsync(
          config.pmtilesBin,
          ['extract', config.pmtilesSource, tmpFile, '--maxzoom=6'],
          { timeout: 300_000 },
        );
        const { renameSync } = await import('node:fs');
        renameSync(tmpFile, worldFile);
      } catch (err) {
        return c.json(
          {
            error: 'Falha ao extrair mapa-múndi z0-z6',
            detail: err instanceof Error ? err.message : String(err),
          },
          500,
        );
      }
    }
    return servePmtilesWithRange(c, worldFile);
  });

  /**
   * GET /packs/:id.pmtiles — Serve o arquivo .pmtiles com suporte completo a HTTP Range
   * (e download direto completo para armazenamento no OPFS/Filesystem).
   */
  app.get('/packs/:filename', (c) => {
    const filename = c.req.param('filename');
    if (!/^[a-f0-9]{16}\.pmtiles$/i.test(filename)) {
      return c.json({ error: 'Identificador de pacote inválido' }, 400);
    }
    const filePath = path.join(config.cacheDir, filename);
    if (!existsSync(filePath)) {
      return c.json({ error: 'Pacote não encontrado' }, 404);
    }
    return servePmtilesWithRange(c, filePath);
  });

  return app;
}

function servePmtilesWithRange(c: { req: { header: (name: string) => string | undefined } }, filePath: string): Response {
  const stat = statSync(filePath);
  const total = stat.size;
  const range = c.req.header('range');

  if (range) {
    const match = range.match(/bytes=(\d+)-(\d*)/);
    if (match?.[1]) {
      const start = Number(match[1]);
      const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
      const chunkSize = end - start + 1;
      const stream = createReadStream(filePath, { start, end });
      return new Response(stream as unknown as ReadableStream, {
        status: 206,
        headers: {
          'Content-Type': 'application/vnd.pmtiles',
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Content-Length': String(chunkSize),
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    }
  }

  const stream = createReadStream(filePath);
  return new Response(stream as unknown as ReadableStream, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.pmtiles',
      'Accept-Ranges': 'bytes',
      'Content-Length': String(total),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
