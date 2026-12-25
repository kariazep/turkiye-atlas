import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas';
import { MALATYA_SAMPLE } from '../../data/atlas/sampleProvinces.testHelper';
import { REGIONS, provinces } from '../../data/provinces';
import { compareTr } from '../turkish';
import { journalEntries } from './derived';
import {
  EMPTY_JOURNAL,
  STAMP_FOOD_OPTIONS,
  STAMP_PLACE_OPTIONS,
  addVisit,
  removeVisit,
  setStampThreshold,
  type Journal,
  type StampThreshold,
} from './model';
import { SAMPLE_JOURNAL, SAMPLE_STAMPS, fullJournal, journalWith, recordKeys, visitsOf } from './sampleJournal.testHelper';
import { provinceHistory, provinceStamp, stampSummary, type ProvinceStamp } from './stamps';

const ANKARA = 6;
const BINGOL = 12;
const ARTVIN = 8;
const ELAZIG = 23;
const GAZIANTEP = 27;
const KONYA = 42;
const MALATYA = 44;
const TRABZON = 61;

function allStamps(journal: Journal): ProvinceStamp[] {
  return stampSummary(journal, atlasByPlate).regions.flatMap((region) => region.provinces);
}

function stampedPlates(journal: Journal): number[] {
  return allStamps(journal)
    .filter(({ state }) => state === 'stamped')
    .map(({ plate }) => plate)
    .sort((a, b) => a - b);
}

function stampsWithDates(journal: Journal): [number, string | undefined][] {
  return allStamps(journal)
    .filter(({ state }) => state === 'stamped')
    .map(({ plate, date }): [number, string | undefined] => [plate, date])
    .sort(([a], [b]) => a - b);
}

const sampleStamps = [...SAMPLE_STAMPS].sort(([a], [b]) => a - b);

describe('örnek defterin pasaportu', () => {
  it('altı damga, tarihleriyle; Elazığ tarihsiz', () => {
    expect(stampsWithDates(SAMPLE_JOURNAL)).toEqual(sampleStamps);
    expect(stampSummary(SAMPLE_JOURNAL, atlasByPlate)).toMatchObject({ stamped: 6, total: 81 });
  });

  it('yedi bölge sabit sırayla, iller ada göre; damga ve il sayısı', () => {
    const { regions } = stampSummary(SAMPLE_JOURNAL, atlasByPlate);
    expect(regions.map(({ region }) => region)).toEqual(REGIONS);
    expect(regions.map(({ stamped, provinces: members }) => `${stamped}/${members.length}`)).toEqual([
      '0/8', '1/14', '0/8', '2/9', '2/13', '1/18', '0/11',
    ]);
    const nameOf = new Map(provinces.map(({ plate, name }) => [plate, name]));
    for (const { provinces: members } of regions) {
      const names = members.map(({ plate }) => nameOf.get(plate) ?? '');
      expect(names).toEqual([...names].sort(compareTr));
    }
    expect(new Set(regions.flatMap(({ provinces: members }) => members.map(({ plate }) => plate))).size).toBe(81);
  });

  it('il durumu, sayılar, damgaya kalan', () => {
    const none = { count: 0, need: 5, capped: 0, left: 5 };
    expect(provinceStamp(SAMPLE_JOURNAL, ANKARA, atlasByPlate)).toEqual({
      plate: ANKARA,
      state: 'started',
      places: { count: 3, need: 5, capped: 3, left: 2 },
      foods: { count: 1, need: 3, capped: 1, left: 2 },
      date: undefined,
    });
    expect(provinceStamp(SAMPLE_JOURNAL, TRABZON, atlasByPlate)).toMatchObject({ state: 'started', places: { left: 1 }, foods: { capped: 3, left: 0 } });
    // Sayı gerekeni aşabilir; pay aşmaz.
    expect(provinceStamp(SAMPLE_JOURNAL, GAZIANTEP, atlasByPlate)).toEqual({
      plate: GAZIANTEP,
      state: 'stamped',
      places: { count: 6, need: 5, capped: 5, left: 0 },
      foods: { count: 6, need: 3, capped: 3, left: 0 },
      date: '2026-11-14',
    });
    expect(provinceStamp(SAMPLE_JOURNAL, KONYA, atlasByPlate)).toMatchObject({ state: 'none', places: none, date: undefined });
  });

  it('tek ilin damgası, özettekiyle aynıdır', () => {
    for (const stamp of allStamps(SAMPLE_JOURNAL)) {
      expect(provinceStamp(SAMPLE_JOURNAL, stamp.plate, atlasByPlate)).toEqual(stamp);
    }
  });

  it('boş defterde damga ve başlanmış il yoktur', () => {
    expect(stampSummary(EMPTY_JOURNAL, atlasByPlate).stamped).toBe(0);
    expect(allStamps(EMPTY_JOURNAL).every(({ state }) => state === 'none')).toBe(true);
  });
});

describe('damga eşiği', () => {
  const visitedPlates = [...new Set(journalEntries(SAMPLE_JOURNAL, atlasByPlate).map(({ plate }) => plate))].sort((a, b) => a - b);

  it('yükselince damgalar kalkar, düşünce aynı tarihlerle gelir', () => {
    const strict = setStampThreshold(SAMPLE_JOURNAL, { places: 10, foods: 5 });
    expect(stampedPlates(strict)).toEqual([]);
    expect(stampsWithDates(setStampThreshold(strict, { places: 5, foods: 3 }))).toEqual(sampleStamps);
  });

  it('3 yer ve 1 lezzette Artvin ve Bingöl dışındaki 13 il damgalıdır', () => {
    const loose = setStampThreshold(SAMPLE_JOURNAL, { places: 3, foods: 1 });
    expect(visitedPlates).toHaveLength(15);
    expect(stampedPlates(loose)).toEqual(visitedPlates.filter((plate) => plate !== ARTVIN && plate !== BINGOL));
    expect(stampedPlates(loose)).toHaveLength(13);
  });

  it('ilde o kadar kayıt yoksa hepsi yeter', () => {
    const strict = setStampThreshold(EMPTY_JOURNAL, { places: 10, foods: 5 });
    // Örnek ilde 4 yer ve 3 lezzet vardır; atlastaki illerin sayısı içerik eklendikçe eşiği aşabilir.
    expect(provinceStamp(strict, MALATYA, { ...atlasByPlate, [MALATYA]: MALATYA_SAMPLE })).toMatchObject({ places: { need: 4 }, foods: { need: 3 } });
    expect(provinceStamp(strict, ELAZIG, atlasByPlate)).toMatchObject({ places: { need: 10 }, foods: { need: 5 } });
  });

  it('bütün kayıtlar gidilmişse dokuz bileşimin hepsinde 81 ilin hepsi damgalıdır', () => {
    const full = fullJournal(() => ['2026-05-01']);
    for (const places of STAMP_PLACE_OPTIONS) {
      for (const foods of STAMP_FOOD_OPTIONS) {
        expect(stampSummary(setStampThreshold(full, { places, foods }), atlasByPlate).stamped, `${places} ve ${foods}`).toBe(81);
      }
    }
  });

  it('iki defter, verilen aynı eşikle karşılaştırılabilir', () => {
    const day = '2026-01-01';
    const before = journalWith({ ...visitsOf(ANKARA, 'yer', Array(4).fill(day)), ...visitsOf(ANKARA, 'lezzet', Array(3).fill(day)) });
    const after = addVisit(before, 'yer', recordKeys(ANKARA, 'yer')[4].slice('yer:'.length), '2026-01-02');
    expect([before, after].map((journal) => provinceStamp(journal, ANKARA, atlasByPlate).state)).toEqual(['started', 'stamped']);
    const other: StampThreshold = { places: 3, foods: 3 };
    expect([before, after].map((journal) => provinceStamp(journal, ANKARA, atlasByPlate, other).state)).toEqual(['stamped', 'stamped']);
  });

  it('atlasta kaydı olmayan ilde damga kendiliğinden çıkmaz', () => {
    expect(provinceStamp(EMPTY_JOURNAL, ANKARA, {})).toMatchObject({ state: 'none', places: { need: 0 } });
    expect(stampSummary(EMPTY_JOURNAL, {}).stamped).toBe(0);
  });
});

describe('damganın tarihi', () => {
  const placeDates = ['2026-05-02', '2026-05-10', '2026-05-01', '2026-05-04', '2026-05-03'];
  const foodDates = ['2026-05-12', '2026-05-01', '2026-05-02'];
  const dateOf = (places: readonly (string | undefined)[], foods: readonly (string | undefined)[]) => {
    const stamp = provinceStamp(journalWith({ ...visitsOf(ANKARA, 'yer', places), ...visitsOf(ANKARA, 'lezzet', foods) }), ANKARA, atlasByPlate);
    expect(stamp.state).toBe('stamped');
    return stamp.date;
  };

  it('gereken yer ile gereken lezzetten geç olanın günüdür', () => {
    expect(dateOf(placeDates, foodDates)).toBe('2026-05-12');
    expect(dateOf(placeDates, ['2026-05-03', '2026-05-01', '2026-05-02'])).toBe('2026-05-10');
    // Sonradan eklenen altıncı yer ve dördüncü lezzet tarihi değiştirmez.
    expect(dateOf([...placeDates, '2026-06-01'], [...foodDates, '2026-06-02'])).toBe('2026-05-12');
  });

  it('tarihi bilinmeyenler her tarihten önce sayılır', () => {
    const early = ['2020-01-01', '2020-01-01', '2020-01-01'];
    expect(dateOf([undefined, '2026-05-09', '2026-05-07', undefined, '2026-05-08'], early)).toBe('2026-05-09');
    expect(dateOf([undefined, '2026-05-09', '2026-05-07', undefined, '2026-05-08', '2026-05-10'], early)).toBe('2026-05-09');
    expect(dateOf([undefined, undefined, undefined, undefined, undefined], foodDates)).toBe('2026-05-12');
    expect(dateOf(placeDates, [undefined, undefined, undefined])).toBe('2026-05-10');
  });

  it('ikisi de tarihsizse damga vardır, tarihi yoktur', () => {
    expect(dateOf(Array.from({ length: 5 }), Array.from({ length: 3 }))).toBeUndefined();
  });

  it('ikinci ziyaret tarihi değiştirmez; en eski ziyaret silinince ileri gider', () => {
    const [first] = recordKeys(ANKARA, 'lezzet');
    const id = first.slice('lezzet:'.length);
    const journal = journalWith({ ...visitsOf(ANKARA, 'yer', placeDates), ...visitsOf(ANKARA, 'lezzet', foodDates) });
    const twice = addVisit(journal, 'lezzet', id, '2026-08-01');
    expect(provinceStamp(twice, ANKARA, atlasByPlate).date).toBe('2026-05-12');
    expect(provinceStamp(removeVisit(twice, 'lezzet', id, 0), ANKARA, atlasByPlate).date).toBe('2026-08-01');
  });
});

describe('mekân ve atlas dışı kayıtlar', () => {
  it('yalnızca mekânına gidilen il başlanmıştır, damga almaz', () => {
    const venues = recordKeys(ELAZIG, 'mekan');
    const journal = journalWith(Object.fromEntries(venues.map((key) => [key, ['2026-05-01']])));
    expect(venues.length).toBeGreaterThan(5);
    expect(provinceStamp(journal, ELAZIG, atlasByPlate)).toMatchObject({ state: 'started', places: { count: 0, left: 5 }, foods: { count: 0, left: 3 } });
  });

  it('“Ne alınır” kayıtları, istekler ve atlasta olmayan kimlikler ili başlatmaz', () => {
    const buy = atlasByPlate[ELAZIG].buys?.[0].id ?? '';
    const journal = journalWith({ [`alinir:${buy}`]: ['2026-05-01'], 'yer:23-kaldirilan-yer': ['2026-05-01'] });
    const wished: Journal = { ...journal, entries: { ...journal.entries, [recordKeys(ELAZIG, 'yer')[0]]: { wish: '2026-05-01' } } };
    expect(buy).not.toBe('');
    expect(provinceStamp(wished, ELAZIG, atlasByPlate).state).toBe('none');
    expect(provinceHistory(wished, ELAZIG, atlasByPlate)).toEqual({ entries: [], earliest: undefined, undated: false, tripDays: 0 });
  });
});

describe('ilin geçmişi', () => {
  it('Gaziantep: ilk gidiş, gezi günü ve kayıtlar Gittiklerim sırasıyla', () => {
    const history = provinceHistory(SAMPLE_JOURNAL, GAZIANTEP, atlasByPlate);
    expect(history).toMatchObject({ earliest: '2026-11-14', undated: false, tripDays: 2 });
    expect(history.entries).toHaveLength(13);
    expect(history.entries).toEqual(journalEntries(SAMPLE_JOURNAL, atlasByPlate).filter(({ plate }) => plate === GAZIANTEP));
    expect(history.entries.map(({ latest }) => latest.date)).toEqual([...Array(3).fill('2026-11-15'), ...Array(10).fill('2026-11-14')]);
  });

  it('Elazığ: tarihsiz ziyaret vardır, bilinen ilk tarih ayrıca verilir', () => {
    const history = provinceHistory(SAMPLE_JOURNAL, ELAZIG, atlasByPlate);
    expect(history).toMatchObject({ earliest: '2025-05-03', undated: true, tripDays: 3 });
    expect(history.entries).toHaveLength(21);
    expect(history.entries.at(-1)?.latest.date).toBeUndefined();
  });

  it('bilinen ilk tarih en eski ziyarettir; aynı kaydın tarihli ve tarihsiz ziyaretleri birlikte sayılır', () => {
    const [place] = recordKeys(ANKARA, 'yer');
    const history = provinceHistory(journalWith({ [place]: ['2026-05-02', undefined, '2024-03-01', '2024-03-01'] }), ANKARA, atlasByPlate);
    expect(history).toMatchObject({ earliest: '2024-03-01', undated: true, tripDays: 2 });
    const undatedOnly = provinceHistory(journalWith({ [place]: [undefined] }), ANKARA, atlasByPlate);
    expect(undatedOnly).toMatchObject({ earliest: undefined, undated: true, tripDays: 0 });
  });
});
