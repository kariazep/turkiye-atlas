// Defterim ekranının (açık bölüm ve tür çipi) ve liste sayfasının (tür çipi) durumu: yalnızca bellekte, uygulama açıkken.
// Bir kayda gidip geri dönünce kaybolmasın diye ekranın dışında tutulur; diske ya da tarayıcı deposuna yazılmaz.
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { KindFilter } from './search';

// Gittiklerim ve İstediklerim.
export const JOURNAL_LISTS = ['visited', 'wished'] as const;
export type JournalList = (typeof JOURNAL_LISTS)[number];

export interface JournalViewState {
  // null: Defterim henüz listelenecek bir kayıtla gösterilmedi (defter yükleniyor ya da boş). Kayıt varken ilk
  // gösterimde deftere göre bir kez belirlenir (openList), sonra yalnızca kullanıcının dokunuşuyla değişir.
  readonly section: JournalList | null;
  readonly kind: KindFilter;
  // Tür çipi en son değiştirilen liste ve çipi; öteki listeler "Hepsi" ile açılır.
  readonly listKind: { readonly id: string; readonly kind: KindFilter } | null;
}

export const INITIAL_JOURNAL_VIEW: JournalViewState = Object.freeze({ section: null, kind: 'all', listKind: null });

// Seçim yoksa: gidilen yok ve istek varsa İstediklerim, yoksa Gittiklerim.
export function openList(chosen: JournalList | null, visitedCount: number, wishedCount: number): JournalList {
  return chosen ?? (visitedCount === 0 && wishedCount > 0 ? 'wished' : 'visited');
}

export interface JournalViewStore {
  getState: () => JournalViewState;
  subscribe: (listener: () => void) => () => void;
  setSection: (section: JournalList) => void;
  setKind: (kind: KindFilter) => void;
  setListKind: (id: string, kind: KindFilter) => void;
}

export function createJournalViewStore(): JournalViewStore {
  let state = INITIAL_JOURNAL_VIEW;
  const listeners = new Set<() => void>();
  const update = (next: JournalViewState) => {
    if (next.section === state.section && next.kind === state.kind && next.listKind === state.listKind) {
      return;
    }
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
    setSection: (section) => update({ ...state, section }),
    setKind: (kind) => update({ ...state, kind }),
    setListKind: (id, kind) => update({ ...state, listKind: { id, kind } }),
  };
}

// Sağlayıcı yokken (ör. tek ekranın sunucu tarafı çizimi) kullanılan, hiçbir yere bağlı olmayan depo.
const fallbackStore = createJournalViewStore();

const JournalViewContext = createContext<JournalViewStore>(fallbackStore);

interface JournalViewProviderProps {
  children: ReactNode;
  // Testler için hazır depo.
  store?: JournalViewStore;
}

export function JournalViewProvider({ children, store }: JournalViewProviderProps) {
  // Depo uygulama açılışında bir kez kurulur; ekranlar değişse de yaşar.
  const [value] = useState<JournalViewStore>(() => store ?? createJournalViewStore());
  return <JournalViewContext.Provider value={value}>{children}</JournalViewContext.Provider>;
}

export type JournalViewApi = JournalViewState & Pick<JournalViewStore, 'setSection' | 'setKind' | 'setListKind'>;

export function useJournalView(): JournalViewApi {
  const store = useContext(JournalViewContext);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  return { ...state, setSection: store.setSection, setKind: store.setKind, setListKind: store.setListKind };
}
