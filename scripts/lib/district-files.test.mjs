// Depodaki ilçe çizimlerinin içeriği: ilçe sayısı, ilin üstünde durması, kayıtların kendi ilçesine yakınlığı, boyut bütçesi
// ve komşu illerin ortak sınırı. Biçimi src/data/districts.test.ts sınar.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseDistrictMap } from '../../src/data/districtMap.ts';
import { allRecords, readAtlasDir } from './atlas-dir.ts';
import { douglasPeucker } from '../build-turkey-map.mjs';
import { MAX_FILE_BYTES, MAX_TOTAL_BYTES } from './district-batch.mjs';
import { TOTAL_DISTRICTS, expectedDistricts } from './district-counts.mjs';
import { SIMPLIFY_TOLERANCE } from './district-geometry.mjs';
import { districtFileProblems, reportProvince } from './district-report.mjs';

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const FOLDER = 'src/data/districts';
const provinces = readJson('src/data/provinces.json');
const { projection, provinces: shapes } = readJson('src/data/turkey-map.json');
const atlas = readAtlasDir('src/data/atlas');
const readMap = (plate) => parseDistrictMap(readJson(`${FOLDER}/${plate}.json`), plate);

function problemsOf(map) {
  const { plate } = map;
  return districtFileProblems(
    reportProvince({
      province: provinces.find((item) => item.plate === plate),
      map,
      bytes: 0,
      records: allRecords(atlas.find((file) => file.province === plate)),
      projection,
      provincePath: shapes.find((item) => item.plate === plate).d,
    }),
  );
}

// Çizimi sağa kaydırır (harita birimi).
const move = (d, units) => d.replace(/([ML])(-?[\d.]+)/g, (_, command, x) => `${command}${(Number(x) + units).toFixed(2)}`);
const moved = (map, units) => ({
  ...map,
  outline: move(map.outline, units),
  districts: map.districts.map((district) => ({ ...district, d: move(district.d, units), lx: district.lx + units })),
});

// Denize ve yurt dışına kıyısı olmayan iller: dış hatlarının her noktası bir komşunun dış hattında da vardır.
const INLAND = [
  2, 3, 5, 6, 11, 12, 13, 14, 15, 18, 19, 20, 21, 23, 24, 25, 26, 29, 32, 38, 40, 42, 43, 44, 45, 46, 49, 50, 51, 56, 58, 60, 62,
  64, 66, 68, 69, 70, 71, 72, 78, 80,
];

const ringsOf = (d) => d.split('Z').filter(Boolean).map((ring) => ring.slice(1).split('L'));
const edgesOf = (ring) => ring.map((point, index) => [ring.at(index - 1), point].sort());

/**
 * Komşu çizimlerle çelişen iller. İki belirti aranır: iç ilin bir noktası (kıyı ilinin hiçbir noktası) komşularda yok (kayma,
 * başka veri) ya da bir ilin kenarı, iki ucu da komşunun aynı halkasında olduğu hâlde komşuda yok (iki çizimden biri daha kaba
 * sadeleştirilmiş).
 */
function borderMismatches(outlines) {
  const shapes = [...outlines].map(([plate, outline]) => {
    const rings = ringsOf(outline).map((ring) => ({ points: new Set(ring), edges: new Set(edgesOf(ring).map(String)) }));
    return { plate, points: [...new Set(ringsOf(outline).flat())], edges: ringsOf(outline).flatMap(edgesOf), rings };
  });
  const mismatches = new Set();
  for (const shape of shapes) {
    const others = shapes.filter((other) => other !== shape);
    const isShared = (point) => others.some(({ rings }) => rings.some(({ points }) => points.has(point)));
    const tiesIn = INLAND.includes(shape.plate) ? shape.points.every(isShared) : shape.points.some(isShared);
    if (!tiesIn) mismatches.add(shape.plate);
    for (const other of others) {
      const skipsPoint = ([from, to]) =>
        other.rings.some(({ points, edges }) => points.has(from) && points.has(to) && !edges.has(String([from, to])));
      if (shape.edges.some(skipsPoint)) mismatches.add(shape.plate);
    }
  }
  return [...mismatches];
}

// Dış hattı verilen eşikle yeniden sadeleştirir.
const coarser = (d, tolerance) =>
  ringsOf(d)
    .map((ring) => douglasPeucker([...ring, ring[0]].map((point) => point.split(' ').map(Number)), tolerance).slice(0, -1))
    .map((ring) => `M${ring.map((point) => point.join(' ')).join('L')}Z`)
    .join('');

describe('depodaki ilçe çizimleri', () => {
  it('beklenen ilçe sayıları 81 ilde, merkez ilçelerle birlikte 973 tutar', () => {
    const counts = provinces.map(({ plate }) => expectedDistricts(plate));
    expect(counts.every((count) => Number.isInteger(count) && count > 0)).toBe(true);
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(TOTAL_DISTRICTS);
    expect(expectedDistricts(82)).toBeUndefined();
  });

  it.each(readdirSync(FOLDER).map((file) => Number.parseInt(file, 10)))('%i: ilçe sayısı, yeri ve kayıtları tutar', (plate) => {
    expect(problemsOf(readMap(plate))).toEqual([]);
  });

  it('eksik ilçeyi ve kaymış çizimi yakalar', () => {
    const map = readMap(42);
    expect(problemsOf({ ...map, districts: map.districts.slice(1) })).toContain('42 Konya: ilçe sayısı 30, beklenen 31');
    // 40 birim yaklaşık 68, 10 birim yaklaşık 17 kilometredir.
    for (const units of [40, 10, -10]) {
      expect(problemsOf(moved(map, units)).some((problem) => problem.includes('Türkiye haritasındaki ilden')), `${units}`).toBe(true);
    }
    // Daha küçük kaymayı kayıtların uzaklığı gösterir.
    expect(problemsOf(moved(map, 5))).not.toEqual([]);
    expect(problemsOf({ ...map, outline: map.districts[0].d }).some((problem) => problem.includes('alan oranı'))).toBe(true);
  });

  it('81 ilin dosyası vardır; tek dosya ve toplam boyut bütçeyi aşmaz', () => {
    const sizes = provinces.map(({ plate }) => ({ plate, bytes: statSync(`${FOLDER}/${plate}.json`).size }));
    expect(readdirSync(FOLDER)).toHaveLength(sizes.length);
    expect(sizes.filter(({ bytes }) => bytes > MAX_FILE_BYTES)).toEqual([]);
    expect(sizes.reduce((sum, { bytes }) => sum + bytes, 0)).toBeLessThanOrEqual(MAX_TOTAL_BYTES);
  });

  it('bütün iller aynı eşikle sadeleştirilmiştir: komşuların ortak sınırı aynı noktalardan geçer', { timeout: 30_000 }, () => {
    for (const { plate } of provinces) {
      expect(readJson(`data-raw/ilce/${plate}.json`).tolerance, `${plate}`).toBe(SIMPLIFY_TOLERANCE);
    }
    const outlines = new Map(provinces.map(({ plate }) => [plate, readMap(plate).outline]));
    expect(borderMismatches(outlines)).toEqual([]);
    // Biri iç, biri kıyı ili: daha kaba eşik ve kayma yakalanır.
    for (const plate of [23, 22]) {
      expect(borderMismatches(new Map(outlines).set(plate, coarser(outlines.get(plate), 0.3))), `${plate}`).toContain(plate);
      expect(borderMismatches(new Map(outlines).set(plate, move(outlines.get(plate), 1))), `${plate}`).toContain(plate);
    }
  });
});
