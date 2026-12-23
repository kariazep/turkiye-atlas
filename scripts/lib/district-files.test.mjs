// Depodaki ilçe çizimlerinin içeriği: ilçe sayısı, ilin üstünde durması ve kayıtların kendi ilçesine yakınlığı. Biçimi
// src/data/districts.test.ts sınar.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseDistrictMap } from '../../src/data/districtMap.ts';
import { allRecords, readAtlasDir } from './atlas-dir.ts';
import { TOTAL_DISTRICTS, expectedDistricts } from './district-counts.mjs';
import { districtFileProblems, reportProvince } from './district-report.mjs';

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const FOLDER = 'src/data/districts';
const provinces = readJson('src/data/provinces.json');
const { projection, provinces: shapes } = readJson('src/data/turkey-map.json');
const atlas = readAtlasDir('src/data/atlas');
const readMap = (plate) => parseDistrictMap(readJson(`${FOLDER}/${plate}.json`), plate);

function problemsOf(map) {
  const { plate } = map;
  return districtFileProblems(
    reportProvince({
      province: provinces.find((item) => item.plate === plate),
      map,
      bytes: 0,
      records: allRecords(atlas.find((file) => file.province === plate)),
      projection,
      provincePath: shapes.find((item) => item.plate === plate).d,
    }),
  );
}

// Çizimi sağa kaydırır (harita birimi).
const move = (d, units) => d.replace(/([ML])(-?[\d.]+)/g, (_, command, x) => `${command}${(Number(x) + units).toFixed(2)}`);
const moved = (map, units) => ({
  ...map,
  outline: move(map.outline, units),
  districts: map.districts.map((district) => ({ ...district, d: move(district.d, units), lx: district.lx + units })),
});

describe('depodaki ilçe çizimleri', () => {
  it('beklenen ilçe sayıları 81 ilde, merkez ilçelerle birlikte 973 tutar', () => {
    const counts = provinces.map(({ plate }) => expectedDistricts(plate));
    expect(counts.every((count) => Number.isInteger(count) && count > 0)).toBe(true);
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(TOTAL_DISTRICTS);
    expect(expectedDistricts(82)).toBeUndefined();
  });

  it.each(readdirSync(FOLDER).map((file) => Number.parseInt(file, 10)))('%i: ilçe sayısı, yeri ve kayıtları tutar', (plate) => {
    expect(problemsOf(readMap(plate))).toEqual([]);
  });

  it('eksik ilçeyi ve kaymış çizimi yakalar', () => {
    const map = readMap(42);
    expect(problemsOf({ ...map, districts: map.districts.slice(1) })).toContain('42 Konya: ilçe sayısı 30, beklenen 31');
    // 40 birim yaklaşık 68, 10 birim yaklaşık 17 kilometredir.
    for (const units of [40, 10, -10]) {
      expect(problemsOf(moved(map, units)).some((problem) => problem.includes('Türkiye haritasındaki ilden')), `${units}`).toBe(true);
    }
    // Daha küçük kaymayı kayıtların uzaklığı gösterir.
    expect(problemsOf(moved(map, 5))).not.toEqual([]);
    expect(problemsOf({ ...map, outline: map.districts[0].d }).some((problem) => problem.includes('alan oranı'))).toBe(true);
  });
});
