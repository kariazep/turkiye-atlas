// Gezi hesabı (saf): ziyaretin gezisi, gezinin sayıları ve günleri, çizelge, tarihsiz ziyaretleri bağlama ve ziyaret
// formundaki gezi seçimi. Takvim tripCalendar.ts'te, gezi formunun hesabı tripForm.ts'tedir.
// Hiçbiri saklanmaz, defterden hesaplanır. Bugün parametredir (todayIso). Yalnızca kaynakta (atlasta) bulunan yer,
// lezzet ve mekân sayılır (derived.ts); “Ne alınır” kayıtları ve düşmüş kimlikler sayılmaz.
import { stopsOf } from '../../data/atlas/stops';
import { compareTr } from '../turkish';
import { dayNumber, newestFirst, yearOf } from './dates';
import { groupBy, visitedRecords, type AtlasSource, type IndexedRecord, type VisitedRecord } from './derived';
import { NO_TRIP, sortedVisits, tripByDate, type Journal, type Rating, type Trip, type Visit } from './model';
import { compareProvinces, compareWithinDay, recordOf } from './years';

// Ziyaretin gezisi; yoksa undefined. Elle bağ tarihten üstündür; artık olmayan geziyi gösteren bağ yok sayılır.
export function tripOfVisit(journal: Pick<Journal, 'trips'>, { trip, date }: Visit): string | undefined {
  if (trip === NO_TRIP) {
    return undefined;
  }
  if (trip !== undefined && Object.hasOwn(journal.trips ?? {}, trip)) {
    return trip;
  }
  return date === undefined ? undefined : tripByDate(journal, date);
}

// Sayılan bir ziyaret, kaydı ve gezisiyle.
export interface PlacedVisit {
  readonly entry: VisitedRecord;
  readonly visit: Visit;
  readonly tripId: string | undefined;
}

// Bir günde (ya da gezinin tarihsizlerinde) gidilen kayıt. count: o günkü ziyaret sayısı; rating: o günün en yüksek puanı.
export type DayRecord = IndexedRecord & {
  readonly key: string;
  readonly count: number;
  readonly rating: Rating | undefined;
};

export interface TripSummary {
  readonly id: string;
  // Defterdeki gezi: ad, tarihler, not, rota.
  readonly trip: Trip;
  readonly visits: number;
  // Farklı kayıtlar; records = places + foods + venues.
  readonly records: number;
  readonly places: number;
  readonly foods: number;
  readonly venues: number;
  // Farklı ziyaret tarihi sayısı (takvim uzunluğu değil); tarihsiz ziyaret gün saymaz.
  readonly days: number;
  // Kayıtların illeri, ada göre.
  readonly provinces: readonly number[];
  // Rotanın atlasta karşılığı olan durakları.
  readonly stops: number;
}

// Gezisi olmayan ziyaretlerin ardışık günleri. Aynı gün bir gezide de görünebilir; sayılar yalnızca gezisizlerindir.
export interface LooseDays {
  readonly start: string;
  readonly end: string;
  readonly records: number;
  readonly provinces: readonly number[];
  // Ziyaretlerin hepsi elle gezi dışında tutulmuş: bu günlerden gezi açılsa hiçbiri girmezdi.
  readonly allExcluded: boolean;
}

// Defterin günden (bugünden) bağımsız hesabı.
export interface TripBook {
  readonly summaries: ReadonlyMap<string, TripSummary>;
  readonly byTrip: ReadonlyMap<string | undefined, readonly PlacedVisit[]>;
  // Tarihi bilinen ziyaretler, güne göre.
  readonly byDay: ReadonlyMap<string, readonly PlacedVisit[]>;
  // Eskiden yeniye.
  readonly loose: readonly LooseDays[];
}

function provincesOf(visits: readonly PlacedVisit[]): number[] {
  return [...new Set(visits.map(({ entry }) => entry.plate))].sort(compareProvinces);
}

const isDated = (placed: PlacedVisit): placed is PlacedVisit & { visit: { date: string } } => placed.visit.date !== undefined;

function summarize(id: string, trip: Trip, visits: readonly PlacedVisit[], source: AtlasSource): TripSummary {
  const entries = [...new Set(visits.map(({ entry }) => entry))];
  const countOf = (type: IndexedRecord['type']) => entries.filter((entry) => entry.type === type).length;
  return {
    id,
    trip,
    visits: visits.length,
    records: entries.length,
    places: countOf('yer'),
    foods: countOf('lezzet'),
    venues: countOf('mekan'),
    days: new Set(visits.filter(isDated).map(({ visit }) => visit.date)).size,
    provinces: provincesOf(visits),
    stops: trip.route ? stopsOf(trip.route.stops, source).length : 0,
  };
}

function looseDays(visits: readonly PlacedVisit[]): LooseDays[] {
  const days = [...groupBy(visits.filter(isDated), ({ visit }) => visit.date)].sort(([a], [b]) => (a < b ? -1 : 1));
  const runs: { start: string; end: string; visits: PlacedVisit[] }[] = [];
  for (const [date, ofDay] of days) {
    const last = runs.at(-1);
    if (last && dayNumber(date) - dayNumber(last.end) === 1) {
      last.end = date;
      last.visits.push(...ofDay);
    } else {
      runs.push({ start: date, end: date, visits: [...ofDay] });
    }
  }
  return runs.map(({ start, end, visits: ofRun }) => ({
    start,
    end,
    records: new Set(ofRun.map(({ entry }) => entry)).size,
    provinces: provincesOf(ofRun),
    allExcluded: ofRun.every(({ visit }) => visit.trip === NO_TRIP),
  }));
}

function buildBook(journal: Journal, source: AtlasSource): TripBook {
  const placed: PlacedVisit[] = [];
  for (const entry of visitedRecords(journal, source)) {
    for (const visit of entry.visits) {
      placed.push({ entry, visit, tripId: tripOfVisit(journal, visit) });
    }
  }
  const byTrip = groupBy(placed, ({ tripId }) => tripId);
  return {
    summaries: new Map(
      Object.entries(journal.trips ?? {}).map(([id, trip]) => [id, summarize(id, trip, byTrip.get(id) ?? [], source)]),
    ),
    byTrip,
    byDay: groupBy(placed.filter(isDated), ({ visit }) => visit.date),
    loose: looseDays(byTrip.get(undefined) ?? []),
  };
}

// Defter değişmez bir nesnedir: hesap defter ve kaynak başına bir kez yapılır, bütün ekranlar bunu paylaşır.
const bookCache = new WeakMap<Journal, WeakMap<AtlasSource, TripBook>>();

export function tripBook(journal: Journal, source: AtlasSource): TripBook {
  let bySource = bookCache.get(journal);
  if (!bySource) {
    bySource = new WeakMap();
    bookCache.set(journal, bySource);
  }
  let book = bySource.get(source);
  if (!book) {
    book = buildBook(journal, source);
    bySource.set(source, book);
  }
  return book;
}

// Aynı günün ziyaretlerinden satırlar, gün içi sırada; aynı kaydın ziyaretleri tek satırdır.
export function dayRecords(visits: readonly PlacedVisit[]): DayRecord[] {
  return [...groupBy(visits, ({ entry }) => entry)]
    .map(([entry, ofRecord]): DayRecord => {
      const ratings = ofRecord.flatMap(({ visit }) => visit.rating ?? []);
      const best = ratings.reduce<Rating | undefined>((max, rating) => (max === undefined || rating > max ? rating : max), undefined);
      return { ...recordOf(entry), count: ofRecord.length, rating: best };
    })
    .sort(compareWithinDay);
}

const compareTripNames = (a: Pick<TripSummary, 'id' | 'trip'>, b: Pick<TripSummary, 'id' | 'trip'>): number =>
  compareTr(a.trip.name, b.trip.name) || (a.id < b.id ? -1 : 1);

// Başlangıca göre yeniden eskiye, tarihsizler sonda; eşitlikte ada göre.
export function newestTripFirst(a: Pick<TripSummary, 'id' | 'trip'>, b: Pick<TripSummary, 'id' | 'trip'>): number {
  return newestFirst(a.trip.start, b.trip.start) || compareTripNames(a, b);
}

// Başlangıca göre eskiden yeniye, tarihsizler sonda; eşitlikte ada göre.
export function oldestTripFirst(a: Pick<TripSummary, 'id' | 'trip'>, b: Pick<TripSummary, 'id' | 'trip'>): number {
  if (a.trip.start === undefined || b.trip.start === undefined) {
    return newestTripFirst(a, b);
  }
  return newestFirst(b.trip.start, a.trip.start) || compareTripNames(a, b);
}

export function tripSummary(journal: Journal, id: string, source: AtlasSource): TripSummary | undefined {
  return tripBook(journal, source).summaries.get(id);
}

// start: satırın ilk günü; yılı ve yıl içindeki yeri bundandır.
export type TimelineRow =
  | { readonly kind: 'trip'; readonly start: string; readonly summary: TripSummary }
  | { readonly kind: 'loose'; readonly start: string; readonly days: LooseDays };

export interface TripTimeline {
  // Gezi sayısı (tripCount).
  readonly trips: number;
  // Farklı ziyaret tarihi sayısı, bütün defterde.
  readonly tripDays: number;
  // Başlangıcı bugünden sonra olanlar yakından uzağa; sonra tarihi ve ziyareti olmayanlar ada göre.
  readonly planned: readonly TripSummary[];
  // Yıllar ve satırları yeniden eskiye.
  readonly years: readonly { readonly year: number; readonly rows: readonly TimelineRow[] }[];
  // Tarihi olmayan ama ziyareti olan geziler, ada göre.
  readonly undated: readonly TripSummary[];
}

const isPlanned = ({ trip, visits }: TripSummary, today: string): boolean =>
  trip.start === undefined ? visits === 0 : trip.start > today;

// Yeniden eskiye; aynı gün başlayanlarda gezi önce.
function compareRows(a: TimelineRow, b: TimelineRow): number {
  if (a.kind === 'trip' && b.kind === 'trip') {
    return newestTripFirst(a.summary, b.summary);
  }
  return newestFirst(a.start, b.start) || (a.kind === 'trip' ? -1 : 1);
}

// Bütün geziler, planlananlar dahil. Defterim'in kutusu yalnızca bunu yazar; gezi hesabını beklemez.
export const tripCount = ({ trips = {} }: Pick<Journal, 'trips'>): number => Object.keys(trips).length;

export function tripTimeline(journal: Journal, today: string, source: AtlasSource): TripTimeline {
  const { summaries, byDay, loose } = tripBook(journal, source);
  const all = [...summaries.values()];
  const past = all.filter((summary) => !isPlanned(summary, today));
  const rows = [
    ...past.flatMap((summary): TimelineRow[] => {
      const { start } = summary.trip;
      return start === undefined ? [] : [{ kind: 'trip', start, summary }];
    }),
    ...loose.map((days): TimelineRow => ({ kind: 'loose', start: days.start, days })),
  ].sort(compareRows);
  return {
    trips: tripCount(journal),
    tripDays: byDay.size,
    planned: all.filter((summary) => isPlanned(summary, today)).sort(oldestTripFirst),
    years: [...groupBy(rows, ({ start }) => yearOf(start))].map(([year, ofYear]) => ({ year, rows: ofYear })),
    undated: past.filter(({ trip }) => trip.start === undefined).sort(compareTripNames),
  };
}

// Durak taşınabilecek geziler: planlananlar önce, sonra yeniden eskiye, tarihsizler sonda.
export function tripsForRoute(journal: Journal, today: string, source: AtlasSource): TripSummary[] {
  const { planned } = tripTimeline(journal, today, source);
  const rest = [...tripBook(journal, source).summaries.values()].filter((summary) => !planned.includes(summary));
  return [...planned, ...rest.sort(newestTripFirst)];
}

export interface TripSection {
  // undefined: tarihi bilinmeyenler.
  readonly date: string | undefined;
  // Gezinin kaçıncı günü (başlangıç 1); aralık dışındaki tarihte, tarihsizlerde ve tarihsiz gezide undefined.
  readonly dayOfTrip: number | undefined;
  // O günün illeri, ada göre.
  readonly provinces: readonly number[];
  readonly records: readonly DayRecord[];
}

// Gezinin gün bölümleri: eskiden yeniye, tarihi bilinmeyenler sonda. Kaydı olmayan gün yoktur; gezi yoksa boştur.
export function tripSections(journal: Journal, id: string, source: AtlasSource): TripSection[] {
  const { summaries, byTrip } = tripBook(journal, source);
  const trip = summaries.get(id)?.trip;
  if (!trip) {
    return [];
  }
  const { start, end } = trip;
  const numberOf = (date: string | undefined): number | undefined =>
    date === undefined || start === undefined || end === undefined || date < start || date > end
      ? undefined
      : dayNumber(date) - dayNumber(start) + 1;
  return [...groupBy(byTrip.get(id) ?? [], ({ visit }) => visit.date)]
    .sort(([a], [b]) => (a === undefined || b === undefined ? newestFirst(a, b) : newestFirst(b, a)))
    .map(([date, visits]) => ({
      date,
      dayOfTrip: numberOf(date),
      provinces: provincesOf(visits),
      records: dayRecords(visits),
    }));
}

// Kaydın tarihi bilinmeyen bir ziyareti.
export type UndatedVisit = IndexedRecord & {
  readonly key: string;
  // Ziyaretin kayıttaki sırası (updateVisit).
  readonly index: number;
  readonly note: string | undefined;
  // Kaydın tarihsiz ziyaretleri içinde kaçıncı (eklenme sırasıyla, 1'den) ve kaç tane. total 1'den çoksa satırlar
  // notla ya da bununla ayrılır.
  readonly number: number;
  readonly total: number;
};

export interface UndatedLinks {
  // Geziye elle bağlı tarihsiz ziyaretler.
  readonly linked: readonly UndatedVisit[];
  // Bağlanabilecekler, il adına göre. Başka geziye elle bağlı olan yoktur.
  readonly available: readonly { readonly plate: number; readonly visits: readonly UndatedVisit[] }[];
}

// Tarihi bilinmeyen ziyareti olan kayıt sayısı.
export function undatedRecordCount(journal: Journal, source: AtlasSource): number {
  return visitedRecords(journal, source).filter(({ undated }) => undated).length;
}

export function undatedLinks(journal: Journal, id: string, source: AtlasSource): UndatedLinks {
  const visits = visitedRecords(journal, source)
    .filter(({ undated }) => undated)
    .sort(compareWithinDay)
    .flatMap((entry) => {
      const undated = sortedVisits(journal, entry.type, entry.record.id)
        .filter(({ visit }) => visit.date === undefined)
        .sort((a, b) => a.index - b.index);
      return undated.map(({ index, visit }, position) => ({
        tripId: tripOfVisit(journal, visit),
        row: { ...recordOf(entry), index, note: visit.note, number: position + 1, total: undated.length } satisfies UndatedVisit,
      }));
    });
  const free = visits.flatMap(({ tripId, row }) => (tripId === undefined ? [row] : []));
  return {
    linked: visits.flatMap(({ tripId, row }) => (tripId === id ? [row] : [])),
    available: [...groupBy(free, ({ plate }) => plate)]
      .sort(([a], [b]) => compareProvinces(a, b))
      .map(([plate, ofProvince]) => ({ plate, visits: ofProvince })),
  };
}

// Ziyaret formundaki gezi listesinin "tarihe göre" seçeneğinin değeri; gezi kimlikleriyle ve NO_TRIP ile çakışmaz.
export const TRIP_BY_DATE = 'date';

export type TripOption =
  // name: tarihe göre gelen gezinin adı; yoksa undefined.
  | { readonly kind: 'date'; readonly value: typeof TRIP_BY_DATE; readonly name: string | undefined }
  | { readonly kind: 'none'; readonly value: typeof NO_TRIP }
  | { readonly kind: 'trip'; readonly value: string; readonly name: string };

export interface TripChoice {
  readonly options: readonly TripOption[];
  // Seçili seçeneğin değeri; her zaman options'ta vardır.
  readonly value: string;
}

// Ziyaretin gezi seçenekleri: tarihe göre olan, “Hiçbiri” (yalnızca anlamı varken), öteki geziler. Hiç gezi yoksa
// undefined. Bağ tarihe göre de gelen ya da artık olmayan bir geziyi gösteriyorsa ilk seçenek seçilidir.
export function tripChoice(journal: Pick<Journal, 'trips'>, visit: Visit): TripChoice | undefined {
  const { trips = {} } = journal;
  if (Object.keys(trips).length === 0) {
    return undefined;
  }
  const byDate = visit.date === undefined ? undefined : tripByDate(journal, visit.date);
  const isNone = visit.trip === NO_TRIP;
  const others = Object.entries(trips)
    .filter(([id]) => id !== byDate)
    .map(([id, trip]) => ({ id, trip }))
    .sort(newestTripFirst);
  return {
    options: [
      { kind: 'date', value: TRIP_BY_DATE, name: byDate === undefined ? undefined : trips[byDate].name },
      ...(byDate !== undefined || isNone ? [{ kind: 'none', value: NO_TRIP } as const] : []),
      ...others.map(({ id, trip }) => ({ kind: 'trip', value: id, name: trip.name }) as const),
    ],
    value: isNone ? NO_TRIP : (others.find(({ id }) => id === visit.trip)?.id ?? TRIP_BY_DATE),
  };
}

// Seçilen değerin deftere yazılacak hâli (VisitPatch.trip): "tarihe göre" alanı siler.
export const tripPatch = (value: string): string | null => (value === TRIP_BY_DATE ? null : value);
