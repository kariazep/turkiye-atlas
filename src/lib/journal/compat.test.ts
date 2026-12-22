// F11-05'te silinecek geçici uyum işlevlerinin testleri.
import { describe, expect, it } from 'vitest';
import { addMark, removeMark, setMarkDate, setMarkNote } from './compat';
import { MAX_NOTE_LENGTH, getEntry, latestVisit, type Journal } from './model';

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
  schemaVersion: 2,
  entries: {
    'yer:23-harput-kalesi': { visits: [{ date: '2026-10-01', note: 'Gün batımında.' }] },
    'lezzet:23-harput-koftesi': { visits: [{ date: '2026-10-02' }] },
  },
});

describe('saf değişiklikler', () => {
  it('addMark: tarih bugün, not yok; verilen deftere dokunmaz', () => {
    const next = addMark(sample, 'mekan', '23-x', TODAY);
    expect(next).not.toBe(sample);
    expect(getEntry(next, 'mekan', '23-x')).toStrictEqual({ visits: [{ date: TODAY }] });
    expect(getEntry(sample, 'mekan', '23-x')).toBeUndefined();
    expect(Object.keys(next.entries)).toHaveLength(3);
  });

  it('addMark: zaten işaretliyse aynı defter döner (tarih ve not korunur)', () => {
    expect(addMark(sample, 'yer', '23-harput-kalesi', TODAY)).toBe(sample);
  });

  it('removeMark: işareti siler, başkalarına dokunmaz', () => {
    const next = removeMark(sample, 'yer', '23-harput-kalesi');
    expect(getEntry(next, 'yer', '23-harput-kalesi')).toBeUndefined();
    expect(getEntry(next, 'lezzet', '23-harput-koftesi')).toStrictEqual({ visits: [{ date: '2026-10-02' }] });
    expect(getEntry(sample, 'yer', '23-harput-kalesi')).toBeDefined();
    expect(removeMark(sample, 'yer', 'yok')).toBe(sample);
  });

  it('setMarkDate: geçerli tarihi yazar, notu korur', () => {
    const next = setMarkDate(sample, 'yer', '23-harput-kalesi', '2024-02-29', TODAY);
    expect(getEntry(next, 'yer', '23-harput-kalesi')).toStrictEqual({ visits: [{ date: '2024-02-29', note: 'Gün batımında.' }] });
    expect(latestVisit(sample, 'yer', '23-harput-kalesi')?.date).toBe('2026-10-01');
  });

  it('setMarkDate: geçersiz, ileri tarih ya da işaretsiz kayıt reddedilir', () => {
    for (const date of ['', '2026-02-30', '2026-12-14', 'dün', '2025-02-29']) {
      expect(setMarkDate(sample, 'yer', '23-harput-kalesi', date, TODAY), date).toBe(sample);
    }
    expect(setMarkDate(sample, 'yer', 'yok', '2026-01-01', TODAY)).toBe(sample);
  });

  it('setMarkNote: sondaki boşluk atılır, en fazla 500 karakter', () => {
    const next = setMarkNote(sample, 'lezzet', '23-harput-koftesi', '  Çok iyiydi.  \n');
    expect(latestVisit(next, 'lezzet', '23-harput-koftesi')?.note).toBe('  Çok iyiydi.');
    const long = setMarkNote(sample, 'lezzet', '23-harput-koftesi', 'a'.repeat(MAX_NOTE_LENGTH + 50));
    expect(latestVisit(long, 'lezzet', '23-harput-koftesi')?.note).toHaveLength(MAX_NOTE_LENGTH);
    expect(latestVisit(sample, 'lezzet', '23-harput-koftesi')).toStrictEqual({ date: '2026-10-02' });
    expect(setMarkNote(sample, 'yer', 'yok', 'not')).toBe(sample);
    expect(setMarkNote(sample, 'yer', '23-harput-kalesi', 'Gün batımında.   ')).toBe(sample);
  });
});

describe('sürüm 2 kayıtlarının üstünde', () => {
  const rich: Journal = deepFreeze({
    schemaVersion: 2,
    entries: {
      'yer:istek': { wish: '2026-12-01' },
      'lezzet:cok': {
        again: true,
        visits: [
          { date: '2026-08-14', rating: 4, with: 'Ailemle', where: { text: 'Evde' }, note: 'yeni' },
          { date: '2025-05-03', rating: 3, note: 'eski' },
        ],
      },
    },
  });

  it('addMark istekli kayıtta isteği kaldırıp bugünün ziyaretini ekler', () => {
    expect(getEntry(addMark(rich, 'yer', 'istek', TODAY), 'yer', 'istek')).toStrictEqual({ visits: [{ date: TODAY }] });
  });

  it('ziyareti olmayan kayıtta kaldırma, tarih ve not bir şey yapmaz (istek korunur)', () => {
    expect(removeMark(rich, 'yer', 'istek')).toBe(rich);
    expect(setMarkDate(rich, 'yer', 'istek', '2026-01-01', TODAY)).toBe(rich);
    expect(setMarkNote(rich, 'yer', 'istek', 'not')).toBe(rich);
  });

  it('tarih ve not yalnızca en yeni ziyareti değiştirir; öteki alanlar ve ziyaretler korunur', () => {
    const dated = setMarkDate(rich, 'lezzet', 'cok', '2026-09-01', TODAY);
    const noted = setMarkNote(dated, 'lezzet', 'cok', 'değişti');
    expect(getEntry(noted, 'lezzet', 'cok')).toStrictEqual({
      again: true,
      visits: [
        { date: '2026-09-01', rating: 4, with: 'Ailemle', where: { text: 'Evde' }, note: 'değişti' },
        { date: '2025-05-03', rating: 3, note: 'eski' },
      ],
    });
  });

  it('boşaltılan not alan olarak kalmaz', () => {
    const visit = latestVisit(setMarkNote(rich, 'lezzet', 'cok', '   '), 'lezzet', 'cok');
    expect(visit).toStrictEqual({ date: '2026-08-14', rating: 4, with: 'Ailemle', where: { text: 'Evde' } });
  });

  it('removeMark kaydı bütün ziyaretleriyle siler', () => {
    expect(Object.keys(removeMark(rich, 'lezzet', 'cok').entries)).toEqual(['yer:istek']);
  });
});
