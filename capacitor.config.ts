import type { CapacitorConfig } from '@capacitor/cli';

// Uygulamanın açıldığı en eski WebView'in Chromium ana sürümü. Derlenen kod bundan eskisinde büyük olasılıkla çalışmaz.
// Derleme hedefi (vite.config.ts), index.html'e eklenen sürüm denetimi (src/lib/updatePage.ts) ve aşağıdaki Capacitor
// ayarı bu sayıdan kurulur.
export const MIN_WEBVIEW_VERSION = 111;
// Daha eski WebView'de denetim betiğinin yönlendirdiği sayfa; dist köküne derleme sırasında üretilir.
export const UPDATE_PAGE = 'update-webview.html';

const config: CapacitorConfig = {
  appId: 'tr.kisisel.turkiyeatlasi',
  appName: 'Türkiye Atlası',
  webDir: 'dist',
  android: {
    // Capacitor bu ayarla yalnızca günlüğe (logcat) hata satırı yazar; uygulamayı engellemez. Engellemeyi index.html'deki
    // denetim betiği yapar. server.errorPath bilerek yok: Capacitor sürümü WebView paketinin adından okur, bazı
    // telefonlarda bu ad Chromium sürümü değildir ve güncel telefon hata sayfasında kalırdı
    // (ionic-team/capacitor, hata kaydı 8811).
    minWebViewVersion: MIN_WEBVIEW_VERSION,
  },
  plugins: {
    // Android'de kenardan kenara görünüm: Capacitor'ın önerdiği "native" kip,
    // viewport-fit=cover ile env(safe-area-inset-*) değerlerini doğru doldurur.
    SystemBars: {
      insetsHandling: 'native',
      // index.html'deki viewport-fit=cover ile aynı; açılışta sayfa kaymasını önler.
      initialViewportFitValueHint: 'cover',
      // Açılış değeri: atlas açık temayla açılır, kâğıt zemin üzerinde koyu simgeler. Tema seçimi okununca
      // src/lib/appearance.ts çalışırken değiştirir. Eski WebView'de (sayfa çubukların altına uzanmaz) biçim temayı değil
      // telefonun kipini izler.
      style: 'LIGHT',
    },
  },
};

export default config;
