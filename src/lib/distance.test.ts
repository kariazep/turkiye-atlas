import { describe, expect, it } from 'vitest';
import { distanceKm, formatDistance, sortByDistance } from './distance';

describe('distanceKm', () => {
  it('ekvatorda 1 boylam derecesi yaklaşık 111,195 km', () => {
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(111.195, 2);
  });

  it('Ankara ile İstanbul arası 349 ile 352 km arasında', () => {
    const d = distanceKm({ lat: 39.9334, lon: 32.8597 }, { lat: 41.0082, lon: 28.9784 });
    expect(d).toBeGreaterThan(349);
    expect(d).toBeLessThan(352);
  });

  it('simetriktir ve aynı noktada sıfırdır', () => {
    const a = { lat: 38.6748, lon: 39.2225 };
    const b = { lat: 38.4, lon: 39.8 };
    expect(distanceKm(a, b)).toBeCloseTo(distanceKm(b, a), 10);
    expect(distanceKm(a, a)).toBe(0);
  });

  it('karşıt noktalar arasında yarım çevre (taşma yok)', () => {
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 0, lon: 180 })).toBeCloseTo(Math.PI * 6371.0088, 6);
  });
});

describe('formatDistance', () => {
  it('1 km altı metre, 10a yuvarlı, en az 10', () => {
    expect(formatDistance(0.85)).toBe('850 m');
    expect(formatDistance(0.854)).toBe('850 m');
    expect(formatDistance(0.856)).toBe('860 m');
    expect(formatDistance(0.004)).toBe('10 m');
    expect(formatDistance(0)).toBe('10 m');
    expect(formatDistance(0.0151)).toBe('20 m');
    expect(formatDistance(0.994)).toBe('990 m');
  });

  it('1 ile 100 km arası bir ondalık, virgülle', () => {
    expect(formatDistance(1)).toBe('1,0 km');
    expect(formatDistance(12.44)).toBe('12,4 km');
    expect(formatDistance(12.46)).toBe('12,5 km');
    expect(formatDistance(2.3)).toBe('2,3 km');
    expect(formatDistance(99.94)).toBe('99,9 km');
  });

  it('100 km ve üstü tam sayı, binlik ayırıcı nokta', () => {
    expect(formatDistance(100)).toBe('100 km');
    expect(formatDistance(134.4)).toBe('134 km');
    expect(formatDistance(999.4)).toBe('999 km');
    expect(formatDistance(1240)).toBe('1.240 km');
    expect(formatDistance(1239.6)).toBe('1.240 km');
    expect(formatDistance(12345.6)).toBe('12.346 km');
  });

  it('yuvarlama sınırlarında bir üst aralığın biçimi kullanılır', () => {
    expect(formatDistance(0.9996)).toBe('1,0 km');
    expect(formatDistance(0.995)).toBe('1,0 km');
    expect(formatDistance(99.96)).toBe('100 km');
    expect(formatDistance(99.95)).toBe('100 km');
  });

  it('geçersiz değer en küçük mesafe sayılır', () => {
    expect(formatDistance(Number.NaN)).toBe('10 m');
    expect(formatDistance(-5)).toBe('10 m');
  });
});

describe('sortByDistance', () => {
  const origin = { lat: 38.6748, lon: 39.2225 };
  const items = [
    { name: 'Uzak', lat: 39.5, lon: 39.2225 },
    { name: 'Koordinatsız B', lat: null, lon: null },
    { name: 'Çarşı', lat: 38.7, lon: 39.2225 },
    { name: 'Yakın', lat: 38.68, lon: 39.2225 },
    { name: 'Koordinatsız A', lat: null, lon: null },
    { name: 'Cadde', lat: 38.7, lon: 39.2225 },
  ];

  it('yakından uzağa; eşitlikte ada göre; koordinatsızlar sonda ada göre', () => {
    const sorted = sortByDistance(items, origin);
    expect(sorted.map((entry) => entry.item.name)).toEqual([
      'Yakın',
      'Cadde',
      'Çarşı',
      'Uzak',
      'Koordinatsız A',
      'Koordinatsız B',
    ]);
    expect(sorted[0].distanceKm).toBeCloseTo(distanceKm(origin, { lat: 38.68, lon: 39.2225 }), 10);
    expect(sorted[4].distanceKm).toBeNull();
    expect(sorted[5].distanceKm).toBeNull();
    for (let i = 1; i < 4; i += 1) {
      expect(sorted[i].distanceKm ?? 0).toBeGreaterThanOrEqual(sorted[i - 1].distanceKm ?? 0);
    }
  });

  it('kaynak diziyi değiştirmez; öğeler aynı nesnelerdir', () => {
    const copy = [...items];
    const sorted = sortByDistance(items, origin);
    expect(items).toEqual(copy);
    expect(items.map((item) => item.name)).toEqual(copy.map((item) => item.name));
    expect(sorted.map((entry) => entry.item)).toEqual(expect.arrayContaining(items));
    expect(sorted[0].item).toBe(items[3]);
  });

  it('boş dizi', () => {
    expect(sortByDistance([], origin)).toEqual([]);
  });
});
