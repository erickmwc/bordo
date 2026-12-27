import { cp, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { readJson, sha256Of } from './comum.mjs';

const INDEX = 'countries-index.json';

/**
 * Publica os guias prontos do repositório. Só troca a pasta depois de conferir a assinatura de
 * cada guia contra o índice: o app recusaria um guia de versão diferente da do índice.
 */
export async function publishGuides(sourceDir, targetDir) {
  const index = await readJson(path.join(sourceDir, INDEX));
  if (!index?.countries?.length) throw new Error('Índice dos guias vazio ou ausente');
  const summary = {
    guias: index.countries.length,
    lugares: index.countries.reduce((sum, c) => sum + c.placesCount, 0),
  };

  const [wanted, current] = await Promise.all(
    [sourceDir, targetDir].map((dir) => sha256Of(path.join(dir, INDEX)).catch(() => null)),
  );
  if (wanted === current) return { ...summary, changed: false };

  const work = `${targetDir}.novo`;
  const old = `${targetDir}.velho`;
  await rm(work, { recursive: true, force: true });
  await cp(sourceDir, work, { recursive: true });
  for (const { code, contentHash } of index.countries) {
    if ((await sha256Of(path.join(work, `${code}.json`))) !== contentHash) {
      throw new Error(`Guia ${code} não confere com o índice; mantida a versão anterior`);
    }
  }
  await rm(old, { recursive: true, force: true });
  await rename(targetDir, old).catch((err) => {
    if (err.code !== 'ENOENT') throw err;
  });
  await rename(work, targetDir);
  await rm(old, { recursive: true, force: true });
  return { ...summary, changed: true };
}

export async function readGuides(dir) {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json') && f !== INDEX);
  return Promise.all(files.sort().map((f) => readJson(path.join(dir, f))));
}
