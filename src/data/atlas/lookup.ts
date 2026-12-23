// Atlas içeriği üzerinde saf arama yardımcıları. Kaynak diziler hiçbir zaman değiştirilmez.
import { compareTr } from '../../lib/turkish.ts';
import type { RecordType } from '../../lib/route.ts';
import type { AtlasFood, AtlasSource, Place, ProvinceRecords, Venue } from './types.ts';

// Türüyle birlikte bulunan kayıt.
export type AtlasRecordRef =
  | { type: 'yer'; record: Place }
  | { type: 'lezzet'; record: AtlasFood }
  | { type: 'mekan'; record: Venue };

// Kullanıcının eklediği kayıt mı (birleşik dizin, merged.ts).
export function isOwnRecord(record: AtlasRecordRef['record']): boolean {
  return 'own' in record && record.own === true;
}

export interface AtlasCounts {
  places: number;
  foods: number;
  venues: number;
  total: number;
}

// Plakanın atlas içeriği; içerik henüz yoksa undefined.
export function getAtlas<T extends ProvinceRecords>(plate: number, source: Readonly<Record<number, T>>): T | undefined {
  return Object.hasOwn(source, plate) ? source[plate] : undefined;
}

// Türe ve kimliğe göre kayıt bulur.
export function findRecord(atlas: ProvinceRecords, type: RecordType, id: string): AtlasRecordRef | undefined {
  switch (type) {
    case 'yer': {
      const record = atlas.places.find((item) => item.id === id);
      return record ? { type, record } : undefined;
    }
    case 'lezzet': {
      const record = atlas.foods.find((item) => item.id === id);
      return record ? { type, record } : undefined;
    }
    case 'mekan': {
      const record = atlas.venues.find((item) => item.id === id);
      return record ? { type, record } : undefined;
    }
  }
}

// Kaydı ili bilinmeden, bütün atlasta arar; bulunduğu ilin içeriğiyle döner.
export function locateRecord(
  type: RecordType,
  id: string,
  source: AtlasSource,
): { atlas: ProvinceRecords; record: AtlasRecordRef['record'] } | undefined {
  for (const atlas of Object.values(source)) {
    const found = findRecord(atlas, type, id);
    if (found) {
      return { atlas, record: found.record };
    }
  }
  return undefined;
}

// Ada göre Türkçe sıralı yeni dizi döndürür; verilen diziye dokunmaz.
export function sortByName<T extends { name: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => compareTr(a.name, b.name));
}

// Lezzetin yendiği mekânlar, ada göre sıralı.
export function venuesForFood(atlas: ProvinceRecords, foodId: string): Venue[] {
  return sortByName(atlas.venues.filter((venue) => venue.foods.includes(foodId)));
}

// Kapanmamış olanları: "Nerede yenir" ve "Nereden alınır" bunları önerir; geçici kapalı olan kalır.
export function openVenuesForFood(atlas: ProvinceRecords, foodId: string): Venue[] {
  return venuesForFood(atlas, foodId).filter((venue) => venue.status !== 'kapandi');
}

// Mekânda yenen lezzetler, mekân kaydındaki sırayla; bilinmeyen kimlikler sessizce atlanır.
export function foodsForVenue(atlas: ProvinceRecords, venue: Venue): AtlasFood[] {
  const result: AtlasFood[] = [];
  for (const foodId of venue.foods) {
    const food = atlas.foods.find((item) => item.id === foodId);
    if (food) {
      result.push(food);
    }
  }
  return result;
}

export function countRecords(atlas: ProvinceRecords): AtlasCounts {
  const places = atlas.places.length;
  const foods = atlas.foods.length;
  const venues = atlas.venues.length;
  return { places, foods, venues, total: places + foods + venues };
}
