// Adresteki sokaktan yaklaşık konum adayı hesaplayan saf işlevler (ağ ve dosya yok). Kural: D2-01d kartı.
// Aday kanıt değildir; atlasa bu çekirdek yazmaz.
import type { ApproxPosition, AtlasFile, AtlasVenue } from '../../src/data/atlas/types.ts';
import { distanceKm, KM_PER_DEGREE, type Coordinates } from '../../src/lib/distance.ts';
import { plain } from './osm-match.ts';
import { STREET_WORDS, type DistrictStatus, type StreetFamily } from './osm-name-match.ts';

// Yazılabilir en büyük belirsizlik (metre); atlasın "approx.radius" sınırı ile aynı (src/data/atlas/validate.ts).
export const MAX_RADIUS = 500;
// Yazılan noktanın ondalık hanesi (aynı yerden).
const DECIMALS = 5;
const DENSIFY_STEP_M = 25;
const CLUSTER_GAP_M = 200;
// Önbellekteki noktadan bu kadar ya da daha çok kayan nokta yeniden sorulur.
const CACHE_TOLERANCE_M = 30;
export const EXCLUDED_HIGHWAYS: ReadonlySet<string> = new Set(['construction', 'proposed', 'platform', 'busway', 'corridor']);

export interface Street {
  root: string;
  family: StreetFamily;
}

// Yol adındaki sokak: tür sözcüğü yoksa aile boştur.
export interface NamedStreet {
  root: string;
  family: StreetFamily | null;
}

export interface StreetWay {
  // "way/123"
  id: string;
  highway?: string;
  name?: string;
  alt_name?: string;
  old_name?: string;
  // [enlem, boylam]
  points: [number, number][];
}

// Sorulan sokak; rootOnly: yalnız kökü tutup ailesi tutmayan ya da ailesiz yol sayısı.
export interface AskedStreet extends Street {
  rootOnly: number;
}

export interface StreetData {
  roots: readonly AskedStreet[];
  ways: readonly StreetWay[];
}

export interface ReverseEntry {
  lat: number;
  lon: number;
  fetchedOn: string;
  address: Record<string, unknown>;
}

export type StreetClass = 'tek' | 'cok' | 'ilce-disinda' | 'ilce-bilinmiyor' | 'bulunamadi' | 'ayristirilamadi' | 'cekilmedi';
export type MahalleResult = 'uyuyor' | 'uymuyor' | 'yanitta-yok' | 'adreste-yok' | 'sorulmadi';
export type Decision =
  | 'yazilabilir'
  | 'uzun-sokak'
  | 'mahalle-uymuyor'
  | 'mahalle-sorulmadi'
  | 'yanitta-mahalle-yok'
  | Exclude<StreetClass, 'tek'>;

// Sıralama ve karşılaştırma yuvarlama hatasından etkilenmesin diye metre, milimetreye yuvarlanır.
export const meters = (a: Coordinates, b: Coordinates): number => Math.round(distanceKm(a, b) * 1e6) / 1000;

// --- Adres ---

const MAHALLE_WORDS = new Set(['mahallesi', 'mahalle', 'mah', 'mh']);

// Bir adres bölümündeki sokaklar, sırayla. Art arda tür sözcüklerinde aileyi sonuncusu verir; öncekiler köke katılır.
// Bilinen sınır: mahalle ile sokak virgülsüz yazılmışsa ("Reşatbey Mahallesi Yeni Mahalle Caddesi", "Lale Sokak
// Reşatbey Mahallesi") ayrıştırma doğru çıkmaz; bugünkü adaylarda örneği yok.
function streetsInPart(part: string): Street[] {
  let words = plain(part).split(' ').filter(Boolean);
  const mahalle = words.findLastIndex((word) => MAHALLE_WORDS.has(word));
  // "Yeni Mahalle Caddesi": mahalle sözcüğünü hemen tür sözcüğü izliyorsa ad sokağın adıdır, atılmaz.
  if (mahalle >= 0 && !STREET_WORDS.has(words[mahalle + 1] ?? '')) words = words.slice(mahalle + 1);
  const no = words.indexOf('no');
  if (no >= 0) words = words.slice(0, no);
  words = words.filter((word) => word !== 'nolu');

  const streets: Street[] = [];
  let root: string[] = [];
  for (const [index, word] of words.entries()) {
    const family = STREET_WORDS.get(word);
    if (family && !STREET_WORDS.has(words[index + 1] ?? '')) {
      if (root.length > 0) streets.push({ root: root.join(' '), family });
      root = [];
    } else root.push(word);
  }
  return streets;
}

const PARENTHESES = /\(([^)]*)\)/g;
const partStreets = (text: string): Street[] => text.split(/[,;]/).flatMap(streetsInPart);

// Parantez dışındakiler ve içindekiler ayrı ayrı.
function splitStreets(address: string): { outer: Street[]; inner: Street[] } {
  const inner: string[] = [];
  const outer = address.replace(PARENTHESES, (_, text: string) => {
    inner.push(text);
    return ',';
  });
  return { outer: partStreets(outer), inner: inner.flatMap(partStreets) };
}

// Parantez dışındaki son sokak asıldır; parantez içindekiler yedektir. Dışarıda sokak yoksa ilk parantez sokağı asıl olur.
export function streetsOfAddress(address: string): { primary: Street | null; backups: Street[] } {
  const { outer, inner } = splitStreets(address);
  if (outer.length > 0) return { primary: outer[outer.length - 1], backups: inner };
  return { primary: inner[0] ?? null, backups: inner.slice(1) };
}

// Adreste yazan bütün sokaklar, yinelemesiz; yol çekimi bunları sorar.
export function allStreets(address: string): Street[] {
  const { outer, inner } = splitStreets(address);
  return uniqueStreets([...outer, ...inner]);
}

export const streetKey = ({ root, family }: Street): string => `${root}|${family}`;

export const uniqueStreets = (streets: readonly Street[]): Street[] => [
  ...new Map(streets.map((street) => [streetKey(street), street])).values(),
];

export const hasStreetWord = (address: string): boolean => plain(address).split(' ').some((word) => STREET_WORDS.has(word));

export function streetOfName(name: string): NamedStreet | null {
  const found = streetsInPart(name).at(-1);
  if (found) return found;
  const words = plain(name)
    .split(' ')
    .filter((word) => word !== '' && word !== 'nolu');
  return words.length > 0 ? { root: words.join(' '), family: null } : null;
}

// Yolun name, alt_name ve old_name değerlerindeki sokaklar.
export function wayStreets({ name, alt_name, old_name }: Pick<StreetWay, 'name' | 'alt_name' | 'old_name'>): NamedStreet[] {
  return [name, alt_name, old_name]
    .flatMap((value) => value?.split(';') ?? [])
    .map(streetOfName)
    .filter((street) => street !== null);
}

export const sameStreet = (a: NamedStreet, b: Street): boolean => a.root === b.root && a.family === b.family;

// --- Mahalle ---

// Örtük mahalle adı taşımayan bölümün sözcükleri (katlanmış biçim).
const DESCRIPTIVE_WORDS = new Set(
  (
    'no nolu kat daire apartmani apt sitesi carsisi pasaji hani ishani merkezi merkez parki meydani plaza avm blok ' +
    'mevkii kavsagi karsisi yani ici km adres guncel'
  ).split(' '),
);

const tight = (name: string): string => name.replaceAll(' ', '');

// Adresteki mahalle adı (katlanmış); yoksa null. Önce açık "X Mahallesi" biçimleri, sonra çıplak ad bölümleri; ilk uyan.
export function mahalleOfAddress(address: string, district: string, province: string): string | null {
  const parts = address
    .replace(PARENTHESES, ' ')
    .split(/[,;:]/)
    .map((part) => plain(part).split(' ').filter(Boolean))
    .filter((words) => words.length > 0);

  for (const words of parts) {
    const index = words.findIndex((word) => MAHALLE_WORDS.has(word));
    if (index > 0 && !STREET_WORDS.has(words[index + 1] ?? '')) return words.slice(0, index).join(' ');
  }

  // İlçe ya da il adı mahalle sanılmaz; açık yazılmış ad yukarıda zaten alındı.
  const wider = new Set([...district.split(/[/,]/), province].map((name) => tight(plain(name))));
  const bare = (word: string): boolean =>
    !STREET_WORDS.has(word) && !MAHALLE_WORDS.has(word) && !DESCRIPTIVE_WORDS.has(word) && !/\d/.test(word);
  for (const words of parts) {
    if (words.length > 3 || !words.every(bare)) continue;
    const name = words.join(' ').replace(/(^| )(koyu|beldesi|kasabasi)$/, '');
    if (name !== '' && !wider.has(tight(name))) return name;
  }
  return null;
}

// Ters arama yanıtında sayılan alanlar (town, city, municipality sayılmaz).
const MAHALLE_FIELDS = ['suburb', 'quarter', 'neighbourhood', 'residential', 'city_district', 'village', 'hamlet', 'borough'];

const mahalleForm = (value: string): string => tight(plain(value).replace(/ (mahallesi|mahalle|mah|mh|koyu)$/, ''));

export function compareMahalle(name: string, address: Record<string, unknown>): 'uyuyor' | 'uymuyor' | 'yanitta-yok' {
  const values = MAHALLE_FIELDS.map((field) => address[field]).filter((value) => typeof value === 'string');
  if (values.length === 0) return 'yanitta-yok';
  return values.some((value) => mahalleForm(value) === mahalleForm(name)) ? 'uyuyor' : 'uymuyor';
}

// --- Çizgiler ---

// Her parçaya 25 metrede bir ara nokta ekler; köşeler de kalır.
export function densify(points: readonly [number, number][]): Coordinates[] {
  const result: Coordinates[] = [];
  for (const [index, [lat, lon]] of points.entries()) {
    result.push({ lat, lon });
    const next = points[index + 1];
    if (!next) continue;
    const length = meters({ lat, lon }, { lat: next[0], lon: next[1] });
    for (let along = DENSIFY_STEP_M; along < length; along += DENSIFY_STEP_M) {
      const t = along / length;
      result.push({ lat: lat + (next[0] - lat) * t, lon: lon + (next[1] - lon) * t });
    }
  }
  return result;
}

interface Box {
  south: number;
  north: number;
  west: number;
  east: number;
}

const boxOf = (line: readonly Coordinates[]): Box =>
  line.reduce(
    (box, { lat, lon }) => ({
      south: Math.min(box.south, lat),
      north: Math.max(box.north, lat),
      west: Math.min(box.west, lon),
      east: Math.max(box.east, lon),
    }),
    { south: 90, north: -90, west: 180, east: -180 },
  );

// Kutular arası boşluk eşikten büyükse çizgiler de uzaktır; nokta nokta bakmaya gerek yoktur.
function boxesApart(a: Box, b: Box): boolean {
  const lat = CLUSTER_GAP_M / (KM_PER_DEGREE * 1000);
  const lon = lat / Math.cos((Math.max(Math.abs(a.north), Math.abs(b.north)) * Math.PI) / 180);
  return a.south - lat > b.north || b.south - lat > a.north || a.west - lon > b.east || b.west - lon > a.east;
}

// Aralarındaki uzaklık 200 metreden küçük çizgiler aynı kümededir; dönen değer çizgi sıra numaralarının kümeleridir.
export function clusterWays(lines: readonly (readonly Coordinates[])[]): number[][] {
  const boxes = lines.map(boxOf);
  const parent = lines.map((_, index) => index);
  const find = (index: number): number => (parent[index] === index ? index : (parent[index] = find(parent[index])));
  for (let i = 0; i < lines.length; i += 1) {
    for (let j = i + 1; j < lines.length; j += 1) {
      if (find(i) === find(j) || boxesApart(boxes[i], boxes[j])) continue;
      if (lines[i].some((p) => lines[j].some((q) => meters(p, q) < CLUSTER_GAP_M))) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, number[]>();
  for (const index of lines.keys()) groups.set(find(index), [...(groups.get(find(index)) ?? []), index]);
  return [...groups.values()];
}

// --- Sınıf ve nokta ---

const round = (value: number): number => Math.round(value * 10 ** DECIMALS) / 10 ** DECIMALS;

// Adaylardan, havuzdaki en uzak noktaya uzaklığı en küçük olan.
function bestPoint(candidates: readonly Coordinates[], pool: readonly Coordinates[]): Coordinates {
  let best = { point: candidates[0], worst: Infinity };
  // Bir adayı eleyen uzak nokta çoğu kez sonrakini de eler; önce ona bakılır.
  let farthest = pool[0];
  for (const point of candidates) {
    let worst = meters(point, farthest);
    for (const other of pool) {
      if (worst >= best.worst) break;
      const distance = meters(point, other);
      if (distance > worst) {
        worst = distance;
        farthest = other;
      }
    }
    if (worst < best.worst) best = { point, worst };
  }
  return best.point;
}

export interface Located {
  class: StreetClass;
  rootOnly: number;
  // Yalnız "tek" sınıfında.
  point?: Coordinates;
  radius?: number;
  // "tek" kümenin bütün noktaları; sınama bilinen noktanın çizgiye uzaklığını bunlardan ölçer.
  line?: Coordinates[];
}

export function locateStreet(street: Street, data: StreetData | undefined, statusOf: (point: Coordinates) => DistrictStatus): Located {
  const asked = data?.roots.find((item) => streetKey(item) === streetKey(street));
  if (!data || !asked) return { class: 'cekilmedi', rootOnly: 0 };
  const { rootOnly } = asked;
  const lines = data.ways
    .filter((way) => !EXCLUDED_HIGHWAYS.has(way.highway ?? '') && wayStreets(way).some((named) => sameStreet(named, street)))
    .map((way) => densify(way.points));
  if (lines.length === 0) return { class: 'bulunamadi', rootOnly };

  const clusters = clusterWays(lines).map((indexes) => {
    const points = indexes.flatMap((index) => lines[index]);
    const statuses = points.map(statusOf);
    return {
      points,
      inside: points.filter((_, index) => statuses[index] === 'icinde'),
      near: points.filter((_, index) => statuses[index] === 'yakin'),
      unknown: statuses.every((status) => status === 'bilinmiyor'),
    };
  });
  if (clusters.every((cluster) => cluster.unknown)) return { class: 'ilce-bilinmiyor', rootOnly };
  const inDistrict = clusters.filter((cluster) => cluster.inside.length > 0 || cluster.near.length > 0);
  if (inDistrict.length === 0) return { class: 'ilce-disinda', rootOnly };
  if (inDistrict.length > 1) return { class: 'cok', rootOnly };

  const [{ points, inside, near }] = inDistrict;
  const pool = [...inside, ...near];
  const best = bestPoint(inside.length > 0 ? inside : near, pool);
  const point = { lat: round(best.lat), lon: round(best.lon) };
  // Belirsizlik yazılacak (yuvarlanmış) noktadan ölçülür: yazılan değer o noktanın en kötü sapmasıdır.
  const worst = pool.reduce((most, other) => Math.max(most, meters(point, other)), 0);
  return {
    class: 'tek',
    rootOnly,
    point,
    radius: Math.max(1, Math.ceil(worst)),
    line: points,
  };
}

// --- Kayıt değerlendirmesi ---

export interface StreetRecord {
  id: string;
  plate: number;
  district: string;
  address: string;
}

export interface AssessContext {
  // İlin sokak dosyası; yoksa sokaklar "cekilmedi".
  data: StreetData | undefined;
  districtStatus: (plate: number, district: string, point: Coordinates) => DistrictStatus;
  provinceName: string;
  cached?: ReverseEntry;
}

export interface Assessment extends Located {
  // Kullanılan sokak; adresten sokak çıkmadıysa null.
  street: Street | null;
  via: 'asil' | 'parantez';
  // Adresteki mahalle ya da semt adı.
  mahalleName: string | null;
  mahalle: MahalleResult;
  decision: Decision;
}

export const sameAskedPoint = (point: Coordinates, cached: Coordinates): boolean => meters(point, cached) < CACHE_TOLERANCE_M;

function decide({ class: streetClass, radius }: Located, mahalle: MahalleResult): Decision {
  if (streetClass !== 'tek') return streetClass;
  if ((radius ?? Infinity) > MAX_RADIUS) return 'uzun-sokak';
  if (mahalle === 'uymuyor') return 'mahalle-uymuyor';
  if (mahalle === 'sorulmadi') return 'mahalle-sorulmadi';
  if (mahalle === 'yanitta-yok') return 'yanitta-mahalle-yok';
  return 'yazilabilir';
}

export function assess(record: StreetRecord, { data, districtStatus, provinceName, cached }: AssessContext): Assessment {
  const { primary, backups } = streetsOfAddress(record.address);
  const statusOf = (point: Coordinates): DistrictStatus => districtStatus(record.plate, record.district, point);
  let street = primary;
  let via: Assessment['via'] = 'asil';
  let located: Located = primary ? locateStreet(primary, data, statusOf) : { class: 'ayristirilamadi', rootOnly: 0 };
  // Parantez içindeki yedek yalnız asıl sokak bulunamadıysa denenir.
  if (located.class === 'bulunamadi') {
    for (const backup of backups) {
      const other = locateStreet(backup, data, statusOf);
      if (other.class === 'bulunamadi') continue;
      [street, via, located] = [backup, 'parantez', other];
      break;
    }
  }

  const mahalleName = mahalleOfAddress(record.address, record.district, provinceName);
  let mahalle: MahalleResult = 'adreste-yok';
  if (mahalleName !== null) {
    mahalle =
      located.point && cached && sameAskedPoint(located.point, cached) ? compareMahalle(mahalleName, cached.address) : 'sorulmadi';
  }
  return { ...located, street, via, mahalleName, mahalle, decision: decide(located, mahalle) };
}

// Ters aramaya sorulacak nokta: tek sokak, belirsizliği sınırda ve adresinde mahalle adı var.
export function reversePoint(assessment: Assessment): Coordinates | null {
  const { class: streetClass, point, radius, mahalleName } = assessment;
  return streetClass === 'tek' && point && (radius ?? Infinity) <= MAX_RADIUS && mahalleName !== null ? point : null;
}

// --- Kayıt kümeleri ---

export interface SelectedVenue extends StreetRecord {
  name: string;
  lat: number | null;
  lon: number | null;
  approx?: ApproxPosition;
}

export interface StreetRecords {
  // Kapanmamış, koordinatı ve yaklaşık konumu olmayan, adresinde sokak sözcüğü olan mekân.
  candidates: SelectedVenue[];
  // Yaklaşık konum taşıyan mekân; adresi ne olursa olsun.
  approx: SelectedVenue[];
  // Koordinatı olan ve adresinde sokak sözcüğü olan mekân.
  sinama: SelectedVenue[];
}

export function selectStreetRecords(atlases: readonly Pick<AtlasFile, 'province' | 'venues'>[]): StreetRecords {
  const records: StreetRecords = { candidates: [], approx: [], sinama: [] };
  for (const { province, venues } of atlases.toSorted((a, b) => a.province - b.province)) {
    for (const venue of venues as readonly AtlasVenue[]) {
      const { id, name, district, address, lat, lon, approx, status } = venue;
      const record = { id, plate: province, name, district, address, lat, lon, ...(approx ? { approx } : {}) };
      if (approx) records.approx.push(record);
      else if (!hasStreetWord(address)) continue;
      else if (lat !== null && lon !== null) records.sinama.push(record);
      else if (status !== 'kapandi') records.candidates.push(record);
    }
  }
  return records;
}
