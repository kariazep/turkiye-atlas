// Rotanın saklanan hâli ve işlemleri (saf işlevler): durakların kayıt anahtarları ve sırası, başlangıç seçimi, sıranın
// elle değiştirildiği. Rotam ayar dosyasında, gezinin rotası defterde (TripRoute, aynı alanlar) durur. Nereye
// gidileceğini gösterdiği için kişiseldir: Rotam yedeğe girmez; ikisine de koordinat, ad ve konum yazılmaz.
// Bu modül atlası tanımaz: geçerli anahtarları ve sıralamayı, işlemi başlatan ekran verir. Atlasta karşılığı kalmayan
// anahtar dosyadan yalnızca bir rota işleminde düşer.
import { parseEntryKey } from '../journal/model';

export const MAX_ROUTE_STOPS = 30;

// "here": bulunulan yer (dosyada alan yoktur); "first": ilk durak.
export type RouteStart = 'here' | 'first';

export interface SavedRoute {
  // Kayıt anahtarları ("yer:…", "mekan:…"), durak sırasıyla; yinelenmez.
  readonly stops: readonly string[];
  readonly start?: 'first';
  // Sıra elle değiştirildi: yeni durak sona eklenir, rota kendiliğinden sıralanmaz.
  readonly manual?: true;
}

export const EMPTY_ROUTE: SavedRoute = Object.freeze({ stops: Object.freeze([]) });

export interface RouteContext {
  // Durak olabilen bütün kayıtların anahtarları.
  readonly valid: { has(key: string): boolean };
  // Durakları kısa bir sıraya dizer.
  readonly sort: (stops: readonly string[], start: RouteStart) => readonly string[];
}

export const startOf = (route: SavedRoute): RouteStart => route.start ?? 'here';

function makeRoute(stops: readonly string[], start: RouteStart, manual: boolean): SavedRoute {
  return { stops, ...(start === 'first' ? { start } : {}), ...(manual ? { manual } : {}) };
}

// Elle değiştirilmemiş sırayı yeniden dizer.
const arranged = (stops: readonly string[], start: RouteStart, manual: boolean, { sort }: RouteContext) =>
  makeRoute(manual ? stops : sort(stops, start), start, manual);

const validStops = ({ stops }: SavedRoute, { valid }: RouteContext) => stops.filter((key) => valid.has(key));

export function addStop(route: SavedRoute, key: string, context: RouteContext): SavedRoute {
  const stops = validStops(route, context);
  if (stops.length >= MAX_ROUTE_STOPS || stops.includes(key) || !context.valid.has(key)) {
    return route;
  }
  return arranged([...stops, key], startOf(route), route.manual === true, context);
}

// Kalanların sırası değişmez.
export function removeStops(route: SavedRoute, keys: readonly string[], context: RouteContext): SavedRoute {
  return { ...route, stops: validStops(route, context).filter((key) => !keys.includes(key)) };
}

const missingStops = (target: SavedRoute, source: SavedRoute, context: RouteContext) => {
  const own = validStops(target, context);
  return { own, missing: validStops(source, context).filter((key) => !own.includes(key)) };
};

// Kaynağın durakları hedefe eklenince sınır aşılmıyor mu. Ortak durak bir kez sayılır.
export function canMergeRoutes(target: SavedRoute, source: SavedRoute, context: RouteContext): boolean {
  const { own, missing } = missingStops(target, source, context);
  return own.length + missing.length <= MAX_ROUTE_STOPS;
}

// Kaynağın bütün duraklarını hedefe ekler (Rotam'dan geziye taşıma). Boş hedefe rota başlangıcı ve elle sırasıyla geçer;
// dolu hedefte addStop'un kuralı işler: hedefin başlangıcı ve elle işareti değişmez. Sınır aşılacaksa hedef aynen döner.
export function mergeRoutes(target: SavedRoute, source: SavedRoute, context: RouteContext): SavedRoute {
  const { own, missing } = missingStops(target, source, context);
  if (missing.length === 0 || own.length + missing.length > MAX_ROUTE_STOPS) {
    return target;
  }
  return own.length === 0
    ? makeRoute(missing, startOf(source), source.manual === true)
    : arranged([...own, ...missing], startOf(target), target.manual === true, context);
}

// Durağı bir yukarı (-1) ya da bir aşağı (1) taşır.
export function moveStop(route: SavedRoute, key: string, step: -1 | 1, context: RouteContext): SavedRoute {
  const stops = validStops(route, context);
  const from = stops.indexOf(key);
  const to = from + step;
  if (from === -1 || to < 0 || to >= stops.length) {
    return route;
  }
  [stops[from], stops[to]] = [stops[to], stops[from]];
  return makeRoute(stops, startOf(route), true);
}

export function sortStops(route: SavedRoute, context: RouteContext): SavedRoute {
  return arranged(validStops(route, context), startOf(route), false, context);
}

export function setStart(route: SavedRoute, start: RouteStart, context: RouteContext): SavedRoute {
  return arranged(validStops(route, context), start, route.manual === true, context);
}

const isStopKey = (value: unknown): value is string => {
  const type = typeof value === 'string' ? parseEntryKey(value)?.type : undefined;
  return type === 'yer' || type === 'mekan';
};

// Hoşgörülü okuma: anlaşılmayan alan ve anahtar tek başına atılır. Durak kalmazsa boş rotadır.
export function parseSavedRoute(value: unknown): SavedRoute {
  if (value === null || typeof value !== 'object') {
    return EMPTY_ROUTE;
  }
  const { stops, start, manual } = value as Record<string, unknown>;
  const keys = Array.isArray(stops) ? [...new Set(stops.filter(isStopKey))].slice(0, MAX_ROUTE_STOPS) : [];
  return keys.length === 0 ? EMPTY_ROUTE : makeRoute(keys, start === 'first' ? 'first' : 'here', manual === true);
}
