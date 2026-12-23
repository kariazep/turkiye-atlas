// İl komşulukları ve merkezleri üreticisi: depodaki iki dosya, üreticinin çıktısıyla bayt bayt aynıdır.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildCenters,
  buildNeighbors,
  EXTRA_NEIGHBORS,
  loadInputs,
  PICKED_CENTERS,
  REMOVED_NEIGHBORS,
  reportLines,
  serializeCenters,
  serializeNeighbors,
  touchingPairs,
} from './build-province-graph.mjs';

const inputs = loadInputs();
// Haritada yalnızca bir köşe noktasında değen çiftler.
const SINGLE_POINT_PAIRS = [
  [25, 61],
  [31, 79],
  [47, 56],
  [53, 69],
  [72, 73],
];

// Üç kare: 1 ile 2 kenar paylaşır, 1 ile 3 yalnızca köşede değer.
const square = (plate, x, y) => ({ plate, d: `M${x} ${y}L${x + 10} ${y}L${x + 10} ${y + 10}L${x} ${y + 10}Z` });
const shapes = [square(1, 10, 10), square(2, 20, 10), square(3, 0, 20)];

describe('komşuluk kuralı', () => {
  it('en az iki ortak köşe komşuluktur; tek nokta ayrıca bildirilir', () => {
    expect(touchingPairs(shapes)).toEqual({ neighbors: [[1, 2]], singlePoint: [[1, 3]] });
    expect(buildNeighbors(shapes, [], [])).toEqual({ 1: [2], 2: [1], 3: [] });
  });

  it('ekleme tablosu tek noktada değen çifti iki yönlü ekler; başka çifti ve kaynaksız satırı reddeder', () => {
    expect(buildNeighbors(shapes, [{ plates: [1, 3], source: 'örnek' }], [])).toEqual({ 1: [2, 3], 2: [1], 3: [1] });
    expect(() => buildNeighbors(shapes, [{ plates: [2, 3], source: 'örnek' }], [])).toThrow('2-3');
    expect(() => buildNeighbors(shapes, [{ plates: [1, 3], source: '' }], [])).toThrow('kaynak');
  });

  it('çıkarma tablosu komşu çifti iki yönlü siler; komşu olmayan çifti ve gerekçesiz satırı reddeder', () => {
    expect(buildNeighbors(shapes, [], [{ plates: [1, 2], reason: 'örnek' }])).toEqual({ 1: [], 2: [], 3: [] });
    expect(() => buildNeighbors(shapes, [], [{ plates: [1, 3], reason: 'örnek' }])).toThrow('1-3');
    expect(() => buildNeighbors(shapes, [], [{ plates: [1, 2], reason: ' ' }])).toThrow('gerekçe');
  });

  it('çıkarılan iller ilçe çizimlerinde de hiç değmez; İstanbul ile Kırklareli arasına Saray girer', () => {
    const district = (plate) => JSON.parse(readFileSync(`src/data/districts/${plate}.json`, 'utf8'));
    const pointsOf = (d) => new Set(d.match(/-?[\d.]+ -?[\d.]+/g));
    const sharedPoints = (a, b) => [...pointsOf(a)].filter((point) => pointsOf(b).has(point)).length;
    for (const { plates: [a, b] } of REMOVED_NEIGHBORS) expect(sharedPoints(district(a).outline, district(b).outline)).toBe(0);
    expect(REMOVED_NEIGHBORS.map(({ plates }) => plates)).toEqual([[34, 39]]);
    const saray = district(59).districts.find(({ name }) => name === 'Saray');
    for (const plate of [34, 39]) expect(sharedPoints(saray.d, district(plate).outline)).toBeGreaterThan(1);
  });

  it('gerçek haritada tek noktada değen beş çift vardır; 394 yönlü çifte ekleme ve çıkarma tabloları uygulanır', () => {
    expect(touchingPairs(inputs.shapes).singlePoint).toEqual(SINGLE_POINT_PAIRS);
    const count = Object.values(buildNeighbors(inputs.shapes)).reduce((sum, list) => sum + list.length, 0);
    expect(count).toBe(394 + 2 * EXTRA_NEIGHBORS.length - 2 * REMOVED_NEIGHBORS.length);
  });
});

describe('merkez seçimi', () => {
  const item = (qid, instanceOf, label = 'Örnek') => ({ qid, label, lat: 38, lon: 39, instanceOf });
  const pick = (items, picked = {}) => buildCenters([{ plate: 1, name: 'Örnek' }], () => items, picked);

  it('il ve ilçe öğelerini, yerleşim olmayanları ve adı tutmayanları eler', () => {
    const items = [
      item('Q1', ['il']),
      item('Q2', ['ilçe', 'şehir']),
      item('Q3', ['cami']),
      item('Q4', ['şehir'], 'Başka'),
      item('Q5', ['belediye', 'şehir']),
      { ...item('Q6', ['şehir']), lat: null },
    ];
    expect(pick(items)).toMatchObject([{ plate: 1, qid: 'Q5', picked: false }]);
  });

  it('tek aday kalmayınca hata verir; tablodaki QID seçilir', () => {
    expect(() => pick([item('Q1', ['şehir']), item('Q2', ['şehir'])])).toThrow('Örnek');
    expect(() => pick([item('Q2', ['ilçe', 'şehir'])])).toThrow('Örnek');
    expect(pick([item('Q2', ['ilçe', 'şehir'])], { 1: 'Q2' })).toMatchObject([{ qid: 'Q2', picked: true }]);
    expect(() => pick([item('Q2', ['şehir'])], { 1: 'Q9' })).toThrow('Q9');
  });

  it('gerçek veride 81 merkez bulunur; elle seçilenler tabloda yazanlardır', () => {
    const centers = buildCenters(inputs.provinces, inputs.wikidataItems);
    expect(centers).toHaveLength(81);
    expect(centers.filter(({ picked }) => picked).map(({ plate }) => String(plate))).toEqual(Object.keys(PICKED_CENTERS));
  });
});

describe('çıktı', () => {
  it('depodaki iki dosya üreticinin çıktısıyla aynıdır', () => {
    expect(readFileSync('src/data/province-neighbors.json', 'utf8')).toBe(serializeNeighbors(buildNeighbors(inputs.shapes)));
    expect(readFileSync('src/data/province-centers.json', 'utf8')).toBe(
      serializeCenters(buildCenters(inputs.provinces, inputs.wikidataItems)),
    );
  });

  it('rapor 81 ilin satırını, tek noktada değen ve çıkarılan çiftleri yazar', () => {
    const lines = reportLines(inputs);
    expect(lines.filter((line) => /^\| \d+ \|/.test(line))).toHaveLength(81);
    expect(lines.find((line) => line.startsWith('| 23 |'))).toContain('Q174060');
    expect(lines.filter((line) => line.startsWith('- '))).toHaveLength(SINGLE_POINT_PAIRS.length + REMOVED_NEIGHBORS.length);
    expect(lines).toContain('- İstanbul (34) – Kırklareli (39): çıkarma tablosunda');
  });
});
