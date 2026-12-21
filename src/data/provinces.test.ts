import { describe, expect, it } from 'vitest';
import rawProvinces from './provinces.json';
import { PROVINCE_COUNT, REGIONS, parseProvinces, provinces } from './provinces';

describe('il verisi', () => {
  it('tam 81 il içerir', () => {
    expect(provinces).toHaveLength(PROVINCE_COUNT);
    expect(PROVINCE_COUNT).toBe(81);
  });

  it('plakalar 1..81, benzersiz ve sıralı', () => {
    const plates = provinces.map((p) => p.plate);
    expect(plates).toEqual(Array.from({ length: 81 }, (_, i) => i + 1));
    expect(new Set(plates).size).toBe(81);
  });

  it('il adları benzersiz ve boş değil', () => {
    const names = provinces.map((p) => p.name);
    expect(new Set(names).size).toBe(81);
    names.forEach((name) => expect(name.trim()).not.toBe(''));
  });

  it('her bölge yedi bölgeden biridir ve yedisi de veride geçer', () => {
    provinces.forEach((p) => expect(REGIONS).toContain(p.region));
    expect(new Set(provinces.map((p) => p.region)).size).toBe(7);
  });

  it('doğrulayıcı bozuk veriyi reddeder', () => {
    expect(() => parseProvinces({})).toThrow();
    expect(() => parseProvinces(rawProvinces.slice(1))).toThrow();
    const badRegion = rawProvinces.map((p) => (p.plate === 1 ? { ...p, region: 'Yok' } : p));
    expect(() => parseProvinces(badRegion)).toThrow();
    const swapped = [rawProvinces[1], rawProvinces[0], ...rawProvinces.slice(2)];
    expect(() => parseProvinces(swapped)).toThrow();
  });
});
