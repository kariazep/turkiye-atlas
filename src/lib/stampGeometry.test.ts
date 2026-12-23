// Damga hesabı: ölçüler, il biçiminin yeri, yay üstündeki harfler, eğim ve serif genişlik tahmini, 81 ilin hepsinde.
import { describe, expect, it } from 'vitest';
import { provinces } from '../data/provinces';
import { turkeyMap } from '../data/turkeyMap';
import {
  arcText,
  frameDrawing,
  serifTextWidth,
  STAMP_PIXELS,
  stampDrawing,
  stampLetterWidth,
  stampTilt,
  type ArcText,
  type StampShape,
  type StampSize,
} from './stampGeometry';
import { MEASURED_NAMES } from './stampGeometry.testHelper';
import { toUpperTr } from './turkish';

const DATE = '2026-11-14';
const SIZES: readonly StampSize[] = ['large', 'small'];
const degrees = (radians: number) => (radians * 180) / Math.PI;

// İl biçiminin damgadaki noktaları: "scale(s) translate(x y)" uygulanmış hâli.
function pointsOf({ d, transform }: StampShape) {
  const [scale, dx, dy] = /^scale\(([\d.]+)\) translate\((-?[\d.]+) (-?[\d.]+)\)$/.exec(transform)!.slice(1).map(Number);
  return [...d.matchAll(/([\d.]+) ([\d.]+)/g)].map(([, x, y]) => ({ x: (Number(x) + dx) * scale, y: (Number(y) + dy) * scale }));
}

function boxOf(points: readonly { x: number; y: number }[]) {
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { diagonal: Math.hypot(right - left, bottom - top), x: (left + right) / 2, y: (top + bottom) / 2 };
}

// Harfin kutusu: taban çizgisi yay üstünde, yüksekliği büyük harf boyu.
const CAP_HEIGHT = 0.67;
function cornersOf({ letter, x, y, rotate }: ArcText['letters'][number], size: number) {
  const half = stampLetterWidth(letter, size) / 2;
  const [cos, sin] = [Math.cos((rotate * Math.PI) / 180), Math.sin((rotate * Math.PI) / 180)];
  return [
    [-half, 0],
    [half, 0],
    [half, -CAP_HEIGHT * size],
    [-half, -CAP_HEIGHT * size],
  ].map(([u, v]) => ({ x: x + u * cos - v * sin, y: y + u * sin + v * cos }));
}

// Dönük iki kutu: kenar doğrultularından birinde ayrılıyorlarsa binmezler.
function boxesMeet(one: ReturnType<typeof cornersOf>, other: ReturnType<typeof cornersOf>): boolean {
  const axes = [one, other].flatMap((box) => [
    { x: box[1].x - box[0].x, y: box[1].y - box[0].y },
    { x: box[3].x - box[0].x, y: box[3].y - box[0].y },
  ]);
  return axes.every((axis) => {
    const spans = [one, other].map((box) => box.map(({ x, y }) => x * axis.x + y * axis.y));
    return Math.max(...spans[0]) > Math.min(...spans[1]) && Math.max(...spans[1]) > Math.min(...spans[0]);
  });
}

// Yazının ilk harfinin sol kenarından son harfinin sağ kenarına açısı.
function spanOf({ letters, radius, size }: ArcText) {
  const [first, last] = [letters[0], letters[letters.length - 1]];
  const edge = (letter: string) => degrees(stampLetterWidth(letter, size) / 2 / radius);
  const turn = Math.sign(last.rotate - first.rotate);
  return { start: turn * first.rotate - edge(first.letter), end: turn * last.rotate + edge(last.letter) };
}

const large = provinces.map(({ plate, name }) => ({ plate, name, drawing: stampDrawing(plate, 'large', DATE) }));

describe('damganın ölçüleri', () => {
  it('büyük damga 200, küçük damga 72 pikseldir', () => {
    expect(STAMP_PIXELS).toEqual({ large: 200, small: 72 });
  });

  it('halkaların yarıçapı ve kalınlığı tasarımdaki gibidir', () => {
    expect(stampDrawing(27, 'large').rings).toEqual([
      { radius: 96, width: 3 },
      { radius: 68, width: 1.3 },
    ]);
    const [outer, inner] = stampDrawing(27, 'small').rings;
    expect([outer, inner.width]).toEqual([{ radius: 96, width: 7 }, 2.8]);
    expect(inner.radius).toBeCloseTo(96 * 0.87, 6);
  });

  it('dış halka çizim alanından taşmaz', () => {
    for (const size of SIZES) {
      const [{ radius, width }] = stampDrawing(1, size).rings;
      expect(radius + width / 2).toBeLessThanOrEqual(100);
      expect(frameDrawing(1, size).ring.radius + frameDrawing(1, size).ring.width / 2).toBeLessThanOrEqual(100);
    }
  });

  it('81 ilde biçim ortadadır, köşegeni büyükte 110, küçükte yarıçapın 1,42 katıdır; her noktası iç halkanın içindedir', () => {
    for (const { plate, name } of provinces) {
      for (const size of SIZES) {
        const { shape, rings } = stampDrawing(plate, size);
        const points = pointsOf(shape);
        const box = boxOf(points);
        expect(box.diagonal, name).toBeCloseTo(size === 'large' ? 110 : 96 * 1.42, 1);
        expect(Math.hypot(box.x, box.y), name).toBeLessThan(0.05);
        const inside = rings[1].radius - rings[1].width / 2;
        expect(Math.max(...points.map(({ x, y }) => Math.hypot(x, y))), name).toBeLessThan(inside);
      }
    }
  });

  it('biçim, haritadaki yolun kendisidir', () => {
    expect(stampDrawing(77, 'small').shape.d).toBe(turkeyMap.provinces[76].d);
  });
});

describe('damganın üstündeki ad', () => {
  it('81 ilde Türkçe büyük harfledir', () => {
    const words = large.map(({ drawing }) => drawing.name!.letters.map(({ letter }) => letter).join(''));
    expect(words).toEqual(provinces.map(({ name }) => toUpperTr(name)));
    expect(words).toEqual(expect.arrayContaining(['İZMİR', 'IĞDIR', 'AFYONKARAHİSAR', 'HAKKÂRİ']));
  });

  it('76 yarıçaplı yayda 16 boyla durur, 160 dereceyi aşmaz ve ortalanmıştır', () => {
    for (const { name, drawing } of large) {
      const text = drawing.name!;
      expect([text.radius, text.size], name).toEqual([76, 16]);
      for (const { x, y } of text.letters) {
        expect(Math.hypot(x, y), name).toBeCloseTo(76, 1);
        expect(y, name).toBeLessThan(0);
      }
      const { start, end } = spanOf(text);
      expect(end - start, name).toBeLessThanOrEqual(160);
      expect(start + end, name).toBeCloseTo(0, 1);
    }
  });

  it('81 adda ve tarihte harfler birbirine binmez', () => {
    for (const { name, drawing } of large) {
      for (const text of [drawing.name!, drawing.date!]) {
        const boxes = text.letters.map((letter) => cornersOf(letter, text.size));
        for (let index = 1; index < boxes.length; index += 1) {
          expect(boxesMeet(boxes[index - 1], boxes[index]), `${name}: ${index}. harf`).toBe(false);
        }
      }
    }
  });

  it('160 dereceye sığmayan yazı sığana dek küçülür', () => {
    const word = 'KAHRAMANMARAŞKAHRAMAN';
    const text = arcText(word, { radius: 76, size: 16, spacing: 0.12, side: 'top' });
    const { start, end } = spanOf(text);
    expect(text.size).toBeLessThan(16);
    expect(end - start).toBeCloseTo(160, 1);
    expect(start + end).toBeCloseTo(0, 1);
  });
});

describe('damganın tarihi', () => {
  it('altta, 88 yarıçaplı yayda, soldan sağa düz okunur', () => {
    const date = stampDrawing(27, 'large', DATE).date!;
    expect(date.letters.map(({ letter }) => letter).join('')).toBe('14.11.2026');
    expect([date.radius, date.size]).toEqual([88, 13.4]);
    date.letters.forEach(({ x, y, rotate }, index) => {
      expect(Math.hypot(x, y)).toBeCloseTo(88, 1);
      expect(y).toBeGreaterThan(0);
      // Harfin tepesi merkeze bakar: alt yayda ters durmaz.
      expect(Math.abs(rotate)).toBeLessThan(40);
      if (index > 0) {
        expect(x).toBeGreaterThan(date.letters[index - 1].x);
        expect(rotate).toBeLessThan(date.letters[index - 1].rotate);
      }
    });
    const { start, end } = spanOf(date);
    expect(start + end).toBeCloseTo(0, 1);
  });

  it('tarihsiz damgada alt yay yoktur; küçük damgada yazı yoktur', () => {
    expect(stampDrawing(23, 'large').date).toBeNull();
    expect(stampDrawing(23, 'large').name).not.toBeNull();
    expect(stampDrawing(23, 'small', DATE)).toMatchObject({ name: null, date: null });
  });
});

describe('damganın eğimi', () => {
  it('−6 ile +6 arasındadır, plakadan hesaplanır ve iki boyda aynıdır', () => {
    const tilts = provinces.map(({ plate }) => stampTilt(plate));
    expect([Math.min(...tilts), Math.max(...tilts)]).toEqual([-6, 6]);
    expect([1, 23, 27, 81].map(stampTilt)).toEqual([5, 0, 5, 1]);
    for (const { plate } of provinces) {
      expect(stampDrawing(plate, 'large').tilt).toBe(stampTilt(plate));
      expect(stampDrawing(plate, 'small', DATE).tilt).toBe(stampTilt(plate));
    }
  });
});

describe('boş çerçeve', () => {
  it('çizgiler iki boyda da ekran pikselidir: halka 1,5, desen 5 dolu 4 boş, il çizgisi 1,2', () => {
    for (const size of SIZES) {
      const pixel = 200 / STAMP_PIXELS[size];
      const { ring, shape, lineWidth } = frameDrawing(34, size);
      expect(ring.radius).toBe(96);
      expect(ring.width / pixel).toBeCloseTo(1.5, 2);
      expect(ring.dash.map((part) => Number((part / pixel).toFixed(2)))).toEqual([5, 4]);
      const scale = Number(/^scale\(([\d.]+)\)/.exec(shape.transform)![1]);
      expect((lineWidth * scale) / pixel).toBeCloseTo(1.2, 2);
      expect(shape).toEqual(stampDrawing(34, size).shape);
    }
  });
});

describe('serif genişlik tahmini', () => {
  it('81 il adında, olduğu gibi ve büyük harfle, gerçek genişliğin altına inmez, onu en çok yüzde 4 aşar', () => {
    expect(MEASURED_NAMES.map(([name]) => name)).toEqual(provinces.map(({ name }) => name));
    for (const [name, asWritten, upper] of MEASURED_NAMES) {
      for (const [text, measured] of [[name, asWritten], [toUpperTr(name), upper]] as const) {
        const ratio = serifTextWidth(text, 1000) / measured;
        expect(ratio, text).toBeGreaterThanOrEqual(1);
        expect(ratio, text).toBeLessThanOrEqual(1.04);
      }
    }
  });

  it('yazı boyuyla orantılıdır, boş yazıda sıfırdır; tanınmayan harf en geniş harf sayılır', () => {
    expect(serifTextWidth('Rize', 26)).toBeCloseTo(2 * serifTextWidth('Rize', 13), 10);
    expect(serifTextWidth('', 13)).toBe(0);
    expect(serifTextWidth('Ж', 13)).toBe(serifTextWidth('m', 13));
  });
});
