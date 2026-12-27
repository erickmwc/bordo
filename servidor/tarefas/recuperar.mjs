/**
 * Servidor novo no lugar de um perdido: põe a última cópia do OneDrive de volta no lugar.
 * Os guias vêm do repositório, e as chaves deste servidor já existem. O site volta junto, para
 * abrir mesmo que o GitHub esteja fora do ar.
 */
import path from 'node:path';
import { DATA, listFiles, readJson, STATE, writeJson } from './comum.mjs';
import { isBackupConfigured, restic } from './restic.mjs';

if (!isBackupConfigured()) {
  console.error('Faltam a senha da cópia ou a ligação com o OneDrive.');
  process.exit(1);
}

await restic(
  [
    ...['restore', `latest:${DATA}`, '--host', 'bordo', '--target', DATA],
    ...['--include', '/publico/fotos', '--include', '/publico/site'],
    ...['--include', '/estado', '--include', '/privado'],
  ],
  { show: true },
);

// Libera as próximas cópias: a partir daqui este servidor continua o histórico do anterior
const stateFile = path.join(STATE, 'backup.json');
const state = await readJson(stateFile, {});
await writeJson(stateFile, { ...state, lastSuccessAt: state.lastSuccessAt ?? new Date(0).toISOString() });
const photos = (await listFiles(path.join(DATA, 'publico/fotos'))).length;
console.log(`✓ Recuperado: ${photos} fotos de volta no lugar`);
