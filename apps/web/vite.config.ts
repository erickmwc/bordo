import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { APP_CONFIG } from '@bordo/core';

const basePath = process.env.VITE_BASE_PATH || '/';
/** Serviço das viagens surpresa (`node servidor/surpresas/index.mjs`), como no servidor de verdade */
const surpriseProxy = { '/api/surpresas': { target: 'http://127.0.0.1:8095' } };

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'icon.svg',
        'pwa-192.png',
        'pwa-512.png',
        'map-assets/**/*',
        'recommendations/countries-index.json',
      ],
      manifest: {
        name: `${APP_CONFIG.name} — Caderno de Viagens`,
        short_name: APP_CONFIG.name,
        description: 'Planejamento e diário de viagens 100% offline-first.',
        lang: 'pt-BR',
        theme_color: '#F6F1E7',
        background_color: '#F6F1E7',
        display: 'standalone',
        start_url: basePath,
        scope: basePath,
        icons: [
          {
            src: `${basePath}pwa-192.png`,
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: `${basePath}pwa-512.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        // Já na primeira visita as telas passam a vir do cache, mesmo se a conexão cair
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        importScripts: ['sw-upgrade.js'],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,pbf}'],
        globIgnores: ['**/recommendations/[A-Z][A-Z]*.json', 'sw-upgrade.js'],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        navigateFallback: `${basePath}index.html`,
        navigateFallbackDenylist: [
          /^\/pb/,
          /^\/tiles/,
          /^\/(fotos|guias|mapas|offline-maps)\//,
          /^\/api\//,
          /^\/status\.json$/,
        ],
        runtimeCaching: [
          {
            // Fotos já vistas continuam aparecendo em modo avião. Só as do nosso servidor: as da
            // Wikimedia chegam sem dizer o tamanho, e o navegador reservaria muito mais espaço
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/fotos/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'bordo-fotos-v1',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 600, purgeOnQuotaError: true },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes('/map-assets/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'bordo-map-assets-v1',
              expiration: {
                maxEntries: 500,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes('/recommendations/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'bordo-recommendations-v5',
              networkTimeoutSeconds: 5,
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 60 * 60 * 24 * 180,
              },
            },
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      // Só para `scripts/build-standalone-html.mjs`, que gera uma prévia em um arquivo único
      output: { inlineDynamicImports: process.env.BORDO_SINGLE_FILE === '1' },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    host: '0.0.0.0',
    allowedHosts: true,
    proxy: {
      ...surpriseProxy,
      '/pb': {
        target: 'http://127.0.0.1:8090',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/pb/, ''),
      },
      '/tiles': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/tiles/, ''),
      },
    },
  },
  preview: {
    port: 4173,
    host: '0.0.0.0',
    allowedHosts: true,
    proxy: {
      ...surpriseProxy,
      '/pb': {
        target: 'http://127.0.0.1:8090',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/pb/, ''),
      },
      '/tiles': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/tiles/, ''),
      },
    },
  },
});
