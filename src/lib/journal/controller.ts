// Defter denetleyicisi: arayüzden bağımsız durum ve kaydetme düzeni.
// - Her değişiklik durumu hemen günceller ve kaydedilir.
// - Yazmalar sıralıdır (aynı anda iki yazma olmaz) ve birleştirilir: yazma sürerken gelen değişiklikler
//   bittiğinde tek bir yazmayla, en son defterle kaydedilir.
// - Not yazımı yaklaşık 400 ms bekletilir; flush() bekleyeni hemen yazar.
// - Kaydetme başarısız olursa bellekteki defter korunur, saveState 'error' olur; retrySave() yeniden dener.
// - Eski biçimli dosya yüklendiyse defter hemen yeni biçimde kaydedilir; dosyanın kopyası alınamadıysa kaydetme
//   kapanır ve diskteki dosya olduğu gibi kalır.
// - replaceJournal (yedekten geri yükleme): önce o anki defterin ayrı bir kopyası yazılır; kopya yazılamazsa
//   defter değişmez. Sonra defter değiştirilir ve olağan kaydetme yoluyla yazılır.
// - Geri al tek adımdır ve yalnızca bellektedir: geri alınabilir işlem önceki defteri undoable'da saklar, başka her
//   değişiklik onu siler. Yeni eklenen ziyaretin (scope) ayrıntılarını girmek saklananı korur.
import type { RecordType } from '../route';
import { addMark, removeMark, setMarkDate, setMarkNote } from './compat';
import {
  EMPTY_JOURNAL,
  addVisit,
  entryKey,
  getEntry,
  linkVenueVisit,
  removeVisit,
  setAgain,
  setWish,
  todayIso,
  updateVisit,
  visitCount,
  type Journal,
  type VisitPatch,
} from './model';
import type { JournalStorage, Recovery } from './storage';

// load-failed: dosya okunamadı ya da bozuktu ve kenara alınamadı; üzerine yazmamak için kaydetme kapalı.
// migration-blocked: eski biçimli dosyanın kopyası yazılamadı; defter görünür ama kaydetme kapalı. Kaydetmenin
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
  mark(type: RecordType, id: string): void;
  unmark(type: RecordType, id: string): void;
  setDate(type: RecordType, id: string, date: string): void;
  setNote(type: RecordType, id: string, note: string): void;
  setWish(type: RecordType, id: string, on: boolean): void;
  // Bugünün tarihiyle ziyaret ekler; yeni ziyaretin dizideki sırasını döndürür (eklenmediyse undefined).
  addVisit(type: RecordType, id: string): number | undefined;
  updateVisit(type: RecordType, id: string, index: number, patch: VisitPatch): void;
  removeVisit(type: RecordType, id: string, index: number): void;
  setAgain(type: RecordType, id: string, value: boolean | null): void;
  // Lezzetin tadıldığı mekânı seçer; markVenue ise mekâna da aynı tarihle ziyaret ekler (tek değişiklik).
  setVisitVenue(type: RecordType, id: string, index: number, venueId: string, markVenue: boolean): void;
  // Saklanan defteri geri koyar ve hemen kaydeder; saklanan yoksa bir şey yapmaz.
  undo(): void;
  // Saklananı siler; defter değişmez.
  dismissUndo(): void;
  // Bekleyen değişikliği hemen yazar; süren yazmalar bitince çözülür.
  flush(): Promise<void>;
  retrySave(): void;
  // Defteri bütünüyle değiştirir (yedekten geri yükleme). Başarısızlıkta JournalReplaceError fırlatır.
  replaceJournal(next: Journal): Promise<ReplaceOutcome>;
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
function isTextOnly({ date, rating, where }: VisitPatch): boolean {
  return date === undefined && rating === undefined && (where === undefined || (where !== null && 'text' in where));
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
  let writeLoop: Promise<void> | undefined;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;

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

  async function flush(): Promise<void> {
    if (debounceTimer !== undefined) {
      clearDebounce();
      requestSave();
    }
    while (writeLoop !== undefined) {
      await writeLoop;
    }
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
      loadPromise ??= storage.load().then(
        (result) => {
          saveBlocked = result.migration === 'copy-failed';
          setState({
            status: 'ready',
            journal: result.journal,
            notice: saveBlocked ? 'migration-blocked' : (result.recovered ?? null),
          });
          if (result.migration === 'done') {
            requestSave();
          }
        },
        () => {
          saveBlocked = true;
          setState({ status: 'ready', journal: EMPTY_JOURNAL, notice: 'load-failed' });
        },
      );
      return loadPromise;
    },

    mark(type, id) {
      if (ready()) {
        change(addMark(state.journal, type, id, todayIso(now())), false);
      }
    },

    unmark(type, id) {
      if (ready()) {
        change(removeMark(state.journal, type, id), false);
      }
    },

    setDate(type, id, date) {
      if (ready()) {
        change(setMarkDate(state.journal, type, id, date, todayIso(now())), false);
      }
    },

    setNote(type, id, note) {
      if (ready()) {
        change(setMarkNote(state.journal, type, id, note), true);
      }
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
      const next = markVenue ? linkVenueVisit(chosen, venueId, visit.date) : chosen;
      const added = next !== chosen ? undoableNow('visit-added') : null;
      change(next, false, undoableOfVisit(entryKey(type, id), index) ?? added);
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
      // Bekleyen not ve süren yazmalar önce biter; kopya o anki defterin tamamını taşır.
      await flush();
      try {
        await storage.keepCopy(state.journal);
      } catch (error) {
        throw new JournalReplaceError('copy-failed', { cause: error });
      }
      clearDebounce();
      setState({ journal: next, undoable: null });
      requestSave();
      while (writeLoop !== undefined) {
        await writeLoop;
      }
      return state.saveState === 'error' ? 'unsaved' : 'saved';
    },

    dispose() {
      clearDebounce();
      listeners.clear();
    },
  };
}
