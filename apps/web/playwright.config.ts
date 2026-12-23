import { defineConfig } from '@playwright/test';

const externalUrl = process.env.E2E_BASE_URL;
const localUrl = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  retries: 0,
  use: {
    baseURL: externalUrl || localUrl,
    trace: 'retain-on-failure',
    launchOptions: {
      // Vazio = Chromium do próprio Playwright (`playwright install chromium`)
      executablePath: process.env.E2E_CHROME_PATH || undefined,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--use-gl=angle',
        '--use-angle=swiftshader',
      ],
    },
  },
  // Serve o que já foi compilado em `dist` (rode `pnpm build` antes)
  webServer: externalUrl
    ? undefined
    : {
        command: 'pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort',
        url: localUrl,
        reuseExistingServer: true,
      },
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
