// Kişisel kayıt (defter) modeli: saf işlevler. Hiçbir işlev verilen nesneyi değiştirmez; değişiklik yeni nesne döndürür.
// Dosya biçimi (şema sürümü 1):
// { "schemaVersion": 1, "marks": { "<tür>:<kimlik>": { "date": "YYYY-AA-GG", "note": "..." } } }
import { RECORD_TYPES, type RecordType } from '../route';

export const JOURNAL_SCHEMA_VERSION = 1;

// Notun en fazla uzunluğu (UTF-16 birimi; textarea maxLength ile aynı ölçü).
export const MAX_NOTE_LENGTH = 500;

// Bir işaret: gittim ya da yedim tarihi ve isteğe bağlı not.
export interface Mark {
  readonly date: string;
  readonly note: string;
}

export interface Journal {
  readonly schemaVersion: typeof JOURNAL_SCHEMA_VERSION;
  readonly marks: Readonly<Record<string, Mark>>;
}

export const EMPTY_JOURNAL: Journal = Object.freeze({
  schemaVersion: JOURNAL_SCHEMA_VERSION,
  marks: Object.freeze({}),
});

// İşaret anahtarı: "yer:23-harput-kalesi".
export function markKey(type: RecordType, id: string): string {
  return `${type}:${id}`;
}

// Anahtarı türe ve kimliğe ayırır; biçim tutmazsa undefined.
export function parseMarkKey(key: string): { type: RecordType; id: string } | undefined {
  const index = key.indexOf(':');
  if (index <= 0) {
    return undefined;
  }
  const type = key.slice(0, index);
  const id = key.slice(index + 1);
  if (!(RECORD_TYPES as readonly string[]).includes(type) || id === '') {
    return undefined;
  }
  return { type: type as RecordType, id };
}

export function getMark(journal: Journal, type: RecordType, id: string): Mark | undefined {
  const key = markKey(type, id);
  return Object.hasOwn(journal.marks, key) ? journal.marks[key] : undefined;
}

// Yerel takvim tarihi (UTC değil): gece yarısından sonra işaretlenen kayıt o günün tarihini alır.
export function todayIso(now: Date): string {
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

// Gerçek bir takvim günü mü: "2028-02-29" evet, "2027-02-29" ve "2026-04-31" hayır.
export function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

// Kullanıcının seçebileceği tarih: gerçek takvim günü ve bugünden sonra değil.
// ISO biçiminde metin karşılaştırması tarih sırasıyla aynıdır.
export function isValidMarkDate(value: string, today: string): boolean {
  return isCalendarDate(value) && value <= today;
}

function withMarks(marks: Record<string, Mark>): Journal {
  return { schemaVersion: JOURNAL_SCHEMA_VERSION, marks };
}

// İşaret ekler: tarih bugün, not boş. Zaten işaretliyse defter aynen döner.
export function addMark(journal: Journal, type: RecordType, id: string, today: string): Journal {
  if (getMark(journal, type, id) || !isCalendarDate(today)) {
    return journal;
  }
  return withMarks({ ...journal.marks, [markKey(type, id)]: { date: today, note: '' } });
}

// İşareti, tarihi ve notuyla birlikte kaldırır. İşaret yoksa defter aynen döner.
export function removeMark(journal: Journal, type: RecordType, id: string): Journal {
  if (!getMark(journal, type, id)) {
    return journal;
  }
  const key = markKey(type, id);
  const marks: Record<string, Mark> = {};
  for (const [existingKey, mark] of Object.entries(journal.marks)) {
    if (existingKey !== key) {
      marks[existingKey] = mark;
    }
  }
  return withMarks(marks);
}

// Tarihi değiştirir. Geçersiz ya da ileri tarih, işaretsiz kayıt veya aynı tarih: defter aynen döner.
export function setMarkDate(journal: Journal, type: RecordType, id: string, date: string, today: string): Journal {
  const mark = getMark(journal, type, id);
  if (!mark || !isValidMarkDate(date, today) || mark.date === date) {
    return journal;
  }
  return withMarks({ ...journal.marks, [markKey(type, id)]: { date, note: mark.note } });
}

// Notu kaydedilecek biçime getirir: sondaki boşluklar atılır, en fazla 500 karakter.
export function normalizeNote(note: string): string {
  return note.trimEnd().slice(0, MAX_NOTE_LENGTH).trimEnd();
}

// Notu değiştirir. İşaretsiz kayıt ya da değişmeyen not: defter aynen döner.
export function setMarkNote(journal: Journal, type: RecordType, id: string, note: string): Journal {
  const mark = getMark(journal, type, id);
  const normalized = normalizeNote(note);
  if (!mark || mark.note === normalized) {
    return journal;
  }
  return withMarks({ ...journal.marks, [markKey(type, id)]: { date: mark.date, note: normalized } });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

// Dosya metnini sıkı biçimde doğrulayarak deftere çevirir; en küçük uyumsuzlukta hata fırlatır.
// İleri tarih burada reddedilmez: telefon saati yanlışsa bile kayıt kaybolmasın.
export function parseJournal(text: string): Journal {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Defter dosyası geçerli JSON değil');
  }
  if (!isPlainObject(data) || !hasExactKeys(data, ['schemaVersion', 'marks'])) {
    throw new Error('Defter dosyasının yapısı geçersiz');
  }
  if (data.schemaVersion !== JOURNAL_SCHEMA_VERSION) {
    throw new Error(`Desteklenmeyen defter sürümü: ${String(data.schemaVersion)}`);
  }
  if (!isPlainObject(data.marks)) {
    throw new Error('Defterde işaret listesi geçersiz');
  }
  const marks: Record<string, Mark> = {};
  for (const [key, value] of Object.entries(data.marks)) {
    if (!parseMarkKey(key)) {
      throw new Error(`Geçersiz işaret anahtarı: ${key}`);
    }
    if (!isPlainObject(value) || !hasExactKeys(value, ['date', 'note'])) {
      throw new Error(`Geçersiz işaret: ${key}`);
    }
    if (typeof value.date !== 'string' || !isCalendarDate(value.date)) {
      throw new Error(`Geçersiz tarih: ${key}`);
    }
    if (typeof value.note !== 'string' || value.note.length > MAX_NOTE_LENGTH) {
      throw new Error(`Geçersiz not: ${key}`);
    }
    marks[key] = { date: value.date, note: value.note };
  }
  return withMarks(marks);
}

// Defteri dosya metnine çevirir: anahtarlar sıralı, okunaklı girinti, sonda satır sonu.
export function serializeJournal(journal: Journal): string {
  const marks: Record<string, Mark> = {};
  for (const key of Object.keys(journal.marks).sort()) {
    const mark = journal.marks[key];
    marks[key] = { date: mark.date, note: mark.note };
  }
  return `${JSON.stringify({ schemaVersion: JOURNAL_SCHEMA_VERSION, marks }, null, 2)}\n`;
}
