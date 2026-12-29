// Ayar eklentisinin JavaScript yüzü. Eklenti yalnızca telefonda vardır; burada yokluğu ve her yöntemin hangi yerli
// yönteme gittiği denetlenir.
import { Capacitor } from '@capacitor/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { platformPhoneSettings, type PhoneSettingsApi } from './plugin';

const native = vi.hoisted(() => ({ names: [] as string[], openApp: vi.fn(), openLocation: vi.fn() }));
vi.mock('@capacitor/core', async (importOriginal) => {
  const original = await importOriginal<typeof import('@capacitor/core')>();
  return {
    ...original,
    registerPlugin: (name: string) => {
      native.names.push(name);
      return { openApp: native.openApp, openLocation: native.openLocation };
    },
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

// Telefondaymış gibi: pencere vardır, Capacitor yerel ortamda olduğunu söyler.
function onPhone(): PhoneSettingsApi {
  vi.stubGlobal('window', {});
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
  const api = platformPhoneSettings();
  if (api === null) {
    throw new Error('telefonda eklentinin yüzü olmalı');
  }
  return api;
}

describe('ayar eklentisi', () => {
  it('Node ve tarayıcıda yüzü yoktur', () => {
    expect(platformPhoneSettings()).toBeNull();
    vi.stubGlobal('window', {});
    expect(platformPhoneSettings()).toBeNull();
  });

  it('telefonda iki yöntemli, "then"siz düz nesnedir ve hep aynıdır', () => {
    const api = onPhone();
    expect(native.names).toEqual(['AtlasSettings']);
    expect(Object.keys(api)).toEqual(['openApp', 'openLocation']);
    expect('then' in api).toBe(false);
    expect(platformPhoneSettings()).toBe(api);
  });

  it.each([
    ['openApp', 'openLocation'],
    ['openLocation', 'openApp'],
  ] as const)('%s aynı addaki yerli yöntemi tam bir kez çağırır; hatası olduğu gibi döner', async (name, other) => {
    const api = onPhone();
    native[name].mockRejectedValueOnce(new Error('settings-unavailable'));
    await expect(api[name]()).rejects.toThrow('settings-unavailable');
    expect(native[name]).toHaveBeenCalledTimes(1);
    expect(native[other]).not.toHaveBeenCalled();
  });
});
