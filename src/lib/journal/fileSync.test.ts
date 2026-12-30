// Diske zorlama eklentisinin JavaScript yüzü ve telefon bağdaştırıcısının onu çağırışı.
import { Capacitor } from '@capacitor/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCapacitorAdapter } from './capacitorStorage';
import { platformFileSync } from './fileSync';

const native = vi.hoisted(() => ({ names: [] as string[], sync: vi.fn() }));
vi.mock('@capacitor/core', async (importOriginal) => {
  const original = await importOriginal<typeof import('@capacitor/core')>();
  return {
    ...original,
    registerPlugin: (name: string) => {
      native.names.push(name);
      return { sync: native.sync };
    },
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

// Telefondaymış gibi: pencere vardır, Capacitor yerel ortamda olduğunu söyler.
function onPhone() {
  vi.stubGlobal('window', {});
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
}

describe('diske zorlama eklentisi', () => {
  it('Node ve tarayıcıda yüzü yoktur; bağdaştırıcı eklentiyi çağırmaz', async () => {
    expect(platformFileSync()).toBeNull();
    vi.stubGlobal('window', {});
    expect(platformFileSync()).toBeNull();
    await createCapacitorAdapter().sync?.('defter.yeni.json');
    expect(native.sync).not.toHaveBeenCalled();
  });

  it('telefonda tek yöntemli, "then"siz düz nesnedir ve hep aynıdır', () => {
    onPhone();
    const api = platformFileSync();
    expect(native.names).toEqual(['AtlasFile']);
    expect(Object.keys(api ?? {})).toEqual(['sync']);
    expect(api !== null && 'then' in api).toBe(false);
    expect(platformFileSync()).toBe(api);
  });

  it('telefon bağdaştırıcısı eklentiyi dosya adıyla tam bir kez çağırır', async () => {
    onPhone();
    await createCapacitorAdapter().sync?.('defter.yeni.json');
    expect(native.sync.mock.calls).toEqual([[{ name: 'defter.yeni.json' }]]);
  });

  it('eklentinin reddi yukarı çıkar', async () => {
    onPhone();
    native.sync.mockRejectedValueOnce(new Error('sync-failed'));
    await expect(createCapacitorAdapter().sync?.('ayarlar.yeni.json')).rejects.toThrow('sync-failed');
  });
});
