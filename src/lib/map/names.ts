// Haritadaki yer adlarının yerleşimi (saf işlev). Ad, işaretlerin, karelerin ve önceki adların üstüne binmez, çerçeveden
// taşmaz; hiçbir yere sığmayan ad yazılmaz. Ölçüler hesap çerçevesinin pikselidir.
import { ringsContain, type Point } from '../../data/provinceGeometry.ts';
import type { Frame, XY } from './view.ts';

// Yazılmak istenen ad. Kare ile gösterilen nokta (il merkezi) adını yanına, alan adı ise noktanın kendisine ister.
export interface NameAnchor extends XY {
  readonly key: string;
  readonly text: string;
  readonly square: boolean;
  // Bu anahtarlı ad yazıldıysa bu ad yazılmaz: merkez ilçe, il merkeziyle aynı yeri anlatır.
  readonly insteadOf?: string;
}

// Adların üstüne binemeyeceği daire: işaret ya da konumun halkası. clearance: ortasından adlara bırakılan boşluk.
export interface Obstacle extends XY {
  readonly clearance?: number;
}

// x ve y adın ortasıdır.
export interface PlacedName extends XY {
  readonly key: string;
  readonly text: string;
}

// theme.css'teki text-label boyu; yazı ayarıyla ölçeklenir.
export const NAME_SIZE = 12;
// İl merkezi karesinin kenarı.
export const SQUARE_SIZE = 6;
// İşaretin ortasından adlara bırakılan boşluk (seçili iğnenin halkası dahil).
const MARK_CLEARANCE = 18;
const clearanceOf = ({ clearance = MARK_CLEARANCE }: Obstacle) => clearance;
const GAP = 2;

// Inter'in harf genişlikleri (yazı boyuna oranla), biraz geniş tutulmuş. Yazı ölçülmez: sonuç her telefonda aynıdır.
function letterWidth(letter: string): number {
  if (/[ıiIİljtfr .\-/']/.test(letter)) return 0.36;
  if (/[mMwW]/.test(letter)) return 0.92;
  return letter === letter.toLocaleLowerCase('tr-TR') ? 0.62 : 0.74;
}

export function nameWidth(text: string, size: number): number {
  return [...text].reduce((sum, letter) => sum + letterWidth(letter), 0) * size;
}

interface Rect extends XY {
  readonly halfWidth: number;
  readonly halfHeight: number;
}

const rectsMeet = (a: Rect, b: Rect) =>
  Math.abs(a.x - b.x) < a.halfWidth + b.halfWidth + GAP && Math.abs(a.y - b.y) < a.halfHeight + b.halfHeight;

// Daire ile dikdörtgenin en yakın noktası arasındaki uzaklık yarıçaptan küçük mü?
const circleMeets = (center: XY, radius: number, rect: Rect) =>
  Math.hypot(
    Math.max(0, Math.abs(center.x - rect.x) - rect.halfWidth),
    Math.max(0, Math.abs(center.y - rect.y) - rect.halfHeight),
  ) < radius;

// Doğru parçası dikdörtgenden geçiyor mu? Parçanın her eksende dikdörtgenin içinde kaldığı aralıklar kesişmelidir.
function segmentMeets([ax, ay]: Point, [bx, by]: Point, { x, y, halfWidth, halfHeight }: Rect): boolean {
  let [from, to] = [0, 1];
  for (const [start, delta, half] of [[ax - x, bx - ax, halfWidth], [ay - y, by - ay, halfHeight]]) {
    if (delta === 0) {
      if (Math.abs(start) >= half) return false;
    } else {
      const ends = [(-half - start) / delta, (half - start) / delta];
      from = Math.max(from, Math.min(...ends));
      to = Math.min(to, Math.max(...ends));
    }
  }
  return from < to;
}

// Alan dikdörtgene değiyor mu: kenarı içinden geçiyor ya da dikdörtgen bütünüyle alanın içinde.
const areaMeets = (rings: readonly Point[][], rect: Rect) =>
  ringsContain(rings, [rect.x, rect.y]) ||
  rings.some((ring) => ring.some((point, index) => segmentMeets(ring.at(index - 1) as Point, point, rect)));

// Noktanın çevresinde, ona değmeyen dört yer: altı, üstü, sağı, solu. Kenara yakın noktanın altındaki ve üstündeki ad
// çerçeveye sığacak kadar içeri kayar.
function around({ x, y }: XY, halfWidth: number, halfHeight: number, clearance: number, { width }: Frame): XY[] {
  const inside = Math.min(Math.max(x, halfWidth), width - halfWidth);
  return [
    { x: inside, y: y + clearance + halfHeight },
    { x: inside, y: y - clearance - halfHeight },
    { x: x + clearance + halfWidth, y },
    { x: x - clearance - halfWidth, y },
  ];
}

// Ad, işaretin noktadan uzak yanına geçmez: Boğaz'ın doğusundaki ilçenin adı batısına yazılmaz. Nokta işaretin
// ortasındaysa (birkaç piksel) dört yan da olur.
const isOnSameSide = (mark: XY, point: XY, spot: XY) =>
  (point.x - mark.x) * (spot.x - mark.x) + (point.y - mark.y) * (spot.y - mark.y) >= -4 * Math.hypot(spot.x - mark.x, spot.y - mark.y);

// Adlar verilen sırayla yerleşir; önceki ad yerini korur. textScale: yazı boyu ayarının katsayısı. reserved: yalnızca
// noktası içinde olan adların yazılabildiği alan (seçili ilçe): komşunun adı oraya taşıp ilçenin adı sanılmaz.
export function placeNames(
  anchors: readonly NameAnchor[],
  marks: readonly Obstacle[],
  frame: Frame,
  textScale: number,
  reserved: readonly Point[][] = [],
): PlacedName[] {
  const size = NAME_SIZE * textScale;
  const halfHeight = size / 2 + 1;
  // Yazılan adlar ve onların kareleri. Adı yazılmayan merkezin karesi de çizilmez, yer kaplamaz.
  const taken: Rect[] = [];
  const squares: Rect[] = [];
  const placed = new Set<string>();
  const isFree = (rect: Rect) =>
    rect.x - rect.halfWidth >= 0 &&
    rect.x + rect.halfWidth <= frame.width &&
    rect.y - rect.halfHeight >= 0 &&
    rect.y + rect.halfHeight <= frame.height &&
    !marks.some((mark) => circleMeets(mark, clearanceOf(mark), rect)) &&
    !squares.some((square) => rectsMeet(square, rect)) &&
    !taken.some((other) => rectsMeet(other, rect));

  return anchors.flatMap(({ key, text, x, y, square, insteadOf }) => {
    if (insteadOf !== undefined && placed.has(insteadOf)) {
      return [];
    }
    const ownSquare: Rect | null = square ? { x, y, halfWidth: SQUARE_SIZE / 2, halfHeight: SQUARE_SIZE / 2 } : null;
    // Karesi önceki bir adın altında kalan merkez yazılmaz.
    if (ownSquare && taken.some((other) => rectsMeet(other, ownSquare))) {
      return [];
    }
    const halfWidth = nameWidth(text, size) / 2;
    // Noktanın üstünü örten işaretler: ad onların altına, olmazsa üstüne ya da yanına geçer.
    const covering = marks.filter((mark) => Math.hypot(mark.x - x, mark.y - y) < clearanceOf(mark) + halfHeight);
    const candidates: XY[] = [
      ...(square ? [] : [{ x, y }]),
      ...around({ x, y }, halfWidth, halfHeight, SQUARE_SIZE / 2 + GAP, frame),
      ...covering.flatMap((mark) =>
        around(mark, halfWidth, halfHeight, clearanceOf(mark), frame).filter((spot) => isOnSameSide(mark, { x, y }, spot)),
      ),
    ];
    const keepsOut = !ringsContain(reserved, [x, y]);
    const spot = candidates
      .map((point): Rect => ({ ...point, halfWidth, halfHeight }))
      .find((rect) => isFree(rect) && !(ownSquare && rectsMeet(ownSquare, rect)) && !(keepsOut && areaMeets(reserved, rect)));
    if (!spot) {
      return [];
    }
    taken.push(spot);
    if (ownSquare) {
      squares.push(ownSquare);
    }
    placed.add(key);
    return [{ key, text, x: spot.x, y: spot.y }];
  });
}
