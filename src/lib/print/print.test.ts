// Yazdırma köprüsünün JavaScript yüzü: telefonda eklenti, tarayıcıda window.print(). Yazdırma ekranının kendisi yalnızca
// telefonda görülür.
import { describe, expect, it, vi } from 'vitest';
import { atlasPrint, platformPrintDeps, printPage, type PrintDeps } from './print';

function fakeDeps(patch: Partial<PrintDeps> = {}) {
  const jobs: { jobName: string }[] = [];
  const browser = vi.fn();
  const deps: PrintDeps = {
    native: true,
    plugin: {
      async print(options) {
        jobs.push(options);
      },
    },
    printInBrowser: browser,
    ...patch,
  };
  return { deps, jobs, browser };
}

describe('printPage', () => {
  it('telefonda işi adıyla eklentiye verir; tarayıcının yazdırması çağrılmaz', async () => {
    const { deps, jobs, browser } = fakeDeps();
    await expect(printPage('Türkiye Atlası 2026', deps)).resolves.toBeUndefined();
    expect(jobs).toEqual([{ jobName: 'Türkiye Atlası 2026' }]);
    expect(browser).not.toHaveBeenCalled();
  });

  it('eklentinin reddi ve fırlattığı hata çağırana gelir', async () => {
    const unavailable = Object.assign(new Error('Yazdırma hizmeti yok'), { code: 'print-unavailable' });
    const rejecting = fakeDeps({ plugin: { print: () => Promise.reject(unavailable) } });
    await expect(printPage('x', rejecting.deps)).rejects.toBe(unavailable);
    const throwing = fakeDeps({
      plugin: {
        print() {
          throw new Error('köprü yok');
        },
      },
    });
    await expect(printPage('x', throwing.deps)).rejects.toThrow('köprü yok');
  });

  it('tarayıcıda (geliştirme) sayfanın kendi yazdırması açılır, eklentiye dokunulmaz; hatası çağırana gelir', async () => {
    const { deps, jobs, browser } = fakeDeps({ native: false });
    await printPage('x', deps);
    expect(browser).toHaveBeenCalledOnce();
    expect(jobs).toEqual([]);
    const failing = fakeDeps({
      native: false,
      printInBrowser() {
        throw new Error('engellendi');
      },
    });
    await expect(printPage('x', failing.deps)).rejects.toThrow('engellendi');
  });
});

// Eklenti Proxy'si bir promise'in çözüm değeri olursa "thenable" sanılır ve çağrı sonsuza dek askıda kalır. Gerçek yüz
// Node'da eklentisizdir: çağrı reddedilir ama zaman aşımından önce sonuçlanmalıdır.
async function settlesInTime(work: () => Promise<unknown>): Promise<'sonuçlandı' | 'askıda'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hung = new Promise<'askıda'>((resolve) => {
    timer = setTimeout(() => resolve('askıda'), 1500);
  });
  try {
    return await Promise.race([
      work().then(
        () => 'sonuçlandı' as const,
        () => 'sonuçlandı' as const,
      ),
      hung,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

describe('gerçek eklenti yüzü', () => {
  it("düz nesnedir: promise'in çözüm değeri olunca da askıda kalmaz", async () => {
    expect(Object.keys(atlasPrint)).toEqual(['print']);
    expect('then' in atlasPrint).toBe(false);
    expect(await settlesInTime(async () => atlasPrint)).toBe('sonuçlandı');
  });

  it('eklenti yokken yazdırma askıda kalmaz, hata verir', async () => {
    const { deps } = fakeDeps({ plugin: atlasPrint });
    expect(await settlesInTime(() => printPage('Türkiye Atlası 2026', deps))).toBe('sonuçlandı');
    await expect(printPage('Türkiye Atlası 2026', deps)).rejects.toThrow(/AtlasPrint/);
  });

  it('platformun bağımlılıkları: Node telefon değildir, eklenti aynı düz nesnedir', () => {
    const deps = platformPrintDeps();
    expect(deps.native).toBe(false);
    expect(deps.plugin).toBe(atlasPrint);
  });
});
