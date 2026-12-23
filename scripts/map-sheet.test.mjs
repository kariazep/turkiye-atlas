// Harita föyü: betik gerçekten Node ile çalıştırılır, yazdığı SVG okunur.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { paletteOf } from './lib/themeCss.testHelper.mjs';

const script = fileURLToPath(new URL('./map-sheet.ts', import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'harita-foyu-'));
afterAll(() => rmSync(folder, { recursive: true }));

const run = (...args) => execFileSync(process.execPath, [script, ...args, '--out', folder], { encoding: 'utf8', stdio: 'pipe' }).trim();
const sheet = (...args) => readFileSync(run(...args), 'utf8');

describe('harita föyü', () => {
  it('ilin haritasını tek başına açılan bir SVG olarak yazar: sayı satırı, işaretler, adlar, ölçek çubuğu', () => {
    const svg = sheet('23');
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" [^>]+>[\s\S]+<\/svg>\n$/);
    for (const text of ['27 KAYIT · 6 İŞARET', '>14<', '>Elazığ<', '>Palu<', '>50 km<']) {
      expect(svg).toContain(text);
    }
    expect(svg.match(/<circle /g)).toHaveLength(6);
    // Tema ve sınıf bağı yok: bütün renkler çözülmüştür.
    expect(svg).not.toMatch(/var\(|class=|undefined|NaN/);
    expect(svg).toContain(paletteOf('light').paper);
  });

  it('koyu temayı, yaklaşmış görünümü ve verilen ilçe çizimini çizer', () => {
    const d = 'M560 200L600 200L600 230Z';
    const sample = { plate: 23, source: 'x', osmBase: 'x', outline: d, districts: [{ name: 'Örnek İlçe', d, lx: 710, ly: 260 }] };
    writeFileSync(join(folder, '23.json'), JSON.stringify(sample));
    const svg = sheet('23', 'gezilecek', '--districts', folder, '--theme', 'dark');
    expect(svg).toContain(`d="${d}"`);
    expect(svg).toContain('>Örnek İlçe<');
    expect(svg).toContain(paletteOf('dark').paper);
    expect(svg).not.toContain(paletteOf('light').paper);
    expect(sheet('23', 'gezilecek', '--zoom', '1', '--states')).toContain('14 KAYIT · 5 İŞARET');
  });

  it('bilinmeyen il ya da bölümde kullanımını söyler', () => {
    for (const args of [['99'], ['23', 'lezzetler'], ['23', '--theme', 'mavi']]) {
      expect(() => run(...args)).toThrow(/Kullanım: node scripts\/map-sheet\.ts/);
    }
  });
});
