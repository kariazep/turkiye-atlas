// Ayar eklentisinin JavaScript yüzü (android/…/AtlasSettingsPlugin.java). Eklenti yalnızca telefonda vardır; başka yerde
// ayar düğmesi çizilmez ve hiçbir çağrı yapılmaz.
import { Capacitor, registerPlugin } from '@capacitor/core';

// Sayfa açılınca çözülür; açılamazsa "settings-unavailable" koduyla reddeder.
export interface PhoneSettingsApi {
  // Uygulamanın telefondaki kendi ayar sayfası (izinler burada).
  openApp(): Promise<unknown>;
  // Telefonun konum ayarları (konum servisini açma).
  openLocation(): Promise<unknown>;
}

const registered = registerPlugin<PhoneSettingsApi>('AtlasSettings');

// TUZAK: eklenti nesnesi (Proxy) hiçbir promise'in çözüm değeri olmamalı (src/lib/backup/exporter.ts'teki not); dışarıya
// yalnızca yöntemlerini saran bu düz nesne verilir.
const atlasSettings: PhoneSettingsApi = {
  openApp: () => registered.openApp(),
  openLocation: () => registered.openLocation(),
};

export function platformPhoneSettings(): PhoneSettingsApi | null {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform() ? atlasSettings : null;
}
