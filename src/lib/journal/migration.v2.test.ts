// Sürüm 2 dosyasıyla açılış (1.12.0'dan yükseltme): önce birebir kopya, sonra yeni biçimde kayıt. Üç dosyadan hangisi
// sürüm 2 olursa olsun ve hangi adımda kesilirse kesilsin hiçbir kayıt kaybolmaz.
import { afterEach, describe, expect, it } from 'vitest';
import { createJournalController, type JournalController } from './controller';
import { V2_FIXTURE_NAMES, asCurrentVersion, v1FixtureText, v2FixtureText } from './fixtures.testHelper';
import { EMPTY_JOURNAL, addVisit, parseJournalFile, serializeJournal, type Journal } from './model';
import {
  CURRENT_FILE,
  NEW_FILE,
  PREVIOUS_FILE,
  createJournalStorage,
  createMemoryAdapter,
  olderCopyFileName,
  type FileAdapter,
} from './storage';

const NOW = () => new Date(2026, 11, 23, 15, 0);
const TIME = NOW().getTime();
const COPY = `defter.s2-${TIME}.json`;

const V2 = v2FixtureText('s2-cok-ziyaretli.json');
const OLDER_V2 = v2FixtureText('s2-istekli.json');
const MIGRATED = parseJournalFile(V2).journal;
const V4 = serializeJournal(addVisit(MIGRATED, 'yer', '23-yeni', '2026-12-23'));

type Memory = ReturnType<typeof createMemoryAdapter>;

const controllers: JournalController[] = [];
afterEach(() => {
  for (const controller of controllers.splice(0)) {
    controller.dispose();
  }
});

async function openAndSettle(adapter: FileAdapter): Promise<JournalController> {
  const controller = createJournalController({ storage: createJournalStorage(adapter, NOW), now: NOW });
  controllers.push(controller);
  await controller.load();
  await controller.flush();
  return controller;
}

const filesOf = (memory: Memory) => Object.fromEntries(memory.files);

describe('sürüm 2 dosyasıyla açılış', () => {
  it('kopyanın adı kaynağın sürümünü taşır', () => {
    expect(olderCopyFileName(2, TIME, 0)).toBe(COPY);
    expect(olderCopyFileName(2, TIME, 1)).toBe(`defter.s2-${TIME}-2.json`);
    expect(olderCopyFileName(1, TIME, 0)).toBe(`defter.s1-${TIME}.json`);
  });

  for (const name of V2_FIXTURE_NAMES) {
    it(`${name}: kopya ve önceki dosya özgün metinle aynı; asıl dosya yalnızca sürüm numarasında farklı`, async () => {
      const text = v2FixtureText(name);
      const memory = createMemoryAdapter({ [CURRENT_FILE]: text });
      const controller = await openAndSettle(memory);
      expect(controller.getState()).toMatchObject({ status: 'ready', saveState: 'idle', notice: null });
      expect(filesOf(memory)).toEqual({ [COPY]: text, [CURRENT_FILE]: asCurrentVersion(text), [PREVIOUS_FILE]: text });
    });
  }

  it('sürüm 1 dosyası iki halkadan geçer; kopyası s1 adıyla, tek kopya', async () => {
    const text = v1FixtureText('s1-uc-tur.json');
    const memory = createMemoryAdapter({ [CURRENT_FILE]: text });
    await openAndSettle(memory);
    const journal = parseJournalFile(text).journal;
    expect(filesOf(memory)).toEqual({
      [`defter.s1-${TIME}.json`]: text,
      [CURRENT_FILE]: serializeJournal(journal),
      [PREVIOUS_FILE]: text,
    });
  });

  it('ikinci açılışta yeni kopya yazılmaz ve dosyalar değişmez', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: V2 });
    await openAndSettle(memory);
    const files = filesOf(memory);
    await openAndSettle(memory);
    expect(filesOf(memory)).toEqual(files);
  });

  it('kopya adı doluysa üzerine yazılmaz', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: V2, [COPY]: OLDER_V2 });
    await openAndSettle(memory);
    expect(memory.files.get(COPY)).toBe(OLDER_V2);
    expect(memory.files.get(olderCopyFileName(2, TIME, 1))).toBe(V2);
  });
});

describe('üç dosyanın sürüm karışımları', () => {
  const corruptCopy = `defter.bozuk-${TIME}.json`;
  const after = { [CURRENT_FILE]: asCurrentVersion(V2), [PREVIOUS_FILE]: V2, [COPY]: V2 };
  const cases: [name: string, files: Record<string, string>, notice: string | null, expected: Record<string, string>][] = [
    ['yalnızca yeni dosya sürüm 2', { [NEW_FILE]: V2 }, 'from-new', after],
    ['yalnızca önceki dosya sürüm 2', { [PREVIOUS_FILE]: V2 }, 'from-previous', after],
    ['asıl sürüm 2, önceki sürüm 1', { [CURRENT_FILE]: V2, [PREVIOUS_FILE]: v1FixtureText('s1-uc-tur.json') }, null, after],
    ['yeni sürüm 2, önceki sürüm 2', { [NEW_FILE]: V2, [PREVIOUS_FILE]: OLDER_V2 }, 'from-new', after],
    [
      'sürüm 4 asıl dosya bozuk, önceki sürüm 2',
      { [CURRENT_FILE]: V4.slice(0, -20), [PREVIOUS_FILE]: V2 },
      'from-previous',
      { ...after, [corruptCopy]: V4.slice(0, -20) },
    ],
    [
      'yarım yazılmış sürüm 4 yeni dosya, asıl sürüm 2',
      { [CURRENT_FILE]: V2, [NEW_FILE]: V4.slice(0, 40) },
      null,
      after,
    ],
    ['yarım yazılmış sürüm 4 yeni dosya, önceki sürüm 2', { [NEW_FILE]: V4.slice(0, 40), [PREVIOUS_FILE]: V2 }, 'from-previous', after],
    [
      'sürüm 4 asıl dosya bozuk, yeni dosya sürüm 2',
      { [CURRENT_FILE]: 'bozuk', [NEW_FILE]: V2, [PREVIOUS_FILE]: OLDER_V2 },
      'from-new',
      { ...after, [corruptCopy]: 'bozuk' },
    ],
  ];
  for (const [name, files, notice, expected] of cases) {
    it(`${name}: defter tam açılır, kopya alınır, yeni biçimde kaydedilir`, async () => {
      const memory = createMemoryAdapter(files);
      const controller = await openAndSettle(memory);
      expect(controller.getState()).toMatchObject({ notice, saveState: 'idle' });
      expect(controller.getState().journal).toStrictEqual(MIGRATED);
      expect(filesOf(memory)).toEqual(expected);
    });
  }

  it('asıl dosya sürüm 4 iken öteki dosyaların eski olması kopya ya da kayıt başlatmaz', async () => {
    const files = { [CURRENT_FILE]: V4, [PREVIOUS_FILE]: V2 };
    const memory = createMemoryAdapter(files);
    await openAndSettle(memory);
    expect(filesOf(memory)).toEqual(files);
  });
});

describe('kopya yazılamazsa ya da farklıysa', () => {
  const isCopy = (name: string) => name.startsWith('defter.s2-');
  const failures: [string, (memory: Memory) => FileAdapter][] = [
    ['yazma hata verir', (memory) => ({
      ...memory,
      async writeText(name, text) {
        if (isCopy(name)) throw new Error('disk dolu');
        await memory.writeText(name, text);
      },
    })],
    ['geri okunan metin farklıdır', (memory) => ({
      ...memory,
      async writeText(name, text) {
        await memory.writeText(name, isCopy(name) ? text.replace('2026-08-14', '2026-08-15') : text);
      },
    })],
    ['geri okuma hata verir', (memory) => ({
      ...memory,
      async readText(name) {
        if (isCopy(name)) throw new Error('okunamadı');
        return memory.readText(name);
      },
    })],
  ];
  for (const [name, failing] of failures) {
    for (const source of [CURRENT_FILE, NEW_FILE, PREVIOUS_FILE]) {
      it(`${name} (${source}): defter görünür, hiçbir dosya değişmez, kaydetme kapalıdır`, async () => {
        const memory = createMemoryAdapter({ [source]: V2 });
        const controller = await openAndSettle(failing(memory));
        expect(controller.getState()).toMatchObject({ status: 'ready', notice: 'migration-blocked' });
        expect(controller.getState().journal).toStrictEqual(MIGRATED);
        controller.addVisit('yer', '23-baska');
        controller.setGoal(2026, 'foods', 5);
        controller.setStampThreshold({ places: 3, foods: 1 });
        controller.retrySave();
        await controller.flush();
        expect(controller.getState().saveState).toBe('error');
        await expect(controller.replaceJournal(EMPTY_JOURNAL)).rejects.toMatchObject({ kind: 'blocked' });
        memory.files.delete(COPY);
        expect(filesOf(memory)).toEqual({ [source]: V2 });
      });
    }
  }
});

describe('geçiş yarıda kesilirse', () => {
  for (const source of [CURRENT_FILE, NEW_FILE, PREVIOUS_FILE]) {
    for (const partialWrite of [false, true]) {
      it(`${source}, ${partialWrite ? 'yarım yazma' : 'hata'}: hangi değiştiren işlemden sonra kesilirse kesilsin defter tam açılır`, async () => {
        let interrupted = 0;
        for (let failAt = 0; ; failAt += 1) {
          const memory = createMemoryAdapter({ [source]: V2 });
          let count = 0;
          // failAt'inci değiştiren işlemden itibaren hiçbir işlem diske ulaşmaz (uygulama kapanmış gibi).
          const step = async (work: () => Promise<void>, partial?: () => Promise<void>) => {
            const index = count;
            count += 1;
            if (index < failAt) return work();
            if (index === failAt && partialWrite && partial) await partial();
            throw new Error('kesildi');
          };
          await openAndSettle({
            ...memory,
            writeText: (name, text) =>
              step(
                () => memory.writeText(name, text),
                () => memory.writeText(name, text.slice(0, Math.floor(text.length / 2))),
              ),
            rename: (from, to) => step(() => memory.rename(from, to)),
            remove: (name) => step(() => memory.remove(name)),
          });
          if (count <= failAt) {
            break;
          }
          interrupted += 1;
          const reopened = await openAndSettle(memory);
          expect(reopened.getState().journal, `işlem ${failAt + 1}`).toStrictEqual(MIGRATED);
          expect(memory.files.get(CURRENT_FILE)).toBe(asCurrentVersion(V2));
          expect([...memory.files].filter(([name]) => name.startsWith('defter.s2-')).map(([, text]) => text)).toContain(V2);
        }
        expect(interrupted).toBeGreaterThanOrEqual(3);
      });
    }
  }
});

describe('hedefli ve tarihsiz ziyaretli defterin dosyası', () => {
  const journal: Journal = {
    schemaVersion: 4,
    stamp: { places: 10, foods: 5 },
    goals: { '2027': { provinces: 12, foods: 40 }, '2026': { provinces: 10 } },
    entries: {
      ...MIGRATED.entries,
      'yer:23-harput-kalesi': { visits: [{ rating: 5 }, {}, { date: '2026-08-14' }] },
    },
  };

  it('yaz, oku, yaz: metin bayt bayt aynı, defter aynı', async () => {
    const memory = createMemoryAdapter();
    await createJournalStorage(memory, NOW).save(journal);
    const text = memory.files.get(CURRENT_FILE);
    const loaded = await createJournalStorage(memory, NOW).load();
    expect(loaded).toStrictEqual({ journal });
    await createJournalStorage(memory, NOW).save(loaded.journal);
    expect(memory.files.get(CURRENT_FILE)).toBe(text);
    expect(memory.files.get(PREVIOUS_FILE)).toBe(text);
  });
});
