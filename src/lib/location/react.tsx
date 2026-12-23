// Konumun React bağlantısı: sağlayıcı ve useLocation kancası (useSyncExternalStore üzerine).
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createCapacitorLocationSource } from './capacitor';
import {
  IDLE_STATE,
  createLocationController,
  type LocationController,
  type LocationState,
} from './controller';
import type { LocationSource } from './source';

export interface LocationApi
  extends LocationState, Pick<LocationController, 'setRadius' | 'setKind' | 'setStatus' | 'resetFilters'> {
  request: () => void;
  refresh: () => void;
  requestFresh: LocationController['requestFresh'];
}

const noop = () => {};

// Sağlayıcı yokken (ör. tek ekranın sunucu tarafı çizimi): konum yok, hiçbir şey yapmaz.
const inertApi: LocationApi = {
  ...IDLE_STATE,
  request: noop,
  refresh: noop,
  requestFresh: () => Promise.resolve(null),
  setRadius: noop,
  setKind: noop,
  setStatus: noop,
  resetFilters: noop,
};

const LocationContext = createContext<LocationController | null>(null);

interface LocationProviderProps {
  children: ReactNode;
  // Testler için sahte kaynak.
  source?: LocationSource;
  // Testler ve sunucu tarafı çizim için başlangıç durumu; verilirse açılış yoklaması yapılmaz.
  initialState?: LocationState;
  // Testler için hazır denetleyici.
  controller?: LocationController;
}

export function LocationProvider({ children, source, initialState, controller }: LocationProviderProps) {
  // Denetleyici uygulama açılışında bir kez kurulur.
  const [value] = useState<LocationController>(
    () => controller ?? createLocationController({ source: source ?? createCapacitorLocationSource(), initialState }),
  );
  const skipInit = controller === undefined && initialState !== undefined;

  // Açılışta yalnızca izin yoklanır; init() bir kez çalışır.
  useEffect(() => {
    if (!skipInit) {
      void value.init();
    }
  }, [value, skipInit]);

  // Uygulama öne gelince izin yeniden yoklanır, gerekirse konum yenilenir.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void value.handleVisible();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [value]);

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

const subscribeNone = () => noop;
const getIdle = () => IDLE_STATE;

export function useLocation(): LocationApi {
  const controller = useContext(LocationContext);
  const state = useSyncExternalStore(
    controller?.subscribe ?? subscribeNone,
    controller?.getState ?? getIdle,
    controller?.getState ?? getIdle,
  );
  if (!controller) {
    return inertApi;
  }
  return {
    ...state,
    request: () => {
      void controller.request();
    },
    refresh: () => {
      void controller.refresh();
    },
    requestFresh: controller.requestFresh,
    setRadius: controller.setRadius,
    setKind: controller.setKind,
    setStatus: controller.setStatus,
    resetFilters: controller.resetFilters,
  };
}
