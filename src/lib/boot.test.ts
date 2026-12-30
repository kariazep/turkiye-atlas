// Açılış sırası, sahte zamanlayıcı ve taklit belgeyle: ayar vaktinde okunursa ilk çizim seçili görünümledir; okunmazsa
// uygulama açık temayla açılır ve ayar okununca uygulanır.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindAppearance, type AppearanceDeps } from './appearance';
import { boot } from './boot';
import { createMemoryAdapter, type FileAdapter } from './journal/storage';
import { PREFS_FILE, createPrefsController } from './prefs/controller';

const DARK_FILE = JSON.stringify({ schemaVersion: 1, appearance: { theme: 'dark' } });

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// events: tema değişiklikleri ve çizim, olduğu sırayla.
function start(readText: FileAdapter['readText']) {
  const events: string[] = [];
  let theme = 'açık';
  const controller = createPrefsController({ ...createMemoryAdapter({ [PREFS_FILE]: DARK_FILE }), readText });
  const deps = {
    root: {
      setAttribute: (_name: string, value: string) => {
        theme = value;
        events.push(`tema ${value}`);
      },
      removeAttribute: () => {},
      querySelector: () => null,
    },
    readPaper: () => '',
    systemDark: { matches: false, addEventListener: () => {}, removeEventListener: () => {} },
    native: false,
    systemBars: { setStyle: async () => {} },
  } as unknown as AppearanceDeps;
  const done = boot({
    controller,
    measureTextZoom: () => events.push('ölçüm'),
    bindAppearance: () => void bindAppearance(controller, deps),
    render: () => events.push(`çizim (${theme})`),
  });
  return { events, done };
}

describe('açılış', () => {
  it('ayar 300 milisaniyeden önce okunursa görünüm ilk çizimden önce uygulanır; süre dolması beklenmez', async () => {
    const { events, done } = start(async () => {
      await wait(200);
      return DARK_FILE;
    });
    await vi.advanceTimersByTimeAsync(199);
    expect(events).toEqual(['ölçüm']);
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(events).toEqual(['ölçüm', 'tema dark', 'çizim (dark)']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('okuma gecikirse 300 milisaniyede açık temayla çizilir, okununca görünüm uygulanır', async () => {
    const { events } = start(async () => {
      await wait(1000);
      return DARK_FILE;
    });
    await vi.advanceTimersByTimeAsync(299);
    expect(events).toEqual(['ölçüm']);
    await vi.advanceTimersByTimeAsync(1);
    expect(events).toEqual(['ölçüm', 'çizim (açık)']);
    await vi.advanceTimersByTimeAsync(700);
    expect(events).toEqual(['ölçüm', 'çizim (açık)', 'tema dark']);
  });

  it('okuma hiç bitmese de uygulama açılır', async () => {
    const { events } = start(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(300);
    expect(events).toEqual(['ölçüm', 'çizim (açık)']);
  });

  it('okuma hata verirse uygulama beklemeden açık temayla açılır', async () => {
    const { events, done } = start(async () => {
      throw new Error('dosya hatası');
    });
    await vi.advanceTimersByTimeAsync(0);
    await done;
    expect(events).toEqual(['ölçüm', 'çizim (açık)']);
  });

  it('denetleyicinin kendisi hata verse de uygulama çizilir', async () => {
    const render = vi.fn();
    const done = boot({ controller: { load: () => Promise.reject(new Error('beklenmeyen')) }, measureTextZoom: () => {}, bindAppearance: () => {}, render });
    await vi.advanceTimersByTimeAsync(0);
    await done;
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('görünüm uygulanırken hata çıksa da uygulama çizilir, hata yukarı çıkmaz', async () => {
    const render = vi.fn();
    const failing = () => {
      throw new Error('görünüm hatası');
    };
    await expect(boot({ controller: { load: async () => {} }, measureTextZoom: () => {}, bindAppearance: failing, render })).resolves.toBeUndefined();
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('yazı boyu ölçümü hata verse de görünüm uygulanır ve ekran çizilir', async () => {
    const bind = vi.fn();
    const render = vi.fn();
    const measureTextZoom = () => {
      throw new Error('ölçüm hatası');
    };
    await expect(boot({ controller: { load: async () => {} }, measureTextZoom, bindAppearance: bind, render })).resolves.toBeUndefined();
    expect(bind).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(1);
  });
});
