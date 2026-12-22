// Yakınımda derlemesi: koordinatı olan bütün yer ve mekân kayıtları, il sınırına bakılmadan (saf işlevler).
// Lezzetlerin konumu yoktur; bu listede yer almaz. Kapanan (status 'kapandi') kayıtlar da girmez.
import { sortByDistance, type Coordinates } from '../../lib/distance.ts';
import { atlasByPlate } from './index.ts';
import type { AtlasFile, AtlasPlace, AtlasVenue } from './types.ts';

export type NearbyRecord =
  | { type: 'yer'; plate: number; record: AtlasPlace }
  | { type: 'mekan'; plate: number; record: AtlasVenue };

export interface NearbyItem {
  entry: NearbyRecord;
  distanceKm: number;
}

// Sıralamanın ad karşılaştırması için kaydın adını ve koordinatını dışarı taşır.
interface LocatedEntry {
  name: string;
  lat: number;
  lon: number;
  entry: NearbyRecord;
}

function locatedEntries(source: Readonly<Record<number, AtlasFile>>): LocatedEntry[] {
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
