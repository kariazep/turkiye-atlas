// Damga föyü: betik gerçekten Node ile çalıştırılır, yazdığı SVG'ler okunur.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STAMP_PIXELS } from '../src/lib/stampGeometry.ts';
import { paletteOf, ruleOf } from './lib/themeCss.testHelper.mjs';

const script = fileURLToPath(new URL('./stamp-sheet.ts', import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'damga-foyu-'));
const count = (text, part) => text.split(part).length - 1;
let sheets = {};

beforeAll(() => {
  const paths = execFileSync(process.execPath, [script, '--out', folder], { encoding: 'utf8' }).trim().split('\n');
  sheets = Object.fromEntries(paths.map((path) => [basename(path, '.svg'), readFileSync(path, 'utf8')]));
}, 30_000);
afterAll(() => rmSync(folder, { recursive: true }));

describe('damga föyü', () => {
  it('büyük damgaları, küçük damgaları ve boş çerçeveleri açık ve koyu takımda yazar', () => {
    expect(Object.keys(sheets).sort()).toEqual(
      ['damga-buyuk', 'damga-buyuk-dark', 'damga-cerceve', 'damga-cerceve-dark', 'damga-kucuk', 'damga-kucuk-dark'],
    );
    for (const [name, svg] of Object.entries(sheets)) {
      expect(svg, name).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" [^>]+>[\s\S]+<\/svg>\n$/);
      expect(svg, name).not.toMatch(/var\(|class=|undefined|NaN|currentColor/);
      expect(svg, name).toContain(paletteOf(name.endsWith('dark') ? 'dark' : 'light').paper);
    }
  });

  it('her föyde 81 il vardır; damgalar vurgu, çerçeveler ikincil yazı rengindedir', () => {
    for (const [suffix, team] of [['', 'light'], ['-dark', 'dark']]) {
      const { accent, 'ink-muted': muted } = paletteOf(team);
      expect(count(sheets[`damga-buyuk${suffix}`], `<path fill="${accent}"`)).toBe(81);
      expect(count(sheets[`damga-kucuk${suffix}`], `<path fill="${accent}"`)).toBe(81);
      // Küçük föyde başlanmış ve gidilmemiş ilin çerçevesi yan yanadır.
      expect(count(sheets[`damga-kucuk${suffix}`], `<path fill="none" stroke="${muted}"`)).toBe(162);
      expect(count(sheets[`damga-kucuk${suffix}`], '<g opacity="0.45">')).toBe(81);
      expect(count(sheets[`damga-cerceve${suffix}`], `<path fill="none" stroke="${muted}"`)).toBe(81);
    }
  });
});

it('damga boyları temadakiyle tutar', () => {
  const theme = ruleOf('@theme');
  expect(theme['--spacing-stamp']).toBe(`${STAMP_PIXELS.large}px`);
  expect(theme['--spacing-stamp-small']).toBe(`${STAMP_PIXELS.small}px`);
});
