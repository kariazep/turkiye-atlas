// Yol üstü: il zinciri, güzergâha uzaklık, kayıtların seçimi, il grupları ve sıra.
import { describe, expect, it } from 'vitest';
import { WITH_APPROXIMATE } from '../data/atlas/position';
import { rowsAlong, rowsAlongWithApprox } from '../data/atlas/atlasCount.testHelper';
import { atlasByPlate } from '../data/atlas/index.ts';
import { recordsByDistance } from '../data/atlas/nearby';
import { centerOf, neighborsOf } from '../data/provinceGraph';
import { provinces } from '../data/provinces';
import {
  NEAR_OPTIONS,
  addToChain,
  chainLengthKm,
  corridorRecords,
  groupByProvince,
  locateOnLine,
  removeFromChain,
  suggestChain,
  type CorridorItem,
} from './corridor';
import { distanceKm, type Coordinates } from './distance';
import { compareTr } from './turkish';

const plateOf = (name: string) => provinces.find((province) => province.name === name)?.plate ?? 0;
const platesOf = (names: string) => names.split(', ').map(plateOf);
const [ELAZIG, ANKARA, ISTANBUL, ANTALYA, SIVAS, KAYSERI] = platesOf('Elazığ, Ankara, İstanbul, Antalya, Sivas, Kayseri');

// İl merkezlerine bağlı beklentiler.
const EAST = {
  chain: platesOf('Elazığ, Malatya, Sivas, Yozgat, Kırıkkale, Ankara'),
  km: 636,
};
const WEST = { chain: platesOf('İstanbul, Kocaeli, Sakarya, Bilecik, Kütahya, Afyonkarahisar, Isparta, Antalya'), km: 579 };
// Trakya'dan İstanbul'a giriş Tekirdağ'dandır; Kırklareli ile İstanbul komşu değildir.
const THRACE = { chain: platesOf('Edirne, Tekirdağ, İstanbul'), km: 231 };
const WITH_KAYSERI = platesOf('Elazığ, Malatya, Sivas, Kayseri, Yozgat, Kırıkkale, Ankara');

const line = (chain: readonly number[]) => chain.map(centerOf);
const keysOf = (items: readonly CorridorItem[]) => new Set(items.map(({ entry }) => entry.record.id));

describe('önerilen zincir', () => {
  it('Elazığ ile Ankara arasında komşu illerden geçen en kısa yoldur; ters yönde aynı illerin tersidir', () => {
    expect(suggestChain(ELAZIG, ANKARA)).toEqual(EAST.chain);
    expect(suggestChain(ANKARA, ELAZIG)).toEqual([...EAST.chain].reverse());
    expect(suggestChain(ELAZIG, ANKARA)).toEqual(suggestChain(ELAZIG, ANKARA));
    expect(suggestChain(ISTANBUL, ANTALYA)).toEqual(WEST.chain);
    expect(Math.round(chainLengthKm(EAST.chain))).toBe(EAST.km);
    expect(Math.round(chainLengthKm(WEST.chain))).toBe(WEST.km);
  });

  it('Edirne ile Kırklareli\'den İstanbul\'a Tekirdağ üzerinden gider', () => {
    expect(suggestChain(plateOf('Edirne'), ISTANBUL)).toEqual(THRACE.chain);
    expect(suggestChain(ISTANBUL, plateOf('Edirne'))).toEqual([...THRACE.chain].reverse());
    expect(Math.round(chainLengthKm(THRACE.chain))).toBe(THRACE.km);
    expect(suggestChain(plateOf('Kırklareli'), ISTANBUL)).toEqual(platesOf('Kırklareli, Tekirdağ, İstanbul'));
  });

  it('bütün il çiftlerinde vardır: uçlar seçilen illerdir, ardışık iller komşudur, daha kısası yoktur', { timeout: 30_000 }, () => {
    const plates = provinces.map(({ plate }) => plate);
    // Karşılaştırma: Floyd – Warshall.
    const shortest = plates.map((a) =>
      plates.map((b) => (a === b ? 0 : neighborsOf(a).includes(b) ? distanceKm(centerOf(a), centerOf(b)) : Infinity)),
    );
    for (const k of plates.keys()) {
      for (const i of plates.keys()) {
        for (const j of plates.keys()) {
          shortest[i][j] = Math.min(shortest[i][j], shortest[i][k] + shortest[k][j]);
        }
      }
    }
    const problems: string[] = [];
    for (const from of plates) {
      for (const to of plates.filter((plate) => plate !== from)) {
        const chain = suggestChain(from, to);
        const linked = chain.every((plate, index) => index === 0 || neighborsOf(chain[index - 1]).includes(plate));
        const reversed = suggestChain(to, from).reverse().join();
        const best = Math.abs(chainLengthKm(chain) - shortest[from - 1][to - 1]) < 1e-6;
        if (chain[0] !== from || chain.at(-1) !== to || !linked || !best || reversed !== chain.join()) {
          problems.push(`${from}-${to}: ${chain.join(' ')}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('komşu iki ilde yalnızca o iki ildir', () => {
    expect(suggestChain(ELAZIG, plateOf('Malatya'))).toEqual(platesOf('Elazığ, Malatya'));
  });
});

describe('zinciri değiştirme', () => {
  it('aradaki il çıkar, uçlar çıkmaz; verilen zincir değişmez', () => {
    const chain = Object.freeze([...EAST.chain]);
    expect(removeFromChain(chain, SIVAS)).toEqual(platesOf('Elazığ, Malatya, Yozgat, Kırıkkale, Ankara'));
    expect(removeFromChain(chain, ELAZIG)).toEqual(EAST.chain);
    expect(removeFromChain(chain, ANKARA)).toEqual(EAST.chain);
  });

  it('eklenen il toplam uzunluğu en az artıran yere girer, uçlar yerinde kalır', () => {
    const added = addToChain(Object.freeze([...EAST.chain]), KAYSERI);
    expect(added).toEqual(WITH_KAYSERI);
    for (const { plate } of provinces.filter((province) => !EAST.chain.includes(province.plate))) {
      const lengths = EAST.chain.slice(1).map((_, index) => chainLengthKm(EAST.chain.toSpliced(index + 1, 0, plate)));
      expect(chainLengthKm(addToChain(EAST.chain, plate))).toBeCloseTo(Math.min(...lengths), 9);
    }
    expect(addToChain(EAST.chain, SIVAS)).toEqual(EAST.chain);
  });
});

describe('güzergâha uzaklık', () => {
  const [A, B, C]: Coordinates[] = [{ lat: 39, lon: 35 }, { lat: 39, lon: 36 }, { lat: 40, lon: 36 }];
  const bend = [A, B, C];
  const kmPerLat = distanceKm(A, { lat: 40, lon: 35 });

  it('çizginin üstündeki nokta 0, orta noktasından dik yönde 10 km ötedeki nokta 10 km uzaktadır', () => {
    const middle = { lat: 39, lon: 35.5 };
    expect(locateOnLine([A, B], middle).offKm).toBeCloseTo(0, 6);
    expect(locateOnLine([A, B], middle).alongKm).toBeCloseTo(distanceKm(A, B) / 2, 6);
    // Eğik parça: Elazığ ile Malatya merkezleri.
    const [from, to] = line(platesOf('Elazığ, Malatya'));
    const [lat, lon] = [(from.lat + to.lat) / 2, (from.lon + to.lon) / 2];
    const east = Math.cos((lat * Math.PI) / 180);
    const [dx, dy] = [(to.lon - from.lon) * east, to.lat - from.lat];
    const step = 10 / kmPerLat / Math.hypot(dx, dy);
    for (const side of [1, -1]) {
      const point = { lat: lat + side * dx * step, lon: lon - (side * dy * step) / east };
      expect(distanceKm(point, { lat, lon })).toBeCloseTo(10, 0);
      expect(Math.abs(locateOnLine([from, to], point).offKm - 10)).toBeLessThan(0.1);
      expect(locateOnLine([from, to], point).alongKm).toBeCloseTo(distanceKm(from, to) / 2, 3);
    }
  });

  it('ucun ötesindeki noktanın uzaklığı uca olandır; yeri ucun yeridir', () => {
    const before = locateOnLine([A, B], { lat: 39, lon: 34.8 });
    expect(before.offKm).toBeCloseTo(distanceKm(A, { lat: 39, lon: 34.8 }), 1);
    expect(before.alongKm).toBe(0);
    const after = locateOnLine([A, B], { lat: 39.1, lon: 36.2 });
    expect(after.offKm).toBeCloseTo(distanceKm(B, { lat: 39.1, lon: 36.2 }), 1);
    expect(after.alongKm).toBeCloseTo(distanceKm(A, B), 9);
  });

  it('köşede en yakın parça seçilir; yer, önceki parçaların uzunluğuna eklenir', () => {
    const nearSecond = locateOnLine(bend, { lat: 39.3, lon: 35.95 });
    expect(nearSecond.offKm).toBeCloseTo(distanceKm({ lat: 39.3, lon: 35.95 }, { lat: 39.3, lon: 36 }), 1);
    expect(nearSecond.alongKm).toBeCloseTo(distanceKm(A, B) + 0.3 * kmPerLat, 3);
    const nearFirst = locateOnLine(bend, { lat: 39.05, lon: 35.5 });
    expect(nearFirst.offKm).toBeCloseTo(0.05 * kmPerLat, 3);
    expect(nearFirst.alongKm).toBeCloseTo(distanceKm(A, B) / 2, 1);
    const corner = locateOnLine(bend, B);
    expect(corner.offKm).toBe(0);
    expect(corner.alongKm).toBeCloseTo(distanceKm(A, B), 9);
  });

  it('başlangıç ilinin merkezinde 0, varış ilinin merkezinde güzergâhın uzunluğudur', () => {
    const centers = line(EAST.chain);
    expect(locateOnLine(centers, centers[0])).toEqual({ offKm: 0, alongKm: 0 });
    const end = locateOnLine(centers, centers[centers.length - 1]);
    expect(end.offKm).toBe(0);
    expect(end.alongKm).toBeCloseTo(chainLengthKm(EAST.chain), 9);
  });
});

describe('kayıtların seçimi', () => {
  it('yakınlık büyüdükçe küme yalnızca genişler; bilinen güzergâhlarda bağımsız hesabın bulduğu kayıtlardır', () => {
    // Seçeneksiz çağrı yalnız kesin koordinatlıları, yaklaşık istenen çağrı onları da getirir.
    for (const [options, rows] of [
      [undefined, rowsAlong],
      [WITH_APPROXIMATE, rowsAlongWithApprox],
    ] as const) {
      for (const { chain } of [EAST, WEST, THRACE]) {
        const found = NEAR_OPTIONS.map((nearKm) => corridorRecords(chain, nearKm, atlasByPlate, options));
        for (const [index, items] of found.entries()) {
          const expected = rows(chain, NEAR_OPTIONS[index]);
          expect(expected.length).toBeGreaterThan(index === 0 ? 0 : found[index - 1].length);
          expect(items.map(({ entry }) => `${entry.type}:${entry.record.id}`).sort()).toEqual(expected.map(({ key }) => key).sort());
          expect(items.every(({ offKm }) => offKm <= NEAR_OPTIONS[index])).toBe(true);
          expect([...keysOf(items)].every((id) => index === 2 || keysOf(found[index + 1]).has(id))).toBe(true);
        }
      }
    }
  });

  it('seçili yakınlığa eşit uzaklıktaki kayıt da girer; adaylar Yakınımda\'nınkidir', () => {
    for (const options of [undefined, WITH_APPROXIMATE]) {
      const candidates = recordsByDistance(centerOf(ELAZIG), atlasByPlate, options).map(({ entry }) => entry.record.id);
      expect(keysOf(corridorRecords(EAST.chain, Infinity, atlasByPlate, options))).toEqual(new Set(candidates));
    }
    const everything = corridorRecords(EAST.chain, Infinity, atlasByPlate);
    const item = everything.find(({ offKm }) => offKm > 10) as CorridorItem;
    expect(keysOf(corridorRecords(EAST.chain, item.offKm, atlasByPlate))).toContain(item.entry.record.id);
    expect(keysOf(corridorRecords(EAST.chain, item.offKm - 1e-9, atlasByPlate))).not.toContain(item.entry.record.id);
  });
});

describe('il grupları ve sıra', () => {
  it('gruplar ilk kaydının yerine, kayıtlar yerine ve adına göre sıralıdır; her kayıt kendi ilindedir', () => {
    const items = corridorRecords(EAST.chain, 50, atlasByPlate);
    const groups = groupByProvince(items);
    expect(groups.flatMap((group) => group.items)).toHaveLength(items.length);
    const starts = groups.map((group) => Math.min(...group.items.map(({ alongKm }) => alongKm)));
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    for (const { plate, items: members } of groups) {
      expect(members.every(({ entry }) => entry.plate === plate)).toBe(true);
      const sorted = [...members].sort((a, b) => a.alongKm - b.alongKm || compareTr(a.entry.record.name, b.entry.record.name));
      expect(members).toEqual(sorted);
    }
    expect(new Set(groups.map(({ plate }) => plate)).size).toBe(groups.length);
    // Güzergâh komşu ilin kıyısından geçer: zincirde olmayan il de kendi başlığıyla gelir.
    expect(groups.some(({ plate }) => !EAST.chain.includes(plate))).toBe(true);
  });

  it('en kalabalık örnekte zincir, seçim ve sıralama birlikte 30 ms\'nin altındadır', () => {
    const times = Array.from({ length: 9 }, () => {
      const start = performance.now();
      groupByProvince(corridorRecords(suggestChain(ISTANBUL, ANTALYA), 50, atlasByPlate));
      return performance.now() - start;
    });
    // Ortanca: aynı anda koşan testlerin duraklatması sayılmaz.
    expect(times.sort((a, b) => a - b)[4]).toBeLessThan(30);
  });

  it('aynı yerdeki kayıtlar ada göre sıralanır; verilen dizi değişmez', () => {
    const [first] = corridorRecords(EAST.chain, 10, atlasByPlate);
    const named = (name: string, alongKm: number): CorridorItem => ({
      ...first,
      alongKm,
      entry: { ...first.entry, record: { ...first.entry.record, name } } as CorridorItem['entry'],
    });
    const items = Object.freeze([named('Şelale', 5), named('Çeşme', 5), named('Zirve', 1), named('Cami', 5)]);
    expect(groupByProvince(items)[0].items.map(({ entry }) => entry.record.name)).toEqual(['Zirve', 'Cami', 'Çeşme', 'Şelale']);
  });
});
