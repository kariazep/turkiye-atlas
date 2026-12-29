// Yedekten geri yükleme (F1-08): onaysız hiçbir şey değişmez; onayda önce o anki defterin kopyası yazılır,
// sonra defter değişir ve olağan yolla kaydedilir; kopya yazılamazsa defter değişmez.
import { afterEach, describe, expect, it } from 'vitest';
import { backupText, readBackupFile } from '../backup/backup';
import { JournalReplaceError, createJournalController, type JournalController } from './controller';
import { EMPTY_JOURNAL, addVisit, parseJournalFile, serializeJournal, updateVisit, type Journal } from './model';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter, keptCopyFileName, type FileAdapter } from './storage';

const NOW = () => new Date(2026, 11, 14, 9, 30);
const TODAY = '2026-12-14';
const TIME = NOW().getTime();

const current: Journal = updateVisit(
  addVisit(addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01'), 'lezzet', '23-harput-koftesi', '2026-10-05'),
  'yer',
  '23-harput-kalesi',
  0,
  { note: 'şimdiki not' },
  TODAY,
);

const fromBackup: Journal = updateVisit(
  ['23-a', '23-b', '23-c'].reduce((j, id, i) => addVisit(j, 'mekan', id, `2026-0${i + 1}-01`), EMPTY_JOURNAL),
  'mekan',
  '23-b',
  0,
  { note: 'yedekteki not' },
  TODAY,
);

const controllers: JournalController[] = [];
afterEach(() => {
  for (const controller of controllers.splice(0)) {
    controller.dispose();
  }
});

async function openWith(adapter: FileAdapter): Promise<JournalController> {
  const controller = createJournalController({ storage: createJournalStorage(adapter, NOW), now: NOW });
  controllers.push(controller);
  await controller.load();
  return controller;
}

function seeded() {
  return createMemoryAdapter({ [CURRENT_FILE]: serializeJournal(current) });
}

function snapshotFiles(memory: ReturnType<typeof createMemoryAdapter>) {
  return new Map(memory.files);
}

describe('onaysız hiçbir şey değişmez', () => {
  it('dosya okunup doğrulanır ama defter ve dosyalar aynen kalır', async () => {
    const memory = seeded();
    const controller = await openWith(memory);
    const before = controller.getState();
    const files = snapshotFiles(memory);
    const text = backupText(fromBackup);
    const result = await readBackupFile({ size: text.length, text: async () => text }, TODAY);
    expect(result.ok).toBe(true);
    // Kullanıcı onay panelinde "Vazgeç" der: replaceJournal hiç çağrılmaz.
    expect(controller.getState()).toBe(before);
    expect(controller.getState().journal).toEqual(current);
    expect(memory.files).toEqual(files);
  });

  it('bozuk dosya: hata döner, defter ve dosyalar aynen kalır', async () => {
    const memory = seeded();
    const controller = await openWith(memory);
    const files = snapshotFiles(memory);
    const result = await readBackupFile({ size: 5, text: async () => '{bozuk' }, TODAY);
    expect(result).toEqual({ ok: false, error: 'not-json' });
    expect(controller.getState().journal).toEqual(current);
    expect(memory.files).toEqual(files);
  });
});

describe('onayda', () => {
  it('önce şimdiki defter ayrı kopyaya yazılır, sonra defter yedekle değişir ve dosyaya yazılır', async () => {
    const memory = seeded();
    const controller = await openWith(memory);
    const outcome = await controller.replaceJournal(fromBackup);
    expect(outcome).toBe('saved');
    expect(controller.getState().journal).toEqual(fromBackup);
    expect(controller.getState().saveState).toBe('idle');
    const copyName = keptCopyFileName(TIME, 0);
    expect(copyName).toBe(`onceki-kayit-${TIME}.json`);
    expect(memory.files.get(copyName)).toBe(serializeJournal(current));
    expect(parseJournalFile(memory.files.get(CURRENT_FILE) ?? '').journal).toEqual(fromBackup);
    // Yeniden açılışta yedekteki defter gelir.
    const reopened = await openWith(memory);
    expect(reopened.getState().journal).toEqual(fromBackup);
  });

  it('bekleyen not önce yazılır; kopya onu da taşır', async () => {
    const memory = seeded();
    const controller = await openWith(memory);
    controller.updateVisit('lezzet', '23-harput-koftesi', 0, { note: 'henüz yazılmadı' });
    await controller.replaceJournal(fromBackup);
    const copy = parseJournalFile(memory.files.get(keptCopyFileName(TIME, 0)) ?? '').journal;
    expect(copy.entries['lezzet:23-harput-koftesi'].visits?.[0].note).toBe('henüz yazılmadı');
  });

  // Kopya yazılırken (geri yükleme onaylandı, defter henüz değişmedi) araya giren değişiklik.
  it.each([
    ['ziyaret', (controller: JournalController) => void controller.addVisit('yer', '23-buzluk-magarasi')],
    ['henüz yazılmamış not', (controller: JournalController) => controller.updateVisit('lezzet', '23-harput-koftesi', 0, { note: 'araya giren' })],
  ])('kopya yazılırken giren değişiklik (%s) kaybolmaz: son alınan kopya onu da taşır', async (_name, edit) => {
    const memory = seeded();
    let during: (() => void) | undefined;
    const controller = await openWith({
      ...memory,
      async writeText(name, text) {
        if (name.startsWith('onceki-kayit-')) {
          during?.();
          during = undefined;
        }
        await memory.writeText(name, text);
      },
    });
    let edited: Journal | undefined;
    during = () => {
      edit(controller);
      edited = controller.getState().journal;
    };
    expect(await controller.replaceJournal(fromBackup)).toBe('saved');
    expect(edited).not.toEqual(current);
    expect(memory.files.get(keptCopyFileName(TIME, 1))).toBe(serializeJournal(edited as Journal));
    // İlk kopya silinmez; geri yüklenen defter bellekte de dosyada da yedektekidir.
    expect(memory.files.get(keptCopyFileName(TIME, 0))).toBe(serializeJournal(current));
    expect(controller.getState().journal).toEqual(fromBackup);
    expect(parseJournalFile(memory.files.get(CURRENT_FILE) ?? '').journal).toEqual(fromBackup);
  });

  it('aynı anda alınan kopyalar birbirinin üzerine yazılmaz', async () => {
    const memory = seeded();
    const controller = await openWith(memory);
    await controller.replaceJournal(fromBackup);
    await controller.replaceJournal(current);
    expect(memory.files.get(keptCopyFileName(TIME, 0))).toBe(serializeJournal(current));
    expect(memory.files.get(keptCopyFileName(TIME, 1))).toBe(serializeJournal(fromBackup));
    expect(keptCopyFileName(TIME, 1)).toBe(`onceki-kayit-${TIME}-2.json`);
  });

  it('kopya yazılamazsa defter değişmez, dosyalar aynen kalır ve hata fırlar', async () => {
    const memory = seeded();
    const failing: FileAdapter = {
      ...memory,
      async writeText(name, text) {
        if (name.startsWith('onceki-kayit-')) {
          throw new Error('disk dolu');
        }
        await memory.writeText(name, text);
      },
    };
    const controller = await openWith(failing);
    const files = snapshotFiles(memory);
    const error = await controller.replaceJournal(fromBackup).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(JournalReplaceError);
    expect((error as JournalReplaceError).kind).toBe('copy-failed');
    expect(controller.getState().journal).toEqual(current);
    expect(memory.files).toEqual(files);
  });

  it('kopya geri okunduğunda farklıysa defter değişmez', async () => {
    const memory = seeded();
    const corrupting: FileAdapter = {
      ...memory,
      async writeText(name, text) {
        await memory.writeText(name, name.startsWith('onceki-kayit-') ? text.slice(0, 10) : text);
      },
    };
    const controller = await openWith(corrupting);
    await expect(controller.replaceJournal(fromBackup)).rejects.toMatchObject({ kind: 'copy-failed' });
    expect(controller.getState().journal).toEqual(current);
    expect(memory.files.get(CURRENT_FILE)).toBe(serializeJournal(current));
  });

  it('yeni defter yazılamazsa bellekte değişir, sonuç unsaved ve kaydetme hatası çubuğu görünür', async () => {
    const memory = seeded();
    const failing: FileAdapter = {
      ...memory,
      async writeText(name, text) {
        if (name === 'defter.yeni.json') {
          throw new Error('disk dolu');
        }
        await memory.writeText(name, text);
      },
    };
    const controller = await openWith(failing);
    expect(await controller.replaceJournal(fromBackup)).toBe('unsaved');
    expect(controller.getState().journal).toEqual(fromBackup);
    expect(controller.getState().saveState).toBe('error');
    // Eski kayıt dosyası ve kopyası yerinde.
    expect(memory.files.get(CURRENT_FILE)).toBe(serializeJournal(current));
    expect(memory.files.get(keptCopyFileName(TIME, 0))).toBe(serializeJournal(current));
  });

  it('kayıt dosyası okunamadığı için kaydetme kapalıysa geri yükleme yapılmaz', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: 'bozuk' });
    const failing: FileAdapter = {
      ...memory,
      rename: async () => {
        throw new Error('taşınamadı');
      },
    };
    const controller = await openWith(failing);
    expect(controller.getState().notice).toBe('load-failed');
    await expect(controller.replaceJournal(fromBackup)).rejects.toMatchObject({ kind: 'blocked' });
    expect(controller.getState().journal).toEqual(EMPTY_JOURNAL);
    expect(memory.files.get(CURRENT_FILE)).toBe('bozuk');
    expect([...memory.files.keys()]).toEqual([CURRENT_FILE]);
  });

  it('yüklenmeden geri yükleme yapılmaz', async () => {
    const memory = seeded();
    const controller = createJournalController({ storage: createJournalStorage(memory, NOW), now: NOW });
    controllers.push(controller);
    await expect(controller.replaceJournal(fromBackup)).rejects.toMatchObject({ kind: 'blocked' });
    expect(controller.getState().journal).toEqual(EMPTY_JOURNAL);
  });
});
