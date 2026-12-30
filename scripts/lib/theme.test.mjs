// Tema renkleri kapalı bir listedir: yeni renk tasarım kararı olmadan eklenmez. Dört takım (açık "Kâğıt atlas", koyu
// "Gece atlası" ve ikisinin yüksek kontrastı) ayrı ayrı denetlenir; yazı ölçeği ve hareket kuralı da buradadır.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { provinces } from '../../src/data/provinces.ts';
import { QUIZ_LENGTH } from '../../src/lib/quiz.ts';
import { serifTextWidth } from '../../src/lib/stampGeometry.ts';
import { widestWordEm } from '../../src/lib/titleFit.ts';
import { strings } from '../../src/strings.ts';
import { PALETTE_SELECTORS, paletteOf, pixelsOf, readRules, ruleOf, themeCss } from './themeCss.testHelper.mjs';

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
  const FIXED = { heading: [28, 34] };
  // Uygulamanın ayarıyla büyümez, sistemin yazı boyuyla büyür ama ekran genişliğinden çıkan tavanı geçmez.
  const CAPPED = {
    title: ['calc(min(44px * var(--text-zoom), var(--content-width) / var(--title-fit-em)) / var(--text-zoom))', '48 / 44'],
    nav: ['calc(min(12px * var(--text-zoom), (var(--safe-width) - 16px) / 4 / var(--nav-fit-em)) / var(--text-zoom))', '16 / 12'],
  };

  const variables = { ...theme, ...ruleOf(':root') };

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

  // Ortak tavan bilerek yoktur: metin sistemin yazı boyuyla (yüzde 200 ve üstü) kısılmadan büyür.
  it('ölçeklenen beş boy sistem çarpanına ve ekran genişliğine bağlı değildir', () => {
    for (const name of Object.keys(SCALED)) {
      for (const value of [theme[`--text-${name}`], theme[`--text-${name}--line-height`]]) {
        expect(value.match(/var\(--[\w-]+/g), name).toEqual(['var(--text-scale']);
        expect(value, name).not.toMatch(/vw|min\(|max\(/);
      }
    }
  });

  it('sığma genişlikleri güvenli alanı ekran gövdesinin ve alt gezinmenin yan dolgusu gibi düşer', () => {
    const root = ruleOf(':root');
    expect([root['--safe-width'], root['--content-width']]).toEqual([
      'calc(100vw - env(safe-area-inset-left) - env(safe-area-inset-right))',
      'calc(var(--safe-width) - 2 * var(--spacing-margin))',
    ]);
    for (const file of ['Screen', 'BottomNav']) {
      const code = readFileSync(new URL(`../../src/components/${file}.tsx`, import.meta.url), 'utf8');
      expect(code, file).toContain('pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]');
    }
  });

  it.each([360, 800])('%ipx’te güvenli alan 0 iken genişlikler ekrandan yalnızca kenar boşluğu kadar dardır', (width) => {
    const margin = Number.parseFloat(variables['--spacing-margin']);
    expect(pixelsOf('--safe-width', width, variables)).toBe(width);
    expect(pixelsOf('--content-width', width, variables)).toBe(width - 2 * margin);
  });

  it('güvenli alan başlığı ve alt gezinme etiketini daraltır', () => {
    const insets = { left: 32, right: 32 };
    const zoomed = { ...variables, '--text-zoom': '2' };
    // Aynı boşluk kadar dar bir ekranla aynı sonuç.
    for (const name of ['--text-title', '--text-nav']) {
      expect(pixelsOf(name, 320, zoomed, insets), name).toBeCloseTo(pixelsOf(name, 256, zoomed), 5);
      expect(pixelsOf(name, 320, zoomed, insets), name).toBeLessThan(pixelsOf(name, 320, zoomed));
    }
  });

  it('il adı, ayrıntı başlığı ve alt gezinme etiketi ölçeklenmez; başka yazı boyu adı yoktur', () => {
    for (const [name, [size, line]] of Object.entries(FIXED)) {
      expect(theme[`--text-${name}`], name).toBe(`${size}px`);
      expect(theme[`--text-${name}--line-height`], name).toBe(`${line}px`);
    }
    const names = Object.keys(theme).filter((property) => /^--text-[a-z]+$/.test(property));
    expect(names.map((property) => property.slice('--text-'.length)).sort()).toEqual(
      [...Object.keys(SCALED), ...Object.keys(FIXED), ...Object.keys(CAPPED)].sort(),
    );
    for (const [name, [size]] of Object.entries(CAPPED)) {
      expect(theme[`--text-${name}`], name).not.toContain('--text-scale');
      expect(theme[`--text-${name}`], name).toBe(size);
    }
  });

  it('başlığın ve alt gezinme etiketinin satır yüksekliği boyuyla orantılıdır', () => {
    for (const [name, [, ratio]] of Object.entries(CAPPED)) {
      expect(theme[`--text-${name}--line-height`], name).toBe(`calc(var(--text-${name}) * ${ratio})`);
    }
  });

  // Sistem çarpanı ölçülene kadar 1'dir; sığma sayıları tek yerde adlıdır.
  it('sistem yazı boyu çarpanı varsayılanda 1’dir; başlık ve etiket için sığma genişlikleri adlıdır', () => {
    const root = ruleOf(':root');
    expect([root['--text-zoom'], root['--title-fit-em'], root['--nav-fit-em']]).toEqual(['1', '5.4', '5.2']);
  });

  it('plaka sütunu ve sayaç hücresi ch ile ölçülür', () => {
    expect(theme['--spacing-plate']).toBe('3.6ch');
    expect(theme['--grid-template-columns-counters']).toBe('repeat(auto-fit, minmax(5.2ch, 1fr))');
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

// Sığma sayısı (--title-fit-em) sabit ekran başlıklarının en geniş sözcüğünü karşılamalıdır. İl sayfası ile ilin pasaport
// sayfasının başlığı il adıdır; onlar adın kendi genişliğiyle sığar (title-word-fit). Gezi kitabının başlığı da
// (BookTitle.tsx: gezi adı ya da yıl) kullanıcı verisidir ve h1'i sınıfı değişkenden alır.
describe('ekran başlıkları tek satıra sığar', () => {
  const src = new URL('../../src/', import.meta.url);
  const sources = readdirSync(src, { recursive: true })
    .map((name) => name.replaceAll('\\', '/'))
    .filter((name) => name.endsWith('.tsx') && !/\.(test|testHelper)\.tsx$/.test(name) && name !== 'screens/book/BookTitle.tsx')
    .map((name) => [name, readFileSync(new URL(name, src), 'utf8')]);
  const headings = sources.flatMap(([file, code]) =>
    [...code.matchAll(/<h1\b[^<]*?\btext-title\b[^<]*?>\s*\{([^<]+?)\}\s*<\/h1>/g)].map((match) => ({ file, code, expression: match[1] })),
  );
  // Başlığın ekranda yazabileceği dizgeler; il adı için boş. Tanınmayan bir ifade testi durdurur.
  const textsOf = ({ file, code, expression }) => {
    if (expression === 'province.name') {
      return [];
    }
    if (expression === 'year') {
      return ['2026'];
    }
    if (expression === 'text.score(score)') {
      return [strings.quiz.score(QUIZ_LENGTH)];
    }
    const path = expression.startsWith('text.')
      ? expression.replace('text', /^const text = (strings\.\w+);$/m.exec(code)?.[1])
      : expression;
    const value = /^strings(\.\w+)+$/.test(path) ? path.split('.').slice(1).reduce((item, key) => item?.[key], strings) : undefined;
    if (typeof value !== 'string') {
      throw new Error(`${file}: "${expression}" başlığının metni bulunamadı`);
    }
    return [value];
  };

  it('text-title kullanan her yer bu denetimin okuduğu bir h1’dir', () => {
    const uses = sources.reduce((sum, [, code]) => sum + (code.match(/\btext-title\b/g)?.length ?? 0), 0);
    expect(headings.length).toBeGreaterThan(20);
    expect(headings).toHaveLength(uses);
  });

  // serifTextWidth başlığın yazı tipi ve kalınlığıdır (Source Serif 4, yarı kalın); gerçeğin altına inmez.
  it('hiçbir sözcük em cinsinden --title-fit-em’i aşmaz', () => {
    const limit = Number(ruleOf(':root')['--title-fit-em']);
    const words = headings.flatMap(textsOf).flatMap((title) => title.split(/\s+/));
    expect(words).toContain(strings.nearby.title);
    expect(words.filter((word) => !(serifTextWidth(word, 1) <= limit))).toEqual([]);
  });
});

describe('il adı başlığı tek satıra sığar', () => {
  const variables = { ...ruleOf('@theme'), ...ruleOf(':root') };
  const fitted = () => ruleOf('@media screen', ['@utility title-word-fit']);
  const margin = Number.parseFloat(variables['--spacing-margin']);
  const SCREENS = [320, 360, 412, 600].flatMap((width) => [0.85, 1, 1.3, 2].map((zoom) => [width, zoom]));
  // Ekranda görünen başlık boyu; word verilmezse öteki ekranlarınki.
  const titlePixels = (width, zoom, word, insets) => {
    const set = { ...variables, '--text-zoom': String(zoom) };
    const own = word === undefined ? {} : { ...fitted(), '--title-word-em': String(word) };
    return pixelsOf('--text-title', width, { ...set, ...own }, insets) * zoom;
  };

  // Yatay tutuşta çentikli telefon: ekran gövdesi iki yandan da dolguludur.
  it('güvenli alan iki yandan 32px iken 640, 740 ve 800px’te yüzde 200 büyütmede 81 ilin en geniş sözcüğü sığar', () => {
    const insets = { left: 32, right: 32 };
    const overflowing = [640, 740, 800].flatMap((width) =>
      provinces
        .filter(({ name }) => {
          const word = Math.max(...name.split(/\s+/).map((part) => serifTextWidth(part, 1)));
          return !(word * titlePixels(width, 2, widestWordEm(name), insets) <= width - 64 - 2 * margin + 1e-6);
        })
        .map(({ name }) => `${name} ${width}px`),
    );
    expect(overflowing).toEqual([]);
  });

  it('adın genişliği verilmezse boy kısa adlardakiyle, yani öteki başlıklarla aynıdır', () => {
    for (const [width, zoom] of SCREENS) {
      const set = { ...variables, '--text-zoom': String(zoom), ...fitted() };
      expect(pixelsOf('--text-title', width, set) * zoom, `${width} ${zoom}`).toBeCloseTo(titlePixels(width, zoom), 5);
    }
  });

  it('81 ilin her birinde adın en geniş sözcüğü her genişlikte ve büyütmede kutuya sığar', () => {
    expect(provinces).toHaveLength(81);
    const overflowing = provinces.flatMap(({ name }) =>
      SCREENS.filter(([width, zoom]) => {
        const word = Math.max(...name.split(/\s+/).map((part) => serifTextWidth(part, 1)));
        return !(word * titlePixels(width, zoom, widestWordEm(name)) <= width - 2 * margin + 1e-6);
      }).map(([width, zoom]) => `${name} ${width}px ${zoom}`),
    );
    expect(overflowing).toEqual([]);
  });

  it('sığan adda boy öteki başlıklarla aynıdır; 412px’te büyütme yokken Kahramanmaraş da 44px’tir', () => {
    const fits = provinces.filter(({ name }) => widestWordEm(name) <= Number(variables['--title-fit-em']));
    expect(fits.length).toBeGreaterThan(70);
    for (const { name } of fits) {
      for (const [width, zoom] of SCREENS) {
        expect(titlePixels(width, zoom, widestWordEm(name)), name).toBeCloseTo(titlePixels(width, zoom), 5);
      }
    }
    expect(titlePixels(412, 1, widestWordEm('Kahramanmaraş'))).toBe(44);
    expect(titlePixels(360, 1, widestWordEm('Kahramanmaraş'))).toBeLessThan(40);
  });

  // Kâğıtta --text-title kökteki nokta ölçüsüdür; yardımcı sınıf onu ezmemelidir.
  it('boy yalnızca ekranda yeniden hesaplanır; satır yüksekliği 48/44 oranındadır', () => {
    expect(ruleOf('@utility title-word-fit')).toEqual({});
    expect(Object.keys(fitted())).toEqual(['--text-title', '--text-title--line-height']);
    expect(fitted()['--text-title--line-height']).toBe(variables['--text-title--line-height']);
  });

  it('il adını başlığa yazan iki ekran da yardımcı sınıfı ve adın ölçüsünü verir; başka ekran vermez', () => {
    const src = new URL('../../src/screens/', import.meta.url);
    const heading = /<h1 className="title-word-fit [^"]*\btext-title\b[^"]*" style=\{titleWordStyle\(province\.name\)\}>\s*\{province\.name\}\s*<\/h1>/;
    const screens = readdirSync(src, { recursive: true }).filter((name) => name.endsWith('.tsx') && !name.includes('.test'));
    const codes = screens.map((name) => [name, readFileSync(new URL(name.replaceAll('\\', '/'), src), 'utf8')]);
    const titled = codes.filter(([, code]) => /<h1\b[^<]*>\s*\{province\.name\}/.test(code)).map(([name]) => name);
    const fittedScreens = codes.filter(([, code]) => heading.test(code)).map(([name]) => name);
    expect(titled.sort()).toEqual(['ProvincePassportScreen.tsx', 'ProvinceScreen.tsx']);
    expect(fittedScreens.sort()).toEqual(titled);
    expect(codes.filter(([, code]) => code.includes('title-word-fit')).map(([name]) => name).sort()).toEqual(titled);
  });
});

describe('dokunma hedefi', () => {
  it('iki adın değeri de 48 pikseldir (Android önerisi 48 dp)', () => {
    const theme = ruleOf('@theme');
    expect(theme['--spacing-touch-min']).toBe('48px');
    expect(theme['--spacing-touch']).toBe('48px');
  });
});
