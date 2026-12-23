// Yıllar: yılın sayıları, damgaları, öne çıkan kayıtları, hedefi, yıl çipleri ve “bugün geçmişte” (saf).
// Yılın kaydı, o yıl tarihli en az bir ziyareti olan farklı kayıttır; tarihi bilinmeyen ziyaret hiçbir yıla sayılmaz.
// Bugün parametredir (todayIso). Sayılan kayıtlar birleşik dizindekilerdir
// (derived.ts); damgalar yalnızca atlastan hesaplanır.
import type { AtlasFiles } from '../../data/atlas/types.ts';
import { provinces } from '../../data/provinces.ts';
import type { RecordType } from '../route';
import { compareTr } from '../turkish';
import { isSummaryYear, newestFirst, yearOf } from './dates';
import {
  compareRecords,
  groupBy,
  visitedRecords,
  type AtlasSource,
  type IndexedRecord,
  type VisitedRecord,
} from './derived';
import { GOAL_KINDS, type GoalKind, type Journal, type Rating, type YearGoal } from './model';
import { stampSummary, type ProvinceStamp } from './stamps';

// Kayıt ve söz konusu ziyaretinin tarihi.
export type DatedRecord = IndexedRecord & { readonly key: string; readonly date: string };
export type RatedRecord = DatedRecord & { readonly rating: Rating };

export interface MonthCount {
  // 1–12
  readonly month: number;
  readonly count: number;
}

export interface YearSummary {
  readonly year: number;
  // Yılın farklı kayıtları; records = places + foods + venues.
  readonly records: number;
  readonly places: number;
  readonly foods: number;
  readonly venues: number;
  // Yılın kayıtlarının illeri ve o yıl ilk kez gidilenler; plaka sırasıyla.
  readonly provinces: readonly number[];
  readonly newProvinces: readonly number[];
  // İlk kez o yıl gidilen yer ve yenen lezzet.
  readonly newPlaces: number;
  readonly newFoods: number;
  // Farklı ziyaret tarihi sayısı.
  readonly tripDays: number;
  // Tarihi o yıl olan damgalar, tarihe, sonra il adına göre.
  readonly stamps: readonly ProvinceStamp[];
  // Yılın ilk ve son kaydı; ikisi aynı kayıtsa last yoktur.
  readonly first: DatedRecord | undefined;
  readonly last: DatedRecord | undefined;
  // 4 ya da 5 puan alanlar, en çok 5.
  readonly topRated: readonly RatedRecord[];
  // Yalnızca kaydı olan aylar, ocaktan aralığa.
  readonly months: readonly MonthCount[];
  // En kalabalık ayın sayısı (çubukların tamı); kayıt yoksa 0.
  readonly busiestMonth: number;
}

const MIN_TOP_RATING = 4;
const MAX_TOP_RATED = 5;
const TYPE_ORDER: Readonly<Record<RecordType, number>> = { yer: 0, lezzet: 1, mekan: 2 };

// Plaka → ilin ada göre sırası. Bir kez kurulur: ad karşılaştırması, her gezinin ve satırın illeri dizilirken pahalıdır.
const provinceRanks = new Map([...provinces].sort((a, b) => compareTr(a.name, b.name)).map(({ plate }, rank) => [plate, rank]));

// Ada göre; 81 ilde olmayan plaka en başa gelir.
export function compareProvinces(a: number, b: number): number {
  return (provinceRanks.get(a) ?? -1) - (provinceRanks.get(b) ?? -1) || a - b;
}

// Gün içi sıra: yer, lezzet, mekân; içinde ad.
export function compareWithinDay(a: IndexedRecord & { key: string }, b: IndexedRecord & { key: string }): number {
  return TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || compareRecords(a, b);
}

// Zaman sırası: eskiden yeniye, aynı günde gün içi sıra.
function compareChronological(a: DatedRecord, b: DatedRecord): number {
  return newestFirst(b.date, a.date) || compareWithinDay(a, b);
}

// Puan, sonra puanı aldığı gün (yeni önce), sonra ad.
function compareRated(a: RatedRecord, b: RatedRecord): number {
  return b.rating - a.rating || newestFirst(a.date, b.date) || compareRecords(a, b);
}

// Kaydın sonuçlarda taşınan bölümü: ziyaretleri dışarıda kalır.
export function recordOf(entry: VisitedRecord): IndexedRecord & { key: string } {
  const { key, plate } = entry;
  // Tür ile kayıt birlikte daralsın diye her tür ayrı kurulur.
  switch (entry.type) {
    case 'yer':
      return { key, plate, type: entry.type, record: entry.record };
    case 'lezzet':
      return { key, plate, type: entry.type, record: entry.record };
    case 'mekan':
      return { key, plate, type: entry.type, record: entry.record };
  }
}

// Bir yılın toplanan hâli; kayıtlar tek tek eklenir.
interface YearTally {
  counts: Record<RecordType, number>;
  newCounts: Record<RecordType, number>;
  provinces: Set<number>;
  days: Set<string>;
  months: number[];
  first: DatedRecord | undefined;
  last: DatedRecord | undefined;
  rated: RatedRecord[];
}

function emptyTally(): YearTally {
  return {
    counts: { yer: 0, lezzet: 0, mekan: 0 },
    newCounts: { yer: 0, lezzet: 0, mekan: 0 },
    provinces: new Set(),
    days: new Set(),
    months: Array.from({ length: 12 }, () => 0),
    first: undefined,
    last: undefined,
    rated: [],
  };
}

// Kaydın bir yıldaki ziyaretlerini ekler. visits: o yılın ziyaretleri, yeniden eskiye; en az biri vardır.
function addToTally(tally: YearTally, entry: VisitedRecord, year: number, visits: readonly { date: string; rating?: Rating }[]) {
  tally.counts[entry.type] += 1;
  if (entry.firstDate !== undefined && yearOf(entry.firstDate) === year) {
    tally.newCounts[entry.type] += 1;
  }
  tally.provinces.add(entry.plate);
  let best: { date: string; rating: Rating } | undefined;
  const months = new Set<number>();
  for (const { date, rating } of visits) {
    tally.days.add(date);
    months.add(Number(date.slice(5, 7)));
    // Yeniden eskiye gidildiği için eşit puanda en yeni ziyaretin tarihi kalır.
    if (rating !== undefined && rating >= MIN_TOP_RATING && (best === undefined || rating > best.rating)) {
      best = { date, rating };
    }
  }
  for (const month of months) {
    tally.months[month - 1] += 1;
  }
  const found = recordOf(entry);
  const oldest: DatedRecord = { ...found, date: visits[visits.length - 1].date };
  if (tally.first === undefined || compareChronological(oldest, tally.first) < 0) {
    tally.first = oldest;
  }
  const newest: DatedRecord = { ...found, date: visits[0].date };
  if (tally.last === undefined || compareChronological(newest, tally.last) > 0) {
    tally.last = newest;
  }
  if (best) {
    tally.rated.push({ ...found, ...best });
  }
}

function toSummary(year: number, tally: YearTally, newProvinces: readonly number[], stamps: readonly ProvinceStamp[]): YearSummary {
  const { counts, newCounts, first, last } = tally;
  return {
    year,
    records: counts.yer + counts.lezzet + counts.mekan,
    places: counts.yer,
    foods: counts.lezzet,
    venues: counts.mekan,
    provinces: [...tally.provinces].sort((a, b) => a - b),
    newProvinces: [...newProvinces].sort((a, b) => a - b),
    newPlaces: newCounts.yer,
    newFoods: newCounts.lezzet,
    tripDays: tally.days.size,
    stamps: [...stamps].sort((a, b) => newestFirst(b.date, a.date) || compareProvinces(a.plate, b.plate)),
    first,
    last: last?.key === first?.key ? undefined : last,
    topRated: tally.rated.sort(compareRated).slice(0, MAX_TOP_RATED),
    months: tally.months.flatMap((count, index) => (count > 0 ? [{ month: index + 1, count }] : [])),
    busiestMonth: Math.max(...tally.months),
  };
}

// İllerin ilk gidildiği yıl. İlde tarihsiz ziyaret varsa il hiçbir yılda yeni değildir, burada yer almaz.
function firstYearsOfProvinces(visited: readonly VisitedRecord[]): Map<number, number> {
  const firstDates = new Map<number, string | undefined>();
  for (const { plate, firstDate } of visited) {
    const known = firstDates.has(plate) ? firstDates.get(plate) : firstDate;
    // İki tarihin eskisi; bilinmeyen her tarihten eskidir.
    firstDates.set(plate, newestFirst(known, firstDate) > 0 ? known : firstDate);
  }
  return new Map([...firstDates].flatMap(([plate, date]) => (date === undefined ? [] : [[plate, yearOf(date)] as const])));
}

// only verilirse yalnızca o yıl toplanır: ekranı tek yıl bekleyen hesap ötekileri dolaşmaz.
function summarizeYears(journal: Journal, source: AtlasSource, atlas: AtlasFiles, only?: number): YearSummary[] {
  const visited = visitedRecords(journal, source);
  const tallies = new Map<number, YearTally>();
  for (const entry of visited) {
    const byYear = groupBy(
      entry.visits.flatMap(({ date, rating }) =>
        date === undefined || (only !== undefined && yearOf(date) !== only) ? [] : [{ date, rating }],
      ),
      ({ date }) => yearOf(date),
    );
    for (const [year, visits] of byYear) {
      const tally = tallies.get(year) ?? emptyTally();
      tallies.set(year, tally);
      addToTally(tally, entry, year, visits);
    }
  }
  const newProvinces = groupBy(firstYearsOfProvinces(visited), ([, year]) => year);
  const stamps = groupBy(
    stampSummary(journal, atlas).regions.flatMap(({ provinces: stamped }) => stamped),
    ({ date }) => (date === undefined ? undefined : yearOf(date)),
  );
  return [...tallies]
    .sort(([a], [b]) => b - a)
    .map(([year, tally]) =>
      toSummary(year, tally, (newProvinces.get(year) ?? []).map(([plate]) => plate), stamps.get(year) ?? []),
    );
}

// Tarihli ziyareti olan yıllar, yeniden eskiye. 1900–2100 dışındaki yıllar da vardır (özetleri açılmaz: isSummaryYear).
// source: yılın kayıtları (birleşik dizin); atlas: yılın damgaları.
export function yearSummaries(journal: Journal, source: AtlasSource, atlas: AtlasFiles): YearSummary[] {
  return summarizeYears(journal, source, atlas);
}

// Tek yılın özeti; o yıl tarihli kayıt yoksa sayıları sıfır, listeleri boştur.
export function yearSummary(journal: Journal, year: number, source: AtlasSource, atlas: AtlasFiles): YearSummary {
  return summarizeYears(journal, source, atlas, year)[0] ?? toSummary(year, emptyTally(), [], []);
}

export interface GoalProgress {
  readonly kind: GoalKind;
  // Yılın yeni ili, yeni yeri ya da yeni lezzeti; hedefi aşabilir.
  readonly value: number;
  readonly goal: number;
  readonly reached: boolean;
}

// Konan hedeflerin durumu; il, yer, lezzet sırasıyla. Hedef yoksa boş.
export function goalProgress(goal: YearGoal | undefined, summary: YearSummary): GoalProgress[] {
  const values: Readonly<Record<GoalKind, number>> = {
    provinces: summary.newProvinces.length,
    places: summary.newPlaces,
    foods: summary.newFoods,
  };
  return GOAL_KINDS.flatMap((kind) => {
    const target = goal?.[kind];
    return target === undefined ? [] : [{ kind, value: values[kind], goal: target, reached: values[kind] >= target }];
  });
}

// Tarihli ziyareti olan ve özeti açılabilen yıllar, yeniden eskiye.
export function visitYears(journal: Journal, source: AtlasSource): number[] {
  const dates = visitedRecords(journal, source).flatMap(({ visits }) => visits.flatMap(({ date }) => date ?? []));
  return [...new Set(dates.map(yearOf))].filter(isSummaryYear).sort((a, b) => b - a);
}

const DECEMBER = '12';

// Yıl özetindeki çipler, yeniden eskiye: tarihli ziyareti olan yıllar, hedefi olan yıllar, bu yıl, açık olan yıl ve
// aralıkta gelecek yıl. openYear: adresteki yıl.
export function yearChips(journal: Journal, today: string, source: AtlasSource, openYear?: number): number[] {
  const thisYear = yearOf(today);
  const years = new Set([thisYear, ...Object.keys(journal.goals ?? {}).map(Number)]);
  if (today.slice(5, 7) === DECEMBER) {
    years.add(thisYear + 1);
  }
  if (openYear !== undefined) {
    years.add(openYear);
  }
  visitYears(journal, source).forEach((year) => years.add(year));
  return [...years].filter(isSummaryYear).sort((a, b) => b - a);
}

// yearsAgo: bugünden kaç yıl önce (en az 1).
export type PastDayRecord = DatedRecord & { readonly yearsAgo: number };

// “Bugün geçmişte”: önceki yıllarda tam bugünün gününde gidilenler; yakın yıldan uzağa, sonra ada göre. Aynı kaydın
// ayrı yılları ayrı satırdır, aynı gündeki ziyaretleri tek satırdır. 29 Şubat yalnızca 29 Şubat'ta çıkar.
export function onThisDay(journal: Journal, today: string, source: AtlasSource): PastDayRecord[] {
  const thisYear = yearOf(today);
  const monthAndDay = today.slice(4);
  return visitedRecords(journal, source)
    .flatMap((entry): PastDayRecord[] => {
      const dates = new Set(
        entry.visits.flatMap(({ date }) => (date?.endsWith(monthAndDay) && yearOf(date) < thisYear ? [date] : [])),
      );
      return [...dates].map((date) => ({ ...recordOf(entry), date, yearsAgo: thisYear - yearOf(date) }));
    })
    .sort((a, b) => a.yearsAgo - b.yearsAgo || compareRecords(a, b));
}
