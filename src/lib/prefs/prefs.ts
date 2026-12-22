// Cihaz ayarları (ayarlar.json): saf işlevler. Dosya kişisel içerik taşımaz ve yedeğe girmez; bugün yalnızca son
// yedeğin gününü ve o anki defterin özetini tutar. Okunamayan içerik hata değildir: boş ayar sayılır, sonraki
// yazmada dosya baştan yazılır.
import { isCalendarDate, serializeJournal, type Journal } from '../journal/model';

export interface BackupRecord {
  // Yedeğin alındığı (ya da geri yüklendiği) yerel gün (YYYY-AA-GG).
  readonly on: string;
  // Yedekteki defterin özeti (fingerprint).
  readonly fingerprint: string;
}

export interface Prefs {
  readonly schemaVersion: 1;
  readonly backup?: BackupRecord;
}

export const EMPTY_PREFS: Prefs = Object.freeze({ schemaVersion: 1 });

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function parseBackupRecord(value: unknown): BackupRecord | null {
  if (!isObject(value) || !hasOnlyKeys(value, ['on', 'fingerprint'])) {
    return null;
  }
  const { on, fingerprint: hash } = value;
  if (typeof on !== 'string' || !isCalendarDate(on) || typeof hash !== 'string' || !/^[0-9a-f]{8}$/.test(hash)) {
    return null;
  }
  return { on, fingerprint: hash };
}

// Biçime uymayan metin boş ayar sayılır; hata fırlatmaz.
export function parsePrefs(text: string): Prefs {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return EMPTY_PREFS;
  }
  if (!isObject(value) || value.schemaVersion !== 1 || !hasOnlyKeys(value, ['schemaVersion', 'backup'])) {
    return EMPTY_PREFS;
  }
  const backup = parseBackupRecord(value.backup);
  return backup === null ? EMPTY_PREFS : { schemaVersion: 1, backup };
}

export function serializePrefs(prefs: Prefs): string {
  return `${JSON.stringify(prefs, null, 2)}\n`;
}

// FNV-1a 32 bit: metnin UTF-8 baytları üzerinden, 8 küçük onaltılık hane.
export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    hash = Math.imul(hash ^ byte, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// Defterin özeti. Yalnızca "değişti mi" sorusu içindir; güvenlik amacı yoktur.
export function fingerprint(journal: Journal): string {
  return fnv1a(serializeJournal(journal));
}

export interface BackupStatus {
  // never: yedek alınmamış; same: defter yedekle aynı; changed: yedekten sonra değişmiş.
  kind: 'never' | 'same' | 'changed';
  // Yedek gününden bugüne takvim günü; never iken 0.
  days: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// İki takvim günü arasındaki fark. Günler UTC gece yarısı sayılır; böylece yaz saati geçişi farkı bozmaz.
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

// today: yerel bugün (todayIso). Telefonun tarihi yedekten gerideyse fark 0 sayılır.
export function backupStatus(prefs: Prefs, journal: Journal, today: string): BackupStatus {
  if (!prefs.backup) {
    return { kind: 'never', days: 0 };
  }
  return {
    kind: prefs.backup.fingerprint === fingerprint(journal) ? 'same' : 'changed',
    days: Math.max(0, daysBetween(prefs.backup.on, today)),
  };
}
