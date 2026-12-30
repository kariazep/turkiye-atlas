// Açılış sırası: sistemin yazı boyu ölçülür, ayarlar okunur, görünüm uygulanır, sonra ilk çizim yapılır. Koyu temayı
// seçen kişi ilk ekranı açık zeminde görmesin diye okuma beklenir; ama yavaş ya da bozuk bir ayar dosyası açılışı
// geciktirmez.
import type { PrefsController } from './prefs/controller';

// Ayarların okunması en çok bu kadar beklenir (milisaniye).
export const PREFS_WAIT_MS = 300;

export interface BootSteps {
  controller: Pick<PrefsController, 'load'>;
  // Sistemin yazı boyunu ölçüp kök öğeye yazar (src/lib/textZoom.ts).
  measureTextZoom: () => void;
  // Görünümü uygular ve sonraki değişikliklere bağlar: geç okunan ayar da okununca uygulanır.
  bindAppearance: () => void;
  render: () => void;
}

export async function boot({ controller, measureTextZoom, bindAppearance, render }: BootSteps): Promise<void> {
  try {
    measureTextZoom();
  } catch {
    // Ölçülemezse temadaki varsayılan kalır; ekran yine çizilir.
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, PREFS_WAIT_MS);
  });
  // Okuma hatası beklemeyi bitirir; uygulama varsayılan görünümle açılır.
  await Promise.race([controller.load().catch(() => {}), timeout]);
  clearTimeout(timer);
  try {
    bindAppearance();
  } catch {
    // Görünüm uygulanamazsa ekran yine çizilir. O oturumda görünüm değişiklikleri kaydedilir ama uygulanmayabilir:
    // hata, değişikliklere bağlanmadan önce çıkmış olabilir.
  }
  render();
}
