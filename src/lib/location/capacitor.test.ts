// Capacitor bağlayıcısının eklenti kodu çevirisi; eklenti taklit edilir, gerçek eklenti yüklenmez.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PermissionState } from '@capacitor/core';
import type { Position } from '@capacitor/geolocation';
import { POSITION_OPTIONS, createCapacitorLocationSource, mapLocateError, type GeolocationApi } from './capacitor';
import { IDLE_STATE, LOCATE_TIMEOUT_MS, createLocationController, type LocationState } from './controller';
import { LocationSourceError } from './source';

function status(location: PermissionState, coarseLocation: PermissionState) {
  return { location, coarseLocation };
}

function position(latitude: number, longitude: number, accuracy: number): Position {
  return {
    timestamp: 0,
    coords: {
      latitude,
      longitude,
      accuracy,
      altitude: null,
      altitudeAccuracy: null,
      speed: null,
      heading: null,
      magneticHeading: null,
      trueHeading: null,
      headingAccuracy: null,
      course: null,
    },
  };
}

// Eklenti taklidi: verilen işlemlerle; çağrılan seçenekler kaydedilir.
function fakePlugin(overrides: Partial<GeolocationApi>) {
  const seen: { options: unknown[] } = { options: [] };
  const plugin: GeolocationApi = {
    checkPermissions: async () => status('prompt', 'prompt'),
    getCurrentPosition: async (options) => {
      seen.options.push(options);
      return position(38.6748, 39.2225, 15);
    },
    ...overrides,
  };
  return { plugin, seen, source: createCapacitorLocationSource(async () => plugin) };
}

function rejectWithCode(code: unknown) {
  return async () => {
    throw Object.assign(new Error('eklenti hatası'), { code });
  };
}

async function locateError(code: unknown): Promise<unknown> {
  const { source } = fakePlugin({ getCurrentPosition: rejectWithCode(code) });
  return source.locate().then(
    () => 'çözüldü',
    (error: unknown) => (error instanceof LocationSourceError ? error.kind : error),
  );
}

describe('check', () => {
  it('kesin ya da yaklaşık konumdan biri verildiyse granted', async () => {
    const cases: [PermissionState, PermissionState, string][] = [
      ['granted', 'granted', 'granted'],
      ['denied', 'granted', 'granted'],
      ['prompt', 'granted', 'granted'],
      ['granted', 'denied', 'granted'],
      ['denied', 'denied', 'denied'],
      ['denied', 'prompt', 'denied'],
      ['prompt', 'denied', 'denied'],
      ['prompt', 'prompt', 'prompt'],
      ['prompt-with-rationale', 'prompt-with-rationale', 'prompt'],
      ['prompt-with-rationale', 'prompt', 'prompt'],
    ];
    for (const [location, coarse, expected] of cases) {
      const { source } = fakePlugin({ checkPermissions: async () => status(location, coarse) });
      expect(await source.check(), `${location}/${coarse}`).toBe(expected);
    }
  });

  it('konum servisi kapalıysa (0007) off, başka hatada prompt', async () => {
    expect(await fakePlugin({ checkPermissions: rejectWithCode('OS-PLUG-GLOC-0007') }).source.check()).toBe('off');
    expect(await fakePlugin({ checkPermissions: rejectWithCode('OS-PLUG-GLOC-0002') }).source.check()).toBe('prompt');
    expect(await fakePlugin({ checkPermissions: rejectWithCode(undefined) }).source.check()).toBe('prompt');
  });

  it('eklenti yüklenemezse prompt (konum istenmez)', async () => {
    const source = createCapacitorLocationSource(async () => {
      throw new Error('eklenti yok');
    });
    expect(await source.check()).toBe('prompt');
    await expect(source.locate()).rejects.toMatchObject({ kind: 'unavailable' });
  });
});

describe('locate', () => {
  it('koordinat ve doğruluğu döndürür; seçenekler karttaki gibi', async () => {
    const { source, seen } = fakePlugin({});
    expect(await source.locate()).toEqual({ lat: 38.6748, lon: 39.2225, accuracy: 15 });
    expect(seen.options).toEqual([{ enableHighAccuracy: true, timeout: 30000, maximumAge: 30000 }]);
    expect(POSITION_OPTIONS).toEqual({ enableHighAccuracy: true, timeout: 30000, maximumAge: 30000 });
  });

  it('Android hata kodları çevrilir', async () => {
    const cases: [string, string][] = [
      ['OS-PLUG-GLOC-0003', 'denied'],
      ['OS-PLUG-GLOC-0007', 'off'],
      ['OS-PLUG-GLOC-0009', 'off'],
      ['OS-PLUG-GLOC-0016', 'off'],
      ['OS-PLUG-GLOC-0017', 'off'],
      ['OS-PLUG-GLOC-0010', 'timeout'],
      ['OS-PLUG-GLOC-0002', 'unavailable'],
      ['OS-PLUG-GLOC-0014', 'unavailable'],
      ['OS-PLUG-GLOC-0015', 'unavailable'],
      ['OS-PLUG-GLOC-9999', 'unavailable'],
    ];
    for (const [code, kind] of cases) {
      expect(await locateError(code), code).toBe(kind);
    }
  });

  it('tarayıcı hata kodları çevrilir', async () => {
    expect(await locateError(1)).toBe('denied');
    expect(await locateError(2)).toBe('unavailable');
    expect(await locateError(3)).toBe('timeout');
  });

  it('kodsuz ya da tanınmayan hata unavailable', () => {
    expect(mapLocateError(new Error('x'))).toBe('unavailable');
    expect(mapLocateError(null)).toBe('unavailable');
    expect(mapLocateError('OS-PLUG-GLOC-0003')).toBe('unavailable');
    expect(mapLocateError({ code: '3' })).toBe('unavailable');
  });
});

describe('gerçek eklenti yükleyicisi', () => {
  // Regresyon (0.1.7): eklenti Proxy'si promise'in çözüm değeri olunca "thenable" sanılıyor ve
  // yükleyici sonsuza dek askıda kalıyordu; Yakınımda'da "Konumu kullan" düğmesi hiç çıkmıyordu.
  it('check askıda kalmaz; Node ortamında prompt döner', async () => {
    const source = createCapacitorLocationSource();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const hung = new Promise<'askıda'>((resolve) => {
      timer = setTimeout(() => resolve('askıda'), 1500);
    });
    try {
      expect(await Promise.race([source.check(), hung])).toBe('prompt');
    } finally {
      clearTimeout(timer);
    }
  });
});

const SERVICES_OFF = 'OS-PLUG-GLOC-0007';

// İstek verilen kodla düşer; yoklama verilen işlemle yanıtlanır ve çağrıları sayılır.
function failingPlugin(code: unknown, check: GeolocationApi['checkPermissions'] = rejectWithCode(SERVICES_OFF)) {
  const checkPermissions = vi.fn(check);
  const getCurrentPosition = vi.fn(rejectWithCode(code));
  const { source } = fakePlugin({ checkPermissions, getCurrentPosition });
  return { source, checkPermissions, getCurrentPosition };
}

describe('locate: konum servisi kapalıysa', () => {
  it('zaman aşımından (0010) sonra yoklama 0007 derse off', async () => {
    const { source } = failingPlugin('OS-PLUG-GLOC-0010');
    await expect(source.locate()).rejects.toMatchObject({ kind: 'off' });
  });

  it.each(['OS-PLUG-GLOC-0002', 'OS-PLUG-GLOC-0014', 'OS-PLUG-GLOC-0015', 'OS-PLUG-GLOC-9999', undefined])(
    'alınamayan konumdan (%s) sonra yoklama 0007 derse off',
    async (code) => {
      const { source } = failingPlugin(code);
      await expect(source.locate()).rejects.toMatchObject({ kind: 'off' });
    },
  );

  describe.each([
    ['OS-PLUG-GLOC-0010', 'timeout'],
    ['OS-PLUG-GLOC-0002', 'unavailable'],
    [2, 'unavailable'],
    [3, 'timeout'],
  ] as const)('istek %s ile düşünce', (code, kind) => {
    it.each([
      ['granted', async () => status('granted', 'granted')],
      ['prompt', async () => status('prompt', 'prompt')],
      ['denied', async () => status('denied', 'denied')],
      ['0007 dışında bir kodla ret', rejectWithCode('OS-PLUG-GLOC-0002')],
    ])(`yoklama %s ise tür ${kind} kalır`, async (_, check) => {
      const { source } = failingPlugin(code, check);
      await expect(source.locate()).rejects.toMatchObject({ kind });
    });
  });

  it.each([
    ['OS-PLUG-GLOC-0003', 'denied'],
    ['OS-PLUG-GLOC-0007', 'off'],
    ['OS-PLUG-GLOC-0009', 'off'],
    ['OS-PLUG-GLOC-0016', 'off'],
    ['OS-PLUG-GLOC-0017', 'off'],
  ])('istek %s ile düşünce (%s) yoklama yapılmaz', async (code, kind) => {
    const { source, checkPermissions } = failingPlugin(code);
    await expect(source.locate()).rejects.toMatchObject({ kind });
    expect(checkPermissions).not.toHaveBeenCalled();
  });

  it('istek başarılıysa yoklama yapılmaz', async () => {
    const checkPermissions = vi.fn(rejectWithCode(SERVICES_OFF));
    const { source } = fakePlugin({ checkPermissions });
    expect(await source.locate()).toEqual({ lat: 38.6748, lon: 39.2225, accuracy: 15 });
    expect(checkPermissions).not.toHaveBeenCalled();
  });

  it('önce konum istenir, yoklama sonra ve birer kez yapılır', async () => {
    const calls: unknown[][] = [];
    const { source } = fakePlugin({
      getCurrentPosition: (options) => {
        calls.push(['getCurrentPosition', options]);
        return rejectWithCode('OS-PLUG-GLOC-0010')();
      },
      checkPermissions: () => {
        calls.push(['checkPermissions']);
        return rejectWithCode(SERVICES_OFF)();
      },
    });
    await expect(source.locate()).rejects.toMatchObject({ kind: 'off' });
    expect(calls).toEqual([['getCurrentPosition', POSITION_OPTIONS], ['checkPermissions']]);
  });
});

describe('denetleyiciyle zincir: istek zaman aşımı, yoklama 0007', () => {
  function chain(initialState: LocationState) {
    const { source } = failingPlugin('OS-PLUG-GLOC-0010');
    const controller = createLocationController({ source, initialState });
    const seen: string[] = [];
    controller.subscribe(() => seen.push(controller.getState().status));
    return { controller, seen };
  }

  const OFF: LocationState = { ...IDLE_STATE, status: 'off' };

  it('request: locating, sonra off; arada error yok', async () => {
    const { controller, seen } = chain(OFF);
    await controller.request();
    expect(seen).toEqual(['locating', 'off']);
    expect(controller.getState().errorKind).toBe('off');
  });

  it('refresh: durum off olur, eldeki konum kalır', async () => {
    const before = { lat: 38.6748, lon: 39.2225, accuracy: 15, at: 0 };
    const { controller } = chain({ ...IDLE_STATE, status: 'ready', position: before });
    await controller.refresh();
    expect(controller.getState().status).toBe('off');
    expect(controller.getState().position).toBe(before);
  });

  it('requestFresh: null döner, durum off olur', async () => {
    const { controller } = chain(OFF);
    expect(await controller.requestFresh()).toBeNull();
    expect(controller.getState()).toMatchObject({ status: 'off', errorKind: 'off' });
  });
});

describe('denetleyiciyle zincir: yoklama hiç dönmezse', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // Konum istenir; istek hemen düşer, yoklama bekler. Emniyet süresinden 1 ms önceye gelinir.
  async function almostTimedOut() {
    let answerCheck = () => {};
    const { source, getCurrentPosition } = failingPlugin(
      'OS-PLUG-GLOC-0010',
      () =>
        new Promise<never>((_, reject) => {
          answerCheck = () => reject(Object.assign(new Error('eklenti hatası'), { code: SERVICES_OFF }));
        }),
    );
    const controller = createLocationController({ source, initialState: { ...IDLE_STATE, status: 'off' } });
    void controller.request();
    await vi.advanceTimersByTimeAsync(LOCATE_TIMEOUT_MS - 1);
    expect(controller.getState().status).toBe('locating');
    return { controller, getCurrentPosition, answerCheck: () => answerCheck() };
  }

  it('40. saniyede zaman aşımı sayılır', async () => {
    const { controller } = await almostTimedOut();
    await vi.advanceTimersByTimeAsync(1);
    expect(controller.getState()).toMatchObject({ status: 'error', errorKind: 'timeout' });
  });

  it('40. saniyeden sonra yeni istek açılabilir', async () => {
    const { controller, getCurrentPosition } = await almostTimedOut();
    await vi.advanceTimersByTimeAsync(1);
    void controller.request();
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.getState().status).toBe('locating');
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
  });

  it('40. saniyeden sonra gelen off durumu değiştirmez', async () => {
    const { controller, answerCheck } = await almostTimedOut();
    await vi.advanceTimersByTimeAsync(1);
    answerCheck();
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.getState()).toMatchObject({ status: 'error', errorKind: 'timeout' });
  });
});
