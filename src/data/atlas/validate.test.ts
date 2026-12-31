import { describe, expect, it } from 'vitest';
import { createDistrictCheck, parseDistrictMap, type DistrictMap } from '../districtMap';
import { provinces } from '../provinces';
import { getSourceRegistry } from '../sources';
import { atlasByPlate, atlasFilesByPath } from './index';
import { provinceContains } from '../turkeyMap';
import {
  ACCESS,
  BUY_KINDS,
  BUY_SOURCE_KINDS,
  DURATIONS,
  FEES,
  FOOD_CATEGORIES,
  KIDS,
  PLACE_KINDS,
  PRIORITIES,
  PRODUCT_GROUPS,
  PROVINCE_BADGES,
  RECORD_BADGES,
  REGISTRATION_TYPES,
  STATUSES,
  VENUE_BASES,
  VENUE_KINDS,
  VENUE_ROLES,
  VENUE_SELECTION_SOURCES,
} from './types';
import { validateAtlas, type ValidateOptions } from './validate';

const PLATES = provinces.map((p) => p.plate);
const districtFiles = import.meta.glob('../districts/*.json', { import: 'default', eager: true });
const districtMaps = Object.entries(districtFiles).map(([path, data]) =>
  parseDistrictMap(data, Number(/(\d+)\.json$/.exec(path)?.[1])),
);

// Uydurma, test amaçlı küçük ve geçerli bir dosya; gerçek içerik değildir.
function fixture() {
  return {
    schemaVersion: 2,
    province: 23,
    updatedOn: '2026-12-12',
    contentLevel: 1,
    places: [
      {
        id: '23-ornek-kale',
        name: 'Örnek Kale',
        district: 'Merkez',
        kind: 'kale',
        lat: 38.7,
        lon: 39.2,
        why: 'Test için yazılmış örnek not.',
        sources: ['Kaynak A', 'Kaynak B'],
        verifiedOn: '2026-12-01',
      },
    ],
    foods: [
      {
        id: '23-ornek-yemek',
        name: 'Örnek yemek',
        category: 'yemek',
        registered: true,
        registrationType: 'mahreç',
        description: 'Test için yazılmış örnek açıklama.',
        sources: ['Kaynak A', 'Kaynak B'],
        verifiedOn: '2026-12-01',
      },
    ],
    venues: [
      {
        id: '23-ornek-lokanta',
        name: 'Örnek Lokanta',
        district: 'Merkez',
        address: '',
        lat: 38.68,
        lon: 39.22,
        foods: ['23-ornek-yemek'],
        why: 'Test için yazılmış örnek not.',
        sources: ['Kaynak A', 'Kaynak B'],
        verifiedOn: '2026-12-01',
      },
    ],
  };
}

type Fixture = ReturnType<typeof fixture>;

// Fixture'ı değiştirip doğrular.
function run(change: (f: Fixture) => void) {
  const f = fixture();
  change(f);
  return validateAtlas(f, PLATES);
}

// Belirli bir alan için tam bir hata çıktığını doğrular.
function expectError(change: (f: Fixture) => void, fragment: string) {
  const result = run(change);
  expect(result.errors.some((e) => e.includes(fragment)), `"${fragment}" beklendi: ${result.errors.join(' | ')}`).toBe(
    true,
  );
}

// Fixture alanlarına türden bağımsız değer yazmak için.
function set(obj: object, key: string, value: unknown) {
  (obj as Record<string, unknown>)[key] = value;
}

describe('atlas doğrulayıcı: geçerli veri', () => {
  it('geçerli dosya hatasız ve uyarısız geçer', () => {
    const result = validateAtlas(fixture(), PLATES);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.counts).toEqual({ places: 1, foods: 1, venues: 1, venuesWithoutCoords: 0 });
  });

  it('tescilsiz lezzet registrationType null ile geçer; boş adres kabul edilir', () => {
    const result = run((f) => {
      f.foods[0].registered = false;
      set(f.foods[0], 'registrationType', null);
    });
    expect(result.errors).toEqual([]);
  });
});

describe('atlas doğrulayıcı: hatalar', () => {
  it('kök değer nesne değilse', () => {
    expect(validateAtlas([], PLATES).errors).toHaveLength(1);
    expect(validateAtlas(null, PLATES).errors[0]).toContain('nesne');
  });

  it('şema sürümü yanlışsa', () => {
    expectError((f) => set(f, 'schemaVersion', 1), 'Dosya.schemaVersion: 2 olmalı');
  });

  it('bölüm dizi değilse', () => {
    expectError((f) => set(f, 'venues', {}), 'Dosya.venues');
  });

  it('eksik alan', () => {
    expectError((f) => delete (f.places[0] as Partial<Fixture['places'][0]>).name, 'places[0] (23-ornek-kale).name');
  });

  it('yanlış tür', () => {
    expectError((f) => set(f.foods[0], 'registered', 'evet'), 'foods[0] (23-ornek-yemek).registered');
  });

  it('bilinmeyen yer türü', () => {
    expectError((f) => (f.places[0].kind = 'saray'), 'places[0] (23-ornek-kale).kind');
  });

  it('bilinmeyen lezzet kategorisi', () => {
    expectError((f) => (f.foods[0].category = 'kebap'), 'foods[0] (23-ornek-yemek).category');
  });

  it('bozuk kimlik biçimi', () => {
    expectError((f) => (f.places[0].id = '23-Örnek_Kale'), '.id: yalnızca küçük ASCII');
  });

  it('kimlik bölümler arasında tekrarlanırsa', () => {
    expectError((f) => (f.foods[0].id = '23-ornek-kale'), 'foods[0] (23-ornek-kale).id: kimlik dosyada birden fazla');
  });

  it('kimlik plaka ile başlamazsa', () => {
    expectError((f) => (f.places[0].id = '24-ornek-kale'), 'places[0] (24-ornek-kale).id: "23-" ile başlamalı');
  });

  it('plaka il listesinde yoksa', () => {
    expectError((f) => (f.province = 82), 'Dosya.province: 82');
    expectError((f) => set(f, 'province', '23'), 'Dosya.province: tam sayı');
  });

  it('lat ve lon biri sayı biri null ise', () => {
    expectError((f) => set(f.venues[0], 'lon', null), 'venues[0] (23-ornek-lokanta).lat: lat ve lon ikisi birlikte');
  });

  it('enlem Türkiye kutusu dışındaysa', () => {
    expectError((f) => (f.places[0].lat = 34.9), 'places[0] (23-ornek-kale).lat: 34.9');
  });

  it('boylam Türkiye kutusu dışındaysa', () => {
    expectError((f) => (f.places[0].lon = 45.5), 'places[0] (23-ornek-kale).lon: 45.5');
  });

  it('boş why, description, name, district', () => {
    expectError((f) => (f.places[0].why = '  '), 'places[0] (23-ornek-kale).why: boş olmamalı');
    expectError((f) => (f.foods[0].description = ''), 'foods[0] (23-ornek-yemek).description: boş olmamalı');
    expectError((f) => (f.venues[0].name = ''), 'venues[0] (23-ornek-lokanta).name: boş olmamalı');
    expectError((f) => (f.venues[0].district = ''), 'venues[0] (23-ornek-lokanta).district: boş olmamalı');
  });

  it('280 karakterden uzun metin', () => {
    expectError((f) => (f.places[0].why = 'a'.repeat(281)), 'places[0] (23-ornek-kale).why: en fazla 280');
    expect(run((f) => (f.places[0].why = 'a'.repeat(280))).errors).toEqual([]);
  });

  it('kaynak listesi boşsa ya da boş kaynak adı varsa', () => {
    expectError((f) => (f.foods[0].sources = []), 'foods[0] (23-ornek-yemek).sources: en az bir');
    expectError((f) => (f.foods[0].sources = ['Kaynak A', ' ']), 'foods[0] (23-ornek-yemek).sources[1]');
  });

  it('aynı kaynak adı iki kez yazılırsa', () => {
    const { errors } = run((f) => (f.places[0].sources = ['Kaynak A', 'Kaynak B', 'Kaynak A']));
    expect(errors).toEqual(['places[0] (23-ornek-kale).sources[2]: "Kaynak A" yineleniyor']);
  });

  it('ISO olmayan ya da geçersiz tarih', () => {
    expectError((f) => (f.updatedOn = '2026-13-01'), 'Dosya.updatedOn');
    expectError((f) => (f.places[0].verifiedOn = '12.12.2026'), 'places[0] (23-ornek-kale).verifiedOn');
    expectError((f) => (f.places[0].verifiedOn = '2026-02-30'), 'places[0] (23-ornek-kale).verifiedOn');
  });

  it('mekânın lezzet kimliği yoksa ya da liste boşken türü yazılmamışsa', () => {
    expectError((f) => (f.venues[0].foods = ['23-yok']), 'venues[0] (23-ornek-lokanta).foods[0]: "23-yok"');
    expectError((f) => (f.venues[0].foods = []), 'venues[0] (23-ornek-lokanta).kind: lezzet bağı yoksa tür (`kind`) yazılmalı');
  });

  it('registered false iken registrationType doluysa', () => {
    expectError((f) => (f.foods[0].registered = false), 'foods[0] (23-ornek-yemek).registrationType: registered false');
  });

  it('registrationType izinli değerlerden değilse', () => {
    expectError((f) => (f.foods[0].registrationType = 'menşei'), 'foods[0] (23-ornek-yemek).registrationType');
  });

  it('yerin koordinatı yoksa', () => {
    expectError((f) => {
      set(f.places[0], 'lat', null);
      set(f.places[0], 'lon', null);
    }, 'places[0] (23-ornek-kale).lat: koordinat zorunlu');
  });
});

describe('atlas doğrulayıcı: uyarılar', () => {
  it('koordinatsız mekân uyarı verir ve sayılır', () => {
    const result = run((f) => {
      set(f.venues[0], 'lat', null);
      set(f.venues[0], 'lon', null);
    });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual(['venues[0] (23-ornek-lokanta).lat: mekânın koordinatı yok']);
    expect(result.counts.venuesWithoutCoords).toBe(1);
  });

  it('tek kaynaklı kayıt uyarı verir', () => {
    const result = run((f) => (f.foods[0].sources = ['Kaynak A']));
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual(['foods[0] (23-ornek-yemek).sources: yalnızca bir kaynak var']);
  });

  it('raf ömrü dolan kayıt uyarı verir (updatedOn tarihine göre); son gün vermez', () => {
    // Mekân 6 ay.
    const venue = run((f) => (f.venues[0].verifiedOn = '2026-06-11'));
    expect(venue.errors).toEqual([]);
    expect(venue.warnings).toEqual(['venues[0] (23-ornek-lokanta).verifiedOn: raf ömrü doldu (6 ay); yeniden doğrulanmalı']);
    expect(run((f) => (f.venues[0].verifiedOn = '2026-06-12')).warnings).toEqual([]);
    // Ücretli yer 12, öteki yer ve lezzet 24 ay.
    const paid = run((f) => {
      set(f.places[0], 'fee', 'ucretli');
      f.places[0].verifiedOn = '2025-12-11';
    });
    expect(paid.warnings).toEqual(['places[0] (23-ornek-kale).verifiedOn: raf ömrü doldu (12 ay); yeniden doğrulanmalı']);
    expect(run((f) => (f.places[0].verifiedOn = '2024-12-12')).warnings).toEqual([]);
    expect(run((f) => (f.foods[0].verifiedOn = '2024-12-11')).warnings).toEqual([
      'foods[0] (23-ornek-yemek).verifiedOn: raf ömrü doldu (24 ay); yeniden doğrulanmalı',
    ]);
    // Ne alınır kaydı 24 ay.
    expect(runWith('buy', { verifiedOn: '2024-12-11' }).warnings).toEqual([
      'buys[0] (23-ornek-bakir).verifiedOn: raf ömrü doldu (24 ay); yeniden doğrulanmalı',
    ]);
    expect(runWith('buy', { verifiedOn: '2024-12-12' }).warnings).toEqual([]);
  });
});

// Şema sürüm 2'nin isteğe bağlı alanları.
const REGISTRATION = { no: 123, date: '2020-01-31' };
const BUY_SOURCE = { name: 'Örnek çarşı', kind: 'carsi-pazar' };
const buy = () => ({
  id: '23-ornek-bakir',
  name: 'Örnek bakır',
  kind: 'el-sanati',
  description: 'Test için yazılmış örnek açıklama.',
  sources: ['Kaynak A', 'Kaynak B'],
  verifiedOn: '2026-12-01',
});

type Target = 'file' | 'place' | 'food' | 'venue' | 'buy';
const WHERE: Record<Target, string> = {
  file: 'Dosya',
  place: 'places[0] (23-ornek-kale)',
  food: 'foods[0] (23-ornek-yemek)',
  venue: 'venues[0] (23-ornek-lokanta)',
  buy: 'buys[0] (23-ornek-bakir)',
};

// Bir kayda (ya da dosyanın köküne) verilen alanları yazıp doğrular.
function runWith(target: Target, patch: Record<string, unknown>) {
  return run((f) => {
    const buys = [buy()];
    if (target === 'buy') set(f, 'buys', buys);
    const object = { file: f, place: f.places[0], food: f.foods[0], venue: f.venues[0], buy: buys[0] }[target];
    Object.assign(object, patch);
  });
}

function expectFieldError(target: Target, patch: Record<string, unknown>, fragment: string) {
  const { errors } = runWith(target, patch);
  const expected = `${WHERE[target]}.${fragment}`;
  expect(errors.some((e) => e.startsWith(expected)), `"${expected}" beklendi: ${errors.join(' | ')}`).toBe(true);
}

function expectValid(target: Target, patch: Record<string, unknown>) {
  expect(runWith(target, patch).errors, JSON.stringify(patch).slice(0, 80)).toEqual([]);
}

describe('şema sürüm 2: geçerli alanlar', () => {
  it('bütün isteğe bağlı alanları dolu düzey 2 dosya hatasız ve uyarısız geçer', () => {
    const common = {
      hook: 'Kısa bir neden.',
      status: 'gecici-kapali',
      ids: { wikidata: 'Q924948', osm: 'way/1368099774' },
      badges: ['jeopark', 'ab-tescil'],
      links: [{ label: 'Resmî site', url: 'https://example.com/a?b=1' }],
    };
    const registration = { ...REGISTRATION, holder: 'Kurum', area: 'İl', group: 'Peynirler' };
    const whereToBuy = [{ ...BUY_SOURCE, district: 'Merkez', note: 'Kısa not.' }];
    const result = run((f) => {
      Object.assign(f, {
        contentLevel: 2,
        tagline: 'Kısa cümle.',
        intro: 'Tanıtım.',
        whenToGo: 'İlkbaharda.',
        bestMonths: [4, 5],
        badges: ['gastronomi-sehri'],
        buys: [{ ...buy(), ...common, registration, whereToBuy }],
      });
      Object.assign(f.places[0], common, {
        bestMonths: [4, 5, 6],
        duration: '1sa',
        fee: 'ucretli',
        museumCard: false,
        kids: 'dikkat',
        access: 'uygun-degil',
        priority: 'vakit-varsa',
      });
      Object.assign(f.foods[0], common, {
        priority: 'meraklisina',
        ingredients: ['un', 'su'],
        origin: 'Köken.',
        whenEaten: 'Sabah.',
        howEaten: 'Sıcak.',
        variants: 'Sade.',
        months: [7],
        registration,
        whereToBuy,
        howToFind: 'Pazarda.',
      });
      Object.assign(f.venues[0], common, { founded: 1950, role: 'yeme-icme', kind: 'lokanta', basis: 'yazili' });
    });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });
});

describe('şema sürüm 2: kapalı listeler', () => {
  const single: [Target, string, readonly string[], Record<string, unknown>?][] = [
    ['place', 'kind', PLACE_KINDS],
    ['food', 'category', FOOD_CATEGORIES],
    ['food', 'registrationType', REGISTRATION_TYPES],
    ['buy', 'kind', BUY_KINDS],
    ['place', 'duration', DURATIONS],
    ['place', 'fee', FEES],
    ['place', 'kids', KIDS],
    ['place', 'access', ACCESS],
    ['venue', 'role', VENUE_ROLES],
    // Satış rolü bütün türlerle geçerlidir; "urun" onu ister.
    ['venue', 'kind', VENUE_KINDS, { role: 'satis' }],
    ...(['place', 'food', 'venue', 'buy'] as const).flatMap((target): [Target, string, readonly string[]][] => [
      [target, 'priority', PRIORITIES],
      [target, 'status', STATUSES],
    ]),
  ];
  it.each(single)('%s.%s', (target, field, allowed, extra = {}) => {
    for (const value of allowed) expectValid(target, { ...extra, [field]: value });
    for (const value of ['yok-boyle', 5]) expectFieldError(target, { [field]: value }, `${field}: şunlardan biri`);
  });

  const lists: [Target, readonly string[]][] = [
    ['file', PROVINCE_BADGES],
    ['place', RECORD_BADGES],
    ['food', RECORD_BADGES],
    ['venue', RECORD_BADGES],
    ['buy', RECORD_BADGES],
  ];
  it.each(lists)('%s.badges', (target, allowed) => {
    expectValid(target, { badges: [...allowed] });
    expectFieldError(target, { badges: [allowed[0], 'yok-boyle'] }, 'badges[1]: şunlardan biri');
    expectFieldError(target, { badges: [allowed[0], allowed[0]] }, 'badges[1]: ');
    expectFieldError(target, { badges: allowed[0] }, 'badges: dizi olmalı');
  });

  it('registration.group ve whereToBuy.kind', () => {
    expect(PRODUCT_GROUPS).toHaveLength(18);
    for (const target of ['food', 'buy'] as const) {
      for (const group of PRODUCT_GROUPS) expectValid(target, { registration: { ...REGISTRATION, group } });
      for (const kind of BUY_SOURCE_KINDS) expectValid(target, { whereToBuy: [{ ...BUY_SOURCE, kind }] });
      expectFieldError(target, { registration: { ...REGISTRATION, group: 'Sütler' } }, 'registration.group: şunlardan biri');
      expectFieldError(target, { whereToBuy: [{ ...BUY_SOURCE, kind: 'market' }] }, 'whereToBuy[0].kind: şunlardan biri');
    }
  });

  it('contentLevel yalnızca 1 ya da 2', () => {
    for (const contentLevel of [0, 3, '1', null, undefined]) {
      expectFieldError('file', { contentLevel }, 'contentLevel: 1 ya da 2 olmalı');
    }
  });
});

describe('şema sürüm 2: boş değerler', () => {
  const common = ['hook', 'priority', 'status', 'ids', 'badges', 'links'];
  const optional: Record<Target, string[]> = {
    file: ['tagline', 'intro', 'whenToGo', 'bestMonths', 'badges', 'buys'],
    place: [...common, 'bestMonths', 'duration', 'fee', 'museumCard', 'kids', 'access'],
    food: [
      ...common,
      'ingredients',
      'origin',
      'whenEaten',
      'howEaten',
      'variants',
      'months',
      'registration',
      'whereToBuy',
      'howToFind',
    ],
    venue: [...common, 'founded', 'role', 'kind', 'basis'],
    buy: [...common, 'registration', 'whereToBuy'],
  };
  const cases = Object.entries(optional).flatMap(([target, fields]) => fields.map((field) => [target as Target, field] as const));

  it.each(cases)('%s.%s: null hatadır', (target, field) => {
    const { errors } = runWith(target, { [field]: null });
    expect(errors).toContain(`${WHERE[target]}.${field}: null olmamalı; bilinmeyen alan dosyaya yazılmaz`);
  });

  it('boş metin hatadır', () => {
    const texts: [Target, string[]][] = [
      ['file', ['tagline', 'intro', 'whenToGo']],
      ['place', ['hook']],
      ['food', ['hook', 'origin', 'whenEaten', 'howEaten', 'variants', 'howToFind']],
      ['venue', ['hook']],
      ['buy', ['hook']],
    ];
    for (const [target, fields] of texts) {
      for (const field of fields) {
        for (const value of ['', '  ']) expectFieldError(target, { [field]: value }, `${field}: boş olmamalı`);
        expectFieldError(target, { [field]: 5 }, `${field}: metin olmalı`);
      }
    }
  });

  it('boş dizi hatadır', () => {
    const arrays: [Target, string[]][] = [
      ['file', ['bestMonths', 'badges', 'buys']],
      ['place', ['bestMonths', 'badges', 'links']],
      ['food', ['months', 'badges', 'links', 'ingredients', 'whereToBuy']],
      ['venue', ['badges', 'links']],
      ['buy', ['badges', 'links', 'whereToBuy']],
    ];
    for (const [target, fields] of arrays) {
      for (const field of fields) expectFieldError(target, { [field]: [] }, `${field}: boş dizi olmamalı`);
    }
  });

  it('iç nesnelerde de null ve boş metin hatadır', () => {
    for (const key of ['holder', 'area', 'group']) {
      expectFieldError('food', { registration: { ...REGISTRATION, [key]: null } }, `registration.${key}: null olmamalı`);
    }
    expectFieldError('food', { registration: { ...REGISTRATION, holder: '' } }, 'registration.holder: boş olmamalı');
    for (const key of ['district', 'note']) {
      expectFieldError('buy', { whereToBuy: [{ ...BUY_SOURCE, [key]: null }] }, `whereToBuy[0].${key}: null olmamalı`);
      expectFieldError('buy', { whereToBuy: [{ ...BUY_SOURCE, [key]: '' }] }, `whereToBuy[0].${key}: boş olmamalı`);
    }
    expectFieldError('food', { ingredients: ['un', ''] }, 'ingredients[1]: boş olmamalı');
    expectFieldError('place', { ids: { wikidata: null, osm: 'way/1' } }, 'ids.wikidata: null olmamalı');
    expectFieldError('place', { links: [{ label: '', url: 'https://example.com' }] }, 'links[0].label: boş olmamalı');
  });
});

describe('şema sürüm 2: uzunluk sınırları', () => {
  const inRegistration = (key: string) => (value: string) => ({ registration: { ...REGISTRATION, [key]: value } });
  const inBuySource = (key: string) => (value: string) => ({ whereToBuy: [{ ...BUY_SOURCE, [key]: value }] });
  const cases: [Target, string, number, ((value: string) => Record<string, unknown>)?][] = [
    ['file', 'tagline', 90],
    ['file', 'intro', 500],
    ['file', 'whenToGo', 200],
    ['place', 'hook', 90],
    ['food', 'hook', 90],
    ['venue', 'hook', 90],
    ['buy', 'hook', 90],
    ['buy', 'description', 280],
    ['food', 'origin', 280],
    ['food', 'whenEaten', 140],
    ['food', 'howEaten', 140],
    ['food', 'variants', 140],
    ['food', 'howToFind', 140],
    ['food', 'ingredients[0]', 30, (value) => ({ ingredients: [value] })],
    ['food', 'registration.holder', 120, inRegistration('holder')],
    ['food', 'registration.area', 140, inRegistration('area')],
    ['food', 'whereToBuy[0].name', 60, inBuySource('name')],
    ['food', 'whereToBuy[0].note', 90, inBuySource('note')],
    ['place', 'links[0].label', 40, (label) => ({ links: [{ label, url: 'https://example.com' }] })],
  ];
  it.each(cases)('%s.%s en çok %i karakter', (target, field, max, patch = (value: string) => ({ [field]: value })) => {
    expectValid(target, patch('a'.repeat(max)));
    expectFieldError(target, patch('a'.repeat(max + 1)), `${field}: en fazla ${max} karakter olmalı (${max + 1})`);
  });

  it('dizilerin en çok sayısı: ingredients 6, whereToBuy 3, links 2', () => {
    const link = { label: 'Site', url: 'https://example.com' };
    expectValid('food', { ingredients: Array(6).fill('un'), whereToBuy: Array(3).fill(BUY_SOURCE), links: [link, link] });
    expectFieldError('food', { ingredients: Array(7).fill('un') }, 'ingredients: en fazla 6');
    expectFieldError('food', { whereToBuy: Array(4).fill(BUY_SOURCE) }, 'whereToBuy: en fazla 3');
    expectFieldError('place', { links: [link, link, link] }, 'links: en fazla 2');
  });
});

describe('şema sürüm 2: alan kuralları', () => {
  it('museumCard yalnızca fee ucretli iken', () => {
    expectValid('place', { fee: 'ucretli', museumCard: true });
    expectFieldError('place', { fee: 'ucretsiz', museumCard: false }, 'museumCard: yalnızca fee');
    expectFieldError('place', { museumCard: true }, 'museumCard: yalnızca fee');
    expectFieldError('place', { fee: 'ucretli', museumCard: 'evet' }, 'museumCard: true ya da false');
  });

  it('registration yalnızca registered true iken', () => {
    expectFieldError(
      'food',
      { registered: false, registrationType: null, registration: REGISTRATION },
      'registration: registered false iken',
    );
  });

  it('registration içindeki no ve date', () => {
    for (const target of ['food', 'buy'] as const) {
      expectValid(target, { registration: REGISTRATION });
      for (const no of ['123', 0, 1.5, undefined]) {
        expectFieldError(target, { registration: { ...REGISTRATION, no } }, 'registration.no: ');
      }
      for (const date of ['31.01.2020', '2020-02-30', undefined]) {
        expectFieldError(target, { registration: { ...REGISTRATION, date } }, 'registration.date: YYYY-AA-GG');
      }
      expectFieldError(target, { registration: 'no 5' }, 'registration: nesne olmalı');
    }
  });

  it('whereToBuy satırı nesnedir; name ve kind zorunludur', () => {
    expectFieldError('food', { whereToBuy: ['Çarşı'] }, 'whereToBuy[0]: nesne olmalı');
    expectFieldError('food', { whereToBuy: [{ kind: 'uretici' }] }, 'whereToBuy[0].name: metin olmalı');
    expectFieldError('food', { whereToBuy: [{ name: 'Çarşı' }] }, 'whereToBuy[0].kind: şunlardan biri');
  });

  it('şemada olmayan alan her bölümde ve dosya düzeyinde hatadır', () => {
    for (const target of ['file', 'place', 'food', 'venue', 'buy'] as const) {
      expect(runWith(target, { acilis: '09.00' }).errors).toEqual([`${WHERE[target]}.acilis: tanınmayan alan`]);
    }
    // Başka bölümün alanı da tanınmaz.
    expect(runWith('venue', { bestMonths: [5] }).errors).toEqual([`${WHERE.venue}.bestMonths: tanınmayan alan`]);
    // Nesnelerin kalıtımla gelen adları şemada sayılmaz.
    expect(runWith('place', { toString: 'x' }).errors).toEqual([`${WHERE.place}.toString: tanınmayan alan`]);
  });

  it('iç nesnelerde şemada olmayan alan hatadır', () => {
    const cases: [Target, Record<string, unknown>, string][] = [
      ['food', { registration: { ...REGISTRATION, sinif: 1 } }, 'registration.sinif'],
      ['buy', { registration: { ...REGISTRATION, sinif: 1 } }, 'registration.sinif'],
      ['food', { whereToBuy: [BUY_SOURCE, { ...BUY_SOURCE, adres: 'x' }] }, 'whereToBuy[1].adres'],
      ['place', { links: [{ label: 'Site', url: 'https://example.com/', dil: 'tr' }] }, 'links[0].dil'],
      ['venue', { ids: { osm: 'way/5', google: 'x' } }, 'ids.google'],
    ];
    for (const [target, patch, field] of cases) {
      expect(runWith(target, patch).errors).toEqual([`${WHERE[target]}.${field}: tanınmayan alan`]);
    }
  });

  it('bozuk ids', () => {
    for (const wikidata of ['924948', 'Q0', 'Q012', 'q5', 'Q5 ', 5]) {
      expectFieldError('place', { ids: { wikidata } }, 'ids.wikidata: ');
    }
    for (const osm of ['way/', 'yol/5', 'way/5a', 'https://www.openstreetmap.org/way/5', 5]) {
      expectFieldError('place', { ids: { osm } }, 'ids.osm: ');
    }
    expectValid('venue', { ids: { osm: 'node/1' } });
    expectValid('food', { ids: { wikidata: 'Q5' } });
    expectFieldError('place', { ids: {} }, 'ids: en az bir kimlik');
    expectFieldError('place', { ids: 'Q5' }, 'ids: nesne olmalı');
  });

  it('links adresi https:// ile başlar', () => {
    for (const url of ['http://example.com', 'javascript:alert(1)', 'example.com', 'https://', 'https://a b', 5, undefined]) {
      expectFieldError('place', { links: [{ label: 'Site', url }] }, 'links[0].url: https:// ile başlayan');
    }
    expectFieldError('place', { links: ['https://example.com'] }, 'links[0]: nesne olmalı');
  });

  it('ay listeleri 1..12, artan ve yinelemesiz', () => {
    const fields: [Target, string][] = [
      ['file', 'bestMonths'],
      ['place', 'bestMonths'],
      ['food', 'months'],
    ];
    for (const [target, field] of fields) {
      expectValid(target, { [field]: [1, 2, 12] });
      expectValid(target, { [field]: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] });
      for (const months of [[5, 4], [4, 4], [0, 1], [12, 13], [1.5], ['4'], [null]]) {
        expectFieldError(target, { [field]: months }, `${field}: 1 ile 12 arasında`);
      }
      expectFieldError(target, { [field]: 4 }, `${field}: dizi olmalı`);
    }
  });

  it('founded 1000 ile updatedOn yılı arasında tam sayı', () => {
    for (const founded of [1000, 2026]) expectValid('venue', { founded });
    for (const founded of [999, 2027, 1950.5, '1950']) {
      expectFieldError('venue', { founded }, 'founded: 1000 ile 2026 arasında');
    }
  });

  it('aynı bölümde aynı ad (Türkçe harf duyarsız)', () => {
    const second = (name: string) => (f: Fixture) => {
      f.places[0].name = 'ISPARTA';
      f.places.push({ ...f.places[0], id: '23-ikinci', name, lat: 38.9 });
    };
    for (const name of ['ısparta', 'Isparta', ' ISPARTA ']) {
      expectError(second(name), 'places[1] (23-ikinci).name: aynı ad bu bölümde birden fazla kez geçiyor (23-ornek-kale)');
    }
    // "I" ve "İ" ayrı harflerdir.
    expect(run(second('İsparta')).errors).toEqual([]);
    // Ayrı bölümlerde aynı ad olabilir.
    expect(run((f) => (f.venues[0].name = f.places[0].name)).errors).toEqual([]);
  });

  it('buys: dizi olmalı; kimlik öteki bölümlerle birlikte benzersiz ve plakayla başlar', () => {
    expectFieldError('file', { buys: {} }, 'buys: dizi olmalı');
    expectValid('buy', {});
    for (const id of ['23-ornek-kale', '23-ornek-yemek', '23-ornek-lokanta']) {
      const { errors } = runWith('buy', { id });
      expect(errors).toEqual([`buys[0] (${id}).id: kimlik dosyada birden fazla kez geçiyor`]);
    }
    expect(runWith('buy', { id: '24-bakir' }).errors).toEqual(['buys[0] (24-bakir).id: "23-" ile başlamalı']);
    expectFieldError('buy', { description: '' }, 'description: boş olmamalı');
  });
});

describe('seçenekler', () => {
  it('sourceNames verilirse kütükte olmayan kaynak adı hatadır; verilmezse denetlenmez', () => {
    const f = fixture();
    f.foods[0].sources = ['Kaynak A', 'Kaynak Z'];
    expect(validateAtlas(f, PLATES).errors).toEqual([]);
    expect(validateAtlas(f, PLATES, { sourceNames: new Set(['Kaynak A', 'Kaynak B']) }).errors).toEqual([
      'foods[0] (23-ornek-yemek).sources[1]: "Kaynak Z" kaynak kütüğünde yok',
    ]);
  });

  it('contains verilirse ilin dışındaki koordinat hatadır; koordinatsız mekân denetlenmez', () => {
    const f = fixture();
    const calls: number[][] = [];
    const contains = (...args: [number, number, number]) => {
      calls.push(args);
      return args[1] !== 38.7;
    };
    expect(validateAtlas(f, PLATES, { contains }).errors).toEqual([
      'places[0] (23-ornek-kale).lat: koordinat (38.7, 39.2) 23 plakalı ilin sınırı dışında',
    ]);
    expect(calls).toEqual([
      [23, 38.7, 39.2],
      [23, 38.68, 39.22],
    ]);
    set(f.venues[0], 'lat', null);
    set(f.venues[0], 'lon', null);
    f.places[0].lat = 38.71;
    expect(validateAtlas(f, PLATES, { contains }).errors).toEqual([]);
  });
});

describe('içerik düzeyi 2', () => {
  const rules: [string, (f: Fixture) => void, string[]][] = [
    ['tek kaynak', (f) => (f.places[0].sources = ['Kaynak A']), ['places[0] (23-ornek-kale).sources: en az iki kaynak olmalı (düzey 2)']],
    [
      'tescil künyesi yok',
      (f) => delete (f.foods[0] as Record<string, unknown>).registration,
      ['foods[0] (23-ornek-yemek).registration: tescilli lezzette registration.no ve registration.date zorunlu (düzey 2)'],
    ],
    [
      'lezzete ulaşım yok',
      (f) => (f.venues = []),
      ['foods[0] (23-ornek-yemek).howToFind: bağlı mekân, whereToBuy ya da howToFind olmalı (düzey 2)'],
    ],
    [
      'diger türü',
      (f) => {
        f.places[0].kind = 'diger';
        f.foods[0].category = 'diger';
      },
      [
        'places[0] (23-ornek-kale).kind: "diger" türü kullanılamaz (düzey 2)',
        'foods[0] (23-ornek-yemek).category: "diger" türü kullanılamaz (düzey 2)',
      ],
    ],
  ];

  it.each(rules)('%s: düzey 1 hata vermez, düzey 2 verir', (_name, change, expected) => {
    const at = (contentLevel: number) =>
      run((f) => {
        f.contentLevel = contentLevel;
        for (const record of [...f.places, ...f.foods, ...f.venues]) set(record, 'hook', 'Kısa neden.');
        set(f.foods[0], 'registration', REGISTRATION);
        change(f);
      });
    expect(at(1).errors).toEqual([]);
    expect(at(2).errors).toEqual(expected);
  });

  it('hook yoksa yalnızca düzey 2 uyarır', () => {
    const f = fixture();
    set(f, 'buys', [buy()]);
    expect(validateAtlas(f, PLATES).warnings).toEqual([]);
    f.contentLevel = 2;
    expect(validateAtlas(f, PLATES).warnings).toEqual(
      [WHERE.place, WHERE.food, WHERE.venue, WHERE.buy].map((where) => `${where}.hook: kanca yok`),
    );
  });
});

describe('şema sürüm 2: uyarılar', () => {
  it('diger türü düzey 1 uyarısıdır', () => {
    expect(runWith('place', { kind: 'diger' }).warnings).toEqual([`${WHERE.place}.kind: "diger" türünde`]);
    expect(runWith('food', { category: 'diger' }).warnings).toEqual([`${WHERE.food}.category: "diger" türünde`]);
  });

  it('mutlaka oranı bölümde dörtte biri aşarsa', () => {
    const withPlaces = (total: number, must: number) =>
      run((f) => {
        f.places = Array.from({ length: total }, (_, i) => ({
          ...f.places[0],
          id: `23-yer-${i}`,
          name: `Yer ${i}`,
          lat: 38.5 + i / 100,
          priority: i < must ? 'mutlaka' : 'vakit-varsa',
        }));
      }).warnings;
    expect(withPlaces(8, 2)).toEqual([]);
    expect(withPlaces(8, 3)).toEqual(['Dosya.places: "mutlaka" etiketi bölümün dörtte birini aşıyor (3/8)']);
    expect(runWith('food', { priority: 'mutlaka' }).warnings).toEqual([
      'Dosya.foods: "mutlaka" etiketi bölümün dörtte birini aşıyor (1/1)',
    ]);
  });

  it('50 metreden yakın iki kayıt', () => {
    const at = (metres: number) =>
      run((f) => {
        f.venues[0].lat = f.places[0].lat + metres / 111195;
        f.venues[0].lon = f.places[0].lon;
      });
    expect(at(49).errors).toEqual([]);
    expect(at(49).warnings).toEqual([`${WHERE.venue}.lat: 23-ornek-kale kaydına 50 metreden yakın (49 m)`]);
    expect(at(51).warnings).toEqual([]);
  });

  it('üslup listesindeki sözcükler', () => {
    const cases: [Target, string, string, string][] = [
      ['place', 'why', 'Eşsiz bir manzara.', 'eşsiz'],
      ['food', 'description', 'BÜYÜLEYİCİ bir tat.', 'büyüleyici'],
      ['venue', 'hook', 'Kaçırılmamalı.', 'kaçırılmamalı'],
      ['buy', 'description', 'Muhteşemdir.', 'muhteşem'],
      ['file', 'intro', 'Kale mutlaka görülmeli.', 'mutlaka görülmeli'],
      ['food', 'origin', 'Eşsiz.', 'eşsiz'],
    ];
    for (const [target, field, value, word] of cases) {
      expect(runWith(target, { [field]: value }).warnings).toEqual([`${WHERE[target]}.${field}: abartı sözcüğü: "${word}"`]);
    }
    // Sözcüğün başında aranır: "kardeşsiz" içinde "eşsiz" sayılmaz.
    expect(runWith('place', { why: 'Kardeşsiz bir ev.' }).warnings).toEqual([]);
  });

  it('hook kaydın adını içeriyorsa (Türkçe harf duyarsız)', () => {
    expect(runWith('place', { hook: 'ÖRNEK KALE ovaya bakar.' }).warnings).toEqual([`${WHERE.place}.hook: kaydın adını içeriyor`]);
    expect(runWith('place', { hook: 'Ovaya bakar.' }).warnings).toEqual([]);
  });
});

describe('ilçe adı', () => {
  // Uydurma çizim; yalnızca adlar kullanılır.
  const map: DistrictMap = {
    plate: 23,
    source: 'test',
    osmBase: 'test',
    outline: '',
    districts: ['Elazığ Merkez', 'Kâhta', 'Sivrice'].map((name) => ({ name, d: '', lx: 0, ly: 0 })),
  };
  const options: ValidateOptions = { unresolvedDistricts: createDistrictCheck([map], provinces) };
  const errorsOf = (change: (f: Fixture) => void, given: ValidateOptions = options) => {
    const f = fixture();
    change(f);
    return validateAtlas(f, PLATES, given).errors;
  };
  const unknown = (where: string, part: string) => `${where}.district: "${part}" ilin ilçeleri arasında yok`;

  it.each(['Sivrice', 'Kahta', 'Merkez', 'Merkez, Sivrice', 'Kâhta / Sivrice'])('"%s" geçer', (district) => {
    expect(errorsOf((f) => (f.places[0].district = district))).toEqual([]);
  });

  it('merkez ilçesi olmayan ilde "Merkez" hata verir', () => {
    const noCentre = { ...map, districts: ['Konak', 'Bornova'].map((name) => ({ name, d: '', lx: 0, ly: 0 })) };
    const given: ValidateOptions = { unresolvedDistricts: createDistrictCheck([noCentre], provinces) };
    expect(errorsOf((f) => (f.venues[0].district = 'Konak'), given)).toEqual([
      unknown('places[0] (23-ornek-kale)', 'Merkez'),
    ]);
  });

  it('bilinmeyen ad yer ve mekânda hatadır', () => {
    expect(errorsOf((f) => (f.places[0].district = 'Yokköy'))).toEqual([unknown('places[0] (23-ornek-kale)', 'Yokköy')]);
    expect(errorsOf((f) => (f.venues[0].district = 'Yokköy'))).toEqual([
      unknown('venues[0] (23-ornek-lokanta)', 'Yokköy'),
    ]);
  });

  it('listede yalnızca bilinmeyen adlar söylenir', () => {
    expect(errorsOf((f) => (f.places[0].district = 'Merkez, Yokköy / Sivrice'))).toEqual([
      unknown('places[0] (23-ornek-kale)', 'Yokköy'),
    ]);
  });

  it.each(['Sivrice,', 'Merkez, / Sivrice'])('"%s" boş parça yüzünden hatadır', (district) => {
    expect(errorsOf((f) => (f.places[0].district = district))).toEqual([
      `places[0] (23-ornek-kale).district: "${district}" içinde boş ilçe adı var`,
    ]);
  });

  it('boş ya da metin olmayan değerde ikinci hata çıkmaz', () => {
    expect(errorsOf((f) => (f.places[0].district = '  '))).toEqual(['places[0] (23-ornek-kale).district: boş olmamalı']);
    expect(errorsOf((f) => set(f.places[0], 'district', 5))).toEqual(['places[0] (23-ornek-kale).district: metin olmalı']);
  });

  it('whereToBuy[].district lezzet ve ne alınırda denetlenir; yazılmamışsa sessiz', () => {
    const at = (district: string | undefined) =>
      errorsOf((f) => {
        const source = district === undefined ? BUY_SOURCE : { ...BUY_SOURCE, district };
        set(f.foods[0], 'whereToBuy', [source]);
        set(f, 'buys', [{ ...buy(), whereToBuy: [BUY_SOURCE, source] }]);
      });
    expect(at(undefined)).toEqual([]);
    expect(at('Kahta')).toEqual([]);
    expect(at('Yokköy')).toEqual([
      'foods[0] (23-ornek-yemek).whereToBuy[0].district: "Yokköy" ilin ilçeleri arasında yok',
      'buys[0] (23-ornek-bakir).whereToBuy[1].district: "Yokköy" ilin ilçeleri arasında yok',
    ]);
  });

  it('seçenek verilmezse denetlenmez', () => {
    expect(errorsOf((f) => (f.places[0].district = 'Yokköy'), {})).toEqual([]);
  });
});

describe('yer kaydında kaynak sınıfı', () => {
  const options: ValidateOptions = {
    sourceClasses: new Map([
      ['Resmî', { class: 1 }],
      ['Açık veri', { class: 2 }],
      ['Basın', { class: 3 }],
      ['Blog', { class: 3 }],
    ]),
  };
  const check = (sources: string[], contentLevel = 1) => {
    const f = fixture();
    f.contentLevel = contentLevel;
    f.places[0].sources = sources;
    const { errors, warnings } = validateAtlas(f, PLATES, options);
    const ofRule = (message: string) => message.includes('sınıf');
    return { errors: errors.filter(ofRule), warnings: warnings.filter(ofRule) };
  };
  const MESSAGE = 'places[0] (23-ornek-kale).sources: en az bir kaynak sınıf 1 ya da 2 olmalı';
  const PASSES = { errors: [], warnings: [] };

  it('düzey 2: yalnızca sınıf 3 ve kütükte olmayan ad hatadır', () => {
    const fails = { errors: [MESSAGE], warnings: [] };
    expect(check(['Basın', 'Blog'], 2)).toEqual(fails);
    expect(check(['Basın', 'Kütükte yok'], 2)).toEqual(fails);
  });

  it('düzey 1: yalnızca sınıf 3 ve kütükte olmayan ad uyarıdır', () => {
    const warns = { errors: [], warnings: [MESSAGE] };
    expect(check(['Basın', 'Blog'])).toEqual(warns);
    expect(check(['Basın', 'Kütükte yok'])).toEqual(warns);
  });

  it('bir sınıf 1 ya da sınıf 2 kaynak her iki düzeyde yeter', () => {
    for (const level of [1, 2]) {
      expect(check(['Basın', 'Resmî'], level)).toEqual(PASSES);
      expect(check(['Basın', 'Açık veri'], level)).toEqual(PASSES);
    }
  });

  it('lezzet, mekân ve ne alınırda çalışmaz', () => {
    const f = fixture();
    const sources = ['Basın', 'Blog'];
    f.places[0].sources = ['Resmî', 'Blog'];
    f.foods[0].sources = sources;
    f.venues[0].sources = sources;
    set(f, 'buys', [{ ...buy(), sources }]);
    for (const contentLevel of [1, 2]) {
      f.contentLevel = contentLevel;
      const { errors, warnings } = validateAtlas(f, PLATES, options);
      expect([...errors, ...warnings].filter((message) => message.includes('sınıf'))).toEqual([]);
    }
  });

  it('seçenek verilmezse denetlenmez', () => {
    const f = fixture();
    f.places[0].sources = ['Basın', 'Blog'];
    expect(validateAtlas(f, PLATES).warnings).toEqual([]);
    f.contentLevel = 2;
    expect(validateAtlas(f, PLATES).errors.filter((message) => message.includes('sınıf'))).toEqual([]);
  });
});

describe('tarih mantığı', () => {
  // Fixture'ın updatedOn değeri 2026-12-12.
  it('verifiedOn, updatedOn tarihinden sonra olamaz', () => {
    for (const target of ['place', 'food', 'venue', 'buy'] as const) {
      expectValid(target, { verifiedOn: '2026-12-12' });
      expect(runWith(target, { verifiedOn: '2026-12-13' }).errors).toEqual([
        `${WHERE[target]}.verifiedOn: updatedOn tarihinden (2026-12-12) sonra olamaz`,
      ]);
    }
  });

  it('registration.date, updatedOn tarihinden sonra olamaz', () => {
    for (const target of ['food', 'buy'] as const) {
      expectValid(target, { registration: { no: 1, date: '2026-12-12' } });
      expect(runWith(target, { registration: { no: 1, date: '2026-12-13' } }).errors).toEqual([
        `${WHERE[target]}.registration.date: updatedOn tarihinden (2026-12-12) sonra olamaz`,
      ]);
    }
  });

  it('updatedOn bugünden sonra olamaz; today verilmezse denetlenmez', () => {
    const at = (today?: string) => validateAtlas(fixture(), PLATES, { today }).errors;
    expect(at('2026-12-12')).toEqual([]);
    expect(at('2026-12-11')).toEqual(['Dosya.updatedOn: bugünden (2026-12-11) sonra olamaz']);
    expect(at()).toEqual([]);
  });

  it('bozuk tarihte sıra hatası ayrıca çıkmaz', () => {
    const format = 'YYYY-AA-GG biçiminde geçerli bir tarih olmalı';
    expect(runWith('food', { verifiedOn: '2026-99-99' }).errors).toEqual([`${WHERE.food}.verifiedOn: ${format}`]);
    expect(runWith('food', { registration: { no: 1, date: '2027-02-30' } }).errors).toEqual([
      `${WHERE.food}.registration.date: ${format}`,
    ]);
    const f = fixture();
    f.updatedOn = '2026-99-99';
    set(f.foods[0], 'registration', REGISTRATION);
    expect(validateAtlas(f, PLATES, { today: '2026-12-12' }).errors).toEqual([`Dosya.updatedOn: ${format}`]);
  });
});

describe('gerçek atlas dosyaları', () => {
  it('src/data/atlas altındaki her dosya hatasız geçer (dosya yoksa da geçer)', () => {
    const options: ValidateOptions = {
      contains: provinceContains,
      unresolvedDistricts: createDistrictCheck(districtMaps, provinces),
      sourceClasses: getSourceRegistry(),
    };
    for (const [path, file] of Object.entries(atlasFilesByPath)) {
      const result = validateAtlas(file, PLATES, options);
      expect(result.errors, path).toEqual([]);
      expect(result.warnings.filter((w) => w.includes('sınıf 1 ya da 2')), path).toEqual([]);
      // Dosya adı "<plaka>-" ile başlamalı.
      expect(path.startsWith(`./${file.province}-`), path).toBe(true);
    }
    expect(Object.keys(atlasByPlate)).toHaveLength(Object.keys(atlasFilesByPath).length);
  });
});

describe('mekân: tür ve yol', () => {
  const SELECTION = VENUE_SELECTION_SOURCES[0];
  const VIDEO = 'YouTube: Örnek Kanal';
  const CHECK_FIRST = 'Test için yazılmış örnek not. Gitmeden bakılmalı.';
  // Düzey 2'de mekân; öteki kayıtların düzey 2 eksikleri sonuca girmesin diye yalnızca mekânın iletileri döner.
  const strictVenue = (patch: Record<string, unknown>) => {
    const { errors, warnings } = run((f) => {
      f.contentLevel = 2;
      Object.assign(f.venues[0], { hook: 'Kısa bir neden.' }, patch);
    });
    const ofVenue = (message: string) => message.startsWith(WHERE.venue);
    return { errors: errors.filter(ofVenue), warnings: warnings.filter(ofVenue) };
  };
  const PASSES = { errors: [], warnings: [] };
  const SINGLE = `${WHERE.venue}.sources: en az iki kaynak olmalı (düzey 2)`;

  it('kapalı listeler: 13 tür, dört yol, beş seçki kaynağı', () => {
    expect(VENUE_KINDS).toHaveLength(13);
    expect(VENUE_BASES).toEqual(['secki', 'kanal', 'yazili', 'tek-yayin']);
    expect(VENUE_SELECTION_SOURCES).toEqual([
      'Türkiye Kültür Yolu Festivali Lezzet Noktaları',
      'Gurman Atlas',
      'MICHELIN Rehberi',
      'Gault&Millau Türkiye',
      'İncili Gastronomi Rehberi',
    ]);
    for (const basis of ['yok-boyle', 5]) expectFieldError('venue', { basis }, 'basis: şunlardan biri');
  });

  it('lezzete bağlanmayan mekân türüyle geçer; türü yazılmamışsa ya da listede yoksa düşer', () => {
    expect(strictVenue({ foods: [], kind: 'kebap' })).toEqual(PASSES);
    expect(strictVenue({ foods: [] }).errors).toEqual([`${WHERE.venue}.kind: lezzet bağı yoksa tür (\`kind\`) yazılmalı`]);
    // Yanlış ya da null türde tek hata yeter.
    expect(strictVenue({ foods: [], kind: 'saray' }).errors).toHaveLength(1);
    expect(strictVenue({ foods: [], kind: null }).errors).toHaveLength(1);
    // Dolu listenin kuralı tür yazılınca da değişmez.
    expect(strictVenue({ foods: ['23-yok'], kind: 'kebap' }).errors).toEqual([`${WHERE.venue}.foods[0]: "23-yok" lezzet listesinde yok`]);
    expect(strictVenue({ foods: '23-ornek-yemek', kind: 'kebap' }).errors).toEqual([`${WHERE.venue}.foods: lezzet kimliklerinin dizisi olmalı`]);
  });

  it('"urun" türü yalnızca satış rolüyle yazılır', () => {
    const message = `${WHERE.venue}.role: kind "urun" iken "satis" olmalı`;
    expect(strictVenue({ kind: 'urun', role: 'satis' })).toEqual(PASSES);
    expect(strictVenue({ kind: 'urun' }).errors).toEqual([message]);
    expect(strictVenue({ kind: 'urun', role: 'yeme-icme' }).errors).toEqual([message]);
  });

  it('düzey 2: seçki, kanal ve tek yayın tek kaynakla geçer', () => {
    for (const source of VENUE_SELECTION_SOURCES) {
      expect(strictVenue({ basis: 'secki', sources: [source] }), source).toEqual(PASSES);
    }
    expect(strictVenue({ basis: 'kanal', sources: [VIDEO] })).toEqual(PASSES);
    expect(strictVenue({ basis: 'tek-yayin', sources: ['Kaynak A'], why: CHECK_FIRST })).toEqual(PASSES);
  });

  it('düzey 2: yol yazılmamışsa tek kaynak hatadır', () => {
    for (const patch of [{}, { kind: 'kebap' }]) {
      expect(strictVenue({ ...patch, sources: [SELECTION] }).errors, JSON.stringify(patch)).toEqual([SINGLE]);
    }
    // Yol yazılmamışsa açık veri ve video kaynağı da sayılır.
    expect(strictVenue({ sources: ['Kaynak A', 'OpenStreetMap'] })).toEqual(PASSES);
    expect(strictVenue({ sources: ['Kaynak A', VIDEO] })).toEqual(PASSES);
    // Bozuk yol kuralı gevşetmez.
    expect(strictVenue({ basis: 'yok-boyle', sources: [SELECTION] }).errors).toContain(SINGLE);
    expect(strictVenue({ basis: 'secki', sources: [] }).errors).toContain(`${WHERE.venue}.sources: en az bir kaynak olmalı`);
  });

  it('düzey 1: tek kaynak uyarısı da yalnızca bu yollarda düşer', () => {
    expect(runWith('venue', { basis: 'secki', sources: [SELECTION] }).warnings).toEqual([]);
    expect(runWith('venue', { sources: [SELECTION] }).warnings).toEqual([`${WHERE.venue}.sources: yalnızca bir kaynak var`]);
  });

  it('öteki bölümlerde kural değişmez: basis tanınmaz, tek kaynak hatadır', () => {
    for (const target of ['place', 'food', 'buy'] as const) {
      const { errors } = run((f) => {
        const buys = [buy()];
        Object.assign(f, { contentLevel: 2, buys });
        Object.assign({ place: f.places[0], food: f.foods[0], buy: buys[0] }[target], { basis: 'secki', sources: [SELECTION] });
      });
      expect(errors).toContain(`${WHERE[target]}.basis: tanınmayan alan`);
      expect(errors).toContain(`${WHERE[target]}.sources: en az iki kaynak olmalı (düzey 2)`);
    }
  });

  it('seçki yolunda kaynaklardan en az biri seçki kaynağıdır', () => {
    const message = `${WHERE.venue}.sources: basis "secki" iken en az bir seçki kaynağı olmalı: ${VENUE_SELECTION_SOURCES.join(', ')}`;
    expect(strictVenue({ basis: 'secki', sources: ['Kaynak A', SELECTION] })).toEqual(PASSES);
    expect(strictVenue({ basis: 'secki' }).errors).toEqual([message]);
    expect(strictVenue({ basis: 'secki', sources: [VIDEO] }).errors).toEqual([message]);
  });

  it('kanal yolunda kaynaklardan en az biri "YouTube: " ile başlar', () => {
    const message = `${WHERE.venue}.sources: basis "kanal" iken en az bir kaynak "YouTube: " ile başlamalı`;
    expect(strictVenue({ basis: 'kanal', sources: ['Kaynak A', VIDEO] })).toEqual(PASSES);
    expect(strictVenue({ basis: 'kanal' }).errors).toEqual([message]);
    expect(strictVenue({ basis: 'kanal', sources: ['YouTube'] }).errors).toEqual([message]);
  });

  it('yazılı yolda iki yazılı kaynak gerekir; açık veri ve video sayılmaz', () => {
    const message = `${WHERE.venue}.sources: basis "yazili" iken en az iki yazılı kaynak olmalı (OpenStreetMap, Wikidata, Vikipedi ve "YouTube: " ile başlayanlar sayılmaz)`;
    for (const extra of [[], ['OpenStreetMap'], ['Wikidata'], ['Vikipedi'], ['YouTube: X'], ['OpenStreetMap', 'Vikipedi', 'YouTube: X']]) {
      const sources = ['Kaynak A', ...extra];
      expect(strictVenue({ basis: 'yazili', sources }).errors, sources.join()).toEqual([message]);
      // Düzey 1'de de hatadır; ayrıca tek kaynak uyarısı çıkmaz.
      expect(runWith('venue', { basis: 'yazili', sources }), sources.join()).toMatchObject({ errors: [message], warnings: [] });
    }
    expect(strictVenue({ basis: 'yazili' })).toEqual(PASSES);
    expect(strictVenue({ basis: 'yazili', sources: ['Kaynak A', 'Kaynak B', 'OpenStreetMap'] })).toEqual(PASSES);
  });

  it('tek yayın yolunda not "Gitmeden bakılmalı." ile biter', () => {
    const message = `${WHERE.venue}.why: basis "tek-yayin" iken "Gitmeden bakılmalı." ile bitmeli`;
    for (const why of ['Test için yazılmış örnek not.', 'Gitmeden bakılmalı. Örnek not.', 'Gitmeden bakılmalı', `${CHECK_FIRST} `]) {
      expect(strictVenue({ basis: 'tek-yayin', sources: ['Kaynak A'], why }).errors, why).toEqual([message]);
    }
    // Öteki yollarda not serbesttir.
    expect(strictVenue({ basis: 'secki', sources: [SELECTION], why: CHECK_FIRST })).toEqual(PASSES);
  });
});

describe('yaklaşık konum (approx)', () => {
  const APPROX = { lat: 38.68123, lon: 39.22456, radius: 120 };
  // Kesin koordinatı olmayan, OpenStreetMap kaynaklı, yaklaşık konumlu mekân.
  const approxVenue = (patch: Record<string, unknown> = {}) => ({
    lat: null,
    lon: null,
    approx: APPROX,
    sources: ['Kaynak A', 'OpenStreetMap'],
    ...patch,
  });
  const WHERE_VENUE = WHERE.venue;
  const errorsOf = (patch: Record<string, unknown>) => runWith('venue', approxVenue(patch)).errors;

  it('geçerli approx hatasızdır; koordinatsız mekân uyarısı ve sayımı sürer', () => {
    const result = runWith('venue', approxVenue());
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([`${WHERE_VENUE}.lat: mekânın koordinatı yok`]);
    expect(result.counts.venuesWithoutCoords).toBe(1);
  });

  it('yarıçapın iki ucu ve beş ondalık hane geçer', () => {
    for (const radius of [1, 500]) {
      expect(errorsOf({ approx: { ...APPROX, radius } })).toEqual([]);
    }
  });

  it('kesin koordinat varken yaklaşık konum durmaz', () => {
    for (const patch of [{ lat: 38.68, lon: 39.22 }, { lat: 38.68 }, { lon: 39.22 }]) {
      expect(errorsOf(patch)).toContain(`${WHERE_VENUE}.approx: kesin koordinat varken yaklaşık konum durmaz`);
    }
  });

  it('lat ya da lon alanı eksik kayıtta yalnız koordinat hatası çıkar', () => {
    for (const patch of [{ lat: undefined, lon: undefined }, { lat: undefined }, { lon: undefined }]) {
      expect(errorsOf(patch)).toEqual([`${WHERE_VENUE}.lat: lat ve lon ikisi birlikte sayı ya da ikisi birlikte null olmalı`]);
    }
  });

  it('nesne olmayan ya da null approx hatadır', () => {
    expect(errorsOf({ approx: null })).toEqual([`${WHERE_VENUE}.approx: null olmamalı; bilinmeyen alan dosyaya yazılmaz`]);
    expect(errorsOf({ approx: [38.68, 39.22] })).toEqual([`${WHERE_VENUE}.approx: nesne olmalı`]);
  });

  it.each<[string, Record<string, unknown>, string]>([
    ['tanınmayan iç alan', { ...APPROX, kaynak: 'x' }, 'approx.kaynak: tanınmayan alan'],
    ['eksik lat', { lon: 39.22456, radius: 120 }, 'approx.lat: sayı olmalı'],
    ['eksik lon', { lat: 38.68123, radius: 120 }, 'approx.lon: sayı olmalı'],
    ['eksik radius', { lat: 38.68123, lon: 39.22456 }, 'approx.radius: 1 ile 500 arasında tam sayı olmalı'],
    ['sayı olmayan lat', { ...APPROX, lat: '38.68' }, 'approx.lat: sayı olmalı'],
    ['null lon', { ...APPROX, lon: null }, 'approx.lon: sayı olmalı'],
    ['sayı olmayan radius', { ...APPROX, radius: '120' }, 'approx.radius: 1 ile 500 arasında tam sayı olmalı'],
    ['tam sayı olmayan radius', { ...APPROX, radius: 12.5 }, 'approx.radius: 1 ile 500 arasında tam sayı olmalı'],
    ['sıfır radius', { ...APPROX, radius: 0 }, 'approx.radius: 1 ile 500 arasında tam sayı olmalı'],
    ['büyük radius', { ...APPROX, radius: 501 }, 'approx.radius: 1 ile 500 arasında tam sayı olmalı'],
    ['kutu dışı lat', { ...APPROX, lat: 34.9 }, 'approx.lat: 34.9 Türkiye sınırları dışında (35.5..42.5)'],
    ['kutu dışı lon', { ...APPROX, lon: 45.5 }, 'approx.lon: 45.5 Türkiye sınırları dışında (25.5..45)'],
    ['altı haneli lat', { ...APPROX, lat: 38.681234 }, 'approx.lat: en çok 5 ondalık hane olmalı'],
    ['altı haneli lon', { ...APPROX, lon: 39.224561 }, 'approx.lon: en çok 5 ondalık hane olmalı'],
  ])('%s', (_name, approx, message) => {
    expect(errorsOf({ approx })).toEqual([`${WHERE_VENUE}.${message}`]);
  });

  it('OpenStreetMap kaynağı olmayan kayıt hatadır', () => {
    expect(errorsOf({ sources: ['Kaynak A', 'Kaynak B'] })).toEqual([
      `${WHERE_VENUE}.sources: approx varken "OpenStreetMap" kaynağı olmalı`,
    ]);
  });

  it('il sınırı dışındaki nokta kesin koordinatla aynı sınamadan geçer', () => {
    const f = fixture();
    Object.assign(f.venues[0], approxVenue());
    const calls: number[][] = [];
    const contains = (...args: [number, number, number]) => {
      calls.push(args);
      return args[1] !== APPROX.lat;
    };
    expect(validateAtlas(f, PLATES, { contains }).errors).toEqual([
      `${WHERE_VENUE}.approx.lat: koordinat (38.68123, 39.22456) 23 plakalı ilin sınırı dışında`,
    ]);
    expect(calls).toContainEqual([23, APPROX.lat, APPROX.lon]);
  });

  it('yerde, lezzette ve alınırda approx tanınmayan alandır', () => {
    for (const target of ['place', 'food', 'buy'] as const) {
      expect(runWith(target, { approx: APPROX }).errors).toEqual([`${WHERE[target]}.approx: tanınmayan alan`]);
    }
  });

  it('aynı noktayı taşıyan iki approx ya da kesin kayda yakın approx yakınlık uyarısı vermez', () => {
    const result = run((f) => {
      Object.assign(f.venues[0], approxVenue());
      // Yerin kesin noktası da approx noktasında.
      f.places[0].lat = APPROX.lat;
      f.places[0].lon = APPROX.lon;
      f.venues.push({ ...f.venues[0], id: '23-ikinci', name: 'İkinci' });
    });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([
      `${WHERE_VENUE}.lat: mekânın koordinatı yok`,
      'venues[1] (23-ikinci).lat: mekânın koordinatı yok',
    ]);
  });
});
