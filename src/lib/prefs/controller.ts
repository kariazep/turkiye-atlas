// Ayar dosyasının denetleyicisi: açılışta bir kez okur, son yedeği yazar. Defterden bağımsızdır; buradaki hiçbir
// dosya hatası yukarı çıkmaz: okunamayan dosya boş ayar sayılır, yazılamayan değişiklik duruma da yansımaz.
import type { Journal } from '../journal/model';
import type { FileAdapter } from '../journal/storage';
import { EMPTY_PREFS, fingerprint, parsePrefs, serializePrefs, type Prefs } from './prefs';

export const PREFS_FILE = 'ayarlar.json';

export interface PrefsController {
  // Dosya okunana kadar null.
  getState(): Prefs | null;
  subscribe(listener: () => void): () => void;
  load(): Promise<void>;
  // Dışa verilen ya da geri yüklenen defterin gününü ve özetini yazar. Hiçbir zaman hata fırlatmaz.
  recordBackup(journal: Journal, today: string): Promise<void>;
}

export function createPrefsController(adapter: FileAdapter, initialPrefs: Prefs | null = null): PrefsController {
  let state = initialPrefs;
  const listeners = new Set<() => void>();
  let loadPromise: Promise<void> | undefined = initialPrefs ? Promise.resolve() : undefined;
  // Yazmalar sıralıdır: aynı anda iki yazma olmaz, son istenen kayıt kalır.
  let queue: Promise<void> = Promise.resolve();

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
    loadPromise ??= read().then(setState);
    return loadPromise;
  }

  async function write(next: Prefs): Promise<void> {
    try {
      await adapter.writeText(PREFS_FILE, serializePrefs(next));
    } catch {
      return;
    }
    setState(next);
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
      queue = queue.then(load).then(() => write({ ...(state ?? EMPTY_PREFS), backup }));
      return queue;
    },
  };
}
