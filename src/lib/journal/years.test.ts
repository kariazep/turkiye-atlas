import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas';
import { addVisit, setGoal, EMPTY_JOURNAL, type Journal, type Rating } from './model';
import { SAMPLE_JOURNAL, SAMPLE_NAMES, SAMPLE_TODAY, journalWith, recordKeys, visitsOf } from './sampleJournal.testHelper';
import { randomOf, randomTripJournal } from './tripJournals.testHelper';
import { goalProgress, onThisDay, visitYears, yearChips, yearSummaries, yearSummary, type YearSummary } from './years';

const ANKARA = 6;
const ARTVIN = 8;
const ELAZIG = 23;
const [place, secondPlace, thirdPlace] = recordKeys(ANKARA, 'yer');
const [food, secondFood] = recordKeys(ANKARA, 'lezzet');

const ankaraNames = new Map(
  [
    [recordKeys(ANKARA, 'yer'), atlasByPlate[ANKARA].places] as const,
    [recordKeys(ANKARA, 'lezzet'), atlasByPlate[ANKARA].foods] as const,
  ].flatMap(([keys, records]) => keys.map((key, index) => [key, records[index].name] as const)),
);
const nameOf = (key: string): string => ankaraNames.get(key) ?? '';

const counts = ({ provinces, newProvinces, places, foods, venues, tripDays, records }: YearSummary) => ({
  provinces: provinces.length,
  newProvinces: newProvinces.length,
  places,
  foods,
  venues,
  tripDays,
  records,
});

describe('örnek defterin yılları', () => {
  it('iki yıl, yeniden eskiye', () => {
    expect(yearSummaries(SAMPLE_JOURNAL, atlasByPlate, atlasByPlate).map(({ year }) => year)).toEqual([2026, 2025]);
    expect(yearSummaries(EMPTY_JOURNAL, atlasByPlate, atlasByPlate)).toEqual([]);
  });

  it('tek yılın özeti, bütün yılların hesabındaki o yılla aynıdır (rastgele 60 defter)', () => {
    const random = randomOf(23);
    const journals = [SAMPLE_JOURNAL, ...Array.from({ length: 60 }, () => randomTripJournal(random))];
    const summaries = journals.flatMap((journal) => yearSummaries(journal, atlasByPlate, atlasByPlate).map((summary) => ({ journal, summary })));
    expect(summaries.length).toBeGreaterThan(100);
    for (const { journal, summary } of summaries) {
      expect(yearSummary(journal, summary.year, atlasByPlate, atlasByPlate)).toEqual(summary);
    }
  });

  it('2026: sayılar, iller ve damgalar', () => {
    const summary = yearSummary(SAMPLE_JOURNAL, 2026, atlasByPlate, atlasByPlate);
    expect(counts(summary)).toEqual({ provinces: 10, newProvinces: 8, places: 37, foods: 25, venues: 2, tripDays: 11, records: 64 });
    expect(summary.provinces).toEqual([6, 8, 23, 27, 38, 44, 50, 53, 58, 61]);
    expect(summary.newProvinces).toEqual([6, 8, 27, 38, 50, 53, 58, 61]);
    expect(summary.stamps.map(({ plate, date }) => [plate, date])).toEqual([
      [38, '2026-04-23'],
      [50, '2026-04-24'],
      [53, '2026-07-14'],
      [27, '2026-11-14'],
    ]);
  });

  it('2025: sayılar ve damga', () => {
    const summary = yearSummary(SAMPLE_JOURNAL, 2025, atlasByPlate, atlasByPlate);
    expect(counts(summary)).toEqual({ provinces: 6, newProvinces: 5, places: 20, foods: 12, venues: 1, tripDays: 8, records: 33 });
    expect(summary.stamps.map(({ plate }) => plate)).toEqual([21]);
  });

  it('2026 ayları', () => {
    const summary = yearSummary(SAMPLE_JOURNAL, 2026, atlasByPlate, atlasByPlate);
    expect(summary.months).toEqual([
      { month: 4, count: 26 },
      { month: 7, count: 18 },
      { month: 8, count: 4 },
      { month: 9, count: 3 },
      { month: 11, count: 13 },
    ]);
    expect(summary.busiestMonth).toBe(26);
  });

  it('yılın ilk ve son kaydı', () => {
    const { first, last } = yearSummary(SAMPLE_JOURNAL, 2026, atlasByPlate, atlasByPlate);
    expect([first?.record.name, first?.date]).toEqual([SAMPLE_NAMES.firstOf2026, '2026-04-22']);
    expect([last?.record.name, last?.date]).toEqual([SAMPLE_NAMES.lastOf2026, '2026-11-15']);
  });

  it('puan yoktur', () => {
    expect(yearSummary(SAMPLE_JOURNAL, 2026, atlasByPlate, atlasByPlate).topRated).toEqual([]);
  });
});

describe('yılın sayıları', () => {
  it('kaydı olmayan yıl sıfır ve boştur', () => {
    const summary = yearSummary(SAMPLE_JOURNAL, 2024, atlasByPlate, atlasByPlate);
    expect(counts(summary)).toEqual({ provinces: 0, newProvinces: 0, places: 0, foods: 0, venues: 0, tripDays: 0, records: 0 });
    expect(summary).toMatchObject({ year: 2024, stamps: [], first: undefined, last: undefined, topRated: [], months: [], busiestMonth: 0 });
  });

  it('tarihsiz ziyareti de olan kayıt yılın kaydıdır ama yeni değildir; ili de yeni il değildir', () => {
    const summary = yearSummary(journalWith({ [place]: ['2026-05-01', undefined], [secondPlace]: ['2026-05-01'] }), 2026, atlasByPlate, atlasByPlate);
    expect(summary).toMatchObject({ places: 2, newPlaces: 1, provinces: [ANKARA], newProvinces: [] });
  });

  it('yalnızca tarihsiz ziyaret hiçbir yıl açmaz', () => {
    expect(yearSummaries(journalWith({ [place]: [undefined] }), atlasByPlate, atlasByPlate)).toEqual([]);
  });

  it('yalnızca mekânına gidilen il yeni il olur, damga almaz', () => {
    const [venue] = recordKeys(ELAZIG, 'mekan');
    expect(yearSummary(journalWith({ [venue]: ['2026-05-01'] }), 2026, atlasByPlate, atlasByPlate)).toMatchObject({
      venues: 1,
      provinces: [ELAZIG],
      newProvinces: [ELAZIG],
      stamps: [],
      newPlaces: 0,
      newFoods: 0,
    });
  });

  it('iki yılda gidilen kayıt ikisinde de sayılır, yalnızca ilkinde yenidir', () => {
    const journal = journalWith({ [food]: ['2026-05-01', '2025-05-01', '2026-06-01'] });
    expect(yearSummary(journal, 2025, atlasByPlate, atlasByPlate)).toMatchObject({ foods: 1, newFoods: 1, newProvinces: [ANKARA], tripDays: 1 });
    expect(yearSummary(journal, 2026, atlasByPlate, atlasByPlate)).toMatchObject({ foods: 1, newFoods: 0, newProvinces: [], tripDays: 2, records: 1 });
  });

  it('ilin ilk yılı, defterdeki sırası ne olursa olsun en eski kaydındandır', () => {
    const journal = journalWith({ [place]: ['2026-05-01'], [food]: ['2024-05-01'], [secondPlace]: ['2025-05-01'] });
    expect(yearSummaries(journal, atlasByPlate, atlasByPlate).map(({ year, newProvinces }) => [year, newProvinces])).toEqual([[2026, []], [2025, []], [2024, [ANKARA]]]);
  });

  it('aynı günde üç kayıt bir gezi günüdür', () => {
    const journal = journalWith(visitsOf(ANKARA, 'yer', ['2026-05-01', '2026-05-01', '2026-05-01']));
    expect(yearSummary(journal, 2026, atlasByPlate, atlasByPlate)).toMatchObject({ places: 3, tripDays: 1 });
  });

  it('bir kayıt iki ayda ayrı ayrı, aynı ayda bir kez sayılır', () => {
    const journal = journalWith({ [place]: ['2026-05-01', '2026-05-09', '2026-07-01'], [food]: ['2026-07-02'] });
    expect(yearSummary(journal, 2026, atlasByPlate, atlasByPlate)).toMatchObject({ months: [{ month: 5, count: 1 }, { month: 7, count: 2 }], busiestMonth: 2, records: 2 });
  });

  it('“Ne alınır” kayıtları ve atlasta olmayan kimlikler sayılmaz', () => {
    const buy = atlasByPlate[ELAZIG].buys?.[0].id ?? '';
    expect(yearSummaries(journalWith({ [`alinir:${buy}`]: ['2026-05-01'], 'yer:23-kaldirilan-yer': ['2026-05-01'] }), atlasByPlate, atlasByPlate)).toEqual([]);
  });

  it('ileri tarihli ziyaret kendi yılında sayılır; 1900 öncesi yılın satırı vardır', () => {
    const journal = journalWith({ [place]: ['2027-05-01', '1899-05-01'] });
    expect(yearSummaries(journal, atlasByPlate, atlasByPlate).map(({ year, places, newPlaces }) => [year, places, newPlaces])).toEqual([[2027, 1, 0], [1899, 1, 1]]);
  });

  it('aynı gün basılan damgalar il adına göre sıralanır', () => {
    const day = '2026-05-01';
    const plates = [35, 6, 1];
    const journal = journalWith(
      Object.assign({}, ...plates.flatMap((plate) => [visitsOf(plate, 'yer', Array(5).fill(day)), visitsOf(plate, 'lezzet', Array(3).fill(day))])),
    );
    expect(yearSummary(journal, 2026, atlasByPlate, atlasByPlate).stamps.map(({ plate }) => plate)).toEqual([1, 6, 35]);
  });
});

describe('yılın ilk ve son kaydı', () => {
  it('aynı günde yer, lezzet, mekân sırası, sonra ad', () => {
    const day = '2026-05-01';
    const [venue] = recordKeys(ELAZIG, 'mekan');
    const places = [place, secondPlace, thirdPlace];
    const journal = journalWith({ [venue]: [day], [food]: [day], ...Object.fromEntries(places.map((key) => [key, [day]])) });
    const names = places.map(nameOf).sort((a, b) => a.localeCompare(b, 'tr'));
    expect(yearSummary(journal, 2026, atlasByPlate, atlasByPlate)).toMatchObject({ first: { type: 'yer', record: { name: names[0] } }, last: { key: venue } });
    const foods = [food, secondFood].map(nameOf).sort((a, b) => a.localeCompare(b, 'tr'));
    const onlyFoods = journalWith({ [secondFood]: [day], [food]: [day] });
    expect(yearSummary(onlyFoods, 2026, atlasByPlate, atlasByPlate)).toMatchObject({ first: { record: { name: foods[0] } }, last: { record: { name: foods[1] } } });
  });

  it('tek kayıtlı yılda son yoktur, kaydın iki ziyareti olsa da', () => {
    const summary = yearSummary(journalWith({ [place]: ['2026-08-01', '2026-05-01'] }), 2026, atlasByPlate, atlasByPlate);
    expect(summary.first).toMatchObject({ key: place, date: '2026-05-01' });
    expect(summary.last).toBeUndefined();
  });
});

describe('yılın en yüksek puanları', () => {
  const rated = (date: string, rating?: Rating) => (rating === undefined ? { date } : { date, rating });

  it('kaydın o yılki en yüksek puanı ve o puanı aldığı en yeni gün; 3 ve altı girmez', () => {
    const journal = journalWith({
      [place]: [rated('2026-03-01', 5), rated('2026-04-01', 5), rated('2026-05-01', 4), rated('2025-05-01', 4)],
      [secondPlace]: [rated('2026-06-01', 4), rated('2026-07-01')],
      [thirdPlace]: [rated('2026-06-01', 3)],
      [food]: [{ rating: 5 }, rated('2026-06-01', 2)],
    });
    expect(yearSummary(journal, 2026, atlasByPlate, atlasByPlate).topRated.map(({ key, rating, date }) => [key, rating, date])).toEqual([
      [place, 5, '2026-04-01'],
      [secondPlace, 4, '2026-06-01'],
    ]);
    expect(yearSummary(journal, 2025, atlasByPlate, atlasByPlate).topRated.map(({ key, rating, date }) => [key, rating, date])).toEqual([[place, 4, '2025-05-01']]);
  });

  it('puan, sonra yeni tarih, sonra ad; en çok beş', () => {
    const keys = recordKeys(ANKARA, 'yer').slice(0, 7);
    const sameDay = keys.slice(2).sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'tr'));
    const journal = journalWith({
      [keys[0]]: [rated('2026-01-01', 5)],
      [keys[1]]: [rated('2026-09-01', 4)],
      ...Object.fromEntries(sameDay.toReversed().map((key) => [key, [rated('2026-08-01', 4)]])),
    });
    expect(yearSummary(journal, 2026, atlasByPlate, atlasByPlate).topRated.map(({ key }) => key)).toEqual([keys[0], keys[1], ...sameDay.slice(0, 3)]);
  });
});

describe('yılın hedefi', () => {
  const summary = yearSummary(SAMPLE_JOURNAL, 2026, atlasByPlate, atlasByPlate);

  it('yalnızca konan hedefler; il, yer, lezzet sırasıyla', () => {
    expect(goalProgress(undefined, summary)).toEqual([]);
    expect(goalProgress({ foods: 30, places: 50, provinces: 10 }, summary)).toEqual([
      { kind: 'provinces', value: 8, goal: 10, reached: false },
      { kind: 'places', value: 37, goal: 50, reached: false },
      { kind: 'foods', value: 25, goal: 30, reached: false },
    ]);
  });

  it('ulaşılan ve aşılan hedef', () => {
    expect(goalProgress({ provinces: 8 }, summary)).toEqual([{ kind: 'provinces', value: 8, goal: 8, reached: true }]);
    expect(goalProgress({ provinces: 5 }, summary)).toEqual([{ kind: 'provinces', value: 8, goal: 5, reached: true }]);
  });

  it('yeni olanlar sayılır: yeniden gidilen yer hedefe katılmaz', () => {
    const again = yearSummary(journalWith({ [place]: ['2025-05-01', '2026-05-01'], [secondPlace]: ['2026-05-01'] }), 2026, atlasByPlate, atlasByPlate);
    expect(goalProgress({ provinces: 1, places: 1 }, again).map(({ value }) => value)).toEqual([0, 1]);
  });
});

describe('yıl çipleri', () => {
  const thisDecember = '2026-12-23';
  const november = '2026-11-30';

  it('aralıkta gelecek yıl vardır, kasımda yoktur', () => {
    expect(yearChips(SAMPLE_JOURNAL, thisDecember, atlasByPlate)).toEqual([2027, 2026, 2025]);
    expect(yearChips(SAMPLE_JOURNAL, november, atlasByPlate)).toEqual([2026, 2025]);
  });

  it('hedefi olan yıl her ayda vardır', () => {
    expect(yearChips(setGoal(SAMPLE_JOURNAL, 2027, 'provinces', 12), november, atlasByPlate)).toEqual([2027, 2026, 2025]);
  });

  it('boş defterde bu yıl; aralıkta gelecek yıl da', () => {
    expect(yearChips(EMPTY_JOURNAL, november, atlasByPlate)).toEqual([2026]);
    expect(yearChips(EMPTY_JOURNAL, thisDecember, atlasByPlate)).toEqual([2027, 2026]);
  });

  it('açık olan yıl, kaydı olmasa da vardır', () => {
    expect(yearChips(SAMPLE_JOURNAL, november, atlasByPlate, 2019)).toEqual([2026, 2025, 2019]);
    expect(yearChips(SAMPLE_JOURNAL, november, atlasByPlate, 2025)).toEqual([2026, 2025]);
  });

  it('1900–2100 dışındaki yıl ve tarihsiz ziyaret çip üretmez', () => {
    expect(yearChips(journalWith({ [place]: ['1899-05-01', undefined, '1900-01-01'] }), november, atlasByPlate)).toEqual([2026, 1900]);
    expect(yearChips(EMPTY_JOURNAL, '2100-12-05', atlasByPlate)).toEqual([2100]);
  });
});

describe('ziyaret yılları', () => {
  it('yalnızca tarihli ziyareti olan yıllardır, yeniden eskiye', () => {
    expect(visitYears(SAMPLE_JOURNAL, atlasByPlate)).toEqual([2026, 2025]);
    expect(visitYears(setGoal(SAMPLE_JOURNAL, 2027, 'provinces', 12), atlasByPlate)).toEqual([2026, 2025]);
    expect(visitYears(EMPTY_JOURNAL, atlasByPlate)).toEqual([]);
  });

  it('tarihsiz ziyaret, 1900–2100 dışındaki yıl ve atlasta olmayan kayıt yıl üretmez', () => {
    const journal = journalWith({ [place]: [undefined, '1899-05-01', '2101-05-01', '1900-01-01', '2100-12-31'], 'yer:23-yok': ['2020-05-01'] });
    expect(visitYears(journal, atlasByPlate)).toEqual([2100, 1900]);
  });
});

describe('bugün geçmişte', () => {
  const rows = (journal: Journal, today: string) => onThisDay(journal, today, atlasByPlate).map(({ key, date, yearsAgo }) => [key, date, yearsAgo]);

  it('örnek defter: bir yıl önce bugün, ada göre', () => {
    const found = onThisDay(SAMPLE_JOURNAL, SAMPLE_TODAY, atlasByPlate);
    expect(found.map(({ record }) => record.name)).toEqual(SAMPLE_NAMES.onThisDay);
    expect(found.map(({ plate, date, yearsAgo }) => [plate, date, yearsAgo])).toEqual([[ELAZIG, '2025-12-23', 1], [ELAZIG, '2025-12-23', 1]]);
  });

  it('bugünkü, ileri tarihli ve tarihsiz ziyaretler çıkmaz', () => {
    expect(rows(journalWith({ [place]: ['2026-12-23', '2027-12-23', undefined, '2025-12-22'] }), SAMPLE_TODAY)).toEqual([]);
  });

  it('29 Şubat yalnızca 29 Şubat’ta çıkar', () => {
    const journal = journalWith({ [place]: ['2024-02-29'] });
    expect(rows(journal, '2027-02-28')).toEqual([]);
    expect(rows(journal, '2027-03-01')).toEqual([]);
    expect(rows(journal, '2028-02-29')).toEqual([[place, '2024-02-29', 4]]);
  });

  it('ayrı yıllar ayrı satır, aynı gündeki iki ziyaret tek satır; yakın yıl önce', () => {
    const journal = journalWith({ [place]: ['2023-12-23', '2025-12-23', '2025-12-23'], [food]: ['2024-12-23'] });
    expect(rows(journal, SAMPLE_TODAY)).toEqual([
      [place, '2025-12-23', 1],
      [food, '2024-12-23', 2],
      [place, '2023-12-23', 3],
    ]);
  });

  it('bugün eklenen ziyaret, eski yılın satırını değiştirmez', () => {
    const [{ key }] = onThisDay(SAMPLE_JOURNAL, SAMPLE_TODAY, atlasByPlate);
    const journal = addVisit(SAMPLE_JOURNAL, 'lezzet', key.slice('lezzet:'.length), SAMPLE_TODAY);
    expect(rows(journal, SAMPLE_TODAY)).toEqual(rows(SAMPLE_JOURNAL, SAMPLE_TODAY));
  });

  it('Artvin’e giden örnek kayıt kendi gününde çıkar', () => {
    expect(onThisDay(SAMPLE_JOURNAL, '2028-07-16', atlasByPlate).map(({ plate, yearsAgo }) => [plate, yearsAgo])).toEqual([[ARTVIN, 2], [ARTVIN, 2], [ARTVIN, 2]]);
  });
});
