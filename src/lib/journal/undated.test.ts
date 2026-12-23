// Tarihi bilinmeyen ziyaret: dosyada, işlemlerde, sıralamada ve türetilen listelerde.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { getAtlas } from '../../data/atlas/lookup';
import type { AtlasFile } from '../../data/atlas/types';
import { compareTr } from '../turkish';
import { createJournalController, readyState, type JournalController } from './controller';
import { newestFirst } from './dates';
import { journalCounters, journalEntries, venueTastings, withSuggestions, type AtlasSource } from './derived';
import {
  EMPTY_JOURNAL,
  MAX_VISITS,
  getEntry,
  lastRating,
  latestVisit,
  linkVenueVisit,
  parseJournalFile,
  serializeJournal,
  sortedVisits,
  updateVisit,
  type Journal,
  type JournalRecord,
  type Visit,
} from './model';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from './storage';

const NOW = () => new Date(2026, 11, 13, 15, 30);
const TODAY = '2026-12-13';
const elazig = getAtlas(23, atlasByPlate) as AtlasFile;
const source: AtlasSource = { 23: elazig };

const journalOf = (entries: Record<string, JournalRecord>): Journal => ({ schemaVersion: 4, entries });
const visitsOf = (...visits: Visit[]): JournalRecord => ({ visits });

describe('dosya', () => {
  it('tarihsiz ve hiç alanı olmayan ziyaret geçerlidir; tarih yazılmaz ve gidiş dönüşte aynıdır', () => {
    const journal = journalOf({
      'yer:a': visitsOf({ rating: 5, note: 'n' }, {}, { date: '2026-01-01' }),
      'lezzet:b': { again: true, visits: [{ where: { text: 'Evde' } }] },
    });
    const text = serializeJournal(journal);
    expect(parseJournalFile(text)).toStrictEqual({ journal, sourceVersion: 4 });
    expect(serializeJournal(parseJournalFile(text).journal)).toBe(text);
    expect(text.match(/"date"/g)).toHaveLength(1);
    expect(text).not.toMatch(/null|undefined|""/);
  });

  it('tarih null, boş ya da geçersizse dosya reddedilir', () => {
    for (const date of [null, '', '2026-02-30', 20260101, '2026']) {
      const text = JSON.stringify({ schemaVersion: 4, entries: { 'yer:a': { visits: [{ date }] } } });
      expect(() => parseJournalFile(text), String(date)).toThrow(expect.objectContaining({ code: 'invalid-date' }));
    }
  });
});

describe('sıra', () => {
  it('yeniden eskiye; tarihsiz hepsinden sonra', () => {
    expect([undefined, '2025-01-01', '2026-01-01', undefined, '2024-01-01'].map((date) => ({ date })).sort((a, b) => newestFirst(a.date, b.date)).map(({ date }) => date)).toEqual([
      '2026-01-01',
      '2025-01-01',
      '2024-01-01',
      undefined,
      undefined,
    ]);
    expect([newestFirst('2026-01-01', '2026-01-01'), newestFirst(undefined, undefined)]).toEqual([0, 0]);
  });

  it('tarihliler yeniden eskiye, sonra tarihsizler; ikisinde de sonra eklenen önce', () => {
    const journal = journalOf({
      'yer:a': visitsOf({}, { date: '2025-01-01' }, { rating: 2 }, { date: '2026-01-01' }, { date: '2025-01-01', rating: 4 }, { rating: 5 }),
    });
    expect(sortedVisits(journal, 'yer', 'a').map(({ index }) => index)).toEqual([3, 4, 1, 5, 2, 0]);
    expect(latestVisit(journal, 'yer', 'a')).toEqual({ date: '2026-01-01' });
    // Puanı olanlardan ilki: tarihli olan, tarihsizlerin puanından önce gelir.
    expect(lastRating(journal, 'yer', 'a')).toBe(4);
  });

  it('tarihli ziyaret yoksa son eklenen tarihsiz ziyaret ve onun sırasındaki ilk puan', () => {
    const journal = journalOf({ 'yer:a': visitsOf({ rating: 2 }, { rating: 3 }, { note: 'son' }) });
    expect(latestVisit(journal, 'yer', 'a')).toEqual({ note: 'son' });
    expect(lastRating(journal, 'yer', 'a')).toBe(3);
    expect(latestVisit(journalOf({ 'yer:a': visitsOf({}) }), 'yer', 'a')).toEqual({});
  });

  it('Gittiklerim: yalnızca tarihsiz kayıtlar sonda, ada göre; tarihli ziyareti de olan kayıt tarihiyle', () => {
    const [first, second, third, fourth] = elazig.places;
    const journal = journalOf({
      [`yer:${first.id}`]: visitsOf({}),
      [`yer:${second.id}`]: visitsOf({}, { date: '1999-01-01' }),
      [`yer:${third.id}`]: visitsOf({ rating: 4 }, {}),
      [`yer:${fourth.id}`]: visitsOf({ date: '2026-01-01' }),
      [`lezzet:${elazig.foods[0].id}`]: visitsOf({}),
    });
    const names = [first.name, third.name, elazig.foods[0].name].sort(compareTr);
    const entries = journalEntries(journal, source);
    expect(entries.map(({ record }) => record.name)).toEqual([fourth.name, second.name, ...names]);
    expect(entries.map(({ latest }) => latest.date)).toEqual(['2026-01-01', '1999-01-01', undefined, undefined, undefined]);
    // Tarihsiz ziyaret de gidilmiş sayılır.
    expect(journalCounters(journal, source)).toMatchObject({ places: 4, foods: 1, provinces: 1 });
  });

  it('“Burada yediklerin”: tarihsizler sonda, ada göre; aynı lezzetin tarihli ziyareti önce', () => {
    const [first, second, third] = elazig.foods;
    const here = { venue: 'm' };
    const journal = journalOf({
      [`lezzet:${first.id}`]: visitsOf({ where: here }),
      [`lezzet:${second.id}`]: visitsOf({ where: here }),
      [`lezzet:${third.id}`]: visitsOf({ where: here }, { date: '2001-01-01', where: here }, { date: '2026-01-01' }),
    });
    expect(venueTastings(journal, 'm', source).map(({ record, date }) => [record.name, date])).toEqual([
      [third.name, '2001-01-01'],
      ...[first.name, second.name].sort(compareTr).map((name) => [name, undefined]),
    ]);
  });

  it('“kiminle” önerileri: tarihsiz ziyaretinkiler tarihlilerden sonra', () => {
    const journal = journalOf({
      'yer:a': visitsOf({ with: 'tarihsiz ilk' }, { with: 'tarihsiz son' }, { date: '2020-01-01', with: 'eski' }),
      'yer:b': visitsOf({ with: 'b' }, { date: '2026-01-01', with: 'yeni' }),
    });
    expect(withSuggestions(journal)).toEqual(['yeni', 'eski', 'tarihsiz son', 'tarihsiz ilk', 'b']);
  });
});

describe('tarihi silme ve yazma', () => {
  const journal = journalOf({
    'lezzet:a': { again: true, visits: [{ date: '2026-01-01', rating: 4, with: 'Ailemle', where: { text: 'Evde' }, note: 'n' }, {}] },
  });
  const visitAfter = (index: number, date: string | null) =>
    getEntry(updateVisit(journal, 'lezzet', 'a', index, { date }, TODAY), 'lezzet', 'a')?.visits?.[index];

  it('null yalnızca tarihi siler; tarihsiz ziyarete geçerli tarih yazılır', () => {
    expect(visitAfter(0, null)).toStrictEqual({ rating: 4, with: 'Ailemle', where: { text: 'Evde' }, note: 'n' });
    expect(visitAfter(1, TODAY)).toStrictEqual({ date: TODAY });
    expect(visitAfter(1, '1999-05-01')).toStrictEqual({ date: '1999-05-01' });
  });

  it('ileri, boş ve geçersiz tarih tarihsiz ziyarette de reddedilir; zaten tarihsizse defter aynen döner', () => {
    for (const date of ['', '2026-12-14', '2026-02-30', null]) {
      expect(updateVisit(journal, 'lezzet', 'a', 1, { date }, TODAY), String(date)).toBe(journal);
    }
    expect(updateVisit(journal, 'lezzet', 'a', 0, { date: null, rating: 9 as 5 }, TODAY)).toBe(journal);
  });
});

describe('tarihsiz lezzetin mekânı', () => {
  it('mekânın hiç ziyareti yoksa tarihsiz ziyaret eklenir ve istek kalkar; varsa defter aynen döner', () => {
    const journal = journalOf({
      'mekan:istek': { wish: '2026-01-01' },
      'mekan:tarihli': visitsOf({ date: '2026-01-01' }),
      'mekan:tarihsiz': visitsOf({}),
    });
    expect(linkVenueVisit(journal, 'istek', undefined).entries['mekan:istek']).toStrictEqual({ visits: [{}] });
    expect(linkVenueVisit(journal, 'yeni', undefined).entries['mekan:yeni']).toStrictEqual({ visits: [{}] });
    expect(linkVenueVisit(journal, 'tarihli', undefined)).toBe(journal);
    expect(linkVenueVisit(journal, 'tarihsiz', undefined)).toBe(journal);
    expect(linkVenueVisit(journal, '', undefined)).toBe(journal);
  });

  it('tarihli lezzette tarihsiz ziyaret o günün ziyareti sayılmaz; sınır doluysa eklenmez', () => {
    const journal = journalOf({ 'mekan:m': visitsOf({}), 'mekan:dolu': visitsOf(...Array.from({ length: MAX_VISITS }, () => ({}))) });
    expect(linkVenueVisit(journal, 'm', '2026-01-01').entries['mekan:m']).toStrictEqual({ visits: [{}, { date: '2026-01-01' }] });
    expect(linkVenueVisit(journal, 'dolu', '2026-01-01')).toBe(journal);
  });
});

describe('denetleyici', () => {
  const controllers: JournalController[] = [];
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    for (const controller of controllers.splice(0)) {
      controller.dispose();
    }
    vi.useRealTimers();
  });
  function open(entries: Record<string, JournalRecord>) {
    const memory = createMemoryAdapter();
    const storage = createJournalStorage(memory, NOW);
    const save = vi.spyOn(storage, 'save');
    const controller = createJournalController({ storage, now: NOW, initialState: readyState(journalOf(entries)) });
    controllers.push(controller);
    return { controller, save, onDisk: () => parseJournalFile(memory.files.get(CURRENT_FILE) ?? '').journal.entries };
  }

  it('tarihi silmek metin gibi bekletilmez, hemen kaydedilir', async () => {
    const { controller, save, onDisk } = open({ 'yer:a': visitsOf({ date: '2026-01-01', note: 'n' }) });
    controller.updateVisit('yer', 'a', 0, { date: null });
    expect(save).toHaveBeenCalledTimes(1);
    await controller.flush();
    expect(onDisk()).toEqual({ 'yer:a': { visits: [{ note: 'n' }] } });
  });

  it('yeni ziyaretin tarihini silmek ziyaretin ayrıntısıdır: geri al ziyareti bütünüyle kaldırır', () => {
    const { controller } = open({});
    const before = controller.getState().journal;
    const index = controller.addVisit('yer', 'a') as number;
    controller.updateVisit('yer', 'a', index, { date: null });
    expect(controller.getState().undoable?.label).toBe('visit-first');
    controller.undo();
    expect(controller.getState().journal).toBe(before);
  });

  it('mekân seçme: tarihsiz lezzet ziyareti mekâna tarihsiz ziyaret ekler, mekân ziyaretliyse eklemez', () => {
    const { controller } = open({ 'lezzet:a': visitsOf({ rating: 5 }), 'mekan:n': visitsOf({ date: '2026-01-01' }) });
    controller.setVisitVenue('lezzet', 'a', 0, 'n', true);
    expect(controller.getState().journal.entries['mekan:n']).toEqual({ visits: [{ date: '2026-01-01' }] });
    controller.setVisitVenue('lezzet', 'a', 0, 'm', true);
    expect(controller.getState().journal.entries).toStrictEqual({
      'lezzet:a': { visits: [{ rating: 5, where: { venue: 'm' } }] },
      'mekan:m': { visits: [{}] },
      'mekan:n': { visits: [{ date: '2026-01-01' }] },
    });
  });

  it('boş defterde ilk işlem yine bugünün tarihiyledir', () => {
    const { controller } = open({});
    controller.addVisit('yer', 'a');
    expect(controller.getState().journal).toStrictEqual({ ...EMPTY_JOURNAL, entries: { 'yer:a': { visits: [{ date: TODAY }] } } });
  });
});
