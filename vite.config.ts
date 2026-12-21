import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Vite derleme ve Vitest test ayarı.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Capacitor, derlenmiş dosyaları uygulama içinden göreli yolla açar.
  base: './',
  build: {
    outDir: 'dist',
    // Modulepreload çoklu dolgusu (polyfill) kapalı: bağlantıları fetch() ile önceden yükleyen bu parça Android
    // WebView'de (modulepreload'u kendisi destekler) zaten çalışmaz; derlemede ağ API'si kalmasın (F1-09,
    // npm run check:offline). Önceden yükleme bağlantıları yine eklenir; desteklemeyen eski WebView'de
    // modüller yalnızca gerektiğinde yüklenir.
    modulePreload: { polyfill: false },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'scripts/**/*.test.mjs'],
  },
});
