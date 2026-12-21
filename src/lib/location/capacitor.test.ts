// Capacitor bağlayıcısının eklenti kodu çevirisi; eklenti taklit edilir, gerçek eklenti yüklenmez.
import { describe, expect, it } from 'vitest';
import type { PermissionState } from '@capacitor/core';
import type { Position } from '@capacitor/geolocation';
import { POSITION_OPTIONS, createCapacitorLocationSource, mapLocateError, type GeolocationApi } from './capacitor';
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
