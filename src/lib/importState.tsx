// İçe alınan dosyanın noktaları, seçimi ve eklemenin sonucu: yalnızca bellekte, uygulama açıkken. "Kendi yerlerin"e bakıp
// dönünce kaybolmasın diye ekranın dışında tutulur; diske, tarayıcı deposuna ya da adrese yazılmaz. Yeni dosya seçilince
// ve yedek geri yüklenince silinir. Dosyayı okuyan kod açılış parçasına girmesin: buradan yalnızca türleri alınır.
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { ImportFile } from './import/selection';
import type { OwnEntry } from './journal/model';
import type { OwnType } from './route';
import { ROW_STEP } from './searchState';

// Defterine eklenen nokta: anahtarı, yazılan bilgisi ve listedeki sırası.
export interface AddedPoint extends OwnEntry {
  readonly index: number;
}

export interface ImportState {
  // null: seçilmiş dosya yok.
  readonly file: ImportFile | null;
  // Bütün seçilenler bu türde eklenir.
  readonly type: OwnType;
  // Seçili noktaların listedeki sıraları.
  readonly selected: ReadonlySet<number>;
  // Listede en çok kaç satır çizilir.
  readonly rowLimit: number;
  // Eklenenler; null iken liste görünür, değilken sonuç.
  readonly added: readonly AddedPoint[] | null;
  // Son geri almada silinen ve kullanıldığı için kalan yerlerin sayısı; geri alınmadıysa null.
  readonly undone: { readonly removed: number; readonly kept: number } | null;
}

const NO_FILE: ImportState = Object.freeze({
  file: null,
  type: 'yer',
  selected: new Set<number>(),
  rowLimit: ROW_STEP,
  added: null,
  undone: null,
});

export interface ImportStore {
  getState: () => ImportState;
  subscribe: (listener: () => void) => () => void;
  // Okunan dosyanın listesi, seçili gelenleriyle.
  open: (file: ImportFile, selected: ReadonlySet<number>) => void;
  // Yalnızca verilen alanlar değişir; dosya yokken bir şey yapmaz.
  change: (patch: Partial<Omit<ImportState, 'file'>>) => void;
  clear: () => void;
}

export function createImportStore(): ImportStore {
  let state = NO_FILE;
  const listeners = new Set<() => void>();
  const update = (next: ImportState) => {
    const keys = Object.keys(next) as (keyof ImportState)[];
    if (keys.every((key) => next[key] === state[key])) {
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
    open: (file, selected) => update({ ...NO_FILE, file, selected }),
    change: (patch) => {
      if (state.file) {
        update({ ...state, ...patch });
      }
    },
    clear: () => update(NO_FILE),
  };
}

// Sağlayıcı yokken (ör. tek ekranın sunucu tarafı çizimi) kullanılan, hiçbir yere bağlı olmayan depo.
const fallbackStore = createImportStore();

const ImportContext = createContext<ImportStore>(fallbackStore);

interface ImportProviderProps {
  children: ReactNode;
  // Testler için hazır depo.
  store?: ImportStore;
}

export function ImportProvider({ children, store }: ImportProviderProps) {
  // Depo uygulama açılışında bir kez kurulur; ekranlar değişse de yaşar.
  const [value] = useState<ImportStore>(() => store ?? createImportStore());
  return <ImportContext.Provider value={value}>{children}</ImportContext.Provider>;
}

// getState: dokunuş, çizildiği andaki değil o anki duruma uygulanır (art arda iki dokunuşun ikincisi ilkinin sonucunu görür).
export type ImportApi = ImportState & Omit<ImportStore, 'subscribe'>;

export function useImport(): ImportApi {
  const { subscribe, ...store } = useContext(ImportContext);
  return { ...useSyncExternalStore(subscribe, store.getState, store.getState), ...store };
}
