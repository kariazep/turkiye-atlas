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
  it('asıl dosya geçerli ve yeni dosya yoksa asıl dosya açılır; hiçbir dosya değişmez', async () => {
    const files = { [CURRENT_FILE]: serializeJournal(journalB), [PREVIOUS_FILE]: serializeJournal(journalA) };
    const memory = createMemoryAdapter(files);
    const probe = instrumented(memory);
    expect(await createJournalStorage(probe.adapter, FIXED_NOW).load()).toEqual({ journal: journalB });
    expect(writes(probe.log)).toEqual([]);
    expect(Object.fromEntries(memory.files)).toEqual(files);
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
    [NEW_FILE, { [CURRENT_FILE]: serializeJournal(journalB), [NEW_FILE]: serializeJournal(journalC), [PREVIOUS_FILE]: serializeJournal(journalA) }],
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

describe('yarım kalan kayıt: asıl dosya geçerli, yeni dosya daha yeni', () => {
  const journalD: Journal = addVisit(journalC, 'yer', '23-y', '2026-10-04');
  const A = serializeJournal(journalA);
  const B = serializeJournal(journalB);
  const C = serializeJournal(journalC);
  const start = { [CURRENT_FILE]: B, [NEW_FILE]: C, [PREVIOUS_FILE]: A };
  const done = { [CURRENT_FILE]: C, [PREVIOUS_FILE]: B };
  const filesOf = (memory: ReturnType<typeof createMemoryAdapter>) => Object.fromEntries(memory.files);

  it('yeni dosyadan açılır; kayıt kendi sırasıyla tamamlanır', async () => {
    const memory = createMemoryAdapter(start);
    const probe = instrumented(memory);
    const result = await createJournalStorage(probe.adapter, FIXED_NOW).load();
    expect(result).toEqual({ journal: journalC, recovered: 'from-new' });
    expect(writes(probe.log)).toEqual([
      `remove ${PREVIOUS_FILE}`,
      `rename ${CURRENT_FILE}>${PREVIOUS_FILE}`,
      `rename ${NEW_FILE}>${CURRENT_FILE}`,
    ]);
    expect(filesOf(memory)).toEqual(done);
  });

  it('önceki kopya yokken silme yapılmaz', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: B, [NEW_FILE]: C });
    const probe = instrumented(memory);
    expect(await createJournalStorage(probe.adapter, FIXED_NOW).load()).toEqual({ journal: journalC, recovered: 'from-new' });
    expect(writes(probe.log)).toEqual([`rename ${CURRENT_FILE}>${PREVIOUS_FILE}`, `rename ${NEW_FILE}>${CURRENT_FILE}`]);
    expect(filesOf(memory)).toEqual(done);
  });

  it.each([
    ['aynı metin', B],
    ['aynı içerik, başka girinti', JSON.stringify(JSON.parse(B))],
    ['yarım yazılmış', C.slice(0, 40)],
    ['boş', ''],
    ['bozuk', 'bozuk'],
    ['ileri sürümlü', JSON.stringify({ schemaVersion: 5, entries: {} })],
  ])('yeni dosya %s: asıl dosya açılır, uyarı yok, hiçbir dosya değişmez', async (_name, text) => {
    const files = { [CURRENT_FILE]: B, [NEW_FILE]: text, [PREVIOUS_FILE]: A };
    const memory = createMemoryAdapter(files);
    const probe = instrumented(memory);
    expect(await createJournalStorage(probe.adapter, FIXED_NOW).load()).toEqual({ journal: journalB });
    expect(writes(probe.log)).toEqual([]);
    expect(filesOf(memory)).toEqual(files);
  });

  it('yeni dosyanın varlığı okunamazsa açılış hata verir, hiçbir dosya değişmez', async () => {
    const memory = createMemoryAdapter(start);
    const failing: FileAdapter = {
      ...memory,
      async exists(name) {
        if (name === NEW_FILE) throw new Error('erişilemedi');
        return memory.exists(name);
      },
    };
    await expect(createJournalStorage(failing, FIXED_NOW).load()).rejects.toThrow('erişilemedi');
    expect(filesOf(memory)).toEqual(start);
  });

  // Tamamlamanın bir adımı; sorun sürdüğü sürece yalnız o işlem hata verir. moved: taşıma gerçekleşir, sonra hata döner.
  const steps: [name: string, broken: (op: 'remove' | 'rename' | 'exists', detail: string) => boolean, moved: boolean][] = [
    ['önceki kopyanın varlığı okunamaz', (op, name) => op === 'exists' && name === PREVIOUS_FILE, false],
    ['önceki kopya silinemez', (op, name) => op === 'remove' && name === PREVIOUS_FILE, false],
    ['asıl dosya taşınamaz', (op, detail) => op === 'rename' && detail === `${CURRENT_FILE}>${PREVIOUS_FILE}`, false],
    ['yeni dosya taşınamaz', (op, detail) => op === 'rename' && detail === `${NEW_FILE}>${CURRENT_FILE}`, false],
    ['asıl dosya taşınır ama hata döner', (op, detail) => op === 'rename' && detail === `${CURRENT_FILE}>${PREVIOUS_FILE}`, true],
    ['yeni dosya taşınır ama hata döner', (op, detail) => op === 'rename' && detail === `${NEW_FILE}>${CURRENT_FILE}`, true],
  ];

  function breaking(memory: ReturnType<typeof createMemoryAdapter>, broken: (typeof steps)[number][1], moved: boolean) {
    const state = { active: true };
    const log: string[] = [];
    const fails = (op: 'remove' | 'rename' | 'exists', detail: string) => state.active && broken(op, detail);
    const adapter: FileAdapter = {
      ...memory,
      async writeText(name, text) {
        log.push(`writeText ${name}`);
        return memory.writeText(name, text);
      },
      async exists(name) {
        if (fails('exists', name)) throw new Error('adım hatası');
        return memory.exists(name);
      },
      async remove(name) {
        if (fails('remove', name)) throw new Error('adım hatası');
        return memory.remove(name);
      },
      async rename(from, to) {
        const failing = fails('rename', `${from}>${to}`);
        if (!failing || moved) await memory.rename(from, to);
        if (failing) throw new Error('adım hatası');
      },
    };
    return { adapter, log, state };
  }

  for (const [name, broken, moved] of steps) {
    describe(`tamamlama açılışta bitmez (${name})`, () => {
      it('defter yeni dosyadan açılır; en yeni içerik bir dosyada durur ve yeniden açılışta gelir', async () => {
        const memory = createMemoryAdapter(start);
        const { adapter, log } = breaking(memory, broken, moved);
        expect(await createJournalStorage(adapter, FIXED_NOW).load()).toEqual({ journal: journalC, recovered: 'from-new' });
        expect([memory.files.get(CURRENT_FILE), memory.files.get(NEW_FILE)]).toContain(C);
        expect(log).toEqual([]);
        expect((await createJournalStorage(memory, FIXED_NOW).load()).journal).toEqual(journalC);
      });

      it('ilk kayıt önce tamamlar, sonra yazar', async () => {
        const memory = createMemoryAdapter(start);
        const { adapter, state } = breaking(memory, broken, moved);
        const storage = createJournalStorage(adapter, FIXED_NOW);
        await storage.load();
        state.active = false;
        await storage.save(journalD);
        expect(filesOf(memory)).toEqual({ [CURRENT_FILE]: serializeJournal(journalD), [PREVIOUS_FILE]: C });
        expect(await createJournalStorage(memory, FIXED_NOW).load()).toEqual({ journal: journalD });
      });
    });
  }

  // Sürekli hata veren adımlar: tamamlama ilk kayıtta da bitirilemez.
  for (const [name, broken] of steps.filter(([, , moved]) => !moved)) {
    it(`tamamlama kayıtta da bitmezse (${name}) kayıt hata verir, yeni dosya değişmez`, async () => {
      const memory = createMemoryAdapter(start);
      const { adapter, log, state } = breaking(memory, broken, false);
      const storage = createJournalStorage(adapter, FIXED_NOW);
      await storage.load();
      for (let attempt = 0; attempt < 2; attempt += 1) {
        await expect(storage.save(journalD)).rejects.toThrow('adım hatası');
        expect(memory.files.get(NEW_FILE)).toBe(C);
        expect(log).toEqual([]);
      }
      state.active = false;
      await storage.save(journalD);
      expect(filesOf(memory)).toEqual({ [CURRENT_FILE]: serializeJournal(journalD), [PREVIOUS_FILE]: C });
    });
  }

  it('tamamlamadan sonra olağan kayıt ve yeniden açılış', async () => {
    const memory = createMemoryAdapter(start);
    const storage = createJournalStorage(memory, FIXED_NOW);
    await storage.load();
    await storage.save(journalD);
    expect(filesOf(memory)).toEqual({ [CURRENT_FILE]: serializeJournal(journalD), [PREVIOUS_FILE]: C });
    expect(await createJournalStorage(memory, FIXED_NOW).load()).toEqual({ journal: journalD });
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
    // Geri okunmuş yeni dosya yerinde kalır; sonraki açılış yarım kalan kaydı tamamlar.
    expect(await createJournalStorage(memory, FIXED_NOW).load()).toEqual({ journal: journalC, recovered: 'from-new' });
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

describe('tamamlanamayan kaydın yeni dosyası: zorlama ve aynı oturumdaki sonraki kayıt', () => {
  const journalD: Journal = addVisit(journalC, 'yer', '23-y', '2026-10-04');
  const [A, B, C, D] = [journalA, journalB, journalC, journalD].map(serializeJournal);
  const filesOf = (memory: ReturnType<typeof createMemoryAdapter>) => Object.fromEntries(memory.files);
  const lastRename = `rename ${NEW_FILE}>${CURRENT_FILE}`;
  const firstRename = `rename ${CURRENT_FILE}>${PREVIOUS_FILE}`;

  // İşlemleri "sync" dahil günlüğe yazar; broken kümesindeki satıra denk gelen işlem yapılmadan hata verir.
  function flaky(memory: ReturnType<typeof createMemoryAdapter>) {
    const probe = instrumented(memory);
    const broken = new Set<string>();
    const check = (line: string) => {
      if (!broken.has(line)) return;
      probe.log.push(line);
      throw new Error('adım hatası');
    };
    const adapter: FileAdapter = {
      ...probe.adapter,
      async rename(from, to) {
        check(`rename ${from}>${to}`);
        return probe.adapter.rename(from, to);
      },
      async sync(name) {
        check(`sync ${name}`);
        probe.log.push(`sync ${name}`);
      },
    };
    return { adapter, log: probe.log, broken };
  }

  // B asıl, A önceki; C kaydı son adımlardan birinde düşer.
  async function afterFailedSave(step: string) {
    const memory = await storageWithHistory();
    const probe = flaky(memory);
    const storage = createJournalStorage(probe.adapter, FIXED_NOW);
    probe.broken.add(step);
    await expect(storage.save(journalC)).rejects.toThrow('adım hatası');
    expect(memory.files.get(NEW_FILE)).toBe(C);
    probe.log.length = 0;
    return { memory, storage, ...probe };
  }

  it.each([
    ['son taşıma', lastRename],
    ['asıl dosyanın taşınması', firstRename],
  ])('kayıtta düşen adım sürerse (%s) sonraki kayıt doğrudan yazar; açılış son defteri yükler', async (_name, step) => {
    const { memory, storage, log } = await afterFailedSave(step);
    await expect(storage.save(journalD)).rejects.toThrow('adım hatası');
    expect(log[0]).toBe(`writeText ${NEW_FILE}`);
    expect(memory.files.get(NEW_FILE)).toBe(D);
    expect(await createJournalStorage(memory, FIXED_NOW).load()).toEqual({ journal: journalD, recovered: 'from-new' });
  });

  it('zorlama hatasından sonra bayrak kurulmaz: sonraki kayıt doğrudan yazar', async () => {
    const { memory, storage, log, broken } = await afterFailedSave(`sync ${NEW_FILE}`);
    broken.clear();
    await storage.save(journalD);
    expect(log[0]).toBe(`writeText ${NEW_FILE}`);
    expect(filesOf(memory)).toEqual({ [CURRENT_FILE]: D, [PREVIOUS_FILE]: B });
  });

  const start = { [CURRENT_FILE]: B, [NEW_FILE]: C, [PREVIOUS_FILE]: A };

  it('açılışta yeni dosya taşınmadan önce zorlanır', async () => {
    const memory = createMemoryAdapter(start);
    const { adapter, log } = flaky(memory);
    expect(await createJournalStorage(adapter, FIXED_NOW).load()).toEqual({ journal: journalC, recovered: 'from-new' });
    expect(writes(log)).toEqual([`sync ${NEW_FILE}`, `remove ${PREVIOUS_FILE}`, firstRename, lastRename]);
  });

  it('açılışta zorlama düşerse hiçbir dosya taşınmaz; ilk kayıt önce zorlayıp tamamlar', async () => {
    const memory = createMemoryAdapter(start);
    const { adapter, log, broken } = flaky(memory);
    broken.add(`sync ${NEW_FILE}`);
    const storage = createJournalStorage(adapter, FIXED_NOW);
    expect(await storage.load()).toEqual({ journal: journalC, recovered: 'from-new' });
    expect(filesOf(memory)).toEqual(start);
    broken.clear();
    log.length = 0;
    await storage.save(journalD);
    expect(writes(log).slice(0, 5)).toEqual([
      `sync ${NEW_FILE}`,
      `remove ${PREVIOUS_FILE}`,
      firstRename,
      lastRename,
      `writeText ${NEW_FILE}`,
    ]);
    expect(filesOf(memory)).toEqual({ [CURRENT_FILE]: D, [PREVIOUS_FILE]: C });
  });

  it('yeniden denemede zorlama düşerse kayıt hata verir, yeni dosyaya dokunulmaz', async () => {
    const memory = createMemoryAdapter(start);
    const { adapter, log, broken } = flaky(memory);
    broken.add(`sync ${NEW_FILE}`);
    const storage = createJournalStorage(adapter, FIXED_NOW);
    await storage.load();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await expect(storage.save(journalD)).rejects.toThrow('adım hatası');
      expect(filesOf(memory)).toEqual(start);
    }
    expect(log).not.toContain(`writeText ${NEW_FILE}`);
  });

  it('asıl dosya yokken açılıştaki taşıma zorlamasız yapılır', async () => {
    const memory = createMemoryAdapter({ [NEW_FILE]: C });
    const { adapter, log } = flaky(memory);
    await createJournalStorage(adapter, FIXED_NOW).load();
    expect(writes(log)).toEqual([lastRename]);
  });
});
