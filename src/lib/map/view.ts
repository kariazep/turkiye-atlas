// Harita görünümü: kutu, çerçeve, sığdırma, birimden piksele çeviri ve ölçek çubuğu (saf işlevler).
// Kutular ve noktalar harita birimindedir (src/data/turkeyMap.ts); kuzey her zaman yukarıdadır.
import { unprojectPoint } from '../../data/provinceGeometry.ts';
import { turkeyMap } from '../../data/turkeyMap.ts';
import { distanceKm } from '../distance.ts';
import { FRAME_MARGIN, FRAME_WIDTH, MAX_FRAME_RATIO, MIN_BOX_UNITS, MIN_FRAME_RATIO } from './constants.ts';

export interface XY {
  readonly x: number;
  readonly y: number;
}

export interface Box {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

// Hesap çerçevesi (piksel).
export interface Frame {
  readonly width: number;
  readonly height: number;
}

// Çerçevede görünen alan (harita birimi; svg viewBox'ı) ve birim başına piksel.
export interface MapView {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}

export function pointsBox(points: readonly XY[]): Box | null {
  if (points.length === 0) {
    return null;
  }
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

// Çizim yolunun ("M x y L x y … Z") kutusu; değerler eksi olabilir.
export function pathBox(d: string): Box | null {
  return pointsBox([...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) })));
}

export function unionBoxes(box: Box, other: Box | null): Box {
  return other === null
    ? box
    : {
        minX: Math.min(box.minX, other.minX),
        minY: Math.min(box.minY, other.minY),
        maxX: Math.max(box.maxX, other.maxX),
        maxY: Math.max(box.maxY, other.maxY),
      };
}

// Dar kenarı en küçük kenara genişletir; orta nokta yerinde kalır.
function widened(box: Box): Box {
  const [padX, padY] = [box.maxX - box.minX, box.maxY - box.minY].map((side) => Math.max(0, MIN_BOX_UNITS - side) / 2);
  return { minX: box.minX - padX, minY: box.minY - padY, maxX: box.maxX + padX, maxY: box.maxY + padY };
}

// Taban kutunun oranındaki çerçeve; yükseklik tam piksele yuvarlanır (250 – 343). Yaklaşınca yeniden hesaplanmaz,
// yerleşim zıplamaz.
export function frameFor(baseBox: Box): Frame {
  const { minX, minY, maxX, maxY } = widened(baseBox);
  const ratio = Math.min(MAX_FRAME_RATIO, Math.max(MIN_FRAME_RATIO, (maxY - minY) / (maxX - minX)));
  return { width: FRAME_WIDTH, height: Math.round(FRAME_WIDTH * ratio) };
}

// Kutuyu çerçeveye payla, oranını bozmadan ve ortalayarak sığdırır.
export function fitBox(box: Box, frame: Frame): MapView {
  const { minX, minY, maxX, maxY } = widened(box);
  const scale = Math.min((frame.width - 2 * FRAME_MARGIN) / (maxX - minX), (frame.height - 2 * FRAME_MARGIN) / (maxY - minY));
  const width = frame.width / scale;
  const height = frame.height / scale;
  return { x: (minX + maxX - width) / 2, y: (minY + maxY - height) / 2, width, height, scale };
}

// Harita noktasının çerçevedeki yeri (piksel).
export function toPixel(view: MapView, { x, y }: XY): XY {
  return { x: (x - view.x) * view.scale, y: (y - view.y) * view.scale };
}

// Bir harita biriminin noktadaki yatay uzunluğu (km).
function kmPerUnit({ x, y }: XY): number {
  const { projection } = turkeyMap;
  return distanceKm(unprojectPoint(projection, x, y), unprojectPoint(projection, x + 1, y));
}

// Bir pikselin yatay uzunluğu (km), görünümün orta enleminde.
export function kmPerPixel({ x, y, width, height, scale }: MapView): number {
  return kmPerUnit({ x: x + width / 2, y: y + height / 2 }) / scale;
}

// Dar kutuyu verilen genişliğe (km) açar; orta nokta ve yükseklik değişmez.
export function atLeastWide(box: Box, km: number): Box {
  const { minX, minY, maxX, maxY } = box;
  const width = km / kmPerUnit({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 });
  const pad = Math.max(0, width - (maxX - minX)) / 2;
  return { ...box, minX: minX - pad, maxX: maxX + pad };
}

// Görünümün genişliği (km), orta enleminde.
export function viewWidthKm(view: MapView): number {
  return kmPerPixel(view) * view.width * view.scale;
}

export interface ScaleBar {
  readonly meters: number;
  readonly pixels: number;
}

const SCALE_BAR_METERS = [50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000, 200_000, 500_000];
const MAX_SCALE_BAR_PIXELS = 100;

// 40 ile 100 piksel arasına sığan en büyük yuvarlak uzunluk; yoksa 100 pikseli geçmeyen en büyüğü. İki kural da
// "100 pikseli geçmeyen en büyük değer"dir. 50 m bile sığmıyorsa çubuk yoktur.
export function pickScaleBar(kmPerPx: number): ScaleBar | null {
  const pixelsOf = (meters: number) => meters / (kmPerPx * 1000);
  const meters = SCALE_BAR_METERS.filter((value) => pixelsOf(value) <= MAX_SCALE_BAR_PIXELS).pop();
  return meters === undefined ? null : { meters, pixels: pixelsOf(meters) };
}

export function scaleBar(view: MapView): ScaleBar | null {
  return pickScaleBar(kmPerPixel(view));
}
