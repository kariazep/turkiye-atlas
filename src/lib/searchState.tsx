// Arama ekranının durumu (arama metni, süzgeçler, sıralama seçimi, açılmış satır sınırı): yalnızca bellekte, uygulama
// açıkken. Bir sonuca gidip geri dönünce kaybolmasın diye ekranın dışında tutulur; tarayıcı deposuna yazılmaz.
// Diske yalnızca sonuç açılan ya da arama tuşuna basılan sorgu yazılır, onu da ekran ister (son aramalar, prefs/).
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import { atlasFor } from '../data/atlas/merged';
import type { FoodCategory, PlaceKind } from '../data/atlas/types';
import { listOptions } from './journal/lists';
import { EMPTY_JOURNAL, todayIso, type Journal } from './journal/model';
import { useJournalReader } from './journal/react';
import type { KindFilter, ProvinceFilter, StatusFilter } from './search';
import { DEFAULT_SEARCH_SORT, type SearchSort } from './searchCore';
import {
  DEFAULT_ATLAS_FILTERS,
  changeFilter,
  monthOf,
  sameFilters,
  type AtlasFilters,
  type PracticalFilter,
  type RegistrationFilter,
} from './searchFilters';

// Kayıt satırları bu kadar bu kadar çizilir.
export const ROW_STEP = 60;

export interface SearchState {
  readonly query: string;
  readonly filters: AtlasFilters;
  // Kullanıcının seçimi; koşulunu yitirmiş olabilir (etkin sıralamayı ekran türetir: effectiveSort).
  readonly sort: SearchSort;
  // En çok kaç kayıt satırı çizilir.
  readonly rowLimit: number;
}

export const INITIAL_SEARCH_STATE: SearchState = Object.freeze({
  query: '',
  filters: DEFAULT_ATLAS_FILTERS,
  sort: DEFAULT_SEARCH_SORT,
  rowLimit: ROW_STEP,
});

export interface SearchActions {
  setQuery: (query: string) => void;
  setProvince: (province: ProvinceFilter) => void;
  setDistrict: (district: string) => void;
  setKind: (kind: KindFilter) => void;
  setPlaceKind: (placeKind: 'all' | PlaceKind) => void;
  setFoodCategory: (foodCategory: 'all' | FoodCategory) => void;
  setStatus: (status: StatusFilter) => void;
  // Kendi listenin kimliği; undefined: hepsi.
  setList: (id: string | undefined) => void;
  setRegistration: (registration: RegistrationFilter) => void;
  setPractical: (filter: PracticalFilter, on: boolean) => void;
  // Tek süzgeci varsayılana döndürür.
  clearFilter: (key: keyof AtlasFilters) => void;
  // Süzgeçlerin hepsini varsayılana döndürür; sorguya ve sıralamaya dokunmaz.
  resetFilters: () => void;
  setSort: (sort: SearchSort) => void;
  showMoreRows: () => void;
  // Ara'yı yalnızca bu il ve ilçeyle başlatır: sorgu boş, geri kalan her şey açılıştaki hâlinde.
  openDistrict: (plate: number, district: string) => void;
}

export interface SearchStore extends SearchActions {
  getState: () => SearchState;
  subscribe: (listener: () => void) => () => void;
}

const thisMonth = () => monthOf(todayIso(new Date()));

// readJournal: o anki defter. Süzgeçlerin görünürlüğü, kendi eklediğin yerlere ve listelerine de bağlıdır.
export function createSearchStore(
  initialState: Partial<SearchState> = {},
  readJournal: () => Journal = () => EMPTY_JOURNAL,
): SearchStore {
  let state: SearchState = { ...INITIAL_SEARCH_STATE, ...initialState };
  const listeners = new Set<() => void>();
  const update = (patch: Partial<SearchState>, reset: Partial<SearchState> = {}) => {
    const next = { ...state, ...patch };
    if (sameState(next, state)) {
      return;
    }
    state = { ...next, ...reset };
    for (const listener of [...listeners]) {
      listener();
    }
  };
  // Sonuçları değiştiren her seçim satır sınırını başa döndürür.
  const refine = (patch: Partial<SearchState>) => update(patch, { rowLimit: ROW_STEP });
  const setFilter = <K extends keyof AtlasFilters>(key: K, value: AtlasFilters[K]) => {
    const journal = readJournal();
    const source = atlasFor(journal);
    refine({
      filters: changeFilter(state.filters, key, value, thisMonth(), source, (province) => listOptions(journal, province, source)),
    });
  };
  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setQuery: (query) => refine({ query }),
    setProvince: (province) => setFilter('province', province),
    setDistrict: (district) => setFilter('district', district),
    setKind: (kind) => setFilter('kind', kind),
    setPlaceKind: (placeKind) => setFilter('placeKind', placeKind),
    setFoodCategory: (foodCategory) => setFilter('foodCategory', foodCategory),
    setStatus: (status) => setFilter('status', status),
    setList: (id) => setFilter('list', id),
    setRegistration: (registration) => setFilter('registration', registration),
    setPractical: (filter, on) => setFilter(filter, on),
    clearFilter: (key) => setFilter(key, DEFAULT_ATLAS_FILTERS[key]),
    resetFilters: () => refine({ filters: DEFAULT_ATLAS_FILTERS }),
    setSort: (sort) => refine({ sort }),
    showMoreRows: () => update({ rowLimit: state.rowLimit + ROW_STEP }),
    openDistrict: (plate, district) => {
      const month = thisMonth();
      const source = atlasFor(readJournal());
      const inProvince = changeFilter(DEFAULT_ATLAS_FILTERS, 'province', plate, month, source);
      update({ ...INITIAL_SEARCH_STATE, filters: changeFilter(inProvince, 'district', district, month, source) });
    },
  };
}

function sameState(a: SearchState, b: SearchState): boolean {
  return (
    a.query === b.query &&
    sameFilters(a.filters, b.filters) &&
    a.sort === b.sort &&
    a.rowLimit === b.rowLimit
  );
}

// Sağlayıcı yokken (ör. tek ekranın sunucu tarafı çizimi) kullanılan, hiçbir yere bağlı olmayan depo.
const fallbackStore = createSearchStore();

const SearchContext = createContext<SearchStore>(fallbackStore);

interface SearchProviderProps {
  children: ReactNode;
  // Testler için hazır depo.
  store?: SearchStore;
}

export function SearchProvider({ children, store }: SearchProviderProps) {
  // Depo uygulama açılışında bir kez kurulur; ekranlar değişse de yaşar.
  const readJournal = useJournalReader();
  const [value] = useState<SearchStore>(() => store ?? createSearchStore({}, readJournal));
  return <SearchContext.Provider value={value}>{children}</SearchContext.Provider>;
}

export interface SearchApi extends SearchState, SearchActions {}

// İşlemlerin kimliği çizimden çizime değişmez.
export function useSearch(): SearchApi {
  const { getState, subscribe, ...actions } = useContext(SearchContext);
  const state = useSyncExternalStore(subscribe, getState, getState);
  return { ...state, ...actions };
}
