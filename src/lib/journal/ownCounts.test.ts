// Kendi yerin hesaplarda: sayaçlar, yıllar, hedef, geziler, listeler, sıralama, il boyaması birleşik dizinden; damga ve
// oranlar yalnızca atlastan sayar. Örnek deftere bir kendi yer eklenir, iki defter karşılaştırılır.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { atlasFor } from '../../data/atlas/merged';
import { journalCounters, journalEntries, provinceProgress, venueTastings, visitedProvincePlates, wishEntries } from './derived';
import { OWN_PLACES_LIST, listRecords, summarizeList } from './lists';
import type { Journal, OwnPlace, Visit } from './model';
import { kindRankings, kindScope, rankingOf } from './rankedScopes';
import { SAMPLE_JOURNAL, SAMPLE_TODAY, SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL } from './sampleJournal.testHelper';
import { provinceHistory, provinceStamp, stampSummary } from './stamps';
import { journalStats } from './stats';
import { calendarDay, calendarMonth } from './tripCalendar';
import { tripPreview } from './tripForm';
import { tripSummary, tripTimeline, undatedRecordCount } from './trips';
import { goalProgress, onThisDay, yearChips, yearSummaries, yearSummary } from './years';

const KEY = 'yer:kmja3kb12';
const [ELAZIG, MALATYA, KONYA] = [23, 44, 42];

// Deftere ziyaretli bir kendi yer ekler.
function withOwn(base: Journal, place: Partial<OwnPlace>, visits: readonly Visit[], key = KEY): Journal {
  const own: OwnPlace = { name: 'Dedemin bağı', province: ELAZIG, kind: 'doga', ...place };
  return { ...base, own: { ...base.own, [key]: own }, entries: { ...base.entries, [key]: { visits: [...visits] } } };
}
const elazig = withOwn(SAMPLE_JOURNAL, {}, [{ date: '2026-08-14' }]);
const source = atlasFor(elazig);
const stampsOf = (journal: Journal) => stampSummary(journal, atlasByPlate);

describe('Elazığ’da ziyaretli kendi yer', () => {
  it('Defterim’in sayaçlarına ve listelerine girer', () => {
    expect(journalCounters(SAMPLE_JOURNAL, atlasByPlate).places).toBe(65);
    expect(journalCounters(elazig, source)).toEqual({ ...journalCounters(SAMPLE_JOURNAL, atlasByPlate), places: 66 });
    expect(journalEntries(elazig, source).find(({ key }) => key === KEY)).toMatchObject({ plate: ELAZIG, record: { own: true, name: 'Dedemin bağı' } });
    const wished: Journal = { ...elazig, entries: { ...elazig.entries, [KEY]: { wish: '2026-10-01' } } };
    expect(wishEntries(wished, source).map(({ key }) => key)).toEqual([KEY]);
    expect(journalCounters(wished, source)).toMatchObject({ places: 65, wishes: 1 });
  });

  it('yıl özetinin yer sayısı bir artar; damgaları, öteki yıllar ve lezzetler değişmez', () => {
    const before = yearSummaries(SAMPLE_JOURNAL, atlasByPlate, atlasByPlate);
    const after = yearSummaries(elazig, source, atlasByPlate);
    expect(after[0]).toMatchObject({ year: 2026, records: before[0].records + 1, places: before[0].places + 1, newPlaces: before[0].newPlaces + 1, foods: before[0].foods });
    expect(after[0].stamps).toEqual(before[0].stamps);
    expect(after.slice(1)).toEqual(before.slice(1));
    expect(yearSummary(elazig, 2026, source, atlasByPlate)).toEqual(after[0]);
  });

  it('damga sayısı ve tarihleri, “gezilen x/y”, tür oranları değişmez', () => {
    expect(stampsOf(elazig)).toEqual(stampsOf(SAMPLE_JOURNAL));
    expect(provinceProgress(elazig, atlasByPlate[ELAZIG])).toEqual(provinceProgress(SAMPLE_JOURNAL, atlasByPlate[ELAZIG]));
    const [before, after] = [journalStats(SAMPLE_JOURNAL, atlasByPlate, atlasByPlate), journalStats(elazig, source, atlasByPlate)];
    expect(after.placeKinds).toEqual(before.placeKinds);
    expect(after.foodCategories).toEqual(before.foodCategories);
    expect(after).toMatchObject({ records: before.records + 1, provinces: before.provinces });
  });

  it('hedefe sayılır', () => {
    const progress = (journal: Journal) => goalProgress({ places: 50 }, yearSummary(journal, 2026, atlasFor(journal), atlasByPlate))[0].value;
    expect(progress(elazig)).toBe(progress(SAMPLE_JOURNAL) + 1);
  });
});

describe('damgaya bir yer kalan ilde kendi yer', () => {
  const malatya = withOwn(SAMPLE_JOURNAL, { province: MALATYA }, [{ date: '2026-09-05' }]);
  it('damga çıkmaz: Pasaport’ta, il sayfasında ve yıl özetinde; “doğa” oranı değişmez', () => {
    expect(provinceStamp(SAMPLE_JOURNAL, MALATYA, atlasByPlate)).toMatchObject({ state: 'started', places: { count: 4, need: 5 }, foods: { count: 3, need: 3 } });
    expect(stampsOf(malatya)).toEqual(stampsOf(SAMPLE_JOURNAL));
    expect(provinceStamp(malatya, MALATYA, atlasByPlate)).toEqual(provinceStamp(SAMPLE_JOURNAL, MALATYA, atlasByPlate));
    const summary = yearSummary(malatya, 2026, atlasFor(malatya), atlasByPlate);
    expect(summary.stamps).toEqual(yearSummary(SAMPLE_JOURNAL, 2026, atlasByPlate, atlasByPlate).stamps);
    expect(summary.stamps.some(({ plate }) => plate === MALATYA)).toBe(false);
    const nature = (journal: Journal) => journalStats(journal, atlasFor(journal), atlasByPlate).placeKinds.find(({ key }) => key === 'doga');
    expect(nature(malatya)).toEqual(nature(SAMPLE_JOURNAL));
  });
});

describe('hiç atlas kaydına gidilmemiş ilde kendi yer', () => {
  const konya = withOwn(SAMPLE_JOURNAL, { province: KONYA }, [{ date: '2026-10-06' }, { date: '2025-06-01' }]);
  const merged = atlasFor(konya);

  it('ili boyar ve “x/81”i artırır; damgayı başlatmaz', () => {
    expect(visitedProvincePlates(SAMPLE_JOURNAL, atlasByPlate).has(KONYA)).toBe(false);
    expect(visitedProvincePlates(konya, merged)).toEqual(new Set([...visitedProvincePlates(SAMPLE_JOURNAL, atlasByPlate), KONYA]));
    expect(journalCounters(konya, merged).provinces).toBe(16);
    expect(provinceStamp(konya, KONYA, atlasByPlate)).toMatchObject({ state: 'none', places: { count: 0 }, foods: { count: 0 } });
    expect(yearSummary(konya, 2025, merged, atlasByPlate).newProvinces).toContain(KONYA);
  });

  it('il pasaport sayfasının geçmişi kaydı, ilk gidişi ve gezi günlerini sayar', () => {
    expect(provinceHistory(konya, KONYA, merged)).toMatchObject({ entries: [{ key: KEY, count: 2 }], earliest: '2025-06-01', undated: false, tripDays: 2 });
  });

  it('İstatistik’te bölge, “en çok kaydın olan il” ve tarihi bilinmeyen sayılır', () => {
    const undated = withOwn(konya, { province: KONYA }, [{}], 'mekan:kmja3kb13');
    const crowded = Array.from({ length: 20 }, (_, index) => index).reduce(
      (journal, index) => withOwn(journal, { province: KONYA }, [{ date: '2026-10-06' }], `yer:kmja3kc${10 + index}`),
      undated,
    );
    const stats = journalStats(crowded, atlasFor(crowded), atlasByPlate);
    const before = journalStats(SAMPLE_JOURNAL, atlasByPlate, atlasByPlate);
    const region = (from: typeof stats) => from.regions.find(({ key }) => key === 'İç Anadolu')?.count ?? 0;
    expect(region(stats)).toBe(region(before) + 1);
    expect(stats.topProvinces[0]).toEqual({ plate: KONYA, count: 22 });
    expect(stats.undated).toEqual({ ...before.undated, venues: before.undated.venues + 1 });
  });
});

describe('günler, yıllar, geziler ve listeler', () => {
  it('“bugün geçmişte” ve yıl çipleri', () => {
    const past = withOwn(SAMPLE_JOURNAL, {}, [{ date: '2019-12-23' }]);
    expect(onThisDay(past, SAMPLE_TODAY, atlasFor(past)).at(-1)).toMatchObject({ key: KEY, yearsAgo: 7 });
    expect(yearChips(past, SAMPLE_TODAY, atlasFor(past))).toContain(2019);
    expect(yearChips(past, SAMPLE_TODAY, atlasByPlate)).not.toContain(2019);
  });

  it('gezinin ve bağlı olmayan günlerin sayıları, takvimin günü ve formun önizlemesi', () => {
    const inTrip = withOwn(SAMPLE_TRIP_JOURNAL, { province: 61 }, [{ date: '2026-07-13' }, {}]);
    const merged = atlasFor(inTrip);
    const id = SAMPLE_TRIP_IDS.karadeniz;
    const before = tripSummary(SAMPLE_TRIP_JOURNAL, id, atlasByPlate);
    expect(tripSummary(inTrip, id, merged)).toMatchObject({ records: (before?.records ?? 0) + 1, places: (before?.places ?? 0) + 1, days: 4 });
    expect(tripTimeline(inTrip, SAMPLE_TODAY, merged).tripDays).toBe(tripTimeline(SAMPLE_TRIP_JOURNAL, SAMPLE_TODAY, atlasByPlate).tripDays + 1);
    const month = { year: 2026, month: 7 };
    expect(calendarMonth(inTrip, month, merged).days[12]).toMatchObject({ records: 1, inTrip: true });
    expect(calendarDay(inTrip, '2026-07-13', merged)?.rows.map(({ key }) => key)).toEqual([KEY]);
    expect(undatedRecordCount(inTrip, merged)).toBe(undatedRecordCount(SAMPLE_TRIP_JOURNAL, atlasByPlate) + 1);
    const preview = (journal: Journal) => tripPreview(journal, id, { start: '2026-07-12', end: '2026-07-16' }, atlasFor(journal))?.visits ?? 0;
    expect(preview(inTrip)).toBe(preview(SAMPLE_TRIP_JOURNAL) + 1);
  });

  it('durağı kendi yerin olan gezi rotası sayılır', () => {
    const base = withOwn(SAMPLE_TRIP_JOURNAL, { lat: 38.5, lon: 39.3 }, [{}]);
    const { nemrut } = SAMPLE_TRIP_IDS;
    const trip = base.trips?.[nemrut];
    const journal: Journal = { ...base, trips: { ...base.trips, [nemrut]: { name: 'Nemrut', ...trip, route: { stops: [KEY, ...(trip?.route?.stops ?? [])] } } } };
    expect(tripSummary(journal, nemrut, atlasFor(journal))?.stops).toBe(6);
  });

  it('listede sayılır; “Kendi yerlerin” bütün kendi yerlerini, gidilmemişleri de verir', () => {
    const id = 'lmja3k9z0';
    const listed: Journal = {
      ...elazig,
      lists: { [id]: { name: 'Bağlar', color: 'pine', items: [KEY] } },
      own: { ...elazig.own, 'mekan:kmja3kb13': { name: 'Fırın', province: MALATYA } },
    };
    const merged = atlasFor(listed);
    const summary = (list: string) => summarizeList(listed, listRecords(listed, list, merged) ?? []);
    expect(summary(id)).toMatchObject({ count: 1, visited: 1, plates: [ELAZIG] });
    expect(summary(OWN_PLACES_LIST)).toMatchObject({ count: 2, visited: 1, mixed: true });
    expect(listRecords(SAMPLE_JOURNAL, OWN_PLACES_LIST, atlasByPlate)).toEqual([]);
  });

  it('türünün sıralamasına aday olur', () => {
    const kind = { kind: 'yer', sub: 'doga' } as const;
    const keys = rankingOf(elazig, kindScope(kind), source).candidates.map(({ key }) => key);
    expect(keys).toContain(KEY);
    const ranked: Journal = { ...elazig, rankings: { 'yer:doga': [KEY] } };
    expect(kindRankings(ranked, source)).toEqual([{ kind, count: keys.length, ranked: 1 }]);
  });

  it('kendi mekânı bir lezzetin yeri olarak yazılmışsa (yalnızca elle düzenlenmiş dosyada) hesap düşmez', () => {
    const [food] = Object.keys(SAMPLE_JOURNAL.entries).filter((key) => key.startsWith('lezzet:'));
    const key = 'mekan:kmja3kb13';
    const journal: Journal = {
      ...SAMPLE_JOURNAL,
      own: { [key]: { name: 'Fırın', province: ELAZIG } },
      entries: { ...SAMPLE_JOURNAL.entries, [food]: { visits: [{ where: { venue: 'kmja3kb13' } }] } },
    };
    expect(venueTastings(journal, 'kmja3kb13', atlasFor(journal)).map((tasting) => tasting.key)).toEqual([food]);
  });
});
