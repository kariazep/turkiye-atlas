// Ayar dosyasının denetleyicisi: açılışta bir kez okur; son yedeği, görünümü, tanıtımın görüldüğünü, son aramaları,
// Rotam'ı ve yarışmanın en iyi sonucunu yazar. Defterden bağımsızdır; buradaki hiçbir dosya hatası yukarı çıkmaz. Yazılamayan yedek kaydı duruma da
// yansımaz; yazılamayan öteki seçimler o oturumda geçerli kalır.
// Okunamayan dosyaya hiçbir şey yazılmaz, yoksa içindeki ayarlar silinirdi: ekranlar boş ayarla sürer, değişiklikler
// bellekte bekler. İlk başarılı okumaya kadar her değişiklik ve her load() yeniden okumayı dener; okununca bekleyenler
// dosyadaki ayarın üstüne uygulanıp yazılır. Hiç olmayan dosya okunmuş sayılır.
//
// Yazma sırası:
//   1. Yeni içerik ayarlar.yeni.json'a yazılır, geri okunup yazılan metinle karşılaştırılır ve diske zorlanır (sync;
//      telefonda). Zorlanamazsa asıl dosyaya ve önceki kopyaya dokunulmaz.
//   2. ayarlar.json geçerliyse önceki kopya elden geldiğince yenilenir: ayarlar.onceki.json silinir, ayarlar.json →
//      ayarlar.onceki.json. Yenilenemezse yazma sürer; önceki kopya daha eski kalabilir ya da olmayabilir. Geçersiz
//      ayarlar.json önceki kopyanın yerine geçmez.
//   3. ayarlar.json duruyorsa silinir, ayarlar.yeni.json → ayarlar.json.
// Bir adım hata bildirse de sonraki açılışın okuyacağı içerik yazılan içerikse yazma başarılı sayılır.
// Okuma sırası: geçerli ayarlar.json; yoksa ya da geçersizse geçerli ayarlar.yeni.json; sonra geçerli
// ayarlar.onceki.json; hiçbiri yoksa boş ayar. Sırası gelen dosya okunamazsa sonuç "okunamadı"dır, boş ayar değil.
// Yarım kalan taşıma: ayarlar.json yok ya da geçersiz, ayarlar.yeni.json geçerliyse sonraki yazma önce onu ayarlar.json
// yapar; yapamazsa hiçbir şey yazmaz.
// Güvence, uygulamanın kapanması ya da öldürülmesi ve dosya işleminin hata vermesi içindir. Ani güç kesintisine karşı
// yalnızca yeni dosyanın içeriği diske zorlanır (fsync), klasör zorlanmaz: son ad değişiklikleri kaybolabilir. Önceki
// kopya kaybı azaltır, ortadan kaldırmaz.
// Önceki kopya, bir sonraki başarılı yazmaya kadar bir önceki ayarı (silinmiş son aramalar ve Rotam durakları dahil)
// taşır.
// Açılıştan sonra ayarlar.json okunamazsa o yazma atlanır; sonraki değişiklik yeniden dener.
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
export const PREVIOUS_PREFS_FILE = 'ayarlar.onceki.json';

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

  // Dosya geçerli bir ayar dosyasıysa metni; yoksa ya da geçersizse null. Var olan dosya okunamazsa hata fırlatır.
  async function validText(name: string): Promise<string | null> {
    if (!(await adapter.exists(name))) {
      return null;
    }
    const text = await adapter.readText(name);
    return isPrefsText(text) ? text : null;
  }

  // Okuma sırasındaki ilk geçerli dosyanın metni; hiçbiri yoksa null. Sırası gelen dosya okunamazsa hata fırlatır.
  async function latestText(): Promise<string | null> {
    for (const name of [PREFS_FILE, NEW_PREFS_FILE, PREVIOUS_PREFS_FILE]) {
      const text = await validText(name);
      if (text !== null) {
        return text;
      }
    }
    return null;
  }

  // Dosya okunamadıysa null.
  async function readFile(): Promise<Prefs | null> {
    try {
      const text = await latestText();
      return text === null ? EMPTY_PREFS : parsePrefs(text);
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

  async function removeIfPresent(name: string): Promise<void> {
    if (await adapter.exists(name)) {
      await adapter.remove(name);
    }
  }

  // Yarım kalan taşıma (ayarlar.yeni.json'un üzerine yazılmadan önce) tamamlanır. Bu, oturumda tutulan bir işarete değil
  // diske bakılarak anlaşılır. Asıl dosya geçerliyse ötekiler okunmaz; okunamamaları yazmayı durdurmaz.
  // Döndürdüğü: artık geçerli bir asıl dosya var mı.
  async function finishInterruptedWrite(): Promise<boolean> {
    if ((await validText(PREFS_FILE)) !== null) {
      return true;
    }
    if ((await validText(NEW_PREFS_FILE)) === null) {
      return false;
    }
    await removeIfPresent(PREFS_FILE);
    await adapter.rename(NEW_PREFS_FILE, PREFS_FILE);
    return true;
  }

  // Önceki kopyayı yenilemek yazmanın koşulu değildir: hata yazmayı durdurmaz.
  async function renewPreviousCopy(): Promise<void> {
    try {
      await removeIfPresent(PREVIOUS_PREFS_FILE);
      await adapter.rename(PREFS_FILE, PREVIOUS_PREFS_FILE);
    } catch {
      // Önceki kopya daha eski kalır ya da olmaz.
    }
  }

  // Yazılabildiyse, yani sonraki açılış bu içeriği okuyacaksa true.
  async function write(next: Prefs): Promise<boolean> {
    // Metne çevirme hata verirse text boş kalır ve son bakış false döner.
    let text: string | undefined;
    try {
      text = serializePrefs(next);
      const hasCurrent = await finishInterruptedWrite();
      await adapter.writeText(NEW_PREFS_FILE, text);
      // Geri okunup doğrulanmadan asıl dosyaya dokunulmaz.
      if ((await adapter.readText(NEW_PREFS_FILE)) !== text) {
        return false;
      }
      // Geri okuma önbellekten gelebilir: öteki dosyalardan önce içerik diske indirilir.
      await adapter.sync?.(NEW_PREFS_FILE);
      // Bozuk asıl dosya sağlam önceki kopyanın yerine geçmez.
      if (hasCurrent) {
        await renewPreviousCopy();
      }
      // Hedef taşımadan önce boşaltılır (rename sözleşmesi).
      await removeIfPresent(PREFS_FILE);
      await adapter.rename(NEW_PREFS_FILE, PREFS_FILE);
      return true;
    } catch {
      // Hata bildirilse de sonraki açılış bu içeriği okuyabilir: son bir kez okuma sırasına bakılır. Zorlama hatasında
      // içeriğin kalıcılığı kesin değildir.
      return latestText().then(
        (saved) => saved === text,
        () => false,
      );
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
