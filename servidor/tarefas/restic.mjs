import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DATA, REPO } from './comum.mjs';

const SECRETS = path.join(DATA, 'segredos');
const PASSWORD_FILE = path.join(SECRETS, 'senha-backup.txt');
const RCLONE_CONFIG = path.join(SECRETS, 'rclone.conf');

/** O que vai para o OneDrive. Os mapas ficam de fora: são refeitos todo mês. */
export const BACKUP_PATHS = [
  path.join(DATA, 'publico/fotos'),
  path.join(DATA, 'publico/guias'),
  path.join(DATA, 'publico/site'),
  path.join(DATA, 'estado'),
  SECRETS,
  path.join(DATA, 'privado'),
  // O código inteiro, com todo o histórico (`.git`)
  REPO,
];

export const isBackupConfigured = () => existsSync(PASSWORD_FILE) && existsSync(RCLONE_CONFIG);

/** Roda o restic e devolve `{ code, stdout }`. Só aceita os códigos de saída listados. */
export function restic(args, { okCodes = [0], show = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('restic', ['--retry-lock', '10m', ...args], {
      env: {
        ...process.env,
        RESTIC_REPOSITORY: process.env.BACKUP_DESTINO,
        RESTIC_PASSWORD_FILE: PASSWORD_FILE,
        RESTIC_CACHE_DIR: path.join(DATA, 'cache/restic'),
        RCLONE_CONFIG,
      },
      stdio: ['ignore', show ? 'inherit' : 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      if (okCodes.includes(code)) resolve({ code, stdout });
      else reject(new Error(`restic ${args[0]} (código ${code}): ${stderr.trim().slice(-600)}`));
    });
  });
}
