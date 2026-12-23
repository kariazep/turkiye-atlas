import { describe, expect, it } from 'vitest';
import { centerOf } from '../../data/provinceGraph';
import { toMapPoint } from '../../data/turkeyMap';
import { FRAME_MARGIN, FRAME_WIDTH, MIN_BOX_UNITS } from './constants';
import { atLeastWide, fitBox, frameFor, kmPerPixel, pathBox, pickScaleBar, pointsBox, scaleBar, toPixel, unionBoxes, viewWidthKm, type Box, type Frame } from './view';

const box = (minX: number, minY: number, maxX: number, maxY: number): Box => ({ minX, minY, maxX, maxY });
const frame = (height: number): Frame => ({ width: FRAME_WIDTH, height });

describe('kutu', () => {
  it('noktaların ve çizim yolunun kutusu; nokta yoksa null', () => {
    expect(pointsBox([{ x: 3, y: 9 }, { x: 1, y: 4 }, { x: 2, y: 12 }])).toEqual(box(1, 4, 3, 12));
    expect(pointsBox([])).toBeNull();
    expect(pathBox('M10 20L30.5 20L30.5 41ZM5 25L6 25L6 26Z')).toEqual(box(5, 20, 30.5, 41));
  });

  it('çizim yolunda eksi değer eksi okunur (çizimin kutusundan taşan deniz sınırı)', () => {
    expect(pathBox('M-1.5 2L4 -0.25L4 3Z')).toEqual(box(-1.5, -0.25, 4, 3));
    expect(pathBox('M-8.25 -7L-2 -7L-2 -3.5Z')).toEqual(box(-8.25, -7, -2, -3.5));
  });

  it('birleşim iki kutuyu da kapsar; null olan atlanır', () => {
    expect(unionBoxes(box(0, 5, 10, 15), box(4, 0, 20, 8))).toEqual(box(0, 0, 20, 15));
    expect(unionBoxes(box(0, 5, 10, 15), null)).toEqual(box(0, 5, 10, 15));
  });
});

describe('çerçeve', () => {
  it('genişlik sabittir; yükseklik kutunun oranındadır ve genişliğin 0,8 ile 1,1 katı arasında kalır', () => {
    expect(frameFor(box(0, 0, 100, 95)).height).toBe(296);
    expect(frameFor(box(0, 0, 100, 20)).height).toBe(250);
    expect(frameFor(box(0, 0, 100, 300)).height).toBe(343);
    for (const item of [box(0, 0, 1, 9), box(5, 5, 5, 5), box(0, 0, 9, 1)]) {
      const { width, height } = frameFor(item);
      expect(width).toBe(312);
      expect(height).toBeGreaterThanOrEqual(FRAME_WIDTH * 0.8);
      expect(height).toBeLessThanOrEqual(FRAME_WIDTH * 1.1);
    }
  });
});

describe('sığdırma', () => {
  const samples: [Box, Frame][] = [
    [box(100, 50, 180, 90), frame(250)],
    [box(100, 50, 120, 190), frame(343)],
    [box(600, 200, 600.3, 200.25), frame(281)],
  ];

  it('kutu dört yanda en az 22 piksel boşlukla, ortada ve oranı bozulmadan durur', () => {
    for (const [target, size] of samples) {
      const view = fitBox(target, size);
      const topLeft = toPixel(view, { x: target.minX, y: target.minY });
      const bottomRight = toPixel(view, { x: target.maxX, y: target.maxY });
      const margins = [topLeft.x, topLeft.y, size.width - bottomRight.x, size.height - bottomRight.y];
      for (const margin of margins) expect(margin).toBeGreaterThanOrEqual(FRAME_MARGIN - 1e-6);
      // En dar iki boşluk tam paydır: kutu sığabildiği kadar büyük çizilir.
      expect(Math.min(...margins)).toBeCloseTo(FRAME_MARGIN, 6);
      expect(topLeft.x).toBeCloseTo(size.width - bottomRight.x, 6);
      expect(topLeft.y).toBeCloseTo(size.height - bottomRight.y, 6);
      expect((bottomRight.x - topLeft.x) / (target.maxX - target.minX)).toBeCloseTo(
        (bottomRight.y - topLeft.y) / (target.maxY - target.minY),
        6,
      );
      expect(view.width * view.scale).toBeCloseTo(size.width, 6);
      expect(view.height * view.scale).toBeCloseTo(size.height, 6);
    }
  });

  it('tek nokta ve çok dar kutu 0,2 birime genişler, ortası yerinde kalır', () => {
    const expected = fitBox(box(500, 200, 500 + MIN_BOX_UNITS, 200 + MIN_BOX_UNITS), frame(250));
    for (const narrow of [box(500.1, 200.1, 500.1, 200.1), box(500.05, 200.02, 500.15, 200.18)]) {
      const view = fitBox(narrow, frame(250));
      expect(view.scale).toBeCloseTo(expected.scale, 6);
      expect(view.x).toBeCloseTo(expected.x, 6);
      expect(view.y).toBeCloseTo(expected.y, 6);
    }
  });
});

describe('en az genişlik', () => {
  const widthKm = ({ minX, minY, maxX, maxY }: Box) => {
    const size = frameFor(box(minX, minY, maxX, maxY));
    const view = fitBox({ minX, minY, maxX, maxY }, size);
    return kmPerPixel(view) * view.scale * (maxX - minX);
  };

  it('dar kutu verilen genişliğe açılır, ortası ve yüksekliği kalır; geniş kutu değişmez', () => {
    const narrow = atLeastWide(box(700, 200, 700, 201), 5);
    expect(widthKm(narrow)).toBeCloseTo(5, 3);
    expect((narrow.minX + narrow.maxX) / 2).toBeCloseTo(700, 9);
    expect([narrow.minY, narrow.maxY]).toEqual([200, 201]);
    const wide = box(700, 200, 710, 201);
    expect(atLeastWide(wide, 5)).toEqual(wide);
  });
});

describe('ölçek çubuğu', () => {
  const meters = (kmPerPx: number) => pickScaleBar(kmPerPx)?.meters ?? null;
  const viewOf = (plates: readonly number[]) => {
    const target = pointsBox(
      plates.map((plate) => {
        const { lat, lon } = centerOf(plate);
        const [x, y] = toMapPoint(lat, lon);
        return { x, y };
      }),
    );
    if (target === null) throw new Error('nokta yok');
    return fitBox(target, frameFor(target));
  };

  it('40 ile 100 piksel arasına sığan en büyük yuvarlak uzunluğu seçer', () => {
    // 1 piksel 100 m: 5 km 50 piksel, 10 km 100 piksel.
    expect(pickScaleBar(0.1)).toEqual({ meters: 10_000, pixels: 100 });
    // 1 piksel 90 m: 10 km 111 piksel ister, 5 km kalır.
    expect(meters(0.09)).toBe(5000);
    expect(meters(0.02)).toBe(2000);
  });

  it('aralığa düşen değer yoksa 100 pikseli geçmeyen en büyüğü, o da yoksa hiçbiri', () => {
    // 500 km bile 40 pikselden kısa: dizinin sonu.
    expect(pickScaleBar(20)).toEqual({ meters: 500_000, pixels: 25 });
    // 50 m tam 100 piksel; bir tık yakında 50 m de sığmaz.
    expect(meters(0.0005)).toBe(50);
    expect(meters(0.00049)).toBeNull();
  });

  it('Elazığ ile Ankara 200 km, Edirne ile Hakkâri 500 km', () => {
    expect(scaleBar(viewOf([23, 6]))?.meters).toBe(200_000);
    expect(scaleBar(viewOf([22, 30]))?.meters).toBe(500_000);
  });

  it('uzunluk görünümün orta enlemindendir: kuş uçuşu uzaklıkla tutar', () => {
    const view = viewOf([23, 44]);
    // Orta enlemde bir enlem derecesi yaklaşık 111,2 km, bir boylam derecesi bunun cos(enlem) katıdır.
    expect(viewWidthKm(view)).toBeCloseTo(kmPerPixel(view) * FRAME_WIDTH, 6);
    expect(viewWidthKm(view)).toBeGreaterThan(90);
    expect(viewWidthKm(view)).toBeLessThan(110);
  });
});
