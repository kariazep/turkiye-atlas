// Kendi yerin formunda yazılıp kaydedilmeyenler: yalnızca bellekte, uygulama açıkken. Form ekrandır; sekmeyle, geri
// tuşuyla ya da bir bağlantıyla çıkıp dönünce kaybolmasın diye ekranın dışında tutulur. Alınan konum da buradadır; deftere,
// ayar dosyasına ya da tarayıcı deposuna yazılmaz.
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import { changeForm, sameForm, type OwnFormValues } from './ownForm';

// Yeni yerin taslağı; düzenlemede hedef kaydın anahtarıdır ("yer:k…"). Taslak yalnızca kendi hedefinde görünür.
export const NEW_PLACE = 'new';

// Yeni yer formunun açılış değerleri; adrese yazılmaz.
export type OwnPrefill = Partial<Pick<OwnFormValues, 'type' | 'name' | 'province'>>;

export interface OwnDrafts {
  readonly prefill: OwnPrefill;
  readonly drafts: Readonly<Record<string, OwnFormValues>>;
}

const NO_DRAFTS: OwnDrafts = Object.freeze({ prefill: Object.freeze({}), drafts: Object.freeze({}) });

export interface OwnDraftStore {
  getState: () => OwnDrafts;
  subscribe: (listener: () => void) => () => void;
  // "Yeni yer"i açan ekran, ekran değişmeden önce çağırır. Yarım kalmış taslak durur.
  startNew: (prefill: OwnPrefill) => void;
  // initial: formun taslaksız hâli; ona dönen form taslak sayılmaz.
  edit: (target: string, initial: OwnFormValues, patch: Partial<OwnFormValues>) => void;
  // Kaydetme, vazgeçme ve silme.
  discard: (target: string) => void;
  // Yedekten geri yükleme: hepsi.
  clear: () => void;
}

export function createOwnDraftStore(): OwnDraftStore {
  let state = NO_DRAFTS;
  const listeners = new Set<() => void>();
  const update = (next: OwnDrafts) => {
    state = next;
    for (const listener of [...listeners]) {
      listener();
    }
  };
  const without = (target: string) => Object.fromEntries(Object.entries(state.drafts).filter(([key]) => key !== target));
  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    startNew: (prefill) => update({ ...state, prefill }),
    edit: (target, initial, patch) => {
      const next = changeForm(state.drafts[target] ?? initial, patch);
      const others = without(target);
      update({ ...state, drafts: sameForm(next, initial) ? others : { ...others, [target]: next } });
    },
    discard: (target) => update({ prefill: target === NEW_PLACE ? {} : state.prefill, drafts: without(target) }),
    clear: () => update(NO_DRAFTS),
  };
}

// Sağlayıcı yokken (ör. tek ekranın sunucu tarafı çizimi) kullanılan, hiçbir yere bağlı olmayan depo.
const fallbackStore = createOwnDraftStore();

const OwnDraftContext = createContext<OwnDraftStore>(fallbackStore);

interface OwnDraftProviderProps {
  children: ReactNode;
  // Testler için hazır depo.
  store?: OwnDraftStore;
}

export function OwnDraftProvider({ children, store }: OwnDraftProviderProps) {
  // Depo uygulama açılışında bir kez kurulur; ekranlar değişse de yaşar.
  const [value] = useState<OwnDraftStore>(() => store ?? createOwnDraftStore());
  return <OwnDraftContext.Provider value={value}>{children}</OwnDraftContext.Provider>;
}

export type OwnDraftApi = OwnDrafts & Omit<OwnDraftStore, 'getState' | 'subscribe'>;

export function useOwnDrafts(): OwnDraftApi {
  const { getState, subscribe, ...actions } = useContext(OwnDraftContext);
  return { ...useSyncExternalStore(subscribe, getState, getState), ...actions };
}
