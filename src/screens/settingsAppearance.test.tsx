// Ayarlar'daki GÖRÜNÜM bölümü: dört çip grubu saklanan ayarı gösterir, dokununca değiştirir. İlk bölüm sunucu tarafı
// çizimle, ikincisi gerçek react-dom istemcisi ve küçük DOM taklidiyle; ayar dosyası bellektedir.
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, page, type FakeNode } from './dom.testHelper';
import { Chip, chipClass } from '../components/Chip';
import { createMemoryAdapter } from '../lib/journal/storage';
import { PREFS_FILE, createPrefsController, type PrefsController } from '../lib/prefs/controller';
import { EMPTY_PREFS, type Appearance, type Prefs } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import { SettingsScreen } from './SettingsScreen';

const GROUPS: [name: string, options: string[]][] = [
  ['TEMA', ['Açık', 'Koyu', 'Telefonla aynı']],
  ['YAZI BOYU', ['Normal', 'Büyük', 'En büyük']],
  ['YÜKSEK KONTRAST', ['Kapalı', 'Açık']],
  ['HAREKET', ['Olağan', 'Azalt']],
];

// initialPrefs verilmezse sağlayıcı yoktur: ayarlar okunmamış sayılır.
function render(prefs?: Prefs): string {
  return renderToStaticMarkup(
    prefs ? (
      <PrefsProvider initialPrefs={prefs}>
        <SettingsScreen />
      </PrefsProvider>
    ) : (
      <SettingsScreen />
    ),
  );
}

function groupMarkup(markup: string, name: string): string {
  return new RegExp(`<div role="group" aria-label="${name}"[^>]*>.*?</div>`).exec(markup)?.[0] ?? '';
}

function chips(markup: string, name: string): { tag: string; text: string }[] {
  return [...groupMarkup(markup, name).matchAll(/(<button [^>]*>)([^<]*)<\/button>/g)].map((m) => ({
    tag: m[1] ?? '',
    text: m[2] ?? '',
  }));
}

const selected = (markup: string) =>
  GROUPS.map(([name]) =>
    chips(markup, name)
      .filter(({ tag }) => tag.includes('aria-pressed="true"'))
      .map(({ text }) => text),
  );

describe('GÖRÜNÜM bölümü', () => {
  it('bölümler sırayla: YEDEK, DIŞA VE İÇE AKTAR, GÖRÜNÜM, YARDIM, KAYNAKLAR, Yenilikler ve SÜRÜM', () => {
    const labels = [...render(EMPTY_PREFS).matchAll(/>(YEDEK|DIŞA VE İÇE AKTAR|GÖRÜNÜM|KAYNAKLAR|Yenilikler|SÜRÜM|YARDIM)</g)].map((m) => m[1]);
    expect(labels).toEqual(['YEDEK', 'DIŞA VE İÇE AKTAR', 'GÖRÜNÜM', 'YARDIM', 'KAYNAKLAR', 'Yenilikler', 'SÜRÜM']);
  });

  it('dört grubun çipleri tasarımdaki metin ve sırayla', () => {
    const markup = render(EMPTY_PREFS);
    expect([...markup.matchAll(/role="group" aria-label="([^"]*)"/g)].map((m) => m[1])).toEqual(GROUPS.map(([name]) => name));
    for (const [name, options] of GROUPS) {
      expect(chips(markup, name).map(({ text }) => text)).toEqual(options);
    }
  });

  it('grubun ekran okuyucu adı, hemen üstünde görünen etiketle aynıdır; her çip durumunu bildirir', () => {
    const markup = render(EMPTY_PREFS);
    for (const [name] of GROUPS) {
      expect(markup).toMatch(new RegExp(`<h3 [^>]*>${name}</h3><div role="group" aria-label="${name}"`));
      for (const { tag } of chips(markup, name)) {
        expect(tag).toMatch(/ aria-pressed="(true|false)"/);
      }
    }
  });

  it('seçim yokken “Açık”, “Normal”, “Kapalı”, “Olağan”; varken saklanan değerler seçilidir', () => {
    const withAppearance = (appearance: Appearance): Prefs => ({ schemaVersion: 1, appearance });
    expect(selected(render(EMPTY_PREFS))).toEqual([['Açık'], ['Normal'], ['Kapalı'], ['Olağan']]);
    expect(selected(render(withAppearance({ theme: 'dark', textSize: 'large', contrast: 'high', motion: 'reduced' })))).toEqual([
      ['Koyu'],
      ['Büyük'],
      ['Açık'],
      ['Azalt'],
    ]);
    expect(selected(render(withAppearance({ theme: 'system', textSize: 'largest', contrast: 'normal', motion: 'normal' })))).toEqual([
      ['Telefonla aynı'],
      ['En büyük'],
      ['Kapalı'],
      ['Olağan'],
    ]);
  });

  it('çipler ortak çiptir (en az 44, sabit genişlik yok); sığmayan alta geçer', () => {
    const markup = render(EMPTY_PREFS);
    for (const [name] of GROUPS) {
      expect(groupMarkup(markup, name)).toMatch(/^<div [^>]*class="[^"]*\bflex-wrap\b/);
      for (const { tag } of chips(markup, name)) {
        expect(tag).toContain(`class="${chipClass(tag.includes('aria-pressed="true"'))}"`);
        expect(tag).toContain('min-h-touch-min');
        expect(tag).not.toMatch(/[" ](min-|max-)?w-|whitespace-nowrap/);
      }
    }
  });

  it('ayarlar okunmadan bütün çipler pasif, okununca etkin', () => {
    for (const [name, options] of GROUPS) {
      const waiting = chips(render(), name).filter(({ tag }) => tag.includes(' disabled=""'));
      expect(waiting).toHaveLength(options.length);
      expect(chips(render(EMPTY_PREFS), name).some(({ tag }) => tag.includes(' disabled=""'))).toBe(false);
    }
  });
});

describe('pasif çip', () => {
  it('soluk çizilir; etkin çipin sınıfı değişmez', () => {
    const chip = (disabled?: boolean) =>
      renderToStaticMarkup(
        <Chip selected={false} disabled={disabled} onClick={() => {}}>
          Koyu
        </Chip>,
      );
    expect(chip(true)).toContain(' disabled=""');
    expect(chip(true)).toContain(`class="${chipClass(false)} disabled:opacity-50"`);
    for (const markup of [chip(), chip(false)]) {
      expect(markup).toContain(`class="${chipClass(false)}"`);
      expect(markup).not.toContain('disabled');
    }
  });
});

describe('çipe dokunma', () => {
  let unmount = () => {};
  afterEach(() => unmount());

  function start(controller: PrefsController) {
    const setAppearance = vi.spyOn(controller, 'setAppearance');
    unmount = mount(
      <PrefsProvider controller={controller}>
        <SettingsScreen />
      </PrefsProvider>,
    );
    return setAppearance;
  }

  function group(name: string): FakeNode {
    return page.descendants().find((node) => node.attributes.get('aria-label') === name) as FakeNode;
  }

  function chip(name: string, text: string): FakeNode {
    return group(name).descendants().find((node) => node.nodeName === 'BUTTON' && node.textContent === text) as FakeNode;
  }

  const tap = (node: FakeNode) => act(async () => void node.dispatch('click'));

  const pressed = () =>
    GROUPS.map(([name]) =>
      group(name)
        .descendants()
        .filter((node) => node.attributes.get('aria-pressed') === 'true')
        .map((node) => node.textContent)
        .join(),
    );

  it('yalnızca o grubun değeri değişir, seçili çip yenilenir ve seçim dosyaya yazılır', async () => {
    const memory = createMemoryAdapter();
    const setAppearance = start(createPrefsController(memory, EMPTY_PREFS));
    const steps: [name: string, text: string, patch: Partial<Appearance>, after: string[]][] = [
      ['TEMA', 'Koyu', { theme: 'dark' }, ['Koyu', 'Normal', 'Kapalı', 'Olağan']],
      ['TEMA', 'Telefonla aynı', { theme: 'system' }, ['Telefonla aynı', 'Normal', 'Kapalı', 'Olağan']],
      ['YAZI BOYU', 'Büyük', { textSize: 'large' }, ['Telefonla aynı', 'Büyük', 'Kapalı', 'Olağan']],
      ['YAZI BOYU', 'En büyük', { textSize: 'largest' }, ['Telefonla aynı', 'En büyük', 'Kapalı', 'Olağan']],
      ['YÜKSEK KONTRAST', 'Açık', { contrast: 'high' }, ['Telefonla aynı', 'En büyük', 'Açık', 'Olağan']],
      ['HAREKET', 'Azalt', { motion: 'reduced' }, ['Telefonla aynı', 'En büyük', 'Açık', 'Azalt']],
      ['TEMA', 'Açık', { theme: 'light' }, ['Açık', 'En büyük', 'Açık', 'Azalt']],
      ['HAREKET', 'Olağan', { motion: 'normal' }, ['Açık', 'En büyük', 'Açık', 'Olağan']],
    ];
    for (const [name, text, patch, after] of steps) {
      await tap(chip(name, text));
      expect(setAppearance).toHaveBeenLastCalledWith(patch);
      expect(pressed()).toEqual(after);
    }
    expect(setAppearance).toHaveBeenCalledTimes(steps.length);
    expect(JSON.parse(memory.files.get(PREFS_FILE) ?? '')).toStrictEqual({
      schemaVersion: 1,
      appearance: { textSize: 'largest', contrast: 'high' },
    });
  });

  it('seçili çipe yeniden dokunmak bir şey yapmaz', async () => {
    const setAppearance = start(createPrefsController(createMemoryAdapter(), EMPTY_PREFS));
    await tap(chip('TEMA', 'Açık'));
    await tap(chip('YAZI BOYU', 'Normal'));
    await tap(chip('YÜKSEK KONTRAST', 'Kapalı'));
    await tap(chip('HAREKET', 'Olağan'));
    expect(setAppearance).not.toHaveBeenCalled();
    await tap(chip('TEMA', 'Koyu'));
    await tap(chip('TEMA', 'Koyu'));
    expect(setAppearance).toHaveBeenCalledTimes(1);
    expect(pressed()).toEqual(['Koyu', 'Normal', 'Kapalı', 'Olağan']);
  });

  it('ekran yeniden kurulmaz: odak dokunulan çipte kalır, durum metni çıkmaz', async () => {
    start(createPrefsController(createMemoryAdapter(), EMPTY_PREFS));
    const before = page.descendants().filter((node) => node.nodeType === 1);
    const text = page.textContent;
    for (const [name, option] of [['TEMA', 'Koyu'], ['YÜKSEK KONTRAST', 'Açık']] as const) {
      const node = chip(name, option);
      node.focus();
      await tap(node);
      expect(page.activeElement).toBe(node);
    }
    const after = page.descendants().filter((node) => node.nodeType === 1);
    expect(after).toHaveLength(before.length);
    expect(after.every((node, index) => node === before[index])).toBe(true);
    expect(page.textContent).toBe(text);
  });

  it('ayarlar okunurken dokunuş yanıtsızdır; okununca saklanan değer seçilir ve çipler açılır', async () => {
    const memory = createMemoryAdapter({ [PREFS_FILE]: '{"schemaVersion":1,"appearance":{"theme":"dark"}}' });
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const setAppearance = start(
      createPrefsController({ ...memory, readText: (name) => gate.then(() => memory.readText(name)) }),
    );
    await tap(chip('TEMA', 'Telefonla aynı'));
    expect(setAppearance).not.toHaveBeenCalled();
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(pressed()).toEqual(['Koyu', 'Normal', 'Kapalı', 'Olağan']);
    await tap(chip('TEMA', 'Telefonla aynı'));
    expect(setAppearance).toHaveBeenCalledExactlyOnceWith({ theme: 'system' });
  });
});
