import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const REPO = process.env.BORDO_REPO || '/repo';
export const DATA = process.env.BORDO_DADOS || '/dados';
export const PUBLIC = path.join(DATA, 'publico');
export const STATE = path.join(DATA, 'estado');

export async function readJson(file, fallback = null) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT' || err instanceof SyntaxError) return fallback;
    throw err;
  }
}

/** Grava ao lado e troca de uma vez: quem estiver lendo nunca vê o arquivo pela metade. */
export async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.parcial`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`);
  await rename(temporary, file);
}

export async function sha256Of(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/** Todos os arquivos de uma pasta, com o caminho relativo a ela. Pasta ausente = nenhum. */
export async function listFiles(dir) {
  try {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true });
    return entries
      .filter((e) => e.isFile())
      .map((e) => path.relative(dir, path.join(e.parentPath, e.name)));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}
