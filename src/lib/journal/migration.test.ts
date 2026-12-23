// Sürüm 1 dosyasıyla açılış: önce birebir kopya, sonra yeni biçimde kayıt. Hangi adımda kesilirse kesilsin
// hiçbir işaret kaybolmaz ve doğrulanmamış içerik okunabilir dosyanın üzerine yazılmaz.
import { afterEach, describe, expect, it } from 'vitest';
import { createJournalController, type JournalController } from './controller';
import { V1_FIXTURE_NAMES, v1FixtureText } from './fixtures.testHelper';
import { EMPTY_JOURNAL, parseJournalFile, serializeJournal } from './model';
import {
  CURRENT_FILE,
  NEW_FILE,
  PREVIOUS_FILE,
  createJournalStorage,
  createMemoryAdapter,
  olderCopyFileName,
  type FileAdapter,
} from './storage';

const NOW = () => new Date(2026, 11, 22, 16, 0);
const TIME = NOW().getTime();
const v1CopyFileName = (time: number, attempt: number) => olderCopyFileName(1, time, attempt);
const COPY = v1CopyFileName(TIME, 0);

const V1 = v1FixtureText('s1-uc-tur.json');
const OLDER_V1 = v1FixtureText('s1-tek-isaret.json');
const MIGRATED = parseJournalFile(V1).journal;

type Memory = ReturnType<typeof createMemoryAdapter>;

const controllers: JournalController[] = [];
afterEach(() => {
  for (const controller of controllers.splice(0)) {
    controller.dispose();
  }
});

function open(adapter: FileAdapter): JournalController {
  const controller = createJournalController({ storage: createJournalStorage(adapter, NOW), now: NOW });
  controllers.push(controller);
  return controller;
}

async function openAndSettle(adapter: FileAdapter): Promise<JournalController> {
  const controller = open(adapter);
  await controller.load();
  await controller.flush();
  return controller;
}

function copies(memory: Memory): string[] {
  return [...memory.files.keys()].filter((name) => name.startsWith('defter.s1-')).sort();
}

describe('sürüm 1 dosyasıyla açılış', () => {
  it('kopya adı mevcut adların yöntemiyle', () => {
    expect(COPY).toBe(`defter.s1-${TIME}.json`);
    expect(v1CopyFileName(TIME, 1)).toBe(`defter.s1-${TIME}-2.json`);
  });

  for (const name of V1_FIXTURE_NAMES) {
    it(`${name}: kopya özgün metinle aynı; ilk kayıttan sonra asıl dosya sürüm 3, önceki dosya sürüm 1`, async () => {
      const text = v1FixtureText(name);
      const memory = createMemoryAdapter({ [CURRENT_FILE]: text });
      const expected = parseJournalFile(text).journal;
      expect(await createJournalStorage(memory, NOW).load()).toStrictEqual({ journal: expected, migration: 'done' });
      expect(memory.files.get(COPY)).toBe(text);
      memory.files.delete(COPY);

      const controller = await openAndSettle(memory);
      expect(controller.getState()).toMatchObject({ status: 'ready', saveState: 'idle', notice: null });
      expect(controller.getState().journal).toStrictEqual(expected);
      expect(Object.fromEntries(memory.files)).toEqual({
        [COPY]: text,
        [CURRENT_FILE]: serializeJournal(expected),
        [PREVIOUS_FILE]: text,
      });
    });
  }

  it('kopya, dosyanın diskteki metnidir (yeniden yazılmış hâli değil)', async () => {
    const compact = JSON.stringify(JSON.parse(V1));
    const memory = createMemoryAdapter({ [CURRENT_FILE]: compact });
    await openAndSettle(memory);
    expect(memory.files.get(COPY)).toBe(compact);
    expect(memory.files.get(PREVIOUS_FILE)).toBe(compact);
  });

  it('yalnızca önceki dosya sürüm 1 iken de aynı sonuç', async () => {
    const memory = createMemoryAdapter({ [PREVIOUS_FILE]: V1 });
    const controller = await openAndSettle(memory);
    expect(controller.getState().notice).toBe('from-previous');
    expect(Object.fromEntries(memory.files)).toEqual({
      [COPY]: V1,
      [CURRENT_FILE]: serializeJournal(MIGRATED),
      [PREVIOUS_FILE]: V1,
    });
  });

  it('yalnızca yeni dosya sürüm 1 iken de aynı sonuç', async () => {
    const memory = createMemoryAdapter({ [NEW_FILE]: V1 });
    const controller = await openAndSettle(memory);
    expect(controller.getState().notice).toBe('from-new');
    expect(Object.fromEntries(memory.files)).toEqual({
      [COPY]: V1,
      [CURRENT_FILE]: serializeJournal(MIGRATED),
      [PREVIOUS_FILE]: V1,
    });
  });

  it('kopya doğrulanmadan dosya taşınmaz', async () => {
    const memory = createMemoryAdapter({ [NEW_FILE]: V1 });
    const log: string[] = [];
    const logging: FileAdapter = {
      ...memory,
      readText: (name) => (log.push(`oku ${name}`), memory.readText(name)),
      writeText: (name, text) => (log.push(`yaz ${name}`), memory.writeText(name, text)),
      rename: (from, to) => (log.push(`taşı ${from}>${to}`), memory.rename(from, to)),
    };
    await createJournalStorage(logging, NOW).load();
    expect(log).toEqual([`oku ${NEW_FILE}`, `yaz ${COPY}`, `oku ${COPY}`, `taşı ${NEW_FILE}>${CURRENT_FILE}`]);
  });

  it('bozuk asıl dosya önce kenara alınır, sonra sürüm 1 kopyasından geçilir', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: 'bozuk', [PREVIOUS_FILE]: V1 });
    const controller = await openAndSettle(memory);
    expect(controller.getState().journal).toStrictEqual(MIGRATED);
    expect(memory.files.get(`defter.bozuk-${TIME}.json`)).toBe('bozuk');
    expect(memory.files.get(COPY)).toBe(V1);
  });

  it('ikinci açılışta yeni kopya yazılmaz ve dosyalar değişmez', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: V1 });
    await openAndSettle(memory);
    const files = new Map(memory.files);
    expect(await createJournalStorage(memory, NOW).load()).toStrictEqual({ journal: MIGRATED });
    await openAndSettle(memory);
    expect(memory.files).toEqual(files);
  });

  it('kopya adı doluysa üzerine yazılmaz', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: V1, [COPY]: OLDER_V1 });
    await openAndSettle(memory);
    expect(memory.files.get(COPY)).toBe(OLDER_V1);
    expect(memory.files.get(v1CopyFileName(TIME, 1))).toBe(V1);
  });
});

describe('kopya yazılamazsa', () => {
  // Kopyayı bozan bağdaştırıcılar: yazma hatası, yarım yazıp hata, eksik yazma, geri okuma hatası, ad denetimi hatası.
  const isCopy = (name: string) => name.startsWith('defter.s1-');
  const failures: [string, (memory: Memory) => FileAdapter][] = [
    ['yazma hata verir', (memory) => ({
      ...memory,
      async writeText(name, text) {
        if (isCopy(name)) throw new Error('disk dolu');
        await memory.writeText(name, text);
      },
    })],
    ['yarım yazıp hata verir', (memory) => ({
      ...memory,
      async writeText(name, text) {
        await memory.writeText(name, isCopy(name) ? text.slice(0, 20) : text);
        if (isCopy(name)) throw new Error('disk dolu');
      },
    })],
    ['geri okunan metin farklıdır', (memory) => ({
      ...memory,
      async writeText(name, text) {
        await memory.writeText(name, isCopy(name) ? text.slice(0, -1) : text);
      },
    })],
    ['geri okuma hata verir', (memory) => ({
      ...memory,
      async readText(name) {
        if (isCopy(name)) throw new Error('okunamadı');
        return memory.readText(name);
      },
    })],
    ['ad denetimi hata verir', (memory) => ({
      ...memory,
      async exists(name) {
        if (isCopy(name)) throw new Error('erişilemedi');
        return memory.exists(name);
      },
    })],
  ];

  for (const [name, failing] of failures) {
    for (const source of [CURRENT_FILE, NEW_FILE, PREVIOUS_FILE]) {
      it(`${name} (${source}): defter görünür, var olan dosyalar değişmez, sonraki işlemler kaydedilmez`, async () => {
        const memory = createMemoryAdapter({ [source]: V1 });
        const controller = await openAndSettle(failing(memory));
        expect(controller.getState()).toMatchObject({ status: 'ready', notice: 'migration-blocked' });
        expect(controller.getState().journal).toStrictEqual(MIGRATED);

        controller.addVisit('yer', '23-baska');
        controller.updateVisit('yer', '23-baska', 0, { note: 'not' });
        await controller.flush();
        controller.retrySave();
        await controller.flush();
        expect(controller.getState().saveState).toBe('error');
        await expect(controller.replaceJournal(EMPTY_JOURNAL)).rejects.toMatchObject({ kind: 'blocked' });

        for (const copy of copies(memory)) {
          memory.files.delete(copy);
        }
        expect(Object.fromEntries(memory.files)).toEqual({ [source]: V1 });
      });
    }
  }

  it('yarım kopya silinmez; sorun geçince sonraki açılış başka ada yazar ve geçiş tamamlanır', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: V1 });
    await openAndSettle(failures[1][1](memory));
    expect(memory.files.get(COPY)).toBe(V1.slice(0, 20));
    const controller = await openAndSettle(memory);
    expect(controller.getState()).toMatchObject({ notice: null, saveState: 'idle' });
    expect(memory.files.get(COPY)).toBe(V1.slice(0, 20));
    expect(memory.files.get(v1CopyFileName(TIME, 1))).toBe(V1);
    expect(memory.files.get(CURRENT_FILE)).toBe(serializeJournal(MIGRATED));
  });
});

describe('var ama okunamayan dosya', () => {
  // İlk okuması hata veren, sonra okunabilen dosya (geçici sorun).
  function failsOnce(memory: Memory, name: string): FileAdapter {
    let failed = false;
    return {
      ...memory,
      async readText(asked) {
        if (asked === name && !failed) {
          failed = true;
          throw new Error('okunamadı');
        }
        return memory.readText(asked);
      },
    };
  }

  const cases: [string, Record<string, string>][] = [
    [CURRENT_FILE, { [CURRENT_FILE]: V1, [PREVIOUS_FILE]: OLDER_V1 }],
    // Son iki taşıma arasında kesilmiş kayıt: en son değişiklikler yalnızca yeni dosyadadır.
    [NEW_FILE, { [NEW_FILE]: V1, [PREVIOUS_FILE]: OLDER_V1 }],
    [PREVIOUS_FILE, { [PREVIOUS_FILE]: V1 }],
  ];

  for (const [name, files] of cases) {
    it(`${name}: yükleme başarısız olur, hiçbir dosya değişmez, sonraki işlemler kaydedilmez`, async () => {
      const memory = createMemoryAdapter(files);
      const controller = await openAndSettle(failsOnce(memory, name));
      expect(controller.getState()).toMatchObject({ status: 'ready', notice: 'load-failed', journal: EMPTY_JOURNAL });
      expect(Object.fromEntries(memory.files)).toEqual(files);

      controller.addVisit('yer', '23-baska');
      await controller.flush();
      controller.retrySave();
      await controller.flush();
      expect(controller.getState().saveState).toBe('error');
      await expect(controller.replaceJournal(EMPTY_JOURNAL)).rejects.toMatchObject({ kind: 'blocked' });
      expect(Object.fromEntries(memory.files)).toEqual(files);

      const reopened = await openAndSettle(memory);
      expect(reopened.getState().journal).toStrictEqual(MIGRATED);
    });
  }
});

describe('geçiş yarıda kesilirse', () => {
  for (const source of [CURRENT_FILE, NEW_FILE, PREVIOUS_FILE]) {
    for (const partialWrite of [false, true]) {
      it(`${source}, ${partialWrite ? 'yarım yazma' : 'hata'}: hangi değiştiren işlemden sonra kesilirse kesilsin defter tam açılır`, async () => {
        let interrupted = 0;
        for (let failAt = 0; ; failAt += 1) {
          const memory = createMemoryAdapter({ [source]: V1 });
          let count = 0;
          // failAt'inci değiştiren işlemden itibaren hiçbir işlem diske ulaşmaz (uygulama kapanmış gibi).
          const step = async (work: () => Promise<void>, partial?: () => Promise<void>) => {
            const index = count;
            count += 1;
            if (index < failAt) return work();
            if (index === failAt && partialWrite && partial) await partial();
            throw new Error('kesildi');
          };
          const dying: FileAdapter = {
            ...memory,
            writeText: (name, text) =>
              step(
                () => memory.writeText(name, text),
                () => memory.writeText(name, text.slice(0, Math.floor(text.length / 2))),
              ),
            rename: (from, to) => step(() => memory.rename(from, to)),
            remove: (name) => step(() => memory.remove(name)),
          };
          await openAndSettle(dying);
          if (count <= failAt) {
            break;
          }
          interrupted += 1;
          const reopened = await openAndSettle(memory);
          expect(reopened.getState().journal, `işlem ${failAt + 1}`).toStrictEqual(MIGRATED);
          expect(reopened.getState().saveState).toBe('idle');
          expect(memory.files.get(CURRENT_FILE)).toBe(serializeJournal(MIGRATED));
          expect(copies(memory).map((name) => memory.files.get(name))).toContain(V1);
        }
        expect(interrupted).toBeGreaterThanOrEqual(3);
      });
    }
  }

  it('yeni dosya asıl yapılamıyorsa üzerine yazılmaz; taşınabilince kayıt tamamlanır', async () => {
    const memory = createMemoryAdapter({ [NEW_FILE]: V1 });
    let blocked = true;
    const controller = await openAndSettle({
      ...memory,
      async rename(from, to) {
        if (blocked) throw new Error('taşınamadı');
        await memory.rename(from, to);
      },
    });
    expect(controller.getState().saveState).toBe('error');
    expect(memory.files.get(NEW_FILE)).toBe(V1);
    blocked = false;
    controller.retrySave();
    await controller.flush();
    expect(controller.getState().saveState).toBe('idle');
    expect(memory.files.get(CURRENT_FILE)).toBe(serializeJournal(MIGRATED));
    expect(memory.files.get(PREVIOUS_FILE)).toBe(V1);
  });
});
