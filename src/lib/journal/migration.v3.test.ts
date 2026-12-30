// Sürüm 3 dosyasıyla açılış (1.13.0'dan yükseltme): önce birebir kopya, sonra yeni biçimde kayıt. Yarım kalmış bir
// kayıttan duran defter.yeni.json'ın farklı içeriği de kopyalanır; hiçbir adımda kesilme kayıt kaybettirmez.
import { afterEach, describe, expect, it } from 'vitest';
import { createJournalController, type JournalController } from './controller';
import { V3_FIXTURE_NAMES, asCurrentVersion, v1FixtureText, v2FixtureText, v3FixtureText } from './fixtures.testHelper';
import { EMPTY_JOURNAL, addVisit, createTrip, parseJournalFile, serializeJournal } from './model';
import {
  CURRENT_FILE,
  NEW_FILE,
  PREVIOUS_FILE,
  createJournalStorage,
  createMemoryAdapter,
  olderCopyFileName,
  type FileAdapter,
} from './storage';

const NOW = () => new Date(2026, 11, 24, 9, 0);
const TIME = NOW().getTime();
const COPY = `defter.s3-${TIME}.json`;
const SECOND_COPY = `defter.s3-${TIME}-2.json`;
const COPY_V4 = `defter.s4-${TIME}.json`;

const V3 = v3FixtureText('s3-cok-ziyaretli.json');
const OTHER_V3 = v3FixtureText('s3-hedefli-esikli.json');
const MIGRATED = parseJournalFile(V3).journal;
// Asıl dosyanın yeni biçimdeki hâli ve içeriği değişmiş yeni biçimli dosya.
const SAME_V4 = asCurrentVersion(V3);
const CHANGED_V4 = serializeJournal(createTrip(addVisit(MIGRATED, 'yer', '23-yeni', '2026-12-24'), 'gmja3k2x1', { name: 'Gezi' }));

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

// Defter görünür ama kaydetme kapalıdır: hiçbir işlem dosyaya ulaşmaz.
async function expectBlocked(controller: JournalController, journal = MIGRATED) {
  expect(controller.getState()).toMatchObject({ status: 'ready', notice: 'migration-blocked' });
  expect(controller.getState().journal).toStrictEqual(journal);
  controller.addVisit('yer', '23-baska');
  controller.createTrip({ name: 'Gezi' });
  controller.retrySave();
  await controller.flush();
  expect(controller.getState().saveState).toBe('error');
  await expect(controller.replaceJournal(EMPTY_JOURNAL)).rejects.toMatchObject({ kind: 'blocked' });
}

describe('sürüm 3 dosyasıyla açılış', () => {
  it('kopyanın adı kaynağın sürümünü taşır', () => {
    expect([olderCopyFileName(3, TIME, 0), olderCopyFileName(3, TIME, 1), olderCopyFileName(4, TIME, 0)]).toEqual([
      COPY,
      SECOND_COPY,
      COPY_V4,
    ]);
  });

  for (const name of V3_FIXTURE_NAMES) {
    it(`${name}: kopya ve önceki dosya özgün metinle aynı; asıl dosya yalnızca sürüm numarasında farklı`, async () => {
      const text = v3FixtureText(name);
      const memory = createMemoryAdapter({ [CURRENT_FILE]: text });
      const controller = await openAndSettle(memory);
      expect(controller.getState()).toMatchObject({ status: 'ready', saveState: 'idle', notice: null });
      const expected = { [COPY]: text, [CURRENT_FILE]: asCurrentVersion(text), [PREVIOUS_FILE]: text };
      expect(filesOf(memory)).toEqual(expected);
      // Sonraki açılışlar kopya yazmaz, dosyalara dokunmaz.
      await openAndSettle(memory);
      expect(filesOf(memory)).toEqual(expected);
    });
  }

  it('kopya, dosyanın diskteki metnidir (yeniden yazılmış hâli değil)', async () => {
    const compact = JSON.stringify(JSON.parse(V3));
    const memory = createMemoryAdapter({ [CURRENT_FILE]: compact });
    await openAndSettle(memory);
    expect([memory.files.get(COPY), memory.files.get(PREVIOUS_FILE)]).toEqual([compact, compact]);
  });

  it('kopya adı doluysa üzerine yazılmaz', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: V3, [COPY]: OTHER_V3 });
    await openAndSettle(memory);
    expect([memory.files.get(COPY), memory.files.get(SECOND_COPY)]).toEqual([OTHER_V3, V3]);
  });

  const after = { [CURRENT_FILE]: SAME_V4, [PREVIOUS_FILE]: V3, [COPY]: V3 };
  const corruptCopy = `defter.bozuk-${TIME}.json`;
  const mixes: [name: string, files: Record<string, string>, notice: string | null, expected: Record<string, string>][] = [
    ['yalnızca yeni dosya sürüm 3', { [NEW_FILE]: V3 }, 'from-new', after],
    ['yalnızca önceki dosya sürüm 3', { [PREVIOUS_FILE]: V3 }, 'from-previous', after],
    ['asıl sürüm 3, önceki sürüm 2', { [CURRENT_FILE]: V3, [PREVIOUS_FILE]: v2FixtureText('s2-istekli.json') }, null, after],
    ['yeni ve önceki sürüm 3', { [NEW_FILE]: V3, [PREVIOUS_FILE]: OTHER_V3 }, 'from-new', after],
    [
      'asıl dosya bozuk, yeni dosya sürüm 3',
      { [CURRENT_FILE]: 'bozuk', [NEW_FILE]: V3, [PREVIOUS_FILE]: OTHER_V3 },
      'from-new',
      { ...after, [corruptCopy]: 'bozuk' },
    ],
    [
      'sürüm 4 asıl dosya bozuk, önceki sürüm 3',
      { [CURRENT_FILE]: CHANGED_V4.slice(0, -20), [PREVIOUS_FILE]: V3 },
      'from-previous',
      { ...after, [corruptCopy]: CHANGED_V4.slice(0, -20) },
    ],
    ['yarım yazılmış sürüm 4 yeni dosya, önceki sürüm 3', { [NEW_FILE]: SAME_V4.slice(0, 40), [PREVIOUS_FILE]: V3 }, 'from-previous', after],
  ];
  for (const [name, files, notice, expected] of mixes) {
    it(`${name}: defter tam açılır, kopya alınır, yeni biçimde kaydedilir`, async () => {
      const memory = createMemoryAdapter(files);
      const controller = await openAndSettle(memory);
      expect(controller.getState()).toMatchObject({ notice, saveState: 'idle' });
      expect(controller.getState().journal).toStrictEqual(MIGRATED);
      expect(filesOf(memory)).toEqual(expected);
    });
  }
});

describe('geçiş açılışında duran defter.yeni.json', () => {
  const v2 = v2FixtureText('s2-istekli.json');
  const v1 = v1FixtureText('s1-uc-tur.json');
  // Yeni dosyanın içeriği farklı ve sürümü asıl dosyanınkinden eski değil: yarım kalan kayıt tamamlanır.
  const completed: [name: string, files: Record<string, string>, copies: Record<string, string>, expected: Record<string, string>][] = [
    [
      'sürüm 3, farklı',
      { [CURRENT_FILE]: V3, [NEW_FILE]: OTHER_V3 },
      { [COPY]: V3, [SECOND_COPY]: OTHER_V3 },
      { [CURRENT_FILE]: asCurrentVersion(OTHER_V3), [PREVIOUS_FILE]: OTHER_V3 },
    ],
    [
      'sürüm 4, farklı',
      { [CURRENT_FILE]: V3, [NEW_FILE]: CHANGED_V4 },
      { [COPY]: V3, [COPY_V4]: CHANGED_V4 },
      { [CURRENT_FILE]: CHANGED_V4, [PREVIOUS_FILE]: V3 },
    ],
    [
      'asıl dosya sürüm 1',
      { [CURRENT_FILE]: v1, [NEW_FILE]: V3 },
      { [`defter.s1-${TIME}.json`]: v1, [COPY]: V3 },
      { [CURRENT_FILE]: SAME_V4, [PREVIOUS_FILE]: V3 },
    ],
  ];
  for (const [name, files, copies, rest] of completed) {
    it(`${name}: kopyalar birebir, defter yeni dosyanınkidir, sonraki açılış kopya yazmaz`, async () => {
      const memory = createMemoryAdapter(files);
      const controller = await openAndSettle(memory);
      expect(controller.getState()).toMatchObject({ notice: 'from-new', saveState: 'idle' });
      expect(controller.getState().journal).toStrictEqual(parseJournalFile(files[NEW_FILE]).journal);
      const expected = { ...copies, ...rest };
      expect(filesOf(memory)).toEqual(expected);
      expect((await openAndSettle(memory)).getState().notice).toBeNull();
      expect(filesOf(memory)).toEqual(expected);
    });
  }

  const kept: [name: string, files: Record<string, string>, copies: Record<string, string>][] = [
    ['sürüm 2, farklı', { [CURRENT_FILE]: V3, [NEW_FILE]: v2 }, { [COPY]: V3, [`defter.s2-${TIME}.json`]: v2 }],
    ['aynı içerik, sürüm 4 (ilk kayıt yarıda kesilmiş)', { [CURRENT_FILE]: V3, [NEW_FILE]: SAME_V4 }, { [COPY]: V3 }],
    ['aynı içerik, başka girinti', { [CURRENT_FILE]: V3, [NEW_FILE]: JSON.stringify(JSON.parse(V3)) }, { [COPY]: V3 }],
    ['yarım yazılmış', { [CURRENT_FILE]: V3, [NEW_FILE]: SAME_V4.slice(0, 200) }, { [COPY]: V3 }],
    ['boş', { [CURRENT_FILE]: V3, [NEW_FILE]: '' }, { [COPY]: V3 }],
  ];
  for (const [name, files, copies] of kept) {
    it(`${name}: kopyalar birebir, defter asıl dosyanınkidir, sonraki açılış kopya yazmaz`, async () => {
      const memory = createMemoryAdapter(files);
      const controller = await openAndSettle(memory);
      const { journal } = parseJournalFile(files[CURRENT_FILE]);
      expect(controller.getState()).toMatchObject({ notice: null, saveState: 'idle' });
      expect(controller.getState().journal).toStrictEqual(journal);
      const expected = { ...copies, [CURRENT_FILE]: serializeJournal(journal), [PREVIOUS_FILE]: files[CURRENT_FILE] };
      expect(filesOf(memory)).toEqual(expected);
      await openAndSettle(memory);
      expect(filesOf(memory)).toEqual(expected);
    });
  }

  const failures: [string, (memory: Memory) => FileAdapter][] = [
    ['metni okunamıyor', (memory) => ({
      ...memory,
      async readText(name) {
        if (name === NEW_FILE) throw new Error('okunamadı');
        return memory.readText(name);
      },
    })],
    ['varlığı okunamıyor', (memory) => ({
      ...memory,
      async exists(name) {
        if (name === NEW_FILE) throw new Error('erişilemedi');
        return memory.exists(name);
      },
    })],
  ];
  for (const [name, failing] of failures) {
    it(`${name}: defter görünür, hiçbir dosya (kopya bile) yazılmaz, kaydetme kapalıdır`, async () => {
      const files = { [CURRENT_FILE]: V3, [NEW_FILE]: OTHER_V3, [PREVIOUS_FILE]: v2 };
      const memory = createMemoryAdapter(files);
      await expectBlocked(await openAndSettle(failing(memory)));
      expect(filesOf(memory)).toEqual(files);
      // Sorun geçince sonraki açılış tamamlanır.
      expect((await openAndSettle(memory)).getState()).toMatchObject({ notice: 'from-new', saveState: 'idle' });
      expect(memory.files.get(SECOND_COPY)).toBe(OTHER_V3);
      expect(memory.files.get(CURRENT_FILE)).toBe(asCurrentVersion(OTHER_V3));
    });
  }

  it('ikinci kopya yazılamazsa asıl ve yeni dosya değişmez, kaydetme kapalıdır', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: V3, [NEW_FILE]: CHANGED_V4 });
    const controller = await openAndSettle({
      ...memory,
      async writeText(name, text) {
        if (name === COPY_V4) throw new Error('disk dolu');
        await memory.writeText(name, text);
      },
    });
    await expectBlocked(controller, parseJournalFile(CHANGED_V4).journal);
    expect(controller.getState().journal).not.toStrictEqual(MIGRATED);
    expect(filesOf(memory)).toEqual({ [CURRENT_FILE]: V3, [NEW_FILE]: CHANGED_V4, [COPY]: V3 });
  });

  it('asıl dosya yeni biçimdeyse daha eski biçimli farklı yeni dosya yeğlenmez, kopya da yazılmaz', async () => {
    const files = { [CURRENT_FILE]: SAME_V4, [NEW_FILE]: OTHER_V3 };
    const memory = createMemoryAdapter(files);
    const controller = await openAndSettle(memory);
    expect(controller.getState()).toMatchObject({ notice: null, saveState: 'idle' });
    expect(controller.getState().journal).toStrictEqual(MIGRATED);
    expect(filesOf(memory)).toEqual(files);
  });

  it('asıl dosya yeni biçimdeyken yeni dosya okunamazsa yükleme başarısız olur, hiçbir dosya değişmez', async () => {
    const files = { [CURRENT_FILE]: SAME_V4, [NEW_FILE]: OTHER_V3 };
    for (const [, failing] of failures) {
      const memory = createMemoryAdapter(files);
      const controller = await openAndSettle(failing(memory));
      expect(controller.getState()).toMatchObject({ notice: 'load-failed', journal: EMPTY_JOURNAL });
      expect(filesOf(memory)).toEqual(files);
    }
  });
});

describe('kopya yazılamazsa ya da farklıysa', () => {
  const isCopy = (name: string) => name.startsWith('defter.s3-');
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
        const memory = createMemoryAdapter({ [source]: V3 });
        await expectBlocked(await openAndSettle(failing(memory)));
        memory.files.delete(COPY);
        expect(filesOf(memory)).toEqual({ [source]: V3 });
      });
    }
  }
});

describe('geçiş yarıda kesilirse', () => {
  const starts: [name: string, files: Record<string, string>, latest: string][] = [
    [CURRENT_FILE, { [CURRENT_FILE]: V3 }, V3],
    [NEW_FILE, { [NEW_FILE]: V3 }, V3],
    [PREVIOUS_FILE, { [PREVIOUS_FILE]: V3 }, V3],
    [`${CURRENT_FILE} ve farklı ${NEW_FILE}`, { [CURRENT_FILE]: V3, [NEW_FILE]: CHANGED_V4, [PREVIOUS_FILE]: OTHER_V3 }, CHANGED_V4],
    [`${CURRENT_FILE} ve farklı eski biçimli ${NEW_FILE}`, { [CURRENT_FILE]: V3, [NEW_FILE]: OTHER_V3 }, OTHER_V3],
  ];
  for (const [name, files, latest] of starts) {
    for (const partialWrite of [false, true]) {
      it(`${name}, ${partialWrite ? 'yarım yazma' : 'hata'}: hangi değiştiren işlemden sonra kesilirse kesilsin defter tam açılır`, async () => {
        let interrupted = 0;
        for (let failAt = 0; ; failAt += 1) {
          const memory = createMemoryAdapter(files);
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
            writeText: (file, text) =>
              step(
                () => memory.writeText(file, text),
                () => memory.writeText(file, text.slice(0, Math.floor(text.length / 2))),
              ),
            rename: (from, to) => step(() => memory.rename(from, to)),
            remove: (file) => step(() => memory.remove(file)),
          });
          if (count <= failAt) {
            break;
          }
          interrupted += 1;
          const reopened = await openAndSettle(memory);
          expect(reopened.getState().journal, `işlem ${failAt + 1}`).toStrictEqual(parseJournalFile(latest).journal);
          expect(memory.files.get(CURRENT_FILE)).toBe(serializeJournal(parseJournalFile(latest).journal));
          // Açılıştaki her geçerli içerik bir kopyada durur.
          const copies = [...memory.files].filter(([file]) => /^defter\.s\d-/.test(file)).map(([, text]) => text);
          expect(copies).toContain(V3);
          if (files[NEW_FILE] !== undefined && files[NEW_FILE] !== V3) {
            expect(copies).toContain(files[NEW_FILE]);
          }
        }
        expect(interrupted).toBeGreaterThanOrEqual(3);
      });
    }
  }
});
