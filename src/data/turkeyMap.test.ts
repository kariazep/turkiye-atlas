import { describe, expect, it } from 'vitest';
import rawTurkeyMap from './turkey-map.json';
import turkeyMapText from './turkey-map.json?raw';
import { provinces } from './provinces';
import { atlasByPlate } from './atlas';
import { isValidPathData, parseTurkeyMap, provinceContains, turkeyMap } from './turkeyMap';

// Hazırlanan dosya için üst sınır (bayt).
const MAX_BYTES = 120 * 1024;

describe('Türkiye haritası verisi', () => {
  it('tam 81 il içerir; plakalar 1..81 birer kez ve sıralı', () => {
    expect(turkeyMap.provinces).toHaveLength(81);
    const plates = turkeyMap.provinces.map((province) => province.plate);
    expect(plates).toEqual(Array.from({ length: 81 }, (_, i) => i + 1));
    expect(new Set(plates).size).toBe(81);
  });

  it('il listesindeki 81 plakayla birebir eşleşir', () => {
    expect(turkeyMap.provinces.map((province) => province.plate)).toEqual(provinces.map((province) => province.plate));
  });

  it('her yol boş değil, M ile başlar, Z ile biter ve yalnızca mutlak M, L, Z komutları içerir', () => {
    for (const province of turkeyMap.provinces) {
      expect(province.d.length, String(province.plate)).toBeGreaterThan(0);
      expect(province.d.startsWith('M'), String(province.plate)).toBe(true);
      expect(province.d.endsWith('Z'), String(province.plate)).toBe(true);
      expect(province.d.replace(/[0-9. ]/g, '').replace(/[MLZ]/g, ''), String(province.plate)).toBe('');
      expect(isValidPathData(province.d), String(province.plate)).toBe(true);
      // Her halkada en az üç nokta.
      for (const ring of province.d.split('Z').filter(Boolean)) {
        expect(ring.split('L').length, String(province.plate)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('viewBox sayısal; genişlik 1000; bütün noktalar ve etiket noktaları içeride', () => {
    expect(turkeyMap.viewBox).toMatch(/^0 0 \d+ \d+$/);
    expect(turkeyMap.width).toBe(1000);
    expect(turkeyMap.height).toBeGreaterThan(0);
    expect(turkeyMap.height).toBeLessThan(turkeyMap.width);
    for (const province of turkeyMap.provinces) {
      expect(province.lx).toBeGreaterThan(0);
      expect(province.lx).toBeLessThan(turkeyMap.width);
      expect(province.ly).toBeGreaterThan(0);
      expect(province.ly).toBeLessThan(turkeyMap.height);
      for (const [x, y] of [...province.d.matchAll(/(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])])) {
        expect(x >= 0 && x <= turkeyMap.width && y >= 0 && y <= turkeyMap.height, `${province.plate}: ${x} ${y}`).toBe(true);
      }
    }
  });

  it('kaynak bilgisi yazılıdır; il adı ya da başka öznitelik taşınmaz', () => {
    expect(turkeyMap.source).toBe('Natural Earth 10m Admin-1 (kamu malı)');
    expect(turkeyMap.sourceCommit).toBe('ca96624');
    expect(Object.keys(rawTurkeyMap).sort()).toEqual(['projection', 'provinces', 'source', 'sourceCommit', 'viewBox']);
    for (const province of rawTurkeyMap.provinces) {
      expect(Object.keys(province).sort()).toEqual(['d', 'lx', 'ly', 'plate']);
    }
  });

  it('dosya 120 KB altındadır', () => {
    expect(new TextEncoder().encode(turkeyMapText).length).toBeLessThan(MAX_BYTES);
  });

  it('doğrulayıcı bozuk veriyi reddeder', () => {
    const valid = rawTurkeyMap as unknown as { provinces: Record<string, unknown>[] } & Record<string, unknown>;
    const withProvince = (index: number, patch: Record<string, unknown>) => ({
      ...valid,
      provinces: valid.provinces.map((province, i) => (i === index ? { ...province, ...patch } : province)),
    });
    expect(() => parseTurkeyMap(null)).toThrow();
    expect(() => parseTurkeyMap({ ...valid, viewBox: '0 0 x 400' })).toThrow();
    expect(() => parseTurkeyMap({ ...valid, provinces: valid.provinces.slice(1) })).toThrow();
    expect(() => parseTurkeyMap({ ...valid, projection: undefined })).toThrow('izdüşüm');
    for (const key of ['minLon', 'maxLat', 'scale', 'lonScale']) {
      expect(() => parseTurkeyMap({ ...valid, projection: { ...rawTurkeyMap.projection, [key]: null } }), key).toThrow('izdüşüm');
    }
    expect(() => parseTurkeyMap({ ...valid, projection: { ...rawTurkeyMap.projection, scale: 0 } })).toThrow('izdüşüm');
    expect(() => parseTurkeyMap(withProvince(0, { d: '' }))).toThrow();
    expect(() => parseTurkeyMap(withProvince(0, { d: 'M1 1L2 2' }))).toThrow();
    expect(() => parseTurkeyMap(withProvince(0, { d: 'm1 1l2 2l3 3z' }))).toThrow();
    expect(() => parseTurkeyMap(withProvince(0, { lx: 5000 }))).toThrow();
    expect(() => parseTurkeyMap(withProvince(4, { plate: 6 }))).toThrow();
    expect(parseTurkeyMap(valid).provinces).toHaveLength(81);
  });
});

describe('provinceContains', () => {
  it('Elazığ merkezindeki nokta Elazığ içindedir, Malatya içinde değildir', () => {
    expect(provinceContains(23, 38.6743, 39.2232)).toBe(true);
    expect(provinceContains(44, 38.6743, 39.2232)).toBe(false);
  });

  it('sınırın dışındaki nokta yalnızca pay kadar yakınsa kabul edilir', () => {
    // Haritanın en doğu noktasının (x = 992) doğusu: 5 birim ve 7 birim ötesi.
    const { minLon, maxLat, scale, lonScale } = turkeyMap.projection;
    const toLatLon = (x: number, y: number): [number, number] => [maxLat - (y - 8) / scale, minLon + (x - 8) / (lonScale * scale)];
    const east = turkeyMap.provinces
      .flatMap(({ plate, d }) => [...d.matchAll(/(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)/g)].map((m) => ({ plate, x: Number(m[1]), y: Number(m[2]) })))
      .reduce((best, point) => (point.x > best.x ? point : best));
    expect(east.x).toBe(992);
    const near = toLatLon(east.x + 5, east.y);
    expect(provinceContains(east.plate, ...near)).toBe(true);
    expect(provinceContains(east.plate, ...near, 4)).toBe(false);
    const far = toLatLon(east.x + 7, east.y);
    expect(provinceContains(east.plate, ...far)).toBe(false);
    expect(provinceContains(east.plate, ...far, 8)).toBe(true);
  });

  it('bilinmeyen plaka false döner', () => {
    expect(provinceContains(82, 38.6743, 39.2232)).toBe(false);
  });

  it('81 ilin koordinatlı bütün kayıtları kendi ilindedir', () => {
    const outside: string[] = [];
    let checked = 0;
    for (const atlas of Object.values(atlasByPlate)) {
      for (const { id, lat, lon } of [...atlas.places, ...atlas.venues]) {
        if (lat === null || lon === null) continue;
        checked += 1;
        if (!provinceContains(atlas.province, lat, lon)) outside.push(id);
      }
    }
    expect(checked).toBeGreaterThan(1000);
    expect(outside).toEqual([]);
  });
});
