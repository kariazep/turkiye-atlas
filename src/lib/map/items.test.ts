import { describe, expect, it } from 'vitest';
import { toMapPoint, turkeyMap } from '../../data/turkeyMap';
import { provinceBaseBox, toMapItems } from './items';
import { pathBox } from './view';

const records = [
  { id: 'b', name: 'Buzluk', lat: 38.7, lon: 39.3 },
  { id: 'a', name: 'Ara Lokantası', lat: null, lon: null },
  { id: 'c', name: 'Cami', lat: 38.6, lon: null },
];

describe('kayıtlardan harita öğeleri', () => {
  it('konumluyu haritaya çevirir, konumsuzu ayırır; kayıtlar değişmez', () => {
    const copy = structuredClone(records);
    const { items, unlocated } = toMapItems(records, ({ id }) => `mekan:${id}`);
    const [x, y] = toMapPoint(38.7, 39.3);
    expect(items).toEqual([{ key: 'mekan:b', name: 'Buzluk', lat: 38.7, lon: 39.3, x, y, record: records[0] }]);
    expect(unlocated).toEqual([records[1], records[2]]);
    expect(records).toEqual(copy);
  });
});

describe('il haritasının taban kutusu', () => {
  const outline = provinceBaseBox(23, []);

  it('kayıt yokken ya da hepsi içerideyken il çokgeninin kutusudur', () => {
    expect(outline).toEqual(pathBox(turkeyMap.provinces[22].d));
    expect(provinceBaseBox(23, toMapItems(records, ({ id }) => id).items)).toEqual(outline);
  });

  it('çokgenin dışına düşen kaydı da kapsar', () => {
    expect(provinceBaseBox(23, [{ x: outline.maxX + 4, y: outline.minY - 3 }])).toEqual({
      ...outline,
      maxX: outline.maxX + 4,
      minY: outline.minY - 3,
    });
  });

  it('bilinmeyen plakada hata verir', () => {
    expect(() => provinceBaseBox(82, [])).toThrow('82');
  });
});
