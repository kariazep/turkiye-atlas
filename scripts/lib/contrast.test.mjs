// Dört renk takımının kontrastı (WCAG 2): renkler theme.css'ten okunur, oran burada hesaplanır.
import { describe, expect, it } from 'vitest';
import { PALETTE_SELECTORS, paletteOf } from './themeCss.testHelper.mjs';

function luminance(hex) {
  const parts = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(hex);
  if (!parts) {
    throw new Error(`Renk altı haneli onaltılık olmalı: ${hex}`);
  }
  const [red, green, blue] = parts.slice(1).map((part) => {
    const channel = parseInt(part, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one, other) {
  const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

// [yazı, zemin]
const TEXT_PAIRS = [
  ['ink', 'paper'],
  ['ink', 'paper-alt'],
  ['ink-muted', 'paper'],
  ['ink-muted', 'paper-alt'],
  ['accent', 'paper'],
  ['accent', 'paper-alt'],
  ['on-accent', 'accent'],
  // Geri al ve hata çubuğu: mürekkep zemin üstünde kâğıt rengi yazı.
  ['paper', 'ink'],
];
const UI_PAIRS = [['accent', 'track']];
// Ayırıcı çizgi yalnızca yüksek kontrastta tek başına seçilebilir olmak zorundadır.
const HIGH_UI_PAIRS = [
  ['divider', 'paper'],
  ['divider', 'paper-alt'],
];


// Haritanın parçaları. Altlık "paper-alt", il sınırının dışı "paper"dır; iğnenin ve kümenin kendi dolgusu vardır.
// Parçaların bu adları kullandığını src/components/mapView.test.tsx sınar.
const GROUNDS = ['paper-alt', 'paper'];
const onGrounds = (part, color) => GROUNDS.map((ground) => [part, color, ground]);
// [parça, yazı, zemin]
const MAP_TEXTS = [
  ['küme sayısı', 'ink', 'paper-alt'],
  ['durak numarası, gitmedim ve istiyorum', 'ink', 'paper'],
  ['durak numarası, gittim', 'on-accent', 'accent'],
  ...onGrounds('ilçe ve il adı', 'ink-muted'),
  ['Harita sekmesinde boyasız ilin adı', 'ink', 'paper-alt'],
  ['Harita sekmesinde boyalı ilin adı', 'on-accent', 'accent'],
  ['ölçek yazısı', 'ink', 'paper'],
];
// [parça, renk, zemin]
const MAP_SHAPES = [
  ...onGrounds('gitmedim iğnesinin çerçevesi', 'ink'),
  ['gitmedim ve istiyorum iğnesinin simgesi', 'ink', 'paper'],
  ...onGrounds('istiyorum iğnesinin çerçevesi ve köşe noktası', 'accent'),
  ...onGrounds('gittim iğnesinin dolgusu', 'accent'),
  ['gittim iğnesinin simgesi', 'on-accent', 'accent'],
  ...onGrounds('kümenin çerçevesi', 'ink'),
  ...onGrounds('seçili halka', 'ink'),
  ...onGrounds('konum noktası ve halkası', 'accent'),
  ...onGrounds('kesikli çizgi ve daire', 'ink'),
  ...onGrounds('ilin ve seçili ilçenin dış çizgisi', 'ink'),
  ['il merkezinin karesi', 'ink', 'paper-alt'],
  ['ölçek çubuğu', 'ink', 'paper'],
];

// Harita il sınırı (WCAG 1.4.11): her sınır komşu olduğu dolguya karşı seçilir. Gidilmemiş ilin dışı kıyıda "paper"dır;
// il haritasının (MapGround) tek dolgusu "paper-alt"tır. Gidilmiş ile gidilmemiş dolgunun arası da sınanır: o kenarı
// hangi çizgi üstte kalırsa kalsın dolgu farkı ayırır.
const BORDER_SHAPES = [
  ['gidilmemiş il sınırı ve il haritasının alanları', 'map-border', 'paper-alt'],
  ['gidilmemiş ilin kıyısı', 'map-border', 'paper'],
  ['gidilmiş il sınırı', 'map-border-visited', 'accent'],
  ['gidilmiş ve gidilmemiş dolgu', 'accent', 'paper-alt'],
];

// Damga ve boş çerçeve (sayfada ve basılı hücrede ikinci zeminin üstünde de çizilir), çubuk ve yılın haritası.
// Bilgi taşımayan çizgilerde eşik aranmaz: gidilmemiş ilin soluk çerçevesi (durum metinle yazılıdır) ve Defterim
// kutularının çerçevesi. Parçaların bu adları kullandığını kendi testleri sınar (stamp, barRow,
// year).
const STAMP_SHAPES = [
  ...onGrounds('damga', 'accent'),
  ...onGrounds('başlanmış ilin boş çerçevesi', 'ink-muted'),
  ['çubuğun dolu bölümü, boş bölümünün yanında', 'accent', 'track'],
  ...onGrounds('çubuğun dolu bölümü', 'accent'),
  ...onGrounds('yılın haritasında gidilen il', 'accent'),
];

// Liste renkleri yalnızca karede kullanılır (a11y-static.test.mjs); kare iki zeminin üstünde de durur.
const LIST_COLORS = ['navy', 'pine', 'mustard', 'purple', 'teal', 'brown'];
const LIST_SHAPES = [...LIST_COLORS.map((color) => `list-${color}`), 'ink-muted'].flatMap((color) => onGrounds('listenin karesi', color));

// Anahtar: basılı satırın zemini "paper-alt"tır. Parçaların bu adları kullandığını src/components/switch.test.tsx sınar.
const SWITCH_SHAPES = [
  ...onGrounds('açık anahtarın oluğu', 'accent'),
  ['açık anahtarın topuzu', 'on-accent', 'accent'],
  ...onGrounds('kapalı anahtarın çerçevesi ve topuzu', 'ink-muted'),
];

const cases = Object.keys(PALETTE_SELECTORS).flatMap((name) => {
  const high = name.endsWith('High');
  return [
    ...TEXT_PAIRS.map((pair) => [name, ...pair, high ? 7 : 4.5]),
    ...[...UI_PAIRS, ...(high ? HIGH_UI_PAIRS : [])].map((pair) => [name, ...pair, 3]),
  ];
});

const mapCases = Object.keys(PALETTE_SELECTORS).flatMap((name) => [
  ...MAP_TEXTS.map((item) => [name, ...item, name.endsWith('High') ? 7 : 4.5]),
  ...MAP_SHAPES.map((item) => [name, ...item, 3]),
]);

const stampCases = Object.keys(PALETTE_SELECTORS).flatMap((name) => STAMP_SHAPES.map((item) => [name, ...item, 3]));

const borderCases = Object.keys(PALETTE_SELECTORS).flatMap((name) => BORDER_SHAPES.map((item) => [name, ...item, 3]));

const listCases = Object.keys(PALETTE_SELECTORS).flatMap((name) => LIST_SHAPES.map((item) => [name, ...item, 3]));

const switchCases = Object.keys(PALETTE_SELECTORS).flatMap((name) => SWITCH_SHAPES.map((item) => [name, ...item, 3]));

function expectContrast(name, front, back, minimum) {
  const palette = paletteOf(name);
  const ratio = contrast(palette[front], palette[back]);
  expect(ratio, `${name}: ${front} ${palette[front]} / ${back} ${palette[back]}`).toBeGreaterThanOrEqual(minimum);
}

describe('kontrast', () => {
  it('oran bilinen örneklerde doğrudur', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#ffffff', '#ffffff')).toBe(1);
    // Beyaz üstünde 4,5'i geçen en açık gri.
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  it.each(cases)('%s: %s ile %s en az %s', (name, front, back, minimum) => {
    expectContrast(name, front, back, minimum);
  });

  it.each(stampCases)('pasaport, %s: %s (%s ile %s) en az %s', (name, _part, front, back, minimum) => {
    expectContrast(name, front, back, minimum);
  });

  it.each(borderCases)('il sınırı, %s: %s (%s ile %s) en az %s', (name, _part, front, back, minimum) => {
    expectContrast(name, front, back, minimum);
  });

  it.each(listCases)('liste, %s: %s (%s ile %s) en az %s', (name, _part, front, back, minimum) => {
    expectContrast(name, front, back, minimum);
  });

  it.each(switchCases)('anahtar, %s: %s (%s ile %s) en az %s', (name, _part, front, back, minimum) => {
    expectContrast(name, front, back, minimum);
  });

  it.each(mapCases)('harita, %s: %s (%s ile %s) en az %s', (name, _part, front, back, minimum) => {
    expectContrast(name, front, back, minimum);
  });
});
