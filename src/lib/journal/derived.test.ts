import { describe, expect, it } from 'vitest';
import { getAtlas } from '../../data/atlas/lookup';
import type { AtlasFile } from '../../data/atlas/types';
import { markedCount, progressPercent } from '../progress';
import { journalCounters, journalEntries, provinceProgress, visitedProvincePlates, type AtlasSource } from './derived';
import { addMark, removeMark, setMarkNote } from './compat';
import { EMPTY_JOURNAL, parseJournalFile, serializeJournal, type Journal } from './model';
import { createJournalStorage, createMemoryAdapter } from './storage';

const elazig = getAtlas(23) as AtlasFile;
const source: AtlasSource = { 23: elazig };

function journalOf(entries: [type: 'yer' | 'lezzet' | 'mekan', id: string, date: string][]): Journal {
  return entries.reduce((journal, [type, id, date]) => addMark(journal, type, id, date), EMPTY_JOURNAL);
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
    expect(provinceProgress(sample, elazig)).toEqual({ visitedPlaces: 2, tastedFoods: 1, visitedVenues: 1 });
    expect(provinceProgress(EMPTY_JOURNAL, elazig)).toEqual({ visitedPlaces: 0, tastedFoods: 0, visitedVenues: 0 });
  });

  it('çubuk: işaretli / bütün kayıtlar', () => {
    const progress = provinceProgress(sample, elazig);
    expect(markedCount(progress)).toBe(4);
    expect(progressPercent(progress, { places: 27, foods: 19, venues: 10 })).toBe(7);
    expect(progressPercent(progress, { places: 0, foods: 0, venues: 0 })).toBe(0);
    expect(progressPercent({ visitedPlaces: 27, tastedFoods: 19, visitedVenues: 10 }, { places: 27, foods: 19, venues: 10 })).toBe(100);
  });
});

describe('genel sayaçlar', () => {
  it('yer, lezzet, mekân ve en az bir işaretli kaydı olan il', () => {
    expect(journalCounters(sample, source)).toEqual({ places: 2, foods: 1, venues: 1, provinces: 1 });
    expect(journalCounters(EMPTY_JOURNAL, source)).toEqual({ places: 0, foods: 0, venues: 0, provinces: 0 });
  });

  it('yalnızca atlasta olmayan kayıtlar işaretliyse il sayılmaz', () => {
    const ghost = journalOf([['yer', '23-kaldirilan-yer', '2026-11-01']]);
    expect(journalCounters(ghost, source).provinces).toBe(0);
  });

  it('gerçek atlas kaynağıyla varsayılan çalışır', () => {
    expect(journalCounters(sample)).toEqual({ places: 2, foods: 1, venues: 1, provinces: 1 });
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
    expect(visitedProvincePlates(EMPTY_JOURNAL).size).toBe(0);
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
    const journal = addMark(sample, 'yer', '06-sahte-yer', '2026-11-03');
    expect([...visitedProvincePlates(journal, twoProvinces)].sort((a, b) => a - b)).toEqual([6, 23]);
    // Varsayılan kaynak gerçek atlastır; sahte kimlik (06-sahte-yer) gerçek atlasta yoktur, o işaret sayılmaz.
    // Ankara'ya gerçek içerik gelse de bu beklenti değişmez: il, plakadan değil işaretli kaydın kimliğinden bulunur.
    expect([...visitedProvincePlates(journal)]).toEqual([23]);
  });

  it('işaret kaldırılınca küme küçülür', () => {
    const journal = journalOf([
      ['yer', '06-sahte-yer', '2026-11-03'],
      ['yer', '23-harput-kalesi', '2026-10-01'],
    ]);
    expect(visitedProvincePlates(journal, twoProvinces).size).toBe(2);
    const fewer = removeMark(journal, 'yer', '06-sahte-yer');
    expect([...visitedProvincePlates(fewer, twoProvinces)]).toEqual([23]);
    expect(visitedProvincePlates(removeMark(fewer, 'yer', '23-harput-kalesi'), twoProvinces).size).toBe(0);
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
    const journal = addMark(sample, 'yer', '06-sahte-yer', '2026-11-03');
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
    const withNote = setMarkNote(sample, 'yer', '23-kaldirilan-yer', 'eski not');
    const memory = createMemoryAdapter();
    const storage = createJournalStorage(memory);
    await storage.save(addMark(withNote, 'yer', '23-buzluk-magarasi', '2026-12-01'));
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

  it('sayaçlara, ilerlemeye, listeye ve haritaya girmez', () => {
    expect(buyId).not.toBe('');
    expect(journalCounters(mixed, source)).toEqual(journalCounters(visited, source));
    expect(provinceProgress(mixed, elazig)).toEqual(provinceProgress(visited, elazig));
    expect(journalEntries(mixed, source)).toEqual(journalEntries(visited, source));
    const onlyThese: Journal = { ...mixed, entries: { ...mixed.entries, 'yer:23-harput-kalesi': { wish: '2026-12-01' } } };
    expect(visitedProvincePlates(onlyThese, source).size).toBe(0);
  });

  it('çok ziyaretli kayıt bir kez sayılır ve en yeni ziyaretiyle listelenir', () => {
    const journal: Journal = {
      ...EMPTY_JOURNAL,
      entries: { 'yer:23-harput-kalesi': { visits: [{ date: '2026-05-01', note: 'yeni' }, { date: '2025-05-01', note: 'eski' }] } },
    };
    expect(journalCounters(journal, source).places).toBe(1);
    expect(journalEntries(journal, source).map((entry) => entry.latest.note)).toEqual(['yeni']);
  });
});
