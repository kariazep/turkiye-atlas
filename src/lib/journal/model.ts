// Kişisel kayıt (defter) modeli: saf işlevler. Hiçbir işlev verilen nesneyi değiştirmez.
// Dosya biçimi (şema sürümü 4):
// { "schemaVersion": 4, "stamp"?: { "places", "foods" }, "goals"?: { "<yıl>": { "provinces"?, "places"?, "foods"? } },
//   "trips"?, "lists"?, "own"?, "rankings"?, "closed"? (beşi sections.ts'te),
//   "entries": { "<tür>:<kimlik>": { "wish"?: "YYYY-AA-GG" } ya da { "again"?: true, "visits": [...] } } }
// Ziyaret: { "date"?, "rating"?, "with"?, "where"?, "note"?, "trip"? }. Tarih yoksa bilinmiyordur; hiç alanı olmayan
// ziyaret de geçerlidir. Bilinmeyen alan dosyada hiç yer almaz (null, boş metin yok).
// Eski dosyalar (sürüm 1 – 3, model.v1.ts – model.v3.ts) okunurken MIGRATIONS zinciriyle bugünkü biçime çevrilir.
// Defteri değiştiren bütün işlevler bu dosyadadır; başka modüller yalnızca okur.
import { isCalendarDate, isSummaryYear, isValidMarkDate, newestFirst } from './dates';
import { entryKey, parseEntryKey, type JournalKeyType } from './keys';
import { readJournalV1, type JournalV1 } from './model.v1';
import { migrateV1, readJournalV2, type JournalV2 } from './model.v2';
import { migrateV2, readJournalV3, type JournalV3 } from './model.v3';
import { JournalFormatError, hasExactKeys, hasOnlyKeys, isPlainObject, isTextWithin } from './parsing';
import {
  MAX_CLOSED,
  MAX_DISTRICT_LENGTH,
  MAX_LISTS,
  MAX_LIST_ITEMS,
  MAX_LIST_NAME_LENGTH,
  MAX_OWN_NAME_LENGTH,
  MAX_OWN_PLACES,
  MAX_RANKINGS,
  MAX_SECTION_NOTE_LENGTH,
  MAX_TRIPS,
  MAX_TRIP_NAME_LENGTH,
  SECTION_NAMES,
  hasSections,
  isClosable,
  isListColor,
  isListItem,
  isListItems,
  isOwnKey,
  isRankedKeys,
  isRankingScope,
  isSectionId,
  listScope,
  ownForFile,
  readOwn,
  readSections,
  sectionsForFile,
  tripForFile,
  tripRange,
  tripRoute,
  type IdPrefix,
  type JournalSections,
  type ListColor,
  type OwnPlace,
  type RecordList,
  type Trip,
  type TripRoute,
} from './sections';

export { isCalendarDate, isValidMarkDate, todayIso } from './dates';
export { JOURNAL_KEY_TYPES, entryKey, parseEntryKey, type JournalKeyType } from './keys';
export {
  LIST_COLORS,
  MAX_CLOSED,
  MAX_DISTRICT_LENGTH,
  MAX_LISTS,
  MAX_LIST_ITEMS,
  MAX_LIST_NAME_LENGTH,
  MAX_OWN_NAME_LENGTH,
  MAX_OWN_PLACES,
  MAX_RANKED,
  MAX_RANKINGS,
  MAX_SECTION_NOTE_LENGTH,
  MAX_TRIPS,
  MAX_TRIP_DAYS,
  MAX_TRIP_NAME_LENGTH,
  MAX_TRIP_STOPS,
  hasSections,
  isOwnKey,
  type ListColor,
  type OwnPlace,
  type RecordList,
  type Trip,
  type TripRoute,
} from './sections';

export const JOURNAL_SCHEMA_VERSION = 4;

// Kayıt başına en fazla ziyaret.
export const MAX_VISITS = 50;
// Metinlerin en fazla uzunluğu (UTF-16 birimi; maxLength ile aynı ölçü).
export const MAX_NOTE_LENGTH = 500;
export const MAX_WITH_LENGTH = 40;
export const MAX_WHERE_TEXT_LENGTH = 60;
export const MAX_VENUE_ID_LENGTH = 120;

export const RATINGS = [1, 2, 3, 4, 5] as const;
export type Rating = (typeof RATINGS)[number];

// Lezzetin tadıldığı yer: atlastaki bir mekân ya da serbest metin.
export type VisitPlace = { readonly venue: string } | { readonly text: string };

// Ziyaretin elle gezilerin dışında tutulduğunu gösteren trip değeri.
export const NO_TRIP = 'none';

// date yoksa ziyaretin tarihi bilinmiyordur.
export interface Visit {
  readonly date?: string;
  readonly rating?: Rating;
  readonly with?: string;
  readonly where?: VisitPlace;
  readonly note?: string;
  // Elle bağlandığı gezinin kimliği ya da NO_TRIP. Yoksa (ya da gösterdiği gezi yoksa) gezisi tarihinden bulunur.
  readonly trip?: string;
}

// Bir kayıt ya isteklidir (wish: isteğin eklendiği gün) ya ziyaretlidir (visits, eklenme sırasıyla).
export interface JournalRecord {
  readonly wish?: string;
  readonly again?: boolean;
  readonly visits?: readonly Visit[];
}

// Bir ilin damgası için gereken yer ve lezzet sayısı; bütün illerde aynıdır.
export const STAMP_PLACE_OPTIONS = [3, 5, 10] as const;
export const STAMP_FOOD_OPTIONS = [1, 3, 5] as const;
export interface StampThreshold {
  readonly places: (typeof STAMP_PLACE_OPTIONS)[number];
  readonly foods: (typeof STAMP_FOOD_OPTIONS)[number];
}
export const DEFAULT_STAMP_THRESHOLD: StampThreshold = Object.freeze({ places: 5, foods: 3 });

// Yılın hedefi: yeni il, yeni yer ve yeni lezzet sayısı; en az biri vardır. Sıra, dosyadaki yazma sırasıdır.
export const GOAL_KINDS = ['provinces', 'places', 'foods'] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];
export type YearGoal = { readonly [K in GoalKind]?: number };
export const GOAL_LIMITS: Readonly<Record<GoalKind, number>> = Object.freeze({ provinces: 81, places: 500, foods: 500 });

export interface Journal extends JournalSections {
  readonly schemaVersion: typeof JOURNAL_SCHEMA_VERSION;
  // Varsayılan eşikse yoktur; okurken stampThresholdOf kullanılır.
  readonly stamp?: StampThreshold;
  // Dört haneli yıl → hedef. Hedef yoksa alan da yoktur; okurken goalOf kullanılır.
  readonly goals?: Readonly<Record<string, YearGoal>>;
  readonly entries: Readonly<Record<string, JournalRecord>>;
}

export const EMPTY_JOURNAL: Journal = Object.freeze({
  schemaVersion: JOURNAL_SCHEMA_VERSION,
  entries: Object.freeze({}),
});

export function getEntry(journal: Journal, type: JournalKeyType, id: string): JournalRecord | undefined {
  const key = entryKey(type, id);
  return Object.hasOwn(journal.entries, key) ? journal.entries[key] : undefined;
}

export function visitCount(journal: Journal, type: JournalKeyType, id: string): number {
  return getEntry(journal, type, id)?.visits?.length ?? 0;
}

export function isVisited(journal: Journal, type: JournalKeyType, id: string): boolean {
  return visitCount(journal, type, id) > 0;
}

export function isWished(journal: Journal, type: JournalKeyType, id: string): boolean {
  return getEntry(journal, type, id)?.wish !== undefined;
}

// Ziyaret, dizideki sırasıyla (index) birlikte; işlemler ziyareti bu sırayla tanır.
export interface IndexedVisit {
  readonly index: number;
  readonly visit: Visit;
}

// Ekran sırası: yeniden eskiye, sonra tarihi bilinmeyenler; aynı günde ve tarihsizler arasında sonra eklenen önce.
export function sortedVisits(journal: Journal, type: JournalKeyType, id: string): IndexedVisit[] {
  const visits = getEntry(journal, type, id)?.visits ?? [];
  return visits
    .map((visit, index) => ({ index, visit }))
    .sort((a, b) => newestFirst(a.visit.date, b.visit.date) || b.index - a.index);
}

// En yeni tarihli ziyaret; aynı günde sonra eklenen. Tarihli ziyaret yoksa tarihi bilinmeyenlerin son ekleneni.
export function latestVisit(journal: Journal, type: JournalKeyType, id: string): Visit | undefined {
  const visits = sortedVisits(journal, type, id);
  return visits.length > 0 ? visits[0].visit : undefined;
}

// Puanı olan ziyaretlerden, ekran sırasında ilkinin puanı.
export function lastRating(journal: Journal, type: JournalKeyType, id: string): Rating | undefined {
  return sortedVisits(journal, type, id).find(({ visit }) => visit.rating !== undefined)?.visit.rating;
}

// Yılın hedefi; konmamışsa undefined.
export function goalOf(journal: Journal, year: number): YearGoal | undefined {
  return journal.goals?.[year];
}

export function stampThresholdOf(journal: Journal): StampThreshold {
  return journal.stamp ?? DEFAULT_STAMP_THRESHOLD;
}

// Defterde hedef ya da varsayılandan başka damga eşiği var mı.
export function hasGoalsOrStamp(journal: Journal): boolean {
  return journal.goals !== undefined || journal.stamp !== undefined;
}

// Yedeklenecek hiçbir şey yok: kayıt, hedef, eşik ve kökteki bölümler (geziler, listeler…).
export function isEmptyJournal(journal: Journal): boolean {
  return Object.keys(journal.entries).length === 0 && !hasGoalsOrStamp(journal) && !hasSections(journal);
}

// Anahtarı kayıtta arar; Object.prototype'tan gelen adlar ("constructor") yok sayılır.
function itemOf<T>(record: Readonly<Record<string, T>> | undefined, key: string): T | undefined {
  return record !== undefined && Object.hasOwn(record, key) ? record[key] : undefined;
}

interface DatedTrip {
  readonly id: string;
  readonly start: string;
  readonly end: string;
  // Bu gezi ile listede ondan sonra gelenlerin en geç bitişi: aranan gün bundan sonraysa daha ileriye bakılmaz.
  readonly latestEnd: string;
}

// Gezi kümesi başına bir kez dizilir: büyük defterde her ziyaret için yeniden bakılır.
const datedTripsCache = new WeakMap<NonNullable<Journal['trips']>, readonly DatedTrip[]>();

// Tarihli geziler, çakışmada üstün olan önce: en geç başlayan, eşitse en erken biten, o da eşitse kimliği küçük olan.
function datedTrips(trips: NonNullable<Journal['trips']>): readonly DatedTrip[] {
  const cached = datedTripsCache.get(trips);
  if (cached) {
    return cached;
  }
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const dated = Object.entries(trips)
    .flatMap(([id, { start, end }]) => (start === undefined || end === undefined ? [] : [{ id, start, end, latestEnd: end }]))
    .sort((a, b) => compare(b.start, a.start) || compare(a.end, b.end) || compare(a.id, b.id));
  for (let index = dated.length - 2; index >= 0; index -= 1) {
    const { latestEnd } = dated[index + 1];
    if (latestEnd > dated[index].end) {
      dated[index].latestEnd = latestEnd;
    }
  }
  datedTripsCache.set(trips, dated);
  return dated;
}

// Tarihi aralığına (iki uç dahil) düşen gezinin kimliği; birden çoksa üstün olan (datedTrips). Ziyaretin elle bağına
// (trip) bakmaz.
export function tripByDate({ trips }: Pick<Journal, 'trips'>, date: string): string | undefined {
  const dated = trips ? datedTrips(trips) : [];
  // İkili arama: o gün başlamış olan ilk gezi.
  let low = 0;
  let high = dated.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (dated[middle].start > date) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  for (let index = low; index < dated.length && dated[index].latestEnd >= date; index += 1) {
    if (dated[index].end >= date) {
      return dated[index].id;
    }
  }
  return undefined;
}

// Yeni gezinin, listenin ya da kendi yerinin kimliği: ön ek ile anın (ms) 36'lık yazımı; doluysa an bir artırılır.
export function newId(journal: Journal, prefix: IdPrefix, now: number): string {
  // Kimlik en az altı basamaktır; saati 1970'e dönmüş telefonda da kalıba uyar.
  for (let time = Math.max(36 ** 5, Math.trunc(now)); ; time += 1) {
    const id = `${prefix}${time.toString(36)}`;
    const taken = {
      g: () => itemOf(journal.trips, id),
      l: () => itemOf(journal.lists, id),
      k: () => itemOf(journal.own, entryKey('yer', id)) ?? itemOf(journal.own, entryKey('mekan', id)),
    }[prefix]();
    if (taken === undefined) {
      return id;
    }
  }
}

// Lezzetin tadıldığı mekânın bu ziyareti zaten var mı: tarihliyse o gün, tarihi bilinmiyorsa herhangi bir ziyaret.
export function hasVenueVisit(journal: Journal, venueId: string, date: string | undefined): boolean {
  const visits = getEntry(journal, 'mekan', venueId)?.visits ?? [];
  return visits.some((visit) => date === undefined || visit.date === date);
}

// --- Değiştiren işlevler. Geçersiz girdide ya da değişen bir şey yoksa verilen defter aynen (aynı nesne) döner. ---
// Her biri yalnızca kendi alanını değiştirir; kökteki öteki alanlar olduğu gibi (aynı nesne) kalır. Silme ve çıkarma
// boş alan bırakmaz: boş alanı dosyanın okuyucusu reddeder ve sonraki bütün kayıtlar dururdu.

// Kaydı yazar; record undefined ise kaydı siler.
function withRecord(journal: Journal, key: string, record: JournalRecord | undefined): Journal {
  const entries = { ...journal.entries };
  if (record) {
    entries[key] = record;
  } else {
    delete entries[key];
  }
  return { ...journal, entries };
}

// Kökteki isteğe bağlı alanı yazar; value undefined ise alanı siler.
function withRootField<K extends 'stamp' | 'goals' | keyof JournalSections>(journal: Journal, field: K, value: Journal[K]): Journal {
  const next: { -readonly [P in keyof Journal]: Journal[P] } = { ...journal };
  if (value === undefined) {
    delete next[field];
  } else {
    next[field] = value;
  }
  return next;
}

// Metin kaydedilmeden önce: sınırda kesilir, sondaki boşluk atılır.
function normalizeText(value: string, max: number): string {
  return value.trimEnd().slice(0, max).trimEnd();
}

// İsteği açar (bugünün tarihiyle) ya da kapatır (kayıt silinir). Ziyaretli kayıtta bir şey yapmaz.
export function setWish(journal: Journal, type: JournalKeyType, id: string, on: boolean, today: string): Journal {
  if (isVisited(journal, type, id) || isWished(journal, type, id) === on) {
    return journal;
  }
  const key = entryKey(type, id);
  if (!on) {
    return withRecord(journal, key, undefined);
  }
  return parseEntryKey(key) && isCalendarDate(today) ? withRecord(journal, key, { wish: today }) : journal;
}

// Ziyareti dizinin sonuna ekler ve isteği kaldırır. Kayıt MAX_VISITS'e ulaştıysa eklemez.
function appendVisit(journal: Journal, type: JournalKeyType, id: string, visit: Visit): Journal {
  const key = entryKey(type, id);
  const { again, visits = [] } = getEntry(journal, type, id) ?? {};
  if (!parseEntryKey(key) || visits.length >= MAX_VISITS) {
    return journal;
  }
  const nextVisits = [...visits, visit];
  return withRecord(journal, key, again === undefined ? { visits: nextVisits } : { again, visits: nextVisits });
}

// Bugünün tarihiyle ziyaret ekler.
export function addVisit(journal: Journal, type: JournalKeyType, id: string, today: string): Journal {
  return isCalendarDate(today) ? appendVisit(journal, type, id, { date: today }) : journal;
}

// Ziyaret değişikliği: verilmeyen alana dokunulmaz; null (metinlerde boş metin) alanı siler. date: null tarihi
// bilinmiyor yapar; boş tarih geçersizdir. trip: var olan bir gezinin kimliği ya da NO_TRIP; gezi zaten ziyaretin
// tarihine göre geliyorsa alan yazılmaz.
export interface VisitPatch {
  readonly date?: string | null;
  readonly rating?: Rating | null;
  readonly with?: string;
  readonly where?: VisitPlace | null;
  readonly note?: string;
  readonly trip?: string | null;
}

// Kaydedilecek "nerede": null alanı siler, undefined girdi geçersizdir.
function normalizePlace(place: VisitPlace | null): VisitPlace | null | undefined {
  if (place === null) {
    return null;
  }
  if ('venue' in place) {
    return !('text' in place) && isTextWithin(place.venue, MAX_VENUE_ID_LENGTH) ? { venue: place.venue } : undefined;
  }
  const text = normalizeText(place.text, MAX_WHERE_TEXT_LENGTH);
  return text === '' ? null : { text };
}

function samePlace(a: VisitPlace | undefined, b: VisitPlace | undefined): boolean {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  return 'venue' in a ? 'venue' in b && a.venue === b.venue : 'text' in b && a.text === b.text;
}

function sameVisit(a: Visit, b: Visit): boolean {
  return (
    a.date === b.date &&
    a.rating === b.rating &&
    a.with === b.with &&
    a.note === b.note &&
    a.trip === b.trip &&
    samePlace(a.where, b.where)
  );
}

// Ziyarete elle yazılabilecek trip değeri: NO_TRIP ya da var olan bir gezi.
function isTripChoice(journal: Journal, trip: string): boolean {
  return trip === NO_TRIP || itemOf(journal.trips, trip) !== undefined;
}

// Değişikliği ziyarete uygular; tek bir alan bile geçersizse undefined.
function patchVisit(
  journal: Journal,
  visit: Visit,
  patch: VisitPatch,
  type: JournalKeyType,
  today: string,
): Visit | undefined {
  const next: { -readonly [K in keyof Visit]: Visit[K] } = { ...visit };
  if (patch.date === null) {
    delete next.date;
  } else if (patch.date !== undefined) {
    if (!isValidMarkDate(patch.date, today)) {
      return undefined;
    }
    next.date = patch.date;
  }
  if (patch.rating === null) {
    delete next.rating;
  } else if (patch.rating !== undefined) {
    if (!RATINGS.includes(patch.rating)) {
      return undefined;
    }
    next.rating = patch.rating;
  }
  if (patch.where !== undefined) {
    const where = type === 'lezzet' ? normalizePlace(patch.where) : undefined;
    if (where === undefined) {
      return undefined;
    }
    if (where === null) {
      delete next.where;
    } else {
      next.where = where;
    }
  }
  for (const [field, max] of [['with', MAX_WITH_LENGTH], ['note', MAX_NOTE_LENGTH]] as const) {
    const value = patch[field];
    if (value !== undefined) {
      const text = normalizeText(value, max);
      if (text === '') {
        delete next[field];
      } else {
        next[field] = text;
      }
    }
  }
  if (patch.trip !== undefined) {
    const { trip } = patch;
    if (trip !== null && !isTripChoice(journal, trip)) {
      return undefined;
    }
    // Tarih de değişiyorsa yeni tarihe bakılır.
    if (trip === null || (next.date !== undefined && tripByDate(journal, next.date) === trip)) {
      delete next.trip;
    } else {
      next.trip = trip;
    }
  }
  return next;
}

// Dizideki sırasıyla tanınan ziyareti değiştirir. Tek geçersiz alan bütün değişikliği düşürür.
export function updateVisit(
  journal: Journal,
  type: JournalKeyType,
  id: string,
  index: number,
  patch: VisitPatch,
  today: string,
): Journal {
  const record = getEntry(journal, type, id);
  const visits = record?.visits ?? [];
  const visit = visits[index];
  const next = visit && patchVisit(journal, visit, patch, type, today);
  if (!next || sameVisit(visit, next)) {
    return journal;
  }
  return withRecord(journal, entryKey(type, id), {
    ...record,
    visits: visits.map((existing, position) => (position === index ? next : existing)),
  });
}

// Ziyareti siler; son ziyaret giderse kayıt da ("tekrar" ile birlikte) silinir.
export function removeVisit(journal: Journal, type: JournalKeyType, id: string, index: number): Journal {
  const record = getEntry(journal, type, id);
  if (!record?.visits?.[index]) {
    return journal;
  }
  const visits = record.visits.filter((_, existing) => existing !== index);
  return withRecord(journal, entryKey(type, id), visits.length > 0 ? { ...record, visits } : undefined);
}

// "Tekrar gider miyim": evet, hayır ya da null (alanı siler). Ziyareti olmayan kayıtta bir şey yapmaz.
export function setAgain(journal: Journal, type: JournalKeyType, id: string, value: boolean | null): Journal {
  const record = getEntry(journal, type, id);
  if (!record?.visits || (record.again ?? null) === value) {
    return journal;
  }
  const { visits } = record;
  return withRecord(journal, entryKey(type, id), value === null ? { visits } : { again: value, visits });
}

// Lezzetin tadıldığı mekânı da gidilmiş yapar: o ziyareti yoksa (hasVenueVisit) ekler, isteğini kaldırır. Lezzetin
// tarihi bilinmiyorsa (undefined) mekânın ziyareti de tarihsiz eklenir. trip: lezzet ziyaretinin elle bağı; mekân da
// aynı geziye girsin (ya da dışarıda kalsın) diye yeni ziyarete yazılır, silinmiş geziyi gösteriyorsa yazılmaz.
export function linkVenueVisit(journal: Journal, venueId: string, date: string | undefined, trip?: string): Journal {
  if (hasVenueVisit(journal, venueId, date) || (date !== undefined && !isCalendarDate(date))) {
    return journal;
  }
  return appendVisit(journal, 'mekan', venueId, {
    ...(date !== undefined && { date }),
    ...(trip !== undefined && isTripChoice(journal, trip) && { trip }),
  });
}

// Anahtarları çıkarılmış kopya; kalan yoksa undefined (alan silinsin).
function withoutKeys<T>(record: Readonly<Record<string, T>>, keys: Iterable<string>): Record<string, T> | undefined {
  const next = { ...record };
  for (const key of keys) {
    delete next[key];
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

const withoutKey = <T>(record: Readonly<Record<string, T>>, key: string) => withoutKeys(record, [key]);

// Ad iki yanından kırpılır, uzunsa kesilir; boşsa geçersizdir.
const normalizeName = (name: string, max: number): string => normalizeText(name.trimStart(), max);

// Gezinin formda yazılan bilgisi. Tarihlerin ya ikisi de vardır ya hiçbiri.
export interface TripInfo {
  readonly name: string;
  readonly start?: string;
  readonly end?: string;
  readonly note?: string;
}

export interface TripInput extends TripInfo {
  readonly route?: TripRoute;
}

function tripFrom(info: TripInfo): Trip | undefined {
  const name = normalizeName(info.name, MAX_TRIP_NAME_LENGTH);
  const note = normalizeText(info.note ?? '', MAX_SECTION_NOTE_LENGTH);
  const range = tripRange(info.start, info.end);
  return name === '' || range === undefined ? undefined : { name, ...range, ...(note !== '' && { note }) };
}

// Geziye rotasını yazar; durağı olmayan rota yazılmaz, geçersiz rota undefined döndürür.
function tripWithRoute(trip: Trip, route: TripRoute | undefined): Trip | undefined {
  if (route === undefined || route.stops.length === 0) {
    const next: { -readonly [K in keyof Trip]: Trip[K] } = { ...trip };
    delete next.route;
    return next;
  }
  const read = tripRoute(route);
  return read && { ...trip, route: read };
}

const sameTrip = (a: Trip, b: Trip): boolean => JSON.stringify(tripForFile(a)) === JSON.stringify(tripForFile(b));

export function getTrip(journal: Journal, id: string): Trip | undefined {
  return itemOf(journal.trips, id);
}

// id: newId'den. Gezi, duraklarıyla birlikte tek değişiklikte açılabilir.
export function createTrip(journal: Journal, id: string, input: TripInput): Journal {
  const { trips = {} } = journal;
  const info = tripFrom(input);
  const trip = info && tripWithRoute(info, input.route);
  if (!trip || !isSectionId('g', id) || itemOf(trips, id) || Object.keys(trips).length >= MAX_TRIPS) {
    return journal;
  }
  return withRootField(journal, 'trips', { ...trips, [id]: trip });
}

// Adı, tarihleri ve notu tümüyle yazar (verilmeyen silinir); rota durur. Ziyaretlere dokunmaz.
export function updateTrip(journal: Journal, id: string, info: TripInfo): Journal {
  const trip = itemOf(journal.trips, id);
  const read = tripFrom(info);
  const next = trip && read && { ...read, ...(trip.route && { route: trip.route }) };
  return !next || sameTrip(trip, next) ? journal : withRootField(journal, 'trips', { ...journal.trips, [id]: next });
}

// Rotayı yazar; null ya da duraksız rota alanı siler.
export function setTripRoute(journal: Journal, id: string, route: TripRoute | null): Journal {
  const trip = itemOf(journal.trips, id);
  const next = trip && tripWithRoute(trip, route ?? undefined);
  return !next || sameTrip(trip, next) ? journal : withRootField(journal, 'trips', { ...journal.trips, [id]: next });
}

// Geziyi ve ona elle bağlanan ziyaretlerin bağını siler; ziyaretler durur.
export function deleteTrip(journal: Journal, id: string): Journal {
  const { trips } = journal;
  if (!trips || !itemOf(trips, id)) {
    return journal;
  }
  const unlinked = Object.entries(journal.entries).flatMap(([key, record]): [string, JournalRecord][] =>
    record.visits?.some(({ trip }) => trip === id)
      ? [[key, { ...record, visits: record.visits.map((visit) => (visit.trip === id ? withoutTrip(visit) : visit)) }]]
      : [],
  );
  const entries = unlinked.length > 0 ? { ...journal.entries, ...Object.fromEntries(unlinked) } : journal.entries;
  return withRootField({ ...journal, entries }, 'trips', withoutKey(trips, id));
}

function withoutTrip(visit: Visit): Visit {
  const next: { -readonly [K in keyof Visit]: Visit[K] } = { ...visit };
  delete next.trip;
  return next;
}

export interface ListInfo {
  readonly name: string;
  readonly color: ListColor;
}

export interface ListInput extends ListInfo {
  readonly items?: readonly string[];
}

function listFrom({ name, color }: ListInfo): RecordList | undefined {
  const text = normalizeName(name, MAX_LIST_NAME_LENGTH);
  return text === '' || !isListColor(color) ? undefined : { name: text, color };
}

// id: newId'den. Liste, ilk öğeleriyle birlikte tek değişiklikte açılabilir.
export function createList(journal: Journal, id: string, input: ListInput): Journal {
  const { lists = {} } = journal;
  const { items = [] } = input;
  const list = listFrom(input);
  const valid =
    isSectionId('l', id) &&
    !itemOf(lists, id) &&
    Object.keys(lists).length < MAX_LISTS &&
    (items.length === 0 || isListItems(items));
  if (!list || !valid) {
    return journal;
  }
  return withRootField(journal, 'lists', { ...lists, [id]: items.length > 0 ? { ...list, items: [...items] } : list });
}

// Adı ve rengi yazar; öğeler durur.
export function updateList(journal: Journal, id: string, info: ListInfo): Journal {
  const list = itemOf(journal.lists, id);
  const next = listFrom(info);
  if (!list || !next || (list.name === next.name && list.color === next.color)) {
    return journal;
  }
  return withRootField(journal, 'lists', { ...journal.lists, [id]: { ...list, ...next } });
}

// Listeyi ve onun sıralamasını siler; kayıtlar durur.
export function deleteList(journal: Journal, id: string): Journal {
  const { lists, rankings } = journal;
  if (!lists || !itemOf(lists, id)) {
    return journal;
  }
  const next = withRootField(journal, 'lists', withoutKey(lists, id));
  const scope = listScope(id);
  return rankings && itemOf(rankings, scope) ? withRootField(next, 'rankings', withoutKey(rankings, scope)) : next;
}

// Kaydı listenin sonuna ekler ya da listeden çıkarır; dolu listeye eklemez. İsteği ve ziyaretleri değiştirmez.
export function setListItem(journal: Journal, id: string, key: string, on: boolean): Journal {
  const list = itemOf(journal.lists, id);
  if (!list) {
    return journal;
  }
  const { items = [], ...info } = list;
  if (items.includes(key) === on || (on && (!isListItem(key) || items.length >= MAX_LIST_ITEMS))) {
    return journal;
  }
  const next = on ? [...items, key] : items.filter((item) => item !== key);
  return withRootField(journal, 'lists', { ...journal.lists, [id]: next.length > 0 ? { ...info, items: next } : info });
}

// Metinler kırpılır, boşları ve varsayılan tür ("diğer") yazılmaz; tür yalnızca yerde vardır. Kurala uymuyorsa undefined.
function ownFrom({ name, province, district, kind, lat, lon, note }: OwnPlace, key: string): OwnPlace | undefined {
  const optional = (text = '', max: number) => normalizeName(text, max) || undefined;
  return readOwn(
    {
      name: normalizeName(name, MAX_OWN_NAME_LENGTH),
      province,
      district: optional(district, MAX_DISTRICT_LENGTH),
      kind: key.startsWith('yer:') && kind !== 'diger' ? kind : undefined,
      lat,
      lon,
      note: optional(note, MAX_SECTION_NOTE_LENGTH),
    },
    key,
  );
}

// key: "yer:" ya da "mekan:" ile newId'nin "k" ön ekli kimliği.
export interface OwnEntry {
  readonly key: string;
  readonly info: OwnPlace;
}

// Hepsini tek değişiklikte ekler. Sınır aşılıyorsa ya da tek bir öğe bile geçersizse (bilgisi, anahtarı; var olan ya da
// yinelenen anahtar) hiçbirini eklemez.
export function createOwnMany(journal: Journal, entries: readonly OwnEntry[]): Journal {
  const own: Record<string, OwnPlace> = { ...journal.own };
  for (const { key, info } of entries) {
    const place = ownFrom(info, key);
    if (!place || !isOwnKey(key) || itemOf(own, key)) {
      return journal;
    }
    own[key] = place;
  }
  return entries.length === 0 || Object.keys(own).length > MAX_OWN_PLACES ? journal : withRootField(journal, 'own', own);
}

export function createOwn(journal: Journal, key: string, info: OwnPlace): Journal {
  return createOwnMany(journal, [{ key, info }]);
}

const sameOwn = (a: OwnPlace, b: OwnPlace): boolean => JSON.stringify(ownForFile(a)) === JSON.stringify(ownForFile(b));

// Defterdeki yerin bilgisi, verilen bilginin kaydedilecek hâliyle aynı mı.
export function isSameOwn(journal: Journal, key: string, info: OwnPlace): boolean {
  const place = itemOf(journal.own, key);
  const given = ownFrom(info, key);
  return place !== undefined && given !== undefined && sameOwn(place, given);
}

// Bütün bilgiyi yeniden yazar (verilmeyen alan silinir). Anahtar aynı kalır: ziyaretler, listeler ve rotalar kopmaz.
export function updateOwn(journal: Journal, key: string, info: OwnPlace): Journal {
  const place = itemOf(journal.own, key);
  const next = ownFrom(info, key);
  if (!place || !next || sameOwn(place, next)) {
    return journal;
  }
  return withRootField(journal, 'own', { ...journal.own, [key]: next });
}

// Değişen öğeleriyle yeni nesne; hiçbiri değişmediyse aynısı, öğe kalmadıysa undefined. change undefined döndürürse öğe
// silinir.
function mapItems<T>(
  record: Readonly<Record<string, T>> | undefined,
  change: (item: T) => T | undefined,
): Readonly<Record<string, T>> | undefined {
  const items = Object.entries(record ?? {});
  const next = items.flatMap(([key, item]): [string, T][] => {
    const changed = change(item);
    return changed === undefined ? [] : [[key, changed]];
  });
  if (next.length === items.length && next.every(([, item], index) => item === items[index][1])) {
    return record;
  }
  return next.length > 0 ? Object.fromEntries(next) : undefined;
}

// Kendi yerlerini ve defterdeki bütün izlerini siler: ziyaretleri ve istekleri, listelerdeki, sıralamalardaki, gezi
// rotalarındaki yerleri ve kapandı notları. Başka hiçbir kayıt değişmez; kendi yerin olmayan anahtar atlanır.
export function deleteOwnMany(journal: Journal, keys: readonly string[]): Journal {
  const { own, closed } = journal;
  const removed = new Set(keys.filter((key) => itemOf(own, key)));
  if (!own || removed.size === 0) {
    return journal;
  }
  const isRemoved = (key: string) => removed.has(key);
  // Anahtarları çıkarılmış dizi (içinde yoksalar aynısı); kalan yoksa undefined.
  const without = (items: readonly string[] = []) => {
    const rest = items.some(isRemoved) ? items.filter((item) => !isRemoved(item)) : items;
    return rest.length > 0 ? rest : undefined;
  };
  const kept: JournalSections = {
    trips: mapItems(journal.trips, (trip) =>
      trip.route?.stops.some(isRemoved) ? tripWithRoute(trip, { ...trip.route, stops: without(trip.route.stops) ?? [] }) : trip,
    ),
    lists: mapItems(journal.lists, (list) => {
      if (!list.items?.some(isRemoved)) {
        return list;
      }
      const { items, ...info } = list;
      const rest = without(items);
      return rest ? { ...info, items: rest } : info;
    }),
    own: withoutKeys(own, removed),
    rankings: mapItems(journal.rankings, without),
    closed: closed && without(closed),
  };
  const hasRecord = [...removed].some((key) => itemOf(journal.entries, key));
  let next = hasRecord ? { ...journal, entries: withoutKeys(journal.entries, removed) ?? {} } : journal;
  for (const field of SECTION_NAMES) {
    if (next[field] !== kept[field]) {
      next = withRootField(next, field, kept[field]);
    }
  }
  return next;
}

export function deleteOwn(journal: Journal, key: string): Journal {
  return deleteOwnMany(journal, [key]);
}

// Kapsamın sırasını (iyiden kötüye) verildiği gibi yazar; boş sıra kapsamı siler. Hangi eski anahtarın düşeceği, hangisinin
// korunacağı atlasa bağlıdır, onu çağıran hesaplar (rankedScopes.ts, rankingKeys). Puanlara dokunmaz.
export function setRanking(journal: Journal, scope: string, keys: readonly string[]): Journal {
  const { rankings = {}, lists = {} } = journal;
  if (keys.length === 0) {
    return deleteRanking(journal, scope);
  }
  const current = itemOf(rankings, scope);
  const isOrphan = scope.startsWith(listScope('')) && !Object.keys(lists).some((id) => listScope(id) === scope);
  const isFull = current === undefined && Object.keys(rankings).length >= MAX_RANKINGS;
  const isSame = current?.length === keys.length && current.every((key, index) => key === keys[index]);
  if (!isRankingScope(scope) || isOrphan || isFull || isSame || !isRankedKeys(keys)) {
    return journal;
  }
  return withRootField(journal, 'rankings', { ...rankings, [scope]: [...keys] });
}

// Kapsamın sıralamasını siler; kayıtlar ve puanlar durur.
export function deleteRanking(journal: Journal, scope: string): Journal {
  const { rankings } = journal;
  return rankings && itemOf(rankings, scope) ? withRootField(journal, 'rankings', withoutKey(rankings, scope)) : journal;
}

// Kapandı notunu koyar ya da kaldırır; yalnızca yer ve mekânda. Dolu listeye eklemez, son not kalkınca alan da silinir.
// Ziyaretlere, puanlara ve listelere dokunmaz.
export function setClosed(journal: Journal, key: string, on: boolean): Journal {
  const { closed = [], own = {} } = journal;
  const isUnknownOwn = isOwnKey(key) && !itemOf(own, key);
  if (closed.includes(key) === on || (on && (!isClosable(key) || isUnknownOwn || closed.length >= MAX_CLOSED))) {
    return journal;
  }
  const next = on ? [...closed, key].sort() : closed.filter((item) => item !== key);
  return withRootField(journal, 'closed', next.length > 0 ? next : undefined);
}

function isGoalCount(value: unknown, kind: GoalKind): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= GOAL_LIMITS[kind];
}

// Yılın hedefini koyar ya da (null) kaldırır; son sayısı kalkan yıl ve son yılı kalkan alan da silinir.
export function setGoal(journal: Journal, year: number, kind: GoalKind, value: number | null): Journal {
  const current = goalOf(journal, year);
  const valid = isSummaryYear(year) && (value === null || isGoalCount(value, kind));
  if (!valid || (current?.[kind] ?? null) === value) {
    return journal;
  }
  const goal: { -readonly [K in GoalKind]?: number } = { ...current };
  if (value === null) {
    delete goal[kind];
  } else {
    goal[kind] = value;
  }
  const goals = { ...journal.goals };
  if (Object.keys(goal).length > 0) {
    goals[year] = goal;
  } else {
    delete goals[year];
  }
  return withRootField(journal, 'goals', Object.keys(goals).length > 0 ? goals : undefined);
}

function isDefaultStamp({ places, foods }: StampThreshold): boolean {
  return places === DEFAULT_STAMP_THRESHOLD.places && foods === DEFAULT_STAMP_THRESHOLD.foods;
}

function isStampThreshold(value: { places?: unknown; foods?: unknown }): value is StampThreshold {
  return (
    (STAMP_PLACE_OPTIONS as readonly unknown[]).includes(value.places) &&
    (STAMP_FOOD_OPTIONS as readonly unknown[]).includes(value.foods)
  );
}

// Damga eşiğini yazar; varsayılan eşik saklanmaz, alan silinir.
export function setStampThreshold(journal: Journal, threshold: StampThreshold): Journal {
  const { places, foods } = threshold;
  const current = stampThresholdOf(journal);
  if (!isStampThreshold(threshold) || (current.places === places && current.foods === foods)) {
    return journal;
  }
  return withRootField(journal, 'stamp', isDefaultStamp(threshold) ? undefined : { places, foods });
}

function readPlace(value: unknown, type: JournalKeyType, key: string): VisitPlace {
  if (type === 'lezzet' && isPlainObject(value)) {
    if (hasExactKeys(value, ['venue']) && isTextWithin(value.venue, MAX_VENUE_ID_LENGTH)) {
      return { venue: value.venue };
    }
    if (hasExactKeys(value, ['text']) && isTextWithin(value.text, MAX_WHERE_TEXT_LENGTH)) {
      return { text: value.text };
    }
  }
  throw new JournalFormatError('invalid-field', `Geçersiz “nerede” alanı: ${key}`);
}

function readVisit(value: unknown, type: JournalKeyType, key: string): Visit {
  if (!isPlainObject(value) || !hasOnlyKeys(value, ['date', 'rating', 'with', 'where', 'note', 'trip'])) {
    throw new JournalFormatError('invalid-mark', `Geçersiz ziyaret: ${key}`);
  }
  const visit: { -readonly [K in keyof Visit]: Visit[K] } = {};
  if (Object.hasOwn(value, 'date')) {
    if (typeof value.date !== 'string' || !isCalendarDate(value.date)) {
      throw new JournalFormatError('invalid-date', `Geçersiz ziyaret tarihi: ${key}`);
    }
    visit.date = value.date;
  }
  if (Object.hasOwn(value, 'rating')) {
    if (!(RATINGS as readonly unknown[]).includes(value.rating)) {
      throw new JournalFormatError('invalid-field', `Geçersiz puan: ${key}`);
    }
    visit.rating = value.rating as Rating;
  }
  if (Object.hasOwn(value, 'with')) {
    if (!isTextWithin(value.with, MAX_WITH_LENGTH)) {
      throw new JournalFormatError('invalid-field', `Geçersiz “kiminle” alanı: ${key}`);
    }
    visit.with = value.with;
  }
  if (Object.hasOwn(value, 'where')) {
    visit.where = readPlace(value.where, type, key);
  }
  if (Object.hasOwn(value, 'note')) {
    if (!isTextWithin(value.note, MAX_NOTE_LENGTH)) {
      throw new JournalFormatError('invalid-note', `Geçersiz not: ${key}`);
    }
    visit.note = value.note;
  }
  if (Object.hasOwn(value, 'trip')) {
    const { trip } = value;
    if (trip !== NO_TRIP && !isSectionId('g', trip)) {
      throw new JournalFormatError('invalid-section', `Geçersiz gezi bağı: ${key}`);
    }
    visit.trip = trip;
  }
  return visit;
}

function readRecord(value: unknown, type: JournalKeyType, key: string): JournalRecord {
  if (!isPlainObject(value) || !hasOnlyKeys(value, ['wish', 'again', 'visits'])) {
    throw new JournalFormatError('invalid-mark', `Geçersiz kayıt: ${key}`);
  }
  // Ya istek ya ziyaret; "again" yalnızca ziyaretle birlikte.
  if (hasExactKeys(value, ['wish'])) {
    if (typeof value.wish !== 'string' || !isCalendarDate(value.wish)) {
      throw new JournalFormatError('invalid-date', `Geçersiz istek tarihi: ${key}`);
    }
    return { wish: value.wish };
  }
  if (Object.hasOwn(value, 'wish') || !Array.isArray(value.visits) || value.visits.length === 0) {
    throw new JournalFormatError('invalid-mark', `Geçersiz kayıt: ${key}`);
  }
  if (value.visits.length > MAX_VISITS) {
    throw new JournalFormatError('invalid-field', `Ziyaret sayısı sınırı aşıyor: ${key}`);
  }
  const visits = value.visits.map((visit: unknown) => readVisit(visit, type, key));
  if (!Object.hasOwn(value, 'again')) {
    return { visits };
  }
  if (typeof value.again !== 'boolean') {
    throw new JournalFormatError('invalid-field', `Geçersiz “tekrar” alanı: ${key}`);
  }
  return { again: value.again, visits };
}

function readStamp(value: unknown): StampThreshold {
  if (!isPlainObject(value) || !hasExactKeys(value, ['places', 'foods']) || !isStampThreshold(value)) {
    throw new JournalFormatError('invalid-goals', 'Geçersiz damga eşiği');
  }
  return { places: value.places, foods: value.foods };
}

function readGoals(value: unknown): Record<string, YearGoal> {
  if (!isPlainObject(value) || Object.keys(value).length === 0) {
    throw new JournalFormatError('invalid-goals', 'Geçersiz hedef listesi');
  }
  const goals: Record<string, YearGoal> = {};
  for (const [year, goal] of Object.entries(value)) {
    if (
      !/^\d{4}$/.test(year) ||
      !isSummaryYear(Number(year)) ||
      !isPlainObject(goal) ||
      !hasOnlyKeys(goal, GOAL_KINDS) ||
      Object.keys(goal).length === 0
    ) {
      throw new JournalFormatError('invalid-goals', `Geçersiz hedef: ${year}`);
    }
    const read: { -readonly [K in GoalKind]?: number } = {};
    for (const kind of GOAL_KINDS) {
      const count = goal[kind];
      if (Object.hasOwn(goal, kind)) {
        if (!isGoalCount(count, kind)) {
          throw new JournalFormatError('invalid-goals', `Geçersiz hedef sayısı: ${year}`);
        }
        read[kind] = count;
      }
    }
    goals[year] = read;
  }
  return goals;
}

// JSON'dan çözülmüş sürüm 4 içeriğini sıkı biçimde doğrular; en küçük uyumsuzlukta hata fırlatır.
// İleri tarih burada reddedilmez: telefon saati yanlışsa bile kayıt kaybolmasın.
function readJournal(data: unknown): Journal {
  if (
    !isPlainObject(data) ||
    !hasOnlyKeys(data, ['schemaVersion', 'stamp', 'goals', ...SECTION_NAMES, 'entries']) ||
    !isPlainObject(data.entries)
  ) {
    throw new JournalFormatError('not-journal', 'Defter dosyasının yapısı geçersiz');
  }
  const entries: Record<string, JournalRecord> = {};
  for (const [key, value] of Object.entries(data.entries)) {
    const parsed = parseEntryKey(key);
    if (!parsed) {
      throw new JournalFormatError('invalid-key', `Geçersiz kayıt anahtarı: ${key}`);
    }
    entries[key] = readRecord(value, parsed.type, key);
  }
  const stamp = Object.hasOwn(data, 'stamp') ? readStamp(data.stamp) : DEFAULT_STAMP_THRESHOLD;
  return {
    schemaVersion: JOURNAL_SCHEMA_VERSION,
    // Elle yazılmış varsayılan eşik geçerlidir ama saklanmaz.
    ...(isDefaultStamp(stamp) ? {} : { stamp }),
    ...(Object.hasOwn(data, 'goals') ? { goals: readGoals(data.goals) } : {}),
    ...readSections(data),
    entries,
  };
}

// Sürüm 3'ten geçiş: yalnızca sürüm numarası değişir. Kayıtlar, hedefler ve eşik olduğu gibi kalır.
export function migrateV3(v3Journal: JournalV3): Journal {
  return { ...v3Journal, schemaVersion: JOURNAL_SCHEMA_VERSION };
}

export type JournalSourceVersion = 1 | 2 | 3 | typeof JOURNAL_SCHEMA_VERSION;

// Sürüm → o sürümün katı okuyucusu.
const READERS: Readonly<Record<JournalSourceVersion, (data: unknown) => unknown>> = {
  1: readJournalV1,
  2: readJournalV2,
  3: readJournalV3,
  4: readJournal,
};

// Sürüm → bir sonraki sürüme çeviren işlev. Yeni şema sürümü bu zincire bir halka ekler.
const MIGRATIONS: Readonly<Record<number, (older: unknown) => unknown>> = {
  1: (older) => migrateV1(older as JournalV1),
  2: (older) => migrateV2(older as JournalV2),
  3: (older) => migrateV3(older as JournalV3),
};

function isKnownVersion(value: unknown): value is JournalSourceVersion {
  return typeof value === 'number' && Object.hasOwn(READERS, value);
}

export interface ParsedJournalFile {
  journal: Journal;
  // Dosyanın yazıldığı sürüm; bugünküden küçükse defter çevrilmiştir.
  sourceVersion: JournalSourceVersion;
}

// Dosya metnini kendi sürümünün kurallarıyla doğrular ve bugünkü biçime çevirir. Uyumsuzlukta JournalFormatError.
export function parseJournalFile(text: string): ParsedJournalFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new JournalFormatError('not-json', 'Defter dosyası geçerli JSON değil');
  }
  if (!isPlainObject(data) || !Object.hasOwn(data, 'schemaVersion')) {
    throw new JournalFormatError('not-journal', 'Defter dosyasının yapısı geçersiz');
  }
  const sourceVersion = data.schemaVersion;
  if (!isKnownVersion(sourceVersion)) {
    // Değer metne çevrilmez: dosyadan gelen nesnenin kendi "toString" alanı olabilir ve çevirme hata fırlatır.
    const shown = typeof sourceVersion === 'number' ? sourceVersion : typeof sourceVersion;
    throw new JournalFormatError('unsupported-version', `Desteklenmeyen defter sürümü: ${shown}`);
  }
  let journal = READERS[sourceVersion](data);
  for (let version: number = sourceVersion; version < JOURNAL_SCHEMA_VERSION; version += 1) {
    journal = MIGRATIONS[version](journal);
  }
  return { journal: journal as Journal, sourceVersion };
}

// Dosyaya yazılacak eşik: varsayılansa yazılmaz.
function stampForFile({ stamp }: Journal): StampThreshold | undefined {
  return stamp && !isDefaultStamp(stamp) ? { places: stamp.places, foods: stamp.foods } : undefined;
}

// Dosyaya yazılacak hedefler: yıllar artan sırada, içinde il, yer, lezzet. Boş hedef ve boş liste yazılmaz.
function goalsForFile({ goals = {} }: Journal): Record<string, YearGoal> | undefined {
  const years = Object.keys(goals)
    .filter((year) => GOAL_KINDS.some((kind) => goals[year][kind] !== undefined))
    .sort();
  const written = years.map((year): [string, YearGoal] => {
    const { provinces, places, foods } = goals[year];
    return [year, { provinces, places, foods }];
  });
  return written.length > 0 ? Object.fromEntries(written) : undefined;
}

function journalText(journal: Journal, schemaVersion: number): string {
  const entries: Record<string, JournalRecord> = {};
  for (const key of Object.keys(journal.entries).sort()) {
    const { wish, again, visits } = journal.entries[key];
    entries[key] = {
      wish,
      again,
      visits: visits?.map((visit) => ({
        date: visit.date,
        rating: visit.rating,
        with: visit.with,
        where: visit.where,
        note: visit.note,
        trip: visit.trip,
      })),
    };
  }
  const file = {
    schemaVersion,
    stamp: stampForFile(journal),
    goals: goalsForFile(journal),
    ...sectionsForFile(journal),
    entries,
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

// Defteri dosya metnine çevirir: anahtarlar sıralı, alan sırası sabit, okunaklı girinti, sonda satır sonu.
// Tanımsız alanı JSON.stringify yazmaz.
export function serializeJournal(journal: Journal): string {
  return journalText(journal, JOURNAL_SCHEMA_VERSION);
}

// Defterin içeriğini sürüm numarasından bağımsız karşılaştırmak için metin (son yedek satırının özeti bundan çıkar).
// Numara hep 2 yazılır: içeriği değişmemiş defterin metni 1.12.0'ın yazdığıyla ve 1.13.0'ın özetlediğiyle aynı kalır.
// Dosyaya yazılmaz.
export function journalContentText(journal: Journal): string {
  return journalText(journal, 2);
}
