// Widget eklentisinin JavaScript yüzü. Eklenti yalnızca telefonda vardır; burada yokluğu ve çağrıların nasıl geçtiği
// denetlenir.
import { Capacitor } from '@capacitor/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_WIDGET, platformWidgetApi, widgetsAvailable } from './plugin';
import type { WidgetApi } from './types';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Telefondaymış gibi: pencere vardır, Capacitor yerel ortamda olduğunu söyler. Java eklentisi yine yoktur.
function onPhone(): WidgetApi {
  vi.stubGlobal('window', {});
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
  const api = platformWidgetApi();
  if (api === null) {
    throw new Error('telefonda eklentinin yüzü olmalı');
  }
  return api;
}

// Eklenti Proxy'si bir promise'in çözüm değeri olursa "thenable" sanılır ve çağrı sonsuza dek askıda kalır.
async function settlesInTime(work: () => Promise<unknown>): Promise<'sonuçlandı' | 'askıda'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hung = new Promise<'askıda'>((resolve) => {
    timer = setTimeout(() => resolve('askıda'), 1500);
  });
  const settled = () => 'sonuçlandı' as const;
  try {
    return await Promise.race([work().then(settled, settled), hung]);
  } finally {
    clearTimeout(timer);
  }
}

describe('eklenti yokken', () => {
  it('Node ve tarayıcı telefon değildir: eklentinin yüzü yoktur, çağrı yapılamaz', () => {
    expect(widgetsAvailable()).toBe(false);
    expect(platformWidgetApi()).toBeNull();
    vi.stubGlobal('window', {});
    expect(widgetsAvailable()).toBe(false);
    expect(platformWidgetApi()).toBeNull();
  });

  it('durum "0 widget, sabitleme yok"tur ve değiştirilemez', () => {
    expect(NO_WIDGET).toEqual({ count: 0, canPin: false });
    expect(Object.isFrozen(NO_WIDGET)).toBe(true);
  });
});

describe('telefonda', () => {
  it('eklentinin yüzü üç yöntemli düz nesnedir ve hep aynıdır', () => {
    const api = onPhone();
    expect(Object.keys(api)).toEqual(['status', 'refresh', 'pin']);
    expect(platformWidgetApi()).toBe(api);
  });

  it("promise'in çözüm değeri olunca askıda kalmaz", async () => {
    const api = onPhone();
    expect('then' in api).toBe(false);
    expect(await settlesInTime(async () => api)).toBe('sonuçlandı');
  });

  it.each(['status', 'refresh', 'pin'] as const)('%s, Java eklentisi yoksa askıda kalmaz, hata verir', async (name) => {
    const api = onPhone();
    expect(await settlesInTime(() => api[name]())).toBe('sonuçlandı');
    await expect(api[name]()).rejects.toThrow(/AtlasWidget/);
  });
});
