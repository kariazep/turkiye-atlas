// İl sayfasının sıralama ve ilçe seçenekleri: Elazığ'ın gerçek verisiyle ve küçük örneklerle.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index.ts';
import { getAtlas, sortByName } from '../data/atlas/lookup';
import { atlasFor } from '../data/atlas/merged';
import { MALATYA_SAMPLE, TUNCELI_SAMPLE } from '../data/atlas/sampleProvinces.testHelper';
import { VENUE_KINDS, type AtlasFile, type AtlasFood, type AtlasPlace, type AtlasVenue } from '../data/atlas/types';
import { strings } from '../strings';
import {
  PROVINCE_SORTS,
  activeSort,
  arrangeRecords,
  districtChoices,
  inDistrict,
  sectionRecords,
  sortChoices,
  type SectionGroup,
} from './provinceSort';

const ELAZIG = getAtlas(23, atlasByPlate) as AtlasFile;
const CENTER = { lat: 38.6748, lon: 39.2225 };

const ELAZIG_DISTRICTS = [
  ['Ağın', 2],
  ['Baskil', 3],
  ['Karakoçan', 1],
  ['Keban', 2],
  ['Merkez', 14],
  ['Palu', 3],
  ['Sivrice', 2],
];

const place = (id: string, patch: Partial<AtlasPlace> = {}): AtlasPlace => ({
  id,
  name: id,
  district: 'Merkez',
  kind: 'kale',
  lat: 38,
  lon: 39,
  why: '',
  sources: [],
  verifiedOn: '2026-12-01',
  ...patch,
});
const withPlaces = (...places: AtlasPlace[]) => sectionRecords({ ...ELAZIG, places }, 'gezilecek');
// Verilen türlerde birer lezzet.
const withFoods = (...categories: AtlasFood['category'][]) =>
  sectionRecords({ ...ELAZIG, foods: categories.map((category) => ({ ...ELAZIG.foods[0], id: category, name: category, category })) }, 'lezzetler');

const sizes = (groups: SectionGroup[]) => groups.map(({ name, items }) => [name, items.length]);
const namesOf = (groups: SectionGroup[]) => groups.map(({ items }) => items.map(({ found }) => found.record.name));

describe('sunulan sıralamalar', () => {
  it('Elazığ: bölümün verisine göre; "Yakından uzağa" yalnızca konumla ve lezzetler dışında', () => {
    const places = sectionRecords(ELAZIG, 'gezilecek');
    const foods = sectionRecords(ELAZIG, 'lezzetler');
    const venues = sectionRecords(ELAZIG, 'mekanlar');
    expect(sortChoices(places, false)).toEqual(['byName', 'byDistrict', 'byKind', 'byPriority']);
    expect(sortChoices(foods, false)).toEqual(['byName', 'byKind', 'byPriority']);
    expect(sortChoices(venues, false)).toEqual(['byName', 'byDistrict', 'byKind']);
    expect(sortChoices(places, true)).toEqual(['byDistance', 'byName', 'byDistrict', 'byKind', 'byPriority']);
    expect(sortChoices(foods, true)).toEqual(['byName', 'byKind', 'byPriority']);
    expect(sortChoices(venues, true)).toEqual(['byDistance', 'byName', 'byDistrict', 'byKind']);
    // Kayıtların hepsi tek ilçedeyse "İlçeye göre" sunulmaz.
    expect(sortChoices(inDistrict(venues, 'Merkez'), false)).toEqual(['byName', 'byKind']);
  });

  it('önceliği yazılmamış ilde "Önerilen önce" yoktur', () => {
    expect(sortChoices(sectionRecords(MALATYA_SAMPLE, 'gezilecek'), false)).toEqual(['byName', 'byDistrict', 'byKind']);
  });

  it('tek grup oluşturan sıralama sunulmaz', () => {
    expect(sortChoices(withPlaces(place('a'), place('b')), false)).toEqual(['byName']);
    expect(sortChoices(withPlaces(place('a', { priority: 'mutlaka' }), place('b', { priority: 'mutlaka' })), false)).toEqual(['byName']);
    expect(sortChoices(withPlaces(place('a', { priority: 'mutlaka' }), place('b')), false)).toEqual(['byName', 'byPriority']);
  });

  it('"Ne alınır"da kayıt sırası ve ilçe seçimi yoktur', () => {
    expect(sectionRecords(ELAZIG, 'alinir')).toEqual([]);
  });
});

describe('geçerli sıralama', () => {
  it('seçim yokken konum varsa yakından uzağa, yoksa ada göre', () => {
    expect(activeSort(undefined, ['byDistance', 'byName', 'byKind'])).toBe('byDistance');
    expect(activeSort(undefined, ['byName', 'byKind'])).toBe('byName');
  });

  it('sunulan seçim geçerlidir, sunulmayan seçimde açılış sırası kullanılır', () => {
    expect(activeSort('byName', ['byDistance', 'byName'])).toBe('byName');
    expect(activeSort('byPriority', ['byDistance', 'byName'])).toBe('byDistance');
    expect(activeSort('byDistance', ['byName', 'byKind'])).toBe('byName');
  });
});

describe('ilçeler', () => {
  it('Elazığ, Gezilecek: ada göre, sayılarıyla', () => {
    const options = districtChoices(sectionRecords(ELAZIG, 'gezilecek'));
    expect(options.map(({ district, count }) => [district, count])).toEqual(ELAZIG_DISTRICTS);
  });

  it('lezzetlerde ve tek ilçeli bölümde yoktur', () => {
    expect(districtChoices(sectionRecords(ELAZIG, 'lezzetler'))).toEqual([]);
    const venues = sectionRecords(ELAZIG, 'mekanlar');
    expect(districtChoices(venues)).toHaveLength(2);
    expect(districtChoices(inDistrict(venues, 'Merkez'))).toEqual([]);
  });

  it('iki ilçe sayan ilçe değeri kayıtta yazıldığı gibi ayrı seçenek ve ayrı gruptur', () => {
    const records = sectionRecords(TUNCELI_SAMPLE, 'gezilecek');
    const options = districtChoices(records).map(({ district }) => district);
    expect(options).toEqual(expect.arrayContaining(['Merkez', 'Merkez / Ovacık', 'Merkez / Pülümür', 'Ovacık', 'Pülümür']));
    expect(arrangeRecords(records, 'byDistrict', null).map(({ name }) => name)).toEqual(options);
    expect(inDistrict(records, 'Merkez / Ovacık')).toHaveLength(1);
  });

  it('süzme yalnızca seçilen ilçeyi bırakır; null bütün kayıtları verir', () => {
    const records = sectionRecords(ELAZIG, 'gezilecek');
    const palu = inDistrict(records, 'Palu');
    expect(palu.map(({ record }) => (record as AtlasPlace).district)).toEqual(['Palu', 'Palu', 'Palu']);
    expect(inDistrict(records, null)).toEqual(records);
  });
});

describe('dizme', () => {
  it('ada göre ve yakından uzağa tek, adsız gruptur; mesafe konum varsa yazılır', () => {
    const records = sectionRecords(ELAZIG, 'gezilecek');
    const byName = arrangeRecords(records, 'byName', null);
    expect(sizes(byName)).toEqual([[null, ELAZIG.places.length]]);
    expect(namesOf(byName)[0]).toEqual(sortByName(ELAZIG.places).map(({ name }) => name));
    expect(byName[0].items.every(({ distanceKm }) => distanceKm === null)).toBe(true);
    const near = arrangeRecords(records, 'byDistance', CENTER);
    const distances = near[0].items.map(({ distanceKm }) => distanceKm as number);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    // Ada göre dizilen satır da mesafesini korur.
    const named = arrangeRecords(records, 'byName', CENTER);
    expect(namesOf(named)).toEqual(namesOf(byName));
    expect(named[0].items.every(({ distanceKm }) => distanceKm !== null)).toBe(true);
  });

  it('ilçeye göre: gruplar ve gruptaki kayıtlar ada göre', () => {
    const groups = arrangeRecords(sectionRecords(ELAZIG, 'gezilecek'), 'byDistrict', null);
    expect(sizes(groups)).toEqual(ELAZIG_DISTRICTS);
    for (const { name, items } of groups) {
      const expected = sortByName(ELAZIG.places.filter(({ district }) => district === name));
      expect(items.map(({ found }) => found.record)).toEqual(expected);
    }
  });

  it('türe göre: tür adının Türkçe sırası, "Diğer" sonda', () => {
    const records = withPlaces(
      place('a', { kind: 'diger' }),
      place('b', { kind: 'turbe' }),
      place('c', { kind: 'cami' }),
      place('d', { kind: 'carsi' }),
      place('e', { kind: 'cami' }),
    );
    expect(sizes(arrangeRecords(records, 'byKind', null))).toEqual([
      ['Cami', 2],
      ['Çarşı, han ve pazar', 1],
      ['Türbe', 1],
      ['Diğer', 1],
    ]);
    const foods = arrangeRecords(withFoods('diger', 'yemek', 'tatli', 'meyve', 'icecek', 'ekmek'), 'byKind', null).map(({ name }) => name);
    expect(foods).toEqual(['Ekmek', 'İçecek', 'Meyve', 'Tatlı', 'Yemek', 'Diğer']);
  });

  it('türe göre: rolü yazılmamış mekân "Yeme içme" grubundadır', () => {
    const venue: AtlasVenue = { ...ELAZIG.venues[0] };
    delete venue.kind;
    const bare: AtlasVenue = { ...venue, id: 'x', name: 'X' };
    delete bare.role;
    const venues: AtlasVenue[] = [bare, { ...venue, id: 'y', name: 'Y', role: 'yeme-icme' }, { ...venue, id: 'z', name: 'Z', role: 'satis' }];
    const groups = arrangeRecords(sectionRecords({ ...ELAZIG, venues }, 'mekanlar'), 'byKind', null);
    expect(groups.map(({ name }) => name)).toEqual(['Satış', 'Yeme içme']);
    expect(namesOf(groups)).toEqual([['Z'], ['X', 'Y']]);
  });

  it('türe göre: türü yazılmış mekânlar tür adıyla, tür sırasında; yazılmamışlar arkada rol grubunda', () => {
    const venue: AtlasVenue = { ...ELAZIG.venues[0], foods: [] };
    delete venue.role;
    delete venue.kind;
    // 20 mekân: her türden bir, ilk beş türden birer daha, türü yazılmamış iki.
    const kinds = [...VENUE_KINDS.toReversed(), ...VENUE_KINDS.slice(0, 5)];
    const venues = [
      { ...venue, id: 'eski-satis', name: 'Eski satış', role: 'satis' },
      { ...venue, id: 'eski', name: 'Eski' },
      ...kinds.map((kind, index) => ({ ...venue, id: `m${index}`, name: `${kind} ${index}`, kind, ...(kind === 'urun' && { role: 'satis' }) })),
    ] as AtlasVenue[];
    expect(venues).toHaveLength(20);
    const records = sectionRecords({ ...ELAZIG, venues }, 'mekanlar');
    expect(sortChoices(records, false)).toContain('byKind');
    expect(sizes(arrangeRecords(records, 'byKind', null))).toEqual([
      ...Object.values(strings.venueKinds).map((name, index) => [name, index < 5 ? 2 : 1]),
      ['Satış', 1],
      ['Yeme içme', 1],
    ]);
  });

  it('önerilen önce: öncelik sırası; kaydı olmayan grup yok, önceliği yazılmamışlar sonda', () => {
    expect(sizes(arrangeRecords(sectionRecords(ELAZIG, 'gezilecek'), 'byPriority', null))).toEqual([
      ['Mutlaka', 5],
      ['Vakit varsa', 14],
      ['Meraklısına', 8],
    ]);
    const [food] = ELAZIG.foods;
    const bare: AtlasFood = { ...food, id: 'x', name: 'A' };
    delete bare.priority;
    const foods: AtlasFood[] = [bare, { ...food, id: 'y', name: 'B', priority: 'meraklisina' }];
    expect(sizes(arrangeRecords(sectionRecords({ ...ELAZIG, foods }, 'lezzetler'), 'byPriority', null))).toEqual([
      ['Meraklısına', 1],
      ['Ötekiler', 1],
    ]);
  });

  it('başlıklı sıralamalarda konum bellekteyken de grup içi ada göredir', () => {
    const records = sectionRecords(ELAZIG, 'gezilecek');
    for (const sort of ['byDistrict', 'byKind', 'byPriority'] as const) {
      const groups = arrangeRecords(records, sort, CENTER);
      expect(namesOf(groups), sort).toEqual(namesOf(arrangeRecords(records, sort, null)));
      // Örnek ayırt edicidir: en az bir grubun ada göre sırası uzaklık sırası değildir.
      const distances = groups.map(({ items }) => items.map(({ distanceKm }) => distanceKm as number));
      expect(distances.some((list) => list.some((value, index) => index > 0 && list[index - 1] > value)), sort).toBe(true);
    }
  });

  it('verilen dizi değişmez', () => {
    const records = sectionRecords(ELAZIG, 'mekanlar');
    const before = [...records];
    arrangeRecords(records, 'byDistance', CENTER);
    arrangeRecords(records, 'byKind', null);
    expect(records).toEqual(before);
  });
});

describe('ilçesi yazılmamış kayıt', () => {
  // Atlasta ilçe zorunludur; yalnızca kullanıcının eklediği yerde boş olabilir.
  const { places } = atlasFor({
    own: { 'yer:kmja3kb12': { name: 'Dedemin bağı', province: 23 }, 'yer:kmja3kb13': { name: 'Ağaçlı tepe', province: 23 } },
  })[23];
  const records = sectionRecords({ ...ELAZIG, places }, 'gezilecek');

  it('ilçeye göre sırada düşmez: sonda, kendi başlığı altında ada göre dizilir', () => {
    const groups = arrangeRecords(records, 'byDistrict', null);
    expect(sizes(groups)).toEqual([...sizes(arrangeRecords(sectionRecords(ELAZIG, 'gezilecek'), 'byDistrict', null)), ['İlçesi yazılmamış', 2]]);
    expect(namesOf(groups).at(-1)).toEqual(['Ağaçlı tepe', 'Dedemin bağı']);
  });

  it('hiçbir sıralama kayıt düşürmez', () => {
    for (const sort of PROVINCE_SORTS) {
      expect(arrangeRecords(records, sort, CENTER).flatMap(({ items }) => items), sort).toHaveLength(records.length);
    }
  });

  it('ilçe seçeneklerinde yer almaz; yalnızca “Tümü”nde görünür', () => {
    expect(districtChoices(records)).toEqual(districtChoices(sectionRecords(ELAZIG, 'gezilecek')));
    expect(inDistrict(records, null)).toHaveLength(records.length);
    expect(inDistrict(records, 'Merkez')).toEqual(inDistrict(sectionRecords(ELAZIG, 'gezilecek'), 'Merkez'));
  });
});
