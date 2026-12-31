// Konum kaynağının platform bağlayıcısı: resmî @capacitor/geolocation eklentisi.
// Telefonda Android konum hizmetini, tarayıcıda (geliştirme) navigator.geolocation'ı kullanır.
// Sürekli izleme yok; konum yalnızca istendiğinde bir kez alınır ve hiçbir yere yazılmaz.
import type { GeolocationPlugin, PermissionStatus } from '@capacitor/geolocation';
import { LocationSourceError, type Fix, type LocationErrorKind, type LocationSource, type PermissionCheck } from './source';

// Bağlayıcının kullandığı eklenti yüzü (testler sahtesini verir).
export type GeolocationApi = Pick<GeolocationPlugin, 'checkPermissions' | 'getCurrentPosition'>;

// Uçak modunda yalnızca uydu kullanıldığı için süre uzun tutuldu.
export const POSITION_OPTIONS = { enableHighAccuracy: true, timeout: 30_000, maximumAge: 30_000 } as const;

// Eklentinin Android hata kodları.
const CODE_DENIED = 'OS-PLUG-GLOC-0003';
const CODE_TIMEOUT = 'OS-PLUG-GLOC-0010';
const CODES_OFF = new Set(['OS-PLUG-GLOC-0007', 'OS-PLUG-GLOC-0009', 'OS-PLUG-GLOC-0016', 'OS-PLUG-GLOC-0017']);
const CODE_SERVICES_OFF = 'OS-PLUG-GLOC-0007';

// Tarayıcıdaki GeolocationPositionError kodları.
const WEB_PERMISSION_DENIED = 1;
const WEB_TIMEOUT = 3;

function errorCode(error: unknown): unknown {
  return error !== null && typeof error === 'object' && 'code' in error ? (error as { code: unknown }).code : undefined;
}

// Eklenti hatasını denetleyicinin hata türüne çevirir.
export function mapLocateError(error: unknown): LocationErrorKind {
  const code = errorCode(error);
  if (code === CODE_DENIED || code === WEB_PERMISSION_DENIED) {
    return 'denied';
  }
  if (typeof code === 'string' && CODES_OFF.has(code)) {
    return 'off';
  }
  if (code === CODE_TIMEOUT || code === WEB_TIMEOUT) {
    return 'timeout';
  }
  return 'unavailable';
}

// İzin durumunu çevirir: kesin ya da yaklaşık konumdan biri verilmişse izin var sayılır.
export function mapPermissionStatus(status: PermissionStatus): PermissionCheck {
  if (status.location === 'granted' || status.coarseLocation === 'granted') {
    return 'granted';
  }
  if (status.location === 'denied' || status.coarseLocation === 'denied') {
    return 'denied';
  }
  return 'prompt';
}

let pluginPromise: Promise<GeolocationApi> | undefined;

// Eklenti ilk kullanımda yüklenir (testlerde ve sunucu tarafı çizimde hiç yüklenmez).
// TUZAK: Capacitor eklenti nesnesi (registerPlugin'in Proxy'si) her özellik adı için bir yöntem döndürür,
// "then" için de. Bu yüzden eklenti hiçbir zaman bir promise'in çözüm değeri olmamalı (then dönüşü,
// async dönüşü, await edilen değer): JavaScript onu "thenable" sanıp proxy.then(...) çağırır ve promise
// sonsuza dek askıda kalır. Yükleyici, eklentiyi saran düz bir nesne döndürür.
function loadPlugin(): Promise<GeolocationApi> {
  pluginPromise ??= import('@capacitor/geolocation').then(
    ({ Geolocation }): GeolocationApi => ({
      checkPermissions: () => Geolocation.checkPermissions(),
      getCurrentPosition: (options) => Geolocation.getCurrentPosition(options),
    }),
  );
  return pluginPromise;
}

export function createCapacitorLocationSource(load: () => Promise<GeolocationApi> = loadPlugin): LocationSource {
  // Yoklama: check() ve locate() aynı kuralı kullanır.
  async function check(): Promise<PermissionCheck> {
    try {
      const plugin = await load();
      return mapPermissionStatus(await plugin.checkPermissions());
    } catch (error) {
      return errorCode(error) === CODE_SERVICES_OFF ? 'off' : 'prompt';
    }
  }

  return {
    check,
    async locate(): Promise<Fix> {
      try {
        const plugin = await load();
        const position = await plugin.getCurrentPosition(POSITION_OPTIONS);
        return {
          lat: position.coords.latitude,
          lon: position.coords.longitude,
          accuracy: position.coords.accuracy,
        };
      } catch (error) {
        const kind = mapLocateError(error);
        // Eklenti konum isterken konum servisine bakmaz: servis kapalıyken de zaman aşımı ya da alınamadı dönebilir.
        // Nedeni yalnız yoklama söyler. "denied" yoklanmaz: yoklama izne bakmadan "off" der ve izin reddini ezer.
        if ((kind === 'timeout' || kind === 'unavailable') && (await check()) === 'off') {
          throw new LocationSourceError('off');
        }
        throw new LocationSourceError(kind);
      }
    },
  };
}
