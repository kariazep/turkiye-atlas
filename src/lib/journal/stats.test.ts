import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas';
import { RECORD_COUNT } from '../../data/atlas/atlasCount.testHelper';
import { journalCounters, journalEntries, visitedProvincePlates } from './derived';
import { EMPTY_JOURNAL, addVisit, type Journal } from './model';
import { SAMPLE_JOURNAL, SAMPLE_TODAY, deepFreeze, fullJournal, journalWith, recordKeys, shuffled } from './sampleJournal.testHelper';
import { provinceHistory, provinceStamp, stampSummary } from './stamps';
import { journalStats, type Share } from './stats';
import { onThisDay, yearChips, yearSummaries, yearSummary } from './years';

const ELAZIG = 23;
const text = (rows: readonly Share<string>[]) => rows.map(({ key, count, total }) => `${key} ${count}/${total}`);

// Bütün hesaplar, ekranların isteyeceği gibi.
function everything(journal: Journal) {
  return {
    stamps: stampSummary(journal, atlasByPlate),
    province: provinceStamp(journal, ELAZIG, atlasByPlate),
    history: provinceHistory(journal, ELAZIG, atlasByPlate),
    years: yearSummaries(journal, atlasByPlate, atlasByPlate),
    year: yearSummary(journal, 2026, atlasByPlate, atlasByPlate),
    chips: yearChips(journal, SAMPLE_TODAY, atlasByPlate),
    past: onThisDay(journal, SAMPLE_TODAY, atlasByPlate),
    stats: journalStats(journal, atlasByPlate, atlasByPlate),
  };
}

describe('örnek defterin istatistiği', () => {
  const stats = journalStats(SAMPLE_JOURNAL, atlasByPlate, atlasByPlate);

  it('113 kayıt, 15 il; tarihi bilinmeyen 8 yer, 7 lezzet, 1 mekân', () => {
    expect(journalCounters(SAMPLE_JOURNAL, atlasByPlate)).toMatchObject({ places: 65, foods: 44, venues: 4, provinces: 15 });
    expect(stats).toMatchObject({ records: 113, provinces: 15, undated: { places: 8, foods: 7, venues: 1 } });
  });

  it('bölgeler sayıya, orana, sonra ada göre; yedisi de vardır', () => {
    expect(text(stats.regions)).toEqual([
      'Güneydoğu Anadolu 4/9',
      'İç Anadolu 4/13',
      'Doğu Anadolu 4/14',
      'Karadeniz 3/18',
      'Akdeniz 0/8',
      'Ege 0/8',
      'Marmara 0/11',
    ]);
  });

  it('yer türleri; payda atlastaki sayıdır, kaydı olmayan tür yoktur', () => {
    const places = Object.values(atlasByPlate).flatMap((file) => file.places);
    const inAtlas = (key: string) => places.filter(({ kind }) => kind === key).length;
    expect(text(stats.placeKinds).slice(0, 4)).toEqual(
      ['cami 14', 'doga 11', 'tarihi-alan 11', 'kale 9'].map((row) => `${row}/${inAtlas(row.split(' ')[0])}`),
    );
    expect(stats.placeKinds.every(({ count }) => count > 0)).toBe(true);
    expect(stats.placeKinds.reduce((sum, { count }) => sum + count, 0)).toBe(65);
  });

  it('lezzet türleri', () => {
    expect(stats.foodCategories.reduce((sum, { count }) => sum + count, 0)).toBe(44);
    for (const { key, total } of stats.foodCategories) {
      expect(total).toBe(Object.values(atlasByPlate).flatMap(({ foods }) => foods).filter(({ category }) => category === key).length);
    }
  });

  it('en çok kaydın olduğu beş il: Elazığ 21, Gaziantep 13, sonra sayıya ve ada göre', () => {
    expect(stats.topProvinces.map(({ plate, count }) => [plate, count])).toEqual([[23, 21], [27, 13], [21, 10], [50, 9], [38, 8]]);
  });
});

describe('istatistiğin kuralları', () => {
  it('boş defterde sayılar sıfır, bölgeler ada göre yedi satır', () => {
    const stats = journalStats(EMPTY_JOURNAL, atlasByPlate, atlasByPlate);
    expect(stats).toMatchObject({ records: 0, provinces: 0, undated: { places: 0, foods: 0, venues: 0 }, placeKinds: [], foodCategories: [], topProvinces: [] });
    expect(stats.regions.map(({ key }) => key)).toEqual(['Akdeniz', 'Doğu Anadolu', 'Ege', 'Güneydoğu Anadolu', 'İç Anadolu', 'Karadeniz', 'Marmara']);
  });

  it('eşit sayılı iller ada göre; altıncı il yazılmaz', () => {
    const journal = journalWith(Object.fromEntries([42, 6, 1, 35, 34, 16].map((plate) => [recordKeys(plate, 'yer')[0], ['2026-05-01']])));
    // Adana, Ankara, Bursa, İstanbul, İzmir (Konya dışarıda).
    expect(journalStats(journal, atlasByPlate, atlasByPlate).topProvinces.map(({ plate }) => plate)).toEqual([1, 6, 16, 34, 35]);
  });

  it('tarihli ve tarihsiz ziyareti olan kayıt tarihi bilinmeyenlerdendir', () => {
    const [place, second] = recordKeys(ELAZIG, 'yer');
    expect(journalStats(journalWith({ [place]: ['2026-05-01', undefined], [second]: ['2026-05-01'] }), atlasByPlate, atlasByPlate).undated.places).toBe(1);
  });

  it('“Ne alınır” kayıtları, istekler ve atlasta olmayan kimlikler hiçbir sayıya girmez', () => {
    const extra: Journal = {
      ...SAMPLE_JOURNAL,
      entries: {
        ...SAMPLE_JOURNAL.entries,
        [`alinir:${atlasByPlate[ELAZIG].buys?.[0].id}`]: { visits: [{ date: '2024-12-23', rating: 5 }] },
        'yer:23-kaldirilan-yer': { visits: [{ date: '2024-12-23', rating: 5 }, {}] },
        'lezzet:99-olmayan-il': { visits: [{ date: '2026-05-01' }] },
        [recordKeys(42, 'yer')[0]]: { wish: '2026-05-01' },
      },
    };
    expect(everything(extra)).toEqual(everything(SAMPLE_JOURNAL));
  });
});

describe('bütün hesaplar', () => {
  const rated = fullJournal((index) => [
    { date: `202${index % 6}-0${1 + (index % 9)}-1${index % 10}`, rating: ((index % 5) + 1) as 1 },
    index % 7 === 0 ? undefined : '2025-12-23',
    { date: '2024-12-23', rating: ((index % 3) + 3) as 3 },
  ]);

  it('defterdeki anahtar sırasına bağlı değildir', () => {
    for (const journal of [SAMPLE_JOURNAL, rated]) {
      const other = shuffled(journal);
      expect(Object.keys(other.entries)).not.toEqual(Object.keys(journal.entries));
      expect(everything(other)).toEqual(everything(journal));
    }
  });

  it('defteri değiştirmez', () => {
    const frozen = deepFreeze(structuredClone(rated));
    const before = JSON.stringify(frozen);
    everything(frozen);
    // Paylaşılan ara sonuç da bozulmaz: ikinci hesap aynıdır.
    expect(everything(frozen)).toEqual(everything(structuredClone(rated)));
    expect(JSON.stringify(frozen)).toBe(before);
  });

  it('değişen defter yeniden hesaplanır', () => {
    const before = journalStats(SAMPLE_JOURNAL, atlasByPlate, atlasByPlate);
    const next = addVisit(SAMPLE_JOURNAL, 'yer', recordKeys(42, 'yer')[0].slice('yer:'.length), SAMPLE_TODAY);
    expect(journalStats(next, atlasByPlate, atlasByPlate)).toMatchObject({ records: before.records + 1, provinces: before.provinces + 1 });
    expect(journalStats(SAMPLE_JOURNAL, atlasByPlate, atlasByPlate)).toEqual(before);
  });

  it('sayaçlar, harita ve istatistik aynı kaydı sayar', () => {
    for (const journal of [SAMPLE_JOURNAL, rated]) {
      const stats = journalStats(journal, atlasByPlate, atlasByPlate);
      const { places, foods, venues, provinces } = journalCounters(journal, atlasByPlate);
      expect([stats.records, stats.provinces]).toEqual([places + foods + venues, provinces]);
      expect([stats.records, stats.provinces]).toEqual([journalEntries(journal, atlasByPlate).length, visitedProvincePlates(journal, atlasByPlate).size]);
    }
  });

  it('bütün atlas gidilmiş ve kayıt başına üç ziyaret varken takılmaz', () => {
    // Sınır yalnızca üstel yavaşlamayı yakalar; yavaş derleme makinesinde de geçsin diye çok geniştir. Asıl ölçüm
    // (telefon bütçesi) depo dışındaki ayrı betikle yapılır.
    // Her ölçüm yeni bir defter nesnesiyle; en iyisi alınır (öteki testlerin yükü ölçüyü bozmasın).
    const times = Array.from({ length: 8 }, () => {
      const journal: Journal = { ...rated };
      const start = performance.now();
      everything(journal);
      return performance.now() - start;
    });
    expect(Object.keys(rated.entries)).toHaveLength(RECORD_COUNT);
    expect(Math.min(...times)).toBeLessThan(1000);
  });
});
