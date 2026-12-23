// Defter şeması sürüm 3 (uygulama 1.13.0): yalnızca okunur, artık yazılmaz. Kurallar donmuştur; sonraki sürümün
// sabitleri ya da türleri değişse de eski dosya aynı kurallarla okunmalıdır, bu yüzden değerler burada ayrıca durur.
// Dosya biçimi:
// { "schemaVersion": 3, "stamp"?: { "places", "foods" }, "goals"?: { "<yıl>": { "provinces"?, "places"?, "foods"? } },
//   "entries": { "<tür>:<kimlik>": { "wish"?: "YYYY-AA-GG" } ya da { "again"?: true, "visits": [...] } } }
// Ziyaret: { "date"?, "rating"?, "with"?, "where"?, "note"? }. Tarih yoksa bilinmiyordur.
import { isCalendarDate } from './dates';
import type { JournalV2 } from './model.v2';
import { JournalFormatError, hasExactKeys, hasOnlyKeys, isPlainObject } from './parsing';

const V3_KEY_TYPES = ['yer', 'lezzet', 'mekan', 'alinir'] as const;
type KeyTypeV3 = (typeof V3_KEY_TYPES)[number];

const V3_MAX_VISITS = 50;
const V3_MAX_NOTE_LENGTH = 500;
const V3_MAX_WITH_LENGTH = 40;
const V3_MAX_WHERE_TEXT_LENGTH = 60;
const V3_MAX_VENUE_ID_LENGTH = 120;

const V3_RATINGS = [1, 2, 3, 4, 5] as const;
type RatingV3 = (typeof V3_RATINGS)[number];

const V3_STAMP_PLACES = [3, 5, 10] as const;
const V3_STAMP_FOODS = [1, 3, 5] as const;
const V3_DEFAULT_STAMP = { places: 5, foods: 3 } as const;

const V3_GOAL_KINDS = ['provinces', 'places', 'foods'] as const;
type GoalKindV3 = (typeof V3_GOAL_KINDS)[number];
const V3_GOAL_LIMITS: Readonly<Record<GoalKindV3, number>> = { provinces: 81, places: 500, foods: 500 };
const V3_MIN_GOAL_YEAR = 1900;
const V3_MAX_GOAL_YEAR = 2100;

type VisitPlaceV3 = { readonly venue: string } | { readonly text: string };

export interface VisitV3 {
  readonly date?: string;
  readonly rating?: RatingV3;
  readonly with?: string;
  readonly where?: VisitPlaceV3;
  readonly note?: string;
}

export interface JournalRecordV3 {
  readonly wish?: string;
  readonly again?: boolean;
  readonly visits?: readonly VisitV3[];
}

interface StampThresholdV3 {
  readonly places: (typeof V3_STAMP_PLACES)[number];
  readonly foods: (typeof V3_STAMP_FOODS)[number];
}

type YearGoalV3 = { readonly [K in GoalKindV3]?: number };

export interface JournalV3 {
  readonly schemaVersion: 3;
  // Varsayılan eşikse yoktur.
  readonly stamp?: StampThresholdV3;
  readonly goals?: Readonly<Record<string, YearGoalV3>>;
  readonly entries: Readonly<Record<string, JournalRecordV3>>;
}

function parseKey(key: string): { type: KeyTypeV3 } | undefined {
  const index = key.indexOf(':');
  const type = V3_KEY_TYPES.find((known) => known === key.slice(0, index));
  return index > 0 && type !== undefined && key.slice(index + 1) !== '' ? { type } : undefined;
}

function isTextWithin(value: unknown, max: number): value is string {
  return typeof value === 'string' && value !== '' && value.length <= max;
}

function readPlace(value: unknown, type: KeyTypeV3, key: string): VisitPlaceV3 {
  if (type === 'lezzet' && isPlainObject(value)) {
    if (hasExactKeys(value, ['venue']) && isTextWithin(value.venue, V3_MAX_VENUE_ID_LENGTH)) {
      return { venue: value.venue };
    }
    if (hasExactKeys(value, ['text']) && isTextWithin(value.text, V3_MAX_WHERE_TEXT_LENGTH)) {
      return { text: value.text };
    }
  }
  throw new JournalFormatError('invalid-field', `Geçersiz “nerede” alanı: ${key}`);
}

function readVisit(value: unknown, type: KeyTypeV3, key: string): VisitV3 {
  if (!isPlainObject(value) || !hasOnlyKeys(value, ['date', 'rating', 'with', 'where', 'note'])) {
    throw new JournalFormatError('invalid-mark', `Geçersiz ziyaret: ${key}`);
  }
  const visit: { -readonly [K in keyof VisitV3]: VisitV3[K] } = {};
  if (Object.hasOwn(value, 'date')) {
    if (typeof value.date !== 'string' || !isCalendarDate(value.date)) {
      throw new JournalFormatError('invalid-date', `Geçersiz ziyaret tarihi: ${key}`);
    }
    visit.date = value.date;
  }
  if (Object.hasOwn(value, 'rating')) {
    if (!(V3_RATINGS as readonly unknown[]).includes(value.rating)) {
      throw new JournalFormatError('invalid-field', `Geçersiz puan: ${key}`);
    }
    visit.rating = value.rating as RatingV3;
  }
  if (Object.hasOwn(value, 'with')) {
    if (!isTextWithin(value.with, V3_MAX_WITH_LENGTH)) {
      throw new JournalFormatError('invalid-field', `Geçersiz “kiminle” alanı: ${key}`);
    }
    visit.with = value.with;
  }
  if (Object.hasOwn(value, 'where')) {
    visit.where = readPlace(value.where, type, key);
  }
  if (Object.hasOwn(value, 'note')) {
    if (!isTextWithin(value.note, V3_MAX_NOTE_LENGTH)) {
      throw new JournalFormatError('invalid-note', `Geçersiz not: ${key}`);
    }
    visit.note = value.note;
  }
  return visit;
}

function readRecord(value: unknown, type: KeyTypeV3, key: string): JournalRecordV3 {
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
  if (value.visits.length > V3_MAX_VISITS) {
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

function readStamp(value: unknown): StampThresholdV3 {
  if (!isPlainObject(value) || !hasExactKeys(value, ['places', 'foods'])) {
    throw new JournalFormatError('invalid-goals', 'Geçersiz damga eşiği');
  }
  const places = V3_STAMP_PLACES.find((option) => option === value.places);
  const foods = V3_STAMP_FOODS.find((option) => option === value.foods);
  if (places === undefined || foods === undefined) {
    throw new JournalFormatError('invalid-goals', 'Geçersiz damga eşiği');
  }
  return { places, foods };
}

function isGoalYear(year: string): boolean {
  return /^\d{4}$/.test(year) && Number(year) >= V3_MIN_GOAL_YEAR && Number(year) <= V3_MAX_GOAL_YEAR;
}

function isGoalCount(value: unknown, kind: GoalKindV3): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= V3_GOAL_LIMITS[kind];
}

function readGoals(value: unknown): Record<string, YearGoalV3> {
  if (!isPlainObject(value) || Object.keys(value).length === 0) {
    throw new JournalFormatError('invalid-goals', 'Geçersiz hedef listesi');
  }
  const goals: Record<string, YearGoalV3> = {};
  for (const [year, goal] of Object.entries(value)) {
    if (
      !isGoalYear(year) ||
      !isPlainObject(goal) ||
      !hasOnlyKeys(goal, V3_GOAL_KINDS) ||
      Object.keys(goal).length === 0
    ) {
      throw new JournalFormatError('invalid-goals', `Geçersiz hedef: ${year}`);
    }
    const read: { -readonly [K in GoalKindV3]?: number } = {};
    for (const kind of V3_GOAL_KINDS) {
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
export function readJournalV3(data: unknown): JournalV3 {
  if (
    !isPlainObject(data) ||
    !hasOnlyKeys(data, ['schemaVersion', 'stamp', 'goals', 'entries']) ||
    !isPlainObject(data.entries)
  ) {
    throw new JournalFormatError('not-journal', 'Defter dosyasının yapısı geçersiz');
  }
  if (data.schemaVersion !== 3) {
    throw new JournalFormatError('unsupported-version', 'Desteklenmeyen defter sürümü');
  }
  const entries: Record<string, JournalRecordV3> = {};
  for (const [key, value] of Object.entries(data.entries)) {
    const parsed = parseKey(key);
    if (!parsed) {
      throw new JournalFormatError('invalid-key', `Geçersiz kayıt anahtarı: ${key}`);
    }
    entries[key] = readRecord(value, parsed.type, key);
  }
  const stamp = Object.hasOwn(data, 'stamp') ? readStamp(data.stamp) : V3_DEFAULT_STAMP;
  const isDefault = stamp.places === V3_DEFAULT_STAMP.places && stamp.foods === V3_DEFAULT_STAMP.foods;
  return {
    schemaVersion: 3,
    // Elle yazılmış varsayılan eşik geçerlidir ama saklanmaz.
    ...(isDefault ? {} : { stamp }),
    ...(Object.hasOwn(data, 'goals') ? { goals: readGoals(data.goals) } : {}),
    entries,
  };
}

// Sürüm 2'den geçiş: yalnızca sürüm numarası değişir. Kayıtlar olduğu gibi kalır; hiçbir tarih silinmez ya da tahmin
// edilmez.
export function migrateV2(v2Journal: JournalV2): JournalV3 {
  return { schemaVersion: 3, entries: v2Journal.entries };
}
