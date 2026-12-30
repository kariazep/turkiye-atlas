// Ayar dosyasının okunması ve yazılması; yedek alma ve geri yüklemenin tarihi ne zaman yazdığı.
// Ayar dosyasındaki hiçbir sorun deftere, yedeğe ya da geri yüklemeye yansımaz.
import { describe, expect, it, vi } from 'vitest';
import type { BackupExporterDeps } from '../backup/exporter';
import { createJournalController, readyState } from '../journal/controller';
import { EMPTY_JOURNAL, addVisit, serializeJournal, updateVisit, type Journal } from '../journal/model';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter, type FileAdapter } from '../journal/storage';
import { restoreAndRecord, takeBackup } from './backupActions';
import { NEW_PREFS_FILE, PREFS_FILE, PREVIOUS_PREFS_FILE, createPrefsController } from './controller';
import { EMPTY_PREFS, backupStatus, fingerprint, isPrefsText, parsePrefs, serializePrefs, type Prefs } from './prefs';
import { addStop, moveStop, removeStops, type RouteContext } from './savedRoute';

const TODAY = '2026-12-22';
const NOTE = 'Örnek not.';
const journal: Journal = updateVisit(
  addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01'),
  'yer',
  '23-harput-kalesi',
  0,
  { note: NOTE, with: 'Ailemle' },
  TODAY,
);
const recorded: Prefs = { schemaVersion: 1, backup: { on: TODAY, fingerprint: fingerprint(journal) } };
const TEXTS = { title: 'Başlık', dialogTitle: 'Seç' };

const failing = async (): Promise<never> => {
  throw new Error('dosya hatası');
};

describe('ayar dosyası', () => {
  it('okunana kadar durum yoktur; sonra dosyadaki ayar gelir', async () => {
    const adapter = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify(recorded) });
    const prefs = createPrefsController(adapter);
    expect(prefs.getState()).toBeNull();
    await prefs.load();
    expect(prefs.getState()).toStrictEqual(recorded);
  });

  it('dosya bir kez okunur', async () => {
    let reads = 0;
    const memory = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify(recorded) });
    const prefs = createPrefsController({
      ...memory,
      readText: (name) => {
        reads += 1;
        return memory.readText(name);
      },
    });
    await Promise.all([prefs.load(), prefs.load()]);
    expect(reads).toBe(1);
  });

  it('dosya yokken, boşken ve bozukken ayarlar boştur; sonraki yazma dosyayı geçerli hâle getirir', async () => {
    const contents: Record<string, string>[] = [{}, { [PREFS_FILE]: '' }, { [PREFS_FILE]: '{"schemaVersion":1,"bac' }];
    for (const files of contents) {
      const adapter = createMemoryAdapter(files);
      const prefs = createPrefsController(adapter);
      await prefs.load();
      expect(prefs.getState()).toStrictEqual(EMPTY_PREFS);
      await prefs.recordBackup(journal, TODAY);
      expect(JSON.parse(adapter.files.get(PREFS_FILE) ?? '')).toStrictEqual(recorded);
      expect(prefs.getState()).toStrictEqual(recorded);
    }
  });

  it('okunamayan dosya boş ayar sayılır ve üstüne yazılmaz; değişiklikler bellekte kalır', async () => {
    for (const broken of [{ exists: failing }, { readText: failing }] as Partial<FileAdapter>[]) {
      const text = JSON.stringify(recorded);
      const memory = createMemoryAdapter({ [PREFS_FILE]: text });
      const writeText = vi.fn(memory.writeText);
      const prefs = createPrefsController({ ...memory, ...broken, writeText });
      await prefs.load();
      expect(prefs.getState()).toStrictEqual(EMPTY_PREFS);
      await prefs.addRecentSearch('harput');
      await prefs.setAppearance({ theme: 'dark' });
      await prefs.markIntroSeen();
      await prefs.recordBackup(EMPTY_JOURNAL, TODAY);
      await prefs.load();
      expect(prefs.getState()).toStrictEqual({
        schemaVersion: 1,
        backup: { on: TODAY, fingerprint: fingerprint(EMPTY_JOURNAL) },
        appearance: { theme: 'dark', textSize: 'normal', contrast: 'normal', motion: 'normal' },
        introSeen: true,
        recentSearches: ['harput'],
      });
      expect(writeText).not.toHaveBeenCalled();
      expect(memory.files.get(PREFS_FILE)).toBe(text);
    }
  });

  // Okuma, onarılana kadar hata verir.
  const flaky = (saved: Prefs) => {
    const memory = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify(saved) });
    const file = { broken: true };
    const prefs = createPrefsController({
      ...memory,
      readText: (name) => (file.broken ? failing() : memory.readText(name)),
    });
    return { prefs, file, inFile: () => parsePrefs(memory.files.get(PREFS_FILE) ?? '') };
  };
  const old: Prefs = { ...recorded, recentSearches: ['palu', 'harput'] };

  it('sonraki başarılı okumada bekleyen değişiklikler dosyadaki ayarın üstüne uygulanıp yazılır; son yedek kaybolmaz', async () => {
    const expected = {
      ...recorded,
      appearance: { theme: 'dark', textSize: 'normal', contrast: 'normal', motion: 'normal' },
      introSeen: true,
      recentSearches: ['harput', 'palu'],
    };
    // Okumayı ya sonraki değişiklik ya da yeni bir load() yineler.
    for (const retry of ['change', 'load'] as const) {
      const { prefs, file, inFile } = flaky(old);
      await prefs.load();
      await prefs.setAppearance({ theme: 'dark' });
      await prefs.addRecentSearch('harput');
      if (retry === 'load') {
        await prefs.markIntroSeen();
      }
      expect(inFile()).toStrictEqual(old);
      file.broken = false;
      await (retry === 'change' ? prefs.markIntroSeen() : prefs.load());
      expect(prefs.getState(), retry).toStrictEqual(expected);
      expect(inFile(), retry).toStrictEqual(expected);
    }
  });

  it('okunamayan dosyada alınan yedeğin kaydı da bekler ve sonra yazılır', async () => {
    const { prefs, file, inFile } = flaky(old);
    await prefs.recordBackup(EMPTY_JOURNAL, '2026-12-23');
    expect(inFile()).toStrictEqual(old);
    file.broken = false;
    await prefs.load();
    const expected = { ...old, backup: { on: '2026-12-23', fingerprint: fingerprint(EMPTY_JOURNAL) } };
    expect(prefs.getState()).toStrictEqual(expected);
    expect(inFile()).toStrictEqual(expected);
  });

  it('bekleyen değişiklik yokken başarılı okuma dosyayı yazmaz', async () => {
    const memory = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify(old) });
    const writeText = vi.fn(memory.writeText);
    let reads = 0;
    const prefs = createPrefsController({
      ...memory,
      writeText,
      readText: (name) => ((reads += 1) === 1 ? failing() : memory.readText(name)),
    });
    await prefs.load();
    await prefs.load();
    expect(prefs.getState()).toStrictEqual(old);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('yazma hatası sessizdir; ayar eski hâliyle kalır', async () => {
    const old: Prefs = { schemaVersion: 1, backup: { on: '2026-12-01', fingerprint: '0a1b2c3d' } };
    const memory = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify(old) });
    const prefs = createPrefsController({ ...memory, writeText: failing });
    await prefs.load();
    await expect(prefs.recordBackup(journal, TODAY)).resolves.toBeUndefined();
    expect(prefs.getState()).toStrictEqual(old);
  });

  it('okuma bitmeden istenen kayıt kaybolmaz; art arda kayıtlarda sonuncusu kalır', async () => {
    const adapter = createMemoryAdapter();
    const prefs = createPrefsController(adapter);
    let changes = 0;
    prefs.subscribe(() => {
      changes += 1;
    });
    void prefs.load();
    void prefs.recordBackup(EMPTY_JOURNAL, '2026-12-21');
    await prefs.recordBackup(journal, TODAY);
    expect(parsePrefs(adapter.files.get(PREFS_FILE) ?? '')).toStrictEqual(recorded);
    expect(prefs.getState()).toStrictEqual(recorded);
    expect(changes).toBe(3);
  });

  it('defterle aynı klasörde durur ama defterin yüklenmesini ve kaydını etkilemez', async () => {
    const adapter = createMemoryAdapter({ [CURRENT_FILE]: serializeJournal(journal), [PREFS_FILE]: 'bozuk' });
    const prefs = createPrefsController(adapter);
    const storage = createJournalStorage(adapter);
    await prefs.load();
    const loaded = await storage.load();
    expect(loaded).toStrictEqual({ journal });
    await prefs.recordBackup(journal, TODAY);
    expect(adapter.files.get(CURRENT_FILE)).toBe(serializeJournal(journal));
    await storage.save(EMPTY_JOURNAL);
    expect(parsePrefs(adapter.files.get(PREFS_FILE) ?? '')).toStrictEqual(recorded);
  });
});

// Yazmanın yarıda kesilmesi: verilen sıradaki dosya işleminde uygulama "ölür"; o işlem ve sonrakiler hata verir.
// Kesilen işlem bir yazmaysa dosyada metnin yarısı kalır.
function cutAt(memory: ReturnType<typeof createMemoryAdapter>, step: number) {
  let count = 0;
  const state = { cut: false };
  const run = <T>(work: () => Promise<T>, torn?: () => void): Promise<T> => {
    if (state.cut || count++ === step) {
      if (!state.cut) {
        torn?.();
      }
      state.cut = true;
      return failing();
    }
    return work();
  };
  const adapter: FileAdapter = {
    listFiles: () => memory.listFiles(),
    readText: (name) => run(() => memory.readText(name)),
    writeText: (name, text) =>
      run(
        () => memory.writeText(name, text),
        () => void memory.files.set(name, text.slice(0, text.length >> 1)),
      ),
    rename: (from, to) => run(() => memory.rename(from, to)),
    remove: (name) => run(() => memory.remove(name)),
    exists: (name) => run(() => memory.exists(name)),
  };
  return { adapter, state };
}

// İşi yapıp hata bildiren eklenti: verilen sıradaki değiştiren işlem (yazma, taşıma, silme) gerçekleşir ama hata verir.
function lieAt(memory: ReturnType<typeof createMemoryAdapter>, step: number) {
  let count = 0;
  const state = { lied: false };
  const run = async (work: () => Promise<void>) => {
    await work();
    if (count++ === step) {
      state.lied = true;
      await failing();
    }
  };
  const adapter: FileAdapter = {
    ...memory,
    writeText: (name, text) => run(() => memory.writeText(name, text)),
    rename: (from, to) => run(() => memory.rename(from, to)),
    remove: (name) => run(() => memory.remove(name)),
  };
  return { adapter, state };
}

describe('ayar dosyası kesilmeye dayanıklı yazılır', () => {
  const searching = (...recentSearches: string[]): Prefs => ({ ...recorded, recentSearches });
  const old = searching('palu');
  const first = searching('harput', 'palu');
  const second = searching('elazig', 'harput', 'palu');
  const older = searching('mazgirt');
  // Diskteki dosyalar, ad → metin.
  const disk = (current?: Prefs | string, unfinished?: Prefs | string, previous?: Prefs | string) =>
    Object.fromEntries(
      [
        [PREFS_FILE, current],
        [NEW_PREFS_FILE, unfinished],
        [PREVIOUS_PREFS_FILE, previous],
      ].flatMap(([name, value]) =>
        value === undefined ? [] : [[name as string, typeof value === 'string' ? value : serializePrefs(value as Prefs)]],
      ),
    );
  const filesOf = (memory: ReturnType<typeof createMemoryAdapter>) => Object.fromEntries(memory.files);

  // Uygulamanın yeniden açılışı: diskteki dosyalardan okunan ayar.
  const reopen = async (memory: FileAdapter) => {
    const prefs = createPrefsController(memory);
    await prefs.load();
    return prefs.getState();
  };
  // Açar, sonraki yazmanın verilen adımında keser.
  const searchAndCut = async (memory: ReturnType<typeof createMemoryAdapter>, query: string, step: number) => {
    const prefs = createPrefsController(memory);
    await prefs.load();
    const { adapter, state } = cutAt(memory, step);
    const writing = createPrefsController(adapter, prefs.getState());
    await writing.addRecentSearch(query);
    return state.cut;
  };
  // Adımları sırayla dener; kesilecek adım kalmayınca durur.
  const everyStep = async (check: (step: number) => Promise<boolean>) => {
    let step = 0;
    while (await check(step)) {
      step += 1;
      expect(step).toBeLessThan(30);
    }
    expect(step).toBeGreaterThan(3);
  };

  it('yeni dosyaya yazar, geri okur, asılı önceki yapar, yeniyi asıl yapar; defter dosyalarına dokunmaz', async () => {
    const memory = createMemoryAdapter(disk(old, undefined, older));
    const calls: string[] = [];
    const prefs = createPrefsController({
      ...memory,
      writeText: (name, text) => (calls.push(`write ${name}`), memory.writeText(name, text)),
      readText: (name) => (calls.push(`read ${name}`), memory.readText(name)),
      remove: (name) => (calls.push(`remove ${name}`), memory.remove(name)),
      rename: (from, to) => {
        calls.push(`rename ${from} ${to}`);
        expect(memory.files.has(to)).toBe(false);
        return memory.rename(from, to);
      },
    });
    await prefs.load();
    calls.length = 0;
    await prefs.addRecentSearch('harput');
    expect(calls).toStrictEqual([
      `read ${PREFS_FILE}`,
      `write ${NEW_PREFS_FILE}`,
      `read ${NEW_PREFS_FILE}`,
      `remove ${PREVIOUS_PREFS_FILE}`,
      `rename ${PREFS_FILE} ${PREVIOUS_PREFS_FILE}`,
      `rename ${NEW_PREFS_FILE} ${PREFS_FILE}`,
    ]);
    expect(filesOf(memory)).toStrictEqual(disk(first, undefined, old));
  });

  it('iki başarılı yazmadan sonra asıl dosya sonuncuyu, önceki kopya bir öncekini tutar', async () => {
    const memory = createMemoryAdapter();
    const prefs = createPrefsController(memory);
    await prefs.load();
    await prefs.addRecentSearch('harput');
    const one = prefs.getState() as Prefs;
    expect(filesOf(memory)).toStrictEqual(disk(one));
    await prefs.addRecentSearch('elazig');
    expect(filesOf(memory)).toStrictEqual(disk(prefs.getState() as Prefs, undefined, one));
  });

  it('güç kesintisi asıl dosyayı boş ya da yarım bırakırsa önceki kopya okunur ve sonraki yazmada korunur', async () => {
    for (const torn of ['', serializePrefs(first).slice(0, 20)]) {
      const memory = createMemoryAdapter(disk(old));
      const prefs = createPrefsController(memory);
      await prefs.load();
      await prefs.addRecentSearch('harput');
      memory.files.set(PREFS_FILE, torn);
      const reopened = createPrefsController(memory);
      await reopened.load();
      expect(reopened.getState()).toStrictEqual(old);
      await reopened.addRecentSearch('elazig');
      expect(filesOf(memory)).toStrictEqual(disk(reopened.getState() as Prefs, undefined, old));
    }
  });

  // Kesinti denemelerinin başlangıç diskleri; hepsinde okunan ayar `old`.
  const starts: [string, Record<string, string>][] = [
    ['yalnız asıl', disk(old)],
    ['asıl ve önceki', disk(old, undefined, older)],
    ['bozuk asıl ve önceki', disk('bozuk', undefined, old)],
    ['yarım kalan taşıma', disk(undefined, old, older)],
    ['bozuk asıl ve yarım kalan taşıma', disk('bozuk', old, older)],
    ['yalnız önceki', disk(undefined, undefined, old)],
  ];
  // Kesinti ya da hatadan sonra: eski ya da yeni ayar tam okunur, sonraki yazma kurtarır.
  const expectRecovery = async (memory: ReturnType<typeof createMemoryAdapter>, label: string) => {
    const between = await reopen(memory);
    expect([old, first], label).toContainEqual(between);
    const prefs = createPrefsController(memory);
    await prefs.load();
    await prefs.addRecentSearch('elazig');
    expect(filesOf(memory), label).toStrictEqual(disk(prefs.getState() as Prefs, undefined, between as Prefs));
  };

  it('her adımda tek kesinti: sonraki açılış ya eski ya yeni ayarı tam okur, sonraki yazma kurtarır', async () => {
    for (const [start, files] of starts) {
      await everyStep(async (step) => {
        const memory = createMemoryAdapter(files);
        const cut = await searchAndCut(memory, 'harput', step);
        await expectRecovery(memory, `${start}, adım ${step}`);
        return cut;
      });
    }
  });

  it('her değiştiren işlem yapıldığı hâlde hata bildirebilir: eski ya da yeni ayar okunur, sonraki yazma kurtarır', async () => {
    for (const [start, files] of starts) {
      let step = 0;
      let lied = true;
      while (lied) {
        for (const sameSession of [false, true]) {
          const memory = createMemoryAdapter(files);
          const { adapter, state } = lieAt(memory, step);
          const prefs = createPrefsController(adapter);
          await prefs.load();
          await prefs.addRecentSearch('harput');
          lied = state.lied;
          if (sameSession) {
            // Hata ilk yazmadaysa aynı oturumdaki sonraki yazma her şeyi diske indirir.
            if (lied) {
              await prefs.addRecentSearch('elazig');
              expect(await reopen(memory), `${start}, adım ${step}`).toStrictEqual(prefs.getState());
            }
          } else {
            await expectRecovery(memory, `${start}, adım ${step}`);
          }
        }
        step += 1;
      }
      expect(step).toBeGreaterThan(2);
    }
  });

  it('art arda iki kesinti: kesinti, açılış, yeni yazmada ikinci kesinti; yine geçerli bir ayar okunur', async () => {
    for (const initial of [disk(old), disk(old, undefined, older), disk('bozuk', undefined, old), null]) {
      await everyStep(async (one) => {
        let cutFirst = false;
        await everyStep(async (two) => {
          const memory = createMemoryAdapter(initial ?? {});
          cutFirst = await searchAndCut(memory, 'harput', one);
          const between = await reopen(memory);
          const cut = await searchAndCut(memory, 'elazig', two);
          const after = await reopen(memory);
          const next = { ...between, recentSearches: ['elazig', ...(between?.recentSearches ?? [])] };
          expect([between, next], `adım ${one}, ${two}`).toContainEqual(after);
          // Daha önce dosyası olan kullanıcı ikinci kesintide de boş ayara düşmez.
          if (initial) {
            expect([old, first], `adım ${one}, ${two}`).toContainEqual(between);
          }
          return cut;
        });
        return cutFirst;
      });
    }
  });

  it('taşıma aynı oturumda hata verirse sonraki yazma sağlam kopyanın üzerine yazmaz', async () => {
    const memory = createMemoryAdapter(disk(old));
    const file = { stuck: true };
    const writeText = vi.fn(memory.writeText);
    const prefs = createPrefsController({
      ...memory,
      writeText,
      rename: (from, to) => (file.stuck && from === NEW_PREFS_FILE ? failing() : memory.rename(from, to)),
    });
    await prefs.load();
    await prefs.addRecentSearch('harput');
    await prefs.addRecentSearch('elazig');
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(filesOf(memory)).toStrictEqual(disk(undefined, first, old));
    expect(prefs.getState()).toStrictEqual(second);
    file.stuck = false;
    await prefs.markIntroSeen();
    expect(filesOf(memory)).toStrictEqual(disk({ ...second, introSeen: true }, undefined, first));
  });

  // Bellek uyarlayıcısı dolu hedefin üzerine yazar; sözleşme bunu yasaklar. Dolu hedefe her taşıma burada birikir
  // (denetleyici hataları yuttuğu için taşımanın içinde beklenmez).
  const strictMemory = (files: Record<string, string>) => {
    const memory = createMemoryAdapter(files);
    const occupied: string[] = [];
    const rename = memory.rename;
    memory.rename = (from, to) => {
      if (memory.files.has(to)) {
        occupied.push(`${from} → ${to}`);
      }
      return rename(from, to);
    };
    return { memory, occupied };
  };

  // Önceki kopyayı yenilerken çıkabilecek hatalar; lies: işlem yapıldıktan sonra hata bildirilir.
  const previousFailures: [string, (memory: ReturnType<typeof createMemoryAdapter>) => Partial<FileAdapter>][] = [
    [
      'silinemiyor',
      (memory) => ({ remove: (name) => (name === PREVIOUS_PREFS_FILE ? failing() : memory.remove(name)) }),
    ],
    [
      'silinir ama hata bildirir',
      (memory) => ({
        remove: async (name) => {
          await memory.remove(name);
          if (name === PREVIOUS_PREFS_FILE) {
            await failing();
          }
        },
      }),
    ],
    [
      'yoklanamıyor',
      (memory) => ({ exists: (name) => (name === PREVIOUS_PREFS_FILE ? failing() : memory.exists(name)) }),
    ],
    [
      'taşınamıyor',
      (memory) => ({ rename: (from, to) => (to === PREVIOUS_PREFS_FILE ? failing() : memory.rename(from, to)) }),
    ],
    [
      'taşınır ama hata bildirir',
      (memory) => ({
        rename: async (from, to) => {
          await memory.rename(from, to);
          if (to === PREVIOUS_PREFS_FILE) {
            await failing();
          }
        },
      }),
    ],
  ];

  it('önceki kopya yenilenemese de her değişiklik asıl dosyaya yazılır', async () => {
    for (const [label, override] of previousFailures) {
      const { memory, occupied } = strictMemory(disk(old, undefined, older));
      const prefs = createPrefsController({ ...memory, ...override(memory) });
      await prefs.load();
      for (const query of ['harput', 'elazig', 'palu kalesi']) {
        await prefs.addRecentSearch(query);
        expect(memory.files.get(PREFS_FILE), `${label}: ${query}`).toBe(serializePrefs(prefs.getState() as Prefs));
        expect(memory.files.has(NEW_PREFS_FILE), `${label}: ${query}`).toBe(false);
        expect(await reopen(memory), `${label}: ${query}`).toStrictEqual(prefs.getState());
        expect(occupied, `${label}: ${query}`).toStrictEqual([]);
      }
    }
  });

  it('asıl dosya kaldırılamıyorsa yazma başarısızdır; yeni dosya durur ve sonraki yazma kurtarır', async () => {
    const { memory, occupied } = strictMemory(disk(old, undefined, older));
    const file = { stuck: true };
    const prefs = createPrefsController({
      ...memory,
      remove: (name) => (file.stuck ? failing() : memory.remove(name)),
      rename: (from, to) => (file.stuck ? failing() : memory.rename(from, to)),
    });
    await prefs.load();
    await prefs.recordBackup(EMPTY_JOURNAL, TODAY);
    expect(prefs.getState()).toStrictEqual(old);
    expect(memory.files.get(PREFS_FILE)).toBe(serializePrefs(old));
    expect(memory.files.has(NEW_PREFS_FILE)).toBe(true);
    file.stuck = false;
    await prefs.addRecentSearch('harput');
    expect(filesOf(memory)).toStrictEqual(disk(first, undefined, old));
    expect(occupied).toStrictEqual([]);
  });

  const backedUp: Prefs = { ...old, backup: { on: '2026-12-23', fingerprint: fingerprint(EMPTY_JOURNAL) } };

  it('asıl dosya yapma hata verse de yeni dosyadaki yedek kaydı duruma yansır ve sonraki yazmada ezilmez', async () => {
    for (const performed of [false, true]) {
      const { memory, occupied } = strictMemory(disk(old));
      const file = { stuck: true };
      const prefs = createPrefsController({
        ...memory,
        rename: async (from, to) => {
          if (file.stuck && from === NEW_PREFS_FILE) {
            if (performed) {
              await memory.rename(from, to);
            }
            await failing();
          }
          await memory.rename(from, to);
        },
      });
      await prefs.load();
      await prefs.recordBackup(EMPTY_JOURNAL, '2026-12-23');
      expect(prefs.getState(), `${performed}`).toStrictEqual(backedUp);
      expect(await reopen(memory), `${performed}`).toStrictEqual(backedUp);
      file.stuck = false;
      await prefs.markIntroSeen();
      expect(await reopen(memory), `${performed}`).toStrictEqual({ ...backedUp, introSeen: true });
      expect(occupied, `${performed}`).toStrictEqual([]);
    }
  });

  it('yazma, geri okuma ya da son bakış başarısızsa yedek kaydı duruma yansımaz', async () => {
    const broken: [string, (memory: ReturnType<typeof createMemoryAdapter>) => Partial<FileAdapter>][] = [
      ['yazma', () => ({ writeText: failing })],
      ['geri okuma', (memory) => ({ writeText: (name, text) => memory.writeText(name, text.slice(1)) })],
      [
        'son bakış',
        (memory) => {
          let down = false;
          return {
            rename: (from, to) => (from === NEW_PREFS_FILE ? ((down = true), failing()) : memory.rename(from, to)),
            exists: (name) => (down ? failing() : memory.exists(name)),
          };
        },
      ],
    ];
    for (const [label, override] of broken) {
      const memory = createMemoryAdapter(disk(old));
      const prefs = createPrefsController({ ...memory, ...override(memory) });
      await prefs.load();
      await prefs.recordBackup(EMPTY_JOURNAL, '2026-12-23');
      expect(prefs.getState(), label).toStrictEqual(old);
    }
  });

  it('ayar metne çevrilemese de hata yukarı çıkmaz ve sonraki yazmalar sürer', async () => {
    const memory = createMemoryAdapter(disk(old));
    const prefs = createPrefsController(memory);
    await prefs.load();
    const unserializable = () => ({
      stops: ['yer:a'],
      toJSON: () => {
        throw new Error('çevrilemiyor');
      },
    });
    await expect(prefs.editRoute(unserializable)).resolves.toBeUndefined();
    expect(filesOf(memory)).toStrictEqual(disk(old));
    await prefs.editRoute(() => ({ stops: ['yer:b'] }));
    expect(parsePrefs(memory.files.get(PREFS_FILE) ?? '').route).toStrictEqual({ stops: ['yer:b'] });
  });

  it('geri okunan metin farklıysa asıl dosyaya dokunulmaz ve yedek kaydı duruma yansımaz', async () => {
    const memory = createMemoryAdapter({ [PREFS_FILE]: serializePrefs(old) });
    const prefs = createPrefsController({ ...memory, writeText: (name, text) => memory.writeText(name, text.slice(1)) });
    await prefs.load();
    await prefs.recordBackup(EMPTY_JOURNAL, TODAY);
    expect(prefs.getState()).toStrictEqual(old);
    expect(memory.files.get(PREFS_FILE)).toBe(serializePrefs(old));
  });

  it('asıl dosya yokken ya da bozukken geçerli yeni dosya okunur; okuma tek başına hiçbir şeyi değiştirmez', async () => {
    for (const broken of [{}, { [PREFS_FILE]: '{"schemaVersion":1,"bac' }] as Record<string, string>[]) {
      const files = { ...broken, [NEW_PREFS_FILE]: serializePrefs(old) };
      const memory = createMemoryAdapter(files);
      expect(await reopen(memory)).toStrictEqual(old);
      expect(Object.fromEntries(memory.files)).toStrictEqual(files);
    }
  });

  it('yeni dosyadan okunan ayar, sonraki yazma kesilse de durur', async () => {
    for (const broken of [{}, { [PREFS_FILE]: 'bozuk' }] as Record<string, string>[]) {
      const memory = createMemoryAdapter({ ...broken, [NEW_PREFS_FILE]: serializePrefs(old) });
      const prefs = createPrefsController({
        ...memory,
        writeText: async (name, text) => {
          await memory.writeText(name, text.slice(0, 10));
          await failing();
        },
      });
      await prefs.load();
      await prefs.addRecentSearch('harput');
      expect(await reopen(memory)).toStrictEqual(old);
    }
  });

  it('okuma önceliği: asıl, yoksa ya da bozuksa yeni, o da yoksa ya da bozuksa önceki; okuma dosyaları değiştirmez', async () => {
    const cases: [Record<string, string>, Prefs][] = [
      [disk(old, first, older), old],
      [disk(undefined, first, older), first],
      [disk('bozuk', first, older), first],
      [disk(undefined, undefined, older), older],
      [disk('bozuk', 'bozuk', older), older],
      [disk('bozuk', 'bozuk', 'bozuk'), EMPTY_PREFS],
    ];
    for (const [files, expected] of cases) {
      const memory = createMemoryAdapter(files);
      expect(await reopen(memory)).toStrictEqual(expected);
      expect(filesOf(memory)).toStrictEqual(files);
    }
  });

  it('asıl dosya sağlamken yeni ve önceki dosya okunmaz', async () => {
    const memory = createMemoryAdapter(disk(old, first, older));
    const readText = vi.fn(memory.readText);
    await reopen({ ...memory, readText });
    expect(readText.mock.calls).toStrictEqual([[PREFS_FILE]]);
  });

  it('asıl ve yeni dosya yok ya da bozukken önceki kopya okunamıyorsa boş ayar sayılmaz ve hiçbir şey yazılmaz', async () => {
    const broken: ((memory: FileAdapter) => Partial<FileAdapter>)[] = [
      (memory) => ({ readText: (name) => (name === PREVIOUS_PREFS_FILE ? failing() : memory.readText(name)) }),
      (memory) => ({ exists: (name) => (name === PREVIOUS_PREFS_FILE ? failing() : memory.exists(name)) }),
    ];
    for (const override of broken) {
      for (const files of [disk(undefined, undefined, old), disk('bozuk', 'bozuk', old)]) {
        const memory = createMemoryAdapter(files);
        const writeText = vi.fn(memory.writeText);
        const prefs = createPrefsController({ ...memory, writeText, ...override(memory) });
        await prefs.load();
        await prefs.markIntroSeen();
        await prefs.recordBackup(journal, TODAY);
        expect(writeText).not.toHaveBeenCalled();
        expect(filesOf(memory)).toStrictEqual(files);
      }
    }
  });

  it('geçersiz yeni dosya yok sayılır ve sonraki başarılı yazmada kalmaz', async () => {
    for (const text of ['', '{"schemaVersion":1,"bac', '[]', '{"schemaVersion":2}']) {
      const memory = createMemoryAdapter({ [NEW_PREFS_FILE]: text });
      const prefs = createPrefsController(memory);
      await prefs.load();
      expect(prefs.getState(), text).toStrictEqual(EMPTY_PREFS);
      await prefs.markIntroSeen();
      expect([...memory.files.keys()], text).toStrictEqual([PREFS_FILE]);
    }
  });

  it('asıl dosya yok ya da bozukken yeni dosya okunamıyorsa boş ayar sayılmaz ve hiçbir şey yazılmaz', async () => {
    const broken: ((memory: FileAdapter) => Partial<FileAdapter>)[] = [
      (memory) => ({ readText: (name) => (name === NEW_PREFS_FILE ? failing() : memory.readText(name)) }),
      (memory) => ({ exists: (name) => (name === NEW_PREFS_FILE ? failing() : memory.exists(name)) }),
    ];
    for (const override of broken) {
      for (const current of [{}, { [PREFS_FILE]: 'bozuk' }] as Record<string, string>[]) {
        const files = { ...current, [NEW_PREFS_FILE]: serializePrefs(old) };
        const memory = createMemoryAdapter(files);
        const writeText = vi.fn(memory.writeText);
        const prefs = createPrefsController({ ...memory, writeText, ...override(memory) });
        await prefs.load();
        await prefs.markIntroSeen();
        await prefs.recordBackup(journal, TODAY);
        expect(writeText).not.toHaveBeenCalled();
        expect(Object.fromEntries(memory.files)).toStrictEqual(files);
      }
    }
  });

  it('asıl dosya sağlamken okunamayan yeni dosya yazmayı durdurmaz', async () => {
    const memory = createMemoryAdapter({ [PREFS_FILE]: serializePrefs(old), [NEW_PREFS_FILE]: 'okunamayan' });
    const file = { unreadable: true };
    const prefs = createPrefsController({
      ...memory,
      readText: (name) => (file.unreadable && name === NEW_PREFS_FILE ? failing() : memory.readText(name)),
      writeText: async (name, text) => {
        await memory.writeText(name, text);
        file.unreadable &&= name !== NEW_PREFS_FILE;
      },
    });
    await prefs.load();
    expect(prefs.getState()).toStrictEqual(old);
    await prefs.addRecentSearch('harput');
    expect(filesOf(memory)).toStrictEqual(disk(first, undefined, old));
  });

  it('geçerlilik denetimi yalnızca sürümü 1 olan JSON nesnesini kabul eder', () => {
    expect(isPrefsText(serializePrefs(EMPTY_PREFS))).toBe(true);
    for (const text of ['', 'bozuk', '{"schemaVersion":1,', 'null', '[]', '1', '{}', '{"schemaVersion":"1"}', '{"schemaVersion":2}']) {
      expect(isPrefsText(text), text).toBe(false);
    }
  });
});

describe('görünüm ve tanıtım', () => {
  const dark = { theme: 'dark', textSize: 'normal', contrast: 'normal', motion: 'normal' } as const;
  const start = async (files: Record<string, string> = {}, overrides: Partial<FileAdapter> = {}) => {
    const memory = createMemoryAdapter(files);
    const prefs = createPrefsController({ ...memory, ...overrides });
    await prefs.load();
    return { prefs, saved: () => JSON.parse(memory.files.get(PREFS_FILE) ?? 'null') };
  };

  it('seçim durumu hemen değiştirir, sonra yazılır; yalnızca verilen değer değişir', async () => {
    const { prefs, saved } = await start();
    const first = prefs.setAppearance({ theme: 'dark' });
    expect(prefs.getState()).toStrictEqual({ schemaVersion: 1, appearance: dark });
    expect(saved()).toBeNull();
    await first;
    expect(saved()).toStrictEqual({ schemaVersion: 1, appearance: { theme: 'dark' } });
    await prefs.setAppearance({ textSize: 'large' });
    expect(prefs.getState()?.appearance).toStrictEqual({ ...dark, textSize: 'large' });
    expect(saved().appearance).toStrictEqual({ theme: 'dark', textSize: 'large' });
    await prefs.setAppearance({ theme: 'light', textSize: 'normal' });
    expect(prefs.getState()).toStrictEqual(EMPTY_PREFS);
    expect(saved()).toStrictEqual({ schemaVersion: 1 });
  });

  it('tanıtımın görüldüğü hemen işaretlenir ve yazılır', async () => {
    const { prefs, saved } = await start();
    const work = prefs.markIntroSeen();
    expect(prefs.getState()).toStrictEqual({ schemaVersion: 1, introSeen: true });
    await work;
    expect(saved()).toStrictEqual({ schemaVersion: 1, introSeen: true });
  });

  it('yazılamasa da seçim ve işaret bu oturumda kalır, hata yukarı çıkmaz', async () => {
    const { prefs, saved } = await start({}, { writeText: failing });
    await expect(prefs.setAppearance({ theme: 'dark' })).resolves.toBeUndefined();
    await expect(prefs.markIntroSeen()).resolves.toBeUndefined();
    await expect(prefs.recordBackup(journal, TODAY)).resolves.toBeUndefined();
    expect(prefs.getState()).toStrictEqual({ schemaVersion: 1, appearance: dark, introSeen: true });
    expect(saved()).toBeNull();
  });

  it('yedek kaydı, görünüm ve tanıtım birbirinin alanını korur', async () => {
    const all = { ...recorded, appearance: dark, introSeen: true };
    const inFile = { ...recorded, appearance: { theme: 'dark' }, introSeen: true };
    const { prefs, saved } = await start({ [PREFS_FILE]: JSON.stringify(recorded) });
    await prefs.setAppearance({ theme: 'dark' });
    await prefs.markIntroSeen();
    expect(prefs.getState()).toStrictEqual(all);
    expect(saved()).toStrictEqual(inFile);
    await prefs.recordBackup(EMPTY_JOURNAL, TODAY);
    const backup = { on: TODAY, fingerprint: fingerprint(EMPTY_JOURNAL) };
    expect(prefs.getState()).toStrictEqual({ ...all, backup });
    expect(saved()).toStrictEqual({ ...inFile, backup });
  });

  it('yedek kaydı yazılırken yapılan seçim kaybolmaz', async () => {
    const memory = createMemoryAdapter();
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prefs = createPrefsController({
      ...memory,
      writeText: async (name, text) => {
        await gate;
        await memory.writeText(name, text);
      },
    });
    await prefs.load();
    const backup = prefs.recordBackup(journal, TODAY);
    // Yazma başlasın, ama bitmesin.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const choice = prefs.setAppearance({ theme: 'dark' });
    release();
    await Promise.all([backup, choice]);
    expect(prefs.getState()).toStrictEqual({ ...recorded, appearance: dark });
    expect(parsePrefs(memory.files.get(PREFS_FILE) ?? '')).toStrictEqual({ ...recorded, appearance: dark });
  });

  it('dosya okunmadan yapılan seçim hemen görünür ve okunan ayarın üstünde kalır', async () => {
    const saved = { ...recorded, appearance: { theme: 'dark', contrast: 'high' } };
    const memory = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify(saved) });
    const prefs = createPrefsController(memory);
    const loading = prefs.load();
    const work = [prefs.setAppearance({ theme: 'system' }), prefs.markIntroSeen()];
    expect(prefs.getState()).toStrictEqual({ schemaVersion: 1, appearance: { ...dark, theme: 'system' }, introSeen: true });
    await loading;
    const expected = { ...recorded, appearance: { theme: 'system', textSize: 'normal', contrast: 'high', motion: 'normal' }, introSeen: true };
    expect(prefs.getState()).toStrictEqual(expected);
    await Promise.all(work);
    expect(parsePrefs(memory.files.get(PREFS_FILE) ?? '')).toStrictEqual(expected);
  });
});

describe('son aramalar', () => {
  const start = async (files: Record<string, string> = {}, overrides: Partial<FileAdapter> = {}) => {
    const memory = createMemoryAdapter(files);
    const writeText = vi.fn(overrides.writeText ?? memory.writeText);
    const prefs = createPrefsController({ ...memory, writeText });
    await prefs.load();
    return { prefs, writeText, saved: () => JSON.parse(memory.files.get(PREFS_FILE) ?? 'null') };
  };

  it('ekleme önce durumu değiştirir, sonra dosyayı yazar; dosya yokken ilk yazma onu oluşturur', async () => {
    const { prefs, saved } = await start();
    const work = prefs.addRecentSearch(' köfte ');
    expect(prefs.getState()?.recentSearches).toEqual(['köfte']);
    expect(saved()).toBeNull();
    await work;
    expect(saved()).toStrictEqual({ schemaVersion: 1, recentSearches: ['köfte'] });
  });

  it('boş ya da çok kısa sorgu dosyayı da yazdırmaz', async () => {
    const { prefs, writeText } = await start();
    await prefs.addRecentSearch('');
    await prefs.addRecentSearch(' k ');
    expect(prefs.getState()).toStrictEqual(EMPTY_PREFS);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('dosya okunmadan eklenen arama okununca dosyadaki listenin başındadır', async () => {
    const memory = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify({ ...recorded, recentSearches: ['palu', 'KÖFTE'] }) });
    const prefs = createPrefsController(memory);
    const work = prefs.addRecentSearch('kofte');
    expect(prefs.getState()?.recentSearches).toEqual(['kofte']);
    await work;
    const expected = { ...recorded, recentSearches: ['kofte', 'palu'] };
    expect(prefs.getState()).toStrictEqual(expected);
    expect(JSON.parse(memory.files.get(PREFS_FILE) ?? '')).toStrictEqual(expected);
  });

  it('yazılamasa da liste bu oturumda kalır, hata yukarı çıkmaz', async () => {
    const { prefs, saved } = await start({}, { writeText: failing });
    await expect(prefs.addRecentSearch('harput')).resolves.toBeUndefined();
    expect(prefs.getState()?.recentSearches).toEqual(['harput']);
    expect(saved()).toBeNull();
    await expect(prefs.clearRecentSearches()).resolves.toBeUndefined();
    expect(prefs.getState()).toStrictEqual(EMPTY_PREFS);
  });

  it('temizleme listeyi dosyadan da siler, öteki alanlara dokunmaz', async () => {
    const others = { ...recorded, appearance: { theme: 'dark' }, introSeen: true };
    const { prefs, saved } = await start({ [PREFS_FILE]: JSON.stringify({ ...others, recentSearches: ['palu'] }) });
    await prefs.clearRecentSearches();
    expect(prefs.getState()).not.toHaveProperty('recentSearches');
    expect(saved()).toStrictEqual(others);
  });

  it('yedek dosyasında son aramalar yoktur; geri yükleme son aramaları değiştirmez', async () => {
    const { prefs, saved } = await start({ [PREFS_FILE]: JSON.stringify({ schemaVersion: 1, recentSearches: ['gizli sorgu'] }) });
    const { deps, written } = exporterDeps();
    await takeBackup(journal, TODAY, TEXTS, deps, prefs.recordBackup);
    expect(written).toEqual([serializeJournal(journal)]);
    expect(written[0]).not.toMatch(/recentSearches|gizli sorgu/);

    const book = createJournalController({
      storage: createJournalStorage(createMemoryAdapter()),
      initialState: readyState(EMPTY_JOURNAL),
    });
    const pending: Promise<void>[] = [];
    await restoreAndRecord(journal, TODAY, book.replaceJournal, (of, on) => {
      const work = prefs.recordBackup(of, on);
      pending.push(work);
      return work;
    });
    await Promise.all(pending);
    expect(book.getState().journal).toStrictEqual(journal);
    expect(saved()).toStrictEqual({ ...recorded, recentSearches: ['gizli sorgu'] });
  });
});

describe('rota', () => {
  const [A, B, C, GONE] = ['yer:a', 'yer:b', 'mekan:c', 'yer:artik-yok'];
  const context: RouteContext = { valid: new Set([A, B, C]), sort: (stops) => [...stops].sort() };
  const start = async (saved: object | null, overrides: Partial<FileAdapter> = {}) => {
    const memory = createMemoryAdapter(saved ? { [PREFS_FILE]: JSON.stringify(saved) } : {});
    const writeText = vi.fn(memory.writeText);
    const prefs = createPrefsController({ ...memory, writeText, ...overrides });
    await prefs.load();
    return { prefs, writeText, saved: () => JSON.parse(memory.files.get(PREFS_FILE) ?? 'null') };
  };

  it('işlem durumu hemen değiştirir, sonra dosyayı yazar; son durak çıkınca alan dosyadan kalkar', async () => {
    const { prefs, saved } = await start(recorded);
    const work = prefs.editRoute((route) => addStop(route, B, context));
    expect(prefs.getState()?.route).toStrictEqual({ stops: [B] });
    expect(saved()).toStrictEqual(recorded);
    await work;
    await prefs.editRoute((route) => addStop(route, A, context));
    expect(saved()).toStrictEqual({ ...recorded, route: { stops: [A, B] } });
    await prefs.editRoute((route) => moveStop(route, B, -1, context));
    expect(saved()).toStrictEqual({ ...recorded, route: { stops: [B, A], manual: true } });
    await prefs.editRoute((route) => removeStops(route, [A, B], context));
    expect(saved()).toStrictEqual(recorded);
    expect(prefs.getState()).toStrictEqual(recorded);
  });

  it('atlasta kalmayan anahtarı yalnızca rota işlemi düşürür: tema, arama ve yedek kaydı dokunmaz', async () => {
    const { prefs, saved } = await start({ schemaVersion: 1, route: { stops: [GONE, B] } });
    await prefs.setAppearance({ theme: 'dark' });
    await prefs.addRecentSearch('palu');
    await prefs.recordBackup(journal, TODAY);
    expect(saved().route).toStrictEqual({ stops: [GONE, B] });
    await prefs.editRoute((route) => addStop(route, C, context));
    expect(saved().route).toStrictEqual({ stops: [C, B] });
  });

  it('okunamayan dosyaya yazılmaz; okununca bekleyen işlem dosyadaki rotaya uygulanır', async () => {
    const file = { broken: true };
    const inFile = { ...recorded, route: { stops: [B], start: 'first' } };
    const memory = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify(inFile) });
    const writeText = vi.fn(memory.writeText);
    const prefs = createPrefsController({
      ...memory,
      writeText,
      readText: (name) => (file.broken ? failing() : memory.readText(name)),
    });
    const saved = () => JSON.parse(memory.files.get(PREFS_FILE) ?? 'null');
    await prefs.load();
    await prefs.editRoute((route) => addStop(route, A, context));
    expect(prefs.getState()?.route).toStrictEqual({ stops: [A] });
    expect(writeText).not.toHaveBeenCalled();
    expect(saved()).toStrictEqual(inFile);
    file.broken = false;
    await prefs.load();
    expect(prefs.getState()?.route).toStrictEqual({ stops: [A, B], start: 'first' });
    expect(saved()).toStrictEqual({ ...recorded, route: { stops: [A, B], start: 'first' } });
  });

  it('yedek dosyasında rota yoktur; geri yükleme rotayı değiştirmez', async () => {
    const { prefs, saved } = await start({ schemaVersion: 1, route: { stops: [B] } });
    const { deps, written } = exporterDeps();
    await takeBackup(journal, TODAY, TEXTS, deps, prefs.recordBackup);
    expect(written).toEqual([serializeJournal(journal)]);
    expect(written[0]).not.toMatch(/route|stops|yer:b/);

    const book = createJournalController({ storage: createJournalStorage(createMemoryAdapter()), initialState: readyState(EMPTY_JOURNAL) });
    const pending: Promise<void>[] = [];
    await restoreAndRecord(journal, TODAY, book.replaceJournal, (of, on) => {
      const work = prefs.recordBackup(of, on);
      pending.push(work);
      return work;
    });
    await Promise.all(pending);
    expect(saved()).toStrictEqual({ ...recorded, route: { stops: [B] } });
  });
});

describe('yarışmanın en iyi sonucu', () => {
  const start = async (saved: object, overrides: Partial<FileAdapter> = {}) => {
    const memory = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify(saved) });
    const writeText = vi.fn(memory.writeText);
    const prefs = createPrefsController({ ...memory, writeText, ...overrides });
    return { prefs, writeText, saved: () => JSON.parse(memory.files.get(PREFS_FILE) ?? 'null') };
  };

  it('dosya yalnızca sonuç aşılınca yazılır; öteki alanlar durur', async () => {
    const { prefs, writeText, saved } = await start({ ...recorded, quizBest: 7 });
    await prefs.load();
    await prefs.recordQuizScore(7);
    await prefs.recordQuizScore(4);
    expect(writeText).not.toHaveBeenCalled();
    const work = prefs.recordQuizScore(9);
    expect(prefs.getState()?.quizBest).toBe(9);
    await work;
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(saved()).toStrictEqual({ ...recorded, quizBest: 9 });
  });

  it('dosya okunmadan biten turun sonucu dosyadaki daha yüksek sonucu düşürmez', async () => {
    const { prefs, saved } = await start({ ...recorded, quizBest: 8 });
    await prefs.recordQuizScore(5);
    expect(prefs.getState()?.quizBest).toBe(8);
    expect(saved()).toStrictEqual({ ...recorded, quizBest: 8 });
  });

  it('yazılamasa da sonuç bu oturumda kalır, hata yukarı çıkmaz', async () => {
    const { prefs } = await start(recorded, { writeText: failing });
    await prefs.load();
    await expect(prefs.recordQuizScore(6)).resolves.toBeUndefined();
    expect(prefs.getState()?.quizBest).toBe(6);
  });

  it('yedek dosyasına girmez', async () => {
    const { prefs, saved } = await start({ schemaVersion: 1, quizBest: 8 });
    const { deps, written } = exporterDeps();
    await takeBackup(journal, TODAY, TEXTS, deps, prefs.recordBackup);
    expect(written).toEqual([serializeJournal(journal)]);
    expect(written[0]).not.toContain('quizBest');
    await prefs.load();
    expect(prefs.getState()?.quizBest).toBe(8);
    expect(saved().quizBest).toBe(8);
  });
});

// Tarihi gerçek ayar denetleyicisiyle yazar; settle() bütün yazmaların bitmesini bekler.
function recorder(overrides: Partial<FileAdapter> = {}) {
  const memory = createMemoryAdapter();
  const prefs = createPrefsController({ ...memory, ...overrides });
  const pending: Promise<void>[] = [];
  return {
    prefs,
    files: memory.files,
    record: (of: Journal, on: string) => {
      const work = prefs.recordBackup(of, on);
      pending.push(work);
      return work;
    },
    settle: async () => {
      await prefs.load();
      await Promise.all(pending);
    },
  };
}

function exporterDeps(overrides: Partial<BackupExporterDeps> = {}) {
  const written: string[] = [];
  const deps: BackupExporterDeps = {
    native: true,
    now: () => 1,
    loadCacheFiles: async () => ({
      list: async () => [],
      write: async (path, content) => {
        written.push(content.kind === 'text' ? content.text : '');
        return `file:///cache/${path}`;
      },
      removeFolder: async () => {},
      removeFile: async () => {},
    }),
    loadShare: async () => ({ share: async () => ({}) }),
    download: (_name, text) => {
      written.push(text);
    },
    ...overrides,
  };
  return { deps, written };
}

describe('yedek alınca', () => {
  it('paylaşılan ve indirilen yedeğin günü ve özeti yazılır', async () => {
    for (const [native, outcome] of [
      [true, 'shared'],
      [false, 'downloaded'],
    ] as const) {
      const { prefs, record, settle } = recorder();
      expect(await takeBackup(journal, TODAY, TEXTS, exporterDeps({ native }).deps, record)).toBe(outcome);
      await settle();
      expect(prefs.getState()).toStrictEqual(recorded);
    }
  });

  it('paylaşım iptal edilince hiçbir şey yazılmaz', async () => {
    const { prefs, files, record, settle } = recorder();
    const { deps } = exporterDeps({
      loadShare: async () => ({
        share: async () => {
          throw new Error('Share canceled');
        },
      }),
    });
    expect(await takeBackup(journal, TODAY, TEXTS, deps, record)).toBe('cancelled');
    await settle();
    expect(prefs.getState()).toStrictEqual(EMPTY_PREFS);
    expect(files.has(PREFS_FILE)).toBe(false);
  });

  it('tanınmayan paylaşım reddi iptal sayılmaz: hata çağırana gider, tarih yazılmaz', async () => {
    const { files, record, settle } = recorder();
    const { deps } = exporterDeps({
      loadShare: async () => ({
        share: async () => {
          throw new Error('');
        },
      }),
    });
    await expect(takeBackup(journal, TODAY, TEXTS, deps, record)).rejects.toMatchObject({ stage: 'menu' });
    await settle();
    expect(files.has(PREFS_FILE)).toBe(false);
  });

  it('yedek hazırlanamayınca hata çağırana gider, tarih yazılmaz', async () => {
    for (const broken of [{ loadCacheFiles: failing }, { loadShare: failing }]) {
      const { files, record, settle } = recorder();
      await expect(takeBackup(journal, TODAY, TEXTS, exporterDeps(broken).deps, record)).rejects.toThrow();
      await settle();
      expect(files.has(PREFS_FILE)).toBe(false);
    }
  });

  it('ayar dosyası yazılamasa ya da yanıt vermese de yedek alınmış sayılır', async () => {
    for (const writeText of [failing, () => new Promise<void>(() => {})]) {
      const { record } = recorder({ writeText });
      expect(await takeBackup(journal, TODAY, TEXTS, exporterDeps().deps, record)).toBe('shared');
    }
  });

  it('yedek dosyasında ayarlardan, ayar dosyasında defterden hiçbir şey yoktur', async () => {
    const { files, record, settle } = recorder();
    // İkinci yedek, ayar yazıldıktan sonra alınır.
    await takeBackup(journal, TODAY, TEXTS, exporterDeps().deps, record);
    await settle();
    const { deps, written } = exporterDeps();
    await takeBackup(journal, TODAY, TEXTS, deps, record);
    await settle();
    expect(written).toEqual([serializeJournal(journal)]);
    expect(Object.keys(JSON.parse(written[0])).sort()).toEqual(['entries', 'schemaVersion']);
    expect(written[0]).not.toMatch(/"(backup|fingerprint|on)"/);

    const text = files.get(PREFS_FILE) ?? '';
    const saved = JSON.parse(text);
    expect(Object.keys(saved).sort()).toEqual(['backup', 'schemaVersion']);
    expect(Object.keys(saved.backup).sort()).toEqual(['fingerprint', 'on']);
    for (const personal of ['23-harput-kalesi', '2026-10-01', NOTE, 'Ailemle', 'entries', 'visits']) {
      expect(text).not.toContain(personal);
    }
  });
});

describe('geri yükleyince', () => {
  it('dosyaya kaydedilen yedek "aynı" sayılır; sonraki değişiklikte "değişmiş" olur', async () => {
    const { prefs, record, settle } = recorder();
    const book = createJournalController({
      storage: createJournalStorage(createMemoryAdapter()),
      initialState: readyState(EMPTY_JOURNAL),
    });
    expect(await restoreAndRecord(journal, TODAY, book.replaceJournal, record)).toBe('saved');
    await settle();
    expect(prefs.getState()).toStrictEqual(recorded);
    expect(backupStatus(prefs.getState() ?? EMPTY_PREFS, book.getState().journal, TODAY)).toEqual({ kind: 'same', days: 0 });
    book.setWish('yer', '23-hazar-golu', true);
    expect(backupStatus(prefs.getState() ?? EMPTY_PREFS, book.getState().journal, TODAY).kind).toBe('changed');
    await book.flush();
  });

  it('dosyaya kaydedilemezse ya da yükleme yapılamazsa tarih yazılmaz', async () => {
    const memory = createMemoryAdapter();
    const book = createJournalController({
      // Kopya yazılır, defterin kendisi yazılamaz.
      storage: createJournalStorage({
        ...memory,
        writeText: (name, text) => (name.startsWith('onceki-kayit') ? memory.writeText(name, text) : failing()),
      }),
      initialState: readyState(EMPTY_JOURNAL),
    });
    const { files, record, settle } = recorder();
    expect(await restoreAndRecord(journal, TODAY, book.replaceJournal, record)).toBe('unsaved');
    await expect(restoreAndRecord(journal, TODAY, failing, record)).rejects.toThrow();
    await settle();
    expect(files.has(PREFS_FILE)).toBe(false);
  });

  it('ayar dosyası yazılamasa da geri yükleme tamamlanır', async () => {
    const { record } = recorder({ writeText: failing });
    expect(await restoreAndRecord(journal, TODAY, async () => 'saved', record)).toBe('saved');
  });
});

describe('yeni ayar dosyasının diske zorlanması', () => {
  const before: Prefs = { schemaVersion: 1, recentSearches: ['palu'] };
  const older: Prefs = { schemaVersion: 1, recentSearches: ['sivrice'] };
  const after: Prefs = { ...before, backup: recorded.backup };

  // Her dosya işlemini günlüğe yazan, zorlayan bağdaştırıcı.
  function syncing(files: Record<string, string>) {
    const memory = createMemoryAdapter(files);
    const log: string[] = [];
    const file = { fail: false };
    const adapter: FileAdapter = {
      listFiles: () => memory.listFiles(),
      readText: (name) => (log.push(`readText ${name}`), memory.readText(name)),
      writeText: (name, text) => (log.push(`writeText ${name}`), memory.writeText(name, text)),
      rename: (from, to) => (log.push(`rename ${from}>${to}`), memory.rename(from, to)),
      remove: (name) => (log.push(`remove ${name}`), memory.remove(name)),
      exists: (name) => (log.push(`exists ${name}`), memory.exists(name)),
      sync: async (name) => {
        log.push(`sync ${name}`);
        if (file.fail) await failing();
      },
    };
    const changes = () => log.filter((line) => !line.startsWith('readText') && !line.startsWith('exists'));
    return { memory, adapter, log, file, changes };
  }

  const full = () => ({ [PREFS_FILE]: serializePrefs(before), [PREVIOUS_PREFS_FILE]: serializePrefs(older) });

  async function record(probe: ReturnType<typeof syncing>) {
    const prefs = createPrefsController(probe.adapter);
    await prefs.load();
    probe.log.length = 0;
    await prefs.recordBackup(journal, TODAY);
    return prefs;
  }

  it('sıra: yaz, geri oku, zorla, sonra öteki dosyalar; zorlama yeni dosya için bir kez', async () => {
    const probe = syncing(full());
    await record(probe);
    expect(probe.log).toEqual([
      `exists ${PREFS_FILE}`,
      `readText ${PREFS_FILE}`,
      `writeText ${NEW_PREFS_FILE}`,
      `readText ${NEW_PREFS_FILE}`,
      `sync ${NEW_PREFS_FILE}`,
      `exists ${PREVIOUS_PREFS_FILE}`,
      `remove ${PREVIOUS_PREFS_FILE}`,
      `rename ${PREFS_FILE}>${PREVIOUS_PREFS_FILE}`,
      `exists ${PREFS_FILE}`,
      `rename ${NEW_PREFS_FILE}>${PREFS_FILE}`,
    ]);
  });

  it('zorlama hata verirse asıl dosyaya ve önceki kopyaya dokunulmaz; yazma başarısız sayılır', async () => {
    const probe = syncing(full());
    probe.file.fail = true;
    const prefs = await record(probe);
    expect(prefs.getState()).toStrictEqual(before);
    expect(probe.changes()).toEqual([`writeText ${NEW_PREFS_FILE}`, `sync ${NEW_PREFS_FILE}`]);
    expect(Object.fromEntries(probe.memory.files)).toStrictEqual({ ...full(), [NEW_PREFS_FILE]: serializePrefs(after) });
    probe.file.fail = false;
    await prefs.recordBackup(journal, TODAY);
    expect(probe.memory.files.get(PREFS_FILE)).toBe(serializePrefs(after));
  });

  // Asıl dosya yoksa sonraki açılış yeni dosyayı okur: "okunacak içerik yazılan içerikse başarılı" kuralı geçerlidir.
  it('asıl dosya yokken zorlama hata verirse yazma başarılı sayılır; yeni dosya yerinde kalır, taşınmaz', async () => {
    const cases: Record<string, string>[] = [{}, { [PREVIOUS_PREFS_FILE]: serializePrefs(older) }];
    for (const files of cases) {
      const probe = syncing(files);
      probe.file.fail = true;
      const prefs = await record(probe);
      expect(prefs.getState()?.backup).toStrictEqual(recorded.backup);
      expect(probe.changes()).toEqual([`writeText ${NEW_PREFS_FILE}`, `sync ${NEW_PREFS_FILE}`]);
      expect(Object.fromEntries(probe.memory.files)).toStrictEqual({
        ...files,
        [NEW_PREFS_FILE]: serializePrefs(prefs.getState() as Prefs),
      });
    }
  });

  it('doğrulama başarısızsa zorlama çağrılmaz', async () => {
    const probe = syncing(full());
    const { writeText } = probe.adapter;
    probe.adapter.writeText = (name, text) => writeText(name, text.slice(1));
    await record(probe);
    expect(probe.changes()).toEqual([`writeText ${NEW_PREFS_FILE}`]);
  });

  it('zorlaması olmayan bağdaştırıcıda yazma eskisi gibi tamamlanır', async () => {
    const probe = syncing(full());
    delete probe.adapter.sync;
    await record(probe);
    expect(Object.fromEntries(probe.memory.files)).toStrictEqual({
      [PREFS_FILE]: serializePrefs(after),
      [PREVIOUS_PREFS_FILE]: serializePrefs(before),
    });
  });
});
