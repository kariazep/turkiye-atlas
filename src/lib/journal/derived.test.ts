import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { getAtlas } from '../../data/atlas/lookup';
import type { AtlasFile } from '../../data/atlas/types';
import { markedCount, progressPercent } from '../progress';
import {
  journalCounters,
  journalEntries,
  provinceProgress,
  venueTastings,
  visitedProvincePlates,
  wishEntries,
  withSuggestions,
  type AtlasSource,
} from './derived';
import {
  EMPTY_JOURNAL,
  addVisit,
  parseJournalFile,
  removeVisit,
  serializeJournal,
  updateVisit,
  type Journal,
} from './model';
import { createJournalStorage, createMemoryAdapter } from './storage';

const elazig = getAtlas(23, atlasByPlate) as AtlasFile;
const source: AtlasSource = { 23: elazig };

function journalOf(entries: [type: 'yer' | 'lezzet' | 'mekan', id: string, date: string][]): Journal {
  return entries.reduce((journal, [type, id, date]) => addVisit(journal, type, id, date), EMPTY_JOURNAL);
}

const sample = journalOf([
  ['yer', '23-harput-kalesi', '2026-10-01'],
  ['yer', '23-hazar-golu', '2026-10-05'],
  ['lezzet', '23-harput-koftesi', '2026-10-05'],
  ['mekan', elazig.venues[0].id, '2026-09-30'],
  // Atlasta artık olmayan kayıtlar:
  ['yer', '23-kaldirilan-yer', '2026-11-01'],
  ['lezzet', '06-baska-ilin-lezzeti', '2026-11-02'],
]);

describe('il ilerlemesi', () => {
  it('yalnızca o ilin atlasında bulunan işaretler sayılır', () => {
    expect(provinceProgress(sample, elazig)).toEqual({ visitedPlaces: 2, tastedFoods: 1, visitedVenues: 1, wishes: 0 });
    expect(provinceProgress(EMPTY_JOURNAL, elazig)).toEqual({ visitedPlaces: 0, tastedFoods: 0, visitedVenues: 0, wishes: 0 });
  });

  it('çubuk: gezilen yer ve tadılan lezzet / ilin yer ve lezzetleri; mekân katılmaz', () => {
    const progress = provinceProgress(sample, elazig);
    const totals = { places: 27, foods: 19 };
    expect(markedCount(progress)).toBe(4);
    // 3 / 46
    expect(progressPercent(progress, totals)).toBe(7);
    expect(progressPercent({ ...progress, visitedVenues: 10 }, totals)).toBe(7);
    expect(progressPercent(progress, { places: 0, foods: 0 })).toBe(0);
  });

  it('çubuk: yalnızca mekân işaretliyse 0; yer ve lezzetlerin hepsi işaretliyse mekânsız 100', () => {
    const totals = { places: 27, foods: 19 };
    expect(progressPercent({ visitedPlaces: 0, tastedFoods: 0, visitedVenues: 10, wishes: 0 }, totals)).toBe(0);
    expect(progressPercent({ visitedPlaces: 27, tastedFoods: 19, visitedVenues: 0, wishes: 0 }, totals)).toBe(100);
    expect(progressPercent({ visitedPlaces: 27, tastedFoods: 19, visitedVenues: 10, wishes: 0 }, totals)).toBe(100);
  });
});

describe('genel sayaçlar', () => {
  it('yer, lezzet, mekân ve en az bir işaretli kaydı olan il', () => {
    expect(journalCounters(sample, source)).toEqual({ places: 2, foods: 1, venues: 1, provinces: 1, wishes: 0 });
    expect(journalCounters(EMPTY_JOURNAL, source)).toEqual({ places: 0, foods: 0, venues: 0, provinces: 0, wishes: 0 });
  });

  it('yalnızca atlasta olmayan kayıtlar işaretliyse il sayılmaz', () => {
    const ghost = journalOf([['yer', '23-kaldirilan-yer', '2026-11-01']]);
    expect(journalCounters(ghost, source).provinces).toBe(0);
  });

  it('gerçek atlas kaynağıyla varsayılan çalışır', () => {
    expect(journalCounters(sample, atlasByPlate)).toEqual({ places: 2, foods: 1, venues: 1, provinces: 1, wishes: 0 });
  });
});

describe('haritada boyanan iller', () => {
  // İkinci il için sahte atlas: Ankara (6), tek gezilecek yer.
  const ankara: AtlasFile = {
    ...elazig,
    province: 6,
    places: [{ ...elazig.places[0], id: '06-sahte-yer', name: 'Sahte Yer' }],
    foods: [],
    venues: [],
  };
  const twoProvinces: AtlasSource = { 6: ankara, 23: elazig };

  it('hiç işaret yokken boş', () => {
    expect(visitedProvincePlates(EMPTY_JOURNAL, twoProvinces).size).toBe(0);
    expect(visitedProvincePlates(EMPTY_JOURNAL, atlasByPlate).size).toBe(0);
  });

  it('bir il: aynı ilde birden çok işaret tek il sayılır; her kayıt türü ili boyar', () => {
    expect([...visitedProvincePlates(sample, twoProvinces)]).toEqual([23]);
    for (const [type, id] of [
      ['yer', '23-harput-kalesi'],
      ['lezzet', '23-harput-koftesi'],
      ['mekan', elazig.venues[0].id],
    ] as const) {
      expect([...visitedProvincePlates(journalOf([[type, id, '2026-10-01']]), twoProvinces)], type).toEqual([23]);
    }
  });

  it('iki il', () => {
    const journal = addVisit(sample, 'yer', '06-sahte-yer', '2026-11-03');
    expect([...visitedProvincePlates(journal, twoProvinces)].sort((a, b) => a - b)).toEqual([6, 23]);
    // Varsayılan kaynak gerçek atlastır; sahte kimlik (06-sahte-yer) gerçek atlasta yoktur, o işaret sayılmaz.
    // Ankara'ya gerçek içerik gelse de bu beklenti değişmez: il, plakadan değil işaretli kaydın kimliğinden bulunur.
    expect([...visitedProvincePlates(journal, atlasByPlate)]).toEqual([23]);
  });

  it('işaret kaldırılınca küme küçülür', () => {
    const journal = journalOf([
      ['yer', '06-sahte-yer', '2026-11-03'],
      ['yer', '23-harput-kalesi', '2026-10-01'],
    ]);
    expect(visitedProvincePlates(journal, twoProvinces).size).toBe(2);
    const fewer = removeVisit(journal, 'yer', '06-sahte-yer', 0);
    expect([...visitedProvincePlates(fewer, twoProvinces)]).toEqual([23]);
    expect(visitedProvincePlates(removeVisit(fewer, 'yer', '23-harput-kalesi', 0), twoProvinces).size).toBe(0);
  });

  it('atlas içeriği olmayan kayıt anahtarları yok sayılır', () => {
    const ghost = journalOf([
      ['yer', '23-kaldirilan-yer', '2026-11-01'],
      ['lezzet', '06-baska-ilin-lezzeti', '2026-11-02'],
    ]);
    expect(visitedProvincePlates(ghost, twoProvinces).size).toBe(0);
    const bogus: Journal = { ...EMPTY_JOURNAL, entries: { 'bilinmeyen:23-harput-kalesi': { visits: [{ date: '2026-10-01' }] } } };
    expect(visitedProvincePlates(bogus, twoProvinces).size).toBe(0);
  });

  it('il sayacıyla tutarlıdır', () => {
    const journal = addVisit(sample, 'yer', '06-sahte-yer', '2026-11-03');
    expect(visitedProvincePlates(journal, twoProvinces).size).toBe(journalCounters(journal, twoProvinces).provinces);
  });
});

describe('Defterim listesi', () => {
  it('en yeni tarih önce; aynı günde ada göre Türkçe sıra; atlasta olmayanlar listelenmez', () => {
    const entries = journalEntries(sample, source);
    expect(entries.map((entry) => entry.key)).toEqual([
      'lezzet:23-harput-koftesi',
      'yer:23-hazar-golu',
      'yer:23-harput-kalesi',
      `mekan:${elazig.venues[0].id}`,
    ]);
    expect(entries[0]).toMatchObject({ type: 'lezzet', plate: 23, latest: { date: '2026-10-05' } });
    expect(entries[0].record.name).toBe('Harput Köftesi');
  });

  it('Türkçe sıralama: Ç, Ş, İ harfleri doğru yerde', () => {
    const fake: AtlasFile = {
      ...elazig,
      places: [
        { ...elazig.places[0], id: '23-a', name: 'Şelale' },
        { ...elazig.places[0], id: '23-b', name: 'Çarşı' },
        { ...elazig.places[0], id: '23-c', name: 'Saray' },
        { ...elazig.places[0], id: '23-d', name: 'Cami' },
      ],
    };
    const journal = journalOf([
      ['yer', '23-a', '2026-01-01'],
      ['yer', '23-b', '2026-01-01'],
      ['yer', '23-c', '2026-01-01'],
      ['yer', '23-d', '2026-01-01'],
    ]);
    expect(journalEntries(journal, { 23: fake }).map((entry) => entry.record.name)).toEqual(['Cami', 'Çarşı', 'Saray', 'Şelale']);
  });

  it('atlasta olmayan kayıtların işaretleri dosyada aynen kalır (kaydetme yoluyla da)', async () => {
    const withNote = updateVisit(sample, 'yer', '23-kaldirilan-yer', 0, { note: 'eski not' }, '2026-12-01');
    const memory = createMemoryAdapter();
    const storage = createJournalStorage(memory);
    await storage.save(addVisit(withNote, 'yer', '23-buzluk-magarasi', '2026-12-01'));
    const reloaded = (await createJournalStorage(memory).load()).journal;
    expect(reloaded.entries['yer:23-kaldirilan-yer']).toStrictEqual({ visits: [{ date: '2026-11-01', note: 'eski not' }] });
    expect(reloaded.entries['lezzet:06-baska-ilin-lezzeti']).toStrictEqual({ visits: [{ date: '2026-11-02' }] });
    expect(parseJournalFile(serializeJournal(reloaded)).journal).toEqual(reloaded);
  });
});

describe('istekli ve “Ne alınır” kayıtları', () => {
  const buyId = elazig.buys?.[0]?.id ?? '';
  const visited = journalOf([['yer', '23-harput-kalesi', '2026-10-01']]);
  const mixed: Journal = {
    ...visited,
    entries: {
      ...visited.entries,
      'yer:23-hazar-golu': { wish: '2026-12-01' },
      [`alinir:${buyId}`]: { visits: [{ date: '2026-12-02' }] },
    },
  };

  it('gidilen sayaçlarına, ilerlemeye, listeye ve haritaya girmez; istek ayrı sayılır', () => {
    expect(buyId).not.toBe('');
    expect(journalCounters(mixed, source)).toEqual({ ...journalCounters(visited, source), wishes: 1 });
    expect(provinceProgress(mixed, elazig)).toEqual({ ...provinceProgress(visited, elazig), wishes: 1 });
    expect(journalEntries(mixed, source)).toEqual(journalEntries(visited, source));
    const onlyThese: Journal = { ...mixed, entries: { ...mixed.entries, 'yer:23-harput-kalesi': { wish: '2026-12-01' } } };
    expect(visitedProvincePlates(onlyThese, source).size).toBe(0);
  });

  it('çok ziyaretli kayıt bir kez sayılır ve dizideki yeri ne olursa olsun en yeni ziyaretiyle listelenir', () => {
    const oldestFirst: Journal = {
      ...EMPTY_JOURNAL,
      entries: {
        'yer:23-harput-kalesi': {
          visits: [{ date: '2025-05-01', note: 'eski' }, { date: '2025-09-01', note: 'ara' }, { date: '2026-05-01', note: 'yeni' }],
        },
      },
    };
    expect(journalEntries(oldestFirst, source).map((entry) => entry.latest)).toEqual([{ date: '2026-05-01', note: 'yeni' }]);
    const journal: Journal = {
      ...EMPTY_JOURNAL,
      entries: { 'yer:23-harput-kalesi': { visits: [{ date: '2026-05-01', note: 'yeni' }, { date: '2025-05-01', note: 'eski' }] } },
    };
    expect(journalCounters(journal, source).places).toBe(1);
    expect(journalEntries(journal, source).map((entry) => entry.latest.note)).toEqual(['yeni']);
  });
});

describe('istekler, puan ve ziyaret sayısı', () => {
  const venue = elazig.venues[0].id;
  const buyId = elazig.buys?.[0]?.id ?? '';
  const journal: Journal = {
    ...EMPTY_JOURNAL,
    entries: {
      'yer:23-harput-kalesi': {
        visits: [{ date: '2026-05-01', rating: 2 }, { date: '2025-05-01', rating: 5 }, { date: '2026-06-01', note: 'puansız' }],
      },
      'lezzet:23-harput-koftesi': { visits: [{ date: '2026-07-01' }] },
      'yer:23-hazar-golu': { wish: '2026-01-01' },
      'yer:23-buzluk-magarasi': { wish: '2026-02-01' },
      [`mekan:${venue}`]: { wish: '2026-01-01' },
      [`alinir:${buyId}`]: { wish: '2026-03-01' },
      'yer:23-kaldirilan-yer': { wish: '2026-03-01' },
    },
  };

  it('sayaç bütün türlerin isteğini sayar; “Ne alınır” ve atlasta olmayanlar sayılmaz', () => {
    expect(journalCounters(journal, source)).toEqual({ places: 1, foods: 1, venues: 0, provinces: 1, wishes: 3 });
    expect(provinceProgress(journal, elazig)).toEqual({ visitedPlaces: 1, tastedFoods: 1, visitedVenues: 0, wishes: 3 });
    // İstek ilerleme çubuğunu doldurmaz.
    expect(markedCount(provinceProgress(journal, elazig))).toBe(2);
  });

  it('gidilenler en yeni ziyarete göre sıralanır; ziyaret sayısı ve son puan taşınır', () => {
    expect(journalEntries(journal, source).map(({ key, latest, count, rating }) => [key, latest.date, count, rating])).toEqual([
      ['lezzet:23-harput-koftesi', '2026-07-01', 1, undefined],
      ['yer:23-harput-kalesi', '2026-06-01', 3, 2],
    ]);
  });

  it('istekler istek tarihine göre yeniden eskiye, aynı günde ada göre', () => {
    const expected = [elazig.venues[0], elazig.places.find((place) => place.id === '23-hazar-golu')]
      .map((record) => record?.name ?? '')
      .sort((a, b) => a.localeCompare(b, 'tr'));
    const entries = wishEntries(journal, source);
    expect(entries.map((entry) => entry.record.name).slice(1)).toEqual(expected);
    expect(entries[0]).toMatchObject({ key: 'yer:23-buzluk-magarasi', type: 'yer', plate: 23, wish: '2026-02-01' });
    expect(entries).toHaveLength(3);
    expect(wishEntries(EMPTY_JOURNAL, source)).toEqual([]);
  });
});

describe('mekânda tadılanlar', () => {
  it('yalnızca o mekânın seçildiği lezzetler, oradaki en yeni tarihle ve yeniden eskiye', () => {
    const [first, second, third] = elazig.foods.map((food) => food.id);
    const here = { venue: 'm' };
    const journal: Journal = {
      ...EMPTY_JOURNAL,
      entries: {
        [`lezzet:${first}`]: {
          visits: [{ date: '2026-03-01', where: here }, { date: '2026-01-01', where: here }, { date: '2026-09-01', where: { text: 'm' } }],
        },
        [`lezzet:${second}`]: { visits: [{ date: '2026-04-01', where: here }] },
        [`lezzet:${third}`]: { visits: [{ date: '2026-05-01', where: { venue: 'baska' } }] },
        'lezzet:23-kaldirilan': { visits: [{ date: '2026-05-01', where: here }] },
        'mekan:m': { visits: [{ date: '2026-05-01' }] },
      },
    };
    expect(venueTastings(journal, 'm', source).map(({ record, date }) => [record.id, date])).toEqual([
      [second, '2026-04-01'],
      [first, '2026-03-01'],
    ]);
    expect(venueTastings(journal, 'yok', source)).toEqual([]);
  });
});

describe('“kiminle” önerileri', () => {
  it('en çok 6 farklı değer, en son kullanılandan başlayarak; “Ne alınır” kayıtları katılmaz', () => {
    const journal: Journal = {
      ...EMPTY_JOURNAL,
      entries: {
        'yer:b': { visits: [{ date: '2026-05-01', with: 'B1' }, { date: '2026-05-01', with: 'B2' }, { date: '2026-01-01', with: 'eski' }] },
        'yer:a': { visits: [{ date: '2026-05-01', with: 'A' }, { date: '2026-06-01', with: 'B1' }, { date: '2026-07-01' }] },
        'mekan:c': { visits: [{ date: '2026-04-01', with: 'C' }, { date: '2026-03-01', with: 'b1' }, { date: '2025-01-01', with: 'yedinci' }] },
        'alinir:x': { visits: [{ date: '2026-08-01', with: 'alınır' }] },
        'yer:d': { wish: '2026-08-01' },
      },
    };
    expect(withSuggestions(journal)).toEqual(['B1', 'A', 'B2', 'C', 'b1', 'eski']);
    expect(withSuggestions(EMPTY_JOURNAL)).toEqual([]);
  });
});
