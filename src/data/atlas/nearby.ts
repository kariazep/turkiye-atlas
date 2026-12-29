// Yakınımda derlemesi: koordinatı olan bütün yer ve mekân kayıtları, il sınırına bakılmadan (saf işlevler).
// Lezzetlerin konumu yoktur; bu listede yer almaz. Kapanan (status 'kapandi') kayıtlar da girmez.
import { sortByDistance, type Coordinates } from '../../lib/distance.ts';
import { isVisited, isWished, type Journal } from '../../lib/journal/model';
import type { ProvinceAt } from '../provinceGeometry.ts';
import type { AtlasSource, Place, Venue } from './types.ts';

export type NearbyRecord =
  | { type: 'yer'; plate: number; record: Place }
  | { type: 'mekan'; plate: number; record: Venue };

export interface NearbyItem {
  entry: NearbyRecord;
  distanceKm: number;
}

// Konumlu kayıt; sıralamanın ad karşılaştırması için kaydın adını ve koordinatını dışarı taşır.
export interface LocatedEntry {
  name: string;
  lat: number;
  lon: number;
  entry: NearbyRecord;
}

// Kapanmamış kayıt: Yakınımda'nın listesi de haritada yeri olmayanların sayısı da aynı kurala bakar.
const isOpen = (record: Place | Venue) => record.status !== 'kapandi';

// Koordinatı olan ve kapanmamış bütün kayıtlar, plaka sırasıyla: Yakınımda'nın, Yol üstü'nün ve Rotam'ın adayları.
export function locatedEntries(source: AtlasSource): LocatedEntry[] {
  const result: LocatedEntry[] = [];
  for (const atlas of Object.values(source)) {
    const plate = atlas.province;
    for (const place of atlas.places) {
      if (isOpen(place) && place.lat !== null && place.lon !== null) {
        result.push({ name: place.name, lat: place.lat, lon: place.lon, entry: { type: 'yer', plate, record: place } });
      }
    }
    for (const venue of atlas.venues) {
      if (isOpen(venue) && venue.lat !== null && venue.lon !== null) {
        result.push({ name: venue.name, lat: venue.lat, lon: venue.lon, entry: { type: 'mekan', plate, record: venue } });
      }
    }
  }
  return result;
}

// Koordinatı olan ve kapanmamış bütün kayıtlar, yakından uzağa (eşitlikte ada göre).
export function recordsByDistance(
  origin: Coordinates,
  source: AtlasSource,
): NearbyItem[] {
  return sortByDistance(locatedEntries(source), origin).map(({ item, distanceKm }) => ({
    entry: item.entry,
    // Burada her kaydın koordinatı vardır.
    distanceKm: distanceKm ?? 0,
  }));
}

// Seçilen yarıçaptaki (sınır dahil) kayıtlar, yakından uzağa.
export function nearbyRecords(
  origin: Coordinates,
  radiusKm: number,
  source: AtlasSource,
): NearbyItem[] {
  return recordsByDistance(origin, source).filter((item) => item.distanceKm <= radiusKm);
}

// En yakın kayıt (yarıçapta kayıt yokken gösterilir); hiç kayıt yoksa undefined.
export function nearestRecord(
  origin: Coordinates,
  source: AtlasSource,
): NearbyItem | undefined {
  return recordsByDistance(origin, source)[0];
}

// Bir ilin kapanmamış olup koordinatı bilinmeyen mekânlarının sayısı. Yalnızca mekânlar sayılır: atlasın yerlerinin
// hepsinin koordinatı vardır (kendi eklediğin yer noktasız olabilir, o sayılmaz), lezzetlerin konumu olmaz.
export function unlocatedVenueCount(plate: number, source: AtlasSource): number {
  return source[plate]?.venues.filter((venue) => isOpen(venue) && (venue.lat === null || venue.lon === null)).length ?? 0;
}

// Bulunulan il: provinceAt'in verdiği il; o bulamazsa en yakın kaydın ili; hiç kayıt da yoksa null.
export function currentPlate(origin: Coordinates, source: AtlasSource, provinceAt: ProvinceAt): number | null {
  return provinceAt(origin.lat, origin.lon) ?? nearestRecord(origin, source)?.entry.plate ?? null;
}

// Tür ve durum süzgeci. unvisited: ziyareti olmayan her kayıt (istekliler dahil).
export interface NearbyFilters {
  readonly kind: 'all' | NearbyRecord['type'];
  readonly status: 'all' | 'unvisited' | 'wished';
}

// Süzgeç seçenekleri, ekrandaki sırayla.
export const NEARBY_KINDS: readonly NearbyFilters['kind'][] = ['all', 'yer', 'mekan'];
export const NEARBY_STATUSES: readonly NearbyFilters['status'][] = ['all', 'unvisited', 'wished'];
export const DEFAULT_FILTERS: NearbyFilters = Object.freeze({ kind: 'all', status: 'all' });

export function isDefaultFilters(filters: NearbyFilters): boolean {
  return filters.kind === 'all' && filters.status === 'all';
}

// Kayıt süzgece uyuyor mu?
export function matchesNearby({ type, record }: NearbyRecord, journal: Journal, { kind, status }: NearbyFilters): boolean {
  if (kind !== 'all' && type !== kind) {
    return false;
  }
  if (status === 'all') {
    return true;
  }
  return status === 'wished' ? isWished(journal, type, record.id) : !isVisited(journal, type, record.id);
}

// Süzgece uyan kayıtlar, verilen sırayla.
export function filterNearby(items: readonly NearbyItem[], journal: Journal, filters: NearbyFilters): NearbyItem[] {
  return items.filter(({ entry }) => matchesNearby(entry, journal, filters));
}
