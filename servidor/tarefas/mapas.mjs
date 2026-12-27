import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { statfs } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { readJson, writeJson } from './comum.mjs';

const run = promisify(execFile);
const DAY_MS = 24 * 60 * 60 * 1000;
/** Os mapas novos são montados ao lado dos antigos: precisa caber os dois */
const MIN_FREE_BYTES = 3 * 1024 ** 3;

export async function freeBytes(dir) {
  const { bavail, bsize } = await statfs(dir);
  return bavail * bsize;
}

const mapsAreCurrent = (state, { month, cities }) => state.month === month && state.cities === cities;

/** Refaz na virada do mês ou quando muda a lista de cidades, e tenta no máximo uma vez por dia. */
export function mapsAreDue(state, { month, cities }, now) {
  if (mapsAreCurrent(state, { month, cities })) return false;
  return now - (state.triedAt ?? 0) >= DAY_MS;
}

export async function publishMaps({ repo, targetDir, stateFile, now = Date.now() }) {
  const script = path.join(repo, 'scripts/build-offline-maps.mjs');
  const extra = [
    ...(process.env.MAPAS_ORIGEM ? ['--source', process.env.MAPAS_ORIGEM] : []),
    ...(process.env.MAPAS_SOMENTE ? ['--only', process.env.MAPAS_SOMENTE] : []),
  ];
  const { stdout } = await run('node', [script, '--dry-run', ...extra]);
  const ids = stdout.split('\n').filter((l) => l.includes('\t')).map((l) => l.split('\t')[0]);
  const wanted = {
    month: new Date(now).toISOString().slice(0, 7),
    cities: createHash('sha256').update(ids.sort().join('\n')).digest('hex').slice(0, 16),
  };

  let state = await readJson(stateFile, {});
  if (mapsAreDue(state, wanted, now)) {
    // Antes de começar: se cair no meio, não recomeça em seguida
    await writeJson(stateFile, { ...state, triedAt: now });
    if ((await freeBytes(path.dirname(targetDir))) < MIN_FREE_BYTES) {
      throw new Error('Menos de 3 GB livres: mapas não renovados');
    }
    console.log(`→ Recortando os mapas de ${ids.length} cidades (demora)`);
    await run('node', [script, '--out', targetDir, '--budget-mb', '4000', ...extra], {
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, PMTILES_BIN: 'pmtiles' },
    });
    state = { ...wanted, triedAt: now };
    await writeJson(stateFile, state);
  }

  const index = await readJson(path.join(targetDir, 'index.json'));
  return {
    // Falhou e ainda não é hora de tentar de novo: continua valendo como problema
    ok: mapsAreCurrent(state, wanted),
    cidades: index?.cities.length ?? 0,
    base: index?.baseVersion ?? null,
  };
}
