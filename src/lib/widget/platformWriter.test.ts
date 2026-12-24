// Telefondaki yazıcı uçtan uca: gerçek dosya yüzü, çizici ve eklenti yüzü; yerlerinde dosya sistemi, canvas ve eklenti
// taklitleri. Eklentiler Proxy'dir: bir promise'in çözüm değeri olurlarsa test askıda kalır.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SAMPLE_JOURNAL } from '../journal/sampleJournal.testHelper';
import { fakePainter } from '../share/card.testHelper';
import { createFakeFilesystem, type FakeFilesystem } from '../share/fakeFilesystem.testHelper';
import { loadWidgetWriter } from './loadWriter';
import type { WidgetRequest } from './types';

const phone = vi.hoisted(() => ({
  native: true,
  fake: null as unknown as FakeFilesystem,
  refresh: vi.fn(async () => {}),
}));

vi.mock('@capacitor/core', async (importOriginal) => {
  const original = await importOriginal<typeof import('@capacitor/core')>();
  const { asPlugin } = await import('../share/fakeFilesystem.testHelper');
  return {
    ...original,
    Capacitor: { ...original.Capacitor, isNativePlatform: () => phone.native },
    registerPlugin: (name: string, ...rest: []) => (name === 'AtlasWidget' ? asPlugin(() => ({ refresh: phone.refresh })) : original.registerPlugin(name, ...rest)),
  };
});
vi.mock('@capacitor/filesystem', async (importOriginal) => {
  const { asPlugin } = await import('../share/fakeFilesystem.testHelper');
  return { ...(await importOriginal<typeof import('@capacitor/filesystem')>()), Filesystem: asPlugin(() => phone.fake.plugin) };
});

const request: WidgetRequest = { journal: SAMPLE_JOURNAL, theme: 'light', today: '2026-12-24' };

beforeEach(() => {
  phone.native = true;
  phone.fake = createFakeFilesystem();
  phone.refresh.mockClear();
  const { deps } = fakePainter((name) => name);
  // Tarayıcının çizicinin kullandığı kadarı.
  vi.stubGlobal('window', {});
  vi.stubGlobal('document', { documentElement: {}, createElement: () => deps.createCanvas(0, 0) });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (name: string) => ` ${name}` }));
  vi.stubGlobal('Path2D', class {});
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it('özet ve iki resim widget/ altına yazılır, ana ekran bir kez yenilenir; aynı istek yeniden yazmaz', async () => {
  const writer = await loadWidgetWriter();
  await writer.write(request);
  const names = phone.fake.paths().filter((path) => path.startsWith('/data/user/0/app/files/'));
  expect(names.map((path) => path.slice('/data/user/0/app/files/'.length))).toEqual([
    'widget',
    expect.stringMatching(/^widget\/harita-acik-[0-9a-f]{8}\.png$/),
    expect.stringMatching(/^widget\/harita-koyu-[0-9a-f]{8}\.png$/),
    'widget/ozet.json',
  ]);
  expect(phone.refresh).toHaveBeenCalledTimes(1);
  const { length } = phone.fake.calls;
  await writer.write(request);
  expect(phone.fake.calls).toHaveLength(length);
  await writer.clear();
  expect(phone.fake.has('DATA', 'widget')).toBe(false);
});

it('uygulamada tek yazıcı vardır', async () => {
  expect(await loadWidgetWriter()).toBe(await loadWidgetWriter());
});

it('telefon dışında yazıcı verilmez, hiçbir dosyaya dokunulmaz', async () => {
  phone.native = false;
  await expect(loadWidgetWriter()).rejects.toThrow();
  expect(phone.fake.calls).toEqual([]);
  expect(phone.refresh).not.toHaveBeenCalled();
});
