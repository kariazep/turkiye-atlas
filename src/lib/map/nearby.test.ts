import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { nearbyRecords } from '../../data/atlas/nearby';
import { unprojectPoint } from '../../data/provinceGeometry';
import { toMapPoint, turkeyMap } from '../../data/turkeyMap';
import { distanceKm, type Coordinates } from '../distance';
import { toMapItems, type MapItem } from './items';
import { NEARBY_FRAME, nearbyBaseBox } from './nearby';
import { fitBox, viewWidthKm, type Box } from './view';
import { emptyZoom, layoutMap } from './zoom';

// Atlas kayıtlarına bağlı beklentiler (Elazığ il merkezi): yarıçap, kayıt, işaretlerin üye sayıları, görünüm (km).
// İçerik değişince yalnızca burası güncellenir.
const ELAZIG: Coordinates = { lat: 38.6667, lon: 39.2167 };
const EXPECTED = [
  { radiusKm: 5, records: 13, marks: [5, 3, 2, 2, 1], widthKm: 7 },
  { radiusKm: 20, records: 24, marks: [13, 5, 2, 2, 1, 1], widthKm: 10 },
  { radiusKm: 50, records: 33, marks: [24, 3, 2, 2, 2], widthKm: 94 },
  { radiusKm: 100, records: 70, marks: 14, widthKm: 219 },
];

const itemsAround = (origin: Coordinates, radiusKm: number) =>
  toMapItems(
    nearbyRecords(origin, radiusKm, atlasByPlate).map(({ entry }) => ({ ...entry.record, key: `${entry.type}:${entry.record.id}` })),
    ({ key }) => key,
  ).items;

function boxKm({ minX, maxX, minY, maxY }: Box): [width: number, height: number] {
  const at = (x: number, y: number) => unprojectPoint(turkeyMap.projection, x, y);
  const y = (minY + maxY) / 2;
  return [distanceKm(at(minX, y), at(maxX, y)), distanceKm(at(minX, minY), at(minX, maxY))];
}

function contains({ minX, maxX, minY, maxY }: Box, [x, y]: readonly [number, number]) {
  return x >= minX && x <= maxX && y >= minY && y <= maxY;
}

describe('Yakınımda haritasının taban görünümü', () => {
  it('çerçevenin yüksekliği genişliğinin 0,9 katıdır', () => {
    expect(NEARBY_FRAME).toEqual({ width: 312, height: 281 });
  });

  it.each(EXPECTED)('$radiusKm km: $records kayıt; konumu ve bütün kayıtları içerir', ({ radiusKm, records, marks, widthKm }) => {
    const items = itemsAround(ELAZIG, radiusKm);
    expect(items).toHaveLength(records);
    const box = nearbyBaseBox(ELAZIG, items);
    expect(contains(box, toMapPoint(ELAZIG.lat, ELAZIG.lon))).toBe(true);
    expect(items.every(({ x, y }) => contains(box, [x, y]))).toBe(true);
    expect(Math.round(viewWidthKm(fitBox(box, NEARBY_FRAME)))).toBe(widthKm);
    const sizes = layoutMap(items, emptyZoom(''), box, NEARBY_FRAME).marks.map(({ members }) => members.length);
    if (typeof marks === 'number') {
      expect(sizes).toHaveLength(marks);
    } else {
      expect(sizes.sort((a, b) => b - a)).toEqual(marks);
    }
  });

  const [x, y] = toMapPoint(ELAZIG.lat, ELAZIG.lon);
  const point = (dx: number, dy: number) => ({ x: x + dx, y: y + dy }) as MapItem;

  it('en az 2 km genişliktedir: dar kutu ortalanarak genişler, geniş kutuya dokunulmaz', () => {
    const [width, height] = boxKm(nearbyBaseBox(ELAZIG, [point(0.2, 0)]));
    expect(width).toBeCloseTo(2, 3);
    expect(height).toBe(0);
    const narrow = nearbyBaseBox(ELAZIG, [point(0.2, 0)]);
    expect((narrow.minX + narrow.maxX) / 2).toBeCloseTo(x + 0.1);
    expect(nearbyBaseBox(ELAZIG, [point(3, -4)])).toEqual({ minX: x, minY: y - 4, maxX: x + 3, maxY: y });
  });

  it('kayıt olmasa da, konum Türkiye dışında ya da denizde olsa da kutu geçerlidir', () => {
    for (const origin of [{ lat: 0, lon: 0 }, { lat: 42.5, lon: 35 }, { lat: 36.2, lon: 37.1 }, { lat: -60, lon: 170 }]) {
      const box = nearbyBaseBox(origin, []);
      expect(boxKm(box)[0]).toBeCloseTo(2, 3);
      expect(contains(box, toMapPoint(origin.lat, origin.lon))).toBe(true);
    }
  });
});
