// Defterin kökündeki beş bölüm: geziler, listeler, kendi yerlerin, sıralamalar ve kapandı notları. Türleri, sınırları,
// katı okuyucuları ve dosyaya yazılışları; bölümleri değiştiren işlevler model.ts'tedir.
// Karşılığı olmayan anahtar (atlasta ya da own'da bulunmayan kayıt, silinmiş liste) geçerlidir ve aynen korunur: dosya
// başka bir sürümün içeriğine ait olabilir. Boş nesne, boş dizi, null ve boş metin geçersizdir; boş bölüm hiç yazılmaz.
import { FOOD_CATEGORIES, PLACE_KINDS, type PlaceKind } from '../../data/atlas/types';
import { isInTurkeyBox, roundCoordinates } from '../coordinates';
import { dayNumber, isCalendarDate, isSummaryYear, yearOf } from './dates';
import { parseEntryKey, type JournalKeyType } from './keys';
import { JournalFormatError, hasOnlyKeys, isPlainObject, isTextWithin } from './parsing';

export const MAX_TRIPS = 200;
export const MAX_TRIP_DAYS = 366;
export const MAX_TRIP_NAME_LENGTH = 60;
// Rotam'ın sınırıyla aynıdır (prefs/savedRoute.ts): duraklar ikisi arasında taşınır.
export const MAX_TRIP_STOPS = 30;
export const MAX_LISTS = 50;
export const MAX_LIST_NAME_LENGTH = 40;
export const MAX_LIST_ITEMS = 500;
export const MAX_OWN_PLACES = 500;
export const MAX_OWN_NAME_LENGTH = 80;
export const MAX_DISTRICT_LENGTH = 40;
export const MAX_RANKINGS = 100;
export const MAX_RANKED = 1000;
export const MAX_CLOSED = 500;
// Gezi ve kendi yer notunun uzunluğu.
export const MAX_SECTION_NOTE_LENGTH = 500;

export const LIST_COLORS = ['navy', 'pine', 'mustard', 'purple', 'teal', 'brown'] as const;
export type ListColor = (typeof LIST_COLORS)[number];

// Rotam'la (SavedRoute) aynı alanlar.
export interface TripRoute {
  // "yer:" ve "mekan:" anahtarları, durak sırasıyla.
  readonly stops: readonly string[];
  readonly start?: 'first';
  readonly manual?: true;
}

export interface Trip {
  readonly name: string;
  // Gezinin ilk ve son günü (ikisi de dahil): ya ikisi de vardır ya hiçbiri.
  readonly start?: string;
  readonly end?: string;
  readonly note?: string;
  readonly route?: TripRoute;
}

export interface RecordList {
  readonly name: string;
  readonly color: ListColor;
  // "yer:", "lezzet:" ve "mekan:" anahtarları, eklenme sırasıyla; boş listede alan yoktur.
  readonly items?: readonly string[];
}

// Atlasta olmayan, kullanıcının eklediği yer ya da mekân.
export interface OwnPlace {
  readonly name: string;
  // Plaka kodu.
  readonly province: number;
  readonly district?: string;
  // Yalnızca yerde; yoksa "diğer".
  readonly kind?: PlaceKind;
  // İkisi birlikte, en çok beş ondalık (yaklaşık 1 metre).
  readonly lat?: number;
  readonly lon?: number;
  readonly note?: string;
}

export interface JournalSections {
  // Kimlik ("g…") → gezi.
  readonly trips?: Readonly<Record<string, Trip>>;
  // Kimlik ("l…") → liste.
  readonly lists?: Readonly<Record<string, RecordList>>;
  // Kayıt anahtarı ("yer:k…", "mekan:k…") → kendi yerin.
  readonly own?: Readonly<Record<string, OwnPlace>>;
  // Kapsam ("yer:<tür>", "lezzet:<tür>", "liste:<kimlik>") → iyiden kötüye kayıt anahtarları.
  readonly rankings?: Readonly<Record<string, readonly string[]>>;
  // Kapandı denen kayıtların anahtarları, sıralı.
  readonly closed?: readonly string[];
}

// Dosyadaki yazma sırası.
export const SECTION_NAMES = ['trips', 'lists', 'own', 'rankings', 'closed'] as const satisfies readonly (keyof JournalSections)[];

export const hasSections = (journal: JournalSections): boolean => SECTION_NAMES.some((name) => journal[name] !== undefined);

// Kimlik: ön ek ile oluşturma anının 36'lık yazımı. Atlas kimlikleri plakayla başladığı için onlarla çakışmaz.
export type IdPrefix = 'g' | 'l' | 'k';
const ID_PATTERNS: Readonly<Record<IdPrefix, RegExp>> = {
  g: /^g[0-9a-z]{6,12}$/,
  l: /^l[0-9a-z]{6,12}$/,
  k: /^k[0-9a-z]{6,12}$/,
};
export const isSectionId = (prefix: IdPrefix, value: unknown): value is string =>
  typeof value === 'string' && ID_PATTERNS[prefix].test(value);

const STOP_TYPES: readonly JournalKeyType[] = ['yer', 'mekan'];
const ITEM_TYPES: readonly JournalKeyType[] = ['yer', 'lezzet', 'mekan'];

function isKeyOf(value: unknown, types: readonly JournalKeyType[]): value is string {
  const type = typeof value === 'string' ? parseEntryKey(value)?.type : undefined;
  return type !== undefined && types.includes(type);
}

export const isListItem = (value: unknown): value is string => isKeyOf(value, ITEM_TYPES);

// Yinelenmeyen, 1 – max kayıt anahtarı.
function isKeyList(value: unknown, types: readonly JournalKeyType[], max: number): value is string[] {
  return (
    Array.isArray(value) &&
    value.length >= 1 &&
    value.length <= max &&
    value.every((key) => isKeyOf(key, types)) &&
    new Set(value).size === value.length
  );
}

export const isClosable = (value: unknown): value is string => isKeyOf(value, STOP_TYPES);
export const isListItems = (value: unknown): value is string[] => isKeyList(value, ITEM_TYPES, MAX_LIST_ITEMS);
export const isRankedKeys = (value: unknown): value is string[] => isKeyList(value, ITEM_TYPES, MAX_RANKED);

const isTripDay = (value: unknown): value is string =>
  typeof value === 'string' && isCalendarDate(value) && isSummaryYear(yearOf(value));

// Gezinin tarih aralığı: ikisi de yoksa boş nesne, kurala uymuyorsa undefined.
export function tripRange(start: unknown, end: unknown): Pick<Trip, 'start' | 'end'> | undefined {
  if (start === undefined && end === undefined) {
    return {};
  }
  if (!isTripDay(start) || !isTripDay(end)) {
    return undefined;
  }
  const days = dayNumber(end) - dayNumber(start) + 1;
  return days >= 1 && days <= MAX_TRIP_DAYS ? { start, end } : undefined;
}

// Gezinin rotası, yalnızca bilinen alanlarıyla; kurala uymuyorsa undefined.
export function tripRoute(value: unknown): TripRoute | undefined {
  if (!isPlainObject(value) || !hasOnlyKeys(value, ['stops', 'start', 'manual'])) {
    return undefined;
  }
  const { stops, start, manual } = value;
  const valid =
    isKeyList(stops, STOP_TYPES, MAX_TRIP_STOPS) &&
    (start === undefined || start === 'first') &&
    (manual === undefined || manual === true);
  return valid ? { stops: [...stops], ...(start && { start }), ...(manual && { manual }) } : undefined;
}

export const isListColor = (value: unknown): value is ListColor => (LIST_COLORS as readonly unknown[]).includes(value);

// --- Okuma. JSON'da undefined yoktur: okunan alanın undefined olması yazılmadığını gösterir. ---

const invalid = (what: string) => new JournalFormatError('invalid-section', `Geçersiz ${what}`);

const isOptionalText = (value: unknown, max: number): value is string | undefined =>
  value === undefined || isTextWithin(value, max);

function readKeyed<T>(
  value: unknown,
  what: string,
  max: number,
  isKey: (key: string) => boolean,
  readOne: (item: unknown, key: string) => T | undefined,
): Record<string, T> {
  const keys = isPlainObject(value) ? Object.keys(value) : [];
  if (!isPlainObject(value) || keys.length === 0 || keys.length > max) {
    throw invalid(what);
  }
  const read: Record<string, T> = {};
  for (const key of keys) {
    const item = isKey(key) ? readOne(value[key], key) : undefined;
    if (item === undefined) {
      throw invalid(`${what}: ${key}`);
    }
    read[key] = item;
  }
  return read;
}

function readTrip(value: unknown): Trip | undefined {
  if (!isPlainObject(value) || !hasOnlyKeys(value, ['name', 'start', 'end', 'note', 'route'])) {
    return undefined;
  }
  const { name, note } = value;
  const range = tripRange(value.start, value.end);
  const route = value.route === undefined ? undefined : tripRoute(value.route);
  if (
    !isTextWithin(name, MAX_TRIP_NAME_LENGTH) ||
    !isOptionalText(note, MAX_SECTION_NOTE_LENGTH) ||
    range === undefined ||
    (value.route !== undefined && route === undefined)
  ) {
    return undefined;
  }
  return { name, ...range, ...(note !== undefined && { note }), ...(route && { route }) };
}

function readList(value: unknown): RecordList | undefined {
  if (!isPlainObject(value) || !hasOnlyKeys(value, ['name', 'color', 'items'])) {
    return undefined;
  }
  const { name, color, items } = value;
  if (!isTextWithin(name, MAX_LIST_NAME_LENGTH) || !isListColor(color) || (items !== undefined && !isListItems(items))) {
    return undefined;
  }
  return { name, color, ...(items && { items }) };
}

// Türkiye'yi kaplayan kutunun içinde, en çok beş ondalıklı nokta; değilse undefined.
function ownPoint(lat: unknown, lon: unknown): Pick<Required<OwnPlace>, 'lat' | 'lon'> | undefined {
  if (typeof lat !== 'number' || typeof lon !== 'number') {
    return undefined;
  }
  const rounded = roundCoordinates({ lat, lon });
  return isInTurkeyBox({ lat, lon }) && rounded.lat === lat && rounded.lon === lon ? { lat, lon } : undefined;
}

// Kendi yer, yalnızca bilinen alanlarıyla; kurala uymuyorsa undefined.
export function readOwn(value: unknown, key: string): OwnPlace | undefined {
  if (!isPlainObject(value) || !hasOnlyKeys(value, ['name', 'province', 'district', 'kind', 'lat', 'lon', 'note'])) {
    return undefined;
  }
  const { name, province, district, kind, lat, lon, note } = value;
  const isProvince = Number.isInteger(province) && (province as number) >= 1 && (province as number) <= 81;
  if (
    !isTextWithin(name, MAX_OWN_NAME_LENGTH) ||
    !isProvince ||
    !isOptionalText(district, MAX_DISTRICT_LENGTH) ||
    !isOptionalText(note, MAX_SECTION_NOTE_LENGTH) ||
    (kind !== undefined && !(key.startsWith('yer:') && (PLACE_KINDS as readonly unknown[]).includes(kind)))
  ) {
    return undefined;
  }
  const point = lat === undefined && lon === undefined ? {} : ownPoint(lat, lon);
  if (point === undefined) {
    return undefined;
  }
  return {
    name,
    province: province as number,
    ...(district !== undefined && { district }),
    ...(kind !== undefined && { kind: kind as PlaceKind }),
    ...point,
    ...(note !== undefined && { note }),
  };
}

// Kendi yerin anahtarı mı ("yer:k…", "mekan:k…"); defterde bulunup bulunmadığına bakmaz.
export function isOwnKey(key: string): boolean {
  const parsed = parseEntryKey(key);
  return parsed !== undefined && STOP_TYPES.includes(parsed.type) && isSectionId('k', parsed.id);
}

export const listScope = (listId: string): string => `liste:${listId}`;

export function isRankingScope(key: string): boolean {
  const index = key.indexOf(':');
  const id = key.slice(index + 1);
  switch (key.slice(0, index)) {
    case 'yer':
      return (PLACE_KINDS as readonly string[]).includes(id);
    case 'lezzet':
      return (FOOD_CATEGORIES as readonly string[]).includes(id);
    case 'liste':
      return isSectionId('l', id);
    default:
      return false;
  }
}

function readClosed(value: unknown): string[] {
  if (!isKeyList(value, STOP_TYPES, MAX_CLOSED)) {
    throw invalid('kapandı listesi');
  }
  return [...value].sort();
}

// Dosyanın kökündeki bölümleri okur; tek bir kural bile tutmazsa hata fırlatır.
export function readSections(data: Record<string, unknown>): JournalSections {
  const has = (name: keyof JournalSections) => Object.hasOwn(data, name);
  return {
    ...(has('trips') && { trips: readKeyed(data.trips, 'gezi', MAX_TRIPS, (key) => isSectionId('g', key), readTrip) }),
    ...(has('lists') && { lists: readKeyed(data.lists, 'liste', MAX_LISTS, (key) => isSectionId('l', key), readList) }),
    ...(has('own') && { own: readKeyed(data.own, 'kendi yer', MAX_OWN_PLACES, isOwnKey, readOwn) }),
    ...(has('rankings') && {
      rankings: readKeyed(data.rankings, 'sıralama', MAX_RANKINGS, isRankingScope, (keys) =>
        isRankedKeys(keys) ? keys : undefined,
      ),
    }),
    ...(has('closed') && { closed: readClosed(data.closed) }),
  };
}

// --- Yazma: anahtarlar sıralı, alanlar sabit sırada; tanımsız alanı JSON.stringify yazmaz. ---

const ifAny = <T>(list: readonly T[] | undefined): readonly T[] | undefined => (list && list.length > 0 ? list : undefined);

export function tripForFile({ name, start, end, note, route }: Trip): Trip {
  const stops = ifAny(route?.stops);
  return { name, start, end, note, route: stops && { stops, start: route?.start, manual: route?.manual } };
}

const listForFile = ({ name, color, items }: RecordList): RecordList => ({ name, color, items: ifAny(items) });

export const ownForFile = ({ name, province, district, kind, lat, lon, note }: OwnPlace): OwnPlace => ({
  name,
  province,
  district,
  kind,
  lat,
  lon,
  note,
});

function keyedForFile<T>(record: Readonly<Record<string, T>> = {}, write: (item: T) => T | undefined): Record<string, T> | undefined {
  const written = Object.keys(record)
    .sort()
    .flatMap((key): [string, T][] => {
      const item = write(record[key]);
      return item === undefined ? [] : [[key, item]];
    });
  return written.length > 0 ? Object.fromEntries(written) : undefined;
}

export function sectionsForFile({ trips, lists, own, rankings, closed = [] }: JournalSections): JournalSections {
  return {
    trips: keyedForFile(trips, tripForFile),
    lists: keyedForFile(lists, listForFile),
    own: keyedForFile(own, ownForFile),
    rankings: keyedForFile(rankings, ifAny),
    closed: ifAny([...closed].sort()),
  };
}
