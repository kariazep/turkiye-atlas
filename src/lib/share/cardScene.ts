// Paylaşım kartının sahnesi (saf): içerikten, 1080 × 1350 birimlik görselin biçimleri. Birim, görselin pikselidir. Sahne
// renk ve yazı tipini adıyla taşır; değerleri çizen katman theme.css'ten okur (cardPainter.ts).
import { parseRings, ringsContain, type Point } from '../../data/provinceGeometry.ts';
import { provinces } from '../../data/provinces.ts';
import { turkeyMap, type TurkeyMapProvince } from '../../data/turkeyMap.ts';
import { strings } from '../../strings';
import { pathBox, unionBoxes, type Box } from '../map/view.ts';
import { stampDrawing, type StampDrawing } from '../stampGeometry.ts';
import type { CardContent } from './cardContent';

// theme.css'teki --card-… adları.
export type CardColor = 'paper' | 'paper-alt' | 'divider' | 'ink' | 'ink-muted' | 'accent' | 'on-accent' | 'outline';
// Başlık yazısı (yarı kalın), gövde ve yarı kalın gövde.
export type CardFont = 'serif' | 'sans' | 'sans-semibold';

export type MeasureText = (text: string, font: CardFont, size: number) => number;

export interface CardRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type CardShape =
  | (CardRect & { readonly kind: 'rect'; readonly fill: CardColor })
  // Harita biriminde yol: önce scale ile büyür, sonra (x, y)'ye kayar. lineWidth kartın birimindedir.
  | {
      readonly kind: 'path';
      readonly d: string;
      readonly x: number;
      readonly y: number;
      readonly scale: number;
      readonly fill: CardColor;
      readonly stroke: CardColor;
      readonly lineWidth: number;
      readonly clip?: CardRect;
    }
  // y taban çizgisidir; spacing harf aralığı.
  | {
      readonly kind: 'text';
      readonly text: string;
      readonly x: number;
      readonly y: number;
      readonly font: CardFont;
      readonly size: number;
      readonly color: CardColor;
      readonly align?: 'center';
      readonly spacing?: number;
    }
  // Yatay ayırıcı; y çizginin ortasıdır.
  | { readonly kind: 'line'; readonly x: number; readonly y: number; readonly width: number; readonly lineWidth: number; readonly color: CardColor }
  // Küçük damga, merkezi (x, y); çizimi uygulamadakiyle aynıdır (stampGeometry.ts).
  | { readonly kind: 'stamp'; readonly x: number; readonly y: number; readonly scale: number; readonly drawing: StampDrawing; readonly color: CardColor };

export interface CardScene {
  readonly width: number;
  readonly height: number;
  // Çizim sırasıyla.
  readonly shapes: readonly CardShape[];
}

const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 72;
const INNER = WIDTH - 2 * MARGIN;
const STRIPE = 14;

// En büyük boydan başlayıp sığan ilk boy; hiçbiri sığmıyorsa undefined.
function largestFitting(from: number, to: number, step: number, fits: (size: number) => boolean): number | undefined {
  for (let size = from; size >= to; size -= step) {
    if (fits(size)) {
      return size;
    }
  }
  return undefined;
}

// Metnin, sonuna end konunca sığan en uzun başı. Harf (ve emoji) ortadan bölünmez.
function cut(text: string, end: string, fits: (text: string) => boolean): string {
  const letters = [...text];
  const joined = () => `${letters.join('').trimEnd()}${end}`;
  while (letters.length > 1 && !fits(joined())) {
    letters.pop();
  }
  return joined();
}

const TITLE = { size: 112, smallest: 72, step: 4, y: 236 };
// 60 harflik gezi adı sığsın ve ilk satırın İ, Ü ya da Ö'sü üst etikete değmesin.
const TITLE_TWO_LINES = { size: 56, y: 252, lineHeight: 64 };

// Başlık iki satıra, geniş satırı en dar bırakan aradan bölünür. İlk sözcüğü satıra sığmayan ad harfinden bölünür;
// ikinci satır yine de taşıyorsa “…” ile biter.
function splitTitle(title: string, widthOf: (text: string) => number): string[] {
  const fits = (line: string) => widthOf(line) <= INNER;
  const widest = (lines: readonly string[]) => Math.max(...lines.map(widthOf));
  const words = title.split(' ');
  const breaks = words
    .slice(1)
    .map((_, index) => [words.slice(0, index + 1).join(' '), words.slice(index + 1).join(' ')])
    .filter(([first]) => fits(first));
  const head = cut(title, '', fits);
  const [first, rest] =
    breaks.length > 0
      ? breaks.reduce((best, lines) => (widest(lines) < widest(best) ? lines : best))
      : [head, title.slice(head.length).trimStart()];
  return rest === '' ? [first] : [first, fits(rest) ? rest : cut(rest, '…', fits)];
}

function titleShapes(title: string, measure: MeasureText): CardShape[] {
  const line = (text: string, y: number, size: number): CardShape => ({ kind: 'text', text, x: MARGIN, y, font: 'serif', size, color: 'ink' });
  const single = largestFitting(TITLE.size, TITLE.smallest, TITLE.step, (size) => measure(title, 'serif', size) <= INNER);
  if (single !== undefined) {
    return [line(title, TITLE.y, single)];
  }
  const { size, y, lineHeight } = TITLE_TWO_LINES;
  const lines = splitTitle(title, (text) => measure(text, 'serif', size));
  return lines.map((text, index) => line(text, y - (lines.length - 1 - index) * lineHeight, size));
}

// Haritanın penceresi.
const FRAME: CardRect = { x: MARGIN, y: 290, width: INNER, height: 452 };
// Türkiye çizimi genişliğe sığar; üstteki boşluk çizimin kendi kenar payını da sayar.
const WHOLE_MAP = { x: MARGIN, y: 306, scale: INNER / turkeyMap.width, lineWidth: 1 };

interface MapPlace {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

type ProvincePath = Extract<CardShape, { kind: 'path' }>;

// Boyalı iller sonda: kâğıt rengi sınırları komşunun çizgisinin altında kalmasın. Widget'ın harita resmi de bu yolları
// çizer (src/lib/widget/mapImage.ts).
export function provincePaths(shown: readonly TurkeyMapProvince[], painted: readonly number[], { x, y, scale }: MapPlace, lineWidth: number): ProvincePath[] {
  const pathOf = ({ plate, d }: TurkeyMapProvince): ProvincePath => ({
    kind: 'path',
    d,
    x,
    y,
    scale,
    lineWidth,
    ...(painted.includes(plate) ? { fill: 'accent', stroke: 'paper' } : { fill: 'paper-alt', stroke: 'outline' }),
  });
  const isPainted = ({ plate }: TurkeyMapProvince) => painted.includes(plate);
  return [...shown.filter((province) => !isPainted(province)), ...shown.filter(isPainted)].map(pathOf);
}

// Gezinin illeri pencereye, her yanda yüzde 8 payla sığar. Pencere en az 200 harita birimi (yaklaşık 320 km) gösterir:
// tek ildeki gezide komşular da görünür.
const TRIP_PADDING = 0.08;
const MIN_TRIP_UNITS = 200;
const TRIP_LINE = 2.6;

const boxOf = ({ d }: TurkeyMapProvince) => pathBox(d) as Box;

function tripPlace(members: readonly TurkeyMapProvince[]): MapPlace {
  const { minX, minY, maxX, maxY } = members.map(boxOf).reduce(unionBoxes);
  const padded = 1 + 2 * TRIP_PADDING;
  const scale = Math.min(FRAME.width / Math.max(MIN_TRIP_UNITS, (maxX - minX) * padded), FRAME.height / ((maxY - minY) * padded));
  return {
    scale,
    x: FRAME.x + FRAME.width / 2 - ((minX + maxX) / 2) * scale,
    y: FRAME.y + FRAME.height / 2 - ((minY + maxY) / 2) * scale,
  };
}

// Gezi haritasının penceresi, harita biriminde (SVG viewBox); gezi kitabının kapağı aynı bölümü çizer.
export function tripMapView(plates: readonly number[]): string {
  const { x, y, scale } = tripPlace(plates.map((plate) => turkeyMap.provinces[plate - 1]));
  return [FRAME.x - x, FRAME.y - y, FRAME.width, FRAME.height].map((length) => (length / scale).toFixed(2)).join(' ');
}

const isInFrame = (province: TurkeyMapProvince, { x, y, scale }: MapPlace): boolean => {
  const { minX, minY, maxX, maxY } = boxOf(province);
  return (
    x + maxX * scale > FRAME.x &&
    x + minX * scale < FRAME.x + FRAME.width &&
    y + maxY * scale > FRAME.y &&
    y + minY * scale < FRAME.y + FRAME.height
  );
};

// [a, b] doğru parçası, merkezi center olan dikdörtgene değiyor mu (Liang-Barsky)?
function touchesRect([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point, halfWidth: number, halfHeight: number): boolean {
  let [enter, leave] = [0, 1];
  for (const [from, delta, half] of [
    [ax - cx, bx - ax, halfWidth],
    [ay - cy, by - ay, halfHeight],
  ]) {
    if (delta === 0) {
      if (Math.abs(from) > half) {
        return false;
      }
    } else {
      const [first, second] = [(-half - from) / delta, (half - from) / delta];
      enter = Math.max(enter, Math.min(first, second));
      leave = Math.min(leave, Math.max(first, second));
    }
  }
  return enter <= leave;
}

// Dikdörtgen bütünüyle halkaların içinde mi: ortası içeride ve hiçbir kenar ona değmiyor.
const ringsContainRect = (rings: readonly Point[][], center: Point, halfWidth: number, halfHeight: number): boolean =>
  ringsContain(rings, center) &&
  !rings.some((ring) => ring.some((point, index) => touchesRect(ring.at(index - 1) as Point, point, center, halfWidth, halfHeight)));

const NAME = { size: 36, smallest: 22, step: 2, maxProvinces: 6 };
// Adın ortasından taban çizgisine uzaklık ve adın çevresinde sınıra bırakılan pay; yazı boyuna oranla.
const NAME_BASELINE = 0.28;
const NAME_PADDING = 0.1;

// İlin adı en büyük parçasının ortasına (turkeyMap.ts, lx ve ly) yazılır; 22'de de sığmıyorsa yazılmaz.
function provinceName({ plate, d, lx, ly }: TurkeyMapProvince, place: MapPlace, measure: MeasureText): CardShape[] {
  const { name } = provinces[plate - 1];
  const rings = parseRings(d);
  const size = largestFitting(NAME.size, NAME.smallest, NAME.step, (candidate) => {
    const [halfWidth, halfHeight] = [measure(name, 'serif', candidate), candidate].map((side) => (side / 2 + candidate * NAME_PADDING) / place.scale);
    return ringsContainRect(rings, [lx, ly], halfWidth, halfHeight);
  });
  if (size === undefined) {
    return [];
  }
  const [x, y] = [place.x + lx * place.scale, place.y + ly * place.scale];
  return [{ kind: 'text', text: name, x, y: y + size * NAME_BASELINE, font: 'serif', size, color: 'on-accent', align: 'center' }];
}

function tripMap(plates: readonly number[], measure: MeasureText): CardShape[] {
  const members = plates.map((plate) => turkeyMap.provinces[plate - 1]);
  const place = tripPlace(members);
  const shown = turkeyMap.provinces.filter((province) => isInFrame(province, place));
  return [
    ...provincePaths(shown, plates, place, TRIP_LINE).map((path) => ({ ...path, clip: FRAME })),
    ...(members.length > NAME.maxProvinces ? [] : members.flatMap((province) => provinceName(province, place, measure))),
  ];
}

const STAT = { size: 92, smallest: 40, step: 4, y: 940, labelSize: 29, labelY: 984, gap: 32 };

// Sayılar eşit sütunlardadır ve hepsi aynı boydadır; dört haneli sayı sütununa sığmıyorsa hepsi birlikte küçülür.
function statShapes(stats: CardContent['stats'], measure: MeasureText): CardShape[] {
  const column = INNER / stats.length;
  const size =
    largestFitting(STAT.size, STAT.smallest, STAT.step, (candidate) =>
      stats.every(({ value }) => measure(String(value), 'serif', candidate) <= column - STAT.gap),
    ) ?? STAT.smallest;
  return stats.flatMap(({ value, label }, index): CardShape[] => {
    const x = MARGIN + index * column;
    return [
      { kind: 'text', text: String(value), x, y: STAT.y, font: 'serif', size, color: 'ink' },
      { kind: 'text', text: label, x, y: STAT.labelY, font: 'sans', size: STAT.labelSize, color: 'ink-muted' },
    ];
  });
}

const STAMP = { radius: 64, gap: 33, y: 1132, max: 6 };

// En yeni altı damga, eskiden yeniye.
function stampShapes(plates: readonly number[]): CardShape[] {
  return plates.slice(-STAMP.max).map((plate, index) => {
    const drawing = stampDrawing(plate, 'small');
    const x = MARGIN + STAMP.radius + index * (2 * STAMP.radius + STAMP.gap);
    return { kind: 'stamp', x, y: STAMP.y, scale: STAMP.radius / drawing.rings[0].radius, drawing, color: 'accent' };
  });
}

const divider = (y: number): CardShape => ({ kind: 'line', x: MARGIN, y, width: INNER, lineWidth: 3, color: 'divider' });

// Kartın sahnesi. measure: yazının genişliği; telefonda canvas'ın kendi ölçümüdür.
export function cardScene(content: CardContent, measure: MeasureText): CardScene {
  const { kind, kicker, title, note, stats, stamps, provinces: painted } = content;
  return {
    width: WIDTH,
    height: HEIGHT,
    shapes: [
      { kind: 'rect', x: 0, y: 0, width: WIDTH, height: HEIGHT, fill: 'paper' },
      { kind: 'text', text: kicker, x: MARGIN, y: 118, font: 'sans-semibold', size: 27, color: 'ink-muted', spacing: 3.4 },
      ...titleShapes(title, measure),
      ...(kind === 'trip' ? tripMap(painted, measure) : provincePaths(turkeyMap.provinces, painted, WHOLE_MAP, WHOLE_MAP.lineWidth)),
      { kind: 'text', text: note, x: MARGIN, y: 792, font: 'sans', size: 27, color: 'ink-muted' },
      divider(836),
      ...statShapes(stats, measure),
      ...(stamps.length > 0 ? [divider(1030), ...stampShapes(stamps)] : []),
      { kind: 'text', text: strings.appName, x: MARGIN, y: 1292, font: 'serif', size: 30, color: 'accent' },
      { kind: 'rect', x: 0, y: HEIGHT - STRIPE, width: WIDTH, height: STRIPE, fill: 'accent' },
    ],
  };
}
