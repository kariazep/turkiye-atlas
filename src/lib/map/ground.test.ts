import { describe, expect, it } from 'vitest';
import type { DistrictMap } from '../../data/districtMap';
import { groundPlates, resolveGround } from './ground';
import { fitBox, viewWidthKm } from './view';

const frame = { width: 312, height: 281 };
// 1 birim yaklaşık 1,7 km; sığdırma payı görünümü biraz genişletir.
const viewOf = (units: number) => fitBox({ minX: 400, minY: 200, maxX: 400 + units, maxY: 201 }, frame);
const map = (plate: number): DistrictMap => ({ plate, source: 'x', osmBase: 'x', outline: 'M1 1L2 1L2 2Z', districts: [] });
const province = { type: 'province', plate: 23 } as const;
const auto = { type: 'auto' } as const;

describe('altlığın ilçe çizimi istediği iller', () => {
  it('il haritası genişliğe bakmadan yalnızca kendi ilini ister', () => {
    expect(groundPlates(province, viewOf(300), [23, 44])).toEqual([23]);
    expect(groundPlates(province, viewOf(2), [])).toEqual([23]);
  });

  it('öteki haritalar 150 kilometreden dar görünümde görünen kayıtların illerini ister', () => {
    const [wide, narrow] = [viewOf(80), viewOf(70)];
    expect(viewWidthKm(wide)).toBeGreaterThanOrEqual(150);
    expect(viewWidthKm(narrow)).toBeLessThan(150);
    expect(groundPlates(auto, wide, [44, 23])).toEqual([]);
    expect(groundPlates(auto, narrow, [44, 23, 44])).toEqual([23, 44]);
  });
});

describe('altlık seçimi', () => {
  it('il haritası: çizim, yedek çizim ya da bekleme', () => {
    expect(resolveGround(province, [map(23)])).toEqual({ type: 'districts', maps: [map(23)], outlined: true });
    expect(resolveGround(province, [null])).toEqual({ type: 'outline', plate: 23 });
    expect(resolveGround(province, [undefined])).toEqual({ type: 'pending' });
  });

  it('öteki haritalar: eldeki çizimler; hiçbirinin dosyası yoksa ya da görünüm genişse il çokgenleri', () => {
    expect(resolveGround(auto, [null, map(44), undefined])).toEqual({ type: 'districts', maps: [map(44)], outlined: false });
    expect(resolveGround(auto, [null, undefined])).toEqual({ type: 'pending' });
    expect(resolveGround(auto, [null, null])).toEqual({ type: 'provinces' });
    expect(resolveGround(auto, [])).toEqual({ type: 'provinces' });
  });
});
