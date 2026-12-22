// Denetleyicinin Defter 2.0 işlemleri ve tek adımlı geri al.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createJournalController, readyState, type JournalController } from './controller';
import { EMPTY_JOURNAL, MAX_VISITS, getEntry, parseJournalFile, type Journal, type JournalRecord } from './model';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from './storage';

const NOW = () => new Date(2026, 11, 13, 15, 30);
const TODAY = '2026-12-13';

const controllers: JournalController[] = [];

// Bellekteki dosyayla çalışan hazır denetleyici; writes: defter dosyasına yazma sayısı.
function open(entries: Record<string, JournalRecord> = {}) {
  const memory = createMemoryAdapter();
  const storage = createJournalStorage(memory, NOW);
  const save = vi.spyOn(storage, 'save');
  const initial: Journal = { schemaVersion: 2, entries };
  const controller = createJournalController({ storage, now: NOW, initialState: readyState(initial) });
  controllers.push(controller);
  return {
    controller,
    initial,
    save,
    entries: () => controller.getState().journal.entries,
    undoable: () => controller.getState().undoable,
    onDisk: () => parseJournalFile(memory.files.get(CURRENT_FILE) ?? '').journal,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const controller of controllers.splice(0)) {
    controller.dispose();
  }
  vi.useRealTimers();
});

describe('işlemler', () => {
  it('addVisit yeni ziyaretin sırasını döndürür; sınır doluysa undefined', () => {
    const visits = Array.from({ length: MAX_VISITS }, () => ({ date: '2026-01-01' }));
    const { controller, initial } = open({ 'yer:dolu': { visits } });
    expect(controller.addVisit('yer', 'dolu')).toBeUndefined();
    expect(controller.getState().journal).toBe(initial);
    expect(controller.getState().undoable).toBeNull();
    expect(controller.addVisit('yer', 'a')).toBe(0);
    expect(controller.addVisit('yer', 'a')).toBe(1);
  });

  it('yükleme bitmeden gelen işlemler yok sayılır', async () => {
    const controller = createJournalController({ storage: createJournalStorage(createMemoryAdapter(), NOW), now: NOW });
    controllers.push(controller);
    controller.setWish('yer', 'a', true);
    expect(controller.addVisit('yer', 'a')).toBeUndefined();
    controller.updateVisit('yer', 'a', 0, { rating: 5 });
    controller.removeVisit('yer', 'a', 0);
    controller.setAgain('yer', 'a', true);
    controller.setVisitVenue('lezzet', 'a', 0, 'm', true);
    controller.undo();
    controller.dismissUndo();
    expect(controller.getState()).toMatchObject({ status: 'loading', journal: EMPTY_JOURNAL, undoable: null });
    await controller.load();
  });

  it('işlemler dosyaya yazılır', async () => {
    const { controller, onDisk } = open();
    controller.setWish('yer', 'b', true);
    const index = controller.addVisit('yer', 'a') as number;
    controller.updateVisit('yer', 'a', index, { rating: 4, date: '2026-12-01' });
    controller.setAgain('yer', 'a', true);
    await controller.flush();
    expect(onDisk().entries).toEqual({
      'yer:a': { again: true, visits: [{ date: '2026-12-01', rating: 4 }] },
      'yer:b': { wish: TODAY },
    });
  });

  it('ziyaret tarihi denetleyicinin saatine göre ileri olamaz', () => {
    const { controller, initial } = open({ 'yer:a': { visits: [{ date: '2026-01-01' }] } });
    controller.updateVisit('yer', 'a', 0, { date: '2026-12-14' });
    expect(controller.getState().journal).toBe(initial);
  });

  it('yalnızca metin değişikliği 400 ms bekletilir; başka alan varsa hemen kaydedilir', async () => {
    const { controller, save } = open({ 'lezzet:a': { visits: [{ date: '2026-01-01' }] } });
    for (const [count, patch] of [{ with: 'Ailemle' }, { where: { text: 'Evde' } }, { note: 'n' }].entries()) {
      controller.updateVisit('lezzet', 'a', 0, patch);
      await vi.advanceTimersByTimeAsync(399);
      expect(save).toHaveBeenCalledTimes(count);
      await vi.advanceTimersByTimeAsync(1);
      expect(save).toHaveBeenCalledTimes(count + 1);
    }
    await controller.flush();
    save.mockClear();
    for (const patch of [{ rating: 5, note: 'm' }, { date: '2026-01-02' }, { where: { venue: 'v' } }, { where: null }] as const) {
      save.mockClear();
      controller.updateVisit('lezzet', 'a', 0, patch);
      expect(save).toHaveBeenCalledTimes(1);
      await controller.flush();
    }
  });
});

describe('mekân seçme', () => {
  const food = { visits: [{ date: '2026-05-01' }] };

  it('kutu kapalıyken yalnızca mekânı yazar', () => {
    const { controller, entries, undoable } = open({ 'lezzet:a': food });
    controller.setVisitVenue('lezzet', 'a', 0, 'm', false);
    expect(entries()).toEqual({ 'lezzet:a': { visits: [{ date: '2026-05-01', where: { venue: 'm' } }] } });
    expect(undoable()).toBeNull();
  });

  it('kutu açıkken mekâna ziyaretin tarihiyle ziyaret ekler ve isteğini kaldırır; tek bildirimde', () => {
    const { controller, entries } = open({ 'lezzet:a': food, 'mekan:m': { wish: '2026-04-01' } });
    const listener = vi.fn();
    controller.subscribe(() => listener(controller.getState().journal));
    controller.setVisitVenue('lezzet', 'a', 0, 'm', true);
    expect(entries()).toEqual({
      'lezzet:a': { visits: [{ date: '2026-05-01', where: { venue: 'm' } }] },
      'mekan:m': { visits: [{ date: '2026-05-01' }] },
    });
    expect(new Set(listener.mock.calls.map(([journal]) => journal)).size).toBe(1);
  });

  it('mekân o tarihte zaten işaretliyse ziyaret eklenmez ve geri al sunulmaz', () => {
    const { controller, entries, undoable } = open({ 'lezzet:a': food, 'mekan:m': food });
    controller.setVisitVenue('lezzet', 'a', 0, 'm', true);
    expect(entries()['mekan:m']).toEqual(food);
    expect(undoable()).toBeNull();
  });

  it('mekân önceden seçiliyse de kutu açıkken mekân işaretlenir', () => {
    const { controller, entries } = open({ 'lezzet:a': food });
    controller.setVisitVenue('lezzet', 'a', 0, 'm', false);
    controller.setVisitVenue('lezzet', 'a', 0, 'm', true);
    expect(entries()['mekan:m']).toEqual(food);
  });

  it('önceden mekân seçiliyken geçersiz seçim hiçbir mekânı işaretlemez', () => {
    const { controller, initial, undoable } = open({ 'lezzet:a': { visits: [{ date: '2026-05-01', where: { venue: 'm' } }] } });
    controller.setVisitVenue('lezzet', 'a', 0, 'v'.repeat(121), true);
    controller.setVisitVenue('lezzet', 'a', 0, '', true);
    expect(controller.getState().journal).toBe(initial);
    expect(undoable()).toBeNull();
  });

  it('geçersiz seçim mekânı da işaretlemez', () => {
    const { controller, initial } = open({ 'lezzet:a': food, 'yer:b': food });
    controller.setVisitVenue('yer', 'b', 0, 'm', true);
    controller.setVisitVenue('lezzet', 'a', 1, 'm', true);
    controller.setVisitVenue('lezzet', 'a', 0, '', true);
    controller.setVisitVenue('lezzet', 'a', 0, 'v'.repeat(121), true);
    expect(controller.getState().journal).toBe(initial);
  });
});

describe('geri al', () => {
  it('etiketler, işlemin anı ve yeni ziyaretin yeri', () => {
    const { controller, undoable } = open();
    const at = NOW().getTime();
    controller.setWish('yer', 'a', true);
    expect(undoable()).toMatchObject({ label: 'wish-added', at });
    controller.setWish('yer', 'a', false);
    expect(undoable()?.label).toBe('wish-removed');
    controller.addVisit('yer', 'a');
    expect(undoable()).toMatchObject({ label: 'visit-first', scope: { key: 'yer:a', index: 0 }, at });
    controller.addVisit('yer', 'a');
    expect(undoable()).toMatchObject({ label: 'visit-added', scope: { key: 'yer:a', index: 1 } });
    controller.removeVisit('yer', 'a', 0);
    expect(undoable()?.label).toBe('visit-removed');
    expect(undoable()?.scope).toBeUndefined();
  });

  it('her işlem önceki deftere döner', () => {
    const start = { 'yer:a': { wish: '2026-01-01' }, 'yer:b': { again: true, visits: [{ date: '2026-01-01', note: 'n' }] } };
    const actions: ((controller: JournalController) => void)[] = [
      (c) => c.setWish('yer', 'c', true),
      (c) => c.setWish('yer', 'a', false),
      (c) => c.addVisit('yer', 'a'),
      (c) => c.addVisit('yer', 'b'),
      (c) => c.removeVisit('yer', 'b', 0),
    ];
    for (const action of actions) {
      const { controller, initial } = open(start);
      action(controller);
      expect(controller.getState().journal).not.toEqual(initial);
      controller.undo();
      expect(controller.getState().journal).toBe(initial);
      expect(controller.getState().undoable).toBeNull();
    }
  });

  it('yeni ziyaretin ayrıntıları girilince korunur ve ziyareti bütünüyle kaldırır', () => {
    const { controller, initial, undoable } = open({ 'yer:a': { visits: [{ date: '2026-01-01' }] } });
    const index = controller.addVisit('yer', 'a') as number;
    const kept = undoable();
    controller.updateVisit('yer', 'a', index, { rating: 5 });
    controller.updateVisit('yer', 'a', index, { note: 'not', with: 'Ailemle' });
    expect(undoable()).toBe(kept);
    controller.undo();
    expect(controller.getState().journal).toBe(initial);
  });

  it('araya giren her başka değişiklik geri alı siler; undo o değişikliğe dokunmaz', () => {
    const others: [name: string, change: (controller: JournalController) => void][] = [
      ['aynı kaydın öteki ziyareti', (c) => c.updateVisit('yer', 'a', 0, { rating: 5 })],
      ['aynı sıradaki başka kayıt', (c) => c.updateVisit('yer', 'b', 1, { rating: 5 })],
      ['tekrar', (c) => c.setAgain('yer', 'a', true)],
      ['eski işaret işlemi', (c) => c.mark('mekan', 'm')],
      ['eski not işlemi', (c) => c.setNote('yer', 'b', 'not')],
    ];
    const visits = [{ date: '2026-01-01' }, { date: '2026-01-02' }];
    for (const [name, change] of others) {
      const { controller, undoable } = open({ 'yer:a': { visits: visits.slice(0, 1) }, 'yer:b': { visits } });
      expect(controller.addVisit('yer', 'a')).toBe(1);
      change(controller);
      expect(undoable(), name).toBeNull();
      const after = controller.getState().journal;
      controller.undo();
      expect(controller.getState().journal, name).toBe(after);
    }
  });

  it('araya giren yeni geri alınabilir işlem öncekinin yerini alır (tek adım)', () => {
    const { controller, entries } = open();
    controller.addVisit('yer', 'a');
    controller.setWish('yer', 'b', true);
    controller.undo();
    expect(entries()).toEqual({ 'yer:a': { visits: [{ date: TODAY }] } });
    controller.undo();
    expect(entries()).toEqual({ 'yer:a': { visits: [{ date: TODAY }] } });
  });

  it('hiçbir şey değiştirmeyen işlem geri alı silmez', () => {
    const { controller, undoable } = open();
    controller.addVisit('yer', 'a');
    const kept = undoable();
    controller.setWish('yer', 'a', true);
    controller.updateVisit('yer', 'a', 0, { date: '2099-01-01' });
    controller.removeVisit('yer', 'yok', 0);
    expect(undoable()).toBe(kept);
  });

  it('Yedim → mekân seç (kutu açık) → geri al: lezzet ve mekân ziyaretten önceki hâline döner', () => {
    const { controller, initial, undoable } = open({ 'lezzet:a': { wish: '2026-01-01' }, 'mekan:m': { wish: '2026-02-01' } });
    const index = controller.addVisit('lezzet', 'a') as number;
    const kept = undoable();
    controller.setVisitVenue('lezzet', 'a', index, 'm', true);
    expect(undoable()).toBe(kept);
    controller.undo();
    expect(controller.getState().journal).toBe(initial);
  });

  it('yeni eklenen ziyarette kutu kapalı mekân seçimi saklananı korur', () => {
    const { controller, initial, undoable } = open();
    const index = controller.addVisit('lezzet', 'a') as number;
    const kept = undoable();
    controller.setVisitVenue('lezzet', 'a', index, 'm', false);
    expect(undoable()).toBe(kept);
    controller.undo();
    expect(controller.getState().journal).toBe(initial);
  });

  it('eski ziyarette mekân seçimi (kutu açık) geri alınınca lezzet ve mekân birlikte eski hâline döner', () => {
    const { controller, initial, undoable } = open({
      'lezzet:a': { visits: [{ date: '2026-05-01', where: { text: 'Evde' } }] },
      'mekan:m': { wish: '2026-02-01' },
    });
    controller.setVisitVenue('lezzet', 'a', 0, 'm', true);
    expect(undoable()).toMatchObject({ label: 'visit-added', journal: initial });
    expect(undoable()?.scope).toBeUndefined();
    controller.undo();
    expect(controller.getState().journal).toBe(initial);
  });

  it('eski ziyarette kutu kapalı mekân seçimi saklananı siler', () => {
    const { controller, undoable } = open({ 'lezzet:a': { visits: [{ date: '2026-05-01' }] } });
    controller.setWish('yer', 'b', true);
    controller.setVisitVenue('lezzet', 'a', 0, 'm', false);
    expect(undoable()).toBeNull();
  });

  it('bekleyen metni bırakır ve hemen, bir kez kaydeder', async () => {
    const { controller, save, onDisk } = open();
    controller.addVisit('yer', 'a');
    await controller.flush();
    controller.updateVisit('yer', 'a', 0, { note: 'bekleyen' });
    save.mockClear();
    controller.undo();
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    await controller.flush();
    expect(save).toHaveBeenCalledTimes(1);
    expect(onDisk().entries).toEqual({});
  });

  it('dismissUndo yalnızca saklananı siler', async () => {
    const { controller, save, undoable } = open();
    controller.addVisit('yer', 'a');
    await controller.flush();
    save.mockClear();
    const { journal } = controller.getState();
    controller.dismissUndo();
    expect(undoable()).toBeNull();
    controller.undo();
    expect(controller.getState().journal).toBe(journal);
    const snapshot = controller.getState();
    controller.dismissUndo();
    expect(controller.getState()).toBe(snapshot);
    expect(save).not.toHaveBeenCalled();
  });

  it('yedekten geri yükleme saklananı siler', async () => {
    const { controller, undoable } = open();
    controller.addVisit('yer', 'a');
    const next: Journal = { schemaVersion: 2, entries: { 'yer:z': { wish: '2026-01-01' } } };
    await expect(controller.replaceJournal(next)).resolves.toBe('saved');
    expect(undoable()).toBeNull();
    controller.undo();
    expect(getEntry(controller.getState().journal, 'yer', 'z')).toBeDefined();
  });

  it('kaydetme kapalıyken bellekte geri alır; kaydetme hatası görünür, dosyaya dokunulmaz', async () => {
    const memory = createMemoryAdapter({ [CURRENT_FILE]: 'bozuk' });
    const storage = createJournalStorage({ ...memory, rename: () => Promise.reject(new Error('taşınamadı')) }, NOW);
    const controller = createJournalController({ storage, now: NOW });
    controllers.push(controller);
    await controller.load();
    controller.addVisit('yer', 'a');
    controller.undo();
    expect(controller.getState()).toMatchObject({ saveState: 'error', undoable: null, journal: { entries: {} } });
    await controller.flush();
    expect(memory.files.get(CURRENT_FILE)).toBe('bozuk');
  });
});
