// Ayar dosyasının denetleyicisi: açılışta bir kez okur; son yedeği, görünümü ve tanıtımın görüldüğünü yazar. Defterden
// bağımsızdır; buradaki hiçbir dosya hatası yukarı çıkmaz: okunamayan dosya boş ayar sayılır. Yazılamayan yedek kaydı
// duruma da yansımaz; yazılamayan görünüm seçimi ise o oturumda geçerli kalır.
import type { Journal } from '../journal/model';
import type { FileAdapter } from '../journal/storage';
import {
  EMPTY_PREFS,
  appearanceOf,
  fingerprint,
  parsePrefs,
  serializePrefs,
  withAppearance,
  type Appearance,
  type Prefs,
} from './prefs';

export const PREFS_FILE = 'ayarlar.json';

export interface PrefsController {
  // Dosya okunana (ya da ilk seçim yapılana) kadar null.
  getState(): Prefs | null;
  subscribe(listener: () => void): () => void;
  load(): Promise<void>;
  // Dışa verilen ya da geri yüklenen defterin gününü ve özetini yazar. Hiçbir zaman hata fırlatmaz.
  recordBackup(journal: Journal, today: string): Promise<void>;
  // Verilen görünüm değerlerini hemen uygular, sonra yazar. Hiçbir zaman hata fırlatmaz.
  setAppearance(patch: Partial<Appearance>): Promise<void>;
  // Tanıtımın görüldüğünü hemen işaretler, sonra yazar. Hiçbir zaman hata fırlatmaz.
  markIntroSeen(): Promise<void>;
}

type Edit = (prefs: Prefs) => Prefs;

export function createPrefsController(adapter: FileAdapter, initialPrefs: Prefs | null = null): PrefsController {
  let state = initialPrefs;
  const listeners = new Set<() => void>();
  let loadPromise: Promise<void> | undefined = initialPrefs ? Promise.resolve() : undefined;
  // Yazmalar sıralıdır: aynı anda iki yazma olmaz, son istenen kayıt kalır.
  let queue: Promise<void> = Promise.resolve();
  // Dosya okunmadan yapılan seçimler: okununca dosyadaki ayarın üstüne yeniden uygulanır. Okunduktan sonra null.
  let earlyEdits: Edit[] | null = initialPrefs ? null : [];

  function setState(next: Prefs) {
    state = next;
    for (const listener of [...listeners]) {
      listener();
    }
  }

  async function read(): Promise<Prefs> {
    try {
      return (await adapter.exists(PREFS_FILE)) ? parsePrefs(await adapter.readText(PREFS_FILE)) : EMPTY_PREFS;
    } catch {
      return EMPTY_PREFS;
    }
  }

  function load(): Promise<void> {
    loadPromise ??= read().then((saved) => {
      const edits = earlyEdits ?? [];
      earlyEdits = null;
      setState(edits.reduce((prefs, edit) => edit(prefs), saved));
    });
    return loadPromise;
  }

  // Yazılabildiyse true.
  async function write(next: Prefs): Promise<boolean> {
    try {
      await adapter.writeText(PREFS_FILE, serializePrefs(next));
      return true;
    } catch {
      return false;
    }
  }

  // Önce durum değişir, sonra o anki durumun tamamı yazılır; yazılamazsa seçim bu oturumda kalır.
  function change(edit: Edit): Promise<void> {
    earlyEdits?.push(edit);
    setState(edit(state ?? EMPTY_PREFS));
    queue = queue.then(load).then(async () => {
      await write(state ?? EMPTY_PREFS);
    });
    return queue;
  }

  return {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    load,

    recordBackup(journal, today) {
      const backup = { on: today, fingerprint: fingerprint(journal) };
      queue = queue.then(load).then(async () => {
        if (await write({ ...(state ?? EMPTY_PREFS), backup })) {
          // Yazma sürerken yapılan seçim ezilmesin: alan o anki duruma eklenir.
          setState({ ...(state ?? EMPTY_PREFS), backup });
        }
      });
      return queue;
    },

    setAppearance: (patch) => change((prefs) => withAppearance(prefs, { ...appearanceOf(prefs), ...patch })),

    markIntroSeen: () => change((prefs) => ({ ...prefs, introSeen: true })),
  };
}
