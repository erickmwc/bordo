/**
 * Cópia de segurança diária no OneDrive, criptografada, e um teste de restauração por mês.
 * É chamado a cada meia hora e decide se está na hora: se o servidor passou a madrugada
 * desligado, a cópia sai quando ele voltar. `BACKUP_AGORA=1` ignora o horário.
 */
import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { DATA, listFiles, readJson, sha256Of, STATE, writeJson } from './comum.mjs';
import { BACKUP_PATHS, isBackupConfigured, restic } from './restic.mjs';
import { backupIsDue, sample, testIsDue } from './agenda.mjs';

const STATE_FILE = path.join(STATE, 'backup.json');
const NO_REPOSITORY = 10;
const force = process.env.BACKUP_AGORA === '1';
let state = await readJson(STATE_FILE, {});

async function hasSnapshots() {
  const { stdout } = await restic(['snapshots', '--host', 'bordo', '--json']);
  return JSON.parse(stdout).length > 0;
}

async function backUp() {
  await mkdir(path.join(DATA, 'cache/restic'), { recursive: true });
  const { code } = await restic(['cat', 'config'], { okCodes: [0, NO_REPOSITORY] });
  if (code === NO_REPOSITORY) {
    await restic(['init']);
    console.log('✓ Primeira cópia: espaço criado no destino');
  } else if (!state.lastSuccessAt && (await hasSnapshots())) {
    // Servidor novo com cópias antigas no destino: a dele, vazia, viraria a mais recente
    throw new Error('O OneDrive já tem cópias de outro servidor. Rode antes: bordo recuperar');
  }
  // Remove só travas abandonadas (queda de energia no meio de uma cópia)
  await restic(['unlock']);
  await restic(['backup', '--host', 'bordo', '--exclude', path.join(STATE, 'versao.txt'), ...BACKUP_PATHS.filter((p) => existsSync(p))]);
  await restic([
    ...['forget', '--host', 'bordo', '--group-by', 'host', '--prune'],
    ...['--keep-daily', '7', '--keep-weekly', '4', '--keep-monthly', '6'],
  ]);
}

/** Traz de volta alguns arquivos e compara com os originais; confere também parte do depósito. */
async function testRestore() {
  const target = path.join(DATA, 'cache/teste');
  await rm(target, { recursive: true, force: true });
  const photosDir = path.join(DATA, 'publico/fotos');
  const guidesDir = path.join(DATA, 'publico/guias');
  const files = [
    ...sample(await listFiles(photosDir), 5).map((f) => path.join(photosDir, f)),
    ...sample(await listFiles(guidesDir), 1).map((f) => path.join(guidesDir, f)),
  ];
  if (files.length === 0) throw new Error('nada para testar');
  // Um arquivo por vez: assim o caminho é exato, e não um padrão de busca (nomes com [ ] ou *)
  for (const file of files) {
    const dir = path.dirname(file);
    await restic([
      ...['restore', `latest:${dir}`, '--host', 'bordo', '--target', path.join(target, dir)],
      ...['--include', `/${path.basename(file).replace(/[\\*?[\]]/g, '\\$&')}`],
    ]);
    if ((await sha256Of(path.join(target, file))) !== (await sha256Of(file))) {
      throw new Error(`${file} voltou diferente do original`);
    }
  }
  await restic(['check', '--read-data-subset=5%']);
  await rm(target, { recursive: true, force: true });
  return files.length;
}

if (!isBackupConfigured()) {
  console.log('Cópia no OneDrive ainda não ligada: rode `bordo onedrive`.');
  process.exit(force ? 1 : 0);
}

if (force || backupIsDue(state.lastSuccessAt, new Date())) {
  await backUp();
  state = { ...state, lastSuccessAt: new Date().toISOString() };
  await writeJson(STATE_FILE, state);
  console.log('✓ Cópia enviada ao OneDrive');
}
if (state.lastSuccessAt && (force || testIsDue(state.lastTestAt, new Date()))) {
  const count = await testRestore();
  await writeJson(STATE_FILE, { ...state, lastTestAt: new Date().toISOString() });
  console.log(`✓ Teste de restauração: ${count} arquivos voltaram iguais`);
}
