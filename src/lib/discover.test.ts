// Günün kaydı, "Bu ay" ve "Şansıma": adaylar, tarih özetinden seçim, ayın kayıtları, rastgele gidilmemiş kayıt.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index';
import type { AtlasFiles, AtlasFile, AtlasFood, AtlasPlace, AtlasVenue, ProvinceRecords } from '../data/atlas/types';
import {
  countOfMonth,
  discoverCandidates,
  randomUnvisited,
  recordOfTheDay,
  recordsOfMonth,
  type DiscoverRecord,
} from './discover';
import { EMPTY_JOURNAL, addVisit, setWish, todayIso, type Journal } from './journal/model';
import { fnv1a } from './prefs/prefs';
import { allHits } from './search';
import { searchAtlas } from './searchCore';
import { DEFAULT_ATLAS_FILTERS, matchesFilters } from './searchFilters';
import { strings } from '../strings';

// Elazığ'ın gerçek verisine bağlı beklentiler; kaynak yalnızca Elazığ dosyasıdır, öteki illere ay yazılınca değişmez.
const ELAZIG_ONLY: AtlasFiles = { 23: atlasByPlate[23] };
const REAL = {
  december: ['Hazarbaba Kayak Merkezi'],
  julyCount: 6,
  julyFirst: ['Buzluk Mağarası', 'Hazar Gölü', 'Elazığ Vişnesi'],
};
const TODAY = '2026-12-22';

const base = { sources: ['Örnek'], verifiedOn: TODAY };
const place = (id: string, patch: Partial<AtlasPlace> = {}): AtlasPlace => ({
  ...base,
  id,
  name: id,
  district: 'Merkez',
  kind: 'kale',
  lat: 38,
  lon: 39,
  why: 'Neden',
  ...patch,
});
const food = (id: string, patch: Partial<AtlasFood> = {}): AtlasFood => ({
  ...base,
  id,
  name: id,
  category: 'yemek',
  registered: false,
  registrationType: null,
  description: 'Tarif',
  ...patch,
});
const venue = (id: string): AtlasVenue => ({
  ...base,
  id,
  name: id,
  district: 'Merkez',
  address: 'Adres',
  lat: null,
  lon: null,
  foods: [],
  why: 'Neden',
});
const atlas = (province: number, patch: Partial<AtlasFile> = {}): AtlasFile => ({
  schemaVersion: 2,
  province,
  updatedOn: TODAY,
  contentLevel: 1,
  places: [],
  foods: [],
  venues: [],
  ...patch,
});

// Örnek veride durum yazılı kayıt, mekân ve "Ne alınır" da vardır.
const sample = (): AtlasFiles => ({
  1: atlas(1, { places: [place('01-b'), place('01-a')], foods: [food('01-c')] }),
  10: atlas(10, {
    places: [place('10-kapali', { status: 'kapandi' }), place('10-z')],
    foods: [food('10-gecici', { status: 'gecici-kapali' }), food('10-a')],
    venues: [venue('10-mekan')],
    buys: [{ ...base, id: '10-alinir', name: 'Bakır', kind: 'el-sanati', description: 'Tepsi' }],
  }),
});
const SAMPLE_IDS = ['01-a', '01-b', '01-c', '10-z', '10-a'];
// Hepsi durumu yazılı ya da mekân: aday yok.
const NONE: AtlasFiles = { 1: atlas(1, { places: [place('01-a', { status: 'kapandi' })], venues: [venue('01-m')] }) };

const ids = (records: readonly DiscoverRecord[]) => records.map(({ record }) => record.id);
const names = (records: readonly DiscoverRecord[]) => records.map(({ record }) => record.name);
const visitAll = (records: readonly DiscoverRecord[]): Journal =>
  records.reduce((journal, { type, record }) => addVisit(journal, type, record.id, TODAY), EMPTY_JOURNAL);
// 1 Aralık 2026'dan başlayarak ardışık günler.
const days = (count: number) => Array.from({ length: count }, (_, index) => todayIso(new Date(2026, 11, 1 + index, 12)));

// Yazma denemesi hata versin.
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

describe('adaylar', () => {
  it('durumu yazılmamış yer ve lezzetlerdir; mekân ve "Ne alınır" girmez; sıra plaka, tür, kimlik', () => {
    const candidates = discoverCandidates(sample());
    expect(ids(candidates)).toEqual(SAMPLE_IDS);
    expect(candidates.map(({ type, plate }) => [type, plate])).toEqual([
      ['yer', 1],
      ['yer', 1],
      ['lezzet', 1],
      ['yer', 10],
      ['lezzet', 10],
    ]);
  });

  it('sıra girdinin sırasından bağımsızdır', () => {
    const { 1: first, 10: second } = sample();
    const flip = (file: ProvinceRecords): ProvinceRecords => ({
      ...file,
      places: [...file.places].reverse(),
      foods: [...file.foods].reverse(),
    });
    // Metin anahtarlar ekleme sırasıyla gezilir: iller de ters sırada gelir.
    const shuffled = { b: flip(second), a: flip(first) } as unknown as AtlasFiles;
    expect(ids(discoverCandidates(shuffled))).toEqual(SAMPLE_IDS);
  });

  it('gerçek veride bütün illerin durumu yazılmamış yer ve lezzetleridir', () => {
    const open = Object.values(atlasByPlate).flatMap(({ places, foods }) => [...places, ...foods].filter(({ status }) => !status));
    const candidates = discoverCandidates(atlasByPlate);
    expect(candidates).toHaveLength(open.length);
    expect(new Set(candidates.map(({ plate }) => plate)).size).toBe(81);
  });

  it('aynı atlas için bir kez kurulur', () => {
    const source = sample();
    expect(discoverCandidates(source)).toBe(discoverCandidates(source));
    expect(discoverCandidates(atlasByPlate)).toBe(discoverCandidates(atlasByPlate));
  });
});

describe('günün kaydı', () => {
  it('tarih özetinin aday sayısına bölümünden kalandaki adaydır; aynı gün ve atlasla hep aynıdır', () => {
    const candidates = discoverCandidates(atlasByPlate);
    for (const day of days(5)) {
      const found = recordOfTheDay(day, atlasByPlate);
      expect(found).toBe(candidates[Number.parseInt(fnv1a(day), 16) % candidates.length]);
      expect(recordOfTheDay(day, atlasByPlate)).toBe(found);
    }
    expect(recordOfTheDay(TODAY, sample())).toEqual(recordOfTheDay(TODAY, sample()));
  });

  it('ardışık 30 günde en az 25 ayrı kayıt çıkar', () => {
    const found = days(30).map((day) => recordOfTheDay(day, atlasByPlate));
    expect(new Set(found).size).toBeGreaterThanOrEqual(25);
    expect(found).not.toContain(undefined);
  });

  it('aday yoksa sonuç yoktur', () => {
    expect(recordOfTheDay(TODAY, NONE)).toBeUndefined();
    expect(recordOfTheDay(TODAY, {})).toBeUndefined();
  });
});

describe('bu ayın kayıtları', () => {
  it('gerçek veride aralık, temmuz ve nisan', () => {
    expect(names(recordsOfMonth(12, ELAZIG_ONLY))).toEqual(REAL.december);
    const july = names(recordsOfMonth(7, ELAZIG_ONLY));
    expect(july).toHaveLength(REAL.julyCount);
    expect(july.slice(0, 3)).toEqual(REAL.julyFirst);
    expect(recordsOfMonth(4, ELAZIG_ONLY)).toEqual([]);
  });

  it('yerde en iyi aylara, lezzette mevsime bakar; durumu yazılı kayıt girmez; sıra öncelik, sonra ad', () => {
    const source: AtlasFiles = {
      1: atlas(1, {
        places: [
          place('yok', { name: 'Ada', bestMonths: [5] }),
          place('merakli', { name: 'Bağ', bestMonths: [5], priority: 'meraklisina' }),
          place('kapali', { name: 'Alan', bestMonths: [5], priority: 'mutlaka', status: 'gecici-kapali' }),
          place('baska-ay', { name: 'Ab', bestMonths: [6] }),
          place('aysiz', { name: 'Aa' }),
          place('mutlaka-2', { name: 'Şelale', bestMonths: [4, 5], priority: 'mutlaka' }),
        ],
        foods: [
          food('vakit', { name: 'Armut', months: [5], priority: 'vakit-varsa' }),
          food('mutlaka-1', { name: 'Çilek', months: [5, 6], priority: 'mutlaka' }),
          food('yok-2', { name: 'Zerdali', months: [5] }),
        ],
      }),
    };
    expect(ids(recordsOfMonth(5, source))).toEqual(['mutlaka-1', 'mutlaka-2', 'vakit', 'merakli', 'yok', 'yok-2']);
  });

  it('Ara\'nın "Bu ay" süzgeciyle aynı kayıtları verir', () => {
    for (let month = 1; month <= 12; month += 1) {
      const filtered = allHits(atlasByPlate).filter(
        (hit) => !hit.record.status && matchesFilters(hit, { ...DEFAULT_ATLAS_FILTERS, thisMonth: true }, EMPTY_JOURNAL, month),
      );
      expect(ids(recordsOfMonth(month, atlasByPlate)).sort(), String(month)).toEqual(filtered.map(({ record }) => record.id).sort());
    }
  });
});

describe('bu ayın kayıt sayısı', () => {
  // "Tümünü gör"ün açtığı sonuç listesi.
  const listed = (month: number, source: AtlasFiles) =>
    searchAtlas('', { ...DEFAULT_ATLAS_FILTERS, thisMonth: true }, EMPTY_JOURNAL, month, source).length;

  it('durumu yazılı kayıtlar da sayılır; önerilenlerin arasında yokturlar', () => {
    const source: AtlasFiles = {
      1: atlas(1, {
        places: [
          place('acik', { bestMonths: [5] }),
          place('kapali', { bestMonths: [5], status: 'kapandi' }),
          place('gecici', { bestMonths: [4, 5], status: 'gecici-kapali' }),
          place('aysiz', { status: 'kapandi' }),
        ],
        foods: [food('mevsimi', { months: [5] })],
        venues: [venue('mekan')],
      }),
    };
    expect([3, 4, 5].map((month) => countOfMonth(month, source))).toEqual([0, 1, 4]);
    expect([3, 4, 5].map((month) => listed(month, source))).toEqual([0, 1, 4]);
    expect(ids(recordsOfMonth(5, source))).toEqual(['acik', 'mevsimi']);
  });

  it('gerçek veride her ay sonuç listesinin sayısıdır', () => {
    for (let month = 1; month <= 12; month += 1) {
      expect(countOfMonth(month, atlasByPlate), String(month)).toBe(listed(month, atlasByPlate));
    }
  });
});

describe('rastgele gidilmemiş kayıt', () => {
  const source = sample();
  const candidates = discoverCandidates(source);

  it('verilen sayıya göre seçer; 0 ilk, 1\'e yakın sayı son adaydır ve sınır dışına çıkılmaz', () => {
    const pick = (random: number) => randomUnvisited(EMPTY_JOURNAL, random, source)?.record.id;
    expect([0, 0.2, 0.5, 0.79, 0.8].map(pick)).toEqual(['01-a', '01-b', '01-c', '10-z', '10-a']);
    expect(pick(0.5)).toBe(pick(0.5));
    expect(pick(1 - Number.EPSILON / 2)).toBe('10-a');
    const real = discoverCandidates(atlasByPlate);
    expect(randomUnvisited(EMPTY_JOURNAL, 0, atlasByPlate)).toBe(real[0]);
    expect(randomUnvisited(EMPTY_JOURNAL, 1 - Number.EPSILON / 2, atlasByPlate)).toBe(real.at(-1));
  });

  it('ziyareti olan kayıt çıkmaz, istek listesindeki çıkar', () => {
    const [first, second, ...rest] = candidates;
    const journal = setWish(visitAll([first, ...rest]), second.type, second.record.id, true, TODAY);
    for (const random of [0, 0.5, 0.99]) {
      expect(randomUnvisited(journal, random, source)).toBe(second);
    }
  });

  it('hepsi gidilmişse ya da aday yoksa sonuç yoktur', () => {
    expect(randomUnvisited(visitAll(candidates), 0, source)).toBeUndefined();
    expect(randomUnvisited(EMPTY_JOURNAL, 0, NONE)).toBeUndefined();
  });
});

describe('kapandı dediğin kayıt', () => {
  const keyOf = ({ type, record }: DiscoverRecord) => `${type}:${record.id}`;

  it('günün kaydıysa o gün sıradaki aday gelir; 365 günde öteki günlerin kaydı değişmez', () => {
    const candidates = discoverCandidates(atlasByPlate);
    const year = days(365);
    const before = year.map((day) => recordOfTheDay(day, atlasByPlate) as DiscoverRecord);
    const closed = keyOf(before[0]);
    const next = candidates[(candidates.indexOf(before[0]) + 1) % candidates.length];
    year.forEach((day, index) => {
      expect(recordOfTheDay(day, atlasByPlate, [closed]), day).toBe(before[index] === before[0] ? next : before[index]);
    });
    // Sıradaki de kapandıysa ondan sonraki; son adaydan sonra başa dönülür.
    expect(recordOfTheDay(year[0], atlasByPlate, [closed, keyOf(next)])).toBe(candidates[(candidates.indexOf(next) + 1) % candidates.length]);
    const lastDay = days(60).find((day) => recordOfTheDay(day, sample())?.record.id === '10-a') as string;
    expect(recordOfTheDay(lastDay, sample(), ['lezzet:10-a'])?.record.id).toBe('01-a');
    expect(recordOfTheDay(TODAY, sample(), discoverCandidates(sample()).map(keyOf))).toBeUndefined();
  });

  it('“Bu ay”da ve “Şansıma”da çıkmaz; ötekilerin sırası değişmez', () => {
    const july = recordsOfMonth(7, atlasByPlate);
    expect(recordsOfMonth(7, atlasByPlate, [keyOf(july[1])])).toEqual(july.filter((record) => record !== july[1]));
    const [first, second] = discoverCandidates(sample());
    expect(keyOf(randomUnvisited({ ...EMPTY_JOURNAL, closed: [keyOf(first)] }, 0, sample()) as DiscoverRecord)).toBe(keyOf(second));
    const picked = Array.from({ length: 100 }, (_, index) => randomUnvisited({ ...EMPTY_JOURNAL, closed: [keyOf(second)] }, index / 100, sample()) as DiscoverRecord);
    expect(new Set(picked.map(keyOf)).has(keyOf(second))).toBe(false);
  });
});

describe('saflık', () => {
  it('girdiler değişmez', () => {
    const source = deepFreeze(sample());
    const journal = deepFreeze(visitAll(discoverCandidates(source).slice(0, 1)));
    recordOfTheDay(TODAY, source);
    recordsOfMonth(5, source);
    expect(randomUnvisited(journal, 0, source)?.record.id).toBe('01-b');
  });

  it('modül tarihi ve rastgele sayıyı üretmez; ağa, dosyaya, tarayıcı deposuna ve konuma dokunmaz', () => {
    const [code] = Object.values(
      import.meta.glob<string>('./discover.ts', { query: '?raw', import: 'default', eager: true }),
    ).map((text) => text.replace(/\/\/.*$/gm, ''));
    expect(code).toContain('export function');
    expect(code).not.toMatch(/\bDate\b|Math\.random|crypto|\bfetch\b|XMLHttpRequest|WebSocket|Storage\b|indexedDB/);
    const imports = [...code.matchAll(/from '([^']+)'/g)].map((match) => match[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const specifier of imports) {
      expect(specifier).not.toMatch(/location|storage|filesystem|capacitor|react|controller/i);
    }
  });
});

describe('metinler', () => {
  it('ayın tam adı büyük harfle yazılır', () => {
    const { discover } = strings;
    expect([1, 7, 8, 12].map(discover.monthLabel)).toEqual(['BU AY · OCAK', 'BU AY · TEMMUZ', 'BU AY · AĞUSTOS', 'BU AY · ARALIK']);
    expect(discover.showAll(6)).toBe('Tümünü gör (6)');
    expect([discover.dailyLabel, discover.dailyListLabel]).toEqual(['GÜNÜN KAYDI', 'Günün kaydı']);
    expect([discover.lucky, discover.luckyHint]).toEqual(['Şansıma', 'Gitmediğin rastgele bir kaydı açar.']);
  });
});
