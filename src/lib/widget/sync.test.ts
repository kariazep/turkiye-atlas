// Özetin ne zaman yazıldığı: açılış, öne gelme, gün değişimi, defter ve tema; widget yokken yazmama ve açılıştaki silme.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_JOURNAL, type Journal } from '../journal/model';
import { CHANGE_DELAY_MS, createWidgetSync, msToNextDay, type WidgetSync } from './sync';
import type { WidgetRequest } from './types';

const NOW = new Date(2026, 11, 24, 15, 30);
const journalOf = (index: number): Journal => ({ ...EMPTY_JOURNAL, entries: { 'yer:23-harput-kalesi': { visits: Array.from({ length: index }, () => ({})) } } });

let syncs: WidgetSync[] = [];
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  syncs.forEach((sync) => sync.dispose());
  syncs = [];
  vi.useRealTimers();
});

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

// Telefonun taklidi: widget sayısı, özet klasörü ve gerçek yazıcı gibi aynı içeriği yazmayan yazıcı.
function phone({ count = 1, folder = '' } = {}) {
  const world = {
    count,
    // Klasördeki özetin içeriği; boşsa klasör yok.
    folder,
    // Sıradaki yazımların hataları.
    failures: [] as Error[],
    statusError: null as Error | null,
    // Bitmeyi bekleyen yazım; null ise yazım hemen biter.
    hold: null as Promise<void> | null,
    requests: [] as WidgetRequest[],
    refreshes: 0,
  };
  const status = vi.fn(async () => {
    if (world.statusError) {
      throw world.statusError;
    }
    return { count: world.count, canPin: true };
  });
  const write = vi.fn(async (request: WidgetRequest) => {
    world.requests.push(request);
    await world.hold;
    const failure = world.failures.shift();
    if (failure) {
      throw failure;
    }
    const content = JSON.stringify(request);
    if (content !== world.folder) {
      world.folder = content;
      world.refreshes += 1;
    }
  });
  const loadWriter = vi.fn(async () => ({ write, clear: async () => {} }));
  const clearUnused = vi.fn(async () => {
    world.folder = '';
  });
  const idle: (() => void)[] = [];
  const sync = createWidgetSync({
    status,
    loadWriter,
    clearUnused,
    whenIdle: (run) => {
      idle.push(run);
      return () => void idle.splice(idle.indexOf(run), 1);
    },
  });
  syncs.push(sync);
  sync.setVisible(true);
  return {
    world,
    sync,
    status,
    write,
    loadWriter,
    clearUnused,
    // Açılışın işi bitti.
    goIdle: async () => {
      idle.splice(0).forEach((run) => run());
      await wait(0);
    },
    waitingForIdle: () => idle.length,
    // Uygulamadan çıkıp dönme.
    leave: async () => {
      sync.setVisible(false);
      await wait(0);
    },
    comeBack: async () => {
      sync.setVisible(true);
      await wait(0);
    },
  };
}

async function opened(options?: Parameters<typeof phone>[0]) {
  const made = phone(options);
  made.sync.update(journalOf(1), 'light');
  await made.goIdle();
  made.status.mockClear();
  made.write.mockClear();
  return made;
}

describe('widget varken', () => {
  it('açılışta, defter ve ayarlar okununca ve uygulama boşalınca bir kez yazar', async () => {
    const { sync, status, write, world, goIdle, waitingForIdle } = phone();
    sync.update(null, null);
    sync.update(null, 'dark');
    await wait(5000);
    expect(waitingForIdle()).toBe(0);
    sync.update(journalOf(1), 'dark');
    await wait(0);
    expect(status).not.toHaveBeenCalled();
    await goIdle();
    expect(world.requests).toEqual([{ journal: journalOf(1), theme: 'dark', today: '2026-12-24' }]);
    expect(status).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(1);
    expect(world.refreshes).toBe(1);
  });

  it('defter değişince son değişiklikten 1 saniye sonra yazar; art arda on işarette tek yazım ve tek yenileme', async () => {
    const { sync, world, write } = await opened();
    const before = world.refreshes;
    for (let index = 2; index <= 11; index += 1) {
      sync.update(journalOf(index), 'light');
      await wait(CHANGE_DELAY_MS - 1);
    }
    expect(write).not.toHaveBeenCalled();
    await wait(1);
    expect(write).toHaveBeenCalledTimes(1);
    expect(world.requests.at(-1)?.journal).toEqual(journalOf(11));
    await wait(10_000);
    expect(write).toHaveBeenCalledTimes(1);
    expect(world.refreshes).toBe(before + 1);
    expect(CHANGE_DELAY_MS).toBe(1000);
  });

  it('defter ve tema aynıyken yeniden çizim yazdırmaz', async () => {
    const { sync, status } = await opened();
    const journal = journalOf(2);
    sync.update(journal, 'light');
    await wait(CHANGE_DELAY_MS);
    status.mockClear();
    sync.update(journal, 'light');
    await wait(5000);
    expect(status).not.toHaveBeenCalled();
  });

  it('tema seçimi değişince beklemeden yazar; bekleyen defter değişikliği de aynı yazıma girer', async () => {
    const { sync, world, write } = await opened();
    sync.update(journalOf(2), 'light');
    sync.update(journalOf(2), 'system');
    await wait(0);
    expect(write).toHaveBeenCalledTimes(1);
    expect(world.requests.at(-1)).toEqual({ journal: journalOf(2), theme: 'system', today: '2026-12-24' });
    await wait(5000);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('öne gelince widget sayısını yeniden sorar ve o günle yazdırır; içerik aynıysa özet değişmez', async () => {
    const { status, world, leave, comeBack } = await opened();
    const refreshes = world.refreshes;
    await leave();
    expect(status).not.toHaveBeenCalled();
    await comeBack();
    expect(status).toHaveBeenCalledTimes(1);
    expect(world.refreshes).toBe(refreshes);
    await leave();
    vi.setSystemTime(new Date(2026, 11, 26, 9));
    await comeBack();
    expect(world.requests.at(-1)?.today).toBe('2026-12-26');
    expect(world.refreshes).toBe(refreshes + 1);
  });

  it('uygulama açıkken gece yarısı yeni günle yazar, sonraki geceyi de bekler', async () => {
    const { world, write } = await opened();
    await wait(8.5 * 3_600_000 - 1);
    expect(write).not.toHaveBeenCalled();
    await wait(1);
    expect(world.requests.at(-1)?.today).toBe('2026-12-25');
    expect(write).toHaveBeenCalledTimes(1);
    await wait(24 * 3_600_000);
    expect(world.requests.at(-1)?.today).toBe('2026-12-26');
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('gizliyken gece yarısı beklenmez; öne gelince yazılır', async () => {
    const { status, leave, comeBack, world } = await opened();
    await leave();
    await wait(24 * 3_600_000);
    expect(status).not.toHaveBeenCalled();
    await comeBack();
    expect(world.requests.at(-1)?.today).toBe('2026-12-25');
  });

  it('uygulama gizlenirken bekleyen değişiklik hemen yazılır, ikinci kez yazılmaz', async () => {
    const { sync, write, world, leave } = await opened();
    sync.update(journalOf(2), 'light');
    await wait(200);
    await leave();
    expect(write).toHaveBeenCalledTimes(1);
    expect(world.requests.at(-1)?.journal).toEqual(journalOf(2));
    await wait(5000);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('yazım sürerken gelen değişiklikler, bitince son hâlleriyle bir kez daha yazılır', async () => {
    const { sync, write, world } = await opened();
    let finish = () => {};
    world.hold = new Promise((resolve) => {
      finish = resolve;
    });
    sync.update(journalOf(2), 'light');
    await wait(CHANGE_DELAY_MS);
    expect(write).toHaveBeenCalledTimes(1);
    sync.update(journalOf(2), 'dark');
    sync.update(journalOf(3), 'dark');
    await wait(CHANGE_DELAY_MS);
    expect(write).toHaveBeenCalledTimes(1);
    world.hold = null;
    finish();
    await wait(0);
    expect(write).toHaveBeenCalledTimes(2);
    expect(world.requests.at(-1)).toMatchObject({ journal: journalOf(3), theme: 'dark' });
  });

  it('bırakılınca bekleyen hiçbir iş yapılmaz', async () => {
    const { sync, status } = await opened();
    sync.update(journalOf(2), 'light');
    sync.dispose();
    await wait(48 * 3_600_000);
    expect(status).not.toHaveBeenCalled();
  });
});

describe('okunamayan defter', () => {
  it('yüklenirken ya da okunamadığında hiçbir anda yazılmaz ve eski özet kalır; okununca yazılır', async () => {
    const { sync, world, status, leave, comeBack, goIdle } = phone({ folder: 'eski' });
    sync.update(null, 'light');
    sync.update(null, 'dark');
    await leave();
    await comeBack();
    await wait(24 * 3_600_000);
    expect(status).not.toHaveBeenCalled();
    expect(world.folder).toBe('eski');
    sync.update(journalOf(1), 'dark');
    await goIdle();
    expect(world.requests).toHaveLength(1);
  });

  it('sonradan okunamaz olursa bekleyen değişiklik de yazılmaz; yeniden okununca yazılır', async () => {
    const { sync, write, world, leave, comeBack } = await opened();
    const { folder } = world;
    sync.update(journalOf(2), 'light');
    sync.update(null, 'light');
    await wait(5000);
    await leave();
    await comeBack();
    expect(write).not.toHaveBeenCalled();
    expect(world.folder).toBe(folder);
    sync.update(journalOf(3), 'light');
    await wait(CHANGE_DELAY_MS);
    expect(world.requests.at(-1)?.journal).toEqual(journalOf(3));
  });
});

describe('hata', () => {
  it('yazım hata verirse sessiz kalır, sonraki anda yeniden dener', async () => {
    const { sync, world, write, leave, comeBack } = await opened();
    const refreshes = world.refreshes;
    world.failures = [new Error('disk dolu'), new Error('widget-unavailable')];
    sync.update(journalOf(2), 'light');
    await wait(CHANGE_DELAY_MS);
    await leave();
    await comeBack();
    expect(write).toHaveBeenCalledTimes(2);
    expect(world.refreshes).toBe(refreshes);
    await leave();
    await comeBack();
    expect(world.refreshes).toBe(refreshes + 1);
    expect(world.folder).toContain('"visits":[{},{}]');
  });

  it('eklenti yanıt vermezse ya da yazıcı yüklenemezse de sessizdir ve sonraki anda çalışır', async () => {
    const { sync, world, loadWriter, write, leave, comeBack } = await opened();
    world.statusError = new Error('eklenti yok');
    sync.update(journalOf(2), 'light');
    await wait(CHANGE_DELAY_MS);
    world.statusError = null;
    loadWriter.mockRejectedValueOnce(new Error('parça yüklenemedi'));
    await leave();
    await comeBack();
    expect(write).not.toHaveBeenCalled();
    await leave();
    await comeBack();
    expect(write).toHaveBeenCalledTimes(1);
  });
});

describe('widget yokken', () => {
  it('hiçbir an yazıcıyı yüklemez ve hiçbir dosya yazmaz', async () => {
    const { sync, loadWriter, world, leave, comeBack } = await opened({ count: 0 });
    sync.update(journalOf(2), 'light');
    await wait(CHANGE_DELAY_MS);
    sync.update(journalOf(2), 'dark');
    await leave();
    await comeBack();
    await wait(24 * 3_600_000);
    expect(loadWriter).not.toHaveBeenCalled();
    expect(world.folder).toBe('');
  });

  it('kalan klasör yalnızca açılışta, uygulama boşalınca silinir; sonraki hiçbir anda silinmez', async () => {
    const { sync, clearUnused, world, goIdle, leave, comeBack } = phone({ count: 0, folder: 'eski' });
    sync.update(journalOf(1), 'light');
    await wait(5000);
    expect(clearUnused).not.toHaveBeenCalled();
    await goIdle();
    expect(clearUnused).toHaveBeenCalledTimes(1);
    expect(world.folder).toBe('');
    // "Ana ekrana ekle" özeti widget'tan önce yazar; sayı bir süre daha 0 görünür.
    world.folder = 'yeni';
    sync.update(journalOf(2), 'dark');
    await wait(CHANGE_DELAY_MS);
    await leave();
    await comeBack();
    await wait(24 * 3_600_000);
    expect(clearUnused).toHaveBeenCalledTimes(1);
    expect(world.folder).toBe('yeni');
  });

  it('açılışta sayı öğrenilemezse sonraki anda da silinmez', async () => {
    const { sync, clearUnused, world, goIdle, leave, comeBack } = phone({ count: 0, folder: 'eski' });
    world.statusError = new Error('eklenti yok');
    sync.update(journalOf(1), 'light');
    await goIdle();
    world.statusError = null;
    await leave();
    await comeBack();
    expect(clearUnused).not.toHaveBeenCalled();
  });

  it('açılıştan sonra widget eklenirse silmez, öne gelince ya da defter değişince yazar', async () => {
    const { sync, clearUnused, world } = await opened({ count: 0 });
    clearUnused.mockClear();
    world.count = 1;
    sync.update(journalOf(2), 'light');
    await wait(CHANGE_DELAY_MS);
    expect(world.requests).toHaveLength(1);
    expect(clearUnused).not.toHaveBeenCalled();
  });
});

describe('gün sonuna kalan süre', () => {
  it('telefonun saatine göre sonraki günün başına kadardır', () => {
    expect(msToNextDay(new Date(2026, 11, 24, 23, 59, 59, 999))).toBe(1);
    expect(msToNextDay(new Date(2026, 11, 24))).toBe(24 * 3_600_000);
    expect(msToNextDay(new Date(2026, 11, 31, 23))).toBe(3_600_000);
  });
});
