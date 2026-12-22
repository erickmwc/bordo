#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const webDir = path.join(rootDir, 'apps', 'web');
const androidDir = path.join(webDir, 'android');
const outDir = path.join(rootDir, 'dist-android');

const args = new Set(process.argv.slice(2));
const forceDebug = args.has('--debug');
const forceUnsignedRelease = args.has('--release-unsigned');

const hasReleaseKeystore = Boolean(
  process.env.BORDO_KEYSTORE_PATH &&
    process.env.BORDO_KEYSTORE_PASS &&
    process.env.BORDO_KEY_ALIAS &&
    process.env.BORDO_KEY_PASS &&
    existsSync(process.env.BORDO_KEYSTORE_PATH),
);

const buildRelease = !forceDebug && (hasReleaseKeystore || forceUnsignedRelease);
const gradleTask = buildRelease ? 'assembleRelease' : 'assembleDebug';

function run(cmd, cmdArgs, options = {}) {
  console.log(`\n▶ ${cmd} ${cmdArgs.join(' ')}`);
  const result = spawnSync(cmd, cmdArgs, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    ...options,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

console.log('=== Projeto Bordo — Build do APK Android ===');
if (buildRelease && hasReleaseKeystore) {
  console.log('Modo: RELEASE assinado (usando variáveis BORDO_KEYSTORE_*).');
} else if (buildRelease) {
  console.log('Modo: RELEASE sem assinatura (fallback solicitado por --release-unsigned).');
} else {
  console.log(
    'Modo: DEBUG instalável direto no celular (defina BORDO_KEYSTORE_* para gerar RELEASE assinado).',
  );
}

// 1. Build web completo com base path '/' (ideal para Capacitor)
run('pnpm', ['build'], {
  cwd: rootDir,
  env: {
    ...process.env,
    VITE_BASE_PATH: '/',
  },
});

// 2. Sincronizar assets web e plugins nativos com o projeto Android
run('pnpm', ['--filter', '@bordo/web', 'exec', 'cap', 'sync', 'android'], {
  cwd: rootDir,
});

// 3. Compilar o APK com Gradle
const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
run(gradlew, [gradleTask, '--no-daemon'], {
  cwd: androidDir,
  env: {
    ...process.env,
  },
});

// 4. Localizar e copiar o APK gerado para dist-android/
const candidates = buildRelease
  ? [
      path.join(androidDir, 'app/build/outputs/apk/release/app-release.apk'),
      path.join(androidDir, 'app/build/outputs/apk/release/app-release-unsigned.apk'),
    ]
  : [path.join(androidDir, 'app/build/outputs/apk/debug/app-debug.apk')];

const foundApk = candidates.find((p) => existsSync(p));
if (!foundApk) {
  console.error('\n❌ Não foi possível encontrar o APK gerado em:', candidates.join(', '));
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
const targetName = buildRelease
  ? hasReleaseKeystore
    ? 'bordo-release.apk'
    : 'bordo-release-unsigned.apk'
  : 'bordo-debug.apk';
const targetPath = path.join(outDir, targetName);
copyFileSync(foundApk, targetPath);

const sizeMb = (statSync(targetPath).size / (1024 * 1024)).toFixed(2);
console.log(`\n✅ APK gerado com sucesso (${sizeMb} MB):`);
console.log(`   ${targetPath}`);
console.log('Envie este arquivo para o seu celular Android e toque nele para instalar.\n');
