// Kendi yerin: ekleme, düzenleme ve silme. Silinen yerden defterde iz kalmaz, boş alan kalmaz, başka hiçbir kayıt değişmez.
import { describe, expect, it } from 'vitest';
import { createJournalController, readyState, type JournalController } from './controller';
import {
  EMPTY_JOURNAL,
  MAX_OWN_PLACES,
  createOwn,
  deleteOwn,
  parseJournalFile,
  serializeJournal,
  updateOwn,
  type Journal,
  type OwnPlace,
} from './model';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from './storage';

const KEY = 'yer:kmja3kb12';
const VENUE_KEY = 'mekan:kmja3kb12';
const OTHER = 'yer:23-harput-kalesi';

const reread = (journal: Journal) => parseJournalFile(serializeJournal(journal)).journal;
const add = (info: OwnPlace, key = KEY, journal = EMPTY_JOURNAL) => createOwn(journal, key, info);

describe('ekleme', () => {
  it('yalnızca ad ve ille kaydedilir; boş alanlar ve varsayılan tür dosyaya yazılmaz', () => {
    const journal = add({ name: '  Dedemin bağı ', province: 23, district: '', kind: 'diger', note: '  \n' });
    expect(journal.own).toStrictEqual({ [KEY]: { name: 'Dedemin bağı', province: 23 } });
    expect(reread(journal)).toStrictEqual(journal);
  });

  it('bütün alanlar yazılır; mekânda tür yazılmaz', () => {
    const info: OwnPlace = { name: 'Bağ', province: 23, district: 'Sivrice', kind: 'doga', lat: 38.5, lon: 39.25, note: 'Not' };
    expect(add(info).own?.[KEY]).toStrictEqual(info);
    const { kind, ...rest } = info;
    expect(kind).toBe('doga');
    expect(add(info, VENUE_KEY).own?.[VENUE_KEY]).toStrictEqual(rest);
  });

  it('uzun ad ve not sınırda kesilir', () => {
    const place = add({ name: 'a'.repeat(90), province: 1, note: 'b'.repeat(600) }).own?.[KEY];
    expect([place?.name.length, place?.note?.length]).toEqual([80, 500]);
  });

  it('geçersiz bilgi, bozuk anahtar ya da kullanılmış kimlik defteri aynen döndürür', () => {
    const valid = { name: 'Bağ', province: 23 };
    const journal = add(valid);
    for (const info of [
      { ...valid, name: '  ' },
      { ...valid, province: 0 },
      { ...valid, province: 82 },
      { ...valid, lat: 38.5 },
      { ...valid, lat: 38.123456, lon: 39.25 },
      { ...valid, lat: 34.9, lon: 39.25 },
      { ...valid, lat: 38.5, lon: Number.NaN },
    ]) {
      expect(add(info), JSON.stringify(info)).toBe(EMPTY_JOURNAL);
      expect(updateOwn(journal, KEY, info), JSON.stringify(info)).toBe(journal);
    }
    for (const key of ['lezzet:kmja3kb12', 'yer:gmja3kb12', 'yer:23-harput-kalesi', 'kmja3kb12']) {
      expect(add(valid, key), key).toBe(EMPTY_JOURNAL);
    }
    expect(createOwn(journal, KEY, { name: 'Başka', province: 1 })).toBe(journal);
  });

  it('500 yerden sonra eklenmez', () => {
    const own = Object.fromEntries(Array.from({ length: MAX_OWN_PLACES }, (_, index) => [`yer:kmja3k${100 + index}`, { name: 'Yer', province: 23 }]));
    const full: Journal = { ...EMPTY_JOURNAL, own };
    expect(add({ name: 'Yeni', province: 23 }, KEY, full)).toBe(full);
    expect(reread(full)).toStrictEqual(full);
  });
});

describe('düzenleme', () => {
  it('bütün bilgi yeniden yazılır, verilmeyen alan silinir; anahtar, ziyaretler ve listeler durur', () => {
    const journal: Journal = {
      ...add({ name: 'Bağ', province: 23, district: 'Sivrice', lat: 38.5, lon: 39.25, note: 'Not' }),
      lists: { lmja3k9z0: { name: 'Liste', color: 'navy', items: [KEY] } },
      entries: { [KEY]: { visits: [{ date: '2026-09-05' }] } },
    };
    const next = updateOwn(journal, KEY, { name: 'Bahçe', province: 44, kind: 'park' });
    expect(next.own).toStrictEqual({ [KEY]: { name: 'Bahçe', province: 44, kind: 'park' } });
    expect(next.lists).toBe(journal.lists);
    expect(next.entries).toBe(journal.entries);
  });

  it('değişen bir şey yoksa ya da yer yoksa defter aynen döner', () => {
    const journal = add({ name: 'Bağ', province: 23 });
    expect(updateOwn(journal, KEY, { name: ' Bağ ', province: 23, kind: 'diger', note: '' })).toBe(journal);
    expect(updateOwn(journal, VENUE_KEY, { name: 'Bağ', province: 23 })).toBe(journal);
  });
});

describe('silme', () => {
  // Kendi yer her yerde başkalarıyla birlikte geçer; aynı kimlikli mekân ayrı bir kayıttır.
  const mixed: Journal = {
    ...EMPTY_JOURNAL,
    stamp: { places: 3, foods: 1 },
    goals: { 2026: { places: 5 } },
    trips: {
      gmja3k2x1: { name: 'Gezi', start: '2026-09-01', end: '2026-09-07', note: 'n', route: { stops: [KEY, OTHER, VENUE_KEY], start: 'first', manual: true } },
      gmja3k2x2: { name: 'Öteki', route: { stops: [OTHER] } },
    },
    lists: {
      lmja3k9z0: { name: 'Karışık', color: 'teal', items: [OTHER, KEY, VENUE_KEY] },
      lmja3k9z1: { name: 'Boş', color: 'navy' },
    },
    own: { [KEY]: { name: 'Bağ', province: 23 }, [VENUE_KEY]: { name: 'Fırın', province: 23 } },
    rankings: { 'yer:doga': [OTHER, KEY], 'liste:lmja3k9z0': [KEY, OTHER], 'yer:kale': [OTHER] },
    closed: [VENUE_KEY, OTHER, KEY],
    entries: { [KEY]: { visits: [{ date: '2026-09-05', rating: 5, trip: 'gmja3k2x1' }], again: true }, [OTHER]: { visits: [{}] }, [VENUE_KEY]: { wish: '2026-09-05' } },
  };

  it('yer; ziyaretlerinden, listelerden, sıralamalardan, rotalardan ve kapandı notlarından silinir; ötekiler durur', () => {
    const next = deleteOwn(mixed, KEY);
    expect(serializeJournal(next)).not.toContain(KEY);
    expect(next).toStrictEqual({
      ...mixed,
      trips: { ...mixed.trips, gmja3k2x1: { ...mixed.trips?.gmja3k2x1, route: { stops: [OTHER, VENUE_KEY], start: 'first', manual: true } } },
      lists: { ...mixed.lists, lmja3k9z0: { name: 'Karışık', color: 'teal', items: [OTHER, VENUE_KEY] } },
      own: { [VENUE_KEY]: { name: 'Fırın', province: 23 } },
      rankings: { 'yer:doga': [OTHER], 'liste:lmja3k9z0': [OTHER], 'yer:kale': [OTHER] },
      closed: [VENUE_KEY, OTHER],
      entries: { [OTHER]: mixed.entries[OTHER], [VENUE_KEY]: mixed.entries[VENUE_KEY] },
    });
    expect(reread(next)).toEqual({ ...next, closed: [...(next.closed ?? [])].sort() });
  });

  it('tek durağı, tek öğesi, sıralamanın tek kaydı, tek kapandı notu ve tek kendi yerken hiçbir boş alan kalmaz', () => {
    const only: Journal = {
      ...EMPTY_JOURNAL,
      trips: { gmja3k2x1: { name: 'Gezi', route: { stops: [KEY], manual: true } } },
      lists: { lmja3k9z0: { name: 'Liste', color: 'teal', items: [KEY] } },
      own: { [KEY]: { name: 'Bağ', province: 23 } },
      rankings: { 'yer:doga': [KEY], 'liste:lmja3k9z0': [KEY] },
      closed: [KEY],
      entries: { [KEY]: { wish: '2026-09-05' } },
    };
    const next = deleteOwn(only, KEY);
    expect(next).toStrictEqual({
      ...EMPTY_JOURNAL,
      trips: { gmja3k2x1: { name: 'Gezi' } },
      lists: { lmja3k9z0: { name: 'Liste', color: 'teal' } },
    });
    expect(reread(next)).toStrictEqual(next);
  });

  it('her bölümde tek başına geçtiği hâllerin hepsinde sonuç katı okuyucudan geçer', () => {
    const own = { [KEY]: { name: 'Bağ', province: 23 } };
    const parts: Partial<Journal>[] = [
      {},
      { trips: { gmja3k2x1: { name: 'Gezi', route: { stops: [KEY] } } } },
      { lists: { lmja3k9z0: { name: 'Liste', color: 'teal', items: [KEY] } } },
      { rankings: { 'yer:doga': [KEY] } },
      { closed: [KEY] },
      { entries: { [KEY]: { visits: [{}] } } },
    ];
    for (const part of parts) {
      const next = deleteOwn({ ...EMPTY_JOURNAL, own, ...part }, KEY);
      expect(serializeJournal(next)).not.toContain(KEY);
      expect(reread(next), Object.keys(part).join()).toStrictEqual(next);
    }
  });

  it('yerin geçmediği bölümler aynı nesne kalır; bilinmeyen anahtar ve atlas kaydı silinmez', () => {
    const elsewhere = { ...mixed, own: { ...mixed.own, 'yer:kmja3kb99': { name: 'Yalnız', province: 1 } } };
    const next = deleteOwn(elsewhere, 'yer:kmja3kb99');
    for (const field of ['trips', 'lists', 'rankings', 'closed', 'entries'] as const) {
      expect(next[field], field).toBe(mixed[field]);
    }
    expect(next.own).toStrictEqual(mixed.own);
    expect(deleteOwn(mixed, OTHER)).toBe(mixed);
    expect(deleteOwn(EMPTY_JOURNAL, KEY)).toBe(EMPTY_JOURNAL);
  });
});

describe('denetleyici', () => {
  const START = new Date(2026, 11, 23, 12).getTime();
  function open(journal: Journal, now: () => number = () => START) {
    const memory = createMemoryAdapter();
    const controller = createJournalController({ storage: createJournalStorage(memory), now: () => new Date(now()), initialState: readyState(journal) });
    return { controller, onDisk: () => parseJournalFile(memory.files.get(CURRENT_FILE) ?? '').journal };
  }
  const create = (controller: JournalController, type: 'yer' | 'mekan' = 'yer') => controller.createOwn(type, { name: 'Bağ', province: 23 });

  it('silinen yerin kimliği aynı anda ya da saat geri alınınca da yeni yere verilmez', () => {
    let time = START;
    const { controller } = open(EMPTY_JOURNAL, () => time);
    const first = create(controller) as string;
    controller.deleteOwn('yer', first);
    const second = create(controller) as string;
    controller.deleteOwn('yer', second);
    time -= 3_600_000;
    const third = create(controller, 'mekan') as string;
    expect(new Set([first, second, third]).size).toBe(3);
    expect(controller.getState().journal.own).toStrictEqual({ [`mekan:${third}`]: { name: 'Bağ', province: 23 } });
    controller.dispose();
  });

  it('silme hemen kaydedilir ve geri al çubuğu çıkarmaz; dosyadan okunan defter aynıdır', async () => {
    const { controller, onDisk } = open(EMPTY_JOURNAL);
    const id = create(controller) as string;
    controller.addVisit('yer', id);
    expect(controller.getState().undoable).not.toBeNull();
    controller.deleteOwn('yer', id);
    expect(controller.getState().undoable).toBeNull();
    await controller.flush();
    expect(controller.getState().saveState).toBe('idle');
    expect(onDisk()).toStrictEqual({ ...EMPTY_JOURNAL });
    controller.dispose();
  });

  it('dolu defterde kimlik dönmez, defter değişmez', () => {
    const own = Object.fromEntries(Array.from({ length: MAX_OWN_PLACES }, (_, index) => [`yer:kmja3k${100 + index}`, { name: 'Yer', province: 23 }]));
    const { controller } = open({ ...EMPTY_JOURNAL, own });
    const before = controller.getState().journal;
    expect(create(controller)).toBeUndefined();
    expect(controller.getState().journal).toBe(before);
    controller.dispose();
  });
});
