// Atlas içeriği üzerinde saf arama yardımcıları. Kaynak diziler hiçbir zaman değiştirilmez.
import { compareTr } from '../../lib/turkish.ts';
import type { RecordType } from '../../lib/route.ts';
import { atlasByPlate } from './index.ts';
import type { AtlasFile, AtlasFood, AtlasPlace, AtlasVenue } from './types.ts';

// Türüyle birlikte bulunan kayıt.
export type AtlasRecordRef =
  | { type: 'yer'; record: AtlasPlace }
  | { type: 'lezzet'; record: AtlasFood }
  | { type: 'mekan'; record: AtlasVenue };

export interface AtlasCounts {
  places: number;
  foods: number;
  venues: number;
  total: number;
}

// Plakanın atlas içeriği; içerik henüz yoksa undefined.
export function getAtlas(plate: number, source: Readonly<Record<number, AtlasFile>> = atlasByPlate): AtlasFile | undefined {
  return Object.hasOwn(source, plate) ? source[plate] : undefined;
}

// Türe ve kimliğe göre kayıt bulur.
export function findRecord(atlas: AtlasFile, type: RecordType, id: string): AtlasRecordRef | undefined {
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
  source: Readonly<Record<number, AtlasFile>> = atlasByPlate,
): { atlas: AtlasFile; record: AtlasRecordRef['record'] } | undefined {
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
export function venuesForFood(atlas: AtlasFile, foodId: string): AtlasVenue[] {
  return sortByName(atlas.venues.filter((venue) => venue.foods.includes(foodId)));
}

// Mekânda yenen lezzetler, mekân kaydındaki sırayla; bilinmeyen kimlikler sessizce atlanır.
export function foodsForVenue(atlas: AtlasFile, venue: AtlasVenue): AtlasFood[] {
  const result: AtlasFood[] = [];
  for (const foodId of venue.foods) {
    const food = atlas.foods.find((item) => item.id === foodId);
    if (food) {
      result.push(food);
    }
  }
  return result;
}

export function countRecords(atlas: AtlasFile): AtlasCounts {
  const places = atlas.places.length;
  const foods = atlas.foods.length;
  const venues = atlas.venues.length;
  return { places, foods, venues, total: places + foods + venues };
}
