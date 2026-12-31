import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // 'prompt': la versión nueva se instala cuando el usuario lo decide (no recarga la página en pleno uso, p. ej. escaneando).
      registerType: 'prompt',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'icons/*.png'],
      manifest: {
        name: 'PvP Academy',
        short_name: 'PvP Academy',
        description: 'Rankings, IVs y equipos de PvP de Pokémon GO para el grupo',
        lang: 'es',
        theme_color: '#14162b',
        background_color: '#000000',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          // Logo GO BAQ Squad; la versión maskable deja margen para los íconos redondos de Android
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        runtimeCaching: [
          // Datos del meta: primero la red (para ver las actualizaciones al instante);
          // si no hay conexión o tarda más de 4 s, la copia guardada.
          { urlPattern: /\/data\/.*\.json$/, handler: 'NetworkFirst', options: { cacheName: 'pvp-data', networkTimeoutSeconds: 4 } },
          {
            urlPattern: /^https:\/\/raw\.githubusercontent\.com\/PokeAPI\/sprites\//,
            handler: 'CacheFirst',
            options: { cacheName: 'sprites', expiration: { maxEntries: 1500, maxAgeSeconds: 60 * 60 * 24 * 60 } },
          },
        ],
      },
    }),
  ],
});
