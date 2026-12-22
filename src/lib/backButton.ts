// Android geri tuşu / geri hareketi: önce açık sayfayı (işaret sayfası) kapatır; açık sayfa yoksa uygulama içinde bir
// ekran geri gider, ilk ekranda uygulamayı küçültür.
// Capacitor çekirdeği geri tuşunu işlemez; bu iş resmî App eklentisiyle yapılır. Web'de tarayıcının kendi geri
// düğmesi zaten çalıştığı için hiçbir şey kaydedilmez.
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { closeOpenOverlay } from './overlay';

export interface BackButtonState {
  // WebView geçmişinde geri gidilecek giriş var mı (eklentinin bildirdiği değer).
  canGoBack: boolean;
}

export interface BackButtonActions {
  // Açık sayfa varsa kapatır ve true döndürür.
  closeOverlay: () => boolean;
  goBack: () => void;
  minimize: () => void;
}

// Saf karar: açık sayfa varsa yalnızca o kapanır; yoksa geri gidilebiliyorsa bir geçmiş girişi geri, değilse uygulamayı küçült.
export function handleBackButton(state: BackButtonState, actions: BackButtonActions): void {
  if (actions.closeOverlay()) {
    return;
  }
  if (state.canGoBack) {
    actions.goBack();
  } else {
    actions.minimize();
  }
}

const noop = () => {};

// Açılışta bir kez çağrılır; dönen işlev dinleyiciyi kaldırır. Yalnızca yerel (Android) platformda etkindir.
export function registerBackButton(): () => void {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) {
    return noop;
  }

  // Kayıt eşzamansızdır; temizlik kayıt bitmeden gelirse (ör. StrictMode'un çift çağrısı) dinleyici hemen kaldırılır.
  let disposed = false;
  let removeListener: (() => void) | undefined;

  const actions: BackButtonActions = {
    closeOverlay: closeOpenOverlay,
    // history.back() popstate üretir; gezinme sağlayıcısı ekranı ve kaydırma konumunu geri yükler.
    goBack: () => window.history.back(),
    minimize: () => {
      App.minimizeApp().catch(() => {
        // Küçültme başarısız olursa yapılacak başka bir şey yok.
      });
    },
  };

  App.addListener('backButton', (event) => handleBackButton(event, actions))
    .then((handle) => {
      const remove = () => {
        handle.remove().catch(() => {
          // Kaldırma başarısız olursa yok sayılır.
        });
      };
      if (disposed) {
        remove();
      } else {
        removeListener = remove;
      }
    })
    .catch(() => {
      // Eklenti yoksa ya da kayıt reddedilirse uygulama geri tuşu desteği olmadan çalışmayı sürdürür.
    });

  return () => {
    disposed = true;
    removeListener?.();
    removeListener = undefined;
  };
}
