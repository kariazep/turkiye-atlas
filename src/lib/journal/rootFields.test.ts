// Kökteki alanlar: hedefler ve damga eşiği. Kuralları, dosyadaki biçimleri ve en önemlisi: kayıtlara dokunan hiçbir
// işlem onları silmez.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createJournalController, readyState, type JournalController } from './controller';
import * as model from './model';
import {
  DEFAULT_STAMP_THRESHOLD,
  EMPTY_JOURNAL,
  GOAL_LIMITS,
  STAMP_FOOD_OPTIONS,
  STAMP_PLACE_OPTIONS,
  goalOf,
  isEmptyJournal,
  parseJournalFile,
  serializeJournal,
  setGoal,
  setStampThreshold,
  stampThresholdOf,
  type GoalKind,
  type Journal,
  type StampThreshold,
} from './model';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from './storage';

const NOW = () => new Date(2026, 11, 23, 15, 0);
const TODAY = '2026-12-23';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value;
}

const stamp: StampThreshold = { places: 10, foods: 5 };
const goals = { '2026': { provinces: 10 }, '2027': { provinces: 12, foods: 40 } };
const full: Journal = deepFreeze({
  schemaVersion: 3,
  stamp,
  goals,
  entries: {
    'yer:a': { visits: [{ date: '2026-01-01', rating: 4 }, {}] },
    'lezzet:b': { visits: [{ date: '2026-02-01', where: { venue: 'm' } }] },
    'lezzet:c': { visits: [{ rating: 3 }] },
    'yer:d': { wish: '2026-03-01' },
  },
});

const controllers: JournalController[] = [];
afterEach(() => {
  for (const controller of controllers.splice(0)) {
    controller.dispose();
  }
});

function open(journal: Journal = full) {
  const memory = createMemoryAdapter();
  const storage = createJournalStorage(memory, NOW);
  const save = vi.spyOn(storage, 'save');
  const controller = createJournalController({ storage, now: NOW, initialState: readyState(journal) });
  controllers.push(controller);
  return { controller, save, onDisk: () => parseJournalFile(memory.files.get(CURRENT_FILE) ?? '').journal };
}

// Defter alıp defter döndüren dışa aktarılmış işlevlerin adları (derleyici bulur).
type Changer = {
  [K in keyof typeof model]: (typeof model)[K] extends (journal: Journal, ...rest: never[]) => Journal ? K : never;
}[keyof typeof model];

describe('kökteki alanların korunması', () => {
  // Defteri değiştiren her işlev, defteri gerçekten değiştiren çağrılarla. Yeni bir değiştiren işlev buraya
  // yazılmadan derleme (Record<Changer>) ve alttaki ad karşılaştırması geçmez.
  const changers: Record<Changer, ((journal: Journal) => Journal)[]> = {
    setWish: [(j) => model.setWish(j, 'yer', 'e', true, TODAY), (j) => model.setWish(j, 'yer', 'd', false, TODAY)],
    addVisit: [(j) => model.addVisit(j, 'yer', 'a', TODAY), (j) => model.addVisit(j, 'yer', 'd', TODAY)],
    updateVisit: [
      (j) => model.updateVisit(j, 'yer', 'a', 0, { rating: 5 }, TODAY),
      (j) => model.updateVisit(j, 'yer', 'a', 0, { date: null }, TODAY),
      (j) => model.updateVisit(j, 'yer', 'a', 1, { date: TODAY, note: 'n' }, TODAY),
    ],
    removeVisit: [(j) => model.removeVisit(j, 'yer', 'a', 0), (j) => model.removeVisit(j, 'lezzet', 'c', 0)],
    setAgain: [(j) => model.setAgain(j, 'yer', 'a', true)],
    linkVenueVisit: [(j) => model.linkVenueVisit(j, 'm', '2026-02-01'), (j) => model.linkVenueVisit(j, 'm', undefined)],
    setGoal: [(j) => setGoal(j, 2026, 'foods', 5)],
    setStampThreshold: [(j) => setStampThreshold(j, { places: 3, foods: 1 })],
  };
  // Defter değiştirmeyen dışa aktarılmış işlevler: okuyucular, dosya ve anahtar işlevleri.
  const others = [
    'entryKey',
    'getEntry',
    'goalOf',
    'hasGoalsOrStamp',
    'hasVenueVisit',
    'isCalendarDate',
    'isEmptyJournal',
    'isValidMarkDate',
    'isVisited',
    'isWished',
    'journalContentText',
    'lastRating',
    'latestVisit',
    'migrateV2',
    'parseEntryKey',
    'parseJournalFile',
    'serializeJournal',
    'sortedVisits',
    'stampThresholdOf',
    'todayIso',
    'visitCount',
  ];

  it('modülün dışa aktardığı her işlev ya sınanan değiştirenlerden ya da bilinen okuyuculardandır', () => {
    const exported = Object.entries(model).flatMap(([name, value]) => (typeof value === 'function' ? [name] : []));
    expect(exported.sort()).toEqual([...Object.keys(changers), ...others].sort());
  });

  for (const [name, calls] of Object.entries(changers)) {
    it(`${name}: hedefler ve eşik olduğu gibi kalır; hedef ve eşik işlevleri yalnızca kendi alanını değiştirir`, () => {
      for (const call of calls) {
        const next = call(full);
        expect(next).not.toBe(full);
        expect(Object.keys(next).sort()).toEqual(['entries', 'goals', 'schemaVersion', 'stamp']);
        const changed = name === 'setGoal' ? 'goals' : name === 'setStampThreshold' ? 'stamp' : 'entries';
        for (const field of ['schemaVersion', 'stamp', 'goals', 'entries'] as const) {
          if (field === changed) {
            expect(next[field]).not.toEqual(full[field]);
          } else {
            expect(next[field], field).toBe(full[field]);
          }
        }
        expect(parseJournalFile(serializeJournal(next)).journal).toStrictEqual(next);
      }
    });
  }

  it('denetleyicinin her işlemi ve geri al hedefleri ve eşiği korur; dosyada da dururlar', async () => {
    // Defteri değiştirebilen her yöntem; yenisi eklenirse alttaki ad karşılaştırması düşer.
    const actions: Partial<Record<keyof JournalController, (controller: JournalController) => void>> = {
      setWish: (c) => c.setWish('yer', 'e', true),
      addVisit: (c) => c.addVisit('yer', 'a'),
      updateVisit: (c) => c.updateVisit('yer', 'a', 0, { date: null }),
      removeVisit: (c) => c.removeVisit('yer', 'a', 0),
      setAgain: (c) => c.setAgain('yer', 'a', false),
      setVisitVenue: (c) => c.setVisitVenue('lezzet', 'c', 0, 'm', true),
      undo: (c) => {
        c.addVisit('yer', 'd');
        c.undo();
        c.setWish('yer', 'e', true);
      },
    };
    const own = ['setGoal', 'setStampThreshold', 'replaceJournal'];
    const passive = ['getState', 'subscribe', 'load', 'dismissUndo', 'flush', 'retrySave', 'dispose'];
    expect(Object.keys(open().controller).sort()).toEqual([...Object.keys(actions), ...own, ...passive].sort());
    for (const [name, action] of Object.entries(actions)) {
      const { controller, onDisk } = open();
      action(controller);
      await controller.flush();
      const { journal } = controller.getState();
      expect(journal.entries, name).not.toEqual(full.entries);
      expect([journal.stamp, journal.goals], name).toEqual([stamp, goals]);
      expect(onDisk(), name).toStrictEqual(journal);
    }
  });

  it('yalnızca hedefi ve eşiği olan defterde ilk “Gittim” ikisini de korur', () => {
    const onlyGoals = setStampThreshold(setGoal(EMPTY_JOURNAL, 2027, 'places', 25), { places: 3, foods: 5 });
    const { controller } = open(onlyGoals);
    controller.addVisit('yer', 'ilk');
    expect(controller.getState().journal).toStrictEqual({ ...onlyGoals, entries: { 'yer:ilk': { visits: [{ date: TODAY }] } } });
  });
});

describe('hedef', () => {
  it('koyar, değiştirir, kaldırır; öteki sayılar ve yıllar durur', () => {
    expect(goalOf(full, 2027)).toEqual({ provinces: 12, foods: 40 });
    expect(goalOf(full, 2025)).toBeUndefined();
    expect(goalOf(EMPTY_JOURNAL, 2026)).toBeUndefined();
    const next = setGoal(setGoal(full, 2027, 'foods', null), 2026, 'places', 50);
    expect(next.goals).toStrictEqual({ '2026': { provinces: 10, places: 50 }, '2027': { provinces: 12 } });
    expect(setGoal(full, 2026, 'provinces', 11).goals?.['2026']).toStrictEqual({ provinces: 11 });
  });

  it('yılın son sayısı kalkınca yıl, son yıl kalkınca alan silinir', () => {
    const one = setGoal(full, 2026, 'provinces', null);
    expect(one.goals).toStrictEqual({ '2027': { provinces: 12, foods: 40 } });
    const none = setGoal(setGoal(one, 2027, 'provinces', null), 2027, 'foods', null);
    expect(Object.hasOwn(none, 'goals')).toBe(false);
    expect(serializeJournal(none)).not.toContain('goals');
    expect(none.stamp).toEqual(stamp);
  });

  it('sınırlar: il 81, yer ve lezzet 500; yıl 1900 – 2100', () => {
    expect(GOAL_LIMITS).toEqual({ provinces: 81, places: 500, foods: 500 });
    for (const [kind, limit] of Object.entries(GOAL_LIMITS) as [GoalKind, number][]) {
      for (const value of [1, limit]) {
        expect(goalOf(setGoal(EMPTY_JOURNAL, 2026, kind, value), 2026)).toStrictEqual({ [kind]: value });
      }
      for (const value of [0, -1, 1.5, limit + 1, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(setGoal(full, 2026, kind, value), `${kind} ${value}`).toBe(full);
      }
    }
    for (const year of [1900, 2100]) {
      expect(goalOf(setGoal(EMPTY_JOURNAL, year, 'foods', 1), year)).toEqual({ foods: 1 });
    }
    for (const year of [1899, 2101, 2026.5, Number.NaN]) {
      expect(setGoal(full, year, 'foods', 1), String(year)).toBe(full);
      expect(setGoal(full, year, 'foods', null), String(year)).toBe(full);
    }
  });

  it('değişen bir şey yoksa defter aynen döner', () => {
    expect(setGoal(full, 2026, 'provinces', 10)).toBe(full);
    expect(setGoal(full, 2026, 'foods', null)).toBe(full);
    expect(setGoal(EMPTY_JOURNAL, 2026, 'foods', null)).toBe(EMPTY_JOURNAL);
  });
});

describe('damga eşiği', () => {
  it('yoksa varsayılan 5 ve 3; seçilen değer yazılır', () => {
    expect(stampThresholdOf(EMPTY_JOURNAL)).toEqual({ places: 5, foods: 3 });
    expect(stampThresholdOf(full)).toEqual({ places: 10, foods: 5 });
    for (const places of STAMP_PLACE_OPTIONS) {
      for (const foods of STAMP_FOOD_OPTIONS) {
        const next = setStampThreshold(EMPTY_JOURNAL, { places, foods });
        expect(stampThresholdOf(next)).toEqual({ places, foods });
        expect(Object.hasOwn(next, 'stamp')).toBe(places !== 5 || foods !== 3);
        expect(parseJournalFile(serializeJournal(next)).journal).toStrictEqual({ ...next });
      }
    }
  });

  it('varsayılana dönünce alan silinir; hedefler durur', () => {
    const next = setStampThreshold(full, DEFAULT_STAMP_THRESHOLD);
    expect(Object.hasOwn(next, 'stamp')).toBe(false);
    expect(next.goals).toBe(full.goals);
    expect(serializeJournal(next)).not.toContain('stamp');
  });

  it('izinsiz değer ya da aynı eşik: defter aynen döner', () => {
    for (const bad of [{ places: 4, foods: 3 }, { places: 5, foods: 2 }, { places: '5', foods: 3 }, { places: 10 }]) {
      expect(setStampThreshold(full, bad as StampThreshold), JSON.stringify(bad)).toBe(full);
    }
    expect(setStampThreshold(full, { places: 10, foods: 5 })).toBe(full);
    expect(setStampThreshold(EMPTY_JOURNAL, DEFAULT_STAMP_THRESHOLD)).toBe(EMPTY_JOURNAL);
  });
});

describe('dosyadaki biçim', () => {
  it('sıra sabittir: sürüm, eşik, hedefler (yıla göre; il, yer, lezzet), kayıtlar', () => {
    const shuffled: Journal = {
      entries: { 'yer:a': { visits: [{}, { rating: 5 }] } },
      goals: { '2027': { foods: 40, places: 3, provinces: 12 }, '2026': { provinces: 10 } },
      stamp: { foods: 5, places: 10 },
      schemaVersion: 3,
    };
    expect(serializeJournal(shuffled)).toBe(`{
  "schemaVersion": 3,
  "stamp": {
    "places": 10,
    "foods": 5
  },
  "goals": {
    "2026": {
      "provinces": 10
    },
    "2027": {
      "provinces": 12,
      "places": 3,
      "foods": 40
    }
  },
  "entries": {
    "yer:a": {
      "visits": [
        {},
        {
          "rating": 5
        }
      ]
    }
  }
}
`);
  });

  it('varsayılan eşik, boş hedef ve boş liste bellekte dursa da yazılmaz', () => {
    const plain = serializeJournal({ schemaVersion: 3, entries: full.entries });
    expect(serializeJournal({ ...full, stamp: DEFAULT_STAMP_THRESHOLD, goals: {} })).toBe(plain);
    expect(serializeJournal({ ...full, stamp: undefined, goals: { '2026': {} } })).toBe(plain);
    expect(Object.keys(JSON.parse(plain))).toEqual(['schemaVersion', 'entries']);
  });

  it('elle yazılmış varsayılan eşik okunur ama saklanmaz', () => {
    const text = JSON.stringify({ schemaVersion: 3, stamp: { places: 5, foods: 3 }, entries: {} });
    expect(parseJournalFile(text).journal).toStrictEqual({ ...EMPTY_JOURNAL });
  });

  const fileWith = (root: object) => JSON.stringify({ schemaVersion: 3, ...root, entries: {} });
  const rejected: [name: string, root: object][] = [
    ['eşik null', { stamp: null }],
    ['eşik dizi', { stamp: [5, 3] }],
    ['eşik boş', { stamp: {} }],
    ['eşikte yer eksik', { stamp: { foods: 3 } }],
    ['eşikte lezzet eksik', { stamp: { places: 3 } }],
    ['eşikte izinsiz yer', { stamp: { places: 4, foods: 3 } }],
    ['eşikte izinsiz lezzet', { stamp: { places: 3, foods: 2 } }],
    ['eşikte metin', { stamp: { places: '3', foods: 1 } }],
    ['eşikte bilinmeyen anahtar', { stamp: { places: 3, foods: 1, venues: 1 } }],
    ['hedefler null', { goals: null }],
    ['hedefler dizi', { goals: [] }],
    ['hedefler boş', { goals: {} }],
    ['üç haneli yıl', { goals: { 999: { foods: 1 } } }],
    ['beş haneli yıl', { goals: { '02026': { foods: 1 } } }],
    ['yıl değil', { goals: { 'bu yıl': { foods: 1 } } }],
    ['1899', { goals: { 1899: { foods: 1 } } }],
    ['2101', { goals: { 2101: { foods: 1 } } }],
    ['boş hedef', { goals: { 2026: {} } }],
    ['hedef null', { goals: { 2026: null } }],
    ['hedef sayı', { goals: { 2026: 5 } }],
    ['hedefte bilinmeyen anahtar', { goals: { 2026: { foods: 1, venues: 1 } } }],
    ['sıfır', { goals: { 2026: { foods: 0 } } }],
    ['eksi sayı', { goals: { 2026: { foods: -1 } } }],
    ['82 il', { goals: { 2026: { provinces: 82 } } }],
    ['501 yer', { goals: { 2026: { places: 501 } } }],
    ['501 lezzet', { goals: { 2026: { foods: 501 } } }],
    ['kesirli sayı', { goals: { 2026: { foods: 2.5 } } }],
    ['metin sayı', { goals: { 2026: { foods: '2' } } }],
    ['sayı null', { goals: { 2026: { foods: null } } }],
    ['sağlam yılın yanında bozuk yıl', { goals: { 2026: { foods: 1 }, 2027: { foods: 0 } } }],
  ];
  for (const [name, root] of rejected) {
    it(`geçersiz hedef ya da eşik dosyayı geçersiz kılar: ${name}`, () => {
      expect(() => parseJournalFile(fileWith(root))).toThrow(expect.objectContaining({ code: 'invalid-goals' }));
    });
  }

  it('sınırdaki hedefler ve her izinli eşik kabul edilir', () => {
    const edge = { 1900: { provinces: 81 }, 2100: { provinces: 1, places: 500, foods: 500 } };
    expect(parseJournalFile(fileWith({ goals: edge })).journal.goals).toStrictEqual(edge);
  });
});

describe('denetleyicide hedef ve eşik', () => {
  it('hemen kaydedilir, geri alınabilir işlem sayılmaz ve bekleyen geri alı siler', async () => {
    for (const change of [
      (c: JournalController) => c.setGoal(2026, 'foods', 25),
      (c: JournalController) => c.setStampThreshold({ places: 3, foods: 1 }),
    ]) {
      const { controller, save, onDisk } = open();
      controller.setWish('yer', 'e', true);
      expect(controller.getState().undoable).not.toBeNull();
      await controller.flush();
      save.mockClear();
      change(controller);
      expect(save).toHaveBeenCalledTimes(1);
      expect(controller.getState().undoable).toBeNull();
      await controller.flush();
      expect(onDisk()).toStrictEqual(controller.getState().journal);
      // Geri al hedefi ya da eşiği geri çevirmez.
      const after = controller.getState().journal;
      controller.undo();
      expect(controller.getState().journal).toBe(after);
    }
  });

  it('değişmeyen ya da geçersiz değer kaydetmez ve geri alı silmez', () => {
    const { controller, save } = open();
    controller.setWish('yer', 'e', true);
    save.mockClear();
    controller.setGoal(2026, 'provinces', 10);
    controller.setGoal(2026, 'provinces', 82);
    controller.setStampThreshold(stamp);
    expect(save).not.toHaveBeenCalled();
    expect(controller.getState().undoable).not.toBeNull();
  });

  it('defter yüklenirken yok sayılır: bellekteki defter değişmez, dosyaya bir şey yazılmaz', async () => {
    for (const change of [
      (c: JournalController) => c.setGoal(2026, 'foods', 5),
      (c: JournalController) => c.setStampThreshold(stamp),
    ]) {
      const memory = createMemoryAdapter();
      const storage = createJournalStorage(memory, NOW);
      const save = vi.spyOn(storage, 'save');
      const controller = createJournalController({ storage, now: NOW });
      controllers.push(controller);
      change(controller);
      await controller.flush();
      expect(controller.getState().status).toBe('loading');
      expect(controller.getState().journal).toBe(EMPTY_JOURNAL);
      expect(save).not.toHaveBeenCalled();
      expect(memory.files.size).toBe(0);
    }
  });

  it('yedekten geri yükleme hedefleri ve eşiği yedektekiyle değiştirir', async () => {
    const { controller, onDisk } = open();
    await controller.replaceJournal(EMPTY_JOURNAL);
    expect(onDisk()).toStrictEqual({ ...EMPTY_JOURNAL });
  });
});

describe('boş defter', () => {
  it('kayıt, hedef ve eşik yoksa boştur; biri varsa değildir', () => {
    expect(isEmptyJournal(EMPTY_JOURNAL)).toBe(true);
    expect(isEmptyJournal(setGoal(EMPTY_JOURNAL, 2027, 'foods', 1))).toBe(false);
    expect(isEmptyJournal(setStampThreshold(EMPTY_JOURNAL, stamp))).toBe(false);
    expect(isEmptyJournal(model.setWish(EMPTY_JOURNAL, 'yer', 'a', true, TODAY))).toBe(false);
  });
});
