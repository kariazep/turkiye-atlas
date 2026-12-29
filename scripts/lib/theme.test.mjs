// Tema renkleri kapalı bir listedir: yeni renk tasarım kararı olmadan eklenmez. Dört takım (açık "Kâğıt atlas", koyu
// "Gece atlası" ve ikisinin yüksek kontrastı) ayrı ayrı denetlenir; yazı ölçeği ve hareket kuralı da buradadır.
import { describe, expect, it } from 'vitest';
import { PALETTE_SELECTORS, paletteOf, readRules, ruleOf, themeCss } from './themeCss.testHelper.mjs';

const EXPECTED = {
  light: {
    paper: '#f3eddf',
    'paper-alt': '#ebe3d0',
    divider: '#d9cdb4',
    'map-border': '#5c5a4e',
    'map-border-visited': '#f3eddf',
    track: '#ddd2bc',
    ink: '#22302a',
    'ink-muted': '#5c5a4e',
    accent: '#a8321f',
    'on-accent': '#ffffff',
    'list-navy': '#2f4f7f',
    'list-pine': '#2f6b4a',
    'list-mustard': '#8f6a12',
    'list-purple': '#6f4a86',
    'list-teal': '#1f6f78',
    'list-brown': '#7a4b2e',
  },
  lightHigh: {
    paper: '#f3eddf',
    'paper-alt': '#ebe3d0',
    divider: '#8c8068',
    'map-border': '#3b3a31',
    'map-border-visited': '#f3eddf',
    track: '#c9bc9f',
    ink: '#141c18',
    'ink-muted': '#3b3a31',
    accent: '#8a2414',
    'on-accent': '#ffffff',
    'list-navy': '#1f3a63',
    'list-pine': '#1f4f35',
    'list-mustard': '#66490a',
    'list-purple': '#53346a',
    'list-teal': '#134e56',
    'list-brown': '#5a341d',
  },
  dark: {
    paper: '#18201c',
    'paper-alt': '#212a25',
    divider: '#38443d',
    'map-border': '#aaa695',
    'map-border-visited': '#18201c',
    track: '#2e3933',
    ink: '#ece5d5',
    'ink-muted': '#aaa695',
    accent: '#e47c64',
    'on-accent': '#18201c',
    'list-navy': '#8fb0e0',
    'list-pine': '#86c49f',
    'list-mustard': '#d9b45a',
    'list-purple': '#c3a0dc',
    'list-teal': '#74c3cc',
    'list-brown': '#cfa07e',
  },
  darkHigh: {
    paper: '#0f1512',
    'paper-alt': '#18201c',
    divider: '#7d8a81',
    'map-border': '#d3cebd',
    'map-border-visited': '#0f1512',
    track: '#46544c',
    ink: '#fbf6ea',
    'ink-muted': '#d3cebd',
    accent: '#f39a85',
    'on-accent': '#0f1512',
    'list-navy': '#a9c4ec',
    'list-pine': '#a0d8b5',
    'list-mustard': '#e6c776',
    'list-purple': '#d6bbe9',
    'list-teal': '#93d6dd',
    'list-brown': '#e0b999',
  },
};

const PRINT = '@media print';
const inPrint = (rule) => rule.parents.includes(PRINT);
const colorRules = () => readRules().filter((rule) => Object.keys(rule.declarations).some((property) => property.startsWith('--color-')));

describe('renk takımları', () => {
  it('açık temanın renkleri ve değerleri değişmedi', () => {
    expect(paletteOf('light')).toEqual(EXPECTED.light);
  });

  it.each(['lightHigh', 'dark', 'darkHigh'])('%s takımı on altı adın hepsini tasarımdaki değerle yazar', (name) => {
    expect(paletteOf(name)).toEqual(EXPECTED[name]);
  });

  it.each(Object.keys(PALETTE_SELECTORS))('%s: harita sınırı gidilmemişte ink-muted, gidilmişte paper değerindedir', (name) => {
    const palette = paletteOf(name);
    expect(palette['map-border']).toBe(palette['ink-muted']);
    expect(palette['map-border-visited']).toBe(palette.paper);
  });

  it('renk yalnızca bu dört blokta ve baskıda tanımlanır', () => {
    const owners = colorRules().filter((rule) => !inPrint(rule));
    expect(owners.map((rule) => rule.selector).sort()).toEqual(Object.values(PALETTE_SELECTORS).sort());
    expect(colorRules().filter(inPrint)).toHaveLength(1);
    // Okuyucunun tanımadığı bir biçimde yazılmış renk de listeden kaçmasın.
    expect(themeCss.match(/--color-[\w-]+\s*:/g)).toHaveLength(5 * 16);
  });

  it('görünüm öznitelikleri yalnızca bilinen değerleri alır', () => {
    const used = new Set(themeCss.match(/\[data-(?:theme|contrast|text|motion)[^\]]*\]/g));
    expect([...used].sort()).toEqual([
      "[data-contrast='high']",
      "[data-motion='reduced']",
      "[data-text='large']",
      "[data-text='largest']",
      "[data-theme='dark']",
    ]);
  });

  it('tarayıcının kendi parçaları temaya uyar', () => {
    expect(ruleOf(':root')['color-scheme']).toBe('light');
    expect(ruleOf(PALETTE_SELECTORS.dark)['color-scheme']).toBe('dark');
    // Üçüncüsü baskınındır.
    expect(themeCss.match(/color-scheme:/g)).toHaveLength(3);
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
  const media = '@media (prefers-reduced-motion: reduce)';
  const phoneRules = () => readRules().filter((item) => item.parents.includes(media));
  const appRules = () => readRules().filter((item) => item.selector.includes('data-motion'));

  it('telefonda hareket azaltılmışsa bütün öğelerde canlandırma ve geçiş süresi sıfıra yakındır, kaydırma anidir', () => {
    expect(phoneRules()).toHaveLength(1);
    const [rule] = phoneRules();
    expect(rule.selector).toBe('*, ::before, ::after, ::backdrop');
    expect(rule.declarations).toEqual({
      'animation-duration': '0.01ms !important',
      'animation-iteration-count': '1 !important',
      'transition-duration': '0.01ms !important',
      'scroll-behavior': 'auto !important',
    });
  });

  it('“Azalt” seçiliyken aynı bildirimler kök öğeye ve içindeki her şeye uygulanır', () => {
    expect(appRules()).toHaveLength(1);
    const [rule] = appRules();
    const root = ":root[data-motion='reduced']";
    expect(rule.selector.split(', ')).toEqual([root, `${root} *`, `${root} ::before`, `${root} ::after`, `${root} ::backdrop`]);
    expect(rule.parents).toEqual(['@layer base']);
    expect(rule.declarations).toEqual(phoneRules()[0].declarations);
  });

  it('uygulamadaki “Olağan” telefonun azaltma kuralını kaldırmaz: kural hiçbir özniteliğe bakmaz', () => {
    expect(phoneRules()[0].parents).toEqual(['@layer base', media]);
    expect(themeCss).not.toMatch(/data-motion='normal'|:not\(\[data-motion|no-preference/);
  });

  it('tek canlandırma mühür basışıdır: 250 ms, bir kez, 1,25’ten 1’e, yüzde 20’den 100’e', () => {
    const theme = ruleOf('@theme');
    expect(Object.keys(theme).filter((name) => name.startsWith('--animate-'))).toEqual(['--animate-stamp-press']);
    expect(theme['--animate-stamp-press']).toBe('stamp-press 250ms ease-out');
    const frames = ['@theme', '@keyframes stamp-press'];
    expect(readRules().filter(({ parents }) => parents.at(-1) === frames[1]).map(({ selector }) => selector)).toEqual(['from', 'to']);
    expect(ruleOf('from', frames)).toEqual({ opacity: '0.2', transform: 'scale(1.25)' });
    expect(ruleOf('to', frames)).toEqual({ opacity: '1', transform: 'scale(1)' });
  });
});

describe('baskı', () => {
  const theme = ruleOf('@theme');
  const printRules = readRules().filter(inPrint);
  const [print] = printRules;
  const POINTS = /^\d+(?:\.\d+)?pt$/;

  it('kural, dosyadaki bütün renk takımlarının seçicilerini kapsar ve onlardan sonra gelir', () => {
    // Takımlar dosyadan okunur: yeni bir takım baskıya da yazılmadan bu test geçmez. @theme derlenince :root olur.
    const palettes = colorRules().filter((rule) => !inPrint(rule));
    const selectors = palettes.map(({ selector }) => (selector === '@theme' ? ':root' : selector));
    expect(printRules).toHaveLength(1);
    expect(print.selector.split(', ').sort()).toEqual([...new Set(selectors)].sort());
    // Aynı katmanda ve aynı seçicilerle: sıradaki son kural geçerlidir.
    expect(print.parents).toEqual(['@layer base', PRINT]);
    const rules = readRules();
    const at = (rule) => rules.findIndex((item) => item.selector === rule.selector && inPrint(item) === inPrint(rule));
    expect(palettes.every((rule) => at(rule) < at(print))).toBe(true);
  });

  it('her renk açık takımınkidir, zemin ve gidilmiş il sınırı beyazdır; zemin ve boyalı alanlar olduğu gibi basılır', () => {
    const colors = Object.fromEntries(Object.entries(print.declarations).filter(([name]) => name.startsWith('--color-')));
    expect(colors).toEqual(Object.fromEntries(Object.entries({ ...paletteOf('light'), paper: '#ffffff', 'map-border-visited': '#ffffff' }).map(([name, value]) => [`--color-${name}`, value])));
    expect(print.declarations).toMatchObject({ 'color-scheme': 'light', 'print-color-adjust': 'exact', '-webkit-print-color-adjust': 'exact' });
  });

  it('ölçüler noktadır; yazı boyu seçimi hiçbirini değiştirmez', () => {
    const sizes = Object.entries(print.declarations).filter(([name]) => /^--(?:text|spacing)/.test(name));
    expect(sizes.length).toBeGreaterThan(10);
    for (const [name, value] of sizes) {
      expect(value, name).toMatch(POINTS);
    }
    // Ekranda yazı boyuyla ölçeklenen her adın baskıda kendi değeri vardır.
    const scaled = Object.entries(theme).filter(([, value]) => value.includes('--text-scale')).map(([name]) => name);
    expect(scaled.length).toBeGreaterThan(8);
    expect(scaled.filter((name) => print.declarations[name] === undefined)).toEqual([]);
    expect(themeCss.slice(themeCss.indexOf(PRINT)).slice(0, 2000)).not.toContain('--text-scale');
    // Kapağın öteki ölçüleri de baskının kendisinindir.
    for (const name of ['--spacing', '--spacing-margin', '--spacing-stamp-small', '--text-title', '--text-title--line-height', '--text-heading', '--text-heading--line-height']) {
      expect(print.declarations[name], name).toMatch(POINTS);
    }
    const paperOnly = ['--spacing-stamp-print-many', '--spacing-stamp-print-most', ...['section', 'day'].flatMap((name) => [`--text-print-${name}`, `--text-print-${name}--line-height`])];
    for (const name of paperOnly) {
      expect(theme[name], name).toMatch(POINTS);
    }
  });

  it('kâğıdın boşluğu 16 × 17 milimetredir; sayfa kuralı tektir', () => {
    expect(readRules().filter(({ selector }) => selector.startsWith('@page')).map(({ selector, parents, declarations }) => [selector, parents, declarations])).toEqual([
      ['@page', [], { margin: '16mm 17mm' }],
    ]);
  });
});

describe('dokunma hedefi', () => {
  it('iki adın değeri de 48 pikseldir (Android önerisi 48 dp)', () => {
    const theme = ruleOf('@theme');
    expect(theme['--spacing-touch-min']).toBe('48px');
    expect(theme['--spacing-touch']).toBe('48px');
  });
});
