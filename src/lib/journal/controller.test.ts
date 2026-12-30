// Kabul ölçütü 3'ün (02-urun.md) telefonsuz kanıtı: işaretle, tarih ve not değiştir, uygulama kapanıp açılınca durur.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createJournalController, readyState, type JournalController } from './controller';
import { corruptFileName, keptCopyFileName } from './copies';
import { EMPTY_JOURNAL, addVisit, latestVisit, serializeJournal, type Journal } from './model';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter, type FileAdapter, type JournalStorage } from './storage';

// Telefonun yerel saatiyle 13 Aralık 2026, öğleden sonra.
const NOW = () => new Date(2026, 11, 13, 15, 30);
const TODAY = '2026-12-13';

type Memory = ReturnType<typeof createMemoryAdapter>;

// Yazma sayısını sayan, istenirse yazmayı bekleten ya da başarısız kılan bağdaştırıcı.
function countingAdapter(memory: Memory) {
  let failNext = 0;
  let gate: Promise<void> | undefined;
  const state = { writes: 0, concurrent: 0, maxConcurrent: 0 };
  const adapter: FileAdapter = {
    ...memory,
    async writeText(name, text) {
      state.writes += 1;
      state.concurrent += 1;
      state.maxConcurrent = Math.max(state.maxConcurrent, state.concurrent);
      try {
        if (gate) {
          await gate;
        }
        if (failNext > 0) {
          failNext -= 1;
          throw new Error('disk dolu');
        }
        await memory.writeText(name, text);
      } finally {
        state.concurrent -= 1;
      }
    },
  };
  return {
    adapter,
    state,
    failWrites(count: number) {
      failNext = count;
    },
    hold() {
      let release = () => {};
      gate = new Promise<void>((resolve) => {
        release = () => {
          gate = undefined;
          resolve();
        };
      });
      return release;
    },
  };
}

async function settle() {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
}

function open(memory: FileAdapter, extra: Partial<Parameters<typeof createJournalController>[0]> = {}): JournalController {
  return createJournalController({ storage: createJournalStorage(memory, NOW), now: NOW, ...extra });
}

const controllers: JournalController[] = [];
function track(controller: JournalController) {
  controllers.push(controller);
  return controller;
}

afterEach(() => {
  for (const controller of controllers.splice(0)) {
    controller.dispose();
  }
  vi.useRealTimers();
});

describe('ölçüt 3: gittim ve yedim işareti kalıcıdır', () => {
  it('işaretle → bugünün tarihi; tarih ve not değişir; yeni açılışta hepsi durur', async () => {
    const memory = createMemoryAdapter();
    const first = track(open(memory));
    await first.load();
    expect(first.getState().status).toBe('ready');

    first.addVisit('yer', '23-harput-kalesi');
    expect(latestVisit(first.getState().journal, 'yer', '23-harput-kalesi')).toStrictEqual({ date: TODAY });

    first.addVisit('lezzet', '23-harput-koftesi');
    first.updateVisit('yer', '23-harput-kalesi', 0, { date: '2026-10-01' });
    first.updateVisit('yer', '23-harput-kalesi', 0, { note: 'Gün batımında çık.' });
    await first.flush();
    expect(first.getState().saveState).toBe('idle');

    // "Uygulama kapanıp açılır": aynı dosyalar üzerinde yepyeni bir denetleyici.
    const second = track(open(memory));
    expect(second.getState().status).toBe('loading');
    await second.load();
    const journal = second.getState().journal;
    expect(latestVisit(journal, 'yer', '23-harput-kalesi')).toEqual({ date: '2026-10-01', note: 'Gün batımında çık.' });
    expect(latestVisit(journal, 'lezzet', '23-harput-koftesi')).toStrictEqual({ date: TODAY });
    expect(second.getState().notice).toBeNull();
  });

  it('işaret kaldırma da kalıcıdır', async () => {
    const memory = createMemoryAdapter();
    const first = track(open(memory));
    await first.load();
    first.addVisit('mekan', '23-x');
    first.addVisit('yer', '23-y');
    await first.flush();
    first.removeVisit('mekan', '23-x', 0);
    await first.flush();

    const second = track(open(memory));
    await second.load();
    expect(latestVisit(second.getState().journal, 'mekan', '23-x')).toBeUndefined();
    expect(latestVisit(second.getState().journal, 'yer', '23-y')).toBeDefined();
  });

  it('geçersiz ya da ileri tarih yok sayılır', async () => {
    const controller = track(open(createMemoryAdapter()));
    await controller.load();
    controller.addVisit('yer', 'a');
    const before = controller.getState().journal;
    controller.updateVisit('yer', 'a', 0, { date: '' });
    controller.updateVisit('yer', 'a', 0, { date: '2026-12-14' });
    controller.updateVisit('yer', 'a', 0, { date: '2026-02-30' });
    expect(controller.getState().journal).toBe(before);
  });

  it('kurtarma bildirimi duruma geçer', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: 'bozuk' });
    const controller = track(open(memory));
    await controller.load();
    expect(controller.getState()).toMatchObject({ status: 'ready', notice: 'corrupt-set-aside', journal: EMPTY_JOURNAL });
  });
});

describe('kaydetme düzeni', () => {
  it('yazmalar sıralı ve birleştirilir: yazma sürerken gelen değişiklikler tek yazmayla kaydedilir', async () => {
    const memory = createMemoryAdapter();
    const counting = countingAdapter(memory);
    const controller = track(open(counting.adapter));
    await controller.load();

    const release = counting.hold();
    controller.addVisit('yer', 'a');
    await settle();
    expect(counting.state.writes).toBe(1);
    expect(controller.getState().saveState).toBe('saving');

    controller.addVisit('yer', 'b');
    controller.addVisit('yer', 'c');
    controller.removeVisit('yer', 'b', 0);
    await settle();
    // İlk yazma bitmeden ikinci başlamaz.
    expect(counting.state.writes).toBe(1);

    release();
    await controller.flush();
    expect(counting.state.writes).toBe(2);
    expect(counting.state.maxConcurrent).toBe(1);
    expect(controller.getState().saveState).toBe('idle');

    const reopened = track(open(memory));
    await reopened.load();
    expect(Object.keys(reopened.getState().journal.entries).sort()).toEqual(['yer:a', 'yer:c']);
  });

  it('değişmeyen işlem yazma başlatmaz', async () => {
    const counting = countingAdapter(createMemoryAdapter());
    const controller = track(open(counting.adapter));
    await controller.load();
    controller.removeVisit('yer', 'yok', 0);
    controller.updateVisit('yer', 'yok', 0, { note: 'not' });
    await controller.flush();
    expect(counting.state.writes).toBe(0);
  });

  describe('not yazımı bekletilir', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it('400 ms dolmadan yazılmaz; ardışık tuşlar tek yazma olur', async () => {
      const counting = countingAdapter(createMemoryAdapter());
      const controller = track(open(counting.adapter));
      await controller.load();
      controller.addVisit('yer', 'a');
      await controller.flush();
      expect(counting.state.writes).toBe(1);

      controller.updateVisit('yer', 'a', 0, { note: 'G' });
      await vi.advanceTimersByTimeAsync(200);
      controller.updateVisit('yer', 'a', 0, { note: 'Gü' });
      await vi.advanceTimersByTimeAsync(200);
      controller.updateVisit('yer', 'a', 0, { note: 'Güzel' });
      await vi.advanceTimersByTimeAsync(399);
      expect(counting.state.writes).toBe(1);
      // Bellekteki durum hemen günceldir.
      expect(latestVisit(controller.getState().journal, 'yer', 'a')?.note).toBe('Güzel');

      await vi.advanceTimersByTimeAsync(1);
      await controller.flush();
      expect(counting.state.writes).toBe(2);
    });

    it('flush() bekleyen notu hemen yazar', async () => {
      const memory = createMemoryAdapter();
      const counting = countingAdapter(memory);
      const controller = track(open(counting.adapter));
      await controller.load();
      controller.addVisit('yer', 'a');
      controller.updateVisit('yer', 'a', 0, { note: 'Hemen yaz' });
      await controller.flush();
      const writesAfterFlush = counting.state.writes;
      const reopened = track(open(memory));
      await reopened.load();
      expect(latestVisit(reopened.getState().journal, 'yer', 'a')?.note).toBe('Hemen yaz');
      await vi.advanceTimersByTimeAsync(1000);
      await controller.flush();
      // Zamanlayıcı iptal edildiği için fazladan yazma yok.
      expect(counting.state.writes).toBe(writesAfterFlush);
    });

    it('bekleyen notun ardından gelen işaret, notu da hemen yazar', async () => {
      const memory = createMemoryAdapter();
      const controller = track(open(memory));
      await controller.load();
      controller.addVisit('yer', 'a');
      controller.updateVisit('yer', 'a', 0, { note: 'not' });
      controller.addVisit('yer', 'b');
      await controller.flush();
      const reopened = track(open(memory));
      await reopened.load();
      expect(latestVisit(reopened.getState().journal, 'yer', 'a')?.note).toBe('not');
    });
  });

  it('başarısız kayıt: defter bellekte kalır, hata durumu; yeniden deneme başarılı olunca hata kalkar', async () => {
    const memory = createMemoryAdapter();
    const counting = countingAdapter(memory);
    const controller = track(open(counting.adapter));
    await controller.load();

    counting.failWrites(1);
    controller.addVisit('yer', 'a');
    await controller.flush();
    expect(controller.getState().saveState).toBe('error');
    expect(latestVisit(controller.getState().journal, 'yer', 'a')).toBeDefined();
    expect(memory.files.has(CURRENT_FILE)).toBe(false);

    controller.retrySave();
    await controller.flush();
    expect(controller.getState().saveState).toBe('idle');
    const reopened = track(open(memory));
    await reopened.load();
    expect(latestVisit(reopened.getState().journal, 'yer', 'a')).toBeDefined();
  });

  it('flush() dosyaya yazılmış defteri döndürür; yazılamayan değişiklik dururken ve kaydetme kapalıyken null', async () => {
    const memory = createMemoryAdapter();
    const counting = countingAdapter(memory);
    const controller = track(open(counting.adapter));
    expect(await controller.flush()).toBeNull();
    await controller.load();
    expect(await controller.flush()).toEqual(EMPTY_JOURNAL);
    controller.addVisit('yer', 'a');
    controller.addVisit('yer', 'b');
    expect(await controller.flush()).toBe(controller.getState().journal);

    counting.failWrites(1);
    controller.addVisit('yer', 'c');
    expect(await controller.flush()).toBeNull();
    // Yeniden denenmeden de, değişmeyen bir işlemden sonra da yazılmamıştır.
    controller.removeVisit('yer', 'yok', 0);
    expect(await controller.flush()).toBeNull();
    controller.retrySave();
    const written = await controller.flush();
    expect(written).toBe(controller.getState().journal);
    expect(memory.files.get(CURRENT_FILE)).toBe(serializeJournal(written ?? EMPTY_JOURNAL));

    const failing = track(open({ ...memory, readText: () => Promise.reject(new Error('okunamadı')) }));
    await failing.load();
    expect(failing.getState().notice).toBe('load-failed');
    expect(await failing.flush()).toBeNull();
  });

  it('hatadan sonraki başarılı değişiklik kaydı hatayı da kaldırır', async () => {
    const counting = countingAdapter(createMemoryAdapter());
    const controller = track(open(counting.adapter));
    await controller.load();
    counting.failWrites(1);
    controller.addVisit('yer', 'a');
    await controller.flush();
    expect(controller.getState().saveState).toBe('error');
    controller.addVisit('yer', 'b');
    await controller.flush();
    expect(controller.getState().saveState).toBe('idle');
  });

  it('yükleme bitmeden gelen işlemler yok sayılır', async () => {
    const counting = countingAdapter(createMemoryAdapter());
    const controller = track(open(counting.adapter));
    controller.addVisit('yer', 'a');
    controller.updateVisit('yer', 'a', 0, { note: 'x' });
    controller.retrySave();
    const loading = controller.load();
    controller.addVisit('yer', 'a');
    expect(controller.getState().journal).toBe(EMPTY_JOURNAL);
    await loading;
    await controller.flush();
    expect(counting.state.writes).toBe(0);
    expect(controller.getState().journal).toEqual(EMPTY_JOURNAL);
  });

  it('load() iki kez çağrılsa da bir kez yükler (StrictMode)', async () => {
    let loads = 0;
    const inner = createJournalStorage(createMemoryAdapter(), NOW);
    const storage: JournalStorage = {
      load: () => {
        loads += 1;
        return inner.load();
      },
      save: (journal: Journal) => inner.save(journal),
      keepCopy: (journal: Journal) => inner.keepCopy(journal),
      listCopies: () => inner.listCopies(),
      readCopy: (name) => inner.readCopy(name),
      removeCopy: (name) => inner.removeCopy(name),
    };
    const controller = track(createJournalController({ storage, now: NOW }));
    await Promise.all([controller.load(), controller.load()]);
    expect(loads).toBe(1);
  });

  it('dosya okunamaz ve kenara alınamazsa: boş defter, bildirim ve kaydetme kapalı (eski dosya korunur)', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: 'bozuk' });
    const failing: FileAdapter = {
      ...memory,
      rename: async () => {
        throw new Error('taşınamadı');
      },
    };
    const controller = track(open(failing));
    await controller.load();
    expect(controller.getState()).toMatchObject({ status: 'ready', notice: 'load-failed' });
    controller.addVisit('yer', 'a');
    await controller.flush();
    expect(controller.getState().saveState).toBe('error');
    expect(memory.files.get(CURRENT_FILE)).toBe('bozuk');
  });

  it('abonelere her değişiklik bildirilir; durum nesnesi değişiklik yokken aynı kalır', async () => {
    const controller = track(open(createMemoryAdapter()));
    const listener = vi.fn();
    const unsubscribe = controller.subscribe(listener);
    await controller.load();
    expect(listener).toHaveBeenCalled();
    const snapshot = controller.getState();
    expect(controller.getState()).toBe(snapshot);
    unsubscribe();
    listener.mockClear();
    controller.addVisit('yer', 'a');
    expect(listener).not.toHaveBeenCalled();
    await controller.flush();
  });

  it('hazır başlangıç durumu verilen denetleyici yüklemez', async () => {
    const initial = addVisit(EMPTY_JOURNAL, 'yer', 'a', TODAY);
    const memory = createMemoryAdapter({ [CURRENT_FILE]: serializeJournal(EMPTY_JOURNAL) });
    const controller = track(open(memory, { initialState: readyState(initial) }));
    await controller.load();
    expect(controller.getState().journal).toBe(initial);
  });
});

describe('kenara ayrılan dosyanın uyarısı kurtarmayla kalkar', () => {
  const RESTORED = addVisit(EMPTY_JOURNAL, 'yer', 'a', TODAY);
  const OLD_CORRUPT = corruptFileName(1797000000000, 0);

  // Bozuk dosyayla açılır: dosya kenara ayrılır, defter boş başlar. extra: önceden duran kopyalar.
  async function setAside(extra: Record<string, string> = {}, override: (storage: JournalStorage) => Partial<JournalStorage> = () => ({})) {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: 'bozuk', ...extra });
    const inner = createJournalStorage(memory, NOW);
    const controller = track(createJournalController({ storage: { ...inner, ...override(inner) }, now: NOW }));
    await controller.load();
    expect(controller.getState().notice).toBe('corrupt-set-aside');
    const corrupt = (await inner.listCopies()).filter((copy) => copy.kind === 'corrupt').map((copy) => copy.name);
    return { controller, memory, corrupt };
  }

  it('başarılı geri yükleme uyarıyı kaldırır ve dinleyicilere bildirir', async () => {
    const { controller } = await setAside();
    const seen: (string | null)[] = [];
    controller.subscribe(() => seen.push(controller.getState().notice));
    await expect(controller.replaceJournal(RESTORED)).resolves.toBe('saved');
    expect(controller.getState().notice).toBeNull();
    expect(seen).toContain(null);
  });

  it('başarısız geri yükleme uyarıya dokunmaz', async () => {
    const { controller } = await setAside({}, () => ({ keepCopy: () => Promise.reject(new Error('yer yok')) }));
    await expect(controller.replaceJournal(RESTORED)).rejects.toMatchObject({ kind: 'copy-failed' });
    expect(controller.getState().notice).toBe('corrupt-set-aside');
  });

  it('son ayrılan dosya silinince uyarı kalkar; öteki türden kopyalar sayılmaz', async () => {
    const { controller, corrupt } = await setAside({ [keptCopyFileName(1797000000000, 0)]: serializeJournal(RESTORED) });
    expect(corrupt).toHaveLength(1);
    await controller.removeCopy(corrupt[0]);
    expect(controller.getState().notice).toBeNull();
  });

  it('başka bir ayrılan dosya duruyorsa uyarı kalır', async () => {
    const { controller } = await setAside({ [OLD_CORRUPT]: 'bozuk' });
    await controller.removeCopy(OLD_CORRUPT);
    expect(controller.getState().notice).toBe('corrupt-set-aside');
  });

  it('kalan liste okunamazsa uyarı kalır ve silme yine başarılı sayılır', async () => {
    const { controller, memory, corrupt } = await setAside({}, () => ({ listCopies: () => Promise.reject(new Error('okunamıyor')) }));
    await expect(controller.removeCopy(corrupt[0])).resolves.toBeUndefined();
    expect(memory.files.has(corrupt[0])).toBe(false);
    expect(controller.getState().notice).toBe('corrupt-set-aside');
  });

  it('silme başarısızsa hata aynen döner ve uyarı kalır', async () => {
    const error = new Error('silinemedi');
    const { controller, corrupt } = await setAside({}, () => ({ removeCopy: () => Promise.reject(error) }));
    await expect(controller.removeCopy(corrupt[0])).rejects.toBe(error);
    expect(controller.getState().notice).toBe('corrupt-set-aside');
  });

  it.each(['from-new', 'from-previous', 'load-failed', 'migration-blocked'] as const)('%s uyarısı etkilenmez', async (notice) => {
    const name = keptCopyFileName(1797000000000, 0);
    const memory = createMemoryAdapter({ [name]: serializeJournal(RESTORED) });
    const controller = track(open(memory, { initialState: readyState(EMPTY_JOURNAL, notice) }));
    await controller.removeCopy(name);
    expect(controller.getState().notice).toBe(notice);
    await controller.replaceJournal(RESTORED);
    expect(controller.getState().notice).toBe(notice);
  });
});
