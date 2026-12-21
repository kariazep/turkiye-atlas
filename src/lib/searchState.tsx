// Arama ekranının durumu (arama metni ve süzgeçler): yalnızca bellekte, uygulama açıkken.
// Bir sonuca gidip geri dönünce kaybolmasın diye ekranın dışında tutulur; diske ya da tarayıcı deposuna yazılmaz.
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import { DEFAULT_FILTERS, type KindFilter, type ProvinceFilter, type SearchFilters, type StatusFilter } from './search';

export interface SearchState {
  readonly query: string;
  readonly filters: SearchFilters;
}

export const INITIAL_SEARCH_STATE: SearchState = Object.freeze({ query: '', filters: DEFAULT_FILTERS });

export interface SearchStore {
  getState: () => SearchState;
  subscribe: (listener: () => void) => () => void;
  setQuery: (query: string) => void;
  setProvince: (province: ProvinceFilter) => void;
  setKind: (kind: KindFilter) => void;
  setStatus: (status: StatusFilter) => void;
  resetFilters: () => void;
}

export function createSearchStore(initialState: SearchState = INITIAL_SEARCH_STATE): SearchStore {
  let state = initialState;
  const listeners = new Set<() => void>();
  const update = (next: SearchState) => {
    if (next.query === state.query && sameFilters(next.filters, state.filters)) {
      return;
    }
    state = next;
    for (const listener of [...listeners]) {
      listener();
    }
  };
  const setFilters = (patch: Partial<SearchFilters>) => update({ query: state.query, filters: { ...state.filters, ...patch } });
  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setQuery: (query) => update({ query, filters: state.filters }),
    setProvince: (province) => setFilters({ province }),
    setKind: (kind) => setFilters({ kind }),
    setStatus: (status) => setFilters({ status }),
    resetFilters: () => update({ query: state.query, filters: DEFAULT_FILTERS }),
  };
}

function sameFilters(a: SearchFilters, b: SearchFilters): boolean {
  return a.province === b.province && a.kind === b.kind && a.status === b.status;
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
  const [value] = useState<SearchStore>(() => store ?? createSearchStore());
  return <SearchContext.Provider value={value}>{children}</SearchContext.Provider>;
}

export interface SearchApi extends SearchState {
  setQuery: (query: string) => void;
  setProvince: (province: ProvinceFilter) => void;
  setKind: (kind: KindFilter) => void;
  setStatus: (status: StatusFilter) => void;
  resetFilters: () => void;
}

export function useSearch(): SearchApi {
  const store = useContext(SearchContext);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  return {
    ...state,
    setQuery: store.setQuery,
    setProvince: store.setProvince,
    setKind: store.setKind,
    setStatus: store.setStatus,
    resetFilters: store.resetFilters,
  };
}
