// Paylaşım kartının içeriği: sayılar, damgalar ve boş hâller. Sayılar uydurma örnek defterindir.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { atlasFor } from '../../data/atlas/merged';
import { EMPTY_JOURNAL, type Journal, type Visit } from '../journal/model';
import { SAMPLE_JOURNAL, SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL, deepFreeze, journalWith, recordKeys, shuffled, visitsOf } from '../journal/sampleJournal.testHelper';
import { cardContent, cardSpoken, type CardContent, type CardRequest } from './cardContent';

const contentOf = (request: CardRequest, journal: Journal) => cardContent(request, journal, atlasFor(journal), atlasByPlate);
const statsOf = (content: CardContent | null) => content?.stats.map(({ value, label }) => `${value} ${label}`).join(' · ');
const MAP = { kind: 'map' } as const;
const year = (value: number) => ({ kind: 'year', year: value }) as const;
const TRIP_ID = 'gmja3k2x9';
const TRIP = { kind: 'trip', id: TRIP_ID } as const;
const MAY = { start: '2026-05-01', end: '2026-05-10' };
const withTrip = (entries: Parameters<typeof journalWith>[0], dates: { start?: string; end?: string } = MAY): Journal =>
  journalWith(entries, { trips: { [TRIP_ID]: { name: 'Mayıs', ...dates } } });
// İlde damga için yeten kayıtlar (5 yer, 3 lezzet), hepsi aynı günde.
const stampedOn = (plate: number, visit: string | undefined | Visit): Record<string, (string | undefined | Visit)[]> =>
  Object.fromEntries([...recordKeys(plate, 'yer').slice(0, 5), ...recordKeys(plate, 'lezzet').slice(0, 3)].map((key) => [key, [visit]]));

describe('örnek defterin kartları', () => {
  it('Haritam: sayılar, damgalar ve yazılar', () => {
    const content = contentOf(MAP, SAMPLE_JOURNAL);
    expect(statsOf(content)).toBe('15 il · 65 yer · 44 lezzet · 4 mekân · 6 damga');
    expect(content).toMatchObject({
      kind: 'map',
      kicker: "81 İLİN 15'İ",
      title: 'Haritam',
      note: 'Boyalı iller: gittiklerim.',
      stamps: [23, 21, 38, 50, 53, 27],
      provinces: [6, 8, 12, 21, 23, 27, 38, 44, 47, 50, 53, 58, 61, 62, 63],
    });
  });

  it('2026: mekân yazılmaz, boyalı iller yılınkilerdir', () => {
    const content = contentOf(year(2026), SAMPLE_JOURNAL);
    expect(statsOf(content)).toBe('10 il · 8 yeni il · 37 yer · 25 lezzet · 4 damga');
    expect(content).toMatchObject({
      kicker: 'YILIM',
      title: '2026',
      note: "Boyalı iller: 2026'da gittiklerim.",
      stamps: [38, 50, 53, 27],
      provinces: [6, 8, 23, 27, 38, 44, 50, 53, 58, 61],
    });
  });

  it('Karadeniz 2026: başlık gezinin adıdır', () => {
    const content = contentOf({ kind: 'trip', id: SAMPLE_TRIP_IDS.karadeniz }, SAMPLE_TRIP_JOURNAL);
    expect(statsOf(content)).toBe('3 gün · 3 il · 11 yer · 7 lezzet');
    expect(content).toMatchObject({ kicker: 'GEZİM', title: 'Karadeniz 2026', note: 'Boyalı iller: bu gezide gittiklerim.', stamps: [53] });
    expect([...(content?.provinces ?? [])].sort((a, b) => a - b)).toEqual([8, 53, 61]);
  });

  it('görselin okunuşu bütün sayıları söyler', () => {
    const spoken = (request: CardRequest) => cardSpoken(contentOf(request, SAMPLE_TRIP_JOURNAL) as CardContent);
    expect(spoken(MAP)).toBe('Haritam kartı: 15 il, 65 yer, 44 lezzet, 4 mekân, 6 damga.');
    expect(spoken(year(2026))).toBe('2026 kartı: 10 il, 8 yeni il, 37 yer, 25 lezzet, 4 damga.');
    expect(spoken({ kind: 'trip', id: SAMPLE_TRIP_IDS.karadeniz })).toBe('Karadeniz 2026 kartı: 3 gün, 3 il, 11 yer, 7 lezzet.');
  });

  it('defteri değiştirmez; kayıtların defterdeki sırası sonucu değiştirmez', () => {
    const frozen = deepFreeze({ ...SAMPLE_TRIP_JOURNAL });
    for (const request of [MAP, year(2026), { kind: 'trip', id: SAMPLE_TRIP_IDS.karadeniz } as const]) {
      expect(contentOf(request, shuffled(frozen))).toEqual(contentOf(request, frozen));
    }
  });
});

describe('sıfır olan sayı', () => {
  it('yazılmaz; il her zaman yazılır', () => {
    const [place] = recordKeys(61, 'yer');
    const [food] = recordKeys(61, 'lezzet');
    const [venue] = recordKeys(23, 'mekan');
    expect(statsOf(contentOf(MAP, journalWith({ [place]: [undefined] })))).toBe('1 il · 1 yer');
    expect(statsOf(contentOf(MAP, journalWith({ [food]: ['2026-05-01'] })))).toBe('1 il · 1 lezzet');
    expect(statsOf(contentOf(MAP, journalWith({ [venue]: ['2026-05-01'] })))).toBe('1 il · 1 mekân');
    // Önceden gidilmiş ilde yeni il yoktur; yılda yalnızca mekân varsa il kalır.
    expect(statsOf(contentOf(year(2026), journalWith({ [place]: ['2025-05-01', '2026-05-01'] })))).toBe('1 il · 1 yer');
    expect(statsOf(contentOf(year(2026), journalWith({ [venue]: ['2025-05-01', '2026-05-01'] })))).toBe('1 il');
  });

  it('tarihsiz gezide gün yazılmaz, damga da yoktur', () => {
    const content = contentOf(TRIP, withTrip(stampedOn(53, { trip: TRIP_ID }), {}));
    expect(statsOf(content)).toBe('1 il · 5 yer · 3 lezzet');
    expect(content?.stamps).toEqual([]);
    // Ziyaretlerinin tarihi olsa da gezinin kendi tarihi yoksa damga yoktur.
    const dated = contentOf(TRIP, withTrip(stampedOn(53, { trip: TRIP_ID, date: '2026-05-02' }), {}));
    expect(statsOf(dated)).toBe('1 gün · 1 il · 5 yer · 3 lezzet');
    expect(dated?.stamps).toEqual([]);
  });
});

describe('damgalar', () => {
  it('eskiden yeniye sıralanır; tarihi bilinmeyen başta, aynı günde il adına göre', () => {
    const journal = journalWith({ ...stampedOn(61, '2026-05-02'), ...stampedOn(8, '2026-05-02'), ...stampedOn(27, '2024-01-01'), ...stampedOn(23, undefined) });
    expect(contentOf(MAP, journal)?.stamps).toEqual([23, 27, 8, 61]);
  });

  it('gezide yalnızca gezinin günlerinde ve illerinde alınanlardır', () => {
    const journal = withTrip({
      // İlk ve son gün gezinin içindedir.
      ...stampedOn(61, MAY.start),
      ...stampedOn(53, MAY.end),
      // Aralığın dışında.
      ...stampedOn(8, '2026-05-11'),
      // Aralıkta ama ziyaretleri elle gezi dışında tutulmuş: il gezide yoktur.
      ...stampedOn(27, { date: '2026-05-05', trip: 'none' }),
      // İl gezide var, damgası eski.
      ...stampedOn(38, '2025-01-01'),
      [recordKeys(38, 'yer')[6]]: ['2026-05-05'],
    });
    const content = contentOf(TRIP, journal);
    expect(content?.stamps).toEqual([61, 53]);
    expect([...(content?.provinces ?? [])].sort((a, b) => a - b)).toEqual([38, 53, 61]);
  });
});

describe('kendi yerin', () => {
  const own = (key: string, province: number, visits?: readonly (string | undefined)[]): Journal => ({
    ...journalWith(visits ? { [key]: visits } : {}, { own: { [key]: { name: 'Dedemin bağı', province } } }),
  });

  it('yalnızca o varken sayılara ve boyamaya girer, damgaya girmez', () => {
    const journal = own('yer:kmja3kb12', 42, ['2026-05-02']);
    expect(contentOf(MAP, journal)).toMatchObject({ kicker: "81 İLİN 1'İ", provinces: [42], stamps: [] });
    expect(statsOf(contentOf(MAP, journal))).toBe('1 il · 1 yer');
    expect(statsOf(contentOf(year(2026), journal))).toBe('1 il · 1 yeni il · 1 yer');
    expect(statsOf(contentOf(TRIP, { ...journal, trips: { [TRIP_ID]: { name: 'Bağ', ...MAY } } }))).toBe('1 gün · 1 il · 1 yer');
    expect(statsOf(contentOf(MAP, own('mekan:kmja3kb12', 42, [undefined])))).toBe('1 il · 1 mekân');
  });

  it('gidilmediyse kart yoktur', () => {
    expect(contentOf(MAP, own('yer:kmja3kb12', 42))).toBeNull();
  });
});

describe('kartlık kayıt yoksa null döner', () => {
  it('boş defter, yalnızca istek, kaydı olmayan yıl, ziyaretsiz ve bilinmeyen gezi', () => {
    const wished: Journal = { ...EMPTY_JOURNAL, entries: { [recordKeys(23, 'yer')[0]]: { wish: '2026-05-01' } } };
    for (const journal of [EMPTY_JOURNAL, wished]) {
      expect(contentOf(MAP, journal)).toBeNull();
      expect(contentOf(year(2026), journal)).toBeNull();
      expect(contentOf(TRIP, journal)).toBeNull();
    }
    // Tarihi bilinmeyen ziyaret hiçbir yıla sayılmaz.
    expect(contentOf(year(2026), journalWith(visitsOf(23, 'yer', [undefined])))).toBeNull();
    expect(contentOf(year(2031), SAMPLE_JOURNAL)).toBeNull();
    expect(contentOf({ kind: 'trip', id: SAMPLE_TRIP_IDS.nemrut }, SAMPLE_TRIP_JOURNAL)).toBeNull();
    expect(contentOf({ kind: 'trip', id: 'constructor' }, SAMPLE_TRIP_JOURNAL)).toBeNull();
    expect(contentOf(TRIP, withTrip({}, {}))).toBeNull();
  });
});
