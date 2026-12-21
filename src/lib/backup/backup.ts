// Yedek dosyası: saf işlevler (dosya adı, katı doğrulama, özet).
// Yedek, kayıt dosyasının (defter.json) birebir aynısıdır: serializeJournal çıktısı, düz JSON, şema sürümü 1.
// Geri yüklemede doğrulama parseJournal'dan da katıdır: ileri tarihli işaret de reddedilir ve en küçük
// uyumsuzlukta dosyanın tamamı geri çevrilir; hiçbir kayıt sessizce atlanmaz.
import {
  JOURNAL_SCHEMA_VERSION,
  MAX_NOTE_LENGTH,
  isCalendarDate,
  parseMarkKey,
  serializeJournal,
  type Journal,
  type Mark,
} from '../journal/model';

// Bu boyutun üstündeki dosya okunmadan reddedilir (bayt). 500 karakterlik notlarla binlerce işaret sığar.
export const MAX_BACKUP_BYTES = 1024 * 1024;

export const BACKUP_MIME_TYPE = 'application/json';

// Geri yüklemenin ret nedenleri; her birinin kullanıcıya görünen metni strings.ts'tedir.
export type BackupError =
  | 'too-large'
  | 'read-failed'
  | 'not-json'
  | 'not-backup'
  | 'unsupported-version'
  | 'invalid-key'
  | 'invalid-mark'
  | 'invalid-date'
  | 'future-date'
  | 'invalid-note';

export type BackupParseResult = { ok: true; journal: Journal } | { ok: false; error: BackupError };

// "turkiye-atlasi-yedek-2026-12-14.json"; today yerel takvim günüdür (todayIso).
export function backupFileName(today: string): string {
  return `turkiye-atlasi-yedek-${today}.json`;
}

// Yedek dosyasının içeriği: kayıt dosyasıyla birebir aynı metin.
export function backupText(journal: Journal): string {
  return serializeJournal(journal);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

const fail = (error: BackupError): BackupParseResult => ({ ok: false, error });

// Yedek metnini katı biçimde doğrular. today: yerel bugün (YYYY-AA-GG); bundan sonraki tarih geçersizdir.
// Atlasta (henüz) bulunmayan kayıt kimlikleri geçerlidir: yedek, sonraki sürümlerin içeriğine ait olabilir.
export function parseBackup(text: string, today: string): BackupParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fail('not-json');
  }
  if (!isPlainObject(data) || !Object.hasOwn(data, 'schemaVersion') || !Object.hasOwn(data, 'marks')) {
    return fail('not-backup');
  }
  if (data.schemaVersion !== JOURNAL_SCHEMA_VERSION) {
    return fail('unsupported-version');
  }
  if (!hasExactKeys(data, ['schemaVersion', 'marks']) || !isPlainObject(data.marks)) {
    return fail('not-backup');
  }
  const marks: Record<string, Mark> = {};
  for (const [key, value] of Object.entries(data.marks)) {
    if (!parseMarkKey(key)) {
      return fail('invalid-key');
    }
    if (!isPlainObject(value) || !hasExactKeys(value, ['date', 'note'])) {
      return fail('invalid-mark');
    }
    if (typeof value.date !== 'string' || !isCalendarDate(value.date)) {
      return fail('invalid-date');
    }
    // ISO biçiminde metin karşılaştırması tarih sırasıyla aynıdır.
    if (value.date > today) {
      return fail('future-date');
    }
    if (typeof value.note !== 'string' || value.note.length > MAX_NOTE_LENGTH) {
      return fail('invalid-note');
    }
    marks[key] = { date: value.date, note: value.note };
  }
  return { ok: true, journal: { schemaVersion: JOURNAL_SCHEMA_VERSION, marks } };
}

export interface BackupSummary {
  count: number;
  // En son işaret tarihi (YYYY-AA-GG); işaret yoksa null.
  latestDate: string | null;
}

export function summarizeJournal(journal: Journal): BackupSummary {
  let latestDate: string | null = null;
  let count = 0;
  for (const mark of Object.values(journal.marks)) {
    count += 1;
    if (latestDate === null || mark.date > latestDate) {
      latestDate = mark.date;
    }
  }
  return { count, latestDate };
}

// Seçilen dosyanın gereken yüzü (tarayıcının File nesnesi bunu karşılar).
export interface BackupFile {
  size: number;
  text(): Promise<string>;
}

// Dosyayı boyutunu denetleyerek okur ve doğrular. Hiçbir şeyi değiştirmez; onaydan önce çağrılır.
export async function readBackupFile(file: BackupFile, today: string): Promise<BackupParseResult> {
  if (file.size > MAX_BACKUP_BYTES) {
    return fail('too-large');
  }
  let text: string;
  try {
    text = await file.text();
  } catch {
    return fail('read-failed');
  }
  return parseBackup(text, today);
}
