// Testlerin beklediği sayılar, il dosyalarının kendisinden: atlasa kayıt eklenince beklenti de büyür. Uygulamanın listeleme,
// uzaklık ve güzergâh işlevleri burada kullanılmaz; sonuç onlardan bağımsız bir yolla bulunur.
import { centerOf } from '../provinceGraph';
import { atlasByPlate } from './index.ts';

interface Point {
  readonly lat: number;
  readonly lon: number;
}

const files = Object.values(atlasByPlate);

interface Placed {
  readonly lat: number | null;
  readonly lon: number | null;
  readonly approx?: Point;
}

// Kaydın noktası: kesin koordinat; withApprox istenir ve kesin yoksa adresten hesaplanan yaklaşık nokta; yoksa null.
function pointOf({ lat, lon, approx }: Placed, withApprox: boolean): Point | null {
  if (lat !== null && lon !== null) {
    return { lat, lon };
  }
  return withApprox && approx ? { lat: approx.lat, lon: approx.lon } : null;
}

// Atlastaki yer, lezzet ve mekânların sayısı ("Ne alınır" kayıtları deftere girmez).
export const RECORD_COUNT = files.reduce((sum, { places, foods, venues }) => sum + places.length + foods.length + venues.length, 0);

// İlin mekânları: hepsi, haritada yeri olanlar (yaklaşık konumlular dahil) ve olmayanlar. İl haritasının sayıları.
export function venueCount(plate: number): { total: number; located: number; unlocated: number } {
  const { venues } = atlasByPlate[plate];
  const located = venues.filter((venue) => pointOf(venue, true) !== null).length;
  return { total: venues.length, located, unlocated: venues.length - located };
}

export interface LocatedRow extends Point {
  readonly key: string;
  readonly plate: number;
  readonly name: string;
  readonly isClosed: boolean;
}

const rowsOf = (withApprox: boolean): LocatedRow[] =>
  files.flatMap(({ province, places, venues }) =>
    [...places.map((record) => ({ type: 'yer', record })), ...venues.map((record) => ({ type: 'mekan', record }))].flatMap(({ type, record }) => {
      const { id, name, status } = record;
      const point = pointOf(record, withApprox);
      return point === null ? [] : [{ key: `${type}:${id}`, plate: province, name, ...point, isClosed: status === 'kapandi' }];
    }),
  );

// Kesin koordinatlı yerler ve mekânlar; kapananlar da vardır.
export const LOCATED_ROWS: readonly LocatedRow[] = rowsOf(false);
const openRows = LOCATED_ROWS.filter(({ isClosed }) => !isClosed);
// Yaklaşık konumluların da katıldığı açık kayıtlar.
const openRowsWithApprox = rowsOf(true).filter(({ isClosed }) => !isClosed);

const RADIUS_KM = 6371.0088;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

// Kuş uçuşu uzaklık: noktaları yerin merkezinden gösteren iki birim vektörün arasındaki açıdan.
export function arcKm(a: Point, b: Point): number {
  const vector = ({ lat, lon }: Point) => {
    const [phi, lambda] = [radians(lat), radians(lon)];
    return [Math.cos(phi) * Math.cos(lambda), Math.cos(phi) * Math.sin(lambda), Math.sin(phi)];
  };
  const [[ax, ay, az], [bx, by, bz]] = [vector(a), vector(b)];
  const cross = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
  return RADIUS_KM * Math.atan2(cross, ax * bx + ay * by + az * bz);
}

const within = (rows: readonly LocatedRow[], origin: Point, radiusKm: number) => rows.filter((row) => arcKm(origin, row) <= radiusKm);

// Noktaya en çok radiusKm uzaktaki kapanmamış, kesin koordinatlı kayıtlar; rowsWithinWithApprox yaklaşıkları da sayar
// (Yakınımda ekranı).
export const rowsWithin = (origin: Point, radiusKm: number): LocatedRow[] => within(openRows, origin, radiusKm);
export const rowsWithinWithApprox = (origin: Point, radiusKm: number): LocatedRow[] => within(openRowsWithApprox, origin, radiusKm);

export interface RowOnLine extends LocatedRow {
  readonly offKm: number;
  readonly alongKm: number;
}

// Parçaya uzaklık, üçgenin üç kenarından: uçtaki açı genişse uç, değilse yükseklik. Parça, orta enleminde düzleme açılır.
function placeOnSegment(start: Point, end: Point, point: Point): { offKm: number; share: number } {
  const perLat = radians(RADIUS_KM);
  const perLon = perLat * Math.cos(radians((start.lat + end.lat) / 2));
  const side = (a: Point, b: Point) => Math.hypot((a.lon - b.lon) * perLon, (a.lat - b.lat) * perLat);
  const [base, toStart, toEnd] = [side(start, end), side(start, point), side(end, point)];
  if (toEnd ** 2 >= toStart ** 2 + base ** 2) {
    return { offKm: toStart, share: 0 };
  }
  if (toStart ** 2 >= toEnd ** 2 + base ** 2) {
    return { offKm: toEnd, share: 1 };
  }
  const foot = (toStart ** 2 + base ** 2 - toEnd ** 2) / (2 * base);
  return { offKm: Math.sqrt(Math.max(0, toStart ** 2 - foot ** 2)), share: foot / base };
}

// İl merkezlerini birleştiren çizgiye en çok nearKm uzaktaki kapanmamış kayıtlar (Yol üstü); yol sırasıyla, eşitlikte ada
// göre. rowsAlong yalnız kesin koordinatlıları, rowsAlongWithApprox yaklaşıkları da sayar.
export const rowsAlong = (chain: readonly number[], nearKm: number): RowOnLine[] => along(openRows, chain, nearKm);
export const rowsAlongWithApprox = (chain: readonly number[], nearKm: number): RowOnLine[] => along(openRowsWithApprox, chain, nearKm);

function along(source: readonly LocatedRow[], chain: readonly number[], nearKm: number): RowOnLine[] {
  const centers = chain.map(centerOf);
  const rows = source.map((row): RowOnLine => {
    let [offKm, alongKm, passed] = [Infinity, 0, 0];
    for (let index = 1; index < centers.length; index += 1) {
      const [start, end] = [centers[index - 1], centers[index]];
      const found = placeOnSegment(start, end, row);
      if (found.offKm < offKm) {
        [offKm, alongKm] = [found.offKm, passed + found.share * arcKm(start, end)];
      }
      passed += arcKm(start, end);
    }
    return { ...row, offKm, alongKm };
  });
  return rows.filter(({ offKm }) => offKm <= nearKm).sort((a, b) => a.alongKm - b.alongKm || a.name.localeCompare(b.name, 'tr'));
}
