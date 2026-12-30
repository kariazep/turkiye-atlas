// Defter denetleyicisi: arayüzden bağımsız durum ve kaydetme düzeni.
// - Her değişiklik durumu hemen günceller ve kaydedilir.
// - Yazmalar sıralıdır (aynı anda iki yazma olmaz) ve birleştirilir: yazma sürerken gelen değişiklikler
//   bittiğinde tek bir yazmayla, en son defterle kaydedilir.
// - Not yazımı yaklaşık 400 ms bekletilir; flush() bekleyeni hemen yazar.
// - Kaydetme başarısız olursa bellekteki defter korunur, saveState 'error' olur; retrySave() yeniden dener.
// - Eski biçimli dosya yüklendiyse defter hemen yeni biçimde kaydedilir; dosyanın kopyası alınamadıysa kaydetme
//   kapanır ve diskteki dosya olduğu gibi kalır.
// - Dosya okunamadıysa retryLoad() aynı okumayı yineler; başarırsa defter gelir ve kaydetme açılır.
// - replaceJournal (yedekten geri yükleme): önce o anki defterin ayrı bir kopyası yazılır; kopya yazılamazsa
//   defter değişmez. Kopya yazılırken giren değişiklik için kopya yeniden alınır. Sonra defter değiştirilir ve olağan kaydetme yoluyla yazılır.
// - Geri al tek adımdır ve yalnızca bellektedir: geri alınabilir işlem önceki defteri undoable'da saklar, başka her
//   değişiklik onu siler. Yeni eklenen ziyaretin (scope) ayrıntılarını girmek saklananı korur.
import type { OwnType, RecordType } from '../route';
import {
  EMPTY_JOURNAL,
  addVisit,
  createList,
  createOwnMany,
  createTrip,
  deleteList,
  deleteOwnMany,
  deleteRanking,
  deleteTrip,
  entryKey,
  getEntry,
  linkVenueVisit,
  newId,
  removeVisit,
  setAgain,
  setClosed,
  setGoal,
  setListItem,
  setRanking,
  setStampThreshold,
  setTripRoute,
  setWish,
  todayIso,
  updateList,
  updateOwn,
  updateTrip,
  updateVisit,
  visitCount,
  type GoalKind,
  type Journal,
  type ListInfo,
  type ListInput,
  type OwnPlace,
  type StampThreshold,
  type TripInfo,
  type TripInput,
  type TripRoute,
  type VisitPatch,
} from './model';
import type { CopyEntry, JournalStorage, Recovery } from './storage';

// load-failed: dosya okunamadı ya da bozuktu ve kenara alınamadı; üzerine yazmamak için kaydetme kapalı.
// migration-blocked: eski biçimli dosyanın geçiş kopyaları tamamlanamadı; defter görünür ama kaydetme kapalı. Kaydetmenin
// kapalı olduğunu söylediği için aynı açılıştaki kurtarma bildiriminin önüne geçer.
export type JournalNotice = Recovery | 'load-failed' | 'migration-blocked';

export type UndoLabel = 'visit-first' | 'visit-added' | 'wish-added' | 'wish-removed' | 'visit-removed';

export interface Undoable {
  // İşlemden önceki defter.
  readonly journal: Journal;
  readonly label: UndoLabel;
  // Yeni eklenen ziyaret: kaydın anahtarı ve dizideki sırası.
  readonly scope?: { readonly key: string; readonly index: number };
  // İşlemin anı (ms). Süreyi arayüz tutar; denetleyicide zamanlayıcı yoktur.
  readonly at: number;
}

export interface JournalState {
  status: 'loading' | 'ready';
  journal: Journal;
  saveState: 'idle' | 'saving' | 'error';
  notice: JournalNotice | null;
  undoable: Undoable | null;
}

// Defter değiştirilemedi: blocked: yüklenmedi ya da kaydetme kapalı (diskteki dosya korunuyor);
// copy-failed: önceki kayıt kopyası yazılamadı. İkisinde de defter değişmez.
export type ReplaceFailure = 'blocked' | 'copy-failed';

export class JournalReplaceError extends Error {
  readonly kind: ReplaceFailure;
  constructor(kind: ReplaceFailure, options?: { cause?: unknown }) {
    super(kind === 'blocked' ? 'Defter şu an değiştirilemez' : 'Önceki kayıt kopyası yazılamadı', options);
    this.name = 'JournalReplaceError';
    this.kind = kind;
  }
}

// saved: yeni defter dosyaya yazıldı; unsaved: bellekte değişti ama yazılamadı (kaydetme hatası çubuğu görünür).
export type ReplaceOutcome = 'saved' | 'unsaved';

export interface JournalController {
  getState(): JournalState;
  subscribe(listener: () => void): () => void;
  load(): Promise<void>;
  // Okunamayan dosyayı ('load-failed') yeniden okur; defter okunduysa true. Süren okuma varken ikincisi başlamaz.
  retryLoad(): Promise<boolean>;
  setWish(type: RecordType, id: string, on: boolean): void;
  // Bugünün tarihiyle ziyaret ekler; yeni ziyaretin dizideki sırasını döndürür (eklenmediyse undefined).
  addVisit(type: RecordType, id: string): number | undefined;
  updateVisit(type: RecordType, id: string, index: number, patch: VisitPatch): void;
  removeVisit(type: RecordType, id: string, index: number): void;
  setAgain(type: RecordType, id: string, value: boolean | null): void;
  // Lezzetin tadıldığı mekânı seçer; markVenue ise mekâna da aynı tarihle (tarihsizse tarihsiz) ve aynı gezi
  // bağıyla ziyaret ekler (tek değişiklik).
  setVisitVenue(type: RecordType, id: string, index: number, venueId: string, markVenue: boolean): void;
  // Yılın hedefini koyar ya da (null) kaldırır.
  setGoal(year: number, kind: GoalKind, value: number | null): void;
  setStampThreshold(threshold: StampThreshold): void;
  // Yeni gezinin kimliğini döndürür (eklenemediyse undefined).
  createTrip(input: TripInput): string | undefined;
  // Adı, tarihleri ve notu tümüyle yazar; rota durur.
  updateTrip(id: string, info: TripInfo): void;
  // Ziyaretler durur, yalnızca geziye bağları kalkar.
  deleteTrip(id: string): void;
  // null ya da duraksız rota, gezinin rotasını siler.
  setTripRoute(id: string, route: TripRoute | null): void;
  // Yeni listenin kimliğini döndürür (eklenemediyse undefined).
  createList(input: ListInput): string | undefined;
  updateList(id: string, info: ListInfo): void;
  // Kayıtlar durur; listenin sıralaması da silinir.
  deleteList(id: string): void;
  // Kaydı (anahtarıyla) listeye ekler ya da listeden çıkarır.
  setListItem(id: string, key: string, on: boolean): void;
  // Kendi yerini ya da mekânını ekler; yeni kimliği döndürür (eklenemediyse undefined).
  createOwn(type: OwnType, info: OwnPlace): string | undefined;
  // Bütün bilgiyi yeniden yazar; türü değişmez.
  updateOwn(type: OwnType, id: string, info: OwnPlace): void;
  // Yerle birlikte ziyaretleri, isteği, listelerdeki, sıralamalardaki ve rotalardaki yeri de silinir.
  deleteOwn(type: OwnType, id: string): void;
  // Hepsini tek değişiklikte ekler; anahtarlarını ("yer:k…") verilen sırayla döndürür. Biri bile eklenemiyorsa
  // hiçbirini eklemez, undefined döndürür.
  createOwnMany(type: OwnType, infos: readonly OwnPlace[]): string[] | undefined;
  // Anahtarlarıyla tek değişiklikte siler; kendi yerin olmayan anahtar atlanır.
  deleteOwnMany(keys: readonly string[]): void;
  // Kapsamın sırasını yazar (boş sıra siler) ve siler; kapsam rankedScopes.ts'ten gelir.
  setRanking(scope: string, keys: readonly string[]): void;
  deleteRanking(scope: string): void;
  // Kaydın (anahtarıyla) kapandı notunu koyar ya da kaldırır.
  setClosed(key: string, on: boolean): void;
  // Saklanan defteri geri koyar ve hemen kaydeder; saklanan yoksa bir şey yapmaz.
  undo(): void;
  // Saklananı siler; defter değişmez.
  dismissUndo(): void;
  // Bekleyen değişikliği hemen yazar; süren yazmalar bitince dosyadaki defteri döndürür. Kaydedilememiş değişiklik
  // varsa, kaydetme kapalıysa ve defter yüklenmediyse null.
  flush(): Promise<Journal | null>;
  retrySave(): void;
  // Defteri bütünüyle değiştirir (yedekten geri yükleme). Başarısızlıkta JournalReplaceError fırlatır.
  replaceJournal(next: Journal): Promise<ReplaceOutcome>;
  // Ayrı saklanan kopyalar (JournalStorage). Defteri değiştirmez.
  listCopies(): Promise<CopyEntry[]>;
  readCopy(name: string): Promise<string>;
  removeCopy(name: string): Promise<void>;
  // Bekleyen zamanlayıcıyı temizler (testler).
  dispose(): void;
}

export interface JournalControllerOptions {
  storage: JournalStorage;
  now?: () => Date;
  noteDebounceMs?: number;
  // Hazır durumla başlatmak için (testler, sunucu tarafı çizim); verilirse load() bir şey yapmaz.
  initialState?: JournalState;
}

export const NOTE_DEBOUNCE_MS = 400;

export const LOADING_STATE: JournalState = Object.freeze({
  status: 'loading',
  journal: EMPTY_JOURNAL,
  saveState: 'idle',
  notice: null,
  undoable: null,
});

// Hazır durumda başlayan durum (testler ve sunucu tarafı çizim için).
export function readyState(journal: Journal, notice: JournalNotice | null = null): JournalState {
  return { status: 'ready', journal, saveState: 'idle', notice, undoable: null };
}

// Yalnızca metin alanı değişiyorsa kaydetme bekletilir (tuş başına yazma olmasın).
function isTextOnly({ date, rating, where, trip }: VisitPatch): boolean {
  const textWhere = where === undefined || (where !== null && 'text' in where);
  return date === undefined && rating === undefined && trip === undefined && textWhere;
}

export function createJournalController({
  storage,
  now = () => new Date(),
  noteDebounceMs = NOTE_DEBOUNCE_MS,
  initialState,
}: JournalControllerOptions): JournalController {
  let state: JournalState = initialState ?? LOADING_STATE;
  const listeners = new Set<() => void>();
  let loadPromise: Promise<void> | undefined = initialState?.status === 'ready' ? Promise.resolve() : undefined;
  let saveBlocked = false;
  // Kaydedilmemiş değişiklik var mı.
  let dirty = false;
  // Dosyadaki defter; bilinmiyorsa null.
  let written: Journal | null = state.status === 'ready' ? state.journal : null;
  let writeLoop: Promise<void> | undefined;
  let retryPromise: Promise<boolean> | undefined;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  // Bu açılışta verilen son kimliklerin anı.
  const lastIds: { g?: number; l?: number; k?: number } = {};

  function setState(patch: Partial<JournalState>) {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) {
      listener();
    }
  }

  function clearDebounce() {
    if (debounceTimer !== undefined) {
      clearTimeout(debounceTimer);
      debounceTimer = undefined;
    }
  }

  async function runWrites(): Promise<void> {
    let failed = false;
    while (dirty) {
      dirty = false;
      const snapshot = state.journal;
      try {
        await storage.save(snapshot);
        written = snapshot;
      } catch {
        // Değişiklik kaydedilemedi: bir sonraki denemede yeniden yazılsın.
        dirty = true;
        failed = true;
        break;
      }
    }
    writeLoop = undefined;
    setState({ saveState: failed ? 'error' : 'idle' });
  }

  function requestSave() {
    dirty = true;
    if (saveBlocked) {
      setState({ saveState: 'error' });
      return;
    }
    if (writeLoop === undefined) {
      setState({ saveState: 'saving' });
      writeLoop = runWrites();
    }
  }

  // Verilmeyen undoable saklananı siler: araya giren değişiklik geri alınmaz.
  function change(next: Journal, debounce: boolean, undoable: Undoable | null = null) {
    if (next === state.journal) {
      return;
    }
    setState({ journal: next, undoable });
    clearDebounce();
    if (debounce) {
      // Bekleyen not, zamanlayıcı dolunca ya da başka bir değişiklikle ya da flush() ile yazılır.
      debounceTimer = setTimeout(() => {
        debounceTimer = undefined;
        requestSave();
      }, noteDebounceMs);
    } else {
      requestSave();
    }
  }

  const ready = () => state.status === 'ready';
  const today = () => todayIso(now());

  // Şu anki defteri saklayan geri al kaydı.
  function undoableNow(label: UndoLabel, scope?: Undoable['scope']): Undoable {
    return { journal: state.journal, label, ...(scope && { scope }), at: now().getTime() };
  }

  // Dokunulan ziyaret yeni eklenense saklanan kayıt; değilse null.
  function undoableOfVisit(key: string, index: number): Undoable | null {
    const scope = state.undoable?.scope;
    return scope?.key === key && scope.index === index ? state.undoable : null;
  }

  // Yeni gezi, liste ya da kendi yerlerin: kimlikleri anın kendisinden, ardışık çıkar; eklenmediyse undefined.
  function create(prefix: 'g' | 'l' | 'k', count: number, add: (journal: Journal, ids: readonly string[]) => Journal): string[] | undefined {
    if (!ready()) {
      return undefined;
    }
    // Aynı anda silinip yeniden açılanın kimliği de yenidir: silinen kimlik rotada ya da yedekte duruyor olabilir.
    const time = now().getTime();
    let last = lastIds[prefix] ?? 0;
    const ids = Array.from({ length: count }, () => {
      const id = newId(state.journal, prefix, Math.max(time, last + 1));
      last = parseInt(id.slice(1), 36);
      return id;
    });
    const next = add(state.journal, ids);
    if (next === state.journal) {
      return undefined;
    }
    lastIds[prefix] = last;
    change(next, false);
    return ids;
  }

  function createOwnPlaces(type: OwnType, infos: readonly OwnPlace[]): string[] | undefined {
    return create('k', infos.length, (journal, ids) =>
      createOwnMany(journal, infos.map((info, index) => ({ key: entryKey(type, ids[index]), info }))),
    );
  }

  function deleteOwnPlaces(keys: readonly string[]) {
    if (ready()) {
      change(deleteOwnMany(state.journal, keys), false);
    }
  }

  // Açılıştaki okuma; "Yeniden dene" de bunu çağırır. Okunamayan dosyada hiçbir şey yazılmaz (storage.ts).
  function read(): Promise<void> {
    return storage.load().then(
      (result) => {
        // Okunamayan defterin yerine konan boş defterde kalan hiçbir şey yazılmasın.
        clearDebounce();
        dirty = false;
        saveBlocked = result.migration === 'copy-failed';
        written = result.journal;
        setState({
          status: 'ready',
          journal: result.journal,
          saveState: 'idle',
          notice: saveBlocked ? 'migration-blocked' : (result.recovered ?? null),
          undoable: null,
        });
        if (result.migration === 'done') {
          requestSave();
        }
      },
      () => {
        // Yinelenen okuma da başarısızsa bellekteki defter, geri al ve kayıt durumu olduğu gibi kalır.
        if (state.notice === 'load-failed') {
          return;
        }
        saveBlocked = true;
        setState({ status: 'ready', journal: EMPTY_JOURNAL, notice: 'load-failed' });
      },
    );
  }

  // Son ayrılan dosya da silindiyse onu gösteren uyarı kalkar. Kalan liste okunamazsa uyarı durur.
  async function dropSetAsideNotice() {
    if (state.notice !== 'corrupt-set-aside') {
      return;
    }
    try {
      const copies = await storage.listCopies();
      if (!copies.some((copy) => copy.kind === 'corrupt')) {
        setState({ notice: null });
      }
    } catch {
      // Silme başarılıdır; yalnız uyarının kalkıp kalkmayacağı bilinemez.
    }
  }

  async function flush(): Promise<Journal | null> {
    if (debounceTimer !== undefined) {
      clearDebounce();
      requestSave();
    }
    while (writeLoop !== undefined) {
      await writeLoop;
    }
    return dirty || saveBlocked ? null : written;
  }

  return {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    load() {
      // Bir kez yüklenir (StrictMode'un çift etkisi ikinci yüklemeyi başlatmaz).
      loadPromise ??= read();
      return loadPromise;
    },

    retryLoad() {
      if (retryPromise === undefined && state.notice !== 'load-failed') {
        return Promise.resolve(true);
      }
      retryPromise ??= read().then(() => {
        retryPromise = undefined;
        return state.notice !== 'load-failed';
      });
      return retryPromise;
    },

    setWish(type, id, on) {
      if (ready()) {
        change(setWish(state.journal, type, id, on, today()), false, undoableNow(on ? 'wish-added' : 'wish-removed'));
      }
    },

    addVisit(type, id) {
      if (!ready()) {
        return undefined;
      }
      const index = visitCount(state.journal, type, id);
      const next = addVisit(state.journal, type, id, today());
      if (next === state.journal) {
        return undefined;
      }
      const label = index === 0 ? 'visit-first' : 'visit-added';
      change(next, false, undoableNow(label, { key: entryKey(type, id), index }));
      return index;
    },

    updateVisit(type, id, index, patch) {
      if (ready()) {
        const next = updateVisit(state.journal, type, id, index, patch, today());
        change(next, isTextOnly(patch), undoableOfVisit(entryKey(type, id), index));
      }
    },

    removeVisit(type, id, index) {
      if (ready()) {
        change(removeVisit(state.journal, type, id, index), false, undoableNow('visit-removed'));
      }
    },

    setAgain(type, id, value) {
      if (ready()) {
        change(setAgain(state.journal, type, id, value), false);
      }
    },

    setVisitVenue(type, id, index, venueId, markVenue) {
      if (!ready()) {
        return;
      }
      const chosen = updateVisit(state.journal, type, id, index, { where: { venue: venueId } }, today());
      const visit = getEntry(chosen, type, id)?.visits?.[index];
      // Seçim geçersizse (lezzet değil, ziyaret yok, kimlik bozuk) mekân da işaretlenmez.
      if (!visit?.where || !('venue' in visit.where) || visit.where.venue !== venueId) {
        return;
      }
      const next = markVenue ? linkVenueVisit(chosen, venueId, visit.date, visit.trip) : chosen;
      const added = next !== chosen ? undoableNow('visit-added') : null;
      change(next, false, undoableOfVisit(entryKey(type, id), index) ?? added);
    },

    setGoal(year, kind, value) {
      if (ready()) {
        change(setGoal(state.journal, year, kind, value), false);
      }
    },

    setStampThreshold(threshold) {
      if (ready()) {
        change(setStampThreshold(state.journal, threshold), false);
      }
    },

    createTrip(input) {
      return create('g', 1, (journal, [id]) => createTrip(journal, id, input))?.[0];
    },

    updateTrip(id, info) {
      if (ready()) {
        change(updateTrip(state.journal, id, info), false);
      }
    },

    deleteTrip(id) {
      if (ready()) {
        change(deleteTrip(state.journal, id), false);
      }
    },

    setTripRoute(id, route) {
      if (ready()) {
        change(setTripRoute(state.journal, id, route), false);
      }
    },

    createList(input) {
      return create('l', 1, (journal, [id]) => createList(journal, id, input))?.[0];
    },

    updateList(id, info) {
      if (ready()) {
        change(updateList(state.journal, id, info), false);
      }
    },

    deleteList(id) {
      if (ready()) {
        change(deleteList(state.journal, id), false);
      }
    },

    setListItem(id, key, on) {
      if (ready()) {
        change(setListItem(state.journal, id, key, on), false);
      }
    },

    createOwn(type, info) {
      return createOwnPlaces(type, [info])?.[0];
    },

    updateOwn(type, id, info) {
      if (ready()) {
        change(updateOwn(state.journal, entryKey(type, id), info), false);
      }
    },

    deleteOwn(type, id) {
      deleteOwnPlaces([entryKey(type, id)]);
    },

    createOwnMany(type, infos) {
      return createOwnPlaces(type, infos)?.map((id) => entryKey(type, id));
    },

    deleteOwnMany: deleteOwnPlaces,

    setRanking(scope, keys) {
      if (ready()) {
        change(setRanking(state.journal, scope, keys), false);
      }
    },

    deleteRanking(scope) {
      if (ready()) {
        change(deleteRanking(state.journal, scope), false);
      }
    },

    setClosed(key, on) {
      if (ready()) {
        change(setClosed(state.journal, key, on), false);
      }
    },

    undo() {
      if (state.undoable) {
        change(state.undoable.journal, false);
      }
    },

    dismissUndo() {
      if (state.undoable) {
        setState({ undoable: null });
      }
    },

    flush,

    retrySave() {
      if (ready() && state.saveState === 'error') {
        clearDebounce();
        requestSave();
      }
    },

    async replaceJournal(next) {
      if (!ready() || saveBlocked) {
        throw new JournalReplaceError('blocked');
      }
      // Bekleyen not ve süren yazmalar önce biter; kopya o anki defterin tamamını taşır. Kopya yazılırken defter
      // değiştiyse değişiklik de kaybolmasın diye yeni bir kopya alınır (öncekiler silinmez).
      let copied: Journal;
      do {
        await flush();
        copied = state.journal;
        try {
          await storage.keepCopy(copied);
        } catch (error) {
          throw new JournalReplaceError('copy-failed', { cause: error });
        }
      } while (state.journal !== copied);
      clearDebounce();
      // Defter artık "boş başlatılmış" defter değil.
      setState({ journal: next, undoable: null, ...(state.notice === 'corrupt-set-aside' && { notice: null }) });
      requestSave();
      while (writeLoop !== undefined) {
        await writeLoop;
      }
      return state.saveState === 'error' ? 'unsaved' : 'saved';
    },

    listCopies: () => storage.listCopies(),
    readCopy: (name) => storage.readCopy(name),
    async removeCopy(name) {
      await storage.removeCopy(name);
      await dropSetAsideNotice();
    },

    dispose() {
      clearDebounce();
      listeners.clear();
    },
  };
}
