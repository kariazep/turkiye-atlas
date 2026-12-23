import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDistrictMap } from './district-geometry.mjs';
import { formatDistrictReport, reportProvince } from './district-report.mjs';
import { sampleResponse } from './district-sample.testHelper.mjs';

const turkeyMap = JSON.parse(readFileSync('src/data/turkey-map.json', 'utf8'));
const { projection } = turkeyMap;
const { map } = buildDistrictMap({ plate: 23, data: sampleResponse(), projection });

const RECORDS = [
  { id: 'icerde', district: 'Merkez', lat: 38.7, lon: 39.2 },
  // Palu'nun ada kutusunun 0,005 derece (0,33 birim) kuzeyi.
  { id: 'yakinda', district: 'Palu', lat: 39.155, lon: 39.72 },
  // Aynı kutunun 0,03 derece (yaklaşık 2 birim) kuzeyi.
  { id: 'uzakta', district: 'Palu', lat: 39.18, lon: 39.72 },
  { id: 'yanlis-ilce', district: 'Palu', lat: 38.55, lon: 39.15 },
  { id: 'adi-yok', district: 'Merkez / Ovacık', lat: 38.7, lon: 39.2 },
  { id: 'konumsuz', district: 'Ağın' },
  // Koordinatı bulunamamış mekân: atlasta lat ve lon null'dur.
  { id: 'koordinatsiz-mekan', district: 'Palu', lat: null, lon: null },
  { id: 'ilcesiz' },
];

const report = reportProvince({
  province: { plate: 23, name: 'Elazığ' },
  map,
  bytes: 61 * 1024,
  records: RECORDS,
  projection,
  provincePath: turkeyMap.provinces[22].d,
});

describe('ilçe raporu', () => {
  it('ad eşleşmesini ve kayıtların ilçesine uzaklığını sayar', () => {
    expect(report).toMatchObject({ districts: 4, matchedNames: 3, unmatchedNames: ['Merkez / Ovacık'], located: 5, unmatchedLocated: 1, inside: 1, near: 1 });
    expect(report.outside.map(({ id, actual }) => [id, actual])).toEqual([
      ['uzakta', null],
      ['yanlis-ilce', 'Ağın'],
    ]);
    expect(report.outside[0].units).toBeCloseTo(0.03 * projection.scale, 1);
  });

  it('alan oranı aynı çizimde 1 verir, delik düşülür', () => {
    const outline = 'M0 0L10 0L10 10L0 10ZM2 2L2 4L4 4L4 2Z';
    const sameArea = reportProvince({ province: { plate: 23, name: 'Elazığ' }, map: { ...map, outline }, bytes: 1, records: [], projection, provincePath: 'M0 0L12 0L12 8L0 8Z' });
    expect(sameArea.areaRatio).toBeCloseTo(1, 6);
  });

  it('metin sayıları, sınır aşımını, eşleşmeyen adları, uzak kayıtları ve eksik illeri yazar', () => {
    const text = formatDistrictReport([report], [{ plate: 34, name: 'İstanbul', reason: 'dosya yok' }]);
    expect(text).toContain('| 23 Elazığ | 4 | 61,0 KB (!) |');
    expect(text).toContain('Toplam: 1 il, 4 ilçe, 61,0 KB (sınır 1228,8 KB).');
    expect(text).toContain('Konumlu kayıt 5: ilçesinde 1, 0,6 birim yakınında 1, uzak 2, ilçe adı eşleşmeyen 1.');
    expect(text).toContain('- 23 Elazığ: Merkez / Ovacık');
    expect(text).toMatch(/- yanlis-ilce: "Palu" ilçesine \d+,\d\d birim .* bulunduğu ilçe: Ağın/);
    expect(text).toContain('- 34 İstanbul: dosya yok');
  });
});
