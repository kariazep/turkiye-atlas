// Yakınımda haritasının çerçevesi ve taban kutusu (saf işlevler).
import { unprojectPoint } from '../../data/provinceGeometry.ts';
import { toMapPoint, turkeyMap } from '../../data/turkeyMap.ts';
import { distanceKm, type Coordinates } from '../distance.ts';
import { FRAME_WIDTH } from './constants.ts';
import { pointsBox, unionBoxes, type Box, type Frame, type XY } from './view.ts';

// Taban kutu konumla ve yarıçapla değiştiği için çerçevenin oranı sabittir; yerleşim zıplamaz.
export const NEARBY_FRAME: Frame = { width: FRAME_WIDTH, height: Math.round(FRAME_WIDTH * 0.9) };

const MIN_WIDTH_KM = 2;

// Konum ile listelenen kayıtların kutusu, en az 2 km genişlikte. Yarıçap dairesine göre değildir: kayıtlar yakınsa
// daire dışarıda kalır, işaretler ayrışır.
export function nearbyBaseBox(position: Coordinates, points: readonly XY[]): Box {
  const [x, y] = toMapPoint(position.lat, position.lon);
  const box = unionBoxes({ minX: x, minY: y, maxX: x, maxY: y }, pointsBox(points));
  const middleX = (box.minX + box.maxX) / 2;
  const middleY = (box.minY + box.maxY) / 2;
  const at = (offset: number) => unprojectPoint(turkeyMap.projection, middleX + offset, middleY);
  const halfWidth = MIN_WIDTH_KM / distanceKm(at(0), at(1)) / 2;
  return { ...box, minX: Math.min(box.minX, middleX - halfWidth), maxX: Math.max(box.maxX, middleX + halfWidth) };
}
