// Defterin kökündeki bölümlerin (geziler, listeler, kendi yerlerin, sıralamalar, kapandı notları) dosya kuralları:
// her kuralın geçen ve kalan örneği, karşılığı olmayan kimliklerin korunması, yazma sırası.
import { describe, expect, it } from 'vitest';
import { FOOD_CATEGORIES, PLACE_KINDS } from '../../data/atlas/types';
import { MAX_ROUTE_STOPS, type SavedRoute } from '../prefs/savedRoute';
import * as model from './model';
import { EMPTY_JOURNAL, parseJournalFile, serializeJournal, type Journal, type TripRoute } from './model';
import { JournalFormatError } from './parsing';

const GEZI = 'gmja3k2x1';
const LISTE = 'lmja3k9z0';
const YER = 'yer:kmja3kb12';
const MEKAN = 'mekan:kmja3kb13';

const fileWith = (root: object, entries: object = {}) => JSON.stringify({ schemaVersion: 4, ...root, entries });

function verdict(text: string): string {
  try {
    parseJournalFile(text);
  } catch (error) {
    return error instanceof JournalFormatError ? error.code : 'beklenmeyen hata';
  }
  return 'ok';
}

const trip = (fields: object) => ({ trips: { [GEZI]: { name: 'Karadeniz', ...fields } } });
const route = (fields: object) => trip({ route: { stops: ['yer:a'], ...fields } });
const list = (fields: object) => ({ lists: { [LISTE]: { name: 'Çocuklarla', color: 'teal', ...fields } } });
const place = (fields: object, key = YER) => ({ own: { [key]: { name: 'Bağ', province: 23, ...fields } } });
const visit = (value: unknown) => fileWith({}, { 'yer:a': { visits: [{ trip: value }] } });

const range = (length: number) => Array.from({ length }, (_, index) => index);
const keys = (length: number, type = 'yer') => range(length).map((index) => `${type}:${index}`);
const many = (prefix: string, length: number, value: unknown) =>
  Object.fromEntries(range(length).map((index) => [`${prefix}${String(index).padStart(6, '0')}`, value]));
const scopes = [
  ...PLACE_KINDS.map((kind) => `yer:${kind}`),
  ...FOOD_CATEGORIES.map((category) => `lezzet:${category}`),
  ...Object.keys(many('liste:l', 100, 0)),
];
const ranked = (length: number) => ({ rankings: Object.fromEntries(scopes.slice(0, length).map((scope) => [scope, ['yer:a']])) });

const cases: [title: string, accepted: [string, object][], rejected: [string, object][]][] = [
  [
    'geziler',
    [
      ['yalnızca ad', trip({})],
      ['200 gezi', { trips: many('g', 200, { name: 'A' }) }],
      ['6 ve 12 basamaklı kimlik', { trips: { g000000: { name: 'A' }, gzzzzzzzzzzzz: { name: 'B' } } }],
      ['60 karakter ad, 500 karakter not', trip({ name: 'a'.repeat(60), note: 'n'.repeat(500) })],
      ['tek gün', trip({ start: '2026-07-12', end: '2026-07-12' })],
      ['366 gün', trip({ start: '2026-01-01', end: '2027-01-01' })],
      ['yılın uçları', { trips: { [GEZI]: { name: 'A', start: '1900-01-01', end: '1900-01-02' }, gmja3k2x2: { name: 'B', start: '2100-12-30', end: '2100-12-31' } } }],
      ['ileri tarih', trip({ start: '2099-01-01', end: '2099-01-02' })],
    ],
    [
      ['null', { trips: null }],
      ['dizi', { trips: [] }],
      ['boş nesne', { trips: {} }],
      ['201 gezi', { trips: many('g', 201, { name: 'A' }) }],
      ['başka ön ek', { trips: { lmja3k2x1: { name: 'A' } } }],
      ['kısa kimlik', { trips: { g00000: { name: 'A' } } }],
      ['uzun kimlik', { trips: { g0000000000000: { name: 'A' } } }],
      ['büyük harfli kimlik', { trips: { gMJA3K2X1: { name: 'A' } } }],
      ['gezi null', { trips: { [GEZI]: null } }],
      ['gezi boş', { trips: { [GEZI]: {} } }],
      ['bilinmeyen anahtar', trip({ days: 3 })],
      ['ad boş', trip({ name: '' })],
      ['ad null', trip({ name: null })],
      ['61 karakter ad', trip({ name: 'a'.repeat(61) })],
      ['yalnızca başlangıç', trip({ start: '2026-07-12' })],
      ['yalnızca bitiş', trip({ end: '2026-07-12' })],
      ['bitiş null', trip({ start: '2026-07-12', end: null })],
      ['başlangıç boş', trip({ start: '', end: '2026-07-12' })],
      ['bitiş başlangıçtan önce', trip({ start: '2026-07-12', end: '2026-07-11' })],
      ['367 gün', trip({ start: '2026-01-01', end: '2027-01-02' })],
      ['olmayan gün', trip({ start: '2026-02-28', end: '2026-02-30' })],
      ['1899', trip({ start: '1899-12-31', end: '1900-01-01' })],
      ['2101', trip({ start: '2100-12-31', end: '2101-01-01' })],
      ['not boş', trip({ note: '' })],
      ['not null', trip({ note: null })],
      ['501 karakter not', trip({ note: 'n'.repeat(501) })],
    ],
  ],
  [
    'gezinin rotası',
    [
      ['bir durak', route({})],
      ['30 durak, başlangıç ve elle sıra', route({ stops: keys(30), start: 'first', manual: true })],
      ['yer ve mekân', route({ stops: ['mekan:a', 'yer:a'] })],
    ],
    [
      ['null', trip({ route: null })],
      ['boş nesne', trip({ route: {} })],
      ['boş durak dizisi', route({ stops: [] })],
      ['31 durak', route({ stops: keys(31) })],
      ['yinelenen durak', route({ stops: ['yer:a', 'yer:b', 'yer:a'] })],
      ['lezzet durağı', route({ stops: ['lezzet:a'] })],
      ['alınır durağı', route({ stops: ['alinir:a'] })],
      ['kimliksiz durak', route({ stops: ['yer:'] })],
      ['sayı durak', route({ stops: [1] })],
      ['start "here"', route({ start: 'here' })],
      ['start null', route({ start: null })],
      ['manual false', route({ manual: false })],
      ['bilinmeyen anahtar', route({ km: 3 })],
    ],
  ],
  [
    'listeler',
    [
      ['öğesiz', list({})],
      ['50 liste', { lists: many('l', 50, { name: 'A', color: 'navy' }) }],
      ['40 karakter ad', list({ name: 'a'.repeat(40) })],
      ['500 öğe', list({ items: keys(500) })],
      ['üç tür', list({ items: ['yer:a', 'lezzet:a', 'mekan:a'] })],
      ...model.LIST_COLORS.map((color): [string, object] => [`renk ${color}`, list({ color })]),
    ],
    [
      ['null', { lists: null }],
      ['boş nesne', { lists: {} }],
      ['51 liste', { lists: many('l', 51, { name: 'A', color: 'navy' }) }],
      ['gezi kimliği', { lists: { [GEZI]: { name: 'A', color: 'navy' } } }],
      ['ad yok', { lists: { [LISTE]: { color: 'navy' } } }],
      ['ad boş', list({ name: '' })],
      ['41 karakter ad', list({ name: 'a'.repeat(41) })],
      ['renk yok', { lists: { [LISTE]: { name: 'A' } } }],
      ['bilinmeyen renk', list({ color: 'red' })],
      ['renk null', list({ color: null })],
      ['boş öğeler', list({ items: [] })],
      ['öğeler null', list({ items: null })],
      ['501 öğe', list({ items: keys(501) })],
      ['yinelenen öğe', list({ items: ['lezzet:a', 'lezzet:a'] })],
      ['alınır öğesi', list({ items: ['alinir:a'] })],
      ['bilinmeyen anahtar', list({ note: 'n' })],
    ],
  ],
  [
    'kendi yerlerin',
    [
      ['yalnızca ad ve il', place({})],
      ['mekân', place({}, MEKAN)],
      ['500 yer', { own: many('yer:k', 500, { name: 'A', province: 1 }) }],
      ['bütün alanlar sınırda', place({ name: 'a'.repeat(80), province: 81, district: 'd'.repeat(40), kind: 'diger', note: 'n'.repeat(500) })],
      ['beş ondalık', place({ lat: 38.44512, lon: 39.3124 })],
      ['kutunun köşeleri', { own: { [YER]: { name: 'A', province: 1, lat: 35, lon: 25 }, [MEKAN]: { name: 'B', province: 1, lat: 43, lon: 46 } } }],
      ...PLACE_KINDS.map((kind): [string, object] => [`tür ${kind}`, place({ kind })]),
    ],
    [
      ['null', { own: null }],
      ['boş nesne', { own: {} }],
      ['501 yer', { own: many('yer:k', 501, { name: 'A', province: 1 }) }],
      ['lezzet anahtarı', place({}, 'lezzet:kmja3kb12')],
      ['atlas kimliği', place({}, 'yer:23-harput-kalesi')],
      ['türsüz anahtar', place({}, 'kmja3kb12')],
      ['ad boş', place({ name: '' })],
      ['81 karakter ad', place({ name: 'a'.repeat(81) })],
      ['il yok', { own: { [YER]: { name: 'A' } } }],
      ['il 0', place({ province: 0 })],
      ['il 82', place({ province: 82 })],
      ['il kesirli', place({ province: 1.5 })],
      ['il metin', place({ province: '23' })],
      ['ilçe boş', place({ district: '' })],
      ['41 karakter ilçe', place({ district: 'd'.repeat(41) })],
      ['bilinmeyen tür', place({ kind: 'otel' })],
      ['tür null', place({ kind: null })],
      ['mekânda tür', place({ kind: 'kale' }, MEKAN)],
      ['yalnızca enlem', place({ lat: 38 })],
      ['yalnızca boylam', place({ lon: 39 })],
      ['boylam null', place({ lat: 38, lon: null })],
      ['altı ondalık', place({ lat: 38.445121, lon: 39 })],
      ['enlem 34', place({ lat: 34, lon: 39 })],
      ['enlem 43,00001', place({ lat: 43.00001, lon: 39 })],
      ['boylam 24,99999', place({ lat: 38, lon: 24.99999 })],
      ['boylam 47', place({ lat: 38, lon: 47 })],
      ['enlem metin', place({ lat: '38', lon: 39 })],
      ['not boş', place({ note: '' })],
      ['501 karakter not', place({ note: 'n'.repeat(501) })],
      ['bilinmeyen anahtar', place({ closed: true })],
    ],
  ],
  [
    'sıralamalar',
    [
      ['100 sıralama', ranked(100)],
      ['1000 kayıt', { rankings: { 'yer:kale': keys(1000) } }],
      ['liste, karışık türler', { rankings: { [`liste:${LISTE}`]: ['yer:a', 'lezzet:a', 'mekan:a'] } }],
      ['“diğer” türü', { rankings: { 'yer:diger': ['yer:a'], 'lezzet:diger': ['lezzet:a'] } }],
    ],
    [
      ['null', { rankings: null }],
      ['boş nesne', { rankings: {} }],
      ['101 sıralama', ranked(101)],
      ['bilinmeyen yer türü', { rankings: { 'yer:diger-yok': ['yer:a'] } }],
      ['yer türüyle lezzet', { rankings: { 'lezzet:kale': ['lezzet:a'] } }],
      ['mekân kapsamı', { rankings: { 'mekan:kale': ['mekan:a'] } }],
      ['bozuk liste kimliği', { rankings: { 'liste:x': ['yer:a'] } }],
      ['ayraçsız kapsam', { rankings: { kale: ['yer:a'] } }],
      ['boş sıra', { rankings: { 'yer:kale': [] } }],
      ['sıra null', { rankings: { 'yer:kale': null } }],
      ['1001 kayıt', { rankings: { 'yer:kale': keys(1001) } }],
      ['yinelenen kayıt', { rankings: { 'yer:kale': ['yer:a', 'yer:a'] } }],
      ['bozuk anahtar', { rankings: { 'yer:kale': ['kale'] } }],
    ],
  ],
  [
    'kapandı notları',
    [
      ['yer ve mekân', { closed: ['mekan:a', 'yer:a'] }],
      ['500 kayıt', { closed: keys(500).sort() }],
    ],
    [
      ['null', { closed: null }],
      ['nesne', { closed: { 'yer:a': true } }],
      ['boş dizi', { closed: [] }],
      ['501 kayıt', { closed: keys(501) }],
      ['lezzet', { closed: ['lezzet:a'] }],
      ['yinelenen', { closed: ['yer:a', 'yer:a'] }],
    ],
  ],
];

describe('dosya kuralları', () => {
  for (const [title, accepted, rejected] of cases) {
    for (const [name, root] of accepted) {
      it(`${title}, geçerli: ${name}`, () => {
        const text = fileWith(root);
        expect(verdict(text)).toBe('ok');
        // Okunan defter dosyadakiyle birebir aynıdır; yazılıp okununca da.
        const { journal } = parseJournalFile(text);
        expect(journal).toStrictEqual({ schemaVersion: 4, ...root, entries: {} });
        expect(parseJournalFile(serializeJournal(journal)).journal).toStrictEqual(journal);
      });
    }
    for (const [name, root] of rejected) {
      it(`${title}, geçersiz: ${name}`, () => {
        expect(verdict(fileWith(root))).toBe('invalid-section');
      });
    }
  }

  it('ziyaretin gezi bağı: gezi kimliği ya da "none"; başka değer dosyayı geçersiz kılar', () => {
    for (const value of [GEZI, 'none', 'g000000']) {
      expect(verdict(visit(value)), value).toBe('ok');
    }
    for (const value of ['', null, 'None', 'g1', LISTE, 'x', 1, [GEZI]]) {
      expect(verdict(visit(value)), JSON.stringify(value)).toBe('invalid-section');
    }
  });

  it('sağlam bölümün yanında tek bozuk öğe bütün dosyayı geçersiz kılar', () => {
    const trips = { [GEZI]: { name: 'A' }, gmja3k2x2: { name: '' } };
    expect(verdict(fileWith({ trips }))).toBe('invalid-section');
    expect(verdict(fileWith({ ...list({}), closed: ['yer:a', 'x'] }))).toBe('invalid-section');
  });

  it('"__proto__" adlı anahtar hiçbir bölümde geçmez', () => {
    for (const root of [
      '"trips":{"__proto__":{"name":"A"}}',
      `"trips":{"${GEZI}":{"name":"A","__proto__":{}}}`,
      '"lists":{"__proto__":{"name":"A","color":"navy"}}',
      '"own":{"__proto__":{"name":"A","province":1}}',
      '"rankings":{"__proto__":["yer:a"]}',
    ]) {
      expect(verdict(`{"schemaVersion":4,${root},"entries":{}}`), root).toBe('invalid-section');
    }
  });

  it('yer ve lezzet türlerinden hiçbiri silinmedi: silinen değer, onu taşıyan eski defterleri açılmaz yapar', () => {
    // Bu diziler yalnızca büyür. Tür kaldırılacaksa önce defterin okuyucusu eski değeri tanımayı sürdürmelidir.
    // Yeni tür eklenince buraya da yazılır.
    expect(PLACE_KINDS).toEqual(
      expect.arrayContaining(
        'kale cami kilise turbe muze magara gol baraj kopru kaplica kayak tarihi-alan doga diger kule anit carsi koy park seyir'.split(' '),
      ),
    );
    expect(FOOD_CATEGORIES).toEqual(
      expect.arrayContaining('yemek corba ekmek tatli peynir meyve icecek diger sebze-bakliyat kiler bal kuruyemis et-balik'.split(' ')),
    );
  });

  it('sınırlar; gezinin rotası Rotam’la aynı alanları ve durak sınırını taşır', () => {
    const { MAX_TRIPS, MAX_TRIP_DAYS, MAX_TRIP_NAME_LENGTH, MAX_LISTS, MAX_LIST_NAME_LENGTH, MAX_LIST_ITEMS } = model;
    expect([MAX_TRIPS, MAX_TRIP_DAYS, MAX_TRIP_NAME_LENGTH, MAX_LISTS, MAX_LIST_NAME_LENGTH, MAX_LIST_ITEMS]).toEqual([
      200, 366, 60, 50, 40, 500,
    ]);
    const { MAX_OWN_PLACES, MAX_RANKINGS, MAX_RANKED, MAX_CLOSED, MAX_TRIP_STOPS } = model;
    expect([MAX_OWN_PLACES, MAX_RANKINGS, MAX_RANKED, MAX_CLOSED]).toEqual([500, 100, 1000, 500]);
    expect(MAX_TRIP_STOPS).toBe(MAX_ROUTE_STOPS);
    const saved: Required<SavedRoute> = { stops: ['yer:a'], start: 'first', manual: true };
    const tripRoute: Required<TripRoute> = saved;
    const back: Required<SavedRoute> = tripRoute;
    expect(back).toBe(saved);
  });
});

describe('karşılığı olmayan kimlikler', () => {
  it('dosyayı geçersiz kılmaz, yazınca aynen kalır', () => {
    const journal: Journal = {
      schemaVersion: 4,
      trips: { [GEZI]: { name: 'A', route: { stops: ['yer:99-yok', 'mekan:kmja3kzzz'] } } },
      lists: { [LISTE]: { name: 'B', color: 'pine', items: ['lezzet:99-yok', 'yer:kmja3kzzz'] } },
      rankings: { 'yer:kale': ['yer:99-yok', 'yer:kmja3kzzz'], 'liste:lsilinmis1': ['yer:99-yok'] },
      closed: ['mekan:99-yok', 'yer:kmja3kzzz'],
      entries: { 'yer:99-yok': { visits: [{ trip: 'gsilinmis' }] }, 'yer:kmja3kzzz': { visits: [{ date: '2026-01-01' }] } },
    };
    const text = serializeJournal(journal);
    expect(parseJournalFile(text)).toStrictEqual({ journal, sourceVersion: 4 });
    expect(serializeJournal(parseJournalFile(text).journal)).toBe(text);
  });
});

describe('dosyadaki biçim', () => {
  it('bölümler ve alanlar sabit sırada, anahtarlar sıralı; dizilerin sırası durur, kapandı sıralanır', () => {
    const shuffled: Journal = {
      entries: { 'yer:a': { visits: [{ trip: 'none', note: 'n', date: '2026-07-13' }] } },
      closed: ['yer:b', 'mekan:a'],
      rankings: { 'yer:kale': ['yer:z', 'yer:a'], 'lezzet:corba': ['lezzet:a'] },
      own: {
        [YER]: { note: 'n', lon: 39.3124, lat: 38.44512, kind: 'doga', district: 'Sivrice', province: 23, name: 'Bağ' },
        [MEKAN]: { province: 1, name: 'M' },
      },
      lists: { [LISTE]: { items: ['yer:z', 'lezzet:a'], color: 'teal', name: 'L' } },
      trips: {
        gmja3k2x2: { name: 'İkinci' },
        [GEZI]: { route: { manual: true, start: 'first', stops: ['yer:z', 'yer:a'] }, note: 'n', end: '2026-07-16', start: '2026-07-12', name: 'İlk' },
      },
      goals: { '2026': { foods: 1 } },
      stamp: { foods: 5, places: 10 },
      schemaVersion: 4,
    };
    const text = serializeJournal(shuffled);
    expect(JSON.stringify(JSON.parse(text))).toBe(
      '{"schemaVersion":4,"stamp":{"places":10,"foods":5},"goals":{"2026":{"foods":1}},' +
        '"trips":{"gmja3k2x1":{"name":"İlk","start":"2026-07-12","end":"2026-07-16","note":"n",' +
        '"route":{"stops":["yer:z","yer:a"],"start":"first","manual":true}},"gmja3k2x2":{"name":"İkinci"}},' +
        '"lists":{"lmja3k9z0":{"name":"L","color":"teal","items":["yer:z","lezzet:a"]}},' +
        '"own":{"mekan:kmja3kb13":{"name":"M","province":1},' +
        '"yer:kmja3kb12":{"name":"Bağ","province":23,"district":"Sivrice","kind":"doga","lat":38.44512,"lon":39.3124,"note":"n"}},' +
        '"rankings":{"lezzet:corba":["lezzet:a"],"yer:kale":["yer:z","yer:a"]},"closed":["mekan:a","yer:b"],' +
        '"entries":{"yer:a":{"visits":[{"date":"2026-07-13","note":"n","trip":"none"}]}}}',
    );
    expect(parseJournalFile(text).journal).toStrictEqual({ ...shuffled, closed: ['mekan:a', 'yer:b'] });
  });

  it('sırasız yazılmış kapandı listesi okunurken sıralanır', () => {
    expect(parseJournalFile(fileWith({ closed: ['yer:b', 'yer:a'] })).journal.closed).toEqual(['yer:a', 'yer:b']);
  });

  it('boş bölüm, boş öğe ve duraksız rota bellekte dursa da yazılmaz', () => {
    const empty: Journal = { ...EMPTY_JOURNAL, trips: {}, lists: {}, own: {}, rankings: { 'yer:kale': [] }, closed: [] };
    expect(serializeJournal(empty)).toBe(serializeJournal(EMPTY_JOURNAL));
    const inner: Journal = {
      ...EMPTY_JOURNAL,
      trips: { [GEZI]: { name: 'A', route: { stops: [] } } },
      lists: { [LISTE]: { name: 'B', color: 'navy', items: [] } },
    };
    expect(parseJournalFile(serializeJournal(inner)).journal).toStrictEqual({
      ...EMPTY_JOURNAL,
      trips: { [GEZI]: { name: 'A' } },
      lists: { [LISTE]: { name: 'B', color: 'navy' } },
    });
  });
});

describe('tanınmayan sürüm', () => {
  it('sürüm numarası hangi değer olursa olsun beklenmeyen hata çıkmaz', () => {
    const versions = ['{"toString": 1}', '{"toString": 1, "valueOf": 2}', '{}', '[]', '[4]', '"3"', '"4"', '3.5', '5', '-1', 'null', 'true'];
    for (const version of versions) {
      expect(verdict(`{"schemaVersion": ${version}, "entries": {}}`), version).toBe('unsupported-version');
    }
  });
});
