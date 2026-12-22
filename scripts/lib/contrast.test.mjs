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

const cases = Object.keys(PALETTE_SELECTORS).flatMap((name) => {
  const high = name.endsWith('High');
  return [
    ...TEXT_PAIRS.map((pair) => [name, ...pair, high ? 7 : 4.5]),
    ...[...UI_PAIRS, ...(high ? HIGH_UI_PAIRS : [])].map((pair) => [name, ...pair, 3]),
  ];
});

describe('kontrast', () => {
  it('oran bilinen örneklerde doğrudur', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#ffffff', '#ffffff')).toBe(1);
    // Beyaz üstünde 4,5'i geçen en açık gri.
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  it.each(cases)('%s: %s ile %s en az %s', (name, front, back, minimum) => {
    const palette = paletteOf(name);
    const ratio = contrast(palette[front], palette[back]);
    expect(ratio, `${name}: ${front} ${palette[front]} / ${back} ${palette[back]}`).toBeGreaterThanOrEqual(minimum);
  });
});
