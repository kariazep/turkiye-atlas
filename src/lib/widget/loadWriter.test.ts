// Açılıştaki silmenin, aynı oturumda özet yazan "Ana ekrana ekle" ile sırası.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WidgetRequest } from './types';

const log: string[] = [];
let finishClear: (error?: Error) => void;
vi.mock('./platformWriter', () => ({
  platformWidgetWriter: () => ({
    write: async () => void log.push('yaz'),
    clear: () => {
      log.push('sil');
      return new Promise<void>((resolve, reject) => {
        finishClear = (error) => {
          log.push('silindi');
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        };
      });
    },
  }),
}));

// Her test yeni bir açılıştır: modülün belleği boş başlar.
let loader: typeof import('./loadWriter');
beforeEach(async () => {
  log.length = 0;
  vi.resetModules();
  loader = await import('./loadWriter');
});
afterEach(() => {
  finishClear = () => {};
});

const settled = () => new Promise((resolve) => setTimeout(resolve, 5));
const add = async () => (await loader.loadWidgetWriter()).write({} as WidgetRequest);

describe('açılıştaki silme', () => {
  it('yazıcı istenmediyse klasörü siler', async () => {
    const clearing = loader.clearUnusedSummary();
    await settled();
    finishClear();
    await clearing;
    expect(log).toEqual(['sil', 'silindi']);
  });

  it('yazıcı önceden ya da silme yüklenirken istendiyse hiçbir şey silmez', async () => {
    const adding = add();
    await loader.clearUnusedSummary();
    await adding;
    await loader.clearUnusedSummary();
    expect(log).toEqual(['yaz']);

    log.length = 0;
    vi.resetModules();
    loader = await import('./loadWriter');
    const clearing = loader.clearUnusedSummary();
    await Promise.all([add(), clearing]);
    expect(log).toEqual(['yaz']);
  });

  it('silme başladıysa yazım, o başarısız bitse de ondan sonra yapılır', async () => {
    for (const error of [undefined, new Error('silinemedi')]) {
      log.length = 0;
      vi.resetModules();
      loader = await import('./loadWriter');
      const clearing = loader.clearUnusedSummary();
      const outcome = clearing.then(
        () => 'silindi',
        () => 'hata',
      );
      await settled();
      const adding = add();
      await settled();
      expect(log).toEqual(['sil']);
      finishClear(error);
      await adding;
      expect(log).toEqual(['sil', 'silindi', 'yaz']);
      expect(await outcome).toBe(error ? 'hata' : 'silindi');
    }
  });
});
