import { describe, expect, it } from 'vitest';
import neighborsText from './province-neighbors.json?raw';
import centersText from './province-centers.json?raw';
import { centerOf, neighborsOf, parseCenters, parseNeighbors } from './provinceGraph';
import { provinces } from './provinces';
import { provinceAt } from './turkeyMap';

const plates = provinces.map(({ plate }) => plate);
// İki dosyanın toplamı için üst sınır (bayt).
const MAX_BYTES = 12 * 1024;

describe('il komşulukları', () => {
  it('81 ilin hepsinin komşusu vardır; kendisi komşusu değildir; sıra artandır', () => {
    expect(plates).toHaveLength(81);
    for (const plate of plates) {
      const list = neighborsOf(plate);
      expect(list.length, String(plate)).toBeGreaterThan(0);
      expect(list).not.toContain(plate);
      expect(list).toEqual([...new Set(list)].sort((a, b) => a - b));
    }
  });

  it('simetriktir', () => {
    for (const plate of plates) {
      for (const other of neighborsOf(plate)) expect(neighborsOf(other), `${plate}-${other}`).toContain(plate);
    }
  });

  it('çizge tek parçadır', () => {
    const seen = new Set([1]);
    const queue = [1];
    for (let plate = queue.pop(); plate !== undefined; plate = queue.pop()) {
      for (const other of neighborsOf(plate)) {
        if (!seen.has(other)) {
          seen.add(other);
          queue.push(other);
        }
      }
    }
    expect(seen.size).toBe(81);
  });

  it('Elazığ: Bingöl, Diyarbakır, Erzincan, Malatya, Tunceli', () => {
    expect(neighborsOf(23)).toEqual([12, 21, 24, 44, 62]);
  });

  it('İstanbul ile Kırklareli komşu değildir; ikisi de Tekirdağ ile komşudur', () => {
    expect(neighborsOf(34)).toEqual([41, 59]);
    expect(neighborsOf(39)).toEqual([22, 59]);
    expect(neighborsOf(59)).toEqual([17, 22, 34, 39]);
  });

  it('bilinmeyen plakada boş liste verir', () => {
    expect(neighborsOf(82)).toEqual([]);
  });
});

describe('il merkezleri', () => {
  it('her merkez kendi ilindedir', () => {
    for (const plate of plates) {
      const { lat, lon } = centerOf(plate);
      expect(provinceAt(lat, lon), String(plate)).toBe(plate);
    }
  });

  it('Elazığ merkezi', () => {
    expect(centerOf(23)).toEqual({ lat: 38.6667, lon: 39.2167 });
  });

  it('bilinmeyen plakada hata verir', () => {
    expect(() => centerOf(82)).toThrow('82');
  });
});

describe('biçim denetimi', () => {
  const neighbors = JSON.parse(neighborsText) as Record<string, number[]>;
  const centers = JSON.parse(centersText) as Record<string, number[]>;

  const without = (data: Record<string, number[]>, plate: string) =>
    Object.fromEntries(Object.entries(data).filter(([key]) => key !== plate));

  it('bozuk komşuluk verisini reddeder', () => {
    expect(() => parseNeighbors(null)).toThrow();
    expect(() => parseNeighbors([])).toThrow();
    const missing = without(neighbors, '1');
    expect(() => parseNeighbors(missing)).toThrow();
    expect(() => parseNeighbors({ ...neighbors, 82: [1] })).toThrow();
    expect(() => parseNeighbors({ ...neighbors, 23: [] })).toThrow('23');
    expect(() => parseNeighbors({ ...neighbors, 23: [23] })).toThrow('23');
    expect(() => parseNeighbors({ ...neighbors, 23: [44, 12] })).toThrow('23');
    expect(() => parseNeighbors({ ...neighbors, 23: ['12'] })).toThrow('23');
    // Tek yönlü komşuluk.
    expect(() => parseNeighbors({ ...neighbors, 23: [12, 21, 24, 44] })).toThrow('62');
    expect(parseNeighbors(neighbors).size).toBe(81);
  });

  it('bozuk merkez verisini reddeder', () => {
    expect(() => parseCenters(null)).toThrow();
    const missing = without(centers, '1');
    expect(() => parseCenters(missing)).toThrow();
    expect(() => parseCenters({ ...centers, 23: [38.6667] })).toThrow('23');
    expect(() => parseCenters({ ...centers, 23: [39.2167, 'x'] })).toThrow('23');
    expect(() => parseCenters({ ...centers, 23: [91, 39] })).toThrow('23');
    expect(parseCenters(centers).size).toBe(81);
  });

  it('iki dosyanın toplamı 12 KB altındadır', () => {
    expect(new TextEncoder().encode(neighborsText + centersText).length).toBeLessThanOrEqual(MAX_BYTES);
  });
});
