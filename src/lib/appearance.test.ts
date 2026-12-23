// Görünümün çözülmesi ve uygulanması: <html> öznitelikleri, theme-color etiketi, Android çubukları, telefon tercihi.
// Belge, medya sorgusu, platform ve çubuk eklentisi taklittir.
import { SystemBarsStyle } from '@capacitor/core';
import { describe, expect, it, vi } from 'vitest';
import { applyAppearance, bindAppearance, resolveAppearance, type AppearanceDeps, type AppearanceRoot } from './appearance';
import { createMemoryAdapter } from './journal/storage';
import { EMPTY_JOURNAL } from './journal/model';
import { createPrefsController } from './prefs/controller';
import { DEFAULT_APPEARANCE, EMPTY_PREFS, type Appearance } from './prefs/prefs';

function fakeRoot() {
  const attributes = new Map<string, string>();
  const meta = { content: '#ilk' };
  const root = {
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
    querySelector: (selector: string) =>
      selector === 'meta[name="theme-color"]'
        ? { setAttribute: (name: string, value: string) => void Object.assign(meta, { [name]: value }) }
        : null,
  } as unknown as AppearanceRoot;
  return { root, meta, attributes: () => Object.fromEntries(attributes) };
}

function fakeSystemDark(matches: boolean) {
  const listeners = new Set<() => void>();
  return {
    matches,
    addEventListener: (_type: string, run: () => void) => void listeners.add(run),
    removeEventListener: (_type: string, run: () => void) => void listeners.delete(run),
    change(next: boolean) {
      this.matches = next;
      listeners.forEach((run) => run());
    },
  };
}

function setup(appearance: Partial<Appearance> = {}, { phoneDark = false, native = true } = {}) {
  const page = fakeRoot();
  const systemDark = fakeSystemDark(phoneDark);
  const setStyle = vi.fn<AppearanceDeps['systemBars']['setStyle']>(async () => {});
  const controller = createPrefsController(createMemoryAdapter(), {
    schemaVersion: 1,
    appearance: { ...DEFAULT_APPEARANCE, ...appearance },
  });
  const deps: AppearanceDeps = {
    root: page.root,
    // Zemin rengi uygulanan temaya göre değişir (gerçekte getComputedStyle).
    readPaper: () => ` zemin-${page.attributes()['data-theme'] ?? 'açık'}`,
    systemDark: systemDark as unknown as AppearanceDeps['systemDark'],
    native,
    systemBars: { setStyle },
  };
  return { ...page, systemDark, setStyle, controller, deps };
}

describe('resolveAppearance', () => {
  it.each([
    ['light', false, 'light'],
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    ['dark', true, 'dark'],
    ['system', false, 'light'],
    ['system', true, 'dark'],
  ] as const)('seçim %s, telefon koyu: %s → %s', (theme, systemDark, expected) => {
    expect(resolveAppearance({ theme, textSize: 'large', contrast: 'high', motion: 'normal' }, systemDark)).toEqual({
      theme: expected,
      textSize: 'large',
      contrast: 'high',
      motion: 'normal',
    });
  });

  it('hareket seçimi olduğu gibi geçer', () => {
    expect(resolveAppearance({ ...DEFAULT_APPEARANCE, motion: 'reduced' }, true).motion).toBe('reduced');
  });
});

describe('applyAppearance', () => {
  it('öznitelikleri yazar, varsayılana dönünce kaldırır', () => {
    const { root, attributes } = fakeRoot();
    applyAppearance({ theme: 'dark', contrast: 'high', textSize: 'largest', motion: 'normal' }, root, () => 'renk');
    expect(attributes()).toEqual({ 'data-theme': 'dark', 'data-contrast': 'high', 'data-text': 'largest' });
    applyAppearance({ theme: 'light', contrast: 'normal', textSize: 'large', motion: 'normal' }, root, () => 'renk');
    expect(attributes()).toEqual({ 'data-text': 'large' });
    applyAppearance({ theme: 'light', contrast: 'normal', textSize: 'normal', motion: 'normal' }, root, () => 'renk');
    expect(attributes()).toEqual({});
  });

  it('theme-color etiketine, öznitelikler yazıldıktan sonra okunan zemin rengini yazar', () => {
    const { root, meta, attributes } = fakeRoot();
    applyAppearance({ theme: 'dark', contrast: 'normal', textSize: 'normal', motion: 'normal' }, root, () => ` okunan-${attributes()['data-theme']} `);
    expect(meta.content).toBe('okunan-dark');
  });

  it('zemin rengi okunamazsa etiket eski hâliyle kalır', () => {
    const { root, meta } = fakeRoot();
    applyAppearance({ theme: 'dark', contrast: 'normal', textSize: 'normal', motion: 'normal' }, root, () => '');
    expect(meta.content).toBe('#ilk');
  });
});

describe('bindAppearance', () => {
  it('seçim yokken, telefon koyu olsa da açık temadır', () => {
    const { deps, attributes, setStyle } = setup({}, { phoneDark: true });
    bindAppearance(createPrefsController(createMemoryAdapter(), EMPTY_PREFS), deps);
    expect(attributes()).toEqual({});
    expect(setStyle).toHaveBeenCalledExactlyOnceWith({ style: SystemBarsStyle.Light });
  });

  it('ayar değişince görünüm, zemin rengi ve çubuklar hemen değişir', () => {
    const { deps, controller, attributes, meta, setStyle } = setup();
    bindAppearance(controller, deps);
    expect(meta.content).toBe('zemin-açık');
    void controller.setAppearance({ theme: 'dark', contrast: 'high' });
    expect(attributes()).toEqual({ 'data-theme': 'dark', 'data-contrast': 'high' });
    expect(meta.content).toBe('zemin-dark');
    expect(setStyle.mock.calls).toEqual([[{ style: 'LIGHT' }], [{ style: 'DARK' }]]);
  });

  it('tema aynı kalırken yalnızca yazı boyu değişince uygulanır', () => {
    const { deps, controller, attributes } = setup({ theme: 'dark' });
    bindAppearance(controller, deps);
    void controller.setAppearance({ textSize: 'large' });
    expect(attributes()).toEqual({ 'data-theme': 'dark', 'data-text': 'large' });
  });

  it('tema aynı kalırken yalnızca kontrast değişince uygulanır', () => {
    const { deps, controller, attributes } = setup({ theme: 'dark' });
    bindAppearance(controller, deps);
    void controller.setAppearance({ contrast: 'high' });
    expect(attributes()).toEqual({ 'data-theme': 'dark', 'data-contrast': 'high' });
  });

  it('yalnızca hareket değişince uygulanır; “Olağan”a dönünce öznitelik kalkar, çubuklara dokunulmaz', () => {
    const { deps, controller, attributes, setStyle } = setup({ theme: 'dark' });
    bindAppearance(controller, deps);
    void controller.setAppearance({ motion: 'reduced' });
    expect(attributes()).toEqual({ 'data-theme': 'dark', 'data-motion': 'reduced' });
    void controller.setAppearance({ motion: 'normal' });
    expect(attributes()).toEqual({ 'data-theme': 'dark' });
    expect(setStyle).toHaveBeenCalledTimes(1);
  });

  it('görünümü değiştirmeyen ayar yazımı çubukları yeniden biçimlemez', async () => {
    const { deps, controller, setStyle } = setup({ theme: 'dark' });
    bindAppearance(controller, deps);
    await controller.recordBackup(EMPTY_JOURNAL, '2026-12-22');
    await controller.setAppearance({ textSize: 'large' });
    expect(setStyle).toHaveBeenCalledTimes(1);
  });

  it('telefonla aynı seçiliyken telefonun tercihi değişince görünüm değişir', () => {
    const { deps, controller, systemDark, attributes, setStyle } = setup({ theme: 'system' });
    bindAppearance(controller, deps);
    expect(attributes()).toEqual({});
    systemDark.change(true);
    expect(attributes()).toEqual({ 'data-theme': 'dark' });
    expect(setStyle).toHaveBeenLastCalledWith({ style: SystemBarsStyle.Dark });
    systemDark.change(false);
    expect(attributes()).toEqual({});
  });

  it.each(['light', 'dark'] as const)('tema %s seçiliyken telefonun tercihinin etkisi yoktur', (theme) => {
    const { deps, controller, systemDark, attributes, setStyle } = setup({ theme });
    bindAppearance(controller, deps);
    const before = attributes();
    systemDark.change(true);
    expect(attributes()).toEqual(before);
    systemDark.change(false);
    expect(attributes()).toEqual(before);
    expect(setStyle).toHaveBeenCalledTimes(1);
  });

  it('tarayıcıda çubuk eklentisi çağrılmaz', () => {
    const { deps, controller, systemDark, attributes, setStyle } = setup({ theme: 'system' }, { native: false });
    bindAppearance(controller, deps);
    systemDark.change(true);
    expect(attributes()).toEqual({ 'data-theme': 'dark' });
    expect(setStyle).not.toHaveBeenCalled();
  });

  it('çubuk eklentisi hata verse de görünüm uygulanır, hata yukarı çıkmaz', async () => {
    const failures: AppearanceDeps['systemBars']['setStyle'][] = [
      () => Promise.reject(new Error('eklenti yok')),
      () => {
        throw new Error('eklenti yok');
      },
    ];
    for (const setStyle of failures) {
      const { deps, controller, attributes } = setup({ theme: 'dark' });
      expect(() => bindAppearance(controller, { ...deps, systemBars: { setStyle } })).not.toThrow();
      // Yakalanmayan söz reddi olsaydı Vitest koşuyu düşürürdü.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(attributes()).toEqual({ 'data-theme': 'dark' });
    }
  });

  it('bağ koparılınca ne ayar ne telefon tercihi görünümü değiştirir', () => {
    const { deps, controller, systemDark, attributes } = setup({ theme: 'system' });
    bindAppearance(controller, deps)();
    systemDark.change(true);
    void controller.setAppearance({ theme: 'dark' });
    expect(attributes()).toEqual({});
  });
});
