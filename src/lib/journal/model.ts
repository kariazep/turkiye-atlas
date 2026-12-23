// Kişisel kayıt (defter) modeli: saf işlevler. Hiçbir işlev verilen nesneyi değiştirmez.
// Dosya biçimi (şema sürümü 3):
// { "schemaVersion": 3, "stamp"?: { "places", "foods" }, "goals"?: { "<yıl>": { "provinces"?, "places"?, "foods"? } },
//   "entries": { "<tür>:<kimlik>": { "wish"?: "YYYY-AA-GG" } ya da { "again"?: true, "visits": [...] } } }
// Ziyaret: { "date"?, "rating"?, "with"?, "where"?, "note"? }. Tarih yoksa bilinmiyordur; hiç alanı olmayan ziyaret de
// geçerlidir. Bilinmeyen alan dosyada hiç yer almaz (null, boş metin yok).
// Eski dosyalar (sürüm 1 ve 2, model.v1.ts ve model.v2.ts) okunurken MIGRATIONS zinciriyle bugünkü biçime çevrilir.
import { isCalendarDate, isValidMarkDate, newestFirst } from './dates';
import { readJournalV1, type JournalV1 } from './model.v1';
import { migrateV1, readJournalV2, type JournalV2 } from './model.v2';
import { JournalFormatError, hasExactKeys, hasOnlyKeys, isPlainObject } from './parsing';

export { isCalendarDate, isValidMarkDate, todayIso } from './dates';

export const JOURNAL_SCHEMA_VERSION = 3;

// Dosyada geçerli kayıt türleri. alinir ("Ne alınır") yalnızca dosyada kabul edilir; arayüzü yoktur.
export const JOURNAL_KEY_TYPES = ['yer', 'lezzet', 'mekan', 'alinir'] as const;
export type JournalKeyType = (typeof JOURNAL_KEY_TYPES)[number];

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

// date yoksa ziyaretin tarihi bilinmiyordur.
export interface Visit {
  readonly date?: string;
  readonly rating?: Rating;
  readonly with?: string;
  readonly where?: VisitPlace;
  readonly note?: string;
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
const MIN_GOAL_YEAR = 1900;
const MAX_GOAL_YEAR = 2100;

export interface Journal {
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

// Kayıt anahtarı: "yer:23-harput-kalesi".
export function entryKey(type: JournalKeyType, id: string): string {
  return `${type}:${id}`;
}

// Anahtarı türe ve kimliğe ayırır; biçim tutmazsa undefined.
export function parseEntryKey(key: string): { type: JournalKeyType; id: string } | undefined {
  const index = key.indexOf(':');
  if (index <= 0) {
    return undefined;
  }
  const type = key.slice(0, index);
  const id = key.slice(index + 1);
  if (!(JOURNAL_KEY_TYPES as readonly string[]).includes(type) || id === '') {
    return undefined;
  }
  return { type: type as JournalKeyType, id };
}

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

// Yedeklenecek hiçbir şey yok: kayıt da hedef de eşik de.
export function isEmptyJournal(journal: Journal): boolean {
  return Object.keys(journal.entries).length === 0 && !hasGoalsOrStamp(journal);
}

// Lezzetin tadıldığı mekânın bu ziyareti zaten var mı: tarihliyse o gün, tarihi bilinmiyorsa herhangi bir ziyaret.
export function hasVenueVisit(journal: Journal, venueId: string, date: string | undefined): boolean {
  const visits = getEntry(journal, 'mekan', venueId)?.visits ?? [];
  return visits.some((visit) => date === undefined || visit.date === date);
}

// --- Değiştiren işlevler. Geçersiz girdide ya da değişen bir şey yoksa verilen defter aynen (aynı nesne) döner. ---
// Her biri yalnızca kendi alanını değiştirir; kökteki öteki alanlar (hedefler, eşik) olduğu gibi kalır.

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
function withRootField<K extends 'stamp' | 'goals'>(journal: Journal, field: K, value: Journal[K]): Journal {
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
// bilinmiyor yapar; boş tarih geçersizdir.
export interface VisitPatch {
  readonly date?: string | null;
  readonly rating?: Rating | null;
  readonly with?: string;
  readonly where?: VisitPlace | null;
  readonly note?: string;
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
    a.date === b.date && a.rating === b.rating && a.with === b.with && a.note === b.note && samePlace(a.where, b.where)
  );
}

// Değişikliği ziyarete uygular; tek bir alan bile geçersizse undefined.
function patchVisit(visit: Visit, patch: VisitPatch, type: JournalKeyType, today: string): Visit | undefined {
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
  const next = visit && patchVisit(visit, patch, type, today);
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
// tarihi bilinmiyorsa (undefined) mekânın ziyareti de tarihsiz eklenir.
export function linkVenueVisit(journal: Journal, venueId: string, date: string | undefined): Journal {
  if (hasVenueVisit(journal, venueId, date)) {
    return journal;
  }
  return date === undefined ? appendVisit(journal, 'mekan', venueId, {}) : addVisit(journal, 'mekan', venueId, date);
}

function isGoalCount(value: unknown, kind: GoalKind): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= GOAL_LIMITS[kind];
}

function isGoalYear(year: number): boolean {
  return Number.isInteger(year) && year >= MIN_GOAL_YEAR && year <= MAX_GOAL_YEAR;
}

// Yılın hedefini koyar ya da (null) kaldırır; son sayısı kalkan yıl ve son yılı kalkan alan da silinir.
export function setGoal(journal: Journal, year: number, kind: GoalKind, value: number | null): Journal {
  const current = goalOf(journal, year);
  const valid = isGoalYear(year) && (value === null || isGoalCount(value, kind));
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

function isTextWithin(value: unknown, max: number): value is string {
  return typeof value === 'string' && value !== '' && value.length <= max;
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
  if (!isPlainObject(value) || !hasOnlyKeys(value, ['date', 'rating', 'with', 'where', 'note'])) {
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
      !isGoalYear(Number(year)) ||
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

// JSON'dan çözülmüş sürüm 3 içeriğini sıkı biçimde doğrular; en küçük uyumsuzlukta hata fırlatır.
// İleri tarih burada reddedilmez: telefon saati yanlışsa bile kayıt kaybolmasın.
function readJournal(data: unknown): Journal {
  if (
    !isPlainObject(data) ||
    !hasOnlyKeys(data, ['schemaVersion', 'stamp', 'goals', 'entries']) ||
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
    entries,
  };
}

// Sürüm 2'den geçiş: yalnızca sürüm numarası değişir. Kayıtlar olduğu gibi kalır; hiçbir tarih silinmez ya da tahmin
// edilmez.
export function migrateV2(v2Journal: JournalV2): Journal {
  return { schemaVersion: JOURNAL_SCHEMA_VERSION, entries: v2Journal.entries };
}

export type JournalSourceVersion = 1 | 2 | typeof JOURNAL_SCHEMA_VERSION;

// Sürüm → o sürümün katı okuyucusu.
const READERS: Readonly<Record<JournalSourceVersion, (data: unknown) => unknown>> = {
  1: readJournalV1,
  2: readJournalV2,
  3: readJournal,
};

// Sürüm → bir sonraki sürüme çeviren işlev. Yeni şema sürümü bu zincire bir halka ekler.
const MIGRATIONS: Readonly<Record<number, (older: unknown) => unknown>> = {
  1: (older) => migrateV1(older as JournalV1),
  2: (older) => migrateV2(older as JournalV2),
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
    throw new JournalFormatError('unsupported-version', `Desteklenmeyen defter sürümü: ${String(sourceVersion)}`);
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
      })),
    };
  }
  const file = { schemaVersion, stamp: stampForFile(journal), goals: goalsForFile(journal), entries };
  return `${JSON.stringify(file, null, 2)}\n`;
}

// Defteri dosya metnine çevirir: anahtarlar sıralı, alan sırası sabit, okunaklı girinti, sonda satır sonu.
// Tanımsız alanı JSON.stringify yazmaz.
export function serializeJournal(journal: Journal): string {
  return journalText(journal, JOURNAL_SCHEMA_VERSION);
}

// Defterin içeriğini sürüm numarasından bağımsız karşılaştırmak için metin (son yedek satırının özeti bundan çıkar).
// Numara hep 2 yazılır: içeriği değişmemiş defterin metni 1.12.0'ın yazdığıyla aynı kalır. Dosyaya yazılmaz.
export function journalContentText(journal: Journal): string {
  return journalText(journal, 2);
}
