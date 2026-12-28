// Ayar dosyasının denetleyicisi: açılışta bir kez okur; son yedeği, görünümü, tanıtımın görüldüğünü, son aramaları,
// Rotam'ı ve yarışmanın en iyi sonucunu yazar. Defterden bağımsızdır; buradaki hiçbir dosya hatası yukarı çıkmaz. Yazılamayan yedek kaydı duruma da
// yansımaz; yazılamayan öteki seçimler o oturumda geçerli kalır.
// Okunamayan dosyaya hiçbir şey yazılmaz, yoksa içindeki ayarlar silinirdi: ekranlar boş ayarla sürer, değişiklikler
// bellekte bekler. Her değişiklik ve her load() yeniden okumayı dener; okununca bekleyenler dosyadaki ayarın üstüne
// uygulanıp yazılır. Hiç olmayan dosya okunmuş sayılır.
//
// Yazma sırası (uygulama kapanır ya da öldürülür, bir dosya işlemi hata verirse sonraki açılış eski ya da yeni ayarı
// okur). Ani güç kesintisi bu güvencenin dışındadır: yazılan içerik diske zorlanmaz (fsync) ve ayar dosyasının önceki
// kopyası tutulmaz; iki kopyanın birden kaybı dışlanmış değildir.
//   1. Yeni içerik ayarlar.yeni.json'a yazılır ve geri okunup yazılan metinle karşılaştırılır.
//   2. ayarlar.json varsa silinir.
//   3. ayarlar.yeni.json → ayarlar.json.
// Okuma sırası: geçerli ayarlar.json; yoksa ya da geçersizse geçerli ayarlar.yeni.json; o da yoksa boş ayar. Sırası
// gelen dosya okunamazsa sonuç "okunamadı"dır, boş ayar değil.
// Yarım kalan taşıma: tek geçerli kopya ayarlar.yeni.json ise sonraki yazma önce onu ayarlar.json yapar; yapamazsa
// hiçbir şey yazmaz.
import type { Journal } from '../journal/model';
import type { FileAdapter } from '../journal/storage';
import {
  EMPTY_PREFS,
  addRecentSearch,
  appearanceOf,
  clearRecentSearches,
  fingerprint,
  isPrefsText,
  parsePrefs,
  recentSearchText,
  routeOf,
  serializePrefs,
  withAppearance,
  withQuizScore,
  withRoute,
  type Appearance,
  type Prefs,
} from './prefs';
import type { SavedRoute } from './savedRoute';

export const PREFS_FILE = 'ayarlar.json';
export const NEW_PREFS_FILE = 'ayarlar.yeni.json';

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
  // Aramayı son aramaların başına hemen ekler, sonra yazar; çok kısa sorguda hiçbir şey yapmaz. Hata fırlatmaz.
  addRecentSearch(query: string): Promise<void>;
  // Son aramaları hemen siler, sonra yazar. Hiçbir zaman hata fırlatmaz.
  clearRecentSearches(): Promise<void>;
  // Rotayı verilen işlemle (savedRoute.ts) hemen değiştirir, sonra yazar. Dosya sonradan okunursa işlem oradaki rotaya
  // yeniden uygulanır. Hiçbir zaman hata fırlatmaz.
  editRoute(edit: (route: SavedRoute) => SavedRoute): Promise<void>;
  // Biten turun sonucunu, en iyiyi aşıyorsa hemen uygular, sonra yazar; aşmıyorsa hiçbir şey yapmaz. Hata fırlatmaz.
  recordQuizScore(score: number): Promise<void>;
}

type Edit = (prefs: Prefs) => Prefs;

export function createPrefsController(adapter: FileAdapter, initialPrefs: Prefs | null = null): PrefsController {
  let state = initialPrefs;
  const listeners = new Set<() => void>();
  let loadPromise: Promise<void> | undefined = initialPrefs ? Promise.resolve() : undefined;
  // Yazmalar sıralıdır: aynı anda iki yazma olmaz, son istenen kayıt kalır.
  let queue: Promise<void> = Promise.resolve();
  // Dosya okunmadan yapılan değişiklikler: okununca dosyadaki ayarın üstüne yeniden uygulanır. Okunduktan sonra null.
  let earlyEdits: Edit[] | null = initialPrefs ? null : [];
  // Dosya okunamadığı için yazılmayan değişiklik var.
  let writeSkipped = false;

  function setState(next: Prefs) {
    state = next;
    for (const listener of [...listeners]) {
      listener();
    }
  }

  // Dosya yoksa null; var olan dosya okunamazsa hata fırlatır.
  async function textOf(name: string): Promise<string | null> {
    return (await adapter.exists(name)) ? adapter.readText(name) : null;
  }

  // Dosya okunamadıysa null.
  async function readFile(): Promise<Prefs | null> {
    try {
      const current = await textOf(PREFS_FILE);
      if (current !== null && isPrefsText(current)) {
        return parsePrefs(current);
      }
      const unfinished = await textOf(NEW_PREFS_FILE);
      return unfinished !== null && isPrefsText(unfinished) ? parsePrefs(unfinished) : EMPTY_PREFS;
    } catch {
      return null;
    }
  }

  // Başarılı okuma bir kez yapılır; başarısız olan sonraki çağrıda yinelenir.
  function read(): Promise<void> {
    loadPromise ??= readFile().then((saved) => {
      if (saved === null) {
        loadPromise = undefined;
        if (state === null) {
          setState(EMPTY_PREFS);
        }
        return;
      }
      const edits = earlyEdits ?? [];
      earlyEdits = null;
      setState(edits.reduce((prefs, edit) => edit(prefs), saved));
    });
    return loadPromise;
  }

  // Doğrulanmış yeni dosyayı asıl dosya yapar. Hedef önce boşaltılır (rename sözleşmesi).
  async function promoteNewFile(): Promise<void> {
    if (await adapter.exists(PREFS_FILE)) {
      await adapter.remove(PREFS_FILE);
    }
    await adapter.rename(NEW_PREFS_FILE, PREFS_FILE);
  }

  // Tek geçerli kopya ayarlar.yeni.json ise (yarım kalan taşıma) üzerine yazılmadan önce asıl dosya yapılır. Bu,
  // oturumda tutulan bir işarete değil diske bakılarak anlaşılır.
  // Sıra readFile ile aynıdır: asıl dosya geçerliyse yeni dosya okunmaz; okunamaması yazmayı durdurmaz.
  async function finishInterruptedWrite(): Promise<void> {
    const current = await textOf(PREFS_FILE);
    if (current !== null && isPrefsText(current)) {
      return;
    }
    const unfinished = await textOf(NEW_PREFS_FILE);
    if (unfinished !== null && isPrefsText(unfinished)) {
      await promoteNewFile();
    }
  }

  // Yazılabildiyse true.
  async function write(next: Prefs): Promise<boolean> {
    try {
      await finishInterruptedWrite();
      const text = serializePrefs(next);
      await adapter.writeText(NEW_PREFS_FILE, text);
      // Geri okunup doğrulanmadan asıl dosyaya dokunulmaz.
      if ((await adapter.readText(NEW_PREFS_FILE)) !== text) {
        return false;
      }
      await promoteNewFile();
      return true;
    } catch {
      return false;
    }
  }

  // O anki durumun tamamını yazar; dosya okunamadıysa yazmaz.
  async function save(): Promise<void> {
    writeSkipped = earlyEdits !== null;
    if (!writeSkipped) {
      await write(state ?? EMPTY_PREFS);
    }
  }

  async function load(): Promise<void> {
    await read();
    if (writeSkipped && earlyEdits === null) {
      queue = queue.then(save);
      await queue;
    }
  }

  // Önce durum değişir, sonra yazılır; yazılamazsa seçim bu oturumda kalır.
  function change(edit: Edit): Promise<void> {
    earlyEdits?.push(edit);
    setState(edit(state ?? EMPTY_PREFS));
    queue = queue.then(read).then(save);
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
      queue = queue.then(read).then(async () => {
        if (earlyEdits) {
          // Dosya okunamadı: kayıt öteki seçimler gibi bellekte bekler.
          earlyEdits.push((prefs) => ({ ...prefs, backup }));
          setState({ ...(state ?? EMPTY_PREFS), backup });
          writeSkipped = true;
          return;
        }
        if (await write({ ...(state ?? EMPTY_PREFS), backup })) {
          // Yazma sürerken yapılan seçim ezilmesin: alan o anki duruma eklenir.
          setState({ ...(state ?? EMPTY_PREFS), backup });
        }
      });
      return queue;
    },

    setAppearance: (patch) => change((prefs) => withAppearance(prefs, { ...appearanceOf(prefs), ...patch })),

    markIntroSeen: () => change((prefs) => ({ ...prefs, introSeen: true })),

    addRecentSearch: (query) =>
      recentSearchText(query) === null ? Promise.resolve() : change((prefs) => addRecentSearch(prefs, query)),

    clearRecentSearches: () => change(clearRecentSearches),

    editRoute: (edit) => change((prefs) => withRoute(prefs, edit(routeOf(prefs)))),

    recordQuizScore: (score) => {
      const prefs = state ?? EMPTY_PREFS;
      return withQuizScore(prefs, score) === prefs ? Promise.resolve() : change((current) => withQuizScore(current, score));
    },
  };
}
