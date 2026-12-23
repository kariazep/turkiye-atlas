// Defter şeması sürüm 1 (uygulama 1.8.0 ve öncesi): yalnızca okunur, artık yazılmaz. Kurallar donmuştur; sonraki sürümlerin
// sabitleri ya da türleri değişse de eski dosya aynı kurallarla okunmalıdır, bu yüzden değerler burada ayrıca durur.
// Dosya biçimi:
// { "schemaVersion": 1, "marks": { "<tür>:<kimlik>": { "date": "YYYY-AA-GG", "note": "..." } } }
import { isCalendarDate } from './dates';
import { JournalFormatError, hasExactKeys, isPlainObject } from './parsing';

const V1_KEY_TYPES: readonly string[] = ['yer', 'lezzet', 'mekan'];
const V1_MAX_NOTE_LENGTH = 500;

export interface MarkV1 {
  readonly date: string;
  readonly note: string;
}

export interface JournalV1 {
  readonly schemaVersion: 1;
  readonly marks: Readonly<Record<string, MarkV1>>;
}

function isMarkKey(key: string): boolean {
  const index = key.indexOf(':');
  return index > 0 && V1_KEY_TYPES.includes(key.slice(0, index)) && key.slice(index + 1) !== '';
}

// JSON'dan çözülmüş içeriği sıkı biçimde doğrular; en küçük uyumsuzlukta hata fırlatır.
// İleri tarih burada reddedilmez: telefon saati yanlışsa bile kayıt kaybolmasın.
export function readJournalV1(data: unknown): JournalV1 {
  if (!isPlainObject(data) || !hasExactKeys(data, ['schemaVersion', 'marks'])) {
    throw new JournalFormatError('not-journal', 'Defter dosyasının yapısı geçersiz');
  }
  if (data.schemaVersion !== 1) {
    throw new JournalFormatError('unsupported-version', `Desteklenmeyen defter sürümü: ${String(data.schemaVersion)}`);
  }
  if (!isPlainObject(data.marks)) {
    throw new JournalFormatError('not-journal', 'Defterde işaret listesi geçersiz');
  }
  const marks: Record<string, MarkV1> = {};
  for (const [key, value] of Object.entries(data.marks)) {
    if (!isMarkKey(key)) {
      throw new JournalFormatError('invalid-key', `Geçersiz işaret anahtarı: ${key}`);
    }
    if (!isPlainObject(value) || !hasExactKeys(value, ['date', 'note'])) {
      throw new JournalFormatError('invalid-mark', `Geçersiz işaret: ${key}`);
    }
    if (typeof value.date !== 'string' || !isCalendarDate(value.date)) {
      throw new JournalFormatError('invalid-date', `Geçersiz tarih: ${key}`);
    }
    if (typeof value.note !== 'string' || value.note.length > V1_MAX_NOTE_LENGTH) {
      throw new JournalFormatError('invalid-note', `Geçersiz not: ${key}`);
    }
    marks[key] = { date: value.date, note: value.note };
  }
  return { schemaVersion: 1, marks };
}
