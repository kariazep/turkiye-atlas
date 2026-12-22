import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'tr.kisisel.turkiyeatlasi',
  appName: 'Türkiye Atlası',
  webDir: 'dist',
  plugins: {
    // Android'de kenardan kenara görünüm: Capacitor'ın önerdiği "native" kip,
    // viewport-fit=cover ile env(safe-area-inset-*) değerlerini doğru doldurur.
    SystemBars: {
      insetsHandling: 'native',
      // index.html'deki viewport-fit=cover ile aynı; açılışta sayfa kaymasını önler.
      initialViewportFitValueHint: 'cover',
      // Açılış değeri: atlas açık temayla açılır, kâğıt zemin üzerinde koyu simgeler. Tema seçimi okununca
      // src/lib/appearance.ts çalışırken değiştirir.
      style: 'LIGHT',
    },
  },
};

export default config;
