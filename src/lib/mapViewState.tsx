// Haritaların görünümü: yaklaşma yığını ve seçili işaret; yalnızca bellekte, uygulama açıkken.
// Bir kayda gidip geri dönünce kaybolmasın diye ekranın dışında tutulur; diske, tarayıcı deposuna ya da adrese yazılmaz.
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { ZoomState } from './map/zoom';

export interface MapViewState {
  // Harita kimliğine göre (ör. il ve bölüm). Hiç dokunulmamış harita yer almaz.
  readonly zooms: Readonly<Record<string, ZoomState>>;
}

export const INITIAL_MAP_VIEW: MapViewState = Object.freeze({
  zooms: Object.freeze({}),
});

export interface MapViewStore {
  getState: () => MapViewState;
  subscribe: (listener: () => void) => () => void;
  setZoom: (mapId: string, zoom: ZoomState) => void;
}

export function createMapViewStore(): MapViewStore {
  let state = INITIAL_MAP_VIEW;
  const listeners = new Set<() => void>();
  const update = (next: MapViewState) => {
    state = next;
    for (const listener of [...listeners]) {
      listener();
    }
  };
  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setZoom: (mapId, zoom) => {
      if (state.zooms[mapId] !== zoom) {
        update({ ...state, zooms: { ...state.zooms, [mapId]: zoom } });
      }
    },
  };
}

// Sağlayıcı yokken (ör. tek ekranın sunucu tarafı çizimi) kullanılan, hiçbir yere bağlı olmayan depo.
const fallbackStore = createMapViewStore();

const MapViewContext = createContext<MapViewStore>(fallbackStore);

interface MapViewProviderProps {
  children: ReactNode;
  // Testler için hazır depo.
  store?: MapViewStore;
}

export function MapViewProvider({ children, store }: MapViewProviderProps) {
  // Depo uygulama açılışında bir kez kurulur; ekranlar değişse de yaşar.
  const [value] = useState<MapViewStore>(() => store ?? createMapViewStore());
  return <MapViewContext.Provider value={value}>{children}</MapViewContext.Provider>;
}

export type MapViewApi = MapViewState & Pick<MapViewStore, 'setZoom'>;

export function useMapView(): MapViewApi {
  const store = useContext(MapViewContext);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  return { ...state, setZoom: store.setZoom };
}
