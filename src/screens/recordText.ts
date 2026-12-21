// Kayıtların liste ve ayrıntı ekranındaki ek bilgi satırları (saf metin işleri).
import type { AtlasFood, AtlasPlace, AtlasVenue } from '../data/atlas/types';
import { formatDistance } from '../lib/distance';
import { strings } from '../strings';

const join = (parts: string[]) => parts.join(strings.separator);

// Yer: "Kale · Merkez" (liste ve ayrıntıda aynı).
export function placeMeta(place: AtlasPlace): string {
  return join([strings.placeKinds[place.kind], place.district]);
}

// Lezzet listesi: "Meyve · Coğrafi işaretli".
export function foodListMeta(food: AtlasFood): string {
  const parts = [strings.foodCategories[food.category]];
  if (food.registered) {
    parts.push(strings.record.registered);
  }
  return join(parts);
}

// Lezzet ayrıntısı: tescil türüyle birlikte, "Meyve · Coğrafi işaretli (menşe adı)".
export function foodDetailMeta(food: AtlasFood): string {
  const parts = [strings.foodCategories[food.category]];
  if (food.registered) {
    parts.push(
      food.registrationType === null
        ? strings.record.registered
        : strings.record.registeredWithType(strings.registrationTypes[food.registrationType]),
    );
  }
  return join(parts);
}

// Mekân listesi: "Merkez · Harput köftesi, İçli köfte".
export function venueListMeta(venue: AtlasVenue, foods: readonly AtlasFood[]): string {
  const parts = [venue.district];
  if (foods.length > 0) {
    parts.push(foods.map((food) => food.name).join(strings.listSeparator));
  }
  return join(parts);
}

// Mesafe varsa ek bilginin başına eklenir: "2,3 km · Kale · Harput"; yoksa ek bilgi aynen kalır.
export function withDistanceMeta(distanceKm: number | null, meta: string): string {
  return distanceKm === null ? meta : strings.withDistance(formatDistance(distanceKm), meta);
}
