/**
 * Traz a última cópia inteira do OneDrive para `/srv/bordo/restaurado`, sem tocar no que está em
 * uso, e compara com os arquivos atuais.
 */
import { existsSync } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { DATA, listFiles, REPO, sha256Of } from './comum.mjs';
import { isBackupConfigured, restic } from './restic.mjs';

const target = path.join(DATA, 'restaurado');
if (!isBackupConfigured()) {
  console.error('Faltam segredos/senha-backup.txt e segredos/rclone.conf (`bordo onedrive`).');
  process.exit(1);
}

// A pasta em si fica: quem a cria é o `bordo instalar`, com a permissão certa
for (const name of await readdir(target)) {
  await rm(path.join(target, name), { recursive: true, force: true });
}
await restic(['restore', 'latest', '--host', 'bordo', '--target', target], { show: true });

let equal = 0;
let missing = 0;
const different = [];
for (const root of [DATA, REPO]) {
  const restored = path.join(target, root);
  for (const file of await listFiles(restored)) {
    // estado/ muda o tempo todo; serve de backup, não de comparação
    if (root === DATA && file.startsWith('estado/')) continue;
    const current = path.join(root, file);
    if (!existsSync(current)) missing += 1;
    else if ((await sha256Of(current)) === (await sha256Of(path.join(restored, file)))) equal += 1;
    else different.push(current);
  }
}
console.log(`\n✓ Restaurado em /srv/bordo/restaurado`);
console.log(`  Iguais aos atuais: ${equal}`);
console.log(`  Só na cópia (faltam no servidor): ${missing}`);
console.log(`  Diferentes dos atuais: ${different.length}`);
for (const file of different.slice(0, 10)) console.log(`    ${file}`);
if (equal + missing + different.length === 0) {
  console.error('✗ A cópia veio vazia');
  process.exit(1);
}
