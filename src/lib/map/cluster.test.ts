import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas';
import { LOCATED_ROWS } from '../../data/atlas/atlasCount.testHelper';
import { clusterItems, type Mark } from './cluster';
import { FRAME_WIDTH, MIN_MARK_DISTANCE } from './constants';
import { provinceBaseBox, toMapItems, type LocatableRecord } from './items';
import { fitBox, frameFor, toPixel } from './view';

interface Point {
  key: string;
  name: string;
  x: number;
  y: number;
}
const clusterPoints = (points: readonly Point[]) => clusterItems(points, ({ x, y }) => ({ x, y }));
const point = (key: string, x: number, y: number, name = key): Point => ({ key, name, x, y });

// Tekrarlanabilir sözde rastgele sayılar (0 – 1).
function randomSource(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

function randomPoints(count: number, seed: number): Point[] {
  const next = randomSource(seed);
  // Tam sayı konumlar eşit uzaklıkları sıklaştırır.
  return Array.from({ length: count }, (_, i) => point(`k${i}`, Math.round(next() * 312), Math.round(next() * 281)));
}

function shuffled<T>(items: readonly T[], seed: number): T[] {
  const next = randomSource(seed);
  return items
    .map((item) => ({ item, order: next() }))
    .sort((a, b) => a.order - b.order)
    .map(({ item }) => item);
}

// Kuralın düz yazılışı: her adımda bütün çiftlere bakar.
function slowClusters(points: readonly Point[]): string[] {
  const groups = [...points].sort((a, b) => (a.key < b.key ? -1 : 1)).map((item) => ({ keys: [item.key], sx: item.x, sy: item.y }));
  for (;;) {
    let best: [number, number, number] | null = null;
    for (let i = 0; i < groups.length; i += 1) {
      for (let j = i + 1; j < groups.length; j += 1) {
        const [a, b] = [groups[i], groups[j]];
        const distance = (a.sx / a.keys.length - b.sx / b.keys.length) ** 2 + (a.sy / a.keys.length - b.sy / b.keys.length) ** 2;
        if (distance < 44 * 44 && (best === null || distance < best[0])) best = [distance, i, j];
      }
    }
    if (best === null) return groups.map(({ keys }) => [...keys].sort().join(' ')).sort();
    const [, i, j] = best;
    groups[i] = { keys: [...groups[i].keys, ...groups[j].keys], sx: groups[i].sx + groups[j].sx, sy: groups[i].sy + groups[j].sy };
    groups.splice(j, 1);
  }
}

const memberKeys = (marks: readonly Mark<Point>[]) => marks.map(({ members }) => members.map(({ key }) => key).sort().join(' ')).sort();

function expectApart(marks: readonly { x: number; y: number }[], label = ''): void {
  marks.forEach((a, i) => {
    for (const b of marks.slice(i + 1)) {
      expect(Math.hypot(a.x - b.x, a.y - b.y), label).toBeGreaterThanOrEqual(MIN_MARK_DISTANCE - 1e-9);
    }
  });
}

describe('kümeleme', () => {
  it('44 pikselden yakın iki nokta birleşir, tam 44 piksel uzaktakiler ayrı kalır', () => {
    expect(clusterPoints([point('a', 0, 0), point('b', 43.9, 0)])).toHaveLength(1);
    expect(clusterPoints([point('a', 0, 0), point('b', 44, 0)])).toHaveLength(2);
    expect(clusterPoints([])).toEqual([]);
  });

  it('kümenin yeri bütün üyelerinin ortalamasıdır; üyeler ada göre sıralıdır', () => {
    const [mark] = clusterPoints([point('a', 0, 0, 'Çarşı'), point('b', 10, 0, 'Buzluk'), point('c', 20, 30, 'Cami')]);
    expect(mark.x).toBeCloseTo(10, 9);
    expect(mark.y).toBeCloseTo(10, 9);
    expect(mark.members.map(({ name }) => name)).toEqual(['Buzluk', 'Cami', 'Çarşı']);
  });

  it('önce en yakın çift birleşir, eşitlikte kimlik sırası geçer', () => {
    // b ile c daha yakın; ortaları (45) a'dan 45 piksel uzak kalır.
    expect(memberKeys(clusterPoints([point('a', 0, 0), point('b', 40, 0), point('c', 50, 0)]))).toEqual(['a', 'b c']);
    // Eşit aralıkta önce a ile b; ortaları (20) c'den 60 piksel uzaktır.
    expect(memberKeys(clusterPoints([point('c', 80, 0), point('b', 40, 0), point('a', 0, 0)]))).toEqual(['a b', 'c']);
  });

  it('işaretler yukarıdan aşağı, soldan sağa sıralanır', () => {
    const marks = clusterPoints([point('a', 200, 100), point('b', 10, 200), point('c', 10, 100), point('d', 100, 0)]);
    expect(marks.map(({ members }) => members[0].key)).toEqual(['d', 'c', 'a', 'b']);
  });

  it('rastgele noktalarda hiçbir iki işaret yakın kalmaz, her kayıt tam bir işarettedir, sonuç düz kuralla aynıdır', () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      const points = randomPoints(20 + seed * 4, seed);
      const marks = clusterPoints(points);
      expectApart(marks, String(seed));
      expect(marks.flatMap(({ members }) => members.map(({ key }) => key)).sort()).toEqual(points.map(({ key }) => key).sort());
      expect(memberKeys(marks)).toEqual(slowClusters(points));
    }
  });

  it('girdinin sırası sonucu değiştirmez ve girdi değişmez', () => {
    const points = randomPoints(120, 7);
    const copy = structuredClone(points);
    const expected = clusterPoints(points);
    for (const seed of [1, 2, 3]) expect(clusterPoints(shuffled(points, seed))).toEqual(expected);
    expect(points).toEqual(copy);
  });

  it('300 işaret 50 ms altında hesaplanır', () => {
    const points = randomPoints(300, 11);
    clusterPoints(points);
    const start = performance.now();
    for (let i = 0; i < 10; i += 1) clusterPoints(points);
    expect((performance.now() - start) / 10).toBeLessThan(50);
  });
});

// Elazığ'ın atlas kayıtlarına bağlı beklentiler; ilin kayıtları değişince burası ve test adlarındaki sayılar güncellenir.
const REAL = {
  elazig: { all: [24, 6, 3, 2, 1, 1], places: [14, 6, 3, 2, 1, 1], venues: [10], height: 250 },
};

// Çok kaydı birbirine yakın olan il: beklentisi atlastan hesaplanır.
const ISTANBUL = 34;

// Seyrek dağılan ilin örneği: Konya sınırlarında 21 sabit nokta. Atlasa kayıt eklenmesi beklentiyi değiştirmez.
const KONYA = 42;
const KONYA_POINTS: readonly (readonly [lat: number, lon: number])[] = [
  [37.8707, 32.50499], [37.87503, 32.4929], [37.87289, 32.49001], [37.87336, 32.49274], [37.87001, 32.49399],
  [37.86795, 32.49428], [37.92565, 32.41379], [37.66472, 32.21053], [37.66677, 32.82523], [37.7518, 32.86488],
  [38.17427, 33.18345], [37.68343, 31.71862], [37.74317, 31.4387], [37.82553, 31.67461], [37.71068, 31.4963],
  [38.35558, 31.4183], [37.41029, 34.1729], [37.68611, 33.64028], [37.24802, 31.93036], [37.02866, 32.6936],
  [37.8718, 32.5046],
];
const KONYA_SAMPLE: readonly LocatableRecord[] = KONYA_POINTS.map(([lat, lon], index) => ({ id: `ornek-${index}`, name: `Örnek ${index}`, lat, lon }));

describe('gerçek kayıtlar il görünümünde', () => {
  // Kayıtların il görünümündeki pikselleri.
  const pixelsOf = (plate: number, records: readonly LocatableRecord[]): Point[] => {
    const { items } = toMapItems(records, ({ id }) => id);
    const box = provinceBaseBox(plate, items);
    const view = fitBox(box, frameFor(box));
    return items.map((item) => ({ key: item.key, name: item.name, ...toPixel(view, item) }));
  };
  const sizesOf = (plate: number, records: readonly LocatableRecord[]) => {
    const marks = clusterPoints(pixelsOf(plate, records));
    expectApart(marks, String(plate));
    return marks.map(({ members }) => members.length).sort((a, b) => b - a);
  };
  const sizes = (plate: number, pick: 'places' | 'venues' | 'all') => {
    const { places, venues } = atlasByPlate[plate];
    return sizesOf(plate, pick === 'places' ? places : pick === 'venues' ? venues : [...places, ...venues]);
  };
  const total = (counts: readonly number[]) => counts.reduce((sum, size) => sum + size, 0);

  it('Elazığ: 37 kayıt 6 işaret; Gezilecek 6 işaret; Mekânlar tek küme', () => {
    expect(sizes(23, 'all')).toEqual(REAL.elazig.all);
    expect(sizes(23, 'places')).toEqual(REAL.elazig.places);
    expect(sizes(23, 'venues')).toEqual(REAL.elazig.venues);
  });

  it('İstanbul: işaretler kuralın düz yazılışıyla aynıdır, en büyüğü kayıtların yarısından çoğunu toplar', () => {
    const { places, venues } = atlasByPlate[ISTANBUL];
    const points = pixelsOf(ISTANBUL, [...places, ...venues]);
    const located = LOCATED_ROWS.filter(({ plate }) => plate === ISTANBUL);
    expect(points.map(({ key }) => key).sort()).toEqual(located.map(({ key }) => key.slice(key.indexOf(':') + 1)).sort());
    expect(memberKeys(clusterPoints(points))).toEqual(slowClusters(points));
    const counts = sizes(ISTANBUL, 'all');
    expect(counts.length).toBeGreaterThan(1);
    expect(total(counts)).toBe(located.length);
    expect(counts[0]).toBeGreaterThan(located.length / 2);
  });

  it('Konya örneği: 21 nokta 8 işaret', () => {
    const sample = sizesOf(KONYA, KONYA_SAMPLE);
    expect(sample).toHaveLength(8);
    expect(total(sample)).toBe(21);
    // Atlastaki Konya: konumlu her kayıt tek bir işarettedir, işaretler birden çoktur.
    const konya = sizes(KONYA, 'all');
    expect(konya.length).toBeGreaterThan(1);
    expect(total(konya)).toBe(LOCATED_ROWS.filter(({ plate }) => plate === KONYA).length);
  });

  it('çerçeve yüksekliği: Elazığ 250, Konya örneği 314', () => {
    const height = (plate: number, records: readonly LocatableRecord[]) => {
      const { items } = toMapItems(records, ({ id }) => id);
      const { width, height: value } = frameFor(provinceBaseBox(plate, items));
      expect(width).toBe(FRAME_WIDTH);
      return value;
    };
    const { places, venues } = atlasByPlate[23];
    expect(height(23, [...places, ...venues])).toBe(REAL.elazig.height);
    expect(height(KONYA, KONYA_SAMPLE)).toBe(314);
  });
});
