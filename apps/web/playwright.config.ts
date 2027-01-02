import { tmpdir } from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const externalUrl = process.env.E2E_BASE_URL;
const localUrl = 'http://127.0.0.1:4173';
const surpriseDir = path.join(tmpdir(), 'bordo-surpresas-e2e');
const appHost = new URL(externalUrl || localUrl).hostname;

export default defineConfig({
  testDir: './e2e',
  // Folga para máquinas lentas, como a do GitHub Actions: os roteiros mais longos passam de 45 s lá
  timeout: 150_000,
  expect: {
    timeout: 20_000,
  },
  fullyParallel: false,
  retries: 0,
  use: {
    baseURL: externalUrl || localUrl,
    // Gravar todos os testes os deixa bem mais lentos. Para investigar: `--trace on`
    trace: 'off',
    screenshot: 'only-on-failure',
    launchOptions: {
      // Vazio = Chromium do próprio Playwright (`playwright install chromium`)
      executablePath: process.env.E2E_CHROME_PATH || undefined,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        // Só o próprio app responde: mapas, fotos e câmbio da internet não podem mudar o resultado
        `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE ${appHost}, EXCLUDE localhost, EXCLUDE 127.0.0.1`,
      ],
    },
  },
  // Serve o que já foi compilado em `dist` (rode `pnpm build` antes)
  webServer: externalUrl
    ? undefined
    : [
        {
          command: 'pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort',
          url: localUrl,
          reuseExistingServer: true,
        },
        {
          // Serviço das viagens surpresa, com relógio de mentira (`surpresa.spec.ts`)
          command: 'node ../../servidor/surpresas/index.mjs',
          env: { SURPRESAS_PORTA: '8095', SURPRESAS_TESTE: '1', SURPRESAS_DADOS: surpriseDir },
          url: 'http://127.0.0.1:8095/api/surpresas/situacao',
          reuseExistingServer: true,
        },
      ],
  projects: [
    {
      name: 'desktop-1440',
      use: { viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile-390',
      use: { viewport: { width: 390, height: 844 }, hasTouch: true },
    },
  ],
});
