// Kayıtlardan harita öğeleri ve il haritasının taban kutusu (saf işlevler).
import { recordCoordinates, type PositionOptions } from '../../data/atlas/position.ts';
import type { ApproxPosition } from '../../data/atlas/types.ts';
import { toMapPoint, turkeyMap } from '../../data/turkeyMap.ts';
import type { Locatable } from '../distance.ts';
import { MIN_DISTRICT_KM } from './constants.ts';
import { atLeastWide, pathBox, pointsBox, unionBoxes, type Box, type XY } from './view.ts';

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

// Atlas kaydı (AtlasRecordRef); lezzette konum alanı yoktur.
interface RecordRef {
  readonly record: { readonly name: string; readonly lat?: number | null; readonly lon?: number | null; readonly approx?: ApproxPosition };
}

export function recordPosition({ record }: RecordRef, options?: PositionOptions): Pick<Locatable, 'lat' | 'lon'> {
  return recordCoordinates(record, options);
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

// Konumlu kayıtların harita birimindeki yerleri.
export function recordPoints(records: readonly RecordRef[], options?: PositionOptions): XY[] {
  return records.flatMap((ref) => {
    const { lat, lon } = recordPosition(ref, options);
    if (lat === null || lon === null) {
      return [];
    }
    const [x, y] = toMapPoint(lat, lon);
    return [{ x, y }];
  });
}

// Çizilen il hattı ile gösterilen kayıtların birleşik kutusu: çizginin dışına düşen kayıt da sığar. drawing: ilin ilçe
// çizimi; hattı Türkiye haritasındaki kaba çokgenden taşabilir. Yoksa (ya da yüklenmediyse) o çokgen kullanılır; çerçeve
// de hep çizimsiz kutudan hesaplanır ki yükleme bitince yerleşim zıplamasın.
export function provinceBaseBox(plate: number, points: readonly XY[], drawing?: { readonly outline: string } | null): Box {
  const d = drawing?.outline ?? turkeyMap.provinces.find((item) => item.plate === plate)?.d;
  const outline = d === undefined ? null : pathBox(d);
  if (outline === null) {
    throw new Error(`Haritada il yok: ${plate}`);
  }
  return unionBoxes(outline, pointsBox(points));
}

// Seçili ilçenin kutusu: çizimi varsa çizimin ve ilçedeki kayıtların birleşik kutusu, yoksa kayıtların kutusu. İkisi de
// yoksa null. Kaydın ilçe alanı birden çok ilçe sayıyorsa çizimlerin hepsi kutuya girer.
export function districtBaseBox(drawings: readonly { readonly d: string }[], points: readonly XY[]): Box | null {
  const records = pointsBox(points);
  const [first, ...rest] = drawings.map(({ d }) => pathBox(d)).filter((box) => box !== null);
  if (first) {
    return unionBoxes(rest.reduce(unionBoxes, first), records);
  }
  return records && atLeastWide(records, MIN_DISTRICT_KM);
}
