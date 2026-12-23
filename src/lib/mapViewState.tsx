// Haritaların görünümü: Liste ya da Harita seçimi, yaklaşma yığını, seçili işaret, seçili il ve Yol üstü'nün seçimleri;
// yalnızca bellekte, uygulama açıkken.
// Bir kayda gidip geri dönünce kaybolmasın diye ekranın dışında tutulur; diske, tarayıcı deposuna ya da adrese yazılmaz.
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import { DEFAULT_FILTERS, type NearbyFilters } from '../data/atlas/nearby';
import { DEFAULT_NEAR_KM, type NearKm } from './corridor';
import type { ZoomState } from './map/zoom';
import type { Section } from './route';
import { ROW_STEP } from './searchState';

export type ViewMode = 'list' | 'map';

// Yol üstü'nün seçimleri.
export interface CorridorChoices {
  // Plaka; null: "İl seç". undefined: henüz seçim yapılmadı, bulunulan il önerilebilir.
  readonly from: number | null | undefined;
  readonly to: number | null;
  // Güzergâhtaki iller; iki uç seçilmeden boş.
  readonly chain: readonly number[];
  readonly nearKm: NearKm;
  readonly filters: NearbyFilters;
  readonly view: ViewMode;
  // Listede en çok kaç kayıt satırı çizilir.
  readonly rowLimit: number;
}

export interface MapViewState {
  // Harita kimliğine göre (ör. il ve bölüm). Hiç dokunulmamış harita yer almaz.
  readonly zooms: Readonly<Record<string, ZoomState>>;
  // İl sayfasında bölüme göre, bütün illerde ortak. Seçim yapılmamış bölüm yer almaz: liste.
  readonly sectionViews: Readonly<Partial<Record<Section, ViewMode>>>;
  // Yakınımda'nın görünümü.
  readonly nearbyView: ViewMode;
  // Rotam'ın görünümü.
  readonly itineraryView: ViewMode;
  // Harita sekmesinde seçili ilin plakası; null: Türkiye'nin tamamı.
  readonly mapProvince: number | null;
  readonly corridor: CorridorChoices;
}

export const INITIAL_MAP_VIEW: MapViewState = Object.freeze({
  zooms: Object.freeze({}),
  sectionViews: Object.freeze({}),
  nearbyView: 'list',
  itineraryView: 'list',
  mapProvince: null,
  corridor: Object.freeze({
    from: undefined,
    to: null,
    chain: [],
    nearKm: DEFAULT_NEAR_KM,
    filters: DEFAULT_FILTERS,
    view: 'list',
    rowLimit: ROW_STEP,
  }),
});

export interface MapViewStore {
  getState: () => MapViewState;
  subscribe: (listener: () => void) => () => void;
  setZoom: (mapId: string, zoom: ZoomState) => void;
  setSectionView: (section: Section, mode: ViewMode) => void;
  setNearbyView: (mode: ViewMode) => void;
  setItineraryView: (mode: ViewMode) => void;
  setMapProvince: (plate: number | null) => void;
  // Yalnızca verilen alanlar değişir.
  setCorridor: (patch: Partial<CorridorChoices>) => void;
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
    setSectionView: (section, mode) => {
      if ((state.sectionViews[section] ?? 'list') !== mode) {
        update({ ...state, sectionViews: { ...state.sectionViews, [section]: mode } });
      }
    },
    setNearbyView: (mode) => {
      if (state.nearbyView !== mode) {
        update({ ...state, nearbyView: mode });
      }
    },
    setItineraryView: (mode) => {
      if (state.itineraryView !== mode) {
        update({ ...state, itineraryView: mode });
      }
    },
    setMapProvince: (plate) => {
      if (state.mapProvince !== plate) {
        update({ ...state, mapProvince: plate });
      }
    },
    setCorridor: (patch) => update({ ...state, corridor: { ...state.corridor, ...patch } }),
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

export type MapViewApi = MapViewState & Omit<MapViewStore, 'getState' | 'subscribe'>;

export function useMapView(): MapViewApi {
  const store = useContext(MapViewContext);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const { setZoom, setSectionView, setNearbyView, setItineraryView, setMapProvince, setCorridor } = store;
  return { ...state, setZoom, setSectionView, setNearbyView, setItineraryView, setMapProvince, setCorridor };
}
