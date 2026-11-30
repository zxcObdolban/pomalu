import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const background = '#2b2723';

export default defineConfig({
  base: '/pomalu/',
  server: { host: '0.0.0.0', port: 43123, strictPort: true },
  preview: { host: '0.0.0.0', port: 43123, strictPort: true },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: [
        'favicon.png',
        'apple-touch-icon.png',
        'icon-192.png',
        'icon-512.png',
        'icon-512-maskable.png',
      ],
      manifest: {
        name: 'Помалу — учёба',
        short_name: 'Помалу',
        description: 'Таймер учебных сессий, цель на день и серия.',
        lang: 'ru',
        dir: 'ltr',
        id: '/pomalu/',
        start_url: '/pomalu/',
        scope: '/pomalu/',
        display: 'standalone',
        background_color: background,
        theme_color: background,
        categories: ['education', 'productivity'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        cacheId: 'pomalu-v2',
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff,woff2}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
});
