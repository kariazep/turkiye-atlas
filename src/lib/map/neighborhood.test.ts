// Harita sekmesinin il ve komşuları düzeyi: sığdırma, çizilen iller, adların yeri ve dokunulan ilin boyu.
import { describe, expect, it } from 'vitest';
import { neighborsOf } from '../../data/provinceGraph';
import { provinces } from '../../data/provinces';
import { turkeyMap } from '../../data/turkeyMap';
import { FRAME_MARGIN, FRAME_WIDTH, MIN_MARK_DISTANCE, TEXT_SCALES } from './constants';
import { NAME_SIZE, nameWidth } from './names';
import { neighborhoodOf } from './neighborhood';
import { areaFinder } from './scene';
import { pathBox, toPixel, type Box, type XY } from './view';

// Harita verisine bağlı beklentiler; veri değişince yalnızca burası güncellenir.
const ELAZIG = 23;
const ELAZIG_NEIGHBORS = [12, 21, 24, 44, 62];
const SMALL_WHEN_SELECTED = ['Kırıkkale', 'Siirt', 'Trabzon', 'Yalova', 'Şırnak'];
// Normal yazıda kendi ilinde ya da illerin dışında yer bulamayan adlar: "seçili il: ad".
const UNNAMED = ['Erzincan: Bayburt', 'Gaziantep: Osmaniye', 'Kahramanmaraş: Osmaniye'];

const nameOf = (plate: number) => provinces[plate - 1].name;
const boxOf = (plate: number) => pathBox(turkeyMap.provinces[plate - 1].d) as Box;
const labelOf = (plate: number): XY => ({ x: turkeyMap.provinces[plate - 1].lx, y: turkeyMap.provinces[plate - 1].ly });
const shortSide = ({ minX, minY, maxX, maxY }: Box, scale: number) => Math.min(maxX - minX, maxY - minY) * scale;

describe('il ve komşuları', () => {
  it('görünüm Elazığ ile beş komşusunun kutusuna, 22 piksel payla sığar', () => {
    const { view, frame } = neighborhoodOf(ELAZIG, 1);
    const corners = [ELAZIG, ...ELAZIG_NEIGHBORS].map(boxOf).flatMap(({ minX, minY, maxX, maxY }) => [
      toPixel(view, { x: minX, y: minY }),
      toPixel(view, { x: maxX, y: maxY }),
    ]);
    const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
    const margins = [Math.min(...xs), Math.min(...ys), frame.width - Math.max(...xs), frame.height - Math.max(...ys)];
    expect(Math.min(...margins)).toBeCloseTo(FRAME_MARGIN, 6);
    expect(margins[0]).toBeCloseTo(margins[2], 6);
    expect(margins[1]).toBeCloseTo(margins[3], 6);
    expect(frame.width).toBe(FRAME_WIDTH);
    expect(frame.height).toBeGreaterThanOrEqual(250);
    expect(frame.height).toBeLessThanOrEqual(343);
  });

  it('görünüme giren bütün iller çizilir: içinde köşesi olan hiçbir il eksik değildir', () => {
    for (const { plate } of provinces) {
      const { view, provinces: drawn } = neighborhoodOf(plate, 1);
      const plates = drawn.map((shape) => shape.plate);
      expect(plates).toEqual(expect.arrayContaining([plate, ...neighborsOf(plate)]));
      for (const shape of turkeyMap.provinces) {
        const isInside = [...shape.d.matchAll(/([\d.]+) ([\d.]+)/g)].some(
          ([, x, y]) => Number(x) > view.x && Number(x) < view.x + view.width && Number(y) > view.y && Number(y) < view.y + view.height,
        );
        if (isInside) expect(plates, `${nameOf(plate)}: ${nameOf(shape.plate)}`).toContain(shape.plate);
      }
    }
  });

  it('Elazığ ve komşularının adı etiket noktasındadır; öteki illerin adı yazılmaz', () => {
    const { view, names, outline } = neighborhoodOf(ELAZIG, 1);
    expect(names.map(({ plate }) => plate)).toEqual([ELAZIG, ...ELAZIG_NEIGHBORS]);
    for (const { plate, text, x, y } of names) {
      expect(text).toBe(nameOf(plate));
      expect({ x, y }).toEqual(toPixel(view, labelOf(plate)));
    }
    expect(outline).toBe(turkeyMap.provinces[ELAZIG - 1].d);
  });

  it('81 ilde, üç yazı boyunda: adlar birbirinin üstüne binmez ve çerçeveden taşmaz; seçili ilin adı hep yazılır', () => {
    for (const textScale of Object.values(TEXT_SCALES)) {
      const size = NAME_SIZE * textScale;
      for (const { plate, name } of provinces) {
        const { names, frame } = neighborhoodOf(plate, textScale);
        expect(names[0].plate, name).toBe(plate);
        names.forEach((item, index) => {
          const half = nameWidth(item.text, size) / 2;
          expect(item.x - half, name).toBeGreaterThanOrEqual(0);
          expect(item.x + half, name).toBeLessThanOrEqual(frame.width);
          for (const other of names.slice(index + 1)) {
            const apart =
              Math.abs(item.x - other.x) >= half + nameWidth(other.text, size) / 2 || Math.abs(item.y - other.y) >= size;
            expect(apart, `${name}: ${item.text}, ${other.text}`).toBe(true);
          }
        });
      }
    }
  });

  it('81 ilde, üç yazı boyunda hiçbir adın ortası başka bir ilin içine düşmez', () => {
    for (const textScale of Object.values(TEXT_SCALES)) {
      for (const { plate, name } of provinces) {
        const { names, view, provinces: drawn } = neighborhoodOf(plate, textScale);
        const areaAt = areaFinder(drawn, view);
        for (const item of names) {
          expect([null, turkeyMap.provinces[item.plate - 1].d], `${name}: ${item.text}`).toContain(areaAt(item));
        }
      }
    }
  });

  it('normal yazıda yazılamayan komşu adları bilinir (adları çiplerdedir)', () => {
    const missing = provinces.flatMap(({ plate, name }) => {
      const written = new Set(neighborhoodOf(plate, 1).names.map((item) => item.plate));
      return neighborsOf(plate).filter((item) => !written.has(item)).map((item) => `${name}: ${nameOf(item)}`);
    });
    expect(missing).toEqual(UNNAMED);
  });

  it('seçili ilin kısa kenarı 81 ilin 76’sında 48 pikselden büyüktür', () => {
    const small = provinces.filter(({ plate }) => shortSide(boxOf(plate), neighborhoodOf(plate, 1).view.scale) <= MIN_MARK_DISTANCE);
    expect(small.map(({ name }) => name).sort()).toEqual(SMALL_WHEN_SELECTED);
  });
});
