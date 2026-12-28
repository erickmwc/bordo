import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { listFiles, readJson, writeJson } from './comum.mjs';

const HOSTS = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org']);
/** A Wikimedia recusa robôs que não se identificam (https://w.wiki/4wJS). */
export const USER_AGENT = 'BordoTravelApp/1.0 (https://github.com/erickmwc/bordo; offline-travel-guide)';
const MAX_BYTES = 20 * 1024 * 1024;
const RETRY_BROKEN_MS = 7 * 24 * 60 * 60 * 1000;
const REFUSALS_TO_PAUSE = 5;
const PAUSE_MS = 60 * 60 * 1000;

/**
 * Caminho da foto no servidor, tirado do próprio endereço:
 * `https://thumb.wikimedia.org/wikipedia/commons/thumb/4/44/A.jpg/960px-A.jpg?utm…`
 * → `commons/thumb/4/44/A.jpg/960px-A.jpg`.
 *
 * `null` = não copiamos. Só o Commons entra: as Wikipédias locais (`/wikipedia/en/`…) e o Open
 * Library têm capas e pôsteres com direitos reservados.
 */
export function photoPath(url) {
  let parts;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !HOSTS.has(parsed.hostname)) return null;
    parts = parsed.pathname.split('/').slice(1).map(decodeURIComponent);
  } catch {
    return null;
  }
  const [root, project, ...rest] = parts;
  if (root !== 'wikipedia' || project !== 'commons' || rest.length === 0) return null;
  const isSafe = (name) =>
    name !== '' && name !== '.' && name !== '..' && !/[/\\\0]/.test(name) && Buffer.byteLength(name) <= 240;
  return rest.every(isSafe) ? [project, ...rest].join('/') : null;
}

/** Fotos dos lugares e capas das obras que podem ser copiadas: caminho → endereço original. */
export function collectPhotos(guides) {
  const photos = new Map();
  for (const guide of guides) {
    const urls = [
      ...(guide.places ?? []).map((p) => p.photoUrl),
      ...(guide.overview?.culturalMedia ?? []).map((m) => m.coverUrl),
    ];
    for (const url of urls) {
      const file = url ? photoPath(url) : null;
      if (file && !photos.has(file)) photos.set(file, url);
    }
  }
  return photos;
}

async function download(url, target, dir, fetchImpl) {
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(60_000),
  });
  if (res.status === 429 || res.status >= 500) {
    await res.body?.cancel();
    return { refused: true, waitMs: (Number(res.headers.get('retry-after')) || 10) * 1000 };
  }
  if (!res.ok) {
    await res.body?.cancel();
    return { broken: `HTTP ${res.status}` };
  }
  if (!res.headers.get('content-type')?.startsWith('image/')) {
    await res.body?.cancel();
    return { broken: 'não é imagem' };
  }
  const data = Buffer.from(await res.arrayBuffer());
  if (data.length === 0 || data.length > MAX_BYTES) return { broken: `${data.length} bytes` };

  const temporary = path.join(dir, '.parcial');
  await writeFile(temporary, data);
  await mkdir(path.dirname(target), { recursive: true });
  await rename(temporary, target);
  return { ok: true };
}

/**
 * Baixa, uma por vez, as fotos que faltam. Para quando o tempo acaba ou a Wikimedia insiste em
 * recusar, e a próxima chamada continua de onde parou. Nunca apaga: viagens antigas podem usar
 * uma foto que já saiu do guia.
 */
export async function downloadPhotos({
  photos,
  dir,
  stateFile,
  budgetMs,
  intervalMs = 1500,
  fetchImpl = fetch,
  now = Date.now,
  wait = sleep,
}) {
  await mkdir(dir, { recursive: true });
  const state = { pauseUntil: 0, broken: {}, ...(await readJson(stateFile, {})) };
  const saved = new Set(await listFiles(dir));
  const deadline = now() + budgetMs;
  const pending = [...photos].filter(
    ([file]) => !saved.has(file) && now() - (state.broken[file]?.at ?? -Infinity) > RETRY_BROKEN_MS,
  );

  let refusals = 0;
  let downloaded = 0;
  for (const [file, url] of pending) {
    if (now() < state.pauseUntil || now() >= deadline) break;
    let result;
    try {
      result = await download(url, path.join(dir, file), dir, fetchImpl);
    } catch (err) {
      // Disco cheio ou sem permissão não se resolve insistindo
      if (['ENOSPC', 'EACCES', 'EROFS', 'EDQUOT'].includes(err.code)) throw err;
      result = { refused: true, waitMs: 10_000 };
    }

    if (result.refused) {
      refusals += 1;
      if (refusals >= REFUSALS_TO_PAUSE) {
        state.pauseUntil = now() + Math.max(PAUSE_MS, result.waitMs);
        break;
      }
      await wait(Math.min(result.waitMs, 60_000));
      continue;
    }
    refusals = 0;
    if (result.ok) {
      downloaded += 1;
      saved.add(file);
      delete state.broken[file];
    } else {
      state.broken[file] = { at: now(), reason: result.broken };
    }
    await wait(intervalMs);
  }

  for (const file of Object.keys(state.broken)) if (!photos.has(file)) delete state.broken[file];
  await writeJson(stateFile, state);
  const broken = Object.keys(state.broken).length;
  const savedCount = [...photos.keys()].filter((file) => saved.has(file)).length;
  return { total: photos.size, salvas: savedCount, comProblema: broken, downloaded };
}
