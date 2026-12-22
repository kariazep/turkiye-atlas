// Tema renkleri kapalı bir listedir: yeni renk tasarım kararı olmadan eklenmez. Dört takım (açık "Kâğıt atlas", koyu
// "Gece atlası" ve ikisinin yüksek kontrastı) ayrı ayrı denetlenir; yazı ölçeği ve hareket kuralı da buradadır.
import { describe, expect, it } from 'vitest';
import { PALETTE_SELECTORS, paletteOf, readRules, ruleOf, themeCss } from './themeCss.testHelper.mjs';

const EXPECTED = {
  light: {
    paper: '#f3eddf',
    'paper-alt': '#ebe3d0',
    divider: '#d9cdb4',
    track: '#ddd2bc',
    ink: '#22302a',
    'ink-muted': '#5c5a4e',
    accent: '#a8321f',
    'on-accent': '#ffffff',
  },
  lightHigh: {
    paper: '#f3eddf',
    'paper-alt': '#ebe3d0',
    divider: '#8c8068',
    track: '#c9bc9f',
    ink: '#141c18',
    'ink-muted': '#3b3a31',
    accent: '#8a2414',
    'on-accent': '#ffffff',
  },
  dark: {
    paper: '#18201c',
    'paper-alt': '#212a25',
    divider: '#38443d',
    track: '#2e3933',
    ink: '#ece5d5',
    'ink-muted': '#aaa695',
    accent: '#e47c64',
    'on-accent': '#18201c',
  },
  darkHigh: {
    paper: '#0f1512',
    'paper-alt': '#18201c',
    divider: '#7d8a81',
    track: '#46544c',
    ink: '#fbf6ea',
    'ink-muted': '#d3cebd',
    accent: '#f39a85',
    'on-accent': '#0f1512',
  },
};

describe('renk takımları', () => {
  it('açık temanın renkleri ve değerleri değişmedi', () => {
    expect(paletteOf('light')).toEqual(EXPECTED.light);
  });

  it.each(['lightHigh', 'dark', 'darkHigh'])('%s takımı sekiz adın sekizini de tasarımdaki değerle yazar', (name) => {
    expect(paletteOf(name)).toEqual(EXPECTED[name]);
  });

  it('renk yalnızca bu dört blokta tanımlanır', () => {
    const owners = readRules().filter((rule) => Object.keys(rule.declarations).some((property) => property.startsWith('--color-')));
    expect(owners.map((rule) => rule.selector).sort()).toEqual(Object.values(PALETTE_SELECTORS).sort());
    // Okuyucunun tanımadığı bir biçimde yazılmış renk de listeden kaçmasın.
    expect(themeCss.match(/--color-[\w-]+\s*:/g)).toHaveLength(32);
  });

  it('görünüm öznitelikleri yalnızca bilinen değerleri alır', () => {
    const used = new Set(themeCss.match(/\[data-(?:theme|contrast|text)[^\]]*\]/g));
    expect([...used].sort()).toEqual([
      "[data-contrast='high']",
      "[data-text='large']",
      "[data-text='largest']",
      "[data-theme='dark']",
    ]);
  });

  it('tarayıcının kendi parçaları temaya uyar', () => {
    expect(ruleOf(':root')['color-scheme']).toBe('light');
    expect(ruleOf(PALETTE_SELECTORS.dark)['color-scheme']).toBe('dark');
    expect(themeCss.match(/color-scheme:/g)).toHaveLength(2);
  });
});

describe('yazı ölçeği', () => {
  const theme = ruleOf('@theme');
  // Ölçeklenen adlar: bugünkü boy ve satır yüksekliği (piksel).
  const SCALED = { item: [19, 24], hook: [16, 24], body: [14, 20], meta: [13, 18], label: [12, 16] };
  const FIXED = { title: [44, 48], heading: [28, 34], nav: [12, 16] };

  // "calc(19px * var(--text-scale))" → ölçekteki piksel; başka biçim NaN verir.
  const pixels = (value, scale) => Number(/^calc\((\d+)px \* var\(--text-scale\)\)$/.exec(value)?.[1]) * scale;

  it('üç basamak 1, 1,15 ve 1,3 katıdır', () => {
    expect(ruleOf(':root')['--text-scale']).toBe('1');
    expect(ruleOf(":root[data-text='large']")).toEqual({ '--text-scale': '1.15' });
    expect(ruleOf(":root[data-text='largest']")).toEqual({ '--text-scale': '1.3' });
    expect(themeCss.match(/--text-scale\s*:/g)).toHaveLength(3);
  });

  it('kayıt adı, kanca, gövde, ek bilgi ve etikette boy ile satır yüksekliği birlikte ölçeklenir', () => {
    for (const [name, [size, line]] of Object.entries(SCALED)) {
      for (const scale of [1, 1.15, 1.3]) {
        expect(pixels(theme[`--text-${name}`], scale), name).toBeCloseTo(size * scale, 5);
        expect(pixels(theme[`--text-${name}--line-height`], scale), name).toBeCloseTo(line * scale, 5);
      }
    }
  });

  it('il adı, ayrıntı başlığı ve alt gezinme etiketi ölçeklenmez; başka yazı boyu adı yoktur', () => {
    for (const [name, [size, line]] of Object.entries(FIXED)) {
      expect(theme[`--text-${name}`], name).toBe(`${size}px`);
      expect(theme[`--text-${name}--line-height`], name).toBe(`${line}px`);
    }
    const names = Object.keys(theme).filter((property) => /^--text-[a-z]+$/.test(property));
    expect(names.map((property) => property.slice('--text-'.length)).sort()).toEqual(
      [...Object.keys(SCALED), ...Object.keys(FIXED)].sort(),
    );
  });

  it('alt gezinme 68 pikseldir: öğe 52, üstte ve altta 8', () => {
    expect(theme['--spacing-nav-item']).toBe('52px');
    expect(theme['--spacing-bottom-nav']).toBe('68px');
  });
});

describe('hareket', () => {
  it('telefonda hareket azaltılmışsa bütün öğelerde canlandırma ve geçiş süresi sıfıra yakındır, kaydırma anidir', () => {
    const media = '@media (prefers-reduced-motion: reduce)';
    const rule = readRules().find((item) => item.parents.at(-1) === media);
    expect(rule?.selector).toBe('*, ::before, ::after, ::backdrop');
    expect(rule?.declarations).toEqual({
      'animation-duration': '0.01ms !important',
      'animation-iteration-count': '1 !important',
      'transition-duration': '0.01ms !important',
      'scroll-behavior': 'auto !important',
    });
  });
});
