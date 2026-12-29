// Ara'nın süzgeçleri: eşleşme, kapsam verisi, görünürlük ve süzgeç değişikliği.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index';
import { atlasFor } from '../data/atlas/merged';
import { TUNCELI_SAMPLE } from '../data/atlas/sampleProvinces.testHelper';
import {
  FOOD_CATEGORIES,
  PLACE_KINDS,
  type AtlasFile,
  type AtlasFood,
  type AtlasPlace,
  type AtlasVenue,
} from '../data/atlas/types';
import { EMPTY_JOURNAL, addVisit } from './journal/model';
import { KIND_FILTERS, allHits, type AtlasSource, type ProvinceFilter, type RecordHit } from './search';
import {
  DEFAULT_ATLAS_FILTERS,
  PRACTICAL_FILTERS,
  REGISTRATION_OPTIONS,
  changeFilter,
  dropHiddenFilters,
  filterScope,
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
  july: [
    'Buzluk Mağarası',
    'Elazığ Tahannebi Üzümü',
    'Elazığ Vişnesi',
    'Hazar Gölü',
    'Karaleylek Kanyonu',
    'Keban Biberi',
  ],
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
  // Aralık'ta gidilen ücretsiz bir yer yalnızca Elazığ'dadır; Malatya'nın hiçbir kaydında bilgi yazılı değildir.
  const partial: AtlasSource = {
    [ELAZIG]: file(ELAZIG, { places: [place('kale', { bestMonths: [12], fee: 'ucretsiz' }), place('gol')], foods: [food('kofte', { months: [7] })] }),
    [MALATYA]: file(MALATYA, { places: [place('han')], foods: [food('kayisi')] }),
  };

  it('Aralık: Bu ay ve Ücretsiz yalnızca Tüm iller ve Elazığ kapsamında eşleşir', () => {
    for (const province of ['all', ELAZIG] as const) {
      const scope = filterScope(province, 12, partial);
      expect(scope.visible.all.practical).toEqual(['thisMonth', 'free']);
      expect(scope.visible.all.practicalCount).toBe(2);
    }
    const malatya = filterScope(MALATYA, 12, partial).visible.all;
    expect(malatya.practical).toEqual([]);
    expect(malatya.practicalCount).toBe(0);
  });

  it('gerçek veride Ücretsiz ve Müzekart, tam olarak bilgisi il dosyasında yazan illerde görünür ve o kayıtları bulur', () => {
    const files = Object.values(atlasByPlate);
    const written = {
      free: files.flatMap(({ places }) => places.filter(({ fee }) => fee === 'ucretsiz')),
      museumCard: files.flatMap(({ places }) => places.filter(({ museumCard }) => museumCard === true)),
    };
    for (const filter of ['free', 'museumCard'] as const) {
      const ids = new Set(written[filter].map(({ id }) => id));
      const shownIn = files.map(({ province }) => province).filter((province) => filterScope(province, 12, atlasByPlate).visible.yer.practical.includes(filter));
      expect(shownIn, filter).toEqual(files.filter(({ places }) => places.some(({ id }) => ids.has(id))).map(({ province }) => province));
      // Ücret bilgisi içeriği tamamlanan ille sınırlı değildir.
      expect(shownIn.filter((province) => province !== ELAZIG).length, filter).toBeGreaterThan(1);
      expect(filterScope('all', 12, atlasByPlate).visible.all.practical, filter).toContain(filter);
      const found = allHits(atlasByPlate).filter((hit) => matchesFilters(hit, filters({ [filter]: true }), EMPTY_JOURNAL, 12));
      expect(new Set(found.map(({ record }) => record.id)), filter).toEqual(ids);
    }
  });

  it('Bu ay yalnızca seçili türde eşleşen kayıt varken görünür', () => {
    // Yalnızca Elazığ dosyası: öteki illere ay yazılınca değişmez.
    const elazigOnly = { [ELAZIG]: atlasByPlate[ELAZIG] };
    for (const province of ['all', ELAZIG] as const) {
      const shownIn = (month: number) => {
        const { visible } = filterScope(province, month, elazigOnly);
        return KIND_FILTERS.filter((kind) => visible[kind].practical.includes('thisMonth'));
      };
      // Aralık'ta yalnızca yer, Eylül'de yalnızca lezzet, Temmuz'da ikisi de vardır.
      expect(shownIn(12)).toEqual(['all', 'yer']);
      expect(shownIn(9)).toEqual(['all', 'lezzet']);
      expect(shownIn(7)).toEqual(['all', 'yer', 'lezzet']);
    }
  });

  it('bilgisi yazılı kayıtlar seçili türe göre sayılır', () => {
    const countsIn = (province: ProvinceFilter, source: AtlasSource) => {
      const { visible } = filterScope(province, 12, source);
      return Object.fromEntries(KIND_FILTERS.map((kind) => [kind, visible[kind].practicalCount]));
    };
    for (const province of ['all', 23] as const) {
      expect(countsIn(province, SAMPLE)).toEqual({ all: 5, yer: 3, lezzet: 2, mekan: 0 });
    }
    // Gerçek veri: sayı doğrudan il dosyalarının alanlarından.
    const isWritten = (record: object, fields: readonly string[]) => fields.some((field) => Object.hasOwn(record, field));
    for (const province of ['all', ELAZIG, MALATYA] as const) {
      const files = Object.values(atlasByPlate).filter((item) => province === 'all' || item.province === province);
      const yer = files.flatMap(({ places }) => places.filter((item) => isWritten(item, ['bestMonths', 'fee', 'museumCard', 'kids', 'access']))).length;
      const lezzet = files.flatMap(({ foods }) => foods.filter((item) => isWritten(item, ['months']))).length;
      expect(countsIn(province, atlasByPlate), String(province)).toEqual({ all: yer + lezzet, yer, lezzet, mekan: 0 });
    }
    // Beş alanın her biri tek başına yeter; olumsuz değer de bilgidir.
    const infos: Partial<AtlasPlace>[] = [
      { bestMonths: [5] },
      { fee: 'ucretli' },
      { museumCard: false },
      { museumCard: true },
      { kids: 'dikkat' },
      { access: 'uygun-degil' },
    ];
    for (const info of infos) {
      const source = { 23: file(23, { places: [place('a', info), place('b')] }) };
      expect(filterScope(23, 1, source).visible.all.practicalCount, JSON.stringify(info)).toBe(1);
    }
  });

  it('Temmuz: Bu ay Elazığ’da altı kayıt bulur', () => {
    expect(filterScope(ELAZIG, 7, atlasByPlate).visible.all.practical).toContain('thisMonth');
    const found = allHits(atlasByPlate)
      .filter((hit) => matchesFilters(hit, filters({ province: ELAZIG, thisMonth: true }), EMPTY_JOURNAL, 7))
      .map((hit) => hit.record.name);
    expect(found.sort()).toEqual([...REAL.july].sort());
  });

  it('tek uygun kayıt süzgeci eşleştirir; yalnızca "dikkat" yazılıysa eşleştirmez', () => {
    const only = (kids: AtlasPlace['kids']) => ({ 23: file(23, { places: [place('a'), place('b', { kids })] }) });
    expect(filterScope(23, 1, only('uygun')).visible.all.practical).toEqual(['kids']);
    expect(filterScope(23, 1, only('dikkat')).visible.all).toMatchObject({ practical: [], practicalCount: 1 });
    expect(filterScope(23, 12, SAMPLE).visible.all.practical).toEqual([...PRACTICAL_FILTERS]);
    // Üç yer ve mevsimi yazılı iki lezzet; bir kayıt bir kez sayılır.
    expect(filterScope(23, 12, SAMPLE).visible.all.practicalCount).toBe(5);
  });

  it('ilçeler ada göre, yinelemesiz ve kayıtta yazıldığı gibidir; il seçili değilken yoktur', () => {
    const sample = {
      23: file(23, {
        places: [place('a', { district: 'Şahin' }), place('b', { district: 'Çay' }), place('c', { district: 'Şahin' })],
        venues: [venue('d', { district: 'Ilıca' }), venue('e', { district: 'İnce' }), venue('f', { district: 'Dere' })],
      }),
    };
    const { visible } = filterScope(23, 1, sample);
    expect(visible.all.districts).toEqual(['Çay', 'Dere', 'Ilıca', 'İnce', 'Şahin']);
    // Tür seçiliyken yalnızca o türün ilçeleri.
    expect(visible.yer.districts).toEqual(['Çay', 'Şahin']);
    expect(visible.mekan.districts).toEqual(['Dere', 'Ilıca', 'İnce']);
    expect(visible.lezzet.districts).toEqual([]);
    for (const kind of KIND_FILTERS) {
      expect(filterScope('all', 1, sample).visible[kind].districts).toEqual([]);
    }
    const tunceli = filterScope(TUNCELI, 1, { [TUNCELI]: TUNCELI_SAMPLE }).visible.all.districts;
    expect(tunceli).toEqual(['Merkez', 'Merkez / Ovacık', 'Merkez / Pülümür', 'Ovacık', 'Pülümür']);
  });

  it('çip sayısı, aynı il ve türde o süzgeç tek başına açılınca bulunan kayıt sayısıdır; sıfır olan çip gizlidir', () => {
    for (const province of ['all', ELAZIG, MALATYA] as const) {
      for (const month of [7, 12]) {
        const { visible } = filterScope(province, month, atlasByPlate);
        for (const kind of KIND_FILTERS) {
          for (const filter of PRACTICAL_FILTERS) {
            const found = allHits(atlasByPlate).filter((hit) =>
              matchesFilters(hit, filters({ province, kind, [filter]: true }), EMPTY_JOURNAL, month),
            );
            const label = `${province}/${month}/${kind}/${filter}`;
            expect(visible[kind].practicalCounts[filter], label).toBe(found.length);
            expect(visible[kind].practical.includes(filter), label).toBe(found.length > 0);
          }
        }
      }
    }
  });

  it('türler ve öncelik kapsamdan okunur', () => {
    const elazig = filterScope(23, 1, SAMPLE);
    expect([...elazig.visible.yer.placeKinds].sort()).toEqual(['gol', 'kale', 'muze']);
    expect([...elazig.visible.lezzet.foodCategories].sort()).toEqual(['corba', 'yemek']);
    expect(filterScope(44, 1, SAMPLE).visible.yer.placeKinds).toEqual(['kale']);
    expect(filterScope(ELAZIG, 1, atlasByPlate).hasPriority).toBe(true);
    expect(filterScope(MALATYA, 1, SAMPLE).hasPriority).toBe(false);
    expect(filterScope(99, 1, SAMPLE).visible.yer).toMatchObject({ districts: [], placeKinds: [], practicalCount: 0 });
  });

  it('önceliği yazılı tek kayıt yeter; yer, lezzet ya da mekân olabilir', () => {
    const priority = { priority: 'mutlaka' } as const;
    const parts: Partial<AtlasFile>[] = [
      { places: [place('a', priority)] },
      { foods: [food('a', priority)] },
      { venues: [venue('a', priority)] },
    ];
    const plain = { places: [place('b')], foods: [food('b')], venues: [venue('b')] };
    expect(filterScope(23, 1, { 23: file(23, plain) }).hasPriority).toBe(false);
    for (const part of parts) {
      expect(filterScope(23, 1, { 23: file(23, { ...plain, ...part }) }).hasPriority, Object.keys(part)[0]).toBe(true);
    }
  });
});

describe('görünen seçenekler', () => {
  const { visible } = filterScope(23, 12, SAMPLE);

  it('tür süzgecine göre çizilecek gruplar', () => {
    const { all, yer: places, lezzet: foods, mekan: venues } = visible;
    expect(all.districts).toEqual(['Merkez', 'Palu']);
    expect(all.placeKinds).toEqual([]);
    expect(all.foodCategories).toEqual([]);
    expect(all.registrations).toEqual(['registered', 'menşe', 'mahreç', 'geleneksel', 'unregistered']);
    expect(all.practical).toEqual([...PRACTICAL_FILTERS]);

    expect(places.districts).toEqual(['Merkez', 'Palu']);
    expect([...places.placeKinds].sort()).toEqual(['gol', 'kale', 'muze']);
    expect(places.foodCategories).toEqual([]);
    expect(places.registrations).toEqual([]);
    expect(places.practical).toEqual([...PRACTICAL_FILTERS]);

    expect(foods.districts).toEqual([]);
    expect(foods.placeKinds).toEqual([]);
    expect([...foods.foodCategories].sort()).toEqual(['corba', 'yemek']);
    expect(foods.registrations).toHaveLength(5);
    expect(foods.practical).toEqual(['thisMonth']);

    expect(venues).toEqual({
      districts: ['Merkez', 'Palu'],
      placeKinds: [],
      foodCategories: [],
      registrations: [],
      practical: [],
      practicalCounts: { thisMonth: 0, free: 0, museumCard: 0, kids: 0, accessible: 0 },
      practicalCount: 0,
    });
  });

  it('tescil seçeneği yalnızca kapsamda eşleşen lezzet varsa; hiç yoksa grup yoktur', () => {
    const registrationsOf = (...foods: AtlasFood[]) => {
      const shown = filterScope(23, 1, { 23: file(23, { places: [place('a')], foods }) }).visible;
      expect(shown.lezzet.registrations).toEqual(shown.all.registrations);
      return shown.all.registrations;
    };
    expect(registrationsOf()).toEqual([]);
    expect(registrationsOf(food('a'))).toEqual(['unregistered']);
    expect(registrationsOf(food('a', { registered: true }))).toEqual(['registered']);
    for (const type of ['menşe', 'mahreç', 'geleneksel'] as const) {
      expect(registrationsOf(food('a', { registered: true, registrationType: type }))).toEqual(['registered', type]);
    }
    expect(filterScope('all', 12, atlasByPlate).visible.all.registrations).toEqual(['registered', 'menşe', 'mahreç', 'unregistered']);
  });

  // Kural iki yönlü sınanır: görünen boş sonuç vermez, kayıt bulacak olan gizlenmez.
  it('gerçek veride her il, ay ve türde tam olarak tek başına kayıt bulan seçenekler görünür', () => {
    const everything = allHits(atlasByPlate);
    const provinceOptions: ProvinceFilter[] = ['all', ...Object.keys(atlasByPlate).map(Number)];
    expect(provinceOptions).toHaveLength(82);
    let shownCount = 0;
    for (const province of provinceOptions) {
      const hits = everything.filter(({ plate }) => province === 'all' || plate === province);
      const districts = [...new Set(hits.flatMap((hit) => (hit.type === 'lezzet' ? [] : (hit.record.district ?? []))))];
      for (let month = 1; month <= 12; month += 1) {
        const scope = filterScope(province, month, atlasByPlate);
        for (const kind of KIND_FILTERS) {
          const shown = scope.visible[kind];
          const candidates: [Partial<AtlasFilters>, boolean][] = [
            ...(province === 'all' ? [] : districts).map((district): [Partial<AtlasFilters>, boolean] => [
              { district },
              shown.districts.includes(district),
            ]),
            ...(kind === 'yer' ? PLACE_KINDS : []).map((placeKind): [Partial<AtlasFilters>, boolean] => [
              { placeKind },
              shown.placeKinds.includes(placeKind),
            ]),
            ...(kind === 'lezzet' ? FOOD_CATEGORIES : []).map((foodCategory): [Partial<AtlasFilters>, boolean] => [
              { foodCategory },
              shown.foodCategories.includes(foodCategory),
            ]),
            ...REGISTRATION_OPTIONS.map((registration): [Partial<AtlasFilters>, boolean] => [
              { registration },
              shown.registrations.includes(registration),
            ]),
            ...PRACTICAL_FILTERS.map((filter): [Partial<AtlasFilters>, boolean] => [
              { [filter]: true },
              shown.practical.includes(filter),
            ]),
          ];
          const seen = candidates.filter(([, visibleNow]) => visibleNow).length;
          const lists = [shown.districts, shown.placeKinds, shown.foodCategories, shown.registrations, shown.practical];
          // Adaylar arasında olmayan bir seçenek çizilmesin.
          expect(seen, `${province}/${month}/${kind}`).toBe(lists.reduce((sum, list) => sum + list.length, 0));
          shownCount += seen;
          for (const [patch, visibleNow] of candidates) {
            const used = filters({ province, kind, ...patch });
            const finds = hits.some((hit) => matchesFilters(hit, used, EMPTY_JOURNAL, month));
            if (finds !== visibleNow || (visibleNow && dropHiddenFilters(used, scope) !== used)) {
              expect.fail(`${province}/${month}/${kind}/${JSON.stringify(patch)}: bulur ${finds}, görünür ${visibleNow}`);
            }
          }
        }
      }
    }
    expect(shownCount).toBeGreaterThan(10000);
  });
});

describe('changeFilter', () => {
  const change = <K extends keyof AtlasFilters>(from: AtlasFilters, key: K, value: AtlasFilters[K]) =>
    changeFilter(from, key, value, 12, SAMPLE);
  const everyPractical = { thisMonth: true, free: true, museumCard: true, kids: true, accessible: true };
  const noPractical = { thisMonth: false, free: false, museumCard: false, kids: false, accessible: false };

  it('il değişince ilçe aynı adla yeni ilde olsa da sıfırlanır', () => {
    const real = changeFilter(filters({ province: ELAZIG, district: 'Merkez' }), 'province', MALATYA, 12, atlasByPlate);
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
    // Yeni ilde tescilli lezzet yok, tescilsiz var.
    expect(change(filters({ province: 23, registration: 'menşe' }), 'province', 44).registration).toBe('all');
    expect(change(filters({ province: 23, registration: 'unregistered' }), 'province', 44).registration).toBe('unregistered');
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

  it('tür değişince o türde karşılığı kalmayan ilçe, tescil ve Bu ay sıfırlanır; karşılığı olan kalır', () => {
    const source: AtlasSource = {
      23: file(23, {
        places: [place('yer', { district: 'Palu', bestMonths: [12] })],
        foods: [food('lezzet', { months: [6] })],
        venues: [venue('mekan', { district: 'Keban' })],
      }),
    };
    const turn = (patch: Partial<AtlasFilters>, kind: AtlasFilters['kind'], month = 12) =>
      changeFilter(filters({ province: 23, ...patch }), 'kind', kind, month, source);
    expect(turn({ district: 'Keban' }, 'yer').district).toBe('all');
    expect(turn({ district: 'Palu' }, 'yer').district).toBe('Palu');
    expect(turn({ district: 'Palu' }, 'mekan').district).toBe('all');
    expect(turn({ district: 'Keban' }, 'mekan').district).toBe('Keban');
    expect(turn({ thisMonth: true }, 'lezzet').thisMonth).toBe(false);
    expect(turn({ thisMonth: true }, 'yer').thisMonth).toBe(true);
    expect(turn({ thisMonth: true }, 'yer', 6).thisMonth).toBe(false);
    expect(turn({ thisMonth: true }, 'lezzet', 6).thisMonth).toBe(true);
    expect(turn({ registration: 'unregistered' }, 'yer').registration).toBe('all');
    expect(turn({ registration: 'unregistered' }, 'lezzet').registration).toBe('unregistered');
    // Gerçek veri: Aralık'ta Elazığ'da mevsimi gelen lezzet yok.
    const real = filters({ province: ELAZIG, thisMonth: true });
    expect(changeFilter(real, 'kind', 'lezzet', 12, atlasByPlate)).toEqual(filters({ province: ELAZIG, kind: 'lezzet' }));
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
            const shown = scope.visible[kind];
            if (!shown.registrations.includes('geleneksel')) expect(next.registration, label).toBe('all');
            for (const filter of PRACTICAL_FILTERS) {
              if (!shown.practical.includes(filter)) expect(next[filter], `${label}/${filter}`).toBe(false);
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

describe('kendi eklediğin yer', () => {
  const source = atlasFor({ own: { 'yer:kmja3kb12': { name: 'Dedemin bağı', province: 23, district: 'Arıcak' } } });
  const hit = allHits(source).find(({ record }) => record.id === 'kmja3kb12') as RecordHit;

  it('tescil ve pratik süzgeçlerin hiçbirine uymaz; kapsamın mevsim ve pratik bilgisini değiştirmez', () => {
    const matches = (patch: Partial<AtlasFilters>) => matchesFilters(hit, { ...DEFAULT_ATLAS_FILTERS, ...patch }, EMPTY_JOURNAL, 7);
    expect(matches({ province: 23, district: 'Arıcak', kind: 'yer', placeKind: 'diger', status: 'unmarked' })).toBe(true);
    expect(REGISTRATION_OPTIONS.filter((registration) => matches({ registration }))).toEqual([]);
    expect(PRACTICAL_FILTERS.filter((filter) => matches({ [filter]: true }))).toEqual([]);
    const [merged, atlasOnly] = [source, atlasByPlate].map((used) => filterScope(23, 7, used).visible.yer);
    expect({ ...merged, districts: [], placeKinds: [] }).toEqual({ ...atlasOnly, districts: [], placeKinds: [] });
    expect(merged.districts).toContain('Arıcak');
    expect(atlasOnly.districts).not.toContain('Arıcak');
  });

  it('yalnızca kendi yerinin ilçesi seçilince süzgeç bırakılmaz', () => {
    const inProvince = { ...DEFAULT_ATLAS_FILTERS, province: 23, kind: 'yer' as const };
    expect(changeFilter(inProvince, 'district', 'Arıcak', 7, source).district).toBe('Arıcak');
    expect(changeFilter(inProvince, 'district', 'Arıcak', 7, atlasByPlate).district).toBe('all');
  });
});
