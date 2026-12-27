import { afterEach, describe, expect, it, vi } from 'vitest';
import { lastBackgroundError, watchBackgroundErrors } from './backgroundError';

const fire = (target: EventTarget, type: string, fields: object) => target.dispatchEvent(Object.assign(new Event(type), fields));

afterEach(() => vi.unstubAllGlobals());

describe('watchBackgroundErrors', () => {
  it('error ve unhandledrejection olaylarının sonuncusunu bellekte tutar, hiçbir depolamaya yazmaz', () => {
    // Depolamanın herhangi bir kullanımı testi düşürür.
    const touched = vi.fn();
    const trap = new Proxy({}, { get: () => (touched(), () => {}) });
    vi.stubGlobal('localStorage', trap);
    vi.stubGlobal('sessionStorage', trap);
    vi.stubGlobal('indexedDB', trap);
    const target = new EventTarget();
    const stop = watchBackgroundErrors(target);
    expect(lastBackgroundError()).toBeNull();

    fire(target, 'error', { error: new TypeError('olay hatası') });
    expect(lastBackgroundError()).toEqual({ name: 'TypeError', message: 'olay hatası' });

    fire(target, 'unhandledrejection', { reason: new RangeError('söz hatası') });
    expect(lastBackgroundError()).toEqual({ name: 'RangeError', message: 'söz hatası' });

    // Hata nesnesi verilmezse olayın iletisi tutulur.
    fire(target, 'error', { error: null, message: 'Script error.' });
    expect(lastBackgroundError()).toEqual({ name: 'string', message: 'Script error.' });
    expect(touched).not.toHaveBeenCalled();

    stop();
    expect(lastBackgroundError()).toBeNull();
    fire(target, 'error', { error: new Error('dinlenmiyor') });
    expect(lastBackgroundError()).toBeNull();
  });
});
