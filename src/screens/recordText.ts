// Kayıtların liste ve ayrıntı ekranındaki ek bilgi satırları (saf metin işleri).
import { monthRanges } from '../data/atlas/derive';
import type { AtlasFood, AtlasPlace, AtlasVenue, BuySource } from '../data/atlas/types';
import { formatDistance } from '../lib/distance';
import { sectionForType } from '../lib/route';
import type { KindFilter } from '../lib/search';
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

// Mekân ayrıntısı: "Merkez · 1926'dan beri"; kuruluş yılı bilinmiyorsa yalnızca ilçe.
export function venueDetailMeta(venue: AtlasVenue): string {
  return venue.founded === undefined ? venue.district : join([venue.district, strings.record.since(venue.founded)]);
}

// Satış kaynağı: "Tescil ettiren · Sivrice".
export function buySourceMeta(source: BuySource): string {
  const kind = strings.record.buySourceKinds[source.kind];
  return source.district === undefined ? kind : join([kind, source.district]);
}

// Ayların ekran okuyucu için okunuşu: "nisandan hazirana, eylülden ekime".
export function spokenMonths(months: readonly number[]): string {
  if (months.length === 12) {
    return strings.record.allYearSpoken;
  }
  return monthRanges(months)
    .map(([start, end]) => strings.record.monthRangeSpoken(start, end))
    .join(strings.listSeparator);
}

// Mesafe varsa ek bilginin başına eklenir: "2,3 km · Kale · Harput"; yoksa ek bilgi aynen kalır.
export function withDistanceMeta(distanceKm: number | null, meta: string): string {
  return distanceKm === null ? meta : strings.withDistance(formatDistance(distanceKm), meta);
}

// Birden çok ziyarette ek bilginin sonuna eklenir: "Kale · Harput · 2 kez"; tek ziyarette ek bilgi aynen kalır.
export function withVisitsMeta(count: number, meta: string): string {
  return count > 1 ? strings.withVisitCount(meta, count) : meta;
}

// Tür çipinin yazısı (Ara ve Defterim): "Hepsi" ya da bölüm adı.
export function kindLabel(kind: KindFilter): string {
  return kind === 'all' ? strings.search.allKinds : strings.sections[sectionForType(kind)];
}
