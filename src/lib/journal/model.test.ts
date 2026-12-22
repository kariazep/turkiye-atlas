import { describe, expect, it } from 'vitest';
import {
  EMPTY_JOURNAL,
  JOURNAL_KEY_TYPES,
  JOURNAL_SCHEMA_VERSION,
  MAX_NOTE_LENGTH,
  MAX_VENUE_ID_LENGTH,
  MAX_VISITS,
  MAX_WHERE_TEXT_LENGTH,
  MAX_WITH_LENGTH,
  entryKey,
  getEntry,
  isVisited,
  isWished,
  lastRating,
  latestVisit,
  parseEntryKey,
  parseJournalFile,
  serializeJournal,
  sortedVisits,
  visitCount,
  type Journal,
} from './model';
import { JournalFormatError } from './parsing';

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
    'yer:23-buzluk-magarasi': { wish: '2026-12-22' },
    'lezzet:23-elazig-orcigi': {
      again: true,
      visits: [
        { date: '2025-05-03', rating: 3, where: { text: 'Evde' } },
        { date: '2026-08-14', rating: 4, with: 'Ailemle', where: { venue: '23-balakgazi-tesisleri' }, note: 'Örnek not.' },
      ],
    },
    'mekan:23-x': { again: false, visits: [{ date: '2026-01-01' }] },
    'alinir:23-y': { visits: [{ date: '2026-02-02' }] },
  },
});

function fileOf(entries: unknown): string {
  return JSON.stringify({ schemaVersion: 2, entries });
}

function rejection(text: string): string {
  try {
    parseJournalFile(text);
  } catch (error) {
    return error instanceof JournalFormatError ? error.code : 'beklenmeyen hata';
  }
  return 'ok';
}

describe('anahtarlar ve sabitler', () => {
  it('tür:kimlik biçimi; alinir dosyada geçerlidir', () => {
    expect(entryKey('yer', '23-harput-kalesi')).toBe('yer:23-harput-kalesi');
    expect(parseEntryKey('mekan:23-x')).toEqual({ type: 'mekan', id: '23-x' });
    expect(parseEntryKey('lezzet:a:b')).toEqual({ type: 'lezzet', id: 'a:b' });
    expect(parseEntryKey('alinir:x')).toEqual({ type: 'alinir', id: 'x' });
  });

  it('bozuk anahtarlar reddedilir', () => {
    for (const key of ['', 'yer', 'yer:', ':x', 'sehir:x', 'Yer:x']) {
      expect(parseEntryKey(key), key).toBeUndefined();
    }
  });

  it('sınırlar', () => {
    expect(JOURNAL_SCHEMA_VERSION).toBe(2);
    expect(JOURNAL_KEY_TYPES).toEqual(['yer', 'lezzet', 'mekan', 'alinir']);
    expect([MAX_VISITS, MAX_NOTE_LENGTH, MAX_WITH_LENGTH, MAX_WHERE_TEXT_LENGTH, MAX_VENUE_ID_LENGTH]).toEqual([
      50, 500, 40, 60, 120,
    ]);
  });
});

describe('okuma işlevleri', () => {
  it('gidilmiş, istekli ve olmayan kayıt ayrılır', () => {
    expect(isVisited(sample, 'mekan', '23-x')).toBe(true);
    expect(isWished(sample, 'mekan', '23-x')).toBe(false);
    expect(isVisited(sample, 'yer', '23-buzluk-magarasi')).toBe(false);
    expect(isWished(sample, 'yer', '23-buzluk-magarasi')).toBe(true);
    expect(getEntry(sample, 'yer', 'yok')).toBeUndefined();
    expect(isVisited(sample, 'yer', 'yok')).toBe(false);
    expect(isWished(sample, 'yer', 'yok')).toBe(false);
  });

  it('ziyaret sayısı, en yeni ziyaret ve son puan', () => {
    expect(visitCount(sample, 'lezzet', '23-elazig-orcigi')).toBe(2);
    expect(visitCount(sample, 'yer', '23-buzluk-magarasi')).toBe(0);
    expect(latestVisit(sample, 'lezzet', '23-elazig-orcigi')?.date).toBe('2026-08-14');
    expect(latestVisit(sample, 'yer', '23-buzluk-magarasi')).toBeUndefined();
    expect(lastRating(sample, 'lezzet', '23-elazig-orcigi')).toBe(4);
    expect(lastRating(sample, 'mekan', '23-x')).toBeUndefined();
  });

  it('yeniden eskiye sıra; aynı günde sonra eklenen önce; dizideki sıra korunur', () => {
    const journal: Journal = deepFreeze({
      schemaVersion: 2,
      entries: {
        'yer:a': {
          visits: [
            { date: '2026-03-01', note: 'a' },
            { date: '2026-05-01', rating: 2, note: 'b' },
            { date: '2026-05-01', note: 'c' },
            { date: '2024-01-01', rating: 5, note: 'd' },
          ],
        },
      },
    });
    expect(sortedVisits(journal, 'yer', 'a').map(({ index, visit }) => [index, visit.note])).toEqual([
      [2, 'c'],
      [1, 'b'],
      [0, 'a'],
      [3, 'd'],
    ]);
    expect(latestVisit(journal, 'yer', 'a')?.note).toBe('c');
    // Puanı olan en yeni ziyaret.
    expect(lastRating(journal, 'yer', 'a')).toBe(2);
    expect(sortedVisits(journal, 'yer', 'yok')).toEqual([]);
  });
});

describe('dosya biçimi', () => {
  it('gidiş-dönüş', () => {
    const text = serializeJournal(sample);
    expect(parseJournalFile(text)).toStrictEqual({ journal: sample, sourceVersion: 2 });
    expect(serializeJournal(parseJournalFile(text).journal)).toBe(text);
    expect(parseJournalFile(serializeJournal(EMPTY_JOURNAL)).journal).toEqual(EMPTY_JOURNAL);
  });

  it('yazım kararlı: anahtarlar ve alanlar sabit sırada, iki boşluk girinti, sonda satır sonu', () => {
    const shuffled: Journal = {
      schemaVersion: 2,
      entries: {
        'yer:b': { wish: '2026-01-02' },
        'lezzet:a': {
          visits: [{ note: 'n', where: { text: 'Evde' }, with: 'k', rating: 5, date: '2026-01-01' }],
          again: false,
        },
      },
    };
    expect(serializeJournal(shuffled)).toBe(`{
  "schemaVersion": 2,
  "entries": {
    "lezzet:a": {
      "again": false,
      "visits": [
        {
          "date": "2026-01-01",
          "rating": 5,
          "with": "k",
          "where": {
            "text": "Evde"
          },
          "note": "n"
        }
      ]
    },
    "yer:b": {
      "wish": "2026-01-02"
    }
  }
}
`);
  });

  it('ileri tarihli ziyaret ve istek dosyadan okunur (telefon saati yanlış olsa da veri kaybolmaz)', () => {
    expect(rejection(fileOf({ 'yer:x': { visits: [{ date: '2099-01-01' }] }, 'yer:y': { wish: '2099-01-01' } }))).toBe('ok');
  });

  it('sınırdaki değerler kabul edilir', () => {
    const visit = {
      date: '2028-02-29',
      rating: 1,
      with: 'k'.repeat(MAX_WITH_LENGTH),
      where: { venue: 'v'.repeat(MAX_VENUE_ID_LENGTH) },
      note: 'n'.repeat(MAX_NOTE_LENGTH),
    };
    const place = { ...visit, rating: 5, where: { text: 't'.repeat(MAX_WHERE_TEXT_LENGTH) } };
    const filler = Array.from({ length: MAX_VISITS - 2 }, () => ({ date: '2026-01-01' }));
    expect(rejection(fileOf({ 'lezzet:x': { visits: [visit, place, ...filler] } }))).toBe('ok');
  });

  const ok = { date: '2026-01-01' };
  const visitOf = (extra: object) => ({ 'lezzet:x': { visits: [{ ...ok, ...extra }] } });
  const cases: [name: string, code: string, text: string][] = [
    ['JSON değil', 'not-json', '{'],
    ['boş metin', 'not-json', ''],
    ['null', 'not-journal', 'null'],
    ['dizi', 'not-journal', '[]'],
    ['sürüm yok', 'not-journal', JSON.stringify({ entries: {} })],
    ['başka sürüm', 'unsupported-version', JSON.stringify({ schemaVersion: 3, entries: {} })],
    ['sürüm metin', 'unsupported-version', JSON.stringify({ schemaVersion: '2', entries: {} })],
    ['kökte bilinmeyen anahtar', 'not-journal', JSON.stringify({ schemaVersion: 2, entries: {}, ek: 1 })],
    ['entries yok', 'not-journal', JSON.stringify({ schemaVersion: 2 })],
    ['entries dizi', 'not-journal', fileOf([])],
    ['entries null', 'not-journal', fileOf(null)],
    ['geçersiz tür', 'invalid-key', fileOf({ 'sehir:x': { wish: '2026-01-01' } })],
    ['boş kimlik', 'invalid-key', fileOf({ 'yer:': { wish: '2026-01-01' } })],
    ['kayıt null', 'invalid-mark', fileOf({ 'yer:x': null })],
    ['kayıtta bilinmeyen anahtar', 'invalid-mark', fileOf({ 'yer:x': { visits: [ok], ek: 1 } })],
    ['boş kayıt', 'invalid-mark', fileOf({ 'yer:x': {} })],
    ['boş visits', 'invalid-mark', fileOf({ 'yer:x': { visits: [] } })],
    ['visits null', 'invalid-mark', fileOf({ 'yer:x': { visits: null } })],
    ['visits nesne', 'invalid-mark', fileOf({ 'yer:x': { visits: { 0: ok } } })],
    ['wish ile visits birlikte', 'invalid-mark', fileOf({ 'yer:x': { wish: '2026-01-01', visits: [ok] } })],
    ['visits olmadan again', 'invalid-mark', fileOf({ 'yer:x': { again: true } })],
    ['wish ile again', 'invalid-mark', fileOf({ 'yer:x': { wish: '2026-01-01', again: true } })],
    ['ziyaret null', 'invalid-mark', fileOf({ 'yer:x': { visits: [null] } })],
    ['ziyarette bilinmeyen anahtar', 'invalid-mark', fileOf(visitOf({ ek: 1 }))],
    ['ziyarette tarih yok', 'invalid-mark', fileOf({ 'yer:x': { visits: [{ note: 'n' }] } })],
    ['tarih null', 'invalid-date', fileOf(visitOf({ date: null }))],
    ['geçersiz takvim günü (ziyaret)', 'invalid-date', fileOf(visitOf({ date: '2026-02-30' }))],
    ['geçersiz takvim günü (istek)', 'invalid-date', fileOf({ 'yer:x': { wish: '2027-02-29' } })],
    ['wish null', 'invalid-date', fileOf({ 'yer:x': { wish: null } })],
    ['wish true', 'invalid-date', fileOf({ 'yer:x': { wish: true } })],
    ['again null', 'invalid-field', fileOf({ 'yer:x': { again: null, visits: [ok] } })],
    ['again metin', 'invalid-field', fileOf({ 'yer:x': { again: 'evet', visits: [ok] } })],
    ['0 puan', 'invalid-field', fileOf(visitOf({ rating: 0 }))],
    ['6 puan', 'invalid-field', fileOf(visitOf({ rating: 6 }))],
    ['kesirli puan', 'invalid-field', fileOf(visitOf({ rating: 3.5 }))],
    ['puan metin', 'invalid-field', fileOf(visitOf({ rating: '3' }))],
    ['puan null', 'invalid-field', fileOf(visitOf({ rating: null }))],
    ['51 ziyaret', 'invalid-field', fileOf({ 'yer:x': { visits: Array.from({ length: 51 }, () => ok) } })],
    ['boş kiminle', 'invalid-field', fileOf(visitOf({ with: '' }))],
    ['uzun kiminle', 'invalid-field', fileOf(visitOf({ with: 'k'.repeat(41) }))],
    ['kiminle null', 'invalid-field', fileOf(visitOf({ with: null }))],
    ['nerede null', 'invalid-field', fileOf(visitOf({ where: null }))],
    ['nerede boş nesne', 'invalid-field', fileOf(visitOf({ where: {} }))],
    ['nerede bilinmeyen anahtar', 'invalid-field', fileOf(visitOf({ where: { yer: 'x' } }))],
    ['iki anahtarlı nerede', 'invalid-field', fileOf(visitOf({ where: { venue: 'v', text: 't' } }))],
    ['boş mekân kimliği', 'invalid-field', fileOf(visitOf({ where: { venue: '' } }))],
    ['uzun mekân kimliği', 'invalid-field', fileOf(visitOf({ where: { venue: 'v'.repeat(121) } }))],
    ['boş nerede metni', 'invalid-field', fileOf(visitOf({ where: { text: '' } }))],
    ['uzun nerede metni', 'invalid-field', fileOf(visitOf({ where: { text: 't'.repeat(61) } }))],
    ['boş not', 'invalid-note', fileOf(visitOf({ note: '' }))],
    ['not null', 'invalid-note', fileOf(visitOf({ note: null }))],
    ['uzun not', 'invalid-note', fileOf(visitOf({ note: 'n'.repeat(501) }))],
  ];
  for (const type of ['yer', 'mekan', 'alinir']) {
    cases.push([`${type} kaydında nerede`, 'invalid-field', fileOf({ [`${type}:x`]: { visits: [{ ...ok, where: { text: 'Evde' } }] } })]);
  }
  for (const [name, code, text] of cases) {
    it(`geçersiz dosya reddedilir: ${name}`, () => {
      expect(rejection(text)).toBe(code);
    });
  }

  it('tek bir geçersiz ziyaret bütün dosyayı reddeder', () => {
    expect(rejection(fileOf({ 'yer:a': { visits: [ok] }, 'yer:b': { visits: [ok, { date: '2026-13-01' }] } }))).toBe('invalid-date');
  });
});
