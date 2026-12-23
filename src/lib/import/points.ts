// Dosyadaki noktayı atlasa bağlar: ili, ilçesi ve benzer kaydı. Deftere yazmaz; yazılacak bilgiyi ownInfoOf verir. Konumu
// istemez ve okumaz.
import type { AtlasSource } from '../../data/atlas/types';
import { loadDistricts as loadDistrictMap, type DistrictMap } from '../../data/districts';
import { parseRings, ringsContain, type Point } from '../../data/provinceGeometry';
import { provinceAt, provinceContains, toMapPoint, turkeyMap } from '../../data/turkeyMap';
import { strings } from '../../strings';
import { TURKEY_BOX, isInTurkeyBox } from '../coordinates';
import { KM_PER_DEGREE, distanceKm, type Coordinates } from '../distance';
import { groupBy, recordIndex } from '../journal/derived';
import type { OwnPlace } from '../journal/model';
import { foldTr } from '../turkish';
import type { GpxPoint } from './gpx';

// Bu kadar noktada bir ekranın çizilmesi için ara verilir.
export const BATCH_SIZE = 200;
// Adı başka olan kayıt bu kadar yakındaysa aynı yer olabilir.
const NEAR_KM = 0.2;
// İlçe çizimlerine bakılacak iller büyük haritadan bu payla seçilir (harita birimi). Varsayılan 6 birim yetmiyor: ilçe
// çizimlerinden alınan 31.024 noktanın 112'sinde doğru ili eliyordu, 14'te hiçbirinde.
const PROVINCE_TOLERANCE_UNITS = 14;

// Noktaya benzeyen kayıt: aynı ilde aynı adlı atlas kaydı ya da kendi yeri; yoksa yakınındaki yer ya da mekân.
export type SimilarRecord = {
  readonly key: string;
  readonly name: string;
  // Kendi eklediğin yer; değilse atlasın kaydı.
  readonly isOwn: boolean;
} & ({ readonly by: 'name' } | { readonly by: 'near'; readonly distanceKm: number });

export interface ImportPoint extends GpxPoint {
  // Plaka; null: Türkiye'nin dışında, eklenemez.
  readonly province: number | null;
  // Noktayı içeren ilçe çiziminin adı; yoksa null (isAtBorder).
  readonly district: string | null;
  readonly similar: SimilarRecord | null;
}

// Hiçbir ilçe çizimi noktayı içermiyor: kıyı ya da ada olabilir, sınırın öte yanı da olabilir. İli yakınlıkla bulunmuştur.
export const isAtBorder = ({ province, district }: Pick<ImportPoint, 'province' | 'district'>): boolean =>
  province !== null && district === null;

// Kendi yerlerine yazılacak bilgi; eklenemeyen noktada undefined. Yerin türü yazılmaz: "Diğer"dir.
export function ownInfoOf({ name, province, district, lat, lon }: ImportPoint): OwnPlace | undefined {
  return province === null ? undefined : { name, province, ...(district !== null && { district }), lat, lon };
}

interface KnownRecord {
  readonly key: string;
  readonly name: string;
  readonly province: number;
  readonly isOwn: boolean;
  // Lezzetin ve bazı mekânların konumu yoktur.
  readonly position: Coordinates | null;
}

// En yakını ve uzaklığı; konumu olmayanlar sonda, eşitlikte ilki.
function nearestTo(point: Coordinates, records: readonly KnownRecord[]): { record: KnownRecord; distanceKm: number } | undefined {
  let nearest: { record: KnownRecord; distanceKm: number } | undefined;
  for (const record of records) {
    const distance = record.position ? distanceKm(point, record.position) : Infinity;
    if (!nearest || distance < nearest.distanceKm) {
      nearest = { record, distanceKm: distance };
    }
  }
  return nearest;
}

// Uzaklık hesabından önceki eleme kutusunun yarısı (derece). Boylam derecesi en kuzeyde en kısadır.
const NEAR_LAT = (NEAR_KM * 1.01) / KM_PER_DEGREE;
const NEAR_LON = NEAR_LAT / Math.cos((TURKEY_BOX.maxLat * Math.PI) / 180);

// Defterin dizini (atlasFor) için benzer kaydı bulan işlevi kurar; adlar bir kez katlanır. Kapandı denmiş kayıt da sayılır.
export function similarFinder(source: AtlasSource): (point: GpxPoint, province: number) => SimilarRecord | null {
  const records = [...recordIndex(source)]
    .map(([key, { type, plate, record }]): KnownRecord => {
      const { lat, lon, own } = type === 'lezzet' ? { lat: null, lon: null } : record;
      return { key, name: record.name, province: plate, isOwn: own === true, position: lat === null || lon === null ? null : { lat, lon } };
    })
    // Kendi yerlerin önce: atlastaki yer bir kez alındıysa ikisi aynı noktadadır ve "Kendi yerlerinde var" yazmalıdır.
    .sort((a, b) => Number(b.isOwn) - Number(a.isOwn));
  const nameKey = (province: number, folded: string) => `${province} ${folded}`;
  const byName = groupBy(records, ({ province, name }) => nameKey(province, foldTr(name)));
  const located = records.filter(({ position }) => position !== null);
  return (point, province) => {
    // Adı olmayan noktanın yer tutucusu ad değildir: uzaktaki başka bir adsız yer onunla aynı değildir.
    const folded = point.name === strings.importPlaces.unnamed ? '' : foldTr(point.name);
    const named = folded === '' ? undefined : nearestTo(point, byName.get(nameKey(province, folded)) ?? []);
    if (named) {
      const { key, name, isOwn } = named.record;
      return { by: 'name', key, name, isOwn };
    }
    const around = located.filter(
      ({ position }) =>
        position !== null && Math.abs(position.lat - point.lat) <= NEAR_LAT && Math.abs(position.lon - point.lon) <= NEAR_LON,
    );
    const near = nearestTo(point, around);
    if (!near || near.distanceKm > NEAR_KM) {
      return null;
    }
    const { key, name, isOwn } = near.record;
    return { by: 'near', key, name, isOwn, distanceKm: near.distanceKm };
  };
}

// Çizimin halkaları ve onları saran kutu: noktaların çoğu kutuyla elenir.
interface Shape {
  readonly rings: readonly Point[][];
  readonly min: Point;
  readonly max: Point;
}

function shapeOf(d: string): Shape {
  const rings = parseRings(d);
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of rings.flat()) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { rings, min: [minX, minY], max: [maxX, maxY] };
}

const isInBox = ({ min, max }: Shape, [x, y]: Point, margin = 0) =>
  x >= min[0] - margin && x <= max[0] + margin && y >= min[1] - margin && y <= max[1] + margin;

type NamedShape = Shape & { readonly name: string };

export interface PlaceDeps {
  // İlin ilçe çizimleri; dosya yüklenemezse null.
  loadDistricts?: (plate: number) => Promise<DistrictMap | null>;
  // İki parça arasındaki ara.
  pause?: () => Promise<void>;
}

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// Noktaların ilini, ilçesini ve benzer kaydını bulur; sıra değişmez. source: defterin dizini (atlasFor).
// İl, noktayı içeren ilçe çizimininkidir: büyük harita kabadır, il sınırına yakın noktada komşu ili gösterebilir. İçeren
// çizim yoksa (ya da dosyası yüklenemediyse) il büyük haritadan gelir ve nokta sınırda sayılır.
export async function placePoints(
  points: readonly GpxPoint[],
  source: AtlasSource,
  { loadDistricts = loadDistrictMap, pause = nextTask }: PlaceDeps = {},
): Promise<ImportPoint[]> {
  const findSimilar = similarFinder(source);
  const provinceShapes = turkeyMap.provinces.map(({ plate, d }) => ({ plate, shape: shapeOf(d) }));
  const districtShapes = new Map<number, readonly NamedShape[]>();
  const load = async (plate: number) => {
    const map = await loadDistricts(plate);
    districtShapes.set(plate, map?.districts.map(({ name, d }) => ({ name, ...shapeOf(d) })) ?? []);
  };
  // Noktanın içinde olabileceği iller.
  const candidatesOf = ({ lat, lon }: Coordinates): number[] => {
    const position = toMapPoint(lat, lon);
    return provinceShapes.flatMap(({ plate, shape }) =>
      isInBox(shape, position, PROVINCE_TOLERANCE_UNITS) && provinceContains(plate, lat, lon, PROVINCE_TOLERANCE_UNITS) ? [plate] : [],
    );
  };
  const locate = (point: GpxPoint, candidates: readonly number[]): Pick<ImportPoint, 'province' | 'district'> => {
    const position = toMapPoint(point.lat, point.lon);
    for (const plate of candidates) {
      const found = districtShapes.get(plate)?.find((shape) => isInBox(shape, position) && ringsContain(shape.rings, position));
      if (found) {
        return { province: plate, district: found.name };
      }
    }
    return { province: isInTurkeyBox(point) ? provinceAt(point.lat, point.lon) : null, district: null };
  };

  const placed: ImportPoint[] = [];
  for (let start = 0; start < points.length; start += BATCH_SIZE) {
    if (start > 0) {
      await pause();
    }
    const batch = points
      .slice(start, start + BATCH_SIZE)
      .map((point) => ({ point, candidates: isInTurkeyBox(point) ? candidatesOf(point) : [] }));
    const missing = new Set(batch.flatMap(({ candidates }) => candidates).filter((plate) => !districtShapes.has(plate)));
    await Promise.all([...missing].map(load));
    for (const { point, candidates } of batch) {
      const found = locate(point, candidates);
      placed.push({ ...point, ...found, similar: found.province === null ? null : findSimilar(point, found.province) });
    }
  }
  return placed;
}
