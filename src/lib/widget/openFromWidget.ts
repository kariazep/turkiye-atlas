// Widget'a dokununca açılan ekran. Dokunuş App eklentisinin "appUrlOpen" olayıyla gelir; uygulama kapalıyken yapılanı da
// eklenti, dinleyici gelene kadar saklayıp aynı olayla bildirir. Aynı adresi başka bir uygulama da gönderebilir: yalnızca
// iki ekran açılır, hiçbir şey değişmez. Adres hiçbir yere yazılmaz.
import { App } from '@capacitor/app';
import type { Navigation } from '../navigation';
import { isOverlayOpen } from '../overlay';
import { formatRoute, parseRoute, sameRoute, type Route } from '../route';
import { widgetsAvailable } from './plugin';

// Widget'ın adreslerinin başı (android/…/AtlasWidgetProvider.java); sonrası ekranın adresidir, "#/" olmadan.
export const WIDGET_URL_PREFIX = 'tr.kisisel.turkiyeatlasi://widget/';

// En uzun kayıt adresi 100 harf dolayındadır.
const MAX_URL_LENGTH = 200;

// Adresin açtığı ekran: Harita ya da bir kayıt; başka her adreste null. Yalnızca adresin kendi yazımı geçer: sorgu,
// fazladan parça ve başka yazım, rota geri yazılınca tutmaz. Atlasın kimliklerinde % yoktur, gizlenmiş yazımdır.
export function routeFromWidgetUrl(url: unknown): Route | null {
  if (typeof url !== 'string' || !url.startsWith(WIDGET_URL_PREFIX) || url.length > MAX_URL_LENGTH || url.includes('%')) {
    return null;
  }
  const hash = `#/${url.slice(WIDGET_URL_PREFIX.length)}`;
  try {
    const route = parseRoute(hash);
    return (route.name === 'map' || route.name === 'record') && formatRoute(route) === hash ? route : null;
  } catch {
    // Yazıya çevrilemeyen adres (eşi olmayan vekil karakter) geri yazılırken hata verir.
    return null;
  }
}

// Gelen adresleri dinler; dönen işlev dinleyiciyi kaldırır.
export type ListenForUrls = (onUrl: (url: unknown) => void) => () => void;

const listenOnPhone: ListenForUrls = (onUrl) => {
  // Eklenti yoksa dokunuş yalnızca uygulamayı öne getirir.
  const handle = App.addListener('appUrlOpen', (event) => onUrl(event.url)).catch(() => null);
  return () => {
    handle
      .then((listener) => listener?.remove())
      .catch(() => {
        // Kaldırma başarısız olursa yok sayılır.
      });
  };
};

// Açılışta bir kez çağrılır; dönen işlev dinlemeyi bırakır. Yalnızca telefonda etkindir. listen'i yalnızca testler
// verir.
export function registerWidgetTaps(
  { navigate, peek }: Pick<Navigation, 'navigate' | 'peek'>,
  listen: ListenForUrls | null = widgetsAvailable() ? listenOnPhone : null,
): (() => void) | undefined {
  if (listen === null) {
    return undefined;
  }

  // Widget'a dokunmak için uygulamadan çıkmak gerekir. Açılıştan beri sayfa hiç gizlenmediyse gelen dokunuş uygulamayı
  // açandır; gizlendiyse açık uygulamaya, kaldığı yerdeyken gelmiştir.
  let opening = true;
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      opening = false;
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  const stopListening = listen((url) => {
    const route = routeFromWidgetUrl(url);
    // Açık sayfada yazılan durur: dokunuş yalnızca uygulamayı öne getirmiştir.
    if (route === null || isOverlayOpen()) {
      return;
    }
    const { route: current, moved } = peek();
    if (!sameRoute(route, current)) {
      navigate(route, { replace: opening && !moved });
    }
  });

  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    stopListening();
  };
}
