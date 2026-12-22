// Ara'nın süzgeçleri: eşleşme, kapsam verisi, görünürlük ve süzgeç değişikliği.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index';
import type { AtlasFile, AtlasFood, AtlasPlace, AtlasVenue } from '../data/atlas/types';
import { EMPTY_JOURNAL, addVisit } from './journal/model';
import { KIND_FILTERS, allHits, type AtlasSource } from './search';
import {
  DEFAULT_ATLAS_FILTERS,
  PRACTICAL_FILTERS,
  changeFilter,
  dropHiddenFilters,
  filterScope,
  filterVisibility,
  isDefaultAtlasFilters,
  isOnlyProvinceFiltered,
  matchesFilters,
  type AtlasFilters,
} from './searchFilters';

const ELAZIG = 23;
const MALATYA = 44;
const TUNCELI = 62;
// Gerçek veriye bağlı beklentiler (içerik değişince burası güncellenir).
const REAL = {
  practicalCount: 14,
  july: [
    'Buzluk Mağarası',
    'Elazığ Tahannebi Üzümü',
    'Elazığ Vişnesi',
    'Hazar Gölü',
    'Karaleylek Kanyonu',
    'Keban Biberi',
  ],
  tunceliDistricts: ['Merkez', 'Merkez / Ovacık', 'Merkez / Pülümür'],
};

const base = { sources: ['Örnek'], verifiedOn: '2026-12-22' };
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
const venue = (id: string, patch: Partial<AtlasVenue> = {}): AtlasVenue => ({
  ...base,
  id,
  name: id,
  district: 'Merkez',
  address: 'Adres',
  lat: null,
  lon: null,
  foods: [],
  why: 'Neden',
  ...patch,
});
const file = (province: number, parts: Partial<AtlasFile>): AtlasFile => ({
  schemaVersion: 2,
  province,
  updatedOn: '2026-12-22',
  contentLevel: 1,
  places: [],
  foods: [],
  venues: [],
  ...parts,
});

const SAMPLE: AtlasSource = {
  23: file(23, {
    places: [
      place('kale-merkez', { bestMonths: [5, 12], fee: 'ucretsiz', kids: 'uygun', access: 'uygun' }),
      place('gol-palu', { district: 'Palu', kind: 'gol', kids: 'dikkat', access: 'kismen', fee: 'ucretli', museumCard: true }),
      place('muze-palu', { district: 'Palu', kind: 'muze', access: 'uygun-degil', fee: 'ucretli', museumCard: false }),
    ],
    foods: [
      food('mense', { registered: true, registrationType: 'menşe', months: [12] }),
      food('mahrec', { registered: true, registrationType: 'mahreç', category: 'corba' }),
      food('geleneksel', { registered: true, registrationType: 'geleneksel', months: [6] }),
      food('tescilsiz'),
    ],
    venues: [venue('mekan-palu', { district: 'Palu' }), venue('mekan-merkez')],
  }),
  44: file(44, { places: [place('kale-malatya')], foods: [food('malatya-lezzet')], venues: [venue('malatya-mekan')] }),
};

const filters = (patch: Partial<AtlasFilters>): AtlasFilters => ({ ...DEFAULT_ATLAS_FILTERS, ...patch });
const idsOf = (patch: Partial<AtlasFilters>, month = 12, journal = EMPTY_JOURNAL) =>
  allHits(SAMPLE)
    .filter((hit) => matchesFilters(hit, filters(patch), journal, month))
    .map((hit) => hit.record.id);

describe('matchesFilters', () => {
  it('varsayılan süzgeç her kaydı geçirir', () => {
    expect(idsOf({})).toHaveLength(allHits(SAMPLE).length);
  });

  it('ilçe yalnızca yer ve mekân getirir', () => {
    expect(idsOf({ province: 23, district: 'Palu' })).toEqual(['gol-palu', 'muze-palu', 'mekan-palu']);
  });

  it('yer türü ve lezzet türü yalnızca kendi türünü getirir', () => {
    expect(idsOf({ placeKind: 'kale' })).toEqual(['kale-merkez', 'kale-malatya']);
    expect(idsOf({ foodCategory: 'corba' })).toEqual(['mahrec']);
  });

  it('tescilin altı değeri', () => {
    const inElazig = (registration: AtlasFilters['registration']) => idsOf({ province: 23, registration });
    expect(inElazig('all')).toHaveLength(9);
    expect(inElazig('registered')).toEqual(['mense', 'mahrec', 'geleneksel']);
    expect(inElazig('menşe')).toEqual(['mense']);
    expect(inElazig('mahreç')).toEqual(['mahrec']);
    expect(inElazig('geleneksel')).toEqual(['geleneksel']);
    expect(inElazig('unregistered')).toEqual(['tescilsiz']);
  });

  it('bu ay, verilen aya göre yer ve lezzet getirir', () => {
    expect(idsOf({ thisMonth: true }, 12)).toEqual(['kale-merkez', 'mense']);
    expect(idsOf({ thisMonth: true }, 6)).toEqual(['geleneksel']);
    expect(idsOf({ thisMonth: true }, 1)).toEqual([]);
  });

  it('pratik süzgeçler yalnızca bilgisi yazılmış ve uygun yeri getirir', () => {
    expect(idsOf({ free: true })).toEqual(['kale-merkez']);
    expect(idsOf({ museumCard: true })).toEqual(['gol-palu']);
    expect(idsOf({ kids: true })).toEqual(['kale-merkez']);
    expect(idsOf({ accessible: true })).toEqual(['kale-merkez']);
  });

  it('durum deftere bakar', () => {
    const visited = addVisit(EMPTY_JOURNAL, 'yer', 'gol-palu', '2026-10-01');
    const journal = { ...visited, entries: { ...visited.entries, 'lezzet:mense': { wish: '2026-12-01' } } };
    expect(idsOf({ status: 'marked' }, 12, journal)).toEqual(['gol-palu']);
    expect(idsOf({ status: 'wished' }, 12, journal)).toEqual(['mense']);
    expect(idsOf({ status: 'unmarked' }, 12, journal)).toHaveLength(allHits(SAMPLE).length - 1);
  });

  it('süzgeçler birlikte uygulanır; türü ortak olmayanlar boş sonuç verir', () => {
    expect(idsOf({ province: 23, kind: 'yer', district: 'Merkez', free: true, thisMonth: true })).toEqual(['kale-merkez']);
    expect(idsOf({ province: 23, kind: 'mekan', district: 'Palu' })).toEqual(['mekan-palu']);
    expect(idsOf({ province: 23, district: 'Palu', registration: 'registered' })).toEqual([]);
    expect(idsOf({ free: true, registration: 'registered' })).toEqual([]);
  });
});

describe('varsayılan denetimi', () => {
  it('her alan tek başına varsayılanı bozar; yalnızca il ayrıca tanınır', () => {
    expect(isDefaultAtlasFilters({ ...DEFAULT_ATLAS_FILTERS })).toBe(true);
    const changes: Partial<AtlasFilters>[] = [
      { district: 'Palu' },
      { kind: 'yer' },
      { placeKind: 'gol' },
      { foodCategory: 'bal' },
      { status: 'wished' },
      { registration: 'registered' },
      ...PRACTICAL_FILTERS.map((filter) => ({ [filter]: true })),
    ];
    for (const patch of changes) {
      expect(isDefaultAtlasFilters(filters(patch)), JSON.stringify(patch)).toBe(false);
      expect(isOnlyProvinceFiltered(filters({ ...patch, province: 23 })), JSON.stringify(patch)).toBe(false);
    }
    expect(isDefaultAtlasFilters(filters({ province: 23 }))).toBe(false);
    expect(isOnlyProvinceFiltered(filters({ province: 23 }))).toBe(true);
  });
});

describe('filterScope', () => {
  it('Aralık: Bu ay ve Ücretsiz yalnızca Tüm iller ve Elazığ kapsamında eşleşir', () => {
    for (const province of ['all', ELAZIG] as const) {
      const scope = filterScope(province, 12);
      expect(scope.practical).toEqual(['thisMonth', 'free']);
      expect(scope.practicalCount).toBe(REAL.practicalCount);
    }
    const malatya = filterScope(MALATYA, 12);
    expect(malatya.practical).toEqual([]);
    expect(malatya.practicalCount).toBe(0);
  });

  it('Temmuz: Bu ay Elazığ’da altı kayıt bulur', () => {
    expect(filterScope(ELAZIG, 7).practical).toContain('thisMonth');
    const found = allHits(atlasByPlate)
      .filter((hit) => matchesFilters(hit, filters({ province: ELAZIG, thisMonth: true }), EMPTY_JOURNAL, 7))
      .map((hit) => hit.record.name);
    expect(found.sort()).toEqual([...REAL.july].sort());
  });

  it('tek uygun kayıt süzgeci eşleştirir; yalnızca "dikkat" yazılıysa eşleştirmez', () => {
    const only = (kids: AtlasPlace['kids']) => ({ 23: file(23, { places: [place('a'), place('b', { kids })] }) });
    expect(filterScope(23, 1, only('uygun')).practical).toEqual(['kids']);
    expect(filterScope(23, 1, only('dikkat')).practical).toEqual([]);
    expect(filterScope(23, 1, only('dikkat')).practicalCount).toBe(1);
    expect(filterScope(23, 12, SAMPLE).practical).toEqual([...PRACTICAL_FILTERS]);
    // Üç yer ve mevsimi yazılı iki lezzet; bir kayıt bir kez sayılır.
    expect(filterScope(23, 12, SAMPLE).practicalCount).toBe(5);
  });

  it('ilçeler ada göre, yinelemesiz ve kayıtta yazıldığı gibidir; il seçili değilken yoktur', () => {
    const sample = {
      23: file(23, {
        places: [place('a', { district: 'Şahin' }), place('b', { district: 'Çay' }), place('c', { district: 'Şahin' })],
        venues: [venue('d', { district: 'Ilıca' }), venue('e', { district: 'İnce' }), venue('f', { district: 'Dere' })],
      }),
    };
    expect(filterScope(23, 1, sample).districts).toEqual(['Çay', 'Dere', 'Ilıca', 'İnce', 'Şahin']);
    expect(filterScope('all', 1, sample).districts).toEqual([]);
    const tunceli = filterScope(TUNCELI, 1).districts;
    expect(tunceli.filter((district) => district.startsWith('Merkez'))).toEqual(REAL.tunceliDistricts);
  });

  it('türler, geleneksel ürün adı ve öncelik kapsamdan okunur', () => {
    const elazig = filterScope(23, 1, SAMPLE);
    expect([...elazig.placeKinds].sort()).toEqual(['gol', 'kale', 'muze']);
    expect([...elazig.foodCategories].sort()).toEqual(['corba', 'yemek']);
    expect(elazig.hasTraditional).toBe(true);
    const malatya = filterScope(44, 1, SAMPLE);
    expect(malatya.placeKinds).toEqual(['kale']);
    expect(malatya.hasTraditional).toBe(false);
    expect(filterScope(ELAZIG, 1).hasPriority).toBe(true);
    expect(filterScope(MALATYA, 1).hasPriority).toBe(false);
    expect(filterScope(99, 1, SAMPLE)).toMatchObject({ districts: [], placeKinds: [], practicalCount: 0 });
  });
});

describe('filterVisibility', () => {
  const scope = filterScope(23, 12, SAMPLE);

  it('tür süzgecine göre çizilecek gruplar', () => {
    const all = filterVisibility('all', scope);
    expect(all.districts).toEqual(['Merkez', 'Palu']);
    expect(all.placeKinds).toEqual([]);
    expect(all.foodCategories).toEqual([]);
    expect(all.registrations).toEqual(['registered', 'menşe', 'mahreç', 'geleneksel', 'unregistered']);
    expect(all.practical).toEqual([...PRACTICAL_FILTERS]);

    const places = filterVisibility('yer', scope);
    expect(places.districts).toEqual(['Merkez', 'Palu']);
    expect(places.placeKinds).toEqual(scope.placeKinds);
    expect(places.registrations).toEqual([]);
    expect(places.practical).toEqual([...PRACTICAL_FILTERS]);

    const foods = filterVisibility('lezzet', scope);
    expect(foods.districts).toEqual([]);
    expect(foods.foodCategories).toEqual(scope.foodCategories);
    expect(foods.registrations).toHaveLength(5);
    expect(foods.practical).toEqual(['thisMonth']);

    const venues = filterVisibility('mekan', scope);
    expect(venues).toEqual({
      districts: ['Merkez', 'Palu'],
      placeKinds: [],
      foodCategories: [],
      registrations: [],
      practical: [],
    });
  });

  it('geleneksel ürün adı yalnızca kapsamda varsa; eşleşmeyen pratik süzgeç hiç çizilmez', () => {
    const malatya = filterVisibility('all', filterScope(44, 12, SAMPLE));
    expect(malatya.registrations).toEqual(['registered', 'menşe', 'mahreç', 'unregistered']);
    expect(malatya.practical).toEqual([]);
    expect(filterVisibility('all', filterScope('all', 12)).registrations).not.toContain('geleneksel');
  });
});

describe('changeFilter', () => {
  const change = <K extends keyof AtlasFilters>(from: AtlasFilters, key: K, value: AtlasFilters[K]) =>
    changeFilter(from, key, value, 12, SAMPLE);
  const everyPractical = { thisMonth: true, free: true, museumCard: true, kids: true, accessible: true };
  const noPractical = { thisMonth: false, free: false, museumCard: false, kids: false, accessible: false };

  it('il değişince ilçe aynı adla yeni ilde olsa da sıfırlanır', () => {
    const real = changeFilter(filters({ province: ELAZIG, district: 'Merkez' }), 'province', MALATYA, 12);
    expect(real).toEqual(filters({ province: MALATYA }));
    expect(change(filters({ province: 23, district: 'Merkez' }), 'province', 44).district).toBe('all');
    expect(change(filters({ province: 23, district: 'Merkez' }), 'province', 'all').district).toBe('all');
    // Aynı il yeniden seçilirse değişiklik yoktur.
    const same = filters({ province: 23, district: 'Merkez' });
    expect(change(same, 'province', 23)).toBe(same);
  });

  it('il değişince yeni kapsamda görünmeyen süzgeçler sıfırlanır', () => {
    const from = filters({ province: 23, kind: 'yer', placeKind: 'gol', free: true, status: 'marked' });
    expect(change(from, 'province', 44)).toEqual(filters({ province: 44, kind: 'yer', status: 'marked' }));
    const traditional = filters({ province: 23, registration: 'geleneksel' });
    expect(change(traditional, 'province', 44).registration).toBe('all');
    expect(change(filters({ province: 23, registration: 'menşe' }), 'province', 44).registration).toBe('menşe');
  });

  it('tür Lezzetler olunca ilçe ve dört yer süzgeci sıfırlanır; tescil ve Bu ay kalır', () => {
    const from = filters({ province: 23, district: 'Palu', registration: 'menşe', ...everyPractical });
    expect(change(from, 'kind', 'lezzet')).toEqual(
      filters({ province: 23, kind: 'lezzet', registration: 'menşe', thisMonth: true }),
    );
  });

  it('tür Mekânlar olunca tescil ve beş pratik süzgeç sıfırlanır; ilçe kalır', () => {
    const from = filters({ province: 23, district: 'Palu', registration: 'menşe', ...everyPractical });
    expect(change(from, 'kind', 'mekan')).toEqual(
      filters({ province: 23, district: 'Palu', kind: 'mekan', ...noPractical }),
    );
  });

  it('tür değişince yer türü ve lezzet türü sıfırlanır', () => {
    for (const kind of ['all', 'lezzet', 'mekan'] as const) {
      expect(change(filters({ kind: 'yer', placeKind: 'gol' }), 'kind', kind).placeKind).toBe('all');
    }
    for (const kind of ['all', 'yer', 'mekan'] as const) {
      expect(change(filters({ kind: 'lezzet', foodCategory: 'corba' }), 'kind', kind).foodCategory).toBe('all');
    }
  });

  it('bütün il ve tür birleşimlerinde görünmeyen süzgeç varsayılandadır', () => {
    // Elazığ örneğinde her süzgeci dolu bir durumdan her il ve türe geçilir (gerçek atlas ve örnek veri).
    for (const source of [atlasByPlate, SAMPLE]) {
      const targets = ['all', ...Object.keys(source).map(Number)] as AtlasFilters['province'][];
      for (const province of targets) {
        const scope = filterScope(province, 12, source);
        for (const kind of KIND_FILTERS) {
          const full = filters({
            province: ELAZIG,
            district: 'Merkez',
            kind: 'yer',
            placeKind: 'gol',
            foodCategory: 'corba',
            registration: 'geleneksel',
            ...everyPractical,
          });
          const byProvinceLast = changeFilter(changeFilter(full, 'kind', kind, 12, source), 'province', province, 12, source);
          const byKindLast = changeFilter(changeFilter(full, 'province', province, 12, source), 'kind', kind, 12, source);
          for (const next of [byProvinceLast, byKindLast]) {
            const label = `${province}/${kind}`;
            expect([next.province, next.kind], label).toEqual([province, kind]);
            if (province === 'all' || kind === 'lezzet') expect(next.district, label).toBe('all');
            if (kind !== 'yer') expect(next.placeKind, label).toBe('all');
            if (kind !== 'lezzet') expect(next.foodCategory, label).toBe('all');
            if (kind === 'yer' || kind === 'mekan' || !scope.hasTraditional) expect(next.registration, label).toBe('all');
            for (const filter of PRACTICAL_FILTERS) {
              const shown =
                scope.practical.includes(filter) && kind !== 'mekan' && (kind !== 'lezzet' || filter === 'thisMonth');
              if (!shown) expect(next[filter], `${label}/${filter}`).toBe(false);
            }
          }
        }
      }
    }
  });

  it('görünmeyen değer hiç seçilemez; girdi değişmez', () => {
    const from = Object.freeze(filters({ province: 44 }));
    expect(change(from, 'free', true)).toEqual(from);
    expect(change(from, 'district', 'Palu')).toEqual(from);
    expect(change(from, 'district', 'Merkez')).toEqual(filters({ province: 44, district: 'Merkez' }));
    expect(from).toEqual(filters({ province: 44 }));
  });

  it('ay değişince eşleşmesi kalmayan Bu ay süzgeci bırakılır; değişen yoksa aynı nesne döner', () => {
    const active = filters({ province: 23, thisMonth: true });
    expect(dropHiddenFilters(active, filterScope(23, 12, SAMPLE))).toBe(active);
    expect(dropHiddenFilters(active, filterScope(23, 1, SAMPLE))).toEqual(filters({ province: 23 }));
  });
});
