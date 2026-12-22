// Defter işlemleri (saf işlevler): istek, ziyaret, puan, "kiminle", "nerede" ve "tekrar".
import { describe, expect, it } from 'vitest';
import {
  EMPTY_JOURNAL,
  MAX_NOTE_LENGTH,
  MAX_VENUE_ID_LENGTH,
  MAX_VISITS,
  MAX_WHERE_TEXT_LENGTH,
  MAX_WITH_LENGTH,
  addVisit,
  getEntry,
  linkVenueVisit,
  parseJournalFile,
  removeVisit,
  serializeJournal,
  setAgain,
  setWish,
  updateVisit,
  type Journal,
  type JournalRecord,
  type Rating,
  type VisitPatch,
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

// Dondurulmuş defter: girdiyi değiştiren işlev hata fırlatır.
function journalOf(entries: Record<string, JournalRecord>): Journal {
  return deepFreeze({ schemaVersion: 2, entries });
}

// İşlem sonucu her zaman katı doğrulamadan geçen bir defterdir.
function expectValid(journal: Journal) {
  expect(parseJournalFile(serializeJournal(journal)).journal).toEqual(journal);
}

describe('istek', () => {
  it('işaretsiz kayda bugünün tarihiyle eklenir, öteki kayıtlara dokunmaz', () => {
    const before = journalOf({ 'yer:b': { visits: [{ date: '2026-01-01' }] } });
    const next = setWish(before, 'yer', 'a', true, TODAY);
    expect(next.entries).toStrictEqual({ 'yer:b': { visits: [{ date: '2026-01-01' }] }, 'yer:a': { wish: TODAY } });
    expect(next.entries['yer:b']).toBe(before.entries['yer:b']);
    expectValid(next);
  });

  it('ziyaretli kayıtta açmak da kapatmak da bir şey yapmaz', () => {
    const journal = journalOf({ 'yer:a': { again: true, visits: [{ date: '2026-01-01' }] } });
    expect(setWish(journal, 'yer', 'a', true, TODAY)).toBe(journal);
    expect(setWish(journal, 'yer', 'a', false, TODAY)).toBe(journal);
  });

  it('kapatınca kayıt silinir; zaten istekliyse ilk tarih kalır', () => {
    const journal = journalOf({ 'yer:a': { wish: '2026-11-01' }, 'yer:b': { wish: '2026-11-02' } });
    expect(setWish(journal, 'yer', 'a', false, TODAY).entries).toStrictEqual({ 'yer:b': { wish: '2026-11-02' } });
    expect(setWish(journal, 'yer', 'a', true, TODAY)).toBe(journal);
    expect(setWish(journal, 'yer', 'yok', false, TODAY)).toBe(journal);
  });

  it('geçersiz tarih ya da boş kimlik defteri aynen döndürür', () => {
    expect(setWish(EMPTY_JOURNAL, 'yer', 'a', true, '2026-02-30')).toBe(EMPTY_JOURNAL);
    expect(setWish(EMPTY_JOURNAL, 'yer', '', true, TODAY)).toBe(EMPTY_JOURNAL);
  });
});

describe('ziyaret ekleme', () => {
  it('isteği kaldırır ve bugünün tarihiyle ilk ziyareti ekler', () => {
    const next = addVisit(journalOf({ 'yer:a': { wish: '2026-11-01' } }), 'yer', 'a', TODAY);
    expect(getEntry(next, 'yer', 'a')).toStrictEqual({ visits: [{ date: TODAY }] });
    expectValid(next);
  });

  it('sonraki ziyaret dizinin sonuna eklenir; önceki ziyaretler ve “tekrar” durur', () => {
    const journal = journalOf({ 'yer:a': { again: false, visits: [{ date: '2026-12-31', rating: 4 }] } });
    expect(getEntry(addVisit(journal, 'yer', 'a', TODAY), 'yer', 'a')).toStrictEqual({
      again: false,
      visits: [{ date: '2026-12-31', rating: 4 }, { date: TODAY }],
    });
  });

  it('50 ziyarette ve geçersiz girdide defter aynen kalır', () => {
    const visits = Array.from({ length: MAX_VISITS }, () => ({ date: '2026-01-01' }));
    const full = journalOf({ 'yer:a': { visits } });
    expect(addVisit(full, 'yer', 'a', TODAY)).toBe(full);
    const almost = journalOf({ 'yer:a': { visits: visits.slice(1) } });
    expect(getEntry(addVisit(almost, 'yer', 'a', TODAY), 'yer', 'a')?.visits).toHaveLength(MAX_VISITS);
    expect(addVisit(full, 'yer', 'b', 'bugün')).toBe(full);
    expect(addVisit(full, 'yer', '', TODAY)).toBe(full);
  });
});

describe('ziyaret güncelleme', () => {
  const journal = journalOf({
    'lezzet:a': {
      again: true,
      visits: [
        { date: '2026-01-01', note: 'ilk' },
        { date: '2026-02-01', rating: 3, with: 'Ailemle', where: { text: 'Evde' }, note: 'ikinci' },
      ],
    },
    'yer:b': { visits: [{ date: '2026-03-01' }] },
    'yer:c': { wish: '2026-03-01' },
  });
  const update = (patch: VisitPatch, index = 1) => updateVisit(journal, 'lezzet', 'a', index, patch, TODAY);
  const visitAfter = (patch: VisitPatch) => getEntry(update(patch), 'lezzet', 'a')?.visits?.[1];

  it('yalnızca verilen alanlar değişir; öteki ziyaret ve “tekrar” durur', () => {
    const next = update({ date: TODAY, rating: 5 });
    expect(getEntry(next, 'lezzet', 'a')).toStrictEqual({
      again: true,
      visits: [
        { date: '2026-01-01', note: 'ilk' },
        { date: TODAY, rating: 5, with: 'Ailemle', where: { text: 'Evde' }, note: 'ikinci' },
      ],
    });
    expectValid(next);
  });

  it('tarih yalnızca gerçek ve bugünden ileri olmayan gün olabilir', () => {
    for (const date of ['', '2026-02-30', '2026-12-14', '13.12.2026']) {
      expect(update({ date }), date).toBe(journal);
    }
    expect(visitAfter({ date: '2024-02-29' })?.date).toBe('2024-02-29');
  });

  it('puan 1–5 olur ya da silinir', () => {
    for (const rating of [1, 2, 4, 5] as const) {
      expect(visitAfter({ rating })?.rating).toBe(rating);
    }
    for (const rating of [0, 6, 3.5, Number.NaN]) {
      expect(update({ rating: rating as Rating }), String(rating)).toBe(journal);
    }
    expect(visitAfter({ rating: null })).toStrictEqual({
      date: '2026-02-01',
      with: 'Ailemle',
      where: { text: 'Evde' },
      note: 'ikinci',
    });
  });

  it('metinler sınırda kesilir, sondaki boşluk atılır, boş kalan alan silinir', () => {
    const long = 'x'.repeat(600);
    expect(visitAfter({ with: long, where: { text: long }, note: long })).toMatchObject({
      with: 'x'.repeat(MAX_WITH_LENGTH),
      where: { text: 'x'.repeat(MAX_WHERE_TEXT_LENGTH) },
      note: 'x'.repeat(MAX_NOTE_LENGTH),
    });
    expect(visitAfter({ with: ' Annemle \n', note: `${'x'.repeat(499)} y` })).toMatchObject({
      with: ' Annemle',
      note: 'x'.repeat(499),
    });
    const cleared = update({ with: '  ', where: { text: '\n' }, note: '' });
    expect(getEntry(cleared, 'lezzet', 'a')?.visits?.[1]).toStrictEqual({ date: '2026-02-01', rating: 3 });
    expectValid(cleared);
  });

  it('“nerede” mekân ya da metin olur, null ile silinir; yalnızca lezzette geçerlidir', () => {
    expect(visitAfter({ where: { venue: '23-x' } })?.where).toStrictEqual({ venue: '23-x' });
    expect(visitAfter({ where: null })).toStrictEqual({ date: '2026-02-01', rating: 3, with: 'Ailemle', note: 'ikinci' });
    for (const venue of ['', 'v'.repeat(MAX_VENUE_ID_LENGTH + 1)]) {
      expect(update({ where: { venue } })).toBe(journal);
    }
    expect(update({ where: { venue: '23-x', text: 'Evde' } })).toBe(journal);
    expect(updateVisit(journal, 'yer', 'b', 0, { where: { text: 'Evde' }, rating: 5 }, TODAY)).toBe(journal);
    expect(updateVisit(journal, 'yer', 'b', 0, { where: null, rating: 5 }, TODAY)).toBe(journal);
  });

  it('tek geçersiz alan bütün değişikliği düşürür', () => {
    expect(update({ note: 'yeni', rating: 5, date: '2026-12-14' })).toBe(journal);
  });

  it('olmayan ziyaret, istekli kayıt ve değişmeyen değer: defter aynen döner', () => {
    for (const index of [-1, 2, 0.5, Number.NaN]) {
      expect(update({ rating: 5 }, index), String(index)).toBe(journal);
    }
    expect(updateVisit(journal, 'yer', 'c', 0, { rating: 5 }, TODAY)).toBe(journal);
    expect(updateVisit(journal, 'yer', 'yok', 0, { rating: 5 }, TODAY)).toBe(journal);
    expect(update({})).toBe(journal);
    expect(update({ date: '2026-02-01', rating: 3, with: 'Ailemle ', where: { text: 'Evde' }, note: 'ikinci' })).toBe(journal);
  });
});

describe('ziyaret silme', () => {
  const journal = journalOf({
    'yer:a': { again: true, visits: [{ date: '2026-03-01' }, { date: '2026-01-01' }, { date: '2026-02-01' }] },
    'yer:b': { again: false, visits: [{ date: '2026-01-01' }] },
    'yer:c': { wish: '2026-01-01' },
  });

  it('aradaki ziyaret silinince ötekilerin sırası korunur', () => {
    expect(getEntry(removeVisit(journal, 'yer', 'a', 1), 'yer', 'a')).toStrictEqual({
      again: true,
      visits: [{ date: '2026-03-01' }, { date: '2026-02-01' }],
    });
  });

  it('son ziyaret silinince “tekrar” ile birlikte kayıt da silinir', () => {
    const next = removeVisit(journal, 'yer', 'b', 0);
    expect(Object.keys(next.entries)).toEqual(['yer:a', 'yer:c']);
    expectValid(next);
  });

  it('olmayan ziyaret ve istekli kayıt: defter aynen döner', () => {
    for (const index of [-1, 3, 1.5]) {
      expect(removeVisit(journal, 'yer', 'a', index)).toBe(journal);
    }
    expect(removeVisit(journal, 'yer', 'c', 0)).toBe(journal);
    expect(removeVisit(journal, 'yer', 'yok', 0)).toBe(journal);
  });
});

describe('“tekrar”', () => {
  it('evet, hayır ve silme; ziyareti olmayan kayıtta bir şey yapmaz', () => {
    const journal = journalOf({ 'yer:a': { visits: [{ date: '2026-01-01' }] }, 'yer:c': { wish: '2026-01-01' } });
    const yes = setAgain(journal, 'yer', 'a', true);
    expect(getEntry(yes, 'yer', 'a')).toStrictEqual({ again: true, visits: [{ date: '2026-01-01' }] });
    expect(getEntry(setAgain(yes, 'yer', 'a', false), 'yer', 'a')?.again).toBe(false);
    expect(getEntry(setAgain(yes, 'yer', 'a', null), 'yer', 'a')).toStrictEqual({ visits: [{ date: '2026-01-01' }] });
    expect(setAgain(yes, 'yer', 'a', true)).toBe(yes);
    expect(setAgain(journal, 'yer', 'a', null)).toBe(journal);
    expect(setAgain(journal, 'yer', 'c', true)).toBe(journal);
    expect(setAgain(journal, 'yer', 'yok', true)).toBe(journal);
  });
});

describe('mekâna bağlı ziyaret', () => {
  it('mekânın daha yeni ziyareti varken de eski tarihli ziyaret eklenir', () => {
    const journal = journalOf({ 'mekan:a': { visits: [{ date: '2026-03-01' }] } });
    expect(getEntry(linkVenueVisit(journal, 'a', '2026-02-01'), 'mekan', 'a')).toStrictEqual({
      visits: [{ date: '2026-03-01' }, { date: '2026-02-01' }],
    });
  });

  it('o tarihte ziyaret yoksa eklenir ve istek kalkar; varsa defter aynen döner', () => {
    const journal = journalOf({ 'mekan:a': { wish: '2026-01-01' }, 'mekan:b': { again: true, visits: [{ date: '2026-01-01' }] } });
    expect(getEntry(linkVenueVisit(journal, 'a', '2026-02-01'), 'mekan', 'a')).toStrictEqual({ visits: [{ date: '2026-02-01' }] });
    expect(getEntry(linkVenueVisit(journal, 'b', '2026-02-01'), 'mekan', 'b')).toStrictEqual({
      again: true,
      visits: [{ date: '2026-01-01' }, { date: '2026-02-01' }],
    });
    expect(linkVenueVisit(journal, 'b', '2026-01-01')).toBe(journal);
    expect(linkVenueVisit(journal, '', '2026-02-01')).toBe(journal);
    expect(linkVenueVisit(journal, 'a', '2026-02-30')).toBe(journal);
  });
});
