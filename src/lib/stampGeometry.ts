// Damga çizimi (saf hesap): ilin biçimi, halkalar, yay üstündeki harfler ve eğim. Ölçüler 200 birimlik karedir, merkezi
// (0, 0); büyük damgada bir birim bir pikseldir. Bileşen (src/components/Stamp.tsx) ve föy betiği
// (scripts/stamp-sheet.ts) yalnızca buradan çizer. Dosya uzantıları Node betikleri içindir (bkz. provinces.ts).
import { provinces } from '../data/provinces.ts';
import { turkeyMap } from '../data/turkeyMap.ts';
import { formatDateTr, toUpperTr } from './turkish.ts';

export type StampSize = 'large' | 'small';

// Ekrandaki kenar; theme.css'teki --spacing-stamp ve --spacing-stamp-small ile aynıdır.
export const STAMP_PIXELS: Record<StampSize, number> = { large: 200, small: 72 };
const VIEW_SIZE = 200;
export const STAMP_VIEW_BOX = `${-VIEW_SIZE / 2} ${-VIEW_SIZE / 2} ${VIEW_SIZE} ${VIEW_SIZE}`;

const OUTER_RADIUS = 96;

export interface StampRing {
  readonly radius: number;
  readonly width: number;
}

const RINGS: Record<StampSize, readonly StampRing[]> = {
  large: [
    { radius: OUTER_RADIUS, width: 3 },
    { radius: 68, width: 1.3 },
  ],
  small: [
    { radius: OUTER_RADIUS, width: 7 },
    { radius: OUTER_RADIUS * 0.87, width: 2.8 },
  ],
};
// İl biçiminin kutusunun köşegeni.
const SHAPE_DIAGONAL: Record<StampSize, number> = { large: 110, small: OUTER_RADIUS * 1.42 };

const round = (value: number, digits: number) => Number(value.toFixed(digits));

// Source Serif 4'ün harf genişlikleri: [yarı kalın (600), kalın (700)], yazı boyunun binde biri; pakete gömülen yazı
// tipinden ölçüldü. Yazı ekranda ölçülmez: sonuç her telefonda aynıdır. İşaretli harf (Ç, ğ, İ, â) işaretsiziyle,
// ı da i ile aynı genişliktedir.
const LETTER_WIDTHS: Readonly<Record<string, readonly [semibold: number, bold: number]>> = {
  A: [712, 712], B: [669, 687], C: [663, 665], D: [745, 751], E: [635, 631], F: [610, 608], G: [725, 727],
  H: [809, 803], I: [387, 400], J: [394, 409], K: [726, 745], L: [616, 614], M: [930, 925], N: [758, 746],
  O: [742, 747], P: [637, 656], R: [708, 729], S: [560, 579], T: [650, 671], U: [758, 757], V: [706, 703],
  Y: [667, 667], Z: [592, 599],
  a: [555, 571], b: [631, 644], c: [527, 536], d: [624, 635], e: [540, 547], f: [375, 382], g: [573, 591],
  h: [650, 661], i: [336, 344], j: [314, 326], k: [616, 641], l: [337, 346], m: [962, 970], n: [652, 662],
  o: [590, 603], p: [633, 645], r: [475, 498], s: [475, 487], t: [369, 380], u: [640, 654], v: [582, 585],
  y: [592, 599], z: [497, 506],
  '0': [547, 569], '1': [547, 569], '2': [547, 569], '3': [547, 569], '4': [547, 569], '5': [547, 569], '6': [547, 569],
  '7': [547, 569], '8': [547, 569], '9': [547, 569], '.': [307, 312], ' ': [229, 219],
};
const WIDEST = LETTER_WIDTHS.m;

// Tarayıcının birbirine yaklaştırdığı harf çiftleri (yarı kalın). Yalnızca il adlarında geçen ve genişliği belirgin
// değiştirenler; ötekiler tahmini biraz geniş bırakır.
const TIGHT_PAIRS: Readonly<Record<string, number>> = {
  AT: -80, AY: -100, DA: -62, FA: -102, LY: -104, PA: -87, TA: -82, VA: -118, YA: -98,
  Ay: -60, Va: -70, Ya: -70, Yo: -78,
};
// Tahmin gerçeğin altına inmesin: tabloda olmayan ve harfleri uzaklaştıran birkaç çift için pay.
const MARGIN = 1.01;

const baseOf = (letter: string) => (letter === 'ı' ? 'i' : letter.normalize('NFD')[0]);
const widthsOf = (letter: string) => LETTER_WIDTHS[baseOf(letter)] ?? WIDEST;

// Serif yarı kalın yazının genişliği. Gerçeğin altına inmez, 81 il adında onu en çok yüzde 4 aşar.
export function serifTextWidth(text: string, fontSize: number): number {
  const letters = [...text];
  const total = letters.reduce(
    (sum, letter, index) => sum + widthsOf(letter)[0] + (TIGHT_PAIRS[baseOf(letters[index - 1] ?? ' ') + baseOf(letter)] ?? 0),
    0,
  );
  return (total / 1000) * MARGIN * fontSize;
}

// Damgadaki (kalın) tek harfin genişliği.
export function stampLetterWidth(letter: string, fontSize: number): number {
  return (widthsOf(letter)[1] / 1000) * fontSize;
}

export interface ArcLetter {
  readonly letter: string;
  // Harfin taban çizgisinin ortası ve o noktadaki dönüşü (derece).
  readonly x: number;
  readonly y: number;
  readonly rotate: number;
}

export interface ArcText {
  readonly radius: number;
  readonly size: number;
  readonly letters: readonly ArcLetter[];
}

interface ArcOptions {
  readonly radius: number;
  readonly size: number;
  // Harf aralığı, yazı boyuna oranla.
  readonly spacing: number;
  // Üst yayda harflerin tepesi dışa, alt yayda merkeze bakar; ikisi de soldan sağa okunur.
  readonly side: 'top' | 'bottom';
}

const NAME_ARC: ArcOptions = { radius: 76, size: 16, spacing: 0.12, side: 'top' };
const DATE_ARC: ArcOptions = { radius: 88, size: 13.4, spacing: 0.1, side: 'bottom' };
const MAX_ARC = (160 * Math.PI) / 180;

// Yazıyı yayın ortasına harf harf dizer; 160 dereceye sığmıyorsa boyunu küçültür.
export function arcText(text: string, { radius, size: wanted, spacing, side }: ArcOptions): ArcText {
  const letters = [...text];
  const lengthAt = (size: number) =>
    letters.reduce((sum, letter) => sum + stampLetterWidth(letter, size), 0) + (letters.length - 1) * spacing * size;
  const size = Math.min(wanted, (wanted * MAX_ARC * radius) / lengthAt(wanted));
  const turn = side === 'top' ? 1 : -1;
  let start = -lengthAt(size) / 2;
  const placed = letters.map((letter): ArcLetter => {
    const width = stampLetterWidth(letter, size);
    const angle = (start + width / 2) / radius;
    start += width + spacing * size;
    return {
      letter,
      x: round(radius * Math.sin(angle), 2),
      y: round(-turn * radius * Math.cos(angle), 2),
      rotate: round((turn * angle * 180) / Math.PI, 2),
    };
  });
  return { radius, size, letters: placed };
}

// Damganın eğimi (derece): il başına sabit, −6 ile +6 arası.
export function stampTilt(plate: number): number {
  return ((plate * 37) % 13) - 6;
}

export interface StampShape {
  // Haritadaki yol, olduğu gibi; damga birimine transform getirir.
  readonly d: string;
  readonly transform: string;
  // transform'un sayıları (canvas metnini okumaz): yol önce offset kadar kayar, sonra scale ile küçülür.
  readonly scale: number;
  readonly offset: readonly [x: number, y: number];
}

function scaleShape(plate: number, diagonal: number): StampShape {
  const { d } = turkeyMap.provinces[plate - 1];
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [, x, y] of d.matchAll(/([\d.]+) ([\d.]+)/g)) {
    [left, right] = [Math.min(left, Number(x)), Math.max(right, Number(x))];
    [top, bottom] = [Math.min(top, Number(y)), Math.max(bottom, Number(y))];
  }
  const scale = round(diagonal / Math.hypot(right - left, bottom - top), 4);
  const offset = [round(-(left + right) / 2, 2), round(-(top + bottom) / 2, 2)] as const;
  return { d, scale, offset, transform: `scale(${scale}) translate(${offset.join(' ')})` };
}

// Sonuç yalnızca ile (ve boya) bağlıdır; Pasaport 81'ini birden çizdiği için bir kez hesaplanıp saklanır.
function once<T>(compute: (plate: number) => T): (plate: number) => T {
  const known = new Map<number, T>();
  return (plate) => {
    const value = known.get(plate) ?? compute(plate);
    known.set(plate, value);
    return value;
  };
}

const shapeOf: Record<StampSize, (plate: number) => StampShape> = {
  large: once((plate) => scaleShape(plate, SHAPE_DIAGONAL.large)),
  small: once((plate) => scaleShape(plate, SHAPE_DIAGONAL.small)),
};
const nameOf = once((plate) => arcText(toUpperTr(provinces[plate - 1].name), NAME_ARC));

export interface StampDrawing {
  readonly tilt: number;
  // Dıştan içe.
  readonly rings: readonly StampRing[];
  readonly shape: StampShape;
  // Yalnızca büyük damgada; tarih bilinmiyorsa null.
  readonly name: ArcText | null;
  readonly date: ArcText | null;
}

// date: YYYY-AA-GG. Küçük damgada yazı yoktur, tarih yok sayılır.
export function stampDrawing(plate: number, size: StampSize, date?: string): StampDrawing {
  const large = size === 'large';
  return {
    tilt: stampTilt(plate),
    rings: RINGS[size],
    shape: shapeOf[size](plate),
    name: large ? nameOf(plate) : null,
    date: large && date !== undefined ? arcText(formatDateTr(date), DATE_ARC) : null,
  };
}

export interface FrameDrawing {
  readonly ring: StampRing & { readonly dash: readonly [on: number, off: number] };
  readonly shape: StampShape;
  // İl çizgisinin kalınlığı, haritanın biriminde (shape.transform'un içinde).
  readonly lineWidth: number;
}

// Boş çerçeve. Çizgileri iki boyda da aynı ekran pikselidir: 1,5 piksellik kesikli halka, 1,2 piksellik il çizgisi.
export function frameDrawing(plate: number, size: StampSize): FrameDrawing {
  const pixel = VIEW_SIZE / STAMP_PIXELS[size];
  const shape = shapeOf[size](plate);
  return {
    ring: { radius: OUTER_RADIUS, width: round(1.5 * pixel, 2), dash: [round(5 * pixel, 2), round(4 * pixel, 2)] },
    shape,
    lineWidth: round((1.2 * pixel) / shape.scale, 3),
  };
}
