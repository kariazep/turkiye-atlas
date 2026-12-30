import { describe, expect, it } from 'vitest';
import { shadowAdapter } from '../backup/rescue';
import { EMPTY_JOURNAL, addVisit, parseJournalFile, serializeJournal, type Journal } from './model';
import {
  CURRENT_FILE,
  NEW_FILE,
  PREVIOUS_FILE,
  createJournalStorage,
  createMemoryAdapter,
  type FileAdapter,
} from './storage';

const FIXED_NOW = () => new Date(Date.UTC(2026, 11, 13, 9, 0, 0));

const journalA: Journal = addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01');
const journalB: Journal = addVisit(journalA, 'lezzet', '23-harput-koftesi', '2026-10-02');
const journalC: Journal = addVisit(journalB, 'mekan', '23-x', '2026-10-03');

type Op = 'readText' | 'writeText' | 'rename' | 'remove' | 'exists';

// Her işlemi kaydeden; istenen sıradaki işlemde (çökme yerine) hata fırlatan bağdaştırıcı.
function instrumented(inner: FileAdapter, failAt = -1, partialWrite = false) {
  const log: string[] = [];
  let count = 0;
  const step = (op: Op, detail: string) => {
    const index = count;
    count += 1;
    log.push(`${op} ${detail}`);
    return index === failAt;
  };
  const adapter: FileAdapter = {
    listFiles: () => inner.listFiles(),
    async readText(name) {
      if (step('readText', name)) throw new Error('okuma hatası');
      return inner.readText(name);
    },
    async writeText(name, text) {
      if (step('writeText', name)) {
        if (partialWrite) {
          // Yarım kalan yazma: dosyada içeriğin yalnızca başı kalır.
          await inner.writeText(name, text.slice(0, Math.floor(text.length / 2)));
        }
        throw new Error('yazma hatası');
      }
      return inner.writeText(name, text);
    },
    async rename(from, to) {
      if (step('rename', `${from}>${to}`)) throw new Error('taşıma hatası');
      return inner.rename(from, to);
    },
    async remove(name) {
      if (step('remove', name)) throw new Error('silme hatası');
      return inner.remove(name);
    },
    async exists(name) {
      if (step('exists', name)) throw new Error('durum hatası');
      return inner.exists(name);
    },
  };
  return { adapter, log, count: () => count };
}

function writes(log: string[]): string[] {
  return log.filter((line) => !line.startsWith('readText') && !line.startsWith('exists'));
}

async function storageWithHistory() {
  const memory = createMemoryAdapter();
  const storage = createJournalStorage(memory, FIXED_NOW);
  await storage.save(journalA);
  await storage.save(journalB);
  return memory;
}

describe('kaydetme ve açma', () => {
  it('boş klasörde boş defterle başlar, bildirim yok', async () => {
    const result = await createJournalStorage(createMemoryAdapter(), FIXED_NOW).load();
    expect(result).toEqual({ journal: EMPTY_JOURNAL });
  });

  it('kaydedilen defter yeniden açılınca aynen gelir', async () => {
    const memory = createMemoryAdapter();
    await createJournalStorage(memory, FIXED_NOW).save(journalB);
    const result = await createJournalStorage(memory, FIXED_NOW).load();
    expect(result).toEqual({ journal: journalB });
    expect(memory.files.get(CURRENT_FILE)).toBe(serializeJournal(journalB));
  });

  it('üç dosyalı sıra: yeniye yaz, doğrula, eskiyi öncekiye taşı, yeniyi asıl yap', async () => {
    const memory = await storageWithHistory();
    const probe = instrumented(memory);
    await createJournalStorage(probe.adapter, FIXED_NOW).save(journalC);
    expect(probe.log).toEqual([
      `writeText ${NEW_FILE}`,
      `readText ${NEW_FILE}`,
      `exists ${CURRENT_FILE}`,
      `exists ${PREVIOUS_FILE}`,
      `remove ${PREVIOUS_FILE}`,
      `rename ${CURRENT_FILE}>${PREVIOUS_FILE}`,
      `rename ${NEW_FILE}>${CURRENT_FILE}`,
    ]);
    expect(parseJournalFile(memory.files.get(CURRENT_FILE) ?? '').journal).toEqual(journalC);
    expect(parseJournalFile(memory.files.get(PREVIOUS_FILE) ?? '').journal).toEqual(journalB);
    expect(memory.files.has(NEW_FILE)).toBe(false);
  });

  it('ilk kayıtta önceki kopya yoktur; taşıma hedefleri hep boştur', async () => {
    const memory = createMemoryAdapter();
    const probe = instrumented(memory);
    await createJournalStorage(probe.adapter, FIXED_NOW).save(journalA);
    expect(writes(probe.log)).toEqual([`writeText ${NEW_FILE}`, `rename ${NEW_FILE}>${CURRENT_FILE}`]);
    expect([...memory.files.keys()].sort()).toEqual([CURRENT_FILE]);
  });
});

describe('her adımda çökme: geçerli bir defter hep açılabilir', () => {
  // Bir kaydetmedeki işlem sayısı (yukarıdaki sıra): 7.
  for (let failAt = 0; failAt < 7; failAt += 1) {
    for (const partialWrite of [false, true]) {
      it(`işlem ${failAt + 1}${partialWrite ? ' (yarım yazma)' : ''} sırasında hata`, async () => {
        const memory = await storageWithHistory();
        const probe = instrumented(memory, failAt, partialWrite);
        await expect(createJournalStorage(probe.adapter, FIXED_NOW).save(journalC)).rejects.toThrow();
        const result = await createJournalStorage(memory, FIXED_NOW).load();
        // Ya eski (B) ya yeni (C) defter; asla boş ya da bozuk değil.
        expect([journalB, journalC]).toContainEqual(result.journal);
        // Hata sonrası bir sonraki kayıt da sorunsuz çalışır.
        await createJournalStorage(memory, FIXED_NOW).save(journalC);
        expect((await createJournalStorage(memory, FIXED_NOW).load()).journal).toEqual(journalC);
      });
    }
  }

  it('asıl dosya taşındıktan sonra çökme: yeni kopyadan açılır ve bildirilir', async () => {
    const memory = await storageWithHistory();
    // 7. işlem (yeni → asıl) başarısız: defter.json yok, defter.yeni.json ve defter.onceki.json var.
    const probe = instrumented(memory, 6);
    await expect(createJournalStorage(probe.adapter, FIXED_NOW).save(journalC)).rejects.toThrow();
    expect(memory.files.has(CURRENT_FILE)).toBe(false);
    const result = await createJournalStorage(memory, FIXED_NOW).load();
    expect(result).toEqual({ journal: journalC, recovered: 'from-new' });
    // Yarım kalan son adım açılışta tamamlanır: yeni kopya asıl dosya olur, önceki kopya korunur.
    expect(parseJournalFile(memory.files.get(CURRENT_FILE) ?? '').journal).toEqual(journalC);
    expect(memory.files.has(NEW_FILE)).toBe(false);
    expect(parseJournalFile(memory.files.get(PREVIOUS_FILE) ?? '').journal).toEqual(journalB);
  });

  it('yeni kopya asıl yapılamazsa yine ondan açılır', async () => {
    const memory = createMemoryAdapter({ [NEW_FILE]: serializeJournal(journalA) });
    const failing: FileAdapter = {
      ...memory,
      rename: async () => {
        throw new Error('taşınamadı');
      },
    };
    expect(await createJournalStorage(failing, FIXED_NOW).load()).toEqual({ journal: journalA, recovered: 'from-new' });
    expect(memory.files.get(NEW_FILE)).toBe(serializeJournal(journalA));
  });

  it('ilk kayıt yarım kaldıysa (yalnızca yeni dosya var) yeni dosyadan açılır', async () => {
    const memory = createMemoryAdapter({ [NEW_FILE]: serializeJournal(journalA) });
    expect(await createJournalStorage(memory, FIXED_NOW).load()).toEqual({ journal: journalA, recovered: 'from-new' });
  });
});

describe('açılış sırası ve bozuk dosya', () => {
  it('asıl dosya geçerliyse yalnızca o okunur', async () => {
    const memory = createMemoryAdapter({
      [CURRENT_FILE]: serializeJournal(journalB),
      [NEW_FILE]: serializeJournal(journalC),
      [PREVIOUS_FILE]: serializeJournal(journalA),
    });
    expect(await createJournalStorage(memory, FIXED_NOW).load()).toEqual({ journal: journalB });
  });

  it('asıl yok, yeni bozuk: önceki kopyadan açılır', async () => {
    const memory = createMemoryAdapter({ [NEW_FILE]: '{"schema', [PREVIOUS_FILE]: serializeJournal(journalA) });
    expect(await createJournalStorage(memory, FIXED_NOW).load()).toEqual({ journal: journalA, recovered: 'from-previous' });
  });

  it('bozuk asıl dosya silinmez, üzerine yazılmaz: ayrı ada taşınır, sonra yeni kopyadan açılır', async () => {
    const corrupt = '{"schemaVersion": 1, "marks": {"yer:x": {"date": "2026-02-30", "note": ""}}}';
    const memory = createMemoryAdapter({ [CURRENT_FILE]: corrupt, [NEW_FILE]: serializeJournal(journalB) });
    const result = await createJournalStorage(memory, FIXED_NOW).load();
    const setAside = `defter.bozuk-${FIXED_NOW().getTime()}.json`;
    expect(result).toEqual({ journal: journalB, recovered: 'from-new', setAsideAs: setAside });
    expect(memory.files.get(setAside)).toBe(corrupt);
    expect(memory.files.get(CURRENT_FILE)).toBe(serializeJournal(journalB));
  });

  it('bozuk asıl ve hiç sağlam kopya yok: boş defter, bozuk dosya saklanır ve sonraki kayıtlar ona dokunmaz', async () => {
    const corrupt = 'bozuk içerik';
    const memory = createMemoryAdapter({ [CURRENT_FILE]: corrupt, [PREVIOUS_FILE]: 'o da bozuk' });
    const storage = createJournalStorage(memory, FIXED_NOW);
    const result = await storage.load();
    const setAside = `defter.bozuk-${FIXED_NOW().getTime()}.json`;
    expect(result).toEqual({ journal: EMPTY_JOURNAL, recovered: 'corrupt-set-aside', setAsideAs: setAside });
    await storage.save(journalA);
    await storage.save(journalB);
    expect(memory.files.get(setAside)).toBe(corrupt);
    expect((await createJournalStorage(memory, FIXED_NOW).load()).journal).toEqual(journalB);
  });

  it('ileri sürümlü (okunamayan) dosya da kaybolmaz, kenara alınır', async () => {
    const future = JSON.stringify({ schemaVersion: 5, entries: {} });
    const memory = createMemoryAdapter({ [CURRENT_FILE]: future });
    const result = await createJournalStorage(memory, FIXED_NOW).load();
    expect(result.recovered).toBe('corrupt-set-aside');
    expect(memory.files.get(result.setAsideAs ?? '')).toBe(future);
  });

  it('kenara alma adı doluysa var olan dosyanın üzerine yazılmaz', async () => {
    const taken = `defter.bozuk-${FIXED_NOW().getTime()}.json`;
    const memory = createMemoryAdapter({ [CURRENT_FILE]: 'bozuk 2', [taken]: 'bozuk 1' });
    const result = await createJournalStorage(memory, FIXED_NOW).load();
    expect(result.setAsideAs).toBe(`defter.bozuk-${FIXED_NOW().getTime()}-2.json`);
    expect(memory.files.get(taken)).toBe('bozuk 1');
    expect(memory.files.get(result.setAsideAs ?? '')).toBe('bozuk 2');
  });

  it('bozuk dosya kenara alınamazsa açılış hata verir (üzerine yazılmasın diye)', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: 'bozuk' });
    const failing: FileAdapter = {
      ...memory,
      rename: async () => {
        throw new Error('taşınamadı');
      },
    };
    await expect(createJournalStorage(failing, FIXED_NOW).load()).rejects.toThrow();
    expect(memory.files.get(CURRENT_FILE)).toBe('bozuk');
  });

  it('dosya durumu okunamazsa (yok sanılmaz) açılış hata verir', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: serializeJournal(journalA) });
    const failing: FileAdapter = {
      ...memory,
      exists: async () => {
        throw new Error('erişilemedi');
      },
    };
    await expect(createJournalStorage(failing, FIXED_NOW).load()).rejects.toThrow();
  });
});

describe('var ama okunamayan dosya', () => {
  const setAside = `defter.bozuk-${FIXED_NOW().getTime()}.json`;

  function unreadable(memory: ReturnType<typeof createMemoryAdapter>, name: string): FileAdapter {
    return {
      ...memory,
      async readText(asked) {
        if (asked === name) throw new Error('okunamadı');
        return memory.readText(asked);
      },
    };
  }

  // Okunamayan dosyaya sıra gelsin diye ondan öncekiler yok ya da bozuk.
  const cases: [string, Record<string, string>][] = [
    [CURRENT_FILE, { [CURRENT_FILE]: serializeJournal(journalC), [NEW_FILE]: serializeJournal(journalB), [PREVIOUS_FILE]: serializeJournal(journalA) }],
    [NEW_FILE, { [NEW_FILE]: serializeJournal(journalB), [PREVIOUS_FILE]: serializeJournal(journalA) }],
    [NEW_FILE, { [CURRENT_FILE]: 'bozuk', [NEW_FILE]: serializeJournal(journalB), [PREVIOUS_FILE]: serializeJournal(journalA) }],
    [PREVIOUS_FILE, { [PREVIOUS_FILE]: serializeJournal(journalA) }],
    [PREVIOUS_FILE, { [CURRENT_FILE]: 'bozuk', [NEW_FILE]: 'o da bozuk', [PREVIOUS_FILE]: serializeJournal(journalA) }],
  ];

  for (const [name, files] of cases) {
    it(`${name} okunamıyor (${Object.keys(files).join(', ')} varken): açılış hata verir, hiçbir dosya değişmez`, async () => {
      const memory = createMemoryAdapter(files);
      await expect(createJournalStorage(unreadable(memory, name), FIXED_NOW).load()).rejects.toThrow('okunamadı');
      expect(Object.fromEntries(memory.files)).toEqual(files);
    });
  }

  it('okuma sorunu geçince sonraki açılış olağan sürer', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: 'bozuk', [NEW_FILE]: serializeJournal(journalB) });
    await expect(createJournalStorage(unreadable(memory, NEW_FILE), FIXED_NOW).load()).rejects.toThrow();
    expect(await createJournalStorage(memory, FIXED_NOW).load()).toEqual({
      journal: journalB,
      recovered: 'from-new',
      setAsideAs: setAside,
    });
  });
});

describe('kaydederken doğrulama', () => {
  it('geri okunan metin geçerli ama yazılandan farklıysa kayıt hata verir, asıl dosya değişmez', async () => {
    const before = serializeJournal(journalA);
    const memory = createMemoryAdapter({ [CURRENT_FILE]: before });
    const stale: FileAdapter = {
      ...memory,
      readText: async (name) => (name === NEW_FILE ? serializeJournal(journalB) : memory.readText(name)),
    };
    await expect(createJournalStorage(stale, FIXED_NOW).save(journalC)).rejects.toThrow('doğrulanamadı');
    expect(memory.files.get(CURRENT_FILE)).toBe(before);
    expect(memory.files.has(PREVIOUS_FILE)).toBe(false);
  });

  it('bellekteki geçersiz defter kaydedilmez, asıl dosya değişmez', async () => {
    const before = serializeJournal(journalA);
    const memory = createMemoryAdapter({ [CURRENT_FILE]: before });
    const invalid: Journal = { ...EMPTY_JOURNAL, entries: { 'yer:23-harput-kalesi': { visits: [] } } };
    await expect(createJournalStorage(memory, FIXED_NOW).save(invalid)).rejects.toThrow();
    expect(memory.files.get(CURRENT_FILE)).toBe(before);
    expect(memory.files.has(PREVIOUS_FILE)).toBe(false);
  });
});

describe('geri yükleme öncesi kopya', () => {
  it('geri okunan metin geçerli ama yazılandan farklıysa kopya doğrulanmış sayılmaz', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: serializeJournal(journalB) });
    const stale: FileAdapter = { ...memory, readText: async () => serializeJournal(journalA) };
    await expect(createJournalStorage(stale, FIXED_NOW).keepCopy(journalB)).rejects.toThrow('doğrulanamadı');
    expect(memory.files.get(CURRENT_FILE)).toBe(serializeJournal(journalB));
  });
});

describe('taşıma gerçekleşip hata bildirirse', () => {
  it('açılıştaki taşıma yapılmışsa yeniden denenmez; sonraki kayıtlar tam yazılır', async () => {
    const memory = createMemoryAdapter({ [NEW_FILE]: serializeJournal(journalA) });
    let failures = 1;
    const lying: FileAdapter = {
      ...memory,
      async rename(from, to) {
        await memory.rename(from, to);
        if (failures > 0) {
          failures -= 1;
          throw new Error('taşındı ama hata');
        }
      },
    };
    const storage = createJournalStorage(lying, FIXED_NOW);
    expect(await storage.load()).toEqual({ journal: journalA, recovered: 'from-new' });
    await storage.save(journalB);
    expect(Object.fromEntries(memory.files)).toEqual({
      [CURRENT_FILE]: serializeJournal(journalB),
      [PREVIOUS_FILE]: serializeJournal(journalA),
    });
    await storage.save(journalC);
    expect((await createJournalStorage(memory, FIXED_NOW).load()).journal).toEqual(journalC);
  });
});

describe('bellek bağdaştırıcısı', () => {
  it('olmayan dosyada okuma, taşıma ve silme hata verir', async () => {
    const memory = createMemoryAdapter();
    await expect(memory.readText('x')).rejects.toThrow();
    await expect(memory.rename('x', 'y')).rejects.toThrow();
    await expect(memory.remove('x')).rejects.toThrow();
    expect(await memory.exists('x')).toBe(false);
  });
});

describe('yeni dosyanın diske zorlanması', () => {
  // Zorlayan bağdaştırıcı: instrumented'ın günlüğüne "sync <ad>" satırı ekler.
  function syncing(inner: FileAdapter, fail = false) {
    const probe = instrumented(inner);
    const adapter: FileAdapter = {
      ...probe.adapter,
      async sync(name) {
        probe.log.push(`sync ${name}`);
        if (fail) throw new Error('zorlanamadı');
      },
    };
    return { adapter, log: probe.log };
  }

  const snapshot = (memory: ReturnType<typeof createMemoryAdapter>) => [
    memory.files.get(CURRENT_FILE),
    memory.files.get(PREVIOUS_FILE),
  ];

  it('sıra: yaz, geri oku, zorla, sonra taşımalar; zorlama yeni dosya için bir kez', async () => {
    const probe = syncing(await storageWithHistory());
    await createJournalStorage(probe.adapter, FIXED_NOW).save(journalC);
    expect(probe.log).toEqual([
      `writeText ${NEW_FILE}`,
      `readText ${NEW_FILE}`,
      `sync ${NEW_FILE}`,
      `exists ${CURRENT_FILE}`,
      `exists ${PREVIOUS_FILE}`,
      `remove ${PREVIOUS_FILE}`,
      `rename ${CURRENT_FILE}>${PREVIOUS_FILE}`,
      `rename ${NEW_FILE}>${CURRENT_FILE}`,
    ]);
  });

  it('zorlama hata verirse kayıt reddedilir; asıl ve önceki dosya değişmez, taşıma ve silme yapılmaz', async () => {
    const memory = await storageWithHistory();
    const before = snapshot(memory);
    const probe = syncing(memory, true);
    await expect(createJournalStorage(probe.adapter, FIXED_NOW).save(journalC)).rejects.toThrow('zorlanamadı');
    expect(snapshot(memory)).toEqual(before);
    expect(writes(probe.log)).toEqual([`writeText ${NEW_FILE}`, `sync ${NEW_FILE}`]);
    expect((await createJournalStorage(memory, FIXED_NOW).load()).journal).toEqual(journalB);
  });

  it('doğrulama başarısızsa zorlama çağrılmaz', async () => {
    const memory = await storageWithHistory();
    const probe = syncing(memory);
    const stale: FileAdapter = { ...probe.adapter, readText: async () => serializeJournal(journalA) };
    await expect(createJournalStorage(stale, FIXED_NOW).save(journalC)).rejects.toThrow('doğrulanamadı');
    expect(writes(probe.log)).toEqual([`writeText ${NEW_FILE}`]);
  });

  it('bellek ve gölge bağdaştırıcılarında zorlama yoktur; kayıt onsuz da tamamlanır', async () => {
    const memory = createMemoryAdapter();
    expect('sync' in memory).toBe(false);
    expect('sync' in shadowAdapter(syncing(memory).adapter)).toBe(false);
    await createJournalStorage(memory, FIXED_NOW).save(journalA);
    expect(memory.files.get(CURRENT_FILE)).toBe(serializeJournal(journalA));
  });
});
