// Defter şeması sürüm 2 (uygulama 1.9.0 – 1.12.0): yalnızca okunur, artık yazılmaz. Kurallar donmuştur; sonraki sürümün
// sabitleri ya da türleri değişse de eski dosya aynı kurallarla okunmalıdır, bu yüzden değerler burada ayrıca durur.
// Dosya biçimi:
// { "schemaVersion": 2, "entries": { "<tür>:<kimlik>": { "wish"?: "YYYY-AA-GG" } ya da { "again"?: true, "visits": [...] } } }
// Ziyaret: { "date", "rating"?, "with"?, "where"?, "note"? }. Tarih zorunludur.
import { isCalendarDate } from './dates';
import type { JournalV1 } from './model.v1';
import { JournalFormatError, hasExactKeys, hasOnlyKeys, isPlainObject } from './parsing';

const V2_KEY_TYPES = ['yer', 'lezzet', 'mekan', 'alinir'] as const;
type KeyTypeV2 = (typeof V2_KEY_TYPES)[number];

const V2_MAX_VISITS = 50;
const V2_MAX_NOTE_LENGTH = 500;
const V2_MAX_WITH_LENGTH = 40;
const V2_MAX_WHERE_TEXT_LENGTH = 60;
const V2_MAX_VENUE_ID_LENGTH = 120;

const V2_RATINGS = [1, 2, 3, 4, 5] as const;
type RatingV2 = (typeof V2_RATINGS)[number];

type VisitPlaceV2 = { readonly venue: string } | { readonly text: string };

export interface VisitV2 {
  readonly date: string;
  readonly rating?: RatingV2;
  readonly with?: string;
  readonly where?: VisitPlaceV2;
  readonly note?: string;
}

export interface JournalRecordV2 {
  readonly wish?: string;
  readonly again?: boolean;
  readonly visits?: readonly VisitV2[];
}

export interface JournalV2 {
  readonly schemaVersion: 2;
  readonly entries: Readonly<Record<string, JournalRecordV2>>;
}

function parseKey(key: string): { type: KeyTypeV2 } | undefined {
  const index = key.indexOf(':');
  const type = V2_KEY_TYPES.find((known) => known === key.slice(0, index));
  return index > 0 && type !== undefined && key.slice(index + 1) !== '' ? { type } : undefined;
}

function isTextWithin(value: unknown, max: number): value is string {
  return typeof value === 'string' && value !== '' && value.length <= max;
}

function readPlace(value: unknown, type: KeyTypeV2, key: string): VisitPlaceV2 {
  if (type === 'lezzet' && isPlainObject(value)) {
    if (hasExactKeys(value, ['venue']) && isTextWithin(value.venue, V2_MAX_VENUE_ID_LENGTH)) {
      return { venue: value.venue };
    }
    if (hasExactKeys(value, ['text']) && isTextWithin(value.text, V2_MAX_WHERE_TEXT_LENGTH)) {
      return { text: value.text };
    }
  }
  throw new JournalFormatError('invalid-field', `Geçersiz “nerede” alanı: ${key}`);
}

function readVisit(value: unknown, type: KeyTypeV2, key: string): VisitV2 {
  if (
    !isPlainObject(value) ||
    !hasOnlyKeys(value, ['date', 'rating', 'with', 'where', 'note']) ||
    !Object.hasOwn(value, 'date')
  ) {
    throw new JournalFormatError('invalid-mark', `Geçersiz ziyaret: ${key}`);
  }
  if (typeof value.date !== 'string' || !isCalendarDate(value.date)) {
    throw new JournalFormatError('invalid-date', `Geçersiz ziyaret tarihi: ${key}`);
  }
  const visit: { -readonly [K in keyof VisitV2]: VisitV2[K] } = { date: value.date };
  if (Object.hasOwn(value, 'rating')) {
    if (!(V2_RATINGS as readonly unknown[]).includes(value.rating)) {
      throw new JournalFormatError('invalid-field', `Geçersiz puan: ${key}`);
    }
    visit.rating = value.rating as RatingV2;
  }
  if (Object.hasOwn(value, 'with')) {
    if (!isTextWithin(value.with, V2_MAX_WITH_LENGTH)) {
      throw new JournalFormatError('invalid-field', `Geçersiz “kiminle” alanı: ${key}`);
    }
    visit.with = value.with;
  }
  if (Object.hasOwn(value, 'where')) {
    visit.where = readPlace(value.where, type, key);
  }
  if (Object.hasOwn(value, 'note')) {
    if (!isTextWithin(value.note, V2_MAX_NOTE_LENGTH)) {
      throw new JournalFormatError('invalid-note', `Geçersiz not: ${key}`);
    }
    visit.note = value.note;
  }
  return visit;
}

function readRecord(value: unknown, type: KeyTypeV2, key: string): JournalRecordV2 {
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
  if (value.visits.length > V2_MAX_VISITS) {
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

// JSON'dan çözülmüş sürüm 2 içeriğini sıkı biçimde doğrular; en küçük uyumsuzlukta hata fırlatır.
// İleri tarih burada reddedilmez: telefon saati yanlışsa bile kayıt kaybolmasın.
export function readJournalV2(data: unknown): JournalV2 {
  if (!isPlainObject(data) || !hasExactKeys(data, ['schemaVersion', 'entries']) || !isPlainObject(data.entries)) {
    throw new JournalFormatError('not-journal', 'Defter dosyasının yapısı geçersiz');
  }
  if (data.schemaVersion !== 2) {
    throw new JournalFormatError('unsupported-version', `Desteklenmeyen defter sürümü: ${String(data.schemaVersion)}`);
  }
  const entries: Record<string, JournalRecordV2> = {};
  for (const [key, value] of Object.entries(data.entries)) {
    const parsed = parseKey(key);
    if (!parsed) {
      throw new JournalFormatError('invalid-key', `Geçersiz kayıt anahtarı: ${key}`);
    }
    entries[key] = readRecord(value, parsed.type, key);
  }
  return { schemaVersion: 2, entries };
}

// Sürüm 1'den geçiş: her işaret tek ziyaretli kayıt olur. Not olduğu gibi taşınır; boşsa alan yazılmaz.
export function migrateV1(v1Journal: JournalV1): JournalV2 {
  const entries: Record<string, JournalRecordV2> = {};
  for (const [key, mark] of Object.entries(v1Journal.marks)) {
    entries[key] = { visits: [mark.note === '' ? { date: mark.date } : { date: mark.date, note: mark.note }] };
  }
  return { schemaVersion: 2, entries };
}
