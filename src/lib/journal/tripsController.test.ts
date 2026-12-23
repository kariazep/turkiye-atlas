// Denetleyicide gezi ve liste: hemen kaydetme, geri al, yeni kimlik, mekâna taşınan bağ, yüklenirken yok sayma.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createJournalController, readyState, type JournalController } from './controller';
import { EMPTY_JOURNAL, parseJournalFile, type Journal } from './model';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from './storage';

const NOW = () => new Date(2026, 11, 23, 15, 0);
const TODAY = '2026-12-23';
const A = 'gmja3k2x1';
const L = 'lmja3k9z0';

const base: Journal = {
  schemaVersion: 4,
  trips: { [A]: { name: 'Karadeniz', start: '2026-07-12', end: '2026-07-16' } },
  lists: { [L]: { name: 'Liste', color: 'teal', items: ['yer:a'] } },
  entries: { 'lezzet:x': { visits: [{ date: '2026-01-01' }] }, 'yer:a': { visits: [{ trip: A }] } },
};

const controllers: JournalController[] = [];
afterEach(() => {
  for (const controller of controllers.splice(0)) {
    controller.dispose();
  }
});

function open(journal: Journal | null = base) {
  const memory = createMemoryAdapter();
  const storage = createJournalStorage(memory, NOW);
  const save = vi.spyOn(storage, 'save');
  const controller = createJournalController({ storage, now: NOW, ...(journal && { initialState: readyState(journal) }) });
  controllers.push(controller);
  return { controller, save, memory, onDisk: () => parseJournalFile(memory.files.get(CURRENT_FILE) ?? '').journal };
}

const changes: [name: string, change: (controller: JournalController) => unknown][] = [
  ['createTrip', (c) => c.createTrip({ name: 'Yeni' })],
  ['updateTrip', (c) => c.updateTrip(A, { name: 'Yeni' })],
  ['deleteTrip', (c) => c.deleteTrip(A)],
  ['setTripRoute', (c) => c.setTripRoute(A, { stops: ['yer:a'] })],
  ['createList', (c) => c.createList({ name: 'Yeni', color: 'navy' })],
  ['updateList', (c) => c.updateList(L, { name: 'Yeni', color: 'navy' })],
  ['deleteList', (c) => c.deleteList(L)],
  ['setListItem', (c) => c.setListItem(L, 'yer:a', false)],
];

describe('gezi ve liste işlemleri', () => {
  for (const [name, change] of changes) {
    it(`${name}: hemen kaydedilir, bekleyen geri alı siler, kendisi geri alınmaz`, async () => {
      const { controller, save, onDisk } = open();
      controller.setWish('yer', 'e', true);
      await controller.flush();
      save.mockClear();
      const before = controller.getState().journal;
      change(controller);
      const after = controller.getState().journal;
      expect(after).not.toBe(before);
      expect(save).toHaveBeenCalledTimes(1);
      expect(controller.getState().undoable).toBeNull();
      controller.undo();
      expect(controller.getState().journal).toBe(after);
      await controller.flush();
      expect(onDisk()).toStrictEqual(after);
    });

    it(`${name}: defter yüklenirken yok sayılır`, async () => {
      const { controller, save, memory } = open(null);
      expect(change(controller)).toBeUndefined();
      await controller.flush();
      expect(controller.getState().journal).toBe(EMPTY_JOURNAL);
      expect(save).not.toHaveBeenCalled();
      expect(memory.files.size).toBe(0);
    });
  }

  it('yeni gezi ve liste kimliğini döndürür; aynı anda açılan ikisi ayrıdır; geçersiz girdide undefined ve kayıt yok', () => {
    const { controller, save } = open(EMPTY_JOURNAL);
    const first = controller.createTrip({ name: 'A' });
    const second = controller.createTrip({ name: 'B', route: { stops: ['yer:a'] } });
    const list = controller.createList({ name: 'C', color: 'navy', items: ['yer:a'] });
    expect(first).toBe(`g${NOW().getTime().toString(36)}`);
    expect(second).not.toBe(first);
    expect(controller.getState().journal).toStrictEqual({
      ...EMPTY_JOURNAL,
      trips: { [String(first)]: { name: 'A' }, [String(second)]: { name: 'B', route: { stops: ['yer:a'] } } },
      lists: { [String(list)]: { name: 'C', color: 'navy', items: ['yer:a'] } },
    });
    save.mockClear();
    const { journal } = controller.getState();
    expect(controller.createTrip({ name: '' })).toBeUndefined();
    expect(controller.createList({ name: '', color: 'navy' })).toBeUndefined();
    expect(controller.getState().journal).toBe(journal);
    expect(save).not.toHaveBeenCalled();
  });

  it('silinen gezinin ya da listenin kimliği aynı milisaniyede de, saat geri alınınca da yeniden verilmez', () => {
    let time = NOW().getTime();
    const controller = createJournalController({
      storage: createJournalStorage(createMemoryAdapter(), NOW),
      now: () => new Date(time),
      initialState: readyState(EMPTY_JOURNAL),
    });
    controllers.push(controller);
    const kinds: [create: () => string | undefined, remove: (id: string) => void][] = [
      [() => controller.createTrip({ name: 'A' }), controller.deleteTrip],
      [() => controller.createList({ name: 'A', color: 'navy' }), controller.deleteList],
    ];
    for (const [create, remove] of kinds) {
      time = NOW().getTime();
      const ids = [0, 0, 0, -60_000, -60_000, 5].map((shift) => {
        time = NOW().getTime() + shift;
        const id = String(create());
        remove(id);
        return id;
      });
      expect(new Set(ids).size).toBe(ids.length);
      // İlk kimlik ve ileri giden saatin kimliği anın kendisidir.
      expect([ids[0], ids[5]].map((id) => Number.parseInt(id.slice(1), 36))).toEqual([NOW().getTime(), NOW().getTime() + 5]);
    }
    expect(controller.getState().journal).toStrictEqual(EMPTY_JOURNAL);
  });
});

describe('ziyaretin gezi bağı', () => {
  it('metin gibi bekletilmez, hemen kaydedilir', async () => {
    const { controller, save, onDisk } = open();
    controller.updateVisit('lezzet', 'x', 0, { trip: A });
    expect(save).toHaveBeenCalledTimes(1);
    await controller.flush();
    expect(onDisk().entries['lezzet:x']).toStrictEqual({ visits: [{ date: '2026-01-01', trip: A }] });
  });

  it('yeni ziyaretin ayrıntısıdır: geri al ziyareti bağıyla birlikte kaldırır', () => {
    const { controller } = open();
    const index = controller.addVisit('yer', 'a') as number;
    controller.updateVisit('yer', 'a', index, { trip: A });
    controller.updateVisit('yer', 'a', index, { rating: 5 });
    expect(controller.getState().journal.entries['yer:a'].visits?.[1]).toStrictEqual({ date: TODAY, rating: 5, trip: A });
    expect(controller.getState().undoable?.label).toBe('visit-added');
    controller.undo();
    expect(controller.getState().journal).toBe(base);
  });

  it('başka bir ziyaretin bağı değişince bekleyen geri al silinir', () => {
    const { controller } = open();
    controller.addVisit('yer', 'a');
    controller.updateVisit('lezzet', 'x', 0, { trip: A });
    expect(controller.getState().undoable).toBeNull();
  });

  it('mekân da işaretlenince yeni mekân ziyareti lezzetin bağını taşır: gezi, "none" ve bağ yokken', () => {
    for (const trip of [A, 'none', null]) {
      const { controller } = open();
      controller.updateVisit('lezzet', 'x', 0, { trip });
      controller.setVisitVenue('lezzet', 'x', 0, 'm', true);
      const { entries } = controller.getState().journal;
      const tie = trip === null ? {} : { trip };
      expect(entries['lezzet:x'], String(trip)).toStrictEqual({ visits: [{ date: '2026-01-01', where: { venue: 'm' }, ...tie }] });
      expect(entries['mekan:m'], String(trip)).toStrictEqual({ visits: [{ date: '2026-01-01', ...tie }] });
    }
  });
});
