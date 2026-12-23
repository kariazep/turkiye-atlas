// Yakınımda derlemesi: koordinatı olan bütün yer ve mekân kayıtları, il sınırına bakılmadan (saf işlevler).
// Lezzetlerin konumu yoktur; bu listede yer almaz. Kapanan (status 'kapandi') kayıtlar da girmez.
import { sortByDistance, type Coordinates } from '../../lib/distance.ts';
import { isVisited, isWished, type Journal } from '../../lib/journal/model';
import { atlasByPlate } from './index.ts';
import type { AtlasFile, AtlasPlace, AtlasVenue } from './types.ts';

export type NearbyRecord =
  | { type: 'yer'; plate: number; record: AtlasPlace }
  | { type: 'mekan'; plate: number; record: AtlasVenue };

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

// Koordinatı olan ve kapanmamış bütün kayıtlar, plaka sırasıyla: Yakınımda'nın, Yol üstü'nün ve Rotam'ın adayları.
export function locatedEntries(source: Readonly<Record<number, AtlasFile>> = atlasByPlate): LocatedEntry[] {
  const result: LocatedEntry[] = [];
  for (const atlas of Object.values(source)) {
    const plate = atlas.province;
    for (const place of atlas.places) {
      if (place.status !== 'kapandi') {
        result.push({ name: place.name, lat: place.lat, lon: place.lon, entry: { type: 'yer', plate, record: place } });
      }
    }
    for (const venue of atlas.venues) {
      if (venue.status !== 'kapandi' && venue.lat !== null && venue.lon !== null) {
        result.push({ name: venue.name, lat: venue.lat, lon: venue.lon, entry: { type: 'mekan', plate, record: venue } });
      }
    }
  }
  return result;
}

// Koordinatı olan ve kapanmamış bütün kayıtlar, yakından uzağa (eşitlikte ada göre).
export function recordsByDistance(
  origin: Coordinates,
  source: Readonly<Record<number, AtlasFile>> = atlasByPlate,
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
  source: Readonly<Record<number, AtlasFile>> = atlasByPlate,
): NearbyItem[] {
  return recordsByDistance(origin, source).filter((item) => item.distanceKm <= radiusKm);
}

// En yakın kayıt (yarıçapta kayıt yokken gösterilir); hiç kayıt yoksa undefined.
export function nearestRecord(
  origin: Coordinates,
  source: Readonly<Record<number, AtlasFile>> = atlasByPlate,
): NearbyItem | undefined {
  return recordsByDistance(origin, source)[0];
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
