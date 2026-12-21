import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLATE_LIST_PATTERN, isoForPlate, mapPaths, parsePlateList, provinceName, youtubePaths } from './plates.mjs';

const provinces = JSON.parse(readFileSync('src/data/provinces.json', 'utf8'));
// Faz 2: Doğu Anadolu'nun Elazığ dışındaki 13 ili.
const EAST = [4, 12, 13, 24, 25, 30, 36, 44, 49, 62, 65, 75, 76];

describe('parsePlateList', () => {
  it('tek plakayı ve virgülle ayrılmış listeyi sırasıyla ayrıştırır', () => {
    expect(parsePlateList('23')).toEqual([23]);
    expect(parsePlateList('44,62,12')).toEqual([44, 62, 12]);
    expect(parsePlateList(EAST.join(','))).toEqual(EAST);
  });

  it('baştaki sıfırı atar', () => {
    expect(parsePlateList('04,9')).toEqual([4, 9]);
  });

  it('1 ve 81 sınırlarını kabul eder', () => {
    expect(parsePlateList('1,81')).toEqual([1, 81]);
  });

  it.each([
    ['boş metin', ''],
    ['boşluklu liste', '44, 62'],
    ['baştaki boşluk', ' 44'],
    ['sondaki virgül', '44,'],
    ['baştaki virgül', ',44'],
    ['çift virgül', '44,,62'],
    ['üç haneli sayı', '100'],
    ['harf', '4a'],
    ['noktalı virgül', '44;62'],
    ['eksi işareti', '-4'],
    ['komut eki', '44;rm -rf'],
    ['satır sonu', '44\n62'],
  ])('biçim dışı girdiyi reddeder: %s', (_label, input) => {
    expect(() => parsePlateList(input)).toThrow(/biçiminde/);
  });

  it('metin olmayan girdiyi reddeder', () => {
    expect(() => parsePlateList(undefined)).toThrow(/biçiminde/);
    expect(() => parsePlateList(44)).toThrow(/biçiminde/);
  });

  it('1..81 dışındaki plakayı reddeder', () => {
    expect(() => parsePlateList('0')).toThrow(/1 ile 81/);
    expect(() => parsePlateList('44,82')).toThrow(/arasında olmalı: 82/);
    expect(() => parsePlateList('99')).toThrow(/1 ile 81/);
    expect(() => parsePlateList('00')).toThrow(/1 ile 81/);
  });

  it('tekrarlanan plakayı reddeder (04 ile 4 de aynıdır)', () => {
    expect(() => parsePlateList('44,62,44')).toThrow(/iki kez var: 44/);
    expect(() => parsePlateList('4,04')).toThrow(/iki kez var: 4/);
  });

  it('desen, iş akışındaki bash denetimiyle aynıdır', () => {
    expect(PLATE_LIST_PATTERN.source).toBe('^[0-9]{1,2}(,[0-9]{1,2})*$');
  });
});

describe('isoForPlate', () => {
  it('TR- ve iki haneli plaka üretir', () => {
    expect(isoForPlate(4)).toBe('TR-04');
    expect(isoForPlate(23)).toBe('TR-23');
    expect(isoForPlate(81)).toBe('TR-81');
  });

  it('geçersiz plakayı reddeder', () => {
    expect(() => isoForPlate(0)).toThrow();
    expect(() => isoForPlate(82)).toThrow();
    expect(() => isoForPlate(4.5)).toThrow();
    expect(() => isoForPlate('23')).toThrow();
  });

  it('provinces.json ile tutarlıdır: 81 ilin hepsi var, plaka sırası ISO koduyla aynı', () => {
    expect(provinces).toHaveLength(81);
    for (let plate = 1; plate <= 81; plate += 1) {
      expect(provinceName(provinces, plate)).toEqual(expect.any(String));
      expect(isoForPlate(plate)).toBe(`TR-${String(plate).padStart(2, '0')}`);
    }
  });

  it('Doğu Anadolu illerinin adları provinces.json ile eşleşir', () => {
    const names = EAST.map((plate) => provinceName(provinces, plate));
    expect(names).toEqual([
      'Ağrı',
      'Bingöl',
      'Bitlis',
      'Erzincan',
      'Erzurum',
      'Hakkâri',
      'Kars',
      'Malatya',
      'Muş',
      'Tunceli',
      'Van',
      'Ardahan',
      'Iğdır',
    ]);
  });
});

describe('il başına yollar', () => {
  it('harita verisi yolları plakayı baştaki sıfırsız kullanır', () => {
    expect(mapPaths(23)).toEqual({
      osmOut: 'data-raw/osm/23.json',
      namesFile: 'data-raw/osm/23-aranan.txt',
      wikidataOut: 'data-raw/wikidata/23.json',
    });
    expect(mapPaths(4).osmOut).toBe('data-raw/osm/4.json');
  });

  it('her il ayrı dosyaya yazılır', () => {
    const outs = EAST.flatMap((plate) => [mapPaths(plate).osmOut, mapPaths(plate).wikidataOut]);
    expect(new Set(outs).size).toBe(EAST.length * 2);
  });

  it('YouTube terim ve çıktı yolları; klasör sonundaki eğik çizgi tek yazılır', () => {
    expect(youtubePaths(44)).toEqual({ termsFile: 'data-raw/youtube/44-terimler.txt', out: 'out/youtube/44.json' });
    expect(youtubePaths(4, { termsDir: 'tmp/t/', outDir: 'tmp/o/' })).toEqual({
      termsFile: 'tmp/t/4-terimler.txt',
      out: 'tmp/o/4.json',
    });
  });

  it('geçersiz plakada yol üretmez', () => {
    expect(() => mapPaths(0)).toThrow();
    expect(() => youtubePaths(82)).toThrow();
  });

  it('provinceName bulunamayan plakada ve geçersiz listede null döner', () => {
    expect(provinceName(provinces, 99)).toBeNull();
    expect(provinceName(null, 23)).toBeNull();
  });
});
