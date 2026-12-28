// Saklanan kopyalar: ad kalıbı, depodaki listeleme/okuma/silme ve üç bağdaştırıcının listelemesi.
import { describe, expect, it, vi } from 'vitest';
import { shadowAdapter } from '../backup/rescue';
import { createFakeFilesystem, type FakeFilesystem } from '../share/fakeFilesystem.testHelper';
import { createCapacitorAdapter } from './capacitorStorage';
import { corruptFileName, keptCopyFileName, olderCopyFileName, parseCopyName } from './copies';
import { EMPTY_JOURNAL, addVisit, serializeJournal, type JournalSourceVersion } from './model';
import { CURRENT_FILE, NEW_FILE, PREVIOUS_FILE, createJournalStorage, createMemoryAdapter } from './storage';

const current = vi.hoisted(() => ({ fake: null as unknown as FakeFilesystem }));

vi.mock('@capacitor/filesystem', async (importOriginal) => {
  const { asPlugin } = await import('../share/fakeFilesystem.testHelper');
  return { ...(await importOriginal<typeof import('@capacitor/filesystem')>()), Filesystem: asPlugin(() => current.fake.plugin) };
});

const TIME = new Date(2026, 11, 14, 9, 30).getTime();
const TEXT = serializeJournal(addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01'));
const OTHERS = [CURRENT_FILE, NEW_FILE, PREVIOUS_FILE, 'ayarlar.json', 'ayarlar.onceki.json'];

describe('kopya adı', () => {
  it('üç kurucuyla, ek numarasıyla da, gidiş-dönüş', () => {
    for (const attempt of [0, 1, 2, 11, 99]) {
      expect(parseCopyName(keptCopyFileName(TIME, attempt))).toEqual({ kind: 'kept', time: TIME, attempt });
      expect(parseCopyName(corruptFileName(TIME, attempt))).toEqual({ kind: 'corrupt', time: TIME, attempt });
      for (const version of [1, 2, 3, 4] as JournalSourceVersion[]) {
        expect(parseCopyName(olderCopyFileName(version, TIME, attempt))).toEqual({ kind: 'older', time: TIME, attempt, version });
      }
    }
  });

  it.each([
    ...OTHERS,
    'widget',
    'widget/onceki-kayit-1.json',
    'onceki-kayit-abc.json',
    'defter.bozuk-1.json.tmp',
    '../onceki-kayit-1.json',
    ' onceki-kayit-1.json',
    'onceki-kayit-1.json ',
    'onceki-kayit-1.json\n',
    'x-onceki-kayit-1.json',
    'onceki-kayit-1-1.json',
    'onceki-kayit-1-0.json',
    'onceki-kayit-1-02.json',
    'onceki-kayit-01.json',
    'onceki-kayit--1.json',
    'onceki-kayit-99999999999999999999.json',
    'defter.s0-1.json',
    'defter.s9-1.json',
    'defter.s01-1.json',
    'defterXbozuk-1.json',
    'onceki-kayit-1.JSON',
  ])('kalıba uymayan ad: %j', (name) => {
    expect(parseCopyName(name)).toBeNull();
  });
});

const COPIES = [keptCopyFileName(TIME, 0), corruptFileName(TIME - 1000, 0), olderCopyFileName(3, TIME + 1000, 0)];

function seeded() {
  return createMemoryAdapter(Object.fromEntries([...OTHERS, 'onceki-kayit-abc.json', ...COPIES].map((name) => [name, TEXT])));
}

describe('depodaki kopyalar', () => {
  it('yalnız kopyaları, yeniden eskiye, boyutuyla verir; hiçbir dosyayı değiştirmez', async () => {
    const memory = seeded();
    const before = new Map(memory.files);
    const writes = [vi.spyOn(memory, 'writeText'), vi.spyOn(memory, 'rename'), vi.spyOn(memory, 'remove')];
    const copies = await createJournalStorage(memory).listCopies();
    expect(copies.map(({ name }) => name)).toEqual([COPIES[2], COPIES[0], COPIES[1]]);
    expect(copies.map(({ kind }) => kind)).toEqual(['older', 'kept', 'corrupt']);
    expect(copies[0].size).toBe(new TextEncoder().encode(TEXT).length);
    expect(memory.files).toEqual(before);
    for (const write of writes) {
      expect(write).not.toHaveBeenCalled();
    }
  });

  it('aynı andakiler ada göre kararlı sırada gelir', async () => {
    const names = [keptCopyFileName(TIME, 0), keptCopyFileName(TIME, 1), corruptFileName(TIME, 0)];
    const listed = async (order: string[]) =>
      (await createJournalStorage(createMemoryAdapter(Object.fromEntries(order.map((name) => [name, TEXT])))).listCopies()).map(
        ({ name }) => name,
      );
    expect(await listed(names)).toEqual([...names].sort());
    expect(await listed([...names].reverse())).toEqual([...names].sort());
  });

  it('silme yalnız seçilen dosyayı kaldırır', async () => {
    const memory = seeded();
    const rest = [...memory.files.keys()].filter((name) => name !== COPIES[0]);
    await createJournalStorage(memory).removeCopy(COPIES[0]);
    expect([...memory.files.keys()]).toEqual(rest);
  });

  it.each([...OTHERS, 'onceki-kayit-abc.json', '../onceki-kayit-1.json'])('%s okunamaz ve silinemez', async (name) => {
    const memory = seeded();
    const before = new Map(memory.files);
    const storage = createJournalStorage(memory);
    await expect(storage.readCopy(name)).rejects.toThrow('Kopya adı değil');
    await expect(storage.removeCopy(name)).rejects.toThrow('Kopya adı değil');
    expect(memory.files).toEqual(before);
  });

  it('uygulama kendiliğinden kopya silmez ve üzerine yazmaz: açılış, kaydetme ve yeni kopya', async () => {
    const memory = seeded();
    memory.files.set(CURRENT_FILE, 'bozuk');
    const storage = createJournalStorage(memory, () => new Date(TIME));
    const { journal } = await storage.load();
    await storage.save(journal);
    await storage.save(journal);
    await storage.keepCopy(journal);
    for (const name of COPIES) {
      expect(memory.files.get(name), name).toBe(TEXT);
    }
  });
});

describe('bağdaştırıcıların listelemesi', () => {
  it('bellek: alt klasördeki dosya girmez; boyut bayttır', async () => {
    const memory = createMemoryAdapter({ 'a.json': 'çğ', 'widget/b.json': 'x' });
    expect(await memory.listFiles()).toEqual([{ name: 'a.json', size: 4 }]);
  });

  it('telefon: yalnız defter klasörünün dosyaları; klasörler girmez', async () => {
    current.fake = createFakeFilesystem();
    current.fake.seedFile('DATA', CURRENT_FILE);
    current.fake.seedFile('DATA', COPIES[0]);
    current.fake.seedFile('DATA', 'widget/ozet.json');
    current.fake.seedFile('CACHE', corruptFileName(TIME, 0));
    const files = await createCapacitorAdapter().listFiles();
    expect(files.map(({ name }) => name).sort()).toEqual([CURRENT_FILE, COPIES[0]].sort());
    expect(files.find(({ name }) => name === CURRENT_FILE)?.size).toBe(CURRENT_FILE.length);
    expect(current.fake.calls.map(({ method }) => method)).toEqual(['readdir']);
  });

  it('gölge: yazma, taşıma ve silme listede görünür, gerçek dosyalar değişmez', async () => {
    const real = createMemoryAdapter({ a: '1', b: '22', c: '333' });
    const shadow = shadowAdapter(real);
    await shadow.writeText('d', 'ç');
    await shadow.rename('a', 'e');
    await shadow.remove('b');
    const files = await shadow.listFiles();
    expect(files.sort((x, y) => (x.name < y.name ? -1 : 1))).toEqual([
      { name: 'c', size: 3 },
      { name: 'd', size: 2 },
      { name: 'e', size: 1 },
    ]);
    expect([...real.files.keys()]).toEqual(['a', 'b', 'c']);
  });
});
