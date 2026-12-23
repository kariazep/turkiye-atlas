// Defterim ekranının (açık bölüm ve tür çipi), liste sayfasının (tür çipi), Geziler'in (görünüm, takvimin ayı,
// açılmış satır sınırı) ve gezi sayfasının (açılmış satır sınırları) durumu: yalnızca bellekte, uygulama açıkken.
// Bir kayda gidip geri dönünce kaybolmasın diye ekranın dışında tutulur; diske ya da tarayıcı deposuna yazılmaz.
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { MonthId } from './journal/tripCalendar';
import type { KindFilter } from './search';
import { ROW_STEP } from './searchState';

// Gittiklerim ve İstediklerim.
export const JOURNAL_LISTS = ['visited', 'wished'] as const;
export type JournalList = (typeof JOURNAL_LISTS)[number];

// Geziler ekranı: çizelge ya da takvim.
export type TripsMode = 'timeline' | 'calendar';

export interface TripsView {
  readonly mode: TripsMode;
  // Takvimin açık ayı; null: hiç değiştirilmedi, bugünün ayı açılır.
  readonly month: MonthId | null;
  // Çizelgede en çok kaç satır çizilir.
  readonly rowLimit: number;
}

export interface JournalViewState {
  // null: Defterim henüz listelenecek bir kayıtla gösterilmedi (defter yükleniyor ya da boş). Kayıt varken ilk
  // gösterimde deftere göre bir kez belirlenir (openList), sonra yalnızca kullanıcının dokunuşuyla değişir.
  readonly section: JournalList | null;
  readonly kind: KindFilter;
  // Tür çipi en son değiştirilen liste ve çipi; öteki listeler "Hepsi" ile açılır.
  readonly listKind: { readonly id: string; readonly kind: KindFilter } | null;
  readonly trips: TripsView;
  // Gezi sayfasında "daha göster" denmiş bölümlerin satır sınırları; anahtarı ekran verir (gezi ve gün).
  readonly tripRows: Readonly<Record<string, number>>;
}

export const INITIAL_JOURNAL_VIEW: JournalViewState = Object.freeze({
  section: null,
  kind: 'all',
  listKind: null,
  trips: Object.freeze({ mode: 'timeline', month: null, rowLimit: ROW_STEP }),
  tripRows: Object.freeze({}),
});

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
  // Yalnızca verilen alanlar değişir.
  setTrips: (patch: Partial<TripsView>) => void;
  setTripRows: (section: string, limit: number) => void;
}

export function createJournalViewStore(): JournalViewStore {
  let state = INITIAL_JOURNAL_VIEW;
  const listeners = new Set<() => void>();
  const update = (next: JournalViewState) => {
    if (
      next.section === state.section &&
      next.kind === state.kind &&
      next.listKind === state.listKind &&
      next.trips === state.trips &&
      next.tripRows === state.tripRows
    ) {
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
    setTrips: (patch) => update({ ...state, trips: { ...state.trips, ...patch } }),
    setTripRows: (section, limit) => update({ ...state, tripRows: { ...state.tripRows, [section]: limit } }),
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

export type JournalViewApi = JournalViewState & Pick<JournalViewStore, 'setSection' | 'setKind' | 'setListKind' | 'setTrips' | 'setTripRows'>;

export function useJournalView(): JournalViewApi {
  const store = useContext(JournalViewContext);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  return {
    ...state,
    setSection: store.setSection,
    setKind: store.setKind,
    setListKind: store.setListKind,
    setTrips: store.setTrips,
    setTripRows: store.setTripRows,
  };
}
