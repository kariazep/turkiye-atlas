// Ayar dosyasının okunması ve yazılması; yedek alma ve geri yüklemenin tarihi ne zaman yazdığı.
// Ayar dosyasındaki hiçbir sorun deftere, yedeğe ya da geri yüklemeye yansımaz.
import { describe, expect, it, vi } from 'vitest';
import type { BackupExporterDeps } from '../backup/exporter';
import { createJournalController, readyState } from '../journal/controller';
import { EMPTY_JOURNAL, addVisit, serializeJournal, updateVisit, type Journal } from '../journal/model';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter, type FileAdapter } from '../journal/storage';
import { restoreAndRecord, takeBackup } from './backupActions';
import { PREFS_FILE, createPrefsController } from './controller';
import { EMPTY_PREFS, backupStatus, fingerprint, parsePrefs, type Prefs } from './prefs';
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
    const { prefs, writeText, saved } = await start(inFile, {
      readText: () => (file.broken ? failing() : Promise.resolve(JSON.stringify(inFile))),
    });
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
    loadCacheFiles: async () => ({
      async writeText(name, text) {
        written.push(text);
        return `file:///cache/${name}`;
      },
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
