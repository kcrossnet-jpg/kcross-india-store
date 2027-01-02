import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import {defineConfig, loadEnv} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';
import {mapEnvToRawFirebaseConfig, resolveFirebaseConfig} from './src/utils/firebaseConfig.ts';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), '');
  const localEnvPath = path.resolve(import.meta.dirname, '.env.local');
  const localConfigPath = path.resolve(import.meta.dirname, 'firebase-applet-config.json');
  const exampleConfigPath = path.resolve(import.meta.dirname, 'firebase-applet-config.example.json');

  let dotEnvLocal: Record<string, string> = {};
  if (fs.existsSync(localEnvPath)) {
    try {
      dotEnvLocal = dotenv.parse(fs.readFileSync(localEnvPath, 'utf-8'));
    } catch {
      dotEnvLocal = {};
    }
  }

  let appletJson: Record<string, unknown> = {};
  const configFileToRead = fs.existsSync(localConfigPath)
    ? localConfigPath
    : fs.existsSync(exampleConfigPath)
      ? exampleConfigPath
      : null;
  if (configFileToRead) {
    try {
      appletJson = JSON.parse(fs.readFileSync(configFileToRead, 'utf-8')) as Record<string, unknown>;
    } catch {
      appletJson = {};
    }
  }

  const dotEnvConfig = resolveFirebaseConfig(mapEnvToRawFirebaseConfig(dotEnvLocal), {});
  const hasCompleteDotEnvConfig = Boolean(
    dotEnvConfig.apiKey && dotEnvConfig.projectId && dotEnvConfig.appId
  );

  const verifiedLocalFallback = hasCompleteDotEnvConfig
    ? dotEnvConfig
    : resolveFirebaseConfig(mapEnvToRawFirebaseConfig(dotEnvLocal), appletJson);

  const runtimeEnvConfig = hasCompleteDotEnvConfig
    ? dotEnvConfig
    : resolveFirebaseConfig(
        resolveFirebaseConfig(
          mapEnvToRawFirebaseConfig(process.env),
          mapEnvToRawFirebaseConfig(env)
        ),
        verifiedLocalFallback
      );

  const localFirebaseConfig =
    !hasCompleteDotEnvConfig && fs.existsSync(localConfigPath)
      ? resolveFirebaseConfig(appletJson, runtimeEnvConfig)
      : runtimeEnvConfig;

  return {
    define: {
      __LOCAL_FIREBASE_CONFIG__: JSON.stringify(localFirebaseConfig),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icon.svg'],
        manifest: {
          id: '/',
          name: 'kcross india store — Beauty & Studio',
          short_name: 'kcross india',
          description:
            'Curated beauty, skincare, haircare, fragrance, appliances, and in-store studio services across India.',
          theme_color: '#991B1B',
          background_color: '#FDFBF9',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,woff,woff2}'],
          globIgnores: ['assets/aistudio/*.js', 'assets/aistudio/*.html'],
          navigateFallbackDenylist: [/^\/api\//, /^\/assets\/aistudio\/.*\.(js|html)$/],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
    ],
    build: {
      chunkSizeWarningLimit: 1600,
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
