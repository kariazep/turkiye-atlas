// Tablo: satırlar, sütunlar, sıra ve neyin girmediği. Excel dosyası bağımsız bir okuyucuyla geri okunur; beklenen satırlar
// defterden ayrı bir yolla kurulur. Dosyanın iç yapısı xlsx.test.ts'te denenir.
import { describe, expect, it } from 'vitest';
import { RECORD_COUNT } from '../../data/atlas/atlasCount.testHelper';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { atlasFor } from '../../data/atlas/merged';
import type { AtlasVenue } from '../../data/atlas/types';
import { provinces } from '../../data/provinces';
import { dateOfDay, dayNumber } from '../journal/dates';
import { NO_TRIP, RATINGS, parseEntryKey, type Journal, type JournalRecord, type OwnPlace, type RecordList, type Trip, type Visit } from '../journal/model';
import {
  SAMPLE_JOURNAL,
  SAMPLE_TRIP_JOURNAL,
  deepFreeze,
  fullJournal,
  journalWith,
  recordKeys,
  shuffled,
} from '../journal/sampleJournal.testHelper';
import { UNKNOWN_TRIP, randomOf, slowTripOf } from '../journal/tripJournals.testHelper';
import { strings } from '../../strings';
import { journalTable, tableWorkbook, type TableOptions } from './table';
import { readWorkbook, readZip } from './xlsx.testHelper';

const ALL: TableOptions = { notes: true, companions: true };
const NONE: TableOptions = { notes: false, companions: false };
const EVERY_OPTION: TableOptions[] = [ALL, { notes: true, companions: false }, { notes: false, companions: true }, NONE];

// Türü yazılmamış mekânda alt tür boştur.
const venueKindName = ({ kind }: AtlasVenue): string => (kind === undefined ? '' : strings.venueKinds[kind]);

const HEADER = [
  'Tür',
  'Alt tür',
  'Ad',
  'İl',
  'İlçe',
  'Senin eklediğin',
  'Durum',
  'Tarih',
  'Puan',
  'Tekrar gider miyim',
  'Kiminle',
  'Nerede',
  'Gezi',
  'Listeler',
  'Not',
];

const table = (journal: Journal, options: TableOptions = ALL) => journalTable(journal, atlasFor(journal), options);

const workbook = (journal: Journal, options: TableOptions = ALL) => tableWorkbook(table(journal, options));

// Dosyanın satırları, başlık da; yazılmamış hücre boş metin olur. Tarih "YYYY-AA-GG"dir. Sütunların türü burada denetlenir:
// başlığın altında Tarih sütunu gerçek tarih, Puan sayı, ötekiler metindir.
function readRows(journal: Journal, options: TableOptions = ALL): string[][] {
  const { rows } = readWorkbook(workbook(journal, options));
  const [header, ...body] = rows.map((row) => row.map((cell) => cell?.value ?? ''));
  const wanted = header.map((name) => ({ Tarih: 'date', Puan: 'number' })[name] ?? 'text');
  const wrong = rows.slice(1).flatMap((row) => row.filter((cell, index) => cell && cell.kind !== wanted[index]));
  if (wrong.length > 0 || rows[0].some((cell) => cell?.kind !== 'text')) {
    throw new Error(`Hücre türü yanlış: ${JSON.stringify(wrong)}`);
  }
  return [header, ...body];
}

type Cells = Record<string, string>;

// Başlıktan sonraki satırlar, sütun adıyla.
function rowsOf(journal: Journal, options: TableOptions = ALL): Cells[] {
  const [header, ...rows] = readRows(journal, options);
  return rows.map((row) => Object.fromEntries(row.map((cell, index) => [header[index], cell])));
}
const column = (journal: Journal, name: string) => rowsOf(journal).map((row) => row[name]);

const ELAZIG = atlasByPlate[23];
const [KALE, KALE_2] = recordKeys(23, 'yer');
const [KOFTE] = recordKeys(23, 'lezzet');
const [VENUE] = recordKeys(23, 'mekan');
const BUY = `alinir:${ELAZIG.buys?.[0].id ?? ''}`;
const DROPPED = 'yer:23-kaldirilan-yer';
const [OWN, OWN_2, OWN_VENUE] = ['yer:kmja3kb12', 'yer:kmja3kb13', 'mekan:kmja3kb14'];
const [TRIP, OTHER_TRIP] = ['gmja3k2x1', 'gmja3k2x2'];
const DAY = '2026-07-12';
const idOf = (key: string) => key.slice(key.indexOf(':') + 1);

const withEntries = (entries: Record<string, JournalRecord>, root: Partial<Journal> = {}): Journal => ({ ...journalWith({}, root), entries });
const list = (name: string, items?: string[]): RecordList => ({ name, color: 'navy', ...(items && { items }) });

describe('sütunlar', () => {
  it('başlık on beş sütundur; kapalı anahtarın sütunu hiç yoktur', () => {
    expect(EVERY_OPTION.map((options) => readRows(SAMPLE_JOURNAL, options)[0])).toEqual([
      HEADER,
      HEADER.filter((name) => name !== 'Kiminle'),
      HEADER.filter((name) => name !== 'Not'),
      HEADER.filter((name) => name !== 'Kiminle' && name !== 'Not'),
    ]);
  });

  it('sütunun genişliği, kapalı sütun olsa da kendisinindir; en az başlığı kadardır', () => {
    const widthsOf = (options: TableOptions): Record<string, number> => {
      const { rows, widths } = readWorkbook(workbook(SAMPLE_JOURNAL, options));
      return Object.fromEntries(rows[0].map((cell, index) => [cell?.value ?? '', widths[index]]));
    };
    const every = widthsOf(ALL);
    for (const options of EVERY_OPTION) {
      const widths = widthsOf(options);
      expect(widths).toEqual(Object.fromEntries(Object.keys(widths).map((name) => [name, every[name]])));
    }
    // Başlığın yanında süzgecin oku da durur.
    expect(Object.entries(every).filter(([name, width]) => width < name.length + 3 || width > 60)).toEqual([]);
  });

  it('bütün alanları dolu ziyaretin satırı', () => {
    const visit: Visit = { date: DAY, rating: 4, with: 'Ailecek', where: { venue: idOf(VENUE) }, note: 'Güzeldi.' };
    const journal = withEntries(
      { [KOFTE]: { again: true, visits: [visit] } },
      { trips: { [TRIP]: { name: 'Karadeniz 2026', start: DAY, end: DAY } }, lists: { lmja3k9z1: list('Kebaplarım', [KOFTE]) } },
    );
    const [food] = ELAZIG.foods;
    expect(rowsOf(journal)).toEqual([
      {
        Tür: 'Lezzet',
        'Alt tür': strings.foodCategories[food.category],
        Ad: food.name,
        İl: 'Elazığ',
        İlçe: '',
        'Senin eklediğin': '',
        Durum: 'Yedim',
        Tarih: DAY,
        Puan: '4',
        'Tekrar gider miyim': 'Evet',
        Kiminle: 'Ailecek',
        Nerede: ELAZIG.venues[0].name,
        Gezi: 'Karadeniz 2026',
        Listeler: 'Kebaplarım',
        Not: 'Güzeldi.',
      },
    ]);
  });

  it('tür, alt tür, ilçe ve durum her türde kendi sözcüğüyle yazılır', () => {
    const journal = journalWith({ [KALE]: [DAY], [KOFTE]: [DAY], [VENUE]: [DAY], [BUY]: [DAY] });
    expect(rowsOf(journal).map((row) => [row['Tür'], row['Alt tür'], row.Ad, row['İl'], row['İlçe'], row.Durum])).toEqual([
      ['Yer', strings.placeKinds[ELAZIG.places[0].kind], ELAZIG.places[0].name, 'Elazığ', ELAZIG.places[0].district, 'Gittim'],
      ['Lezzet', strings.foodCategories[ELAZIG.foods[0].category], ELAZIG.foods[0].name, 'Elazığ', '', 'Yedim'],
      ['Mekân', venueKindName(ELAZIG.venues[0]), ELAZIG.venues[0].name, 'Elazığ', ELAZIG.venues[0].district, 'Gittim'],
      ['Ne alınır', '', ELAZIG.buys?.[0].name, 'Elazığ', '', 'Aldım'],
    ]);
  });

  it('mekânın alt türü türünün adıdır; türü yazılmamışsa boştur', () => {
    const kindCells = ([{ kind: 'kebap' }, { kind: undefined }] as const).map((patch) => {
      const venues = ELAZIG.venues.map((record) => ({ ...record, ...patch }));
      const { columns, rows } = journalTable(journalWith({ [VENUE]: [DAY] }), { ...atlasByPlate, 23: { ...ELAZIG, venues } }, ALL);
      return rows.map((row) => row[columns.indexOf('kind')]);
    });
    expect(kindCells).toEqual([['Kebapçı'], ['']]);
  });

  it('tekrar sorusunun yanıtı kaydın her ziyaretinde yazar; yanıt yoksa boştur', () => {
    const answers = ([true, false, undefined] as const).map((again) =>
      column(withEntries({ [KALE]: { ...(again !== undefined && { again }), visits: [{ date: DAY }, {}] } }), 'Tekrar gider miyim'),
    );
    expect(answers).toEqual([
      ['Evet', 'Evet'],
      ['Hayır', 'Hayır'],
      ['', ''],
    ]);
  });
});

describe('satırlar', () => {
  it('aynı kaydın her ziyareti ayrı satırdır; tarihsiz ziyaret ve hiç alanı olmayan ziyaret de yazılır', () => {
    const journal = journalWith({ [KALE]: ['2025-01-01', undefined, DAY] });
    expect(rowsOf(journal).map((row) => [row.Ad, row.Tarih])).toEqual([DAY, '2025-01-01', ''].map((date) => [ELAZIG.places[0].name, date]));
    expect(table(journal)).toMatchObject({ visits: 3, wishes: 0 });
  });

  it('istek ayrı satırdır: tarihi isteğin günüdür, ziyarete özgü hücreleri boştur', () => {
    const journal = withEntries({ [KALE]: { wish: '2026-05-04' }, [BUY]: { wish: '2026-05-03' } }, { lists: { lmja3k9z1: list('Yaza', [KALE]) } });
    expect(rowsOf(journal).map((row) => [row.Durum, row.Tarih, row.Puan, row['Tekrar gider miyim'], row.Kiminle, row.Nerede, row.Gezi, row.Listeler, row.Not])).toEqual([
      ['İstiyorum', '2026-05-04', '', '', '', '', '', 'Yaza', ''],
      ['İstiyorum', '2026-05-03', '', '', '', '', '', '', ''],
    ]);
    expect(table(journal)).toMatchObject({ visits: 0, wishes: 2 });
  });

  it('atlastan düşmüş kaydın adı kimliğidir, ili kimliğindeki plakadandır; plakası olmayanın ya da geçersizin ili boştur', () => {
    const keys = [DROPPED, 'lezzet:06-baska-lezzet', 'mekan:34-kapanan', 'alinir:44-eski-bakir', 'yer:kmjasil12', 'mekan:0-yok', 'mekan:82-yok', 'mekan:123-yok', 'lezzet:2023'];
    const rows = rowsOf(journalWith(Object.fromEntries(keys.map((key) => [key, [DAY]]))));
    const byName = new Map(rows.map((row) => [row.Ad, row]));
    expect(keys.map((key) => [byName.get(idOf(key))?.['İl'], byName.get(idOf(key))?.['Alt tür'], byName.get(idOf(key))?.['İlçe']])).toEqual(
      ['Elazığ', 'Ankara', 'İstanbul', 'Malatya', '', '', '', '', ''].map((name) => [name, '', '']),
    );
  });

  it('kendi yerin adı, türü ve ilçesiyle yazılır; türü yoksa "Diğer"dir; silinmişi de senin eklediğindir', () => {
    const own: Record<string, OwnPlace> = {
      [OWN]: { name: 'Dedemin bağı', province: 23, district: 'Sivrice', kind: 'doga' },
      [OWN_2]: { name: 'Köy meydanı', province: 44 },
      [OWN_VENUE]: { name: 'Köşedeki fırın', province: 23, district: 'Elâzığ Merkez' },
    };
    const rows = rowsOf(journalWith({ [OWN]: [DAY], [OWN_2]: [DAY], [OWN_VENUE]: [DAY], 'yer:kmjasil12': [DAY], [KALE]: [DAY] }, { own }));
    expect(rows.map((row) => [row.Ad, row['Alt tür'], row['İl'], row['İlçe'], row['Senin eklediğin']])).toEqual([
      ['Dedemin bağı', 'Doğa', 'Elazığ', 'Sivrice', 'Evet'],
      [ELAZIG.places[0].name, strings.placeKinds[ELAZIG.places[0].kind], 'Elazığ', ELAZIG.places[0].district, ''],
      ['kmjasil12', '', '', '', 'Evet'],
      ['Köy meydanı', 'Diğer', 'Malatya', '', 'Evet'],
      ['Köşedeki fırın', '', 'Elazığ', 'Merkez', 'Evet'],
    ]);
  });

  it('“Nerede” mekânın adı ya da yazılan metindir; mekân atlastan düştüyse kimliğidir', () => {
    const visits: Visit[] = [
      { date: '2026-01-04', where: { venue: idOf(VENUE) } },
      { date: '2026-01-03', where: { text: 'Annemin mutfağı' } },
      { date: '2026-01-02', where: { venue: idOf(OWN_VENUE) } },
      { date: '2026-01-01', where: { venue: '23-kapanan-lokanta' } },
    ];
    const own = { [OWN_VENUE]: { name: 'Köşedeki fırın', province: 23 } };
    expect(column(withEntries({ [KOFTE]: { visits } }, { own }), 'Nerede')).toEqual([ELAZIG.venues[0].name, 'Annemin mutfağı', 'Köşedeki fırın', '23-kapanan-lokanta']);
  });

  it('gezi sütunu gezi sayfasının kuralını izler: elle bağ, gezi dışı, silinmiş bağ, tarih', () => {
    const trips = {
      [TRIP]: { name: 'Karadeniz', start: '2026-07-10', end: '2026-07-16' },
      [OTHER_TRIP]: { name: 'Yolda' },
    };
    const visits: Visit[] = [
      { date: '2026-07-14' },
      { date: '2026-07-13', trip: OTHER_TRIP },
      { date: '2026-07-12', trip: NO_TRIP },
      { date: '2026-07-11', trip: UNKNOWN_TRIP },
      { date: '2026-07-01', trip: UNKNOWN_TRIP },
      { trip: TRIP },
      {},
    ];
    const journal = withEntries({ [KALE]: { visits }, [BUY]: { visits: [{ date: '2026-07-15' }] } }, { trips });
    expect(column(journal, 'Gezi')).toEqual(['Karadeniz', 'Karadeniz', 'Yolda', '', 'Karadeniz', '', 'Karadeniz', '']);
    expect(column(SAMPLE_TRIP_JOURNAL, 'Gezi').filter((name) => name === 'Karadeniz 2026')).toHaveLength(18);
  });

  it('listeler sütunu Listelerim sırasındadır; hazır listeler ve boş listeler yazılmaz', () => {
    const lists = {
      lmja3k9z2: list('Üçüncü', [KALE]),
      lmja3k9z10: list('Dördüncü', [KALE, KALE_2]),
      lmja3k9z1: list('İkinci', [KALE_2, KALE]),
      lmja3k9z0: list('Boş'),
    };
    const journal = withEntries({ [KALE]: { again: true, visits: [{ date: DAY }] }, [KALE_2]: { wish: DAY }, [KOFTE]: { visits: [{}] } }, { lists });
    expect(column(journal, 'Listeler')).toEqual(['İkinci, Üçüncü, Dördüncü', '', 'İkinci, Dördüncü']);
  });

  it('tuhaf defterde hiçbir hücreye "undefined", "null" ya da "NaN" yazılmaz', () => {
    const journal = withEntries({
      [KOFTE]: { visits: [{ where: { venue: 'yok' }, trip: UNKNOWN_TRIP }, {}] },
      [BUY]: { visits: [{}] },
      'alinir:yok': { wish: DAY },
      'yer:kmjasil12': { visits: [{ date: DAY, trip: NO_TRIP }] },
      'yer:constructor': { visits: [{ trip: 'constructor' }] },
      [DROPPED]: { visits: [{}] },
    });
    for (const options of EVERY_OPTION) {
      expect(readWorkbook(workbook(journal, options)).raw).not.toMatch(/undefined|null|NaN|\[object/);
    }
    expect(rowsOf(journal)).toHaveLength(7);
  });
});

describe('sıra', () => {
  it('tarihliler yeniden eskiye, sonra tarihsizler, sonra istekler yeniden eskiye', () => {
    const journal = withEntries({
      [KALE]: { visits: [{ date: '2025-03-01' }, {}, { date: '2026-03-01' }] },
      [KOFTE]: { wish: '2024-01-01' },
      [KALE_2]: { wish: '2026-11-11' },
      [VENUE]: { visits: [{ date: '2025-06-01' }] },
    });
    expect(rowsOf(journal).map((row) => [row.Durum, row.Tarih])).toEqual([
      ['Gittim', '2026-03-01'],
      ['Gittim', '2025-06-01'],
      ['Gittim', '2025-03-01'],
      ['Gittim', ''],
      ['İstiyorum', '2026-11-11'],
      ['İstiyorum', '2024-01-01'],
    ]);
  });

  // Aynı güne düşen dört tür, düşmüş kayıtlar, yalnızca büyük harfi farklı adlar ve aynı günün iki ziyareti.
  const own = { [OWN]: { name: 'pınar', province: 23 }, [OWN_2]: { name: 'PINAR', province: 44 }, [OWN_VENUE]: { name: 'Çınaraltı', province: 23 } };
  const sameDay = {
    [BUY]: 2,
    'alinir:23-eski-bakir': 1,
    [OWN_VENUE]: 1,
    [VENUE]: 1,
    'mekan:34-kapanan': 1,
    [KOFTE]: 1,
    'lezzet:06-baska-lezzet': 1,
    [OWN_2]: 1,
    [OWN]: 1,
    [DROPPED]: 1,
    [KALE]: 2,
  };
  const ordered = [
    ['Yer', '23-kaldirilan-yer', '1'],
    ['Yer', ELAZIG.places[0].name, '1'],
    ['Yer', ELAZIG.places[0].name, '2'],
    ['Yer', 'pınar', '1'],
    ['Yer', 'PINAR', '1'],
    ['Lezzet', '06-baska-lezzet', '1'],
    ['Lezzet', ELAZIG.foods[0].name, '1'],
    ['Mekân', '34-kapanan', '1'],
    ...[ELAZIG.venues[0].name, 'Çınaraltı'].sort((a, b) => a.localeCompare(b, 'tr')).map((name) => ['Mekân', name, '1']),
    ['Ne alınır', '23-eski-bakir', '1'],
    ['Ne alınır', ELAZIG.buys?.[0].name, '1'],
    ['Ne alınır', ELAZIG.buys?.[0].name, '2'],
  ];

  it.each([
    ['tarihli', { date: DAY }],
    ['tarihsiz', {}],
  ])('eşitlikte tür, ad, anahtar ve ziyaretin defterdeki sırası: %s', (_name, day) => {
    const visits = Object.entries(sameDay).map(([key, count]) => [key, Array.from({ length: count }, (_, index) => ({ ...day, note: String(index + 1) }))]);
    const journal = journalWith(Object.fromEntries(visits) as Record<string, Visit[]>, { own });
    const seen = (from: Journal) => rowsOf(from).map((row) => [row['Tür'], row.Ad, row.Not]);
    expect(seen(journal)).toEqual(ordered);
    expect(seen(shuffled(journal))).toEqual(ordered);
    expect(seen({ ...journal, entries: Object.fromEntries(Object.entries(journal.entries).reverse()) })).toEqual(ordered);
  });

  it('istekler de aynı eşitlik kuralını izler', () => {
    const wishes = withEntries(Object.fromEntries(Object.keys(sameDay).map((key) => [key, { wish: DAY }])), { own });
    expect(rowsOf(wishes).map((row) => [row['Tür'], row.Ad])).toEqual(ordered.filter(([, , index]) => index === '1').map(([type, name]) => [type, name]));
  });

  it('defterin anahtar sırası ve ayrı günlerin ziyaret sırası dosyayı değiştirmez', () => {
    expect(workbook(shuffled(SAMPLE_TRIP_JOURNAL))).toEqual(workbook(SAMPLE_TRIP_JOURNAL));
    const dates = ['2026-01-01', '2026-01-02', undefined, '2025-12-31'];
    expect(workbook(journalWith({ [KALE]: [...dates].reverse() }))).toEqual(workbook(journalWith({ [KALE]: dates })));
  });
});

describe('hücrelerin metni', () => {
  // Defterin yazılabilen bütün metin alanları aynı metinle dolu; dosyadan geri okunan değerleri.
  const everywhere = (text: string): string[] => {
    const journal = withEntries(
      { [KOFTE]: { visits: [{ date: DAY, with: text, where: { text }, note: text }] }, [OWN]: { visits: [{}] } },
      { trips: { [TRIP]: { name: text, start: DAY, end: DAY } }, lists: { lmja3k9z1: list(text, [KOFTE]) }, own: { [OWN]: { name: text, province: 23, district: text } } },
    );
    const [food, place] = rowsOf(journal);
    return [food.Kiminle, food.Nerede, food.Gezi, food.Listeler, food.Not, place.Ad, place['İlçe']];
  };

  it('tırnak, noktalı virgül, satır sonu, sekme, emoji ve Türkçe harf okuyucudan aynen geçer', () => {
    for (const text of [
      'a;b',
      '"tırnaklı"',
      '"',
      '""',
      ';";\n"',
      'ilk satır\nikinci satır\n\ndördüncü',
      'sekme\tarada',
      'ığüşöç İĞÜŞÖÇ âîû 🏔️👨‍👩‍👧 “kıvrık” — son ',
      '  baştaki boşluk',
      "Elazığ'da, 5 km; %20'si",
      '<b>&amp;</b>',
    ]) {
      expect(everywhere(text), JSON.stringify(text)).toEqual(Array(7).fill(text));
    }
    expect(everywhere('CR\r\nLF')).toEqual(Array(7).fill('CR\nLF'));
  });

  it('formüle benzeyen metin olduğu gibi metindir; başına hiçbir şey konmaz', () => {
    for (const text of ['=1+1', '=HYPERLINK("http://x";"y")', '+90', '-', '@biri', '\tsekme', '12', '12.07.2026']) {
      expect(everywhere(text), JSON.stringify(text)).toEqual(Array(7).fill(text));
    }
    expect(column(journalWith({ 'yer:=1+1': [DAY] }), 'Ad')).toEqual(['=1+1']);
  });

  it('tarih gerçek tarih, puan sayıdır; 01.03.1900’den önceki tarih metin olarak yazılır', () => {
    const kinds = (visit: Visit) => {
      const { rows } = readWorkbook(workbook(withEntries({ [KALE]: { visits: [visit] } })));
      return [7, 8].map((index) => rows[1][index] && [rows[1][index].kind, rows[1][index].value]);
    };
    expect(kinds({ date: DAY, rating: 5 })).toEqual([['date', DAY], ['number', '5']]);
    expect(kinds({ date: '1899-05-04' })).toEqual([['text', '04.05.1899'], undefined]);
    expect(kinds({})).toEqual([undefined, undefined]);
  });

  it('boş defterin dosyası yalnızca başlıktır; örnek defterinki başlık ve 113 satırdır', () => {
    expect(readRows(journalWith({}))).toEqual([HEADER]);
    expect(readRows(SAMPLE_JOURNAL)).toHaveLength(1 + 113);
  });

  it('sayfanın adı Excel’in kurallarına uyar', () => {
    const { sheetName } = readWorkbook(workbook(SAMPLE_JOURNAL));
    expect(sheetName).toBe('Defterim');
    expect(sheetName).toMatch(/^(?!')[^[\]:*?/\\]{1,31}(?<!')$/);
  });
});

describe('ne girer, ne girmez', () => {
  const [NOTE, WITH, OWN_NOTE, TRIP_NOTE] = ['İŞARET-NOT', 'İŞARET-KİM', 'İŞARET-KENDİ-NOTU', 'İŞARET-GEZİ-NOTU'];
  const visit = { date: DAY, with: WITH, note: NOTE };
  const journal = withEntries(
    { [OWN]: { visits: [visit] }, [OWN_VENUE]: { wish: DAY }, [KALE]: { visits: [visit, { with: WITH }] }, [BUY]: { visits: [visit] }, [DROPPED]: { visits: [visit] } },
    {
      own: {
        [OWN]: { name: 'Bağ', province: 23, district: 'Sivrice', kind: 'doga', lat: 38.44512, lon: 39.31247, note: OWN_NOTE },
        [OWN_VENUE]: { name: 'Fırın', province: 23, lat: 38.67891, lon: 39.22222, note: OWN_NOTE },
      },
      trips: { [TRIP]: { name: 'Yaz', start: DAY, end: DAY, note: TRIP_NOTE, route: { stops: [OWN, KALE] } } },
      closed: [KALE, OWN],
      rankings: { 'yer:doga': [OWN] },
    },
  );

  it('kapalı anahtarın metni dosyanın hiçbir yerinde geçmez', () => {
    const cellCount = (options: TableOptions, text: string) => readRows(journal, options).flat().filter((cell) => cell.includes(text)).length;
    expect(EVERY_OPTION.map((options) => [NOTE, WITH].map((text) => cellCount(options, text)))).toEqual([
      [4, 5],
      [4, 0],
      [0, 5],
      [0, 0],
    ]);
    // Dosya sıkıştırılmaz: baytların bütününde aranabilir.
    const isWritten = (options: TableOptions, text: string) => new TextDecoder().decode(workbook(journal, options)).includes(text);
    expect(EVERY_OPTION.map((options) => [NOTE, WITH].map((text) => isWritten(options, text)))).toEqual(EVERY_OPTION.map(({ notes, companions }) => [notes, companions]));
  });

  it('kendi yerinin noktası ve notu, gezinin notu ve atlasın noktası hiçbir hâlde yazılmaz', () => {
    const { lat, lon } = ELAZIG.places[0];
    const numbers = [38.44512, 39.31247, 38.67891, 39.22222, lat, lon].map(String);
    const hidden = [OWN_NOTE, TRIP_NOTE, ...numbers, ...numbers.map((number) => number.replace('.', ','))];
    for (const options of EVERY_OPTION) {
      const text = new TextDecoder().decode(workbook(journal, options));
      expect(hidden.filter((value) => text.includes(value))).toEqual([]);
      // Hücrelerde ondalıklı hiçbir sayı yok.
      expect(readRows(journal, options).flat().filter((cell) => /\d[.,]\d/.test(cell))).toEqual([]);
    }
  });

  it('dışa verme defteri değiştirmez', () => {
    const before = JSON.stringify(journal);
    workbook(deepFreeze(structuredClone(journal)));
    workbook(journal);
    expect(JSON.stringify(journal)).toBe(before);
  });
});

describe('özet sayıları', () => {
  it('not ve “kiminle” sayısı dolu hücre sayısıdır, anahtarlardan bağımsızdır', () => {
    const journal = withEntries({
      [KALE]: { visits: [{ note: 'a', with: 'b' }, { with: 'b' }, {}] },
      [DROPPED]: { visits: [{ date: DAY, note: 'c' }] },
      [BUY]: { visits: [{ with: 'd' }] },
      [KOFTE]: { wish: DAY },
    });
    const rows = rowsOf(journal);
    const filled = (name: string) => rows.filter((row) => row[name] !== '').length;
    for (const options of EVERY_OPTION) {
      expect(table(journal, options)).toMatchObject({ visits: 5, wishes: 1, noteCount: 2, companionCount: 3 });
    }
    expect([filled('Not'), filled('Kiminle')]).toEqual([2, 3]);
    expect(rows.filter((row) => row.Durum === 'İstiyorum')).toHaveLength(1);
  });

  it('örnek defterde 113 ziyaret vardır; istek, not ve “kiminle” yoktur', () => {
    expect(table(SAMPLE_JOURNAL)).toMatchObject({ visits: 113, wishes: 0, noteCount: 0, companionCount: 0, hasNamedText: false });
    expect(table(journalWith({}))).toMatchObject({ visits: 0, wishes: 0, noteCount: 0, companionCount: 0, hasNamedText: false });
  });

  it('gezi adı, liste adı ya da “Nerede” bir satıra girdiyse söyler; girmiyorsa söylemez', () => {
    const trips = { [TRIP]: { name: 'Yaz', start: DAY, end: DAY } };
    const lists = { lmja3k9z1: list('Yaza', [KALE]) };
    const says = (tested: Journal) => EVERY_OPTION.map((options) => table(tested, options).hasNamedText);
    const yes: Journal[] = [
      journalWith({ [KALE]: [DAY] }, { trips }),
      withEntries({ [KALE]: { wish: DAY } }, { lists }),
      journalWith({ [KOFTE]: [{ where: { text: 'Evde' } }] }),
      journalWith({ [KOFTE]: [{ where: { venue: idOf(VENUE) } }] }),
    ];
    const no: Journal[] = [journalWith({ [KALE]: ['2025-01-01'] }, { trips }), journalWith({ [KALE_2]: [DAY] }, { lists }), journalWith({}, { trips, lists })];
    expect(yes.map(says)).toEqual(yes.map(() => [true, true, true, true]));
    expect(no.map(says)).toEqual(no.map(() => [false, false, false, false]));
  });
});

// Atlasın kayıtları, dizini kullanmadan: anahtar → [alt tür, ad, il, ilçe].
const ATLAS_CELLS = new Map(
  Object.values(atlasByPlate).flatMap(({ province, places, foods, venues, buys = [] }): [string, string[]][] => {
    const name = provinces.find(({ plate }) => plate === province)?.name ?? '';
    return [
      ...places.map((record): [string, string[]] => [`yer:${record.id}`, [strings.placeKinds[record.kind], record.name, name, record.district]]),
      ...foods.map((record): [string, string[]] => [`lezzet:${record.id}`, [strings.foodCategories[record.category], record.name, name, '']]),
      ...venues.map((record): [string, string[]] => [`mekan:${record.id}`, [venueKindName(record), record.name, name, record.district]]),
      ...buys.map((record): [string, string[]] => [`alinir:${record.id}`, ['', record.name, name, '']]),
    ];
  }),
);
const DROPPED_CELLS: Record<string, string[]> = {
  [DROPPED]: ['', '23-kaldirilan-yer', 'Elazığ', ''],
  'lezzet:6-yok': ['', '6-yok', 'Ankara', ''],
  'mekan:kmjasil12': ['', 'kmjasil12', '', ''],
  'alinir:61-yok': ['', '61-yok', 'Trabzon', ''],
};
const TYPE_NAMES: Record<string, [name: string, status: string]> = {
  yer: ['Yer', 'Gittim'],
  lezzet: ['Lezzet', 'Yedim'],
  mekan: ['Mekân', 'Gittim'],
  alinir: ['Ne alınır', 'Aldım'],
};
const POOL = [
  ...[6, 23, 61].flatMap((plate) => (['yer', 'lezzet', 'mekan'] as const).flatMap((type) => recordKeys(plate, type).slice(0, 3))),
  BUY,
  ...Object.keys(DROPPED_CELLS),
];
const TEXTS = ['Ailecek', '=1+1', 'a;"b"\nc', '-', '\tsekme', '@biri', '+90', 'şöyle 🏔️ böyle', '"', 'x\r\ny'];
const collator = new Intl.Collator('tr-TR', { sensitivity: 'base' });

function randomJournal(random: () => number): Journal {
  const int = (limit: number) => Math.floor(random() * limit);
  const pick = <T,>(items: readonly T[]): T => items[int(items.length)];
  const some = <T,>(share: number, make: () => T): T | undefined => (random() < share ? make() : undefined);
  const day = () => dateOfDay(dayNumber('2026-06-28') + int(8));
  const own = Object.fromEntries(
    ['yer:kmja3kb12', 'mekan:kmja3kb13', 'yer:kmja3kb14'].filter(() => random() < 0.6).map((key): [string, OwnPlace] => [key, { name: pick(TEXTS), province: 1 + int(81), ...(random() < 0.5 && { district: pick(TEXTS) }) }]),
  );
  const keys = [...POOL, ...Object.keys(own)].sort(() => random() - 0.5);
  const trips = Object.fromEntries(
    [TRIP, OTHER_TRIP, 'gmja3k2x3'].filter(() => random() < 0.5).map((id): [string, Trip] => {
      const start = day();
      return [id, { name: pick(TEXTS), ...(random() < 0.8 && { start, end: dateOfDay(dayNumber(start) + int(4)) }) }];
    }),
  );
  const lists = Object.fromEntries(
    ['lmja3k9z2', 'lmja3k9z1', 'lmja3k9z10'].filter(() => random() < 0.6).map((id) => [id, list(pick(TEXTS), keys.filter((key) => !key.startsWith('alinir:') && random() < 0.3))]),
  );
  const visit = (type: string | undefined): Visit =>
    JSON.parse(
      JSON.stringify({
        date: some(0.8, day),
        rating: some(0.5, () => pick(RATINGS)),
        with: some(0.4, () => pick(TEXTS)),
        where: type === 'lezzet' ? some(0.6, () => pick([{ text: pick(TEXTS) }, { venue: idOf(pick(recordKeys(23, 'mekan'))) }, { venue: '23-yok' }])) : undefined,
        note: some(0.4, () => pick(TEXTS)),
        trip: some(0.3, () => pick([TRIP, OTHER_TRIP, NO_TRIP, UNKNOWN_TRIP])),
      }),
    ) as Visit;
  const entries = keys.filter(() => random() < 0.6).map((key): [string, JournalRecord] => {
    if (random() < 0.3) {
      return [key, { wish: day() }];
    }
    return [key, { ...(random() < 0.4 && { again: random() < 0.5 }), visits: Array.from({ length: 1 + int(3) }, () => visit(parseEntryKey(key)?.type)) }];
  });
  return withEntries(Object.fromEntries(entries), { own, trips, lists });
}

// Beklenen satırlar: her hücre defterden elle kurulur, sıra ikili karşılaştırmayla bulunur.
function expectedRows(journal: Journal): string[][] {
  const { own = {}, trips = {}, lists = {} } = journal;
  const plain = (text: string) => text.replaceAll('\r\n', '\n');
  const rows = Object.entries(journal.entries).flatMap(([key, { wish, again, visits = [] }]) => {
    const [type] = key.split(':');
    const mine = own[key];
    const base = mine
      ? [type === 'yer' ? 'Diğer' : '', mine.name, provinces.find(({ plate }) => plate === mine.province)?.name ?? '', mine.district ?? '']
      : (ATLAS_CELLS.get(key) ?? DROPPED_CELLS[key]);
    const names = ['lmja3k9z1', 'lmja3k9z2', 'lmja3k9z10'].filter((id) => lists[id]?.items?.includes(key)).map((id) => lists[id].name);
    const front = [TYPE_NAMES[type][0], ...base, mine || key === 'mekan:kmjasil12' ? 'Evet' : ''];
    const at = { type: Object.keys(TYPE_NAMES).indexOf(type), name: base[1], key };
    const wished = wish === undefined ? [] : [{ ...at, group: 2, date: wish, index: 0, cells: [...front, 'İstiyorum', wish, '', '', '', '', '', names.join(', '), ''] }];
    return [
      ...wished,
      ...visits.map((visit, index) => {
        const { where } = visit;
        const place = where === undefined ? '' : 'text' in where ? where.text : (ATLAS_CELLS.get(`mekan:${where.venue}`)?.[1] ?? where.venue);
        const trip = slowTripOf(journal, visit);
        const answer = again === undefined ? '' : again ? 'Evet' : 'Hayır';
        return {
          ...at,
          group: visit.date === undefined ? 1 : 0,
          date: visit.date ?? '',
          index,
          cells: [...front, TYPE_NAMES[type][1], visit.date ?? '', String(visit.rating ?? ''), answer, visit.with ?? '', place, trip === undefined ? '' : trips[trip].name, names.join(', '), visit.note ?? ''],
        };
      }),
    ];
  });
  type Row = (typeof rows)[number];
  const before = (a: Row, b: Row): boolean => {
    const byName = collator.compare(a.name, b.name);
    if (a.group !== b.group) return a.group < b.group;
    if (a.date !== b.date) return a.date > b.date;
    if (a.type !== b.type) return a.type < b.type;
    if (byName !== 0) return byName < 0;
    return a.key === b.key ? a.index < b.index : a.key < b.key;
  };
  // Satırın yeri, ondan önce gelen satırların sayısıdır.
  const placed: string[][] = [];
  for (const row of rows) {
    placed[rows.filter((other) => before(other, row)).length] = row.cells.map(plain);
  }
  return placed;
}

it('rastgele 200 defterde dosya geri okununca satırlar, sıraları ve sayıları defterdekidir', () => {
  const random = randomOf(17);
  let seen = 0;
  for (let time = 0; time < 200; time += 1) {
    const journal = randomJournal(random);
    const expected = expectedRows(journal);
    const result = table(journal);
    const [header, ...rows] = readRows(journal);
    expect(header).toEqual(HEADER);
    expect(rows, `${time}. defter`).toEqual(expected);
    const records = Object.values(journal.entries);
    const visits = records.flatMap((record) => record.visits ?? []);
    expect(result).toMatchObject({
      visits: visits.length,
      wishes: records.length - records.filter((record) => record.visits).length,
      noteCount: visits.filter(({ note }) => note !== undefined).length,
      companionCount: visits.filter((visit) => visit.with !== undefined).length,
      hasNamedText: expected.some((row) => row.slice(11, 14).some((cell) => cell !== '')),
    });
    seen += rows.length;
  }
  expect(seen).toBeGreaterThan(4000);
});

it('bütün atlası gidilmiş, 50 dolu listeli ve 200 gezili defterde tablo 100 ms’nin, Excel dosyası 300 ms’nin altındadır', () => {
  const keys = Object.keys(fullJournal(() => [DAY]).entries);
  const lists = Object.fromEntries(Array.from({ length: 50 }, (_, index) => [`lmja3k${100 + index}`, list(`Liste ${index}`, keys.slice(index * 30, index * 30 + 500))]));
  const trips = Object.fromEntries(Array.from({ length: 200 }, (_, index) => [`gmja3k${100 + index}`, { name: `Gezi ${index}`, start: DAY, end: dateOfDay(dayNumber(DAY) + index) }]));
  // Notlar ayrıdır: ortak metinler onları birleştiremez.
  const journal = fullJournal((index) => [{ date: DAY, rating: 5, with: 'Ailecek', note: `${index} ${'x'.repeat(60)}` }], { lists, trips });
  const run = () => {
    const start = performance.now();
    // Yeni nesne: gezi ve defter önbellekleri her ölçümde boştur.
    const result = table({ ...journal, trips: { ...trips } });
    const middle = performance.now();
    const bytes = tableWorkbook(result);
    const times = [middle - start, performance.now() - middle];
    expect(result.visits).toBe(RECORD_COUNT);
    expect(readZip(bytes)).toHaveLength(7);
    return times;
  };
  // En iyisi: makine o an yüklüyse tek ölçüm yanıltırdı.
  const runs = Array.from({ length: 5 }, run);
  expect(Math.min(...runs.map(([rows]) => rows))).toBeLessThan(100);
  expect(Math.min(...runs.map(([, file]) => file))).toBeLessThan(300);
});
