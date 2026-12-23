// Dosya doğrulamasının ortak parçaları: biçim hatası ve nesne denetimleri (bütün sürümlerin ayrıştırıcıları kullanır).

// Dosyanın neden reddedildiği. İletiler geliştirici içindir; kullanıcıya görünen metin strings.ts'tedir.
export type JournalFormatErrorCode =
  | 'not-json'
  | 'not-journal'
  | 'unsupported-version'
  | 'invalid-key'
  | 'invalid-mark'
  | 'invalid-date'
  | 'invalid-note'
  | 'invalid-field'
  // Hedefler ya da damga eşiği.
  | 'invalid-goals'
  // Geziler (ziyaretin gezi bağı dahil), listeler, kendi yerlerin, sıralamalar ya da kapandı notları.
  | 'invalid-section';

export class JournalFormatError extends Error {
  readonly code: JournalFormatErrorCode;
  constructor(code: JournalFormatErrorCode, message: string) {
    super(message);
    this.name = 'JournalFormatError';
    this.code = code;
  }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

export function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

// Boş olmayan, en çok max uzunlukta (UTF-16 birimi) metin.
export function isTextWithin(value: unknown, max: number): value is string {
  return typeof value === 'string' && value !== '' && value.length <= max;
}
