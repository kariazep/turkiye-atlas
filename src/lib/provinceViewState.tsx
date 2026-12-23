// İl sayfasındaki sıralama ve ilçe seçimi: yalnızca bellekte, uygulama açıkken.
// Bir kayda gidip geri dönünce kaybolmasın diye ekranın dışında tutulur; diske, tarayıcı deposuna ya da adrese yazılmaz.
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { ProvinceSort } from './provinceSort';
import type { Section } from './route';

export interface ProvinceViewState {
  // Bölüme göre, bütün illerde ortak. Seçim yapılmamış bölüm yer almaz.
  readonly sorts: Readonly<Partial<Record<Section, ProvinceSort>>>;
  // İl ve bölüme göre (districtKey). "Tüm ilçeler" seçiliyken yer almaz.
  readonly districts: Readonly<Record<string, string>>;
}

export const INITIAL_PROVINCE_VIEW: ProvinceViewState = Object.freeze({
  sorts: Object.freeze({}),
  districts: Object.freeze({}),
});

const districtKey = (plate: number, section: Section) => `${plate}/${section}`;

export function chosenDistrict(state: ProvinceViewState, plate: number, section: Section): string | null {
  return state.districts[districtKey(plate, section)] ?? null;
}

export interface ProvinceViewStore {
  getState: () => ProvinceViewState;
  subscribe: (listener: () => void) => () => void;
  setSort: (section: Section, sort: ProvinceSort) => void;
  // null: "Tüm ilçeler".
  setDistrict: (plate: number, section: Section, district: string | null) => void;
}

export function createProvinceViewStore(): ProvinceViewStore {
  let state = INITIAL_PROVINCE_VIEW;
  const listeners = new Set<() => void>();
  const update = (next: ProvinceViewState) => {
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
    setSort: (section, sort) => {
      if (state.sorts[section] !== sort) {
        update({ ...state, sorts: { ...state.sorts, [section]: sort } });
      }
    },
    setDistrict: (plate, section, district) => {
      if (chosenDistrict(state, plate, section) === district) {
        return;
      }
      const districts = { ...state.districts };
      if (district === null) {
        delete districts[districtKey(plate, section)];
      } else {
        districts[districtKey(plate, section)] = district;
      }
      update({ ...state, districts });
    },
  };
}

// Sağlayıcı yokken (ör. tek ekranın sunucu tarafı çizimi) kullanılan, hiçbir yere bağlı olmayan depo.
const fallbackStore = createProvinceViewStore();

const ProvinceViewContext = createContext<ProvinceViewStore>(fallbackStore);

interface ProvinceViewProviderProps {
  children: ReactNode;
  // Testler için hazır depo.
  store?: ProvinceViewStore;
}

export function ProvinceViewProvider({ children, store }: ProvinceViewProviderProps) {
  // Depo uygulama açılışında bir kez kurulur; ekranlar değişse de yaşar.
  const [value] = useState<ProvinceViewStore>(() => store ?? createProvinceViewStore());
  return <ProvinceViewContext.Provider value={value}>{children}</ProvinceViewContext.Provider>;
}

export type ProvinceViewApi = ProvinceViewState & Pick<ProvinceViewStore, 'setSort' | 'setDistrict'>;

export function useProvinceView(): ProvinceViewApi {
  const store = useContext(ProvinceViewContext);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  return { ...state, setSort: store.setSort, setDistrict: store.setDistrict };
}
