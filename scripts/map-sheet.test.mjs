// Harita föyü: betik gerçekten Node ile çalıştırılır, yazdığı SVG okunur. Yanlış kullanım süreç başlatmadan sınanır.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { rowsAlong, rowsWithin } from '../src/data/atlas/atlasCount.testHelper.ts';
import { paletteOf } from './lib/themeCss.testHelper.mjs';
import { PLACE_ICON_PATHS, VENUE_ICON_PATHS } from '../src/components/kindIconPaths.ts';
import { iconPath, main } from './map-sheet.ts';

const script = fileURLToPath(new URL('./map-sheet.ts', import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'harita-foyu-'));
afterAll(() => rmSync(folder, { recursive: true }));

const run = (...args) => execFileSync(process.execPath, [script, ...args, '--out', folder], { encoding: 'utf8', stdio: 'pipe' }).trim();
const sheet = (...args) => readFileSync(run(...args), 'utf8');

// Çizilen kayıt işaretleri: kümede üye sayısı, tek kayıtta 1. Konum noktasının ve halkasının çizgisi başka renktedir.
function memberCounts(svg) {
  const marks = svg.match(new RegExp(`<circle [^>]+ stroke="${paletteOf('light').ink}"`, 'g'));
  const clusters = [...svg.matchAll(/font-size="13" font-weight="600"[^>]*>(\d+)</g)].map(([, count]) => Number(count));
  return [...clusters, ...Array(marks.length - clusters.length).fill(1)];
}
// Sayı satırı verilen kayıtlarındır ve işaretler bütün kayıtları gösterir.
function expectCounts(svg, rows) {
  const members = memberCounts(svg);
  expect(members.reduce((sum, count) => sum + count, 0)).toBe(rows.length);
  expect(svg).toContain(`>${rows.length} KAYIT · ${members.length} İŞARET<`);
}

// Süreç başlatmak, bütün testler aynı anda koşarken birkaç saniye sürebilir; Yakınımda ayrıca Vite yükler.
const SLOW = 30_000;

describe('harita föyü', { timeout: SLOW }, () => {
  it('ilin haritasını tek başına açılan bir SVG olarak yazar: sayı satırı, işaretler, adlar, ölçek çubuğu', () => {
    const svg = sheet('23');
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" [^>]+>[\s\S]+<\/svg>\n$/);
    for (const text of ['27 KAYIT · 6 İŞARET', '>14<', '>Elazığ<', '>Palu<', '>50 km<']) {
      expect(svg).toContain(text);
    }
    expect(svg.match(/<circle /g)).toHaveLength(6);
    // Ölçek çubuğu çizimin altındadır: çerçeve 312 piksel genişliğinde, yazının yeri onun yüksekliğinden sonradır.
    const height = Number(/<clipPath id="cerceve"><rect width="312" height="([\d.]+)"/.exec(svg)[1]);
    expect(Number(/ y="([\d.]+)"[^>]*>50 km</.exec(svg)[1])).toBeGreaterThan(height);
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

  it('çizilen il hattı Türkiye haritasındaki çokgenden taşsa da görünümün içindedir; çerçeve değişmez', () => {
    const outline = 'M600 190L780 190L780 290L600 290Z';
    const sample = { plate: 23, source: 'x', osmBase: 'x', outline, districts: [{ name: 'Palu', d: outline, lx: 730, ly: 270 }] };
    writeFileSync(join(folder, '23.json'), JSON.stringify(sample));
    const svg = sheet('23', 'gezilecek', '--districts', folder);
    const [scale, , , , left] = /matrix\(([^)]+)\)/.exec(svg)[1].split(' ').map(Number);
    expect(600 * scale + left).toBeCloseTo(22, 6);
    expect(780 * scale + left).toBeCloseTo(312 - 22, 6);
    expect(svg).toContain('<rect width="312" height="250"/>');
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

  it("Rotam'ın haritasını çizer: durak sırasıyla numaralar, birleşen duraklar ve kesikli çizgi", () => {
    const ids = ['harput-kalesi', 'buzluk-magarasi', 'keban-baraji', 'hazar-golu', 'palu-kalesi-ve-eski-palu', 'golan-kaplicalari'].map((id) => `23-${id}`);
    const svg = sheet('--route', ids.join(','));
    for (const text of ['6 KAYIT · 5 İŞARET', '>1+<', '>3<', '>4<', '>5<', '>6<']) {
      expect(svg).toContain(text);
    }
    const [, points] = /<polyline points="([^"]+)"[^>]*stroke-dasharray/.exec(svg);
    expect(points.split(' ')).toHaveLength(6);
    expect(sheet('--route', ids[0])).not.toContain('<polyline');
    expect(() => run('--route', `${ids[0]},23-yok`)).toThrow(/durak var: 23-yok/);
    expect(() => run('23', '--route', ids[0])).toThrow(/Kullanım/);
  }, 30_000);

  const near = ['--near', '38.6667,39.2167'];

  it('Yakınımda haritasını ekranın kayıtlarıyla çizer: konum noktası, yarıçap dairesi, il çokgenleri', () => {
    const svg = sheet(...near, '--radius', '100');
    expectCounts(svg, rowsWithin({ lat: 38.6667, lon: 39.2167 }, 100));
    for (const text of ['<ellipse ', `fill="${paletteOf('light').accent}"`, '>Elazığ<', '>Malatya<']) {
      expect(svg).toContain(text);
    }
    // Konum kümenin altında kalır: noktası ve halkası işaretlerden önce çizilir.
    const { accent } = paletteOf('light');
    const circles = svg.match(/<circle [^>]+>/g);
    expect(circles[1]).toContain(`fill="${accent}"`);
    expect(circles[0]).toContain(`fill="none" stroke="${accent}"`);
    expect(svg).not.toMatch(/undefined|NaN/);
  });

  it('Yakınımda haritasında yarıçap verilmezse 20 km; dosyası olan ilin ilçe çizimi kullanılır', () => {
    const d = 'M560 200L600 200L600 230Z';
    const sample = { plate: 23, source: 'x', osmBase: 'x', outline: d, districts: [{ name: 'Örnek İlçe', d, lx: 710, ly: 260 }] };
    writeFileSync(join(folder, '23.json'), JSON.stringify(sample));
    const svg = sheet(...near, '--districts', folder);
    expect(svg).toContain('24 KAYIT · 6 İŞARET');
    expect(svg).toContain(`d="${d}"`);
  });

  it('Yol üstü haritasını ekranın zinciri ve kayıtlarıyla çizer: güzergâh çizgisi ve illerin adları', () => {
    const svg = sheet('--corridor', '23,6');
    // Zincir: Elazığ, Malatya, Sivas, Yozgat, Kırıkkale, Ankara; yakınlık verilmezse 25 km.
    expectCounts(svg, rowsAlong([23, 44, 58, 66, 71, 6], 25));
    for (const text of ['<polyline ', ...['Elazığ', 'Malatya', 'Sivas', 'Yozgat', 'Kırıkkale', 'Ankara'].map((name) => `>${name}<`)]) {
      expect(svg).toContain(text);
    }
    expect(/points="([^"]+)"/.exec(svg)[1].split(' ')).toHaveLength(6);
    // Çizgi adların altındadır: adı kesmez.
    expect(svg.indexOf('<polyline ')).toBeLessThan(svg.indexOf('>Elazığ<'));
    expect(svg).not.toMatch(/undefined|NaN/);
  });

  it('işaretin simgesi yerde türe, mekânda role göredir; mekânın türü yazılınca da değişmez', () => {
    expect(iconPath({ kind: 'kale' })).toBe(PLACE_ICON_PATHS.kale);
    expect(iconPath({ foods: ['23-lezzet'] })).toBe(VENUE_ICON_PATHS['yeme-icme']);
    expect(iconPath({ foods: [], kind: 'kebap' })).toBe(VENUE_ICON_PATHS['yeme-icme']);
    expect(iconPath({ foods: [], kind: 'urun', role: 'satis' })).toBe(VENUE_ICON_PATHS.satis);
  });

  it('bilinmeyen il ya da bölümde kullanımını söyler', async () => {
    const mixed = [['23', '--radius', '5'], ['23', '--neighbors', '--district', 'Palu'], [...near, '--neighbors'], [...near, '--district', 'Palu']];
    for (const args of [['99'], ['99', '--neighbors'], ['23', 'lezzetler'], ['23', '--theme', 'mavi'], ['--near', '38.6'], ['--near', '38.6,39.2', '--radius', 'x'], ['--corridor', '23'], ['--corridor', '23,99'], ['--corridor', '23,6', ...near], ['--corridor', '23,6', '--route', '23-harput-kalesi'], ...mixed]) {
      await expect(main(args), args.join(' ')).rejects.toThrow(/Kullanım: node scripts\/map-sheet\.ts/);
    }
  });
});
