// Kayıtlardan harita öğeleri ve il haritasının taban kutusu (saf işlevler).
import { toMapPoint, turkeyMap } from '../../data/turkeyMap.ts';
import type { Locatable } from '../distance.ts';
import { pathBox, pointsBox, unionBoxes, type Box, type XY } from './view.ts';

export interface LocatableRecord extends Locatable {
  readonly id: string;
}

// Haritadaki kayıt: x ve y harita birimindedir. Anahtar bir haritada tektir; aynı haritada yer de mekân da
// olabileceği için çağıran verir.
export interface MapItem<T = unknown> {
  readonly key: string;
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
  readonly x: number;
  readonly y: number;
  readonly record: T;
}

// Konumlu kayıtları harita öğesine çevirir, konumsuzları (verilen sırayla) ayırır.
export function toMapItems<T extends Locatable>(
  records: readonly T[],
  keyOf: (record: T) => string,
): { items: MapItem<T>[]; unlocated: T[] } {
  const items: MapItem<T>[] = [];
  const unlocated: T[] = [];
  for (const record of records) {
    const { name, lat, lon } = record;
    if (lat === null || lon === null) {
      unlocated.push(record);
    } else {
      const [x, y] = toMapPoint(lat, lon);
      items.push({ key: keyOf(record), name, lat, lon, x, y, record });
    }
  }
  return { items, unlocated };
}

// İl çokgeninin kutusu ile gösterilen kayıtların kutusunun birleşimi: kaba çizginin dışına düşen kayıt da sığar.
export function provinceBaseBox(plate: number, points: readonly XY[]): Box {
  const province = turkeyMap.provinces.find((item) => item.plate === plate);
  const outline = province ? pathBox(province.d) : null;
  if (outline === null) {
    throw new Error(`Haritada il yok: ${plate}`);
  }
  return unionBoxes(outline, pointsBox(points));
}
