import { describe, expect, it } from 'vitest';
import {
  EMPTY_JOURNAL,
  MAX_NOTE_LENGTH,
  addMark,
  getMark,
  isCalendarDate,
  isValidMarkDate,
  markKey,
  parseJournal,
  parseMarkKey,
  removeMark,
  serializeJournal,
  setMarkDate,
  setMarkNote,
  todayIso,
  type Journal,
} from './model';

const TODAY = '2026-12-13';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value;
}

const sample: Journal = deepFreeze({
  schemaVersion: 1,
  marks: {
    'yer:23-harput-kalesi': { date: '2026-10-01', note: 'Gün batımında.' },
    'lezzet:23-harput-koftesi': { date: '2026-10-02', note: '' },
  },
});

describe('anahtarlar', () => {
  it('tür:kimlik biçimi', () => {
    expect(markKey('yer', '23-harput-kalesi')).toBe('yer:23-harput-kalesi');
    expect(parseMarkKey('mekan:23-x')).toEqual({ type: 'mekan', id: '23-x' });
    expect(parseMarkKey('lezzet:a:b')).toEqual({ type: 'lezzet', id: 'a:b' });
  });

  it('bozuk anahtarlar reddedilir', () => {
    for (const key of ['', 'yer', 'yer:', ':x', 'sehir:x', 'Yer:x']) {
      expect(parseMarkKey(key), key).toBeUndefined();
    }
  });
});

describe('tarihler', () => {
  it('gerçek takvim günleri: artık gün ve ay uzunlukları', () => {
    expect(isCalendarDate('2028-02-29')).toBe(true);
    expect(isCalendarDate('2000-02-29')).toBe(true);
    expect(isCalendarDate('2027-02-29')).toBe(false);
    expect(isCalendarDate('1900-02-29')).toBe(false);
    expect(isCalendarDate('2026-02-28')).toBe(true);
    expect(isCalendarDate('2026-04-30')).toBe(true);
    expect(isCalendarDate('2026-04-31')).toBe(false);
    expect(isCalendarDate('2026-06-31')).toBe(false);
    expect(isCalendarDate('2026-09-31')).toBe(false);
    expect(isCalendarDate('2026-11-31')).toBe(false);
    expect(isCalendarDate('2026-01-31')).toBe(true);
    expect(isCalendarDate('2026-12-31')).toBe(true);
  });

  it('biçim dışı değerler reddedilir', () => {
    for (const value of ['', '2026-1-01', '2026-13-01', '2026-00-10', '2026-01-00', '26-01-01', '2026/01/01', '2026-01-01T00:00', ' 2026-01-01', '0000-01-01']) {
      expect(isCalendarDate(value), value).toBe(false);
    }
  });

  it('ileri tarih seçilemez; bugün seçilebilir', () => {
    expect(isValidMarkDate(TODAY, TODAY)).toBe(true);
    expect(isValidMarkDate('2026-12-12', TODAY)).toBe(true);
    expect(isValidMarkDate('2026-12-14', TODAY)).toBe(false);
    expect(isValidMarkDate('2027-01-01', TODAY)).toBe(false);
  });

  it('todayIso yerel takvim gününü verir (UTC değil), gece yarısı çevresinde', () => {
    // Yerel saatle kurulan tarihler: hangi saat diliminde çalışırsa çalışsın yerel gün beklenir.
    expect(todayIso(new Date(2026, 11, 13, 0, 0, 1))).toBe('2026-12-13');
    expect(todayIso(new Date(2026, 11, 12, 23, 59, 59))).toBe('2026-12-12');
    expect(todayIso(new Date(2026, 0, 1, 0, 0, 0))).toBe('2026-01-01');
    expect(todayIso(new Date(2025, 11, 31, 23, 59, 59))).toBe('2025-12-31');
    expect(todayIso(new Date(2028, 1, 29, 12))).toBe('2028-02-29');
  });

  it('todayIso Türkiye saatinde UTC gününden farklı olabilen anı doğru yazar', () => {
    // Bu an UTC'de 12 Aralık 21:30'dur; yerel gün hangi saat dilimindeysek odur.
    const instant = new Date(Date.UTC(2026, 11, 12, 21, 30));
    const expected = `${instant.getFullYear()}-${String(instant.getMonth() + 1).padStart(2, '0')}-${String(instant.getDate()).padStart(2, '0')}`;
    expect(todayIso(instant)).toBe(expected);
  });
});

describe('saf değişiklikler', () => {
  it('addMark: tarih bugün, not boş; verilen deftere dokunmaz', () => {
    const next = addMark(sample, 'mekan', '23-x', TODAY);
    expect(next).not.toBe(sample);
    expect(getMark(next, 'mekan', '23-x')).toEqual({ date: TODAY, note: '' });
    expect(getMark(sample, 'mekan', '23-x')).toBeUndefined();
    expect(Object.keys(next.marks)).toHaveLength(3);
  });

  it('addMark: zaten işaretliyse aynı defter döner (tarih ve not korunur)', () => {
    expect(addMark(sample, 'yer', '23-harput-kalesi', TODAY)).toBe(sample);
  });

  it('removeMark: işareti siler, başkalarına dokunmaz', () => {
    const next = removeMark(sample, 'yer', '23-harput-kalesi');
    expect(getMark(next, 'yer', '23-harput-kalesi')).toBeUndefined();
    expect(getMark(next, 'lezzet', '23-harput-koftesi')).toEqual({ date: '2026-10-02', note: '' });
    expect(getMark(sample, 'yer', '23-harput-kalesi')).toBeDefined();
    expect(removeMark(sample, 'yer', 'yok')).toBe(sample);
  });

  it('setMarkDate: geçerli tarihi yazar, notu korur', () => {
    const next = setMarkDate(sample, 'yer', '23-harput-kalesi', '2024-02-29', TODAY);
    expect(getMark(next, 'yer', '23-harput-kalesi')).toEqual({ date: '2024-02-29', note: 'Gün batımında.' });
    expect(getMark(sample, 'yer', '23-harput-kalesi')?.date).toBe('2026-10-01');
  });

  it('setMarkDate: geçersiz, ileri tarih ya da işaretsiz kayıt reddedilir', () => {
    for (const date of ['', '2026-02-30', '2026-12-14', 'dün', '2025-02-29']) {
      expect(setMarkDate(sample, 'yer', '23-harput-kalesi', date, TODAY), date).toBe(sample);
    }
    expect(setMarkDate(sample, 'yer', 'yok', '2026-01-01', TODAY)).toBe(sample);
  });

  it('setMarkNote: sondaki boşluk atılır, en fazla 500 karakter', () => {
    const next = setMarkNote(sample, 'lezzet', '23-harput-koftesi', '  Çok iyiydi.  \n');
    expect(getMark(next, 'lezzet', '23-harput-koftesi')?.note).toBe('  Çok iyiydi.');
    const long = setMarkNote(sample, 'lezzet', '23-harput-koftesi', 'a'.repeat(MAX_NOTE_LENGTH + 50));
    expect(getMark(long, 'lezzet', '23-harput-koftesi')?.note).toHaveLength(MAX_NOTE_LENGTH);
    expect(getMark(sample, 'lezzet', '23-harput-koftesi')?.note).toBe('');
    expect(setMarkNote(sample, 'yer', 'yok', 'not')).toBe(sample);
    expect(setMarkNote(sample, 'yer', '23-harput-kalesi', 'Gün batımında.   ')).toBe(sample);
  });
});

describe('dosya biçimi', () => {
  it('gidiş-dönüş', () => {
    const text = serializeJournal(sample);
    expect(parseJournal(text)).toEqual(sample);
    expect(serializeJournal(parseJournal(text))).toBe(text);
    expect(parseJournal(serializeJournal(EMPTY_JOURNAL))).toEqual(EMPTY_JOURNAL);
  });

  it('yazım kararlı: anahtarlar sıralı, sonda satır sonu', () => {
    const text = serializeJournal(sample);
    expect(text.endsWith('\n')).toBe(true);
    expect(text.indexOf('lezzet:')).toBeLessThan(text.indexOf('yer:'));
    expect(JSON.parse(text)).toEqual({ schemaVersion: 1, marks: sample.marks });
  });

  it('ileri tarihli kayıt dosyadan okunur (telefon saati yanlış olsa da veri kaybolmaz)', () => {
    const text = JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '2099-01-01', note: '' } } });
    expect(getMark(parseJournal(text), 'yer', 'x')?.date).toBe('2099-01-01');
  });

  const valid = { schemaVersion: 1, marks: { 'yer:x': { date: '2026-01-01', note: '' } } };
  const invalidCases: [string, string][] = [
    ['JSON değil', '{'],
    ['boş metin', ''],
    ['dizi', '[]'],
    ['null', 'null'],
    ['sürüm yok', JSON.stringify({ marks: {} })],
    ['sürüm 2', JSON.stringify({ schemaVersion: 2, marks: {} })],
    ['sürüm metin', JSON.stringify({ schemaVersion: '1', marks: {} })],
    ['fazla alan', JSON.stringify({ ...valid, extra: true })],
    ['marks yok', JSON.stringify({ schemaVersion: 1 })],
    ['marks dizi', JSON.stringify({ schemaVersion: 1, marks: [] })],
    ['bozuk anahtar', JSON.stringify({ schemaVersion: 1, marks: { 'sehir:x': { date: '2026-01-01', note: '' } } })],
    ['boş kimlik', JSON.stringify({ schemaVersion: 1, marks: { 'yer:': { date: '2026-01-01', note: '' } } })],
    ['işaret null', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': null } })],
    ['işaret metin', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': '2026-01-01' } })],
    ['tarih yok', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { note: '' } } })],
    ['geçersiz tarih', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '2026-02-30', note: '' } } })],
    ['tarih biçimi', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '01.01.2026', note: '' } } })],
    ['tarih sayı', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: 20260101, note: '' } } })],
    ['not yok', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '2026-01-01' } } })],
    ['not sayı', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '2026-01-01', note: 5 } } })],
    ['not null', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '2026-01-01', note: null } } })],
    ['not çok uzun', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '2026-01-01', note: 'a'.repeat(501) } } })],
    ['işarette fazla alan', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '2026-01-01', note: '', puan: 5 } } })],
  ];

  for (const [name, text] of invalidCases) {
    it(`geçersiz dosya reddedilir: ${name}`, () => {
      expect(() => parseJournal(text)).toThrow();
    });
  }

  it('geçerli örnek kabul edilir', () => {
    expect(parseJournal(JSON.stringify(valid))).toEqual(valid);
  });
});
