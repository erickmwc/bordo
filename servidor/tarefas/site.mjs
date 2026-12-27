import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { readJson, writeJson } from './comum.mjs';

const run = promisify(execFile);
const REQUIRED = ['index.html', 'sw.js', 'recommendations/countries-index.json'];

/**
 * Publica o site compilado pelo GitHub, o mesmo que passou nos testes do navegador. Cada versão do
 * código tem o seu pacote, `site-<versão>.tar.gz`. A pasta só é trocada depois de conferida.
 */
export async function publishSite({ version, origin, targetDir, stateFile, fetchImpl = fetch }) {
  if (!/^[0-9a-f]{40}$/.test(version)) throw new Error('versão do servidor desconhecida');
  const current = await readJson(stateFile, {});
  if (current.versao === version && existsSync(path.join(targetDir, 'index.html'))) {
    return { versao: version.slice(0, 7), changed: false };
  }

  const url = `${origin.replace(/\/$/, '')}/site-${version}.tar.gz`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(5 * 60_000) });
  if (!res.ok) throw new Error(`pacote da versão ${version.slice(0, 7)}: resposta ${res.status}`);

  const work = `${targetDir}.novo`;
  const old = `${targetDir}.velho`;
  const archive = `${targetDir}.tar.gz.parcial`;
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  try {
    await writeFile(archive, Buffer.from(await res.arrayBuffer()));
    await run('tar', ['-xzf', archive, '-C', work]);
  } finally {
    await rm(archive, { force: true });
  }
  const missing = REQUIRED.filter((file) => !existsSync(path.join(work, file)));
  if (missing.length > 0) throw new Error(`pacote incompleto, sem ${missing.join(', ')}`);

  await rm(old, { recursive: true, force: true });
  await rename(targetDir, old).catch((err) => {
    if (err.code !== 'ENOENT') throw err;
  });
  await rename(work, targetDir);
  await rm(old, { recursive: true, force: true });
  await writeJson(stateFile, { versao: version });
  return { versao: version.slice(0, 7), changed: true };
}
