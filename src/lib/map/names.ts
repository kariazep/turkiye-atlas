// Haritadaki yer adlarının yerleşimi (saf işlev). Ad, işaretlerin, karelerin ve önceki adların üstüne binmez, çerçeveden
// taşmaz; hiçbir yere sığmayan ad yazılmaz. Ölçüler hesap çerçevesinin pikselidir.
import type { Frame, XY } from './view.ts';

// Yazılmak istenen ad. Kare ile gösterilen nokta (il merkezi) adını yanına, alan adı ise noktanın kendisine ister.
export interface NameAnchor extends XY {
  readonly key: string;
  readonly text: string;
  readonly square: boolean;
  // Bu anahtarlı ad yazıldıysa bu ad yazılmaz: merkez ilçe, il merkeziyle aynı yeri anlatır.
  readonly insteadOf?: string;
  // Adın anlattığı alan (AreaAt); verilmezse noktanın içinde durduğu alan. Kıyıdaki il merkezinin noktası denize düşebilir.
  readonly area?: string;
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

// Tam sınırında duran komşu yer (around) yuvarlama hatasıyla çakışıyor sayılmasın.
const ROUNDING = 1e-6;

const rectsMeet = (a: Rect, b: Rect) =>
  Math.abs(a.x - b.x) < a.halfWidth + b.halfWidth + GAP - ROUNDING && Math.abs(a.y - b.y) < a.halfHeight + b.halfHeight;

// Daire ile dikdörtgenin en yakın noktası arasındaki uzaklık yarıçaptan küçük mü?
const circleMeets = (center: XY, radius: number, rect: Rect) =>
  Math.hypot(
    Math.max(0, Math.abs(center.x - rect.x) - rect.halfWidth),
    Math.max(0, Math.abs(center.y - rect.y) - rect.halfHeight),
  ) < radius - ROUNDING;

// Noktanın çevresinde, ona değmeyen yerler: altı, üstü, sağı, solu; sonra altında ve üstünde yana kaymış dört yer.
// Kenara yakın noktanın altındaki ve üstündeki ad çerçeveye sığacak kadar içeri kayar.
function around({ x, y }: XY, halfWidth: number, halfHeight: number, clearance: number, { width }: Frame): XY[] {
  const [across, down] = [clearance + halfWidth, clearance + halfHeight];
  const inside = Math.min(Math.max(x, halfWidth), width - halfWidth);
  return [
    { x: inside, y: y + down },
    { x: inside, y: y - down },
    { x: x + across, y },
    { x: x - across, y },
    ...[down, -down].flatMap((dy) => [halfWidth, -halfWidth].map((dx) => ({ x: x + dx, y: y + dy }))),
  ];
}

// Ad, işaretin noktadan uzak yanına geçmez: Boğaz'ın doğusundaki ilçenin adı batısına yazılmaz. Nokta işaretin
// ortasındaysa (birkaç piksel) dört yan da olur.
const isOnSameSide = (mark: XY, point: XY, spot: XY) =>
  (point.x - mark.x) * (spot.x - mark.x) + (point.y - mark.y) * (spot.y - mark.y) >= -4 * Math.hypot(spot.x - mark.x, spot.y - mark.y);

// Noktanın içinde durduğu alanın (ilçenin) anahtarı; hiçbirinin içinde değilse null.
export type AreaAt = (point: XY) => string | null;

// Başkasının adı seçili alana en çok bu payıyla girer; fazlasında okuyan onu seçili alanın adı sanır. Pay, adın kutusuna
// eşit aralıkla dağılan (kenarları da kapsayan) noktalarla ölçülür.
const MAX_SPILL = 0.1;
const SPILL_COLUMNS = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
const SPILL_ROWS = [-1, 0, 1];
const SPILL_POINTS = SPILL_ROWS.flatMap((dy) => SPILL_COLUMNS.map((dx) => ({ dx, dy })));

// Adlar verilen sırayla yerleşir; önceki ad yerini korur. textScale: yazı boyu ayarının katsayısı. areaAt: haritadaki
// alanlar. Adın ortası, anlattığından başka bir alana düşmez: okuyan onu o alanın adı sanar.
// chosen: seçili alanlar; başkasının adı, il merkezininki de, oraya taşmaz.
export function placeNames(
  anchors: readonly NameAnchor[],
  marks: readonly Obstacle[],
  frame: Frame,
  textScale: number,
  areaAt: AreaAt = () => null,
  chosen: readonly string[] = [],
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

  return anchors.flatMap(({ key, text, x, y, square, insteadOf, area }) => {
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
    const own = area ?? areaAt({ x, y });
    const isChosen = (point: XY) => chosen.includes(areaAt(point) ?? '');
    const isForeign = chosen.length > 0 && !chosen.includes(own ?? '');
    const spills = (rect: Rect) =>
      isForeign &&
      SPILL_POINTS.filter(({ dx, dy }) => isChosen({ x: rect.x + dx * halfWidth, y: rect.y + dy * halfHeight })).length >
        MAX_SPILL * SPILL_POINTS.length;
    const isOwnPlace = (rect: Rect) => [null, own].includes(areaAt(rect)) && !spills(rect);
    const free = candidates
      .map((point): Rect => ({ ...point, halfWidth, halfHeight }))
      .filter((rect) => isFree(rect) && !(ownSquare && rectsMeet(ownSquare, rect)));
    // İl merkezinin karesi yerini kendisi gösterir; adı, başka yer yoksa komşu alana da yazılır, seçili alana yazılmaz.
    const spot = free.find(isOwnPlace) ?? (square ? free.find((rect) => !spills(rect)) : undefined);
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
