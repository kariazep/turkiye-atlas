// Gezi kitabının tarifi (saf): bir yılın ya da bir gezinin kapağı, bölümleri, günleri, satırları ve künyesi. Kitap en çok
// kişisel bilgi taşıyan çıktıdır; bu yüzden kaydın ya da ziyaretin kendisi tarife hiç girmez, yalnızca basılacak metinler
// girer. Kapalı seçeneğin bilgisi de buraya hiç yazılmaz: saklanan metin PDF'ten kopyalanabilirdi.
// Kendi yerinin notu birleşik dizinde “why” alanındadır (merged.ts) ve hiçbir seçenekle basılmaz.
import { isOwnRecord } from '../../data/atlas/lookup.ts';
import type { AtlasFiles } from '../../data/atlas/types.ts';
import { provinces } from '../../data/provinces.ts';
import { strings } from '../../strings';
import { newestFirst, yearOf } from '../journal/dates';
import { groupBy, visitedRecords, type AtlasSource, type IndexedRecord } from '../journal/derived';
import type { Journal, Rating, Trip, Visit } from '../journal/model';
import { dayRecords, tripBook, tripOfVisit, type PlacedVisit } from '../journal/trips';
import { compareProvinces, yearSummary } from '../journal/years';
import { cardContent, statsOf, type CardRequest, type CardStat } from '../share/cardContent';
import { compareTr } from '../turkish';
import { tripDates } from './title';

const text = strings.book;

export type BookRequest = Exclude<CardRequest, { kind: 'map' }>;

// Neyin basılacağı. notes: ziyaretlerin ve gezinin notu; companions: “kiminle” adları; narrative: atlasın kısa anlatımı.
export interface BookOptions {
  readonly notes: boolean;
  readonly companions: boolean;
  readonly narrative: boolean;
}

export const DEFAULT_BOOK_OPTIONS: BookOptions = Object.freeze({ notes: true, companions: false, narrative: false });

export interface BookCover {
  readonly kind: BookRequest['kind'];
  // Yıl ya da gezinin adı.
  readonly title: string;
  // Gezinin tarih aralığı; yıl kitabında ve tarihsiz gezide yoktur.
  readonly dates: string | undefined;
  readonly mapLabel: string;
  // Boyalı illerin plakaları.
  readonly provinces: readonly number[];
  readonly stats: readonly CardStat[];
  // Damgalı illerin plakaları, eskiden yeniye.
  readonly stamps: readonly number[];
  // Yıl kitabına giremeyen tarihsiz ziyaretler varsa sayısını söyleyen cümle.
  readonly undated: string | undefined;
}

export interface BookRow {
  // Kayıt anahtarı.
  readonly key: string;
  readonly name: string;
  readonly meta: string;
  // O günkü en yüksek puan.
  readonly rating: Rating | undefined;
  readonly narrative: string | undefined;
  // O günkü ziyaretlerin notları, eklenme sırasıyla.
  readonly notes: readonly string[];
}

// Bir günün bir ildeki kayıtları. date: tarihi bilinmeyenlerde undefined.
export interface BookDay {
  readonly key: string;
  readonly date: string | undefined;
  readonly plate: number;
  readonly title: string;
  // “Kiminle” adları, virgülle.
  readonly companions: string | undefined;
  readonly rows: readonly BookRow[];
}

export interface BookSection {
  // Gezinin kimliği ya da ay ("2026-08").
  readonly key: string;
  // Gezi kitabının günlerinde yoktur: gezinin adı ve tarihi kapaktadır.
  readonly heading: { readonly kicker: string; readonly title: string | undefined } | undefined;
  // Gezinin notu.
  readonly note: string | undefined;
  readonly days: readonly BookDay[];
}

export interface Book {
  readonly cover: BookCover;
  readonly sections: readonly BookSection[];
  readonly colophon: string;
  // Kitaptaki ziyaret ve gezi notları ile “kiminle” yazılı ziyaretler; seçenek kapalıyken de sayılır.
  readonly noteCount: number;
  readonly companionCount: number;
  // Kitapta atlasın anlatımı olan bir kayıt var mı; yalnızca kendi yerlerinden oluşan kitapta yoktur.
  readonly hasNarrative: boolean;
}

// Atlasın anlatımı; kendi yerinde yoktur.
function narrativeOf(found: IndexedRecord): string | undefined {
  if (isOwnRecord(found.record)) {
    return undefined;
  }
  return found.type === 'lezzet' ? found.record.description : found.record.why;
}

const metaOf = ({ type, record }: IndexedRecord): string =>
  text.rowMeta(type, isOwnRecord(record), 'district' in record ? record.district : undefined);

// withYear: gün başlığında yıl da yazar.
function bookDay(date: string | undefined, plate: number, placed: readonly PlacedVisit[], options: BookOptions, withYear: boolean): BookDay {
  const provinceName = provinces[plate - 1].name;
  // Kaydın ziyaretleri sonra eklenenden öncekine gelir (sortedVisits); kitapta eklenme sırasıyladır.
  const visitsOf = new Map<string, Visit[]>();
  for (const { entry, visit } of placed) {
    const known = visitsOf.get(entry.key);
    if (known) {
      known.unshift(visit);
    } else {
      visitsOf.set(entry.key, [visit]);
    }
  }
  const companions = new Set<string>();
  const rows = dayRecords(placed).map((found): BookRow => {
    const visits = visitsOf.get(found.key) ?? [];
    if (options.companions) {
      visits.forEach((visit) => visit.with !== undefined && companions.add(visit.with));
    }
    return {
      key: found.key,
      name: found.record.name,
      meta: metaOf(found),
      rating: found.rating,
      narrative: options.narrative ? narrativeOf(found) : undefined,
      notes: options.notes ? visits.flatMap(({ note }) => note ?? []) : [],
    };
  });
  return {
    key: `${date ?? ''} ${plate}`,
    date,
    plate,
    title:
      date === undefined
        ? provinceName
        : text.day(Number(date.slice(8)), Number(date.slice(5, 7)), withYear ? yearOf(date) : undefined, provinceName),
    companions: companions.size === 0 ? undefined : [...companions].join(strings.listSeparator),
    rows,
  };
}

// Günler eskiden yeniye; aynı günün illeri ayrı başlıktır, ada göre.
function bookDays(visits: readonly PlacedVisit[], options: BookOptions, withYear = false): BookDay[] {
  return [...groupBy(visits, ({ visit }) => visit.date)]
    .sort(([a], [b]) => newestFirst(b, a))
    .flatMap(([date, ofDay]) =>
      [...groupBy(ofDay, ({ entry }) => entry.plate)]
        .sort(([a], [b]) => compareProvinces(a, b))
        .map(([plate, here]) => bookDay(date, plate, here, options, withYear)),
    );
}

// trips: notu kitaba giren geziler.
function finished(
  cover: BookCover,
  sections: readonly BookSection[],
  visits: readonly PlacedVisit[],
  trips: readonly Trip[],
  options: BookOptions,
): Book {
  const count = (items: readonly (string | undefined)[]) => items.filter((item) => item !== undefined).length;
  const hasNarrative = visits.some(({ entry }) => narrativeOf(entry) !== undefined);
  return {
    cover,
    sections,
    colophon: text.colophon(options.narrative && hasNarrative),
    noteCount: count([...visits.map(({ visit }) => visit.note), ...trips.map(({ note }) => note)]),
    companionCount: count(visits.map(({ visit }) => visit.with)),
    hasNarrative,
  };
}

// Yılın tarihli ziyareti.
type YearVisit = PlacedVisit & { readonly date: string };

function yearBook(year: number, journal: Journal, source: AtlasSource, atlas: AtlasFiles, options: BookOptions): Book | null {
  const summary = yearSummary(journal, year, source, atlas);
  if (summary.records === 0) {
    return null;
  }
  // Yılın ziyaretleri. Gezisi olan gezisinin, ötekiler aylarının bölümündedir. Bütün yılların gezi hesabı (tripBook) burada
  // beklenmez: büyük defterde kitabı geciktirirdi.
  const placed: YearVisit[] = [];
  let undated = 0;
  for (const entry of visitedRecords(journal, source)) {
    for (const visit of entry.visits) {
      const { date } = visit;
      if (date === undefined) {
        undated += 1;
      } else if (yearOf(date) === year) {
        placed.push({ entry, visit, date, tripId: tripOfVisit(journal, visit) });
      }
    }
  }
  const { places, foods, venues } = summary;
  const cover: BookCover = {
    kind: 'year',
    title: String(year),
    dates: undefined,
    mapLabel: strings.yearSummary.mapSpoken(year, summary.provinces.length),
    provinces: summary.provinces,
    stats: statsOf({
      provinces: summary.provinces.length,
      newProvinces: summary.newProvinces.length,
      places,
      foods,
      venues,
      stamps: summary.stamps.length,
    }),
    stamps: summary.stamps.map(({ plate }) => plate),
    undated: undated === 0 ? undefined : text.undated(undated),
  };

  const parts = [...groupBy(placed, ({ tripId, date }) => tripId ?? date.slice(0, 7))].map(([key, visits]) => ({
    key,
    trip: visits[0].tripId === undefined ? undefined : journal.trips?.[key],
    first: visits.reduce((first, { date }) => (date < first ? date : first), visits[0].date),
    visits,
  }));
  const titleOf = ({ key, trip }: (typeof parts)[number]) =>
    trip?.name ?? strings.trips.calendar.monthTitle(Number(key.slice(5)), year);
  // İlk güne göre; aynı günde gezi önce, sonra ada göre.
  parts.sort(
    (a, b) =>
      newestFirst(b.first, a.first) ||
      Number(a.trip === undefined) - Number(b.trip === undefined) ||
      compareTr(titleOf(a), titleOf(b)) ||
      (a.key < b.key ? -1 : 1),
  );
  const sections = parts.map((part): BookSection => ({
    key: part.key,
    heading: { kicker: part.trip ? text.tripKicker(tripDates(part.trip)) : text.looseKicker, title: titleOf(part) },
    note: options.notes ? part.trip?.note : undefined,
    days: bookDays(part.visits, options),
  }));
  return finished(cover, sections, placed, parts.flatMap(({ trip }) => trip ?? []), options);
}

// Gün başlığındaki yılsız gün, kapaktaki aralığa bakınca doğru yılda mı okunur. Geziye elle bağlanan ziyaret aralığın
// dışında olabilir: tek yıllı aralıkta o yıl, yılbaşını aşanda ise yalnızca aralığın içindeki gün anlaşılır. En uzun
// gezinin (MAX_TRIP_DAYS) ilk ve son günü aynı ay ve gün olabilir.
function isYearClear(date: string, { start, end }: Trip): boolean {
  if (start === undefined || end === undefined) {
    return false;
  }
  if (yearOf(start) === yearOf(end)) {
    return yearOf(date) === yearOf(start);
  }
  return date >= start && date <= end && (date.slice(4) !== start.slice(4) || start.slice(4) !== end.slice(4));
}

function bookOfTrip(id: string, journal: Journal, source: AtlasSource, atlas: AtlasFiles, options: BookOptions): Book | null {
  const { summaries, byTrip } = tripBook(journal, source);
  const trip = summaries.get(id)?.trip;
  const card = cardContent({ kind: 'trip', id }, journal, source, atlas);
  if (!trip || !card) {
    return null;
  }
  const { title, stats, stamps, provinces: painted } = card;
  const visits = byTrip.get(id) ?? [];
  const visitDays = visits.flatMap(({ visit }) => visit.date ?? []);
  // Yılı kapaktan anlaşılan gezinin gün başlıklarında yıl yinelenmez; bir günde bile anlaşılmıyorsa hepsinde yazar.
  const withYear = new Set(visitDays.map(yearOf)).size > 1 || visitDays.some((date) => !isYearClear(date, trip));
  const dated = bookDays(visits.filter(({ visit }) => visit.date !== undefined), options, withYear);
  const undated = bookDays(visits.filter(({ visit }) => visit.date === undefined), options);
  const note = options.notes ? trip.note : undefined;
  const sections: BookSection[] = [
    ...(dated.length > 0 || note !== undefined ? [{ key: id, heading: undefined, note, days: dated }] : []),
    ...(undated.length > 0
      ? [{ key: 'undated', heading: { kicker: strings.trips.unknownDayLabel, title: undefined }, note: undefined, days: undated }]
      : []),
  ];
  const cover: BookCover = {
    kind: 'trip',
    title,
    dates: tripDates(trip),
    mapLabel: text.tripMapSpoken(title, painted.length),
    provinces: painted,
    stats,
    stamps,
    undated: undefined,
  };
  return finished(cover, sections, visits, [trip], options);
}

// source: ekranların kaynağı (birleşik dizin); atlas: damgaların kaynağı. Yılda ya da gezide kayıt yoksa ve gezi
// bilinmiyorsa null.
export function bookContent(
  request: BookRequest,
  journal: Journal,
  source: AtlasSource,
  atlas: AtlasFiles,
  options: BookOptions,
): Book | null {
  return request.kind === 'year'
    ? yearBook(request.year, journal, source, atlas, options)
    : bookOfTrip(request.id, journal, source, atlas, options);
}
