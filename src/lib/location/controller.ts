// Konum denetleyicisi: arayüzden bağımsız durum. Konum yalnızca bellekte durur; hiçbir yere yazılmaz.
// - init(): yalnızca izni yoklar; izin varsa sessizce konum alır, yoksa konum istemez (pencere açılmaz).
// - request(): kullanıcı düğmeye bastı; konum istenir (izin penceresini Android'de eklenti açar).
// - refresh(): elle yenileme.
// - requestFresh(): bir noktayı yazmak için konum: 60 saniyeden yeni ve kaba olmayan konum bellekteyse o, yoksa istenip
//   alınan. Alınamazsa null döner; bellekteki eski ya da kaba konum hiçbir hâlde verilmez.
// - handleVisible(): uygulama öne gelince izin yeniden yoklanır; izin geri alınmışsa konum silinir,
//   izin varsa ve konum yoksa ya da 60 saniyeden eskiyse yeniden alınır.
//   İzin varsa ve konum yeniden istenmiyorsa off durumu ready olur: yoklama konum servisini açık bulmuştur.
// - Aynı anda tek konum isteği çalışır; üst üste çağrılar onu bekler.
// - Yenileme başarısız olsa da son iyi konum bellekte kalır.
// - Emniyet: açılış yoklaması 3 saniyede dönmezse düğme gösterilir (prompt); konum isteği 40 saniyede
//   sonuçlanmazsa zaman aşımı sayılır. Ekran hiçbir zaman çıkışsız kalmaz.
import { DEFAULT_FILTERS, type NearbyFilters } from '../../data/atlas/nearby';
import { errorKindOf, type Fix, type LocationErrorKind, type LocationSource, type PermissionCheck } from './source';

export type LocationStatus = 'idle' | 'prompt' | 'denied' | 'off' | 'locating' | 'ready' | 'error';

export interface LocationPosition {
  lat: number;
  lon: number;
  // Metre.
  accuracy: number;
  // Alındığı an (ms, Unix zamanı).
  at: number;
}

export interface LocationState {
  status: LocationStatus;
  position: LocationPosition | null;
  errorKind: LocationErrorKind | null;
  // Yakınımda yarıçapı (km); yalnızca bellekte, açılışta varsayılan.
  radiusKm: RadiusKm;
  // Yakınımda'nın tür ve durum süzgeci; yarıçap gibi yalnızca bellekte, açılışta ikisi de "Hepsi".
  filters: NearbyFilters;
}

export const RADIUS_OPTIONS = [5, 20, 50, 100] as const;
export type RadiusKm = (typeof RADIUS_OPTIONS)[number];
export const DEFAULT_RADIUS_KM: RadiusKm = 20;

// Öne gelişte konumun yenilenmesi için gereken en az yaş.
export const STALE_AFTER_MS = 60_000;

// Açılış yoklamasının en uzun bekleme süresi; dolarsa durum prompt olur (düğme görünür).
export const CHECK_TIMEOUT_MS = 3_000;

// Konum isteğinin en uzun bekleme süresi; dolarsa timeout hatası sayılır ve yeni istek yapılabilir.
// Kaynağın kendi süre sınırından (30 sn) uzun tutuldu; bu yalnızca hiç dönmeyen istek için emniyettir.
export const LOCATE_TIMEOUT_MS = 40_000;

// Bu doğruluktan (metre) kötüsü "yaklaşık konum" sayılır.
export const COARSE_ACCURACY_M = 1000;

export const IDLE_STATE: LocationState = Object.freeze({
  status: 'idle',
  position: null,
  errorKind: null,
  radiusKm: DEFAULT_RADIUS_KM,
  filters: DEFAULT_FILTERS,
});

export interface LocationController {
  getState(): LocationState;
  subscribe(listener: () => void): () => void;
  init(): Promise<void>;
  request(): Promise<void>;
  refresh(): Promise<void>;
  requestFresh(): Promise<LocationPosition | null>;
  handleVisible(): Promise<void>;
  setRadius(radiusKm: RadiusKm): void;
  setKind(kind: NearbyFilters['kind']): void;
  setStatus(status: NearbyFilters['status']): void;
  resetFilters(): void;
  dispose(): void;
}

export interface LocationControllerOptions {
  source: LocationSource;
  now?: () => number;
  initialState?: LocationState;
}

// Tek konum isteğinin sonucu: konum, kaynak hatası ya da süre sınırı.
type LocateOutcome = { kind: 'fix'; fix: Fix } | { kind: 'error'; error: unknown } | { kind: 'timeout' };

export function isRadius(value: number): value is RadiusKm {
  return (RADIUS_OPTIONS as readonly number[]).includes(value);
}

// Kaynaktan gelen hata türünün karşılığı olan durum.
function statusForError(kind: LocationErrorKind): LocationStatus {
  if (kind === 'denied') {
    return 'denied';
  }
  if (kind === 'off') {
    return 'off';
  }
  return 'error';
}

export function createLocationController({
  source,
  now = () => Date.now(),
  initialState,
}: LocationControllerOptions): LocationController {
  let state: LocationState = initialState ?? IDLE_STATE;
  const listeners = new Set<() => void>();
  let initPromise: Promise<void> | undefined;
  let locating: Promise<void> | undefined;

  function setState(patch: Partial<LocationState>) {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) {
      listener();
    }
  }

  function setFilters(patch: Partial<NearbyFilters>) {
    const filters = { ...state.filters, ...patch };
    if (filters.kind !== state.filters.kind || filters.status !== state.filters.status) {
      setState({ filters });
    }
  }

  // Tek konum isteği; sürüyorsa aynısı döner. 40 saniyede sonuçlanmazsa zaman aşımı sayılır;
  // geç gelen sonuç (başarı ya da hata) yok sayılır.
  function locate(): Promise<void> {
    if (locating) {
      return locating;
    }
    setState({ status: 'locating', errorKind: null });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<LocateOutcome>((resolve) => {
      timer = setTimeout(() => resolve({ kind: 'timeout' }), LOCATE_TIMEOUT_MS);
    });
    const attempt = source.locate().then(
      (fix): LocateOutcome => ({ kind: 'fix', fix }),
      (error: unknown): LocateOutcome => ({ kind: 'error', error }),
    );
    const current: Promise<void> = Promise.race([attempt, timedOut])
      .then((outcome) => {
        clearTimeout(timer);
        if (outcome.kind === 'fix') {
          const { fix } = outcome;
          setState({
            status: 'ready',
            errorKind: null,
            position: { lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy, at: now() },
          });
          return;
        }
        if (outcome.kind === 'timeout') {
          // Son iyi konum kalır.
          setState({ status: 'error', errorKind: 'timeout' });
          return;
        }
        const kind = errorKindOf(outcome.error);
        // İzin reddedildiyse eski konum da kullanılmaz; diğer hatalarda son iyi konum kalır.
        setState({
          status: statusForError(kind),
          errorKind: kind,
          position: kind === 'denied' ? null : state.position,
        });
      })
      .finally(() => {
        if (locating === current) {
          locating = undefined;
        }
      });
    locating = current;
    return current;
  }

  // Açılış yoklamasının sonucunu uygular (süre sınırından sonra gelse de).
  // Kullanıcı bu arada düğmeye bastıysa (locating, ready, error, denied, off) onun sonucu ezilmez.
  function applyInitialCheck(permission: PermissionCheck): Promise<void> | undefined {
    const untouched = state.status === 'idle' || state.status === 'prompt';
    if (permission === 'granted') {
      if (locating) {
        return locating;
      }
      return untouched ? locate() : undefined;
    }
    if (untouched) {
      setState({ status: permission, errorKind: null });
    }
    return undefined;
  }

  async function safeCheck(): Promise<PermissionCheck> {
    try {
      return await source.check();
    } catch {
      return 'prompt';
    }
  }

  return {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    init() {
      // Bir kez çalışır (StrictMode'un çift etkisi ikinci yoklamayı başlatmaz).
      // Yoklama 3 saniyede dönmezse düğme gösterilir; konum kendiliğinden istenmez.
      initPromise ??= new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          if (state.status === 'idle') {
            setState({ status: 'prompt', errorKind: null });
          }
          resolve();
        }, CHECK_TIMEOUT_MS);
        void safeCheck().then(async (permission) => {
          clearTimeout(timer);
          await applyInitialCheck(permission);
          resolve();
        });
      });
      return initPromise;
    },

    request: () => locate(),

    refresh: () => locate(),

    async requestFresh() {
      const before = state.position;
      const age = before ? now() - before.at : Infinity;
      // Kaba konumda ekran "yeniden dene" der: basış yeni istek olmalıdır.
      if (before && before.accuracy <= COARSE_ACCURACY_M && age >= 0 && age < STALE_AFTER_MS) {
        return before;
      }
      await locate();
      return state.position === before ? null : state.position;
    },

    async handleVisible() {
      if (locating) {
        return locating;
      }
      const permission = await safeCheck();
      if (permission === 'granted') {
        const position = state.position;
        if (position === null || now() - position.at > STALE_AFTER_MS) {
          await locate();
        } else if (state.status === 'off') {
          // Konum servisi kapalıyken yoklama "izin var" demez: servis açık. Eldeki konum taze, yeniden istenmez.
          setState({ status: 'ready', errorKind: null });
        }
        return;
      }
      if (permission === 'off') {
        // Konum servisi kapandı: son iyi konum kalır; konum yoksa durum güncellenir.
        if (state.position === null && state.status !== 'locating') {
          setState({ status: 'off', errorKind: null });
        }
        return;
      }
      // İzin geri alındı ya da yeniden sorulacak: bellekteki konum silinir.
      setState({ status: permission, position: null, errorKind: null });
    },

    setRadius(radiusKm) {
      if (isRadius(radiusKm) && radiusKm !== state.radiusKm) {
        setState({ radiusKm });
      }
    },

    setKind: (kind) => setFilters({ kind }),

    setStatus: (status) => setFilters({ status }),

    resetFilters: () => setFilters(DEFAULT_FILTERS),

    dispose() {
      listeners.clear();
    },
  };
}
