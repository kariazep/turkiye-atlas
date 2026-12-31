// Koordinatı olmayan atlas kaydına, kendi ilinin OpenStreetMap çekiminde ada göre aday arayan saf işlevler (ağ ve dosya
// yok). Aday kanıt değildir; elle bakılır.
import type { AtlasFile, AtlasPlace, AtlasVenue } from '../../src/data/atlas/types.ts';
import { findDistricts, type DistrictMap } from '../../src/data/districtMap.ts';
import { createProvinceContains, type MapProjection, type ProvinceContains } from '../../src/data/provinceGeometry.ts';
import { entryKey } from '../../src/lib/journal/keys.ts';
// @ts-expect-error: .mjs dosyasının tür bildirimi yok.
import { NEAR_UNITS } from './district-report.mjs';
import { plain, type OsmCandidate, type OsmElement } from './osm-match.ts';

export type MatchKind = 'birebir' | 'gevsek' | 'tek-sozcuk';
export type StreetStatus = 'uyuyor' | 'uymuyor' | 'bilinmiyor';
export type DistrictStatus = 'icinde' | 'yakin' | 'disinda' | 'bilinmiyor';
// Nedenler hep bu sırayla yazılır.
export type Doubt =
  | 'gevsek-ad'
  | 'tek-sozcuk'
  | 'ilce-disinda'
  | 'ilce-bilinmiyor'
  | 'adres-uymuyor'
  | 'birden-cok-aday'
  | 'baska-kayitta'
  | 'ortak-aday'
  | 'tur-uymuyor';
type RecordType = 'yer' | 'mekan';

// match:osm'nin okuduğundan fazla etiket okunur: öteki adlar ve elle bakmayı kolaylaştıranlar.
export interface NameElement extends Omit<OsmElement, 'tags'> {
  tags: Partial<Record<string, string>>;
}

export interface NamePair {
  atlas: AtlasFile;
  // nameQuery: çekimde ada göre arama yapıldı mı ('ok' ya da 'skipped'); eski çekimde alan olmayabilir.
  extract: { nameQuery?: string; elements: readonly NameElement[] };
}

// Noktanın, kaydın ilçe alanında yazan ilçe(ler)e göre durumu.
export type DistrictLocator = (plate: number, district: string, point: { lat: number; lon: number }) => DistrictStatus;

export interface NameCandidate {
  osm: string;
  name: string;
  lat: number;
  lon: number;
  match: MatchKind;
  // Eşleşme öğenin "name" alanından değil başka bir adından geldiyse o ad.
  matchedName?: string;
  districtStatus: DistrictStatus;
  // Öğenin "addr:street" etiketi kaydın adresinde geçiyor mu; biri yoksa "bilinmiyor".
  street: StreetStatus;
  reasons: Doubt[];
  // Hiç kuşku nedeni yok: birebir, ilçesinde ya da yakınında, sokağı çelişmiyor, kaydın tek adayı, öğe başka kayıtta
  // yazılı ya da başka kayda aday değil, türü uyuyor.
  temiz: boolean;
  // amenity, shop, cuisine ve addr:* etiketleri.
  tags: Record<string, string>;
}

export interface NameRecord {
  key: string;
  plate: number;
  type: RecordType;
  id: string;
  name: string;
  district: string;
  address?: string;
  candidates: NameCandidate[];
}

export interface ProvinceCount {
  plate: number;
  // Koordinatı olmayan kayıt, en az bir adayı olan, temiz adayı olan.
  unlocated: number;
  matched: number;
  clean: number;
  nameQuery: string;
}

export interface NameReport {
  // Plaka sırasıyla.
  provinces: ProvinceCount[];
  // Yalnızca adayı olanlar: plaka, tür (yer, mekan) ve kimlik sırasıyla.
  records: NameRecord[];
}

export interface NameMatchInput {
  // Aday aranan bütün iller. "ortak-aday" bunların tamamı üzerinden sayılır.
  pairs: readonly NamePair[];
  // Raporlanacak iller; yoksa hepsi. Bir ilin sonucu bu seçime bağlı değildir.
  plates?: readonly number[] | null;
  // Bütün atlas: öğenin kimliği başka ildeki bir kayıtta da yazılı olabilir.
  atlases: readonly AtlasFile[];
  // data-raw/kimlik/osm-adaylari.json satırları.
  rows: readonly Pick<OsmCandidate, 'key' | 'osm'>[];
  districtStatus: DistrictLocator;
}

// İlçe sınaması: kaydın ilçe(ler)i çizime bağlanır; birinin içinde ya da yakınında olmak yeter. Hiçbir ilçenin çizimi
// bulunamazsa "bilinmiyor". Alanın yalnız bir parçasının çizimi yoksa sonuç çözülen parçalara göredir.
export function createDistrictStatus(
  maps: readonly DistrictMap[],
  provinces: readonly { plate: number; name: string }[],
  projection: MapProjection,
): DistrictLocator {
  const byPlate = new Map(maps.map((map) => [map.plate, map]));
  const names = new Map(provinces.map(({ plate, name }) => [plate, name]));
  const cache = new Map<number, ProvinceContains>();
  return (plate, district, { lat, lon }) => {
    const map = byPlate.get(plate);
    const shapes = map ? findDistricts(map, district, names.get(plate) ?? '') : [];
    if (!map || shapes.length === 0) return 'bilinmiyor';
    let contains = cache.get(plate);
    if (!contains) {
      contains = createProvinceContains({ projection, provinces: map.districts.map(({ d }, index) => ({ plate: index, d })) });
      cache.set(plate, contains);
    }
    const within = (tolerance: number) => shapes.some((shape) => contains(map.districts.indexOf(shape), lat, lon, tolerance));
    if (within(0)) return 'icinde';
    return within(NEAR_UNITS) ? 'yakin' : 'disinda';
  };
}

const NAME_TAGS = ['alt_name', 'old_name', 'name:tr', 'name:en'] as const;

// Öğenin bütün adları, önce "name"; etiket değerindeki ";" ile ayrılanlar ayrı addır.
const elementNames = ({ name, tags }: NameElement): string[] => [
  name,
  ...NAME_TAGS.flatMap((tag) => tags[tag]?.split(';').map((part) => part.trim()) ?? []),
];

// Güçlüden zayıfa sıra; küçük sayı güçlüdür.
const MATCH_RANK: Record<MatchKind, number> = { birebir: 0, gevsek: 1, 'tek-sozcuk': 2 };
// "tek-sozcuk" sayılacak sözcüğün en az uzunluğu.
const MIN_SINGLE_WORD = 4;

// Katlanmış kayıt adı ile öğe adının eşleşme türü; eşleşmiyorsa null. Gevşek: en az iki sözcüklü kısa adın tamamı, uzun
// adda bitişik ve aynı sırayla geçer. Tek sözcük: öğe adı tek sözcüktür ve en az iki sözcüklü kayıt adında tam sözcük
// olarak geçer (yönlüdür).
function foldedMatch(record: string, element: string): MatchKind | null {
  if (record === '' || element === '') return null;
  if (record === element) return 'birebir';
  const [short, long] = record.length < element.length ? [record, element] : [element, record];
  if (short.includes(' ')) return ` ${long} `.includes(` ${short} `) ? 'gevsek' : null;
  const words = record.split(' ');
  return words.length > 1 && element.length >= MIN_SINGLE_WORD && words.includes(element) ? 'tek-sozcuk' : null;
}

export const nameMatch = (recordName: string, elementName: string): MatchKind | null =>
  foldedMatch(plain(recordName), plain(elementName));

interface FoldedName {
  raw: string;
  folded: string;
}

interface NameHit {
  match: MatchKind;
  matchedName?: string;
}

// Öğenin adlarından en güçlü eşleşen; eşit güçte listede önce gelen ("name", sonra etiket sırası).
function strongest(recordName: string, names: readonly FoldedName[]): NameHit | null {
  let best: (NameHit & { index: number }) | null = null;
  for (const [index, { raw, folded }] of names.entries()) {
    const match = foldedMatch(recordName, folded);
    if (match !== null && (best === null || MATCH_RANK[match] < MATCH_RANK[best.match])) {
      best = { match, index, matchedName: raw };
    }
  }
  if (best === null) return null;
  const { match, matchedName, index } = best;
  return index === 0 ? { match } : { match, matchedName };
}

export type StreetFamily = 'sokak' | 'cadde' | 'bulvar' | 'yol';

// Sokak, cadde, bulvar ve yol sözcükleri (katlanmış biçim), ailesiyle.
export const STREET_WORDS = new Map<string, StreetFamily>([
  ...['sokak', 'sokagi', 'sok', 'sk'].map((word) => [word, 'sokak'] as const),
  ...['cadde', 'caddesi', 'cad', 'cd'].map((word) => [word, 'cadde'] as const),
  ...['bulvar', 'bulvari', 'bulv', 'bul', 'blv'].map((word) => [word, 'bulvar'] as const),
  ...['yol', 'yolu', 'karayolu', 'cevreyolu'].map((word) => [word, 'yol'] as const),
]);

// Etiketteki tek sokağı adreste arar. Kök, adreste hemen ardından bir tür sözcüğüyle geçmelidir; yoksa "No:12" gibi
// parçalar ya da mahalle adı sokak sanılır. Bilinen sınır: daha uzun bir sokak adının son sözcükleri de tutar ("Gazi Paşa
// Caddesi" ile "Paşa Caddesi"); aileler farklıysa sonuç zaten "bilinmiyor" olur. Etiketin sonu tür sözcüğü değilse (ek,
// yazım hatası, yabancı dil: "Atatürk Boulevard", "Atatürk Bulvarı 5. Kısım") kök adreste bulunamayıp sonuç "uymuyor"
// olabilir; bu yalnız kuşku ekler.
function compareOneStreet(address: readonly string[], street: string): StreetStatus {
  const root = plain(street).split(' ');
  const family = STREET_WORDS.get(root.at(-1) ?? '');
  if (family) root.pop();
  if (root.join('') === '') return 'bilinmiyor';
  // Kökün hemen ardından gelen tür sözcüklerinin aileleri.
  const followed = address.flatMap((_, start) => {
    const next = STREET_WORDS.get(address[start + root.length] ?? '');
    return next && root.every((word, offset) => address[start + offset] === word) ? [next] : [];
  });
  if (followed.length > 0) return !family || followed.includes(family) ? 'uyuyor' : 'bilinmiyor';
  // Sokak, cadde, bulvar ya da yol yazmayan adres karşılaştırılmaz.
  return address.some((word) => STREET_WORDS.has(word)) ? 'uymuyor' : 'bilinmiyor';
}

// Öğenin "addr:street" etiketi (";" ile birden çok olabilir) kaydın adresine uyuyor mu. Biri uyuyorsa "uyuyor"; hepsi
// uymuyorsa "uymuyor"; arada ya da biri yoksa "bilinmiyor".
function compareStreet(address: string | undefined, street: string | undefined): StreetStatus {
  const words = plain(address ?? '').split(' ');
  const results = (street ?? '')
    .split(';')
    .filter((value) => plain(value) !== '')
    .map((value) => compareOneStreet(words, value));
  if (results.includes('uyuyor')) return 'uyuyor';
  return results.length > 0 && results.every((result) => result === 'uymuyor') ? 'uymuyor' : 'bilinmiyor';
}

const FOOD_AMENITIES = new Set(['restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'ice_cream', 'food_court', 'biergarten']);

// Mekânın rolüne öğenin türü uyuyor mu. Yeme içme: yeme içme "amenity" değeri ya da "shop". Satış: yalnız "shop".
function kindFits({ role }: AtlasVenue, { tags }: NameElement): boolean {
  if (tags.shop !== undefined) return true;
  return role !== 'satis' && FOOD_AMENITIES.has(tags.amenity ?? '');
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const shownTags = ({ tags }: NameElement): Record<string, string> =>
  Object.fromEntries(
    Object.entries(tags)
      .filter((entry): entry is [string, string] => ['amenity', 'shop', 'cuisine'].includes(entry[0]) || entry[0].startsWith('addr:'))
      .sort(([a], [b]) => compare(a, b)),
  );

// Öğe kimliği → onu kullanan kayıtların anahtarları (atlasın "ids.osm" alanı ve aday dosyası).
function osmOwners(atlases: readonly AtlasFile[], rows: NameMatchInput['rows']): Map<string, Set<string>> {
  const owners = new Map<string, Set<string>>();
  const add = (osm: string | undefined, key: string): void => {
    if (osm === undefined) return;
    const keys = owners.get(osm) ?? new Set<string>();
    owners.set(osm, keys.add(key));
  };
  for (const { places, venues, foods, buys } of atlases) {
    for (const record of places) add(record.ids?.osm, entryKey('yer', record.id));
    for (const record of venues) add(record.ids?.osm, entryKey('mekan', record.id));
    // Lezzet ve alınacaklar aday aranan kayıtlar değildir; anahtarları yalnız "başkası" sayılmaları içindir.
    for (const record of [...foods, ...(buys ?? [])]) add(record.ids?.osm, `diger:${record.id}`);
  }
  for (const { key, osm } of rows) add(osm, key);
  return owners;
}

interface Found extends NameHit {
  element: NameElement;
  districtStatus: DistrictStatus;
}

interface Search {
  type: RecordType;
  key: string;
  record: AtlasPlace | AtlasVenue;
  count: ProvinceCount;
  found: Found[];
}

const byId = (a: { id: string }, b: { id: string }): number => compare(a.id, b.id);

// Koordinatı olmayan her kaydın uyan öğeleri, plaka, tür ve kimlik sırasıyla; il sayaçları da burada açılır.
function searchRecords(pairs: readonly NamePair[], districtStatus: DistrictLocator): { counts: ProvinceCount[]; searches: Search[] } {
  const counts: ProvinceCount[] = [];
  const searches: Search[] = [];
  for (const { atlas, extract } of pairs.toSorted((a, b) => a.atlas.province - b.atlas.province)) {
    const plate = atlas.province;
    const count: ProvinceCount = { plate, unlocated: 0, matched: 0, clean: 0, nameQuery: extract.nameQuery ?? 'bilinmiyor' };
    counts.push(count);
    // Adlar il başına bir kez katlanır; kayıt başına yeniden katlamak komutu ağırlaştırır.
    const elements = extract.elements.map((element) => ({
      element,
      names: elementNames(element).map((raw) => ({ raw, folded: plain(raw) })),
    }));

    const search = (type: RecordType, record: AtlasPlace | AtlasVenue): void => {
      if (record.lat !== null && record.lon !== null) return;
      count.unlocated += 1;
      const recordName = plain(record.name);
      const found = elements
        .flatMap(({ element, names }): Found[] => {
          const hit = strongest(recordName, names);
          if (hit === null) return [];
          const status = districtStatus(plate, record.district, { lat: element.lat, lon: element.lon });
          // Tek sözcük zayıf bir izdir: yalnız ilçesinde ya da yakınında ve (mekânda) türü uyan öğe aday sayılır.
          if (hit.match === 'tek-sozcuk') {
            if (status !== 'icinde' && status !== 'yakin') return [];
            if (type === 'mekan' && !kindFits(record as AtlasVenue, element)) return [];
          }
          return [{ element, districtStatus: status, ...hit }];
        })
        .sort((a, b) => MATCH_RANK[a.match] - MATCH_RANK[b.match] || compare(a.element.osm, b.element.osm));
      if (found.length > 0) searches.push({ type, key: entryKey(type, record.id), record, count, found });
    };

    for (const place of atlas.places.toSorted(byId)) search('yer', place);
    for (const venue of atlas.venues.toSorted(byId)) search('mekan', venue);
  }
  return { counts, searches };
}

// Koordinatı olmayan yer ve mekânların adaylarını bulur.
export function findNameCandidates({ pairs, plates, atlases, rows, districtStatus }: NameMatchInput): NameReport {
  const owners = osmOwners(atlases, rows);
  const { counts, searches } = searchRecords(pairs, districtStatus);
  const selected = (plate: number): boolean => !plates || plates.includes(plate);
  const report: NameReport = { provinces: counts.filter(({ plate }) => selected(plate)), records: [] };
  // Öğe kimliği → onu aday alan kayıtlar; seçim dışındaki iller de sayılır.
  const wanted = new Map<string, Set<string>>();
  for (const { key, found } of searches) {
    for (const { element } of found) wanted.set(element.osm, (wanted.get(element.osm) ?? new Set<string>()).add(key));
  }

  for (const { type, key, record, count, found } of searches) {
    const { plate } = count;
    if (!selected(plate)) continue;
    const { address } = record as Partial<AtlasVenue>;
    const candidates = found.map(({ element, match, matchedName, districtStatus: status }): NameCandidate => {
      const { osm, name, lat, lon } = element;
      const street = compareStreet(address, element.tags['addr:street']);
      const checks: [Doubt, boolean][] = [
        ['gevsek-ad', match === 'gevsek'],
        ['tek-sozcuk', match === 'tek-sozcuk'],
        ['ilce-disinda', status === 'disinda'],
        ['ilce-bilinmiyor', status === 'bilinmiyor'],
        ['adres-uymuyor', street === 'uymuyor'],
        ['birden-cok-aday', found.length > 1],
        ['baska-kayitta', [...(owners.get(osm) ?? [])].some((owner) => owner !== key)],
        ['ortak-aday', (wanted.get(osm)?.size ?? 0) > 1],
        ['tur-uymuyor', type === 'mekan' && !kindFits(record as AtlasVenue, element)],
      ];
      const reasons = checks.filter(([, holds]) => holds).map(([doubt]) => doubt);
      return {
        osm,
        name,
        lat,
        lon,
        match,
        ...(matchedName === undefined ? {} : { matchedName }),
        districtStatus: status,
        street,
        reasons,
        temiz: reasons.length === 0,
        tags: shownTags(element),
      };
    });

    count.matched += 1;
    if (candidates.some((candidate) => candidate.temiz)) count.clean += 1;
    report.records.push({
      key,
      plate,
      type,
      id: record.id,
      name: record.name,
      district: record.district,
      ...(address === undefined ? {} : { address }),
      candidates,
    });
  }
  return report;
}
