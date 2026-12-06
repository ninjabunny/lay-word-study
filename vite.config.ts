import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate', // new deploys activate on next launch, no prompt
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'Word Study',
        short_name: 'Word Study',
        description: 'Read the New Testament with every word linked to its Greek lemma, BDAG and Kittel.',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#fafaf7',
        theme_color: '#1f3a5f',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell + the word index are precached (versioned per deploy).
        globPatterns: ['**/*.{html,js,css,png,svg}', 'data/lex-index.json'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            // Chapters and definition shards: served from cache instantly once
            // seen (works offline), refreshed in the background when online.
            urlPattern: ({ url }) => url.pathname.includes('/data/') && url.pathname.endsWith('.json'),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'wordstudy-data',
              expiration: { maxEntries: 1000 },
            },
          },
        ],
      },
    }),
  ],
});
