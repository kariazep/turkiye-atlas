import { describe, expect, it } from 'vitest';
import { createProvinceAt, createProvinceContains, projectPoint, unprojectPoint, type ProvinceShapes } from './provinceGeometry';
import { provinceAt, provinceContains, toMapPoint, turkeyMap } from './turkeyMap';

// İki komşu kare: 1. il x 10 – 20, 2. il x 20 – 30; ikisi de y 10 – 20.
const squares: ProvinceShapes = {
  projection: { minLon: 26, maxLat: 42, scale: 10, lonScale: 0.8 },
  provinces: [
    { plate: 1, d: 'M10 10L20 10L20 20L10 20Z' },
    { plate: 2, d: 'M20 10L30 10L30 20L20 20Z' },
  ],
};

const latLonAt = (x: number, y: number): [number, number] => {
  const { lat, lon } = unprojectPoint(squares.projection, x, y);
  return [lat, lon];
};

describe('projectPoint', () => {
  it('kuzeybatı köşesini kenar payına, bir enlem derecesini ölçek kadar aşağıya koyar', () => {
    const { minLon, maxLat, scale, lonScale } = turkeyMap.projection;
    expect(projectPoint(turkeyMap.projection, maxLat, minLon)).toEqual([8, 8]);
    const [x, y] = toMapPoint(maxLat - 1, minLon + 1);
    expect(x).toBeCloseTo(8 + scale * lonScale, 9);
    expect(y).toBeCloseTo(8 + scale, 9);
  });

  it('ters işlev aynı koordinatı geri verir', () => {
    const [x, y] = toMapPoint(38.6667, 39.2167);
    const back = unprojectPoint(turkeyMap.projection, x, y);
    expect(back.lat).toBeCloseTo(38.6667, 9);
    expect(back.lon).toBeCloseTo(39.2167, 9);
  });

  it('provinceContains ile aynı yeri hesaplar: çevrilen nokta karenin içindeyse il içerir', () => {
    const contains = createProvinceContains(squares);
    for (let lat = 39.5; lat < 42; lat += 0.13) {
      for (let lon = 26; lon < 29.5; lon += 0.17) {
        const [x, y] = projectPoint(squares.projection, lat, lon);
        expect(contains(1, lat, lon, 0), `${lat} ${lon}`).toBe(x >= 10 && x <= 20 && y >= 10 && y <= 20);
      }
    }
  });
});

describe('provinceAt', () => {
  const at = createProvinceAt(squares);

  it('noktayı içeren ili verir; komşu ilin payı araya girmez', () => {
    expect(at(...latLonAt(19.9, 15))).toBe(1);
    expect(at(...latLonAt(20.1, 15))).toBe(2);
  });

  it('hiçbir il içermiyorsa en yakınını, 6 birimden uzaktaysa null verir', () => {
    expect(at(...latLonAt(18, 23))).toBe(1);
    expect(at(...latLonAt(22, 23))).toBe(2);
    expect(at(...latLonAt(35.9, 15))).toBe(2);
    expect(at(...latLonAt(36.1, 15))).toBeNull();
  });

  it('gerçek haritada sınıra yakın merkezleri kendi ilinde bulur; komşusu da payla içerdiği hâlde', () => {
    // Isparta, Manisa ve Batman merkezleri.
    const centers: [number, number, number][] = [
      [32, 37.7667, 30.55],
      [45, 38.6119, 27.4264],
      [72, 37.8833, 41.1333],
    ];
    for (const [plate, lat, lon] of centers) {
      expect(provinceAt(lat, lon), String(plate)).toBe(plate);
      expect(turkeyMap.provinces.filter((province) => provinceContains(province.plate, lat, lon)).length).toBeGreaterThan(1);
    }
  });

  it('kaba çizginin dışında kalan Çanakkale ve Tekirdağ merkezlerini en yakın ilden bulur', () => {
    for (const [plate, lat, lon] of [
      [17, 40.15, 26.4],
      [59, 40.9833, 27.5167],
    ]) {
      expect(turkeyMap.provinces.filter((province) => provinceContains(province.plate, lat, lon, 0))).toEqual([]);
      expect(provinceAt(lat, lon)).toBe(plate);
    }
  });

  it('açık denizde ve sınırın uzağında null verir', () => {
    expect(provinceAt(36, 30)).toBeNull();
    expect(provinceAt(33.5, 44)).toBeNull();
  });
});
