// Birden çok kendi yerini tek değişiklikte ekleme ve silme: ya hepsi ya hiçbiri; silme, tek tek silmekle aynı defteri verir.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createJournalController, readyState, type JournalController } from './controller';
import {
  EMPTY_JOURNAL,
  MAX_OWN_PLACES,
  createOwn,
  createOwnMany,
  deleteOwn,
  deleteOwnMany,
  isSameOwn,
  newId,
  parseJournalFile,
  serializeJournal,
  updateOwn,
  type Journal,
  type OwnEntry,
  type OwnPlace,
} from './model';
import { SAMPLE_JOURNAL } from './sampleJournal.testHelper';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from './storage';

const HARPUT = 'yer:23-harput-kalesi';
const reread = (journal: Journal) => parseJournalFile(serializeJournal(journal)).journal;
const info = (name: string, patch: Partial<OwnPlace> = {}): OwnPlace => ({ name, province: 23, district: 'Sivrice', lat: 38.5, lon: 39.25, ...patch });
const entries = (count: number, from = 0): OwnEntry[] =>
  Array.from({ length: count }, (_, index) => ({ key: `yer:kmja3k${100 + from + index}`, info: info(`Yer ${from + index}`) }));
const withOwnCount = (count: number) => createOwnMany(EMPTY_JOURNAL, entries(count));

describe('toplu ekleme', () => {
  it('hepsi yazılır; tek tek eklemekle aynı defterdir ve katı okuyucudan geçer', () => {
    const added: OwnEntry[] = [...entries(3), { key: 'mekan:kmja3kb12', info: info('Fırın', { kind: 'kale' }) }];
    const next = createOwnMany(SAMPLE_JOURNAL, added);
    expect(next).toStrictEqual(added.reduce((journal, { key, info: place }) => createOwn(journal, key, place), SAMPLE_JOURNAL));
    expect(Object.keys(next.own ?? {})).toEqual([...Object.keys(SAMPLE_JOURNAL.own ?? {}), ...added.map(({ key }) => key)]);
    // Mekânda tür yazılmaz.
    expect(next.own?.['mekan:kmja3kb12']).toStrictEqual(info('Fırın'));
    expect(reread(next)).toEqual(next);
  });

  it('var olan kendi yerleri aynı nesne kalır, defterin öteki alanları değişmez', () => {
    const before = createOwn(SAMPLE_JOURNAL, 'yer:kmja3kb12', info('Bağ'));
    const next = createOwnMany(before, entries(2));
    for (const [key, place] of Object.entries(before.own ?? {})) {
      expect(next.own?.[key]).toBe(place);
    }
    for (const field of ['trips', 'lists', 'rankings', 'closed', 'entries', 'goals', 'stamp'] as const) {
      expect(next[field], field).toBe(before[field]);
    }
  });

  it('tek bir öğe bile geçersizse, anahtarı bozuksa, varsa ya da yineleniyorsa hiçbiri yazılmaz', () => {
    const journal = createOwn(EMPTY_JOURNAL, 'yer:kmja3kb12', info('Bağ'));
    const bad: Record<string, OwnEntry> = {
      'boş ad': { key: 'yer:kmja3kb13', info: info('  ') },
      'geçersiz il': { key: 'yer:kmja3kb13', info: info('Yer', { province: 82 }) },
      'Türkiye dışı': { key: 'yer:kmja3kb13', info: info('Yer', { lat: 34.9 }) },
      'altı ondalık': { key: 'yer:kmja3kb13', info: info('Yer', { lat: 38.123456 }) },
      'atlas anahtarı': { key: HARPUT, info: info('Yer') },
      'lezzet anahtarı': { key: 'lezzet:kmja3kb13', info: info('Yer') },
      'nesne alanı': { key: '__proto__', info: info('Yer') },
      'var olan anahtar': { key: 'yer:kmja3kb12', info: info('Yer') },
      'yinelenen anahtar': { key: 'yer:kmja3k100', info: info('Yer') },
    };
    for (const [name, entry] of Object.entries(bad)) {
      expect(createOwnMany(journal, [...entries(2), entry]), name).toBe(journal);
      expect(createOwnMany(journal, [entry, ...entries(2)]), name).toBe(journal);
    }
    expect(createOwnMany(journal, [])).toBe(journal);
  });

  it('500 sınırına kadar ekler, bir fazlasında hiçbirini eklemez', () => {
    const journal = withOwnCount(490);
    const full = createOwnMany(journal, entries(10, 490));
    expect(Object.keys(full.own ?? {})).toHaveLength(MAX_OWN_PLACES);
    expect(reread(full)).toStrictEqual(full);
    expect(createOwnMany(journal, entries(11, 490))).toBe(journal);
    expect(createOwnMany(full, entries(1, 500))).toBe(full);
    expect(createOwnMany(EMPTY_JOURNAL, entries(501))).toBe(EMPTY_JOURNAL);
  });
});

describe('toplu silme', () => {
  const [A, B, C] = ['yer:kmja3k100', 'yer:kmja3k101', 'mekan:kmja3k102'];
  const own = { [A]: info('A'), [B]: info('B'), [C]: info('C') };
  // Üçü her bölümde karışık geçer; bazı bölümlerde yalnızca silinenler vardır.
  const used: Journal = {
    ...EMPTY_JOURNAL,
    trips: {
      gmja3k2x1: { name: 'Karışık', route: { stops: [A, HARPUT, C], start: 'first' } },
      gmja3k2x2: { name: 'Yalnız', route: { stops: [B, A], manual: true } },
      gmja3k2x3: { name: 'Öteki', route: { stops: [HARPUT] } },
    },
    lists: {
      lmja3k9z0: { name: 'Karışık', color: 'teal', items: [HARPUT, A, C] },
      lmja3k9z1: { name: 'Yalnız', color: 'navy', items: [A, B] },
    },
    own,
    rankings: { 'yer:diger': [B, A], 'yer:kale': [HARPUT], 'liste:lmja3k9z0': [C, HARPUT, A] },
    closed: [C, HARPUT, A],
    entries: { [A]: { visits: [{}] }, [B]: { wish: '2026-09-05' }, [HARPUT]: { visits: [{}] } },
  };

  it('tek tek silmekle aynı defteri verir, hangi yerler hangi sırayla silinirse silinsin', () => {
    for (const keys of [[], [A], [B], [C], [A, B], [B, A], [A, C], [C, B], [A, B, C], [C, B, A]]) {
      const next = deleteOwnMany(used, keys);
      expect(next, keys.join()).toStrictEqual(keys.reduce(deleteOwn, used));
      expect(serializeJournal(next)).toBe(serializeJournal(keys.reduce(deleteOwn, used)));
      expect(serializeJournal(reread(next)), keys.join()).toBe(serializeJournal(next));
      for (const key of keys) {
        expect(serializeJournal(next)).not.toContain(key);
      }
    }
  });

  it('var olmayan, yinelenen ve kendi yerin olmayan anahtar sonucu değiştirmez; silinecek yoksa defter aynen döner', () => {
    expect(deleteOwnMany(used, ['yer:kmja3k999', A, A, HARPUT, 'constructor'])).toStrictEqual(deleteOwn(used, A));
    expect(deleteOwnMany(used, ['yer:kmja3k999', HARPUT, 'constructor'])).toBe(used);
    expect(deleteOwnMany(used, [])).toBe(used);
    expect(deleteOwnMany(EMPTY_JOURNAL, [A])).toBe(EMPTY_JOURNAL);
  });

  it('silinenlerin geçmediği bölümler aynı nesne kalır', () => {
    const journal = createOwnMany(used, entries(3, 900));
    const next = deleteOwnMany(journal, entries(3, 900).map(({ key }) => key));
    for (const field of ['trips', 'lists', 'rankings', 'closed', 'entries'] as const) {
      expect(next[field], field).toBe(used[field]);
    }
    expect(next).toStrictEqual(used);
  });

  it('ekle ve geri al sonrası defter metni başlangıçtakiyle aynıdır', () => {
    for (const journal of [EMPTY_JOURNAL, SAMPLE_JOURNAL, used]) {
      const added = entries(40, 500);
      const next = deleteOwnMany(createOwnMany(journal, added), added.map(({ key }) => key));
      expect(serializeJournal(next)).toBe(serializeJournal(journal));
    }
  });
});

describe('bilginin aynı kalıp kalmadığı', () => {
  it('kaydedilirken atılan boşluk, varsayılan tür ve boş alan değişiklik sayılmaz; her alanın değişmesi sayılır', () => {
    const key = 'yer:kmja3kb12';
    const given = { ...info(' Bağ '), kind: 'diger' as const, note: '' };
    const journal = createOwn(EMPTY_JOURNAL, key, given);
    expect(isSameOwn(journal, key, given)).toBe(true);
    expect(isSameOwn(updateOwn(updateOwn(journal, key, info('X')), key, given), key, given)).toBe(true);
    const changes: Partial<OwnPlace>[] = [{ name: 'Bağ evi' }, { province: 44 }, { district: undefined }, { kind: 'doga' }, { lat: 38.6 }, { note: 'Not' }];
    for (const change of changes) {
      expect(isSameOwn(updateOwn(journal, key, { ...given, ...change }), key, given), JSON.stringify(change)).toBe(false);
    }
    expect(isSameOwn(journal, 'mekan:kmja3kb12', given)).toBe(false);
    expect(isSameOwn(EMPTY_JOURNAL, key, given)).toBe(false);
  });
});

describe('denetleyici', () => {
  const START = new Date(2026, 11, 23, 12).getTime();
  const controllers: JournalController[] = [];
  afterEach(() => {
    for (const controller of controllers.splice(0)) {
      controller.dispose();
    }
  });

  function open(journal: Journal = EMPTY_JOURNAL, now: () => number = () => START) {
    const memory = createMemoryAdapter();
    const storage = createJournalStorage(memory);
    const save = vi.spyOn(storage, 'save');
    const controller = createJournalController({ storage, now: () => new Date(now()), initialState: readyState(journal) });
    controllers.push(controller);
    return { controller, save, onDisk: () => parseJournalFile(memory.files.get(CURRENT_FILE) ?? '').journal };
  }
  const infos = (count: number) => Array.from({ length: count }, (_, index) => info(`Yer ${index}`));

  it('üretilen anahtarları verilen sırayla döndürür; defter bir kez değişir ve bir kez yazılır', async () => {
    const { controller, save, onDisk } = open(SAMPLE_JOURNAL);
    const journals = new Set<Journal>();
    controller.subscribe(() => journals.add(controller.getState().journal));
    const keys = controller.createOwnMany('yer', infos(9)) as string[];
    expect(keys).toHaveLength(9);
    const { own } = controller.getState().journal;
    expect(keys.map((key) => own?.[key]?.name)).toEqual(infos(9).map(({ name }) => name));
    await controller.flush();
    expect(journals.size).toBe(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(onDisk()).toEqual(controller.getState().journal);

    save.mockClear();
    controller.deleteOwnMany(keys);
    await controller.flush();
    expect(journals.size).toBe(2);
    expect(save).toHaveBeenCalledTimes(1);
    expect(serializeJournal(onDisk())).toBe(serializeJournal(SAMPLE_JOURNAL));
  });

  it('mekân olarak da ekler; bekleyen geri alı siler', () => {
    const { controller } = open();
    controller.addVisit('yer', 'a');
    expect(controller.getState().undoable).not.toBeNull();
    const [key] = controller.createOwnMany('mekan', infos(1)) as string[];
    expect(key).toMatch(/^mekan:k[0-9a-z]+$/);
    expect(controller.getState().undoable).toBeNull();
  });

  it('anahtarlar benzersizdir: aynı anda, var olan, bu açılışta silinmiş ve sonradan elle eklenen kimliklerle', () => {
    let time = START;
    // Dosyada, bu andan hemen sonrasının kimliğini taşıyan yerler durur (telefonun saati geri alınmış).
    const taken = [3, 4, 8].map((step) => `yer:${newId(EMPTY_JOURNAL, 'k', START + step)}`);
    const { controller } = open(createOwnMany(EMPTY_JOURNAL, taken.map((key) => ({ key, info: info('Eski') }))), () => time);
    const first = controller.createOwnMany('yer', infos(6)) as string[];
    controller.deleteOwnMany(first);
    const second = controller.createOwnMany('mekan', infos(6)) as string[];
    const byHand = controller.createOwn('yer', info('Elle')) as string;
    controller.deleteOwn('yer', byHand);
    time -= 3_600_000;
    const third = controller.createOwnMany('yer', infos(6)) as string[];
    const ids = [...taken, ...first, ...second, `yer:${byHand}`, ...third].map((key) => key.slice(key.indexOf(':') + 1));
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.keys(controller.getState().journal.own ?? {}).sort()).toEqual([...taken, ...second, ...third].sort());
    for (const key of taken) {
      expect(controller.getState().journal.own?.[key]?.name).toBe('Eski');
    }
  });

  it('eklenemeyince anahtar dönmez, defter değişmez, bir şey yazılmaz ve kimlik harcanmaz', () => {
    const { controller, save } = open(withOwnCount(495));
    const before = controller.getState();
    expect(controller.createOwnMany('yer', infos(6))).toBeUndefined();
    expect(controller.createOwnMany('yer', [...infos(1), info('')])).toBeUndefined();
    expect(controller.createOwnMany('yer', [])).toBeUndefined();
    controller.deleteOwnMany(['yer:kmja3k999']);
    expect(controller.getState()).toBe(before);
    expect(save).not.toHaveBeenCalled();
    expect(controller.createOwnMany('yer', infos(5))?.[0]).toBe(`yer:${newId(EMPTY_JOURNAL, 'k', START)}`);
  });

  it('defter yüklenirken yok sayılır', () => {
    const memory = createMemoryAdapter();
    const controller = createJournalController({ storage: createJournalStorage(memory) });
    controllers.push(controller);
    expect(controller.createOwnMany('yer', infos(1))).toBeUndefined();
    controller.deleteOwnMany(['yer:kmja3k100']);
    expect(controller.getState().journal).toBe(EMPTY_JOURNAL);
    expect(memory.files.size).toBe(0);
  });
});
