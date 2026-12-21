#!/usr/bin/env node
/**
 * Comando único "pnpm rodar" para leigos:
 * 1. Cria .env automaticamente se ainda não existir (detectando a última build da Protomaps)
 * 2. Sobe o PocketBase via Docker (se Docker estiver disponível)
 * 3. Sobe o serviço de mapas offline (services/tiles)
 * 4. Sobe o aplicativo web Bordo em http://localhost:5173 com proxy automático para /pb e /tiles
 */
import { execSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');
const ENV_EXAMPLE_PATH = path.join(ROOT, '.env.example');

async function ensureEnvFile() {
  if (existsSync(ENV_PATH)) return;
  console.log('→ Criando arquivo .env automaticamente a partir de .env.example...');
  let content = readFileSync(ENV_EXAMPLE_PATH, 'utf-8');

  // Descobrir a build diária mais recente da Protomaps sem precisar mexer em nada
  try {
    const res = await fetch('https://build-metadata.protomaps.dev/builds.json');
    if (res.ok) {
      const builds = await res.json();
      const latest = builds?.[builds.length - 1]?.key;
      if (latest) {
        const version = String(latest).replace(/\.pmtiles$/, '');
        content = content
          .replace(/^PMTILES_SOURCE=.*$/m, `PMTILES_SOURCE=https://build.protomaps.com/${latest}`)
          .replace(/^PMTILES_BASE_VERSION=.*$/m, `PMTILES_BASE_VERSION=${version}`);
        console.log(`→ Mapa offline configurado automaticamente para a build ${latest}`);
      }
    }
  } catch {
    console.log('→ Sem internet para consultar Protomaps agora; o app ainda funcionará normalmente.');
  }

  writeFileSync(ENV_PATH, content, 'utf-8');
}

function loadEnvIntoProcess() {
  if (!existsSync(ENV_PATH)) return {};
  const extra = {};
  for (const line of readFileSync(ENV_PATH, 'utf-8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (key && !(key in process.env)) extra[key] = val;
  }
  return extra;
}

async function main() {
  await ensureEnvFile();
  const envFromFile = loadEnvIntoProcess();
  const childEnv = { ...process.env, ...envFromFile };

  // 1. Subir PocketBase se Docker estiver instalado
  try {
    execSync('docker compose up -d', {
      cwd: path.join(ROOT, 'pocketbase'),
      stdio: 'inherit',
    });
    console.log('✓ PocketBase pronto (sincronização e contas ativos)');
  } catch {
    console.log('! Docker não encontrado ou parado — o app vai rodar em modo 100% local (sem login).');
  }

  // 2. Subir serviço de mapas offline (services/tiles)
  const tilesProc = spawn('pnpm', ['--filter', '@bordo/tiles', 'dev'], {
    cwd: ROOT,
    env: childEnv,
    stdio: 'inherit',
  });

  // 3. Subir aplicativo web
  const webProc = spawn('pnpm', ['--filter', '@bordo/web', 'dev'], {
    cwd: ROOT,
    env: childEnv,
    stdio: 'inherit',
  });

  console.log('\n==============================================================');
  console.log('  Bordo iniciado! Abra no navegador: http://localhost:5173');
  console.log('  Para parar tudo, pressione Ctrl+C neste terminal.');
  console.log('==============================================================\n');

  const cleanup = () => {
    tilesProc.kill('SIGTERM');
    webProc.kill('SIGTERM');
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
