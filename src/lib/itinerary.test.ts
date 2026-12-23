// Rotanın sıralaması, uzaklıkları ve bağlantı bölümleri. Kesin hesap, bütün sıraları deneyen karşılaştırmayla sınanır.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index.ts';
import { stopIndex, stopsOf } from '../data/atlas/stops';
import { distanceKm, formatDistance, type Coordinates } from './distance';
import { EXACT_STOPS, legsOf, linkParts, orderStops, totalKm, type RoutePoint } from './itinerary';
import { CENTER, FROM_CENTER, FROM_FIRST } from './itinerary.sample.testHelper';
import { MAX_STOPS_PER_LINK } from './maps';
import { MAX_ROUTE_STOPS } from './prefs/savedRoute';

const keys = (stops: readonly RoutePoint[]) => stops.map(({ key }) => key);
const lengthFrom = (origin: Coordinates | null, stops: readonly Coordinates[]) => totalKm(origin === null ? stops : [origin, ...stops]);

function permutations<T>(items: readonly T[]): T[][] {
  return items.length === 0 ? [[]] : items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}

// Sabit tohumlu üreteç (mulberry32).
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function randomPoints(count: number, next: () => number): RoutePoint[] {
  return Array.from({ length: count }, (_, index) => ({ key: `yer:${index}`, lat: 36 + next() * 6, lon: 26 + next() * 18 }));
}
function shuffled<T>(items: readonly T[], next: () => number): T[] {
  return items.map((item) => ({ item, at: next() })).sort((a, b) => a.at - b.at).map(({ item }) => item);
}
// En yakına giderek kurulan sıra.
function greedy(stops: readonly RoutePoint[], origin: Coordinates | null): RoutePoint[] {
  const left = [...stops];
  const order = origin === null ? left.splice(0, 1) : [];
  while (left.length > 0) {
    const from = order[order.length - 1] ?? origin;
    const near = left.reduce((best, stop) => (distanceKm(from, stop) < distanceKm(from, best) ? stop : best));
    order.push(...left.splice(left.indexOf(near), 1));
  }
  return order;
}

describe('örnek rota', () => {
  it('ilk durak yerinde kalır; ötekiler hangi sırayla eklenirse eklensin en kısa sıra aynıdır', () => {
    const [first, ...others] = stopsOf(FROM_FIRST, atlasByPlate);
    for (const rest of permutations(others)) {
      expect(keys(orderStops([first, ...rest], null))).toEqual(FROM_FIRST);
    }
    const ordered = stopsOf(FROM_FIRST, atlasByPlate);
    expect(legsOf(ordered).map((leg) => leg && formatDistance(leg))).toEqual([null, '4,2 km', '46,3 km', '66,7 km', '53,5 km', '32,9 km']);
    expect(totalKm(ordered)).toBeCloseTo(203.6, 1);
  });

  it('bulunulan yerden: sıra konuma göre kurulur, toplam ilk durağa olan uzaklığı saymaz', () => {
    const next = seeded(5);
    for (let time = 0; time < 20; time += 1) {
      expect(keys(orderStops(shuffled(stopsOf(FROM_FIRST, atlasByPlate), next), CENTER))).toEqual(FROM_CENTER);
    }
    const ordered = stopsOf(FROM_CENTER, atlasByPlate);
    expect(totalKm(ordered)).toBeCloseTo(164.3, 1);
    expect(distanceKm(CENTER, ordered[0])).toBeCloseTo(42.9, 1);
  });
});

describe('kesin sıralama', () => {
  it('2 ile 7 durakta bütün sıraları denemekle aynı uzunluğu bulur', () => {
    const next = seeded(42);
    for (let count = 2; count <= 7; count += 1) {
      for (let time = 0; time < 6; time += 1) {
        const [origin, ...stops] = randomPoints(count + 1, next);
        const [first, ...others] = stops;
        const best = (from: Coordinates | null, orders: RoutePoint[][]) => Math.min(...orders.map((order) => lengthFrom(from, order)));
        expect(lengthFrom(origin, orderStops(stops, origin)), `${count} durak`).toBeCloseTo(best(origin, permutations(stops)), 6);
        const fixed = orderStops(stops, null);
        expect(fixed[0]).toBe(first);
        expect(lengthFrom(null, fixed), `${count} durak, ilki sabit`).toBeCloseTo(best(null, permutations(others).map((rest) => [first, ...rest])), 6);
      }
    }
  });

  it('12 durağa kadar kullanılır: yaklaşık kuralın takıldığı örnekte de en kısa sıra bulunur', () => {
    // Birbirine iki uçtan yaklaşan bir çizgi: en yakına giden sıra sona kalan uca geri döner.
    const line = [0, 1, -1.1, 3.2, -3.3, 7.6, -7.7, 9, -9, 10, -10, 11].map((lon, index) => ({ key: `yer:${String(index).padStart(2, '0')}`, lat: 39, lon: 33 + lon / 2 }));
    expect(line).toHaveLength(EXACT_STOPS);
    const byLon = [...line].sort((a, b) => a.lon - b.lon);
    const west = { lat: 39, lon: 27 };
    expect(orderStops(line, west)).toEqual(byLon);
    expect(lengthFrom({ lat: 39, lon: 33.4 }, orderStops(line, { lat: 39, lon: 33.4 }))).toBeLessThan(lengthFrom({ lat: 39, lon: 33.4 }, greedy(line, { lat: 39, lon: 33.4 })));
  });

  it('eşit uzunlukta sıralar arasında anahtarı önce gelen seçilir', () => {
    // Başlangıcın iki yanında, eşit uzaklıkta iki durak ve üst üste iki durak.
    const origin = { lat: 39, lon: 33 };
    const pair = [
      { key: 'yer:b', lat: 39, lon: 33.5 },
      { key: 'yer:a', lat: 39, lon: 32.5 },
    ];
    expect(keys(orderStops(pair, origin))).toEqual(['yer:a', 'yer:b']);
    expect(keys(orderStops([...pair].reverse(), origin))).toEqual(['yer:a', 'yer:b']);
    const same = ['yer:c', 'mekan:c', 'yer:a'].map((key) => ({ key, lat: 40, lon: 30 }));
    expect(keys(orderStops(same, origin))).toEqual(['mekan:c', 'yer:a', 'yer:c']);
  });
});

describe('uzun rota', () => {
  it('13 durak ve üstünde sonuç en yakına giderek kurulan sıradan uzun değildir, sıraya bağlı değildir', () => {
    const next = seeded(7);
    for (const count of [EXACT_STOPS + 1, 20, MAX_ROUTE_STOPS]) {
      let shorter = 0;
      for (let time = 0; time < 10; time += 1) {
        const [origin, ...stops] = randomPoints(count + 1, next);
        for (const from of [origin, null]) {
          const ordered = orderStops(stops, from);
          expect(keys(ordered).sort()).toEqual(keys(stops).sort());
          const [got, simple] = [lengthFrom(from, ordered), lengthFrom(from, greedy(stops, from))];
          expect(got).toBeLessThanOrEqual(simple + 1e-6);
          shorter += Number(got < simple - 1e-6);
          const again = from === null ? [stops[0], ...shuffled(stops.slice(1), next)] : shuffled(stops, next);
          expect(orderStops(again, from)).toEqual(ordered);
        }
      }
      expect(shorter, `${count} durak`).toBeGreaterThan(0);
    }
  });

  it('30 gerçek durakta ve kesin hesabın sınırında kısa sürer', () => {
    const all = [...stopIndex(atlasByPlate).values()];
    const pick = (count: number) => Array.from({ length: count }, (_, index) => all[index * 37]);
    const median = (stops: readonly RoutePoint[]) => {
      const times = Array.from({ length: 9 }, () => {
        const start = performance.now();
        orderStops(stops, CENTER);
        return performance.now() - start;
      });
      return times.sort((a, b) => a - b)[4];
    };
    expect(median(pick(MAX_ROUTE_STOPS))).toBeLessThan(50);
    expect(median(pick(EXACT_STOPS))).toBeLessThan(50);
  });
});

describe('kısa ve boş rota', () => {
  it('durak yokken ve tek durakta sıralanacak bir şey yoktur; verilen dizi değişmez', () => {
    const [one, two] = stopsOf(FROM_FIRST, atlasByPlate);
    expect(orderStops([], CENTER)).toEqual([]);
    expect(orderStops([], null)).toEqual([]);
    expect(orderStops([one], CENTER)).toEqual([one]);
    expect(legsOf([one])).toEqual([null]);
    expect(totalKm([one])).toBe(0);
    const given = Object.freeze([two, one]);
    expect(orderStops(given, null)).toEqual([two, one]);
  });
});

describe('bağlantı bölümleri', () => {
  const stops = Array.from({ length: MAX_ROUTE_STOPS }, (_, index) => index + 1);
  const ranges = (count: number, max?: number) => linkParts(stops.slice(0, count), max).map(({ from, to }) => [from, to]);

  it('sabit kadar durak bir bölümdür', () => {
    expect(ranges(0, 10)).toEqual([]);
    expect(ranges(1, 10)).toEqual([[1, 1]]);
    expect(ranges(10, 10)).toEqual([[1, 10]]);
    expect(ranges(11, 10)).toEqual([[1, 10], [11, 11]]);
    expect(ranges(23, 10)).toEqual([[1, 10], [11, 20], [21, 23]]);
    expect(ranges(11, 4)).toEqual([[1, 4], [5, 8], [9, 11]]);
    expect(linkParts(stops.slice(0, 5), 4).map((part) => part.stops)).toEqual([[1, 2, 3, 4], [5]]);
  });

  it('verilmezse bağlantının sınırı geçerlidir; hiçbir durak kaybolmaz', () => {
    const parts = linkParts(stops);
    expect(parts).toHaveLength(Math.ceil(MAX_ROUTE_STOPS / MAX_STOPS_PER_LINK));
    expect(parts.flatMap((part) => part.stops)).toEqual(stops);
  });
});
