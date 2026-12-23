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

  it('ilçe seçili görünümde o ilçenin kayıtlarını çizer, çerçeve ilinkidir; çizimi varsa ilçeyi vurgular', () => {
    const sizeOf = (svg) => /width="(\d+)" height="(\d+)"/.exec(svg).slice(1);
    const whole = sheet('23');
    const plain = sheet('23', 'gezilecek', '--district', 'Palu');
    expect(plain).toContain('3 KAYIT · ');
    expect(sizeOf(plain)).toEqual(sizeOf(whole));

    // Palu'nun uydurma, geniş bir çizimi: kutu ona göre açılır, çizgi ikinci kez (vurguyla) çizilir.
    const d = 'M700 250L760 250L760 290L700 290Z';
    const outline = 'M560 200L600 200L600 230Z';
    const sample = { plate: 23, source: 'x', osmBase: 'x', outline, districts: [{ name: 'Palu', d, lx: 730, ly: 270 }] };
    writeFileSync(join(folder, '23.json'), JSON.stringify(sample));
    const drawn = sheet('23', 'gezilecek', '--districts', folder, '--district', 'Palu');
    expect(drawn.split(`d="${d}"`)).toHaveLength(3);
    expect(sizeOf(drawn)).toEqual(sizeOf(whole));
    const matrix = (svg) => /matrix\(([^ ]+)/.exec(svg)[1];
    expect(Number(matrix(drawn))).toBeLessThan(Number(matrix(plain)));
    expect(() => run('23', 'gezilecek', '--district', 'Yok')).toThrow(/ilçenin kaydı yok: Yok/);
  });

  it('Harita sekmesinin il ve komşuları düzeyini çizer: seçili ilin çizgisi, boyalı ve boyasız illerde adlar', () => {
    const svg = sheet('23', '--neighbors', '--states');
    const { accent, ink, ['on-accent']: onAccent } = paletteOf('light');
    for (const name of ['Elazığ', 'Bingöl', 'Diyarbakır', 'Erzincan', 'Malatya', 'Tunceli']) {
      expect(svg.match(new RegExp(`>${name}</text>`, 'g')), name).toHaveLength(2);
    }
    expect(svg).toMatch(new RegExp(`fill="${onAccent}">Elazığ<`));
    expect(svg).toMatch(new RegExp(`fill="${ink}">[^<]+<`));
    expect(svg.match(new RegExp(`fill="none" stroke="${ink}"`, 'g'))).toHaveLength(1);
    expect(svg).toContain(`fill="${accent}"`);
    expect(svg).not.toContain('<circle ');
    expect(svg).not.toMatch(/var\(|class=|undefined|NaN/);
  });

  it('bilinmeyen il ya da bölümde kullanımını söyler', () => {
    for (const args of [['99'], ['23', 'lezzetler'], ['23', '--theme', 'mavi']]) {
      expect(() => run(...args)).toThrow(/Kullanım: node scripts\/map-sheet\.ts/);
    }
  });
});
