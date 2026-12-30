// Giriş dosyasının bağlantısı: açılışa verilen yazı boyu adımı gerçekten ölçümü çağırır.
import { expect, it, vi } from 'vitest';
import type { BootSteps } from './lib/boot';

const mocks = vi.hoisted(() => ({ boot: vi.fn(), applyTextZoom: vi.fn(), deps: {} }));

vi.mock('./lib/boot', () => ({ boot: mocks.boot }));
vi.mock('./lib/textZoom', () => ({ applyTextZoom: mocks.applyTextZoom, platformTextZoomDeps: () => mocks.deps }));
vi.mock('./App', () => ({ App: () => null }));
vi.mock('./lib/backgroundError', async (importOriginal) => ({ ...(await importOriginal<object>()), watchBackgroundErrors: () => {} }));
vi.mock('./lib/prefs/react', async (importOriginal) => ({ ...(await importOriginal<object>()), createPlatformPrefsController: () => ({}) }));

it('açılışa sistem yazı boyunu ölçen adım verilir', async () => {
  vi.stubGlobal('document', { getElementById: () => ({}) });
  vi.stubGlobal('window', {});
  await import('./main');
  const [steps] = mocks.boot.mock.calls[0] as [BootSteps];
  expect(mocks.applyTextZoom).not.toHaveBeenCalled();
  steps.measureTextZoom();
  expect(mocks.applyTextZoom).toHaveBeenCalledExactlyOnceWith(mocks.deps);
  vi.unstubAllGlobals();
});
