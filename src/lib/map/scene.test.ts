import { describe, expect, it } from 'vitest';
import type { DistrictMap } from '../../data/districtMap';
import { centerOf, neighborsOf } from '../../data/provinceGraph';
import { turkeyMap } from '../../data/turkeyMap';
import { distanceKm } from '../distance';
import { provinceBaseBox } from './items';
import { circleShape, coordinatesToPixel, linePoints, mapScene, type ScenePoint } from './scene';
import { fitBox, frameFor, kmPerPixel, unionBoxes } from './view';

const box = provinceBaseBox(23, []);
const frame = frameFor(box);
const view = fitBox(box, frame);
const base = { view, frame, marks: [], points: [] as ScenePoint[], textScale: 1 };
const at = (district: string, x: number, y: number): ScenePoint => ({ plate: 23, district, x, y });
const middle = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
const names = (scene: ReturnType<typeof mapScene>) => scene.names.map(({ text }) => text);

const shape = (name: string, dx: number) => ({ name, d: `M${dx} 1L${dx + 1} 1L${dx} 2Z`, lx: middle.x + dx, ly: middle.y });
const map: DistrictMap = {
  plate: 23,
  source: 'x',
  osmBase: 'x',
  outline: 'M1 1L9 1L9 9Z',
  districts: [shape('Elazığ', 0), shape('Palu', 25), shape('Baskil', -25)],
};

describe('il haritasının çizimi', () => {
  it('yedek çizim: il çokgeni, dış çizgisi, il merkezi ve kaydı olan ilçeler; ad kayıtların ortasındadır', () => {
    const points = [at('Palu', middle.x + 20, middle.y), at('Palu', middle.x + 30, middle.y), at('Baskil', middle.x - 20, middle.y)];
    const scene = mapScene({ ...base, ground: { type: 'outline', plate: 23 }, points });
    const { d } = turkeyMap.provinces[22];
    expect(scene.areas.map((area) => area.d)).toEqual([d]);
    expect(scene.outlines.map((outline) => outline.d)).toEqual([d]);
    expect(names(scene)).toEqual(['Elazığ', 'Baskil', 'Palu']);
    expect(scene.centers).toEqual([coordinatesToPixel(view, centerOf(23))]);
    const palu = scene.names.find(({ text }) => text === 'Palu');
    expect(palu?.x).toBeCloseTo((middle.x + 25 - view.x) * view.scale, 6);
  });

  it('ilçe çizimi: ilçe çokgenleri, ilin dış çizgisi ve ilçe adları; ilin adını taşıyan ilçe iki kez yazılmaz', () => {
    const scene = mapScene({ ...base, ground: { type: 'districts', maps: [map], outlined: true } });
    expect(scene.areas).toHaveLength(3);
    expect(scene.outlines.map(({ d }) => d)).toEqual([map.outline]);
    expect(names(scene)).toEqual(['Elazığ', 'Palu', 'Baskil']);
  });

  it('seçili ilçenin çizgisi vurgulanır, adı önce yerleşir; çizimde olmayan ilçe hata vermez', () => {
    const ground = { type: 'districts', maps: [map], outlined: true } as const;
    const scene = mapScene({ ...base, ground, district: 'Baskil' });
    expect(scene.outlines.map(({ d }) => d)).toEqual([map.outline, map.districts[2].d]);
    expect(names(scene)).toEqual(['Elazığ', 'Baskil', 'Palu']);
    expect(mapScene({ ...base, ground, district: 'Yok' }).outlines).toHaveLength(1);
  });
});

describe('birden çok ilin çizimi', () => {
  it('görünen il çokgenleri çizilir; her il adı bir kez, önce istenen iller yerleşir', () => {
    const wide = unionBoxes(box, provinceBaseBox(44, []));
    const wideView = fitBox(wide, frame);
    const input = { ...base, view: wideView, ground: { type: 'provinces' } as const };
    const scene = mapScene({ ...input, namedPlates: [44] });
    expect(names(scene)[0]).toBe('Malatya');
    expect(names(mapScene({ ...input, points: [at('Palu', 0, 0)] }))[0]).toBe('Elazığ');
    expect(new Set(names(scene)).size).toBe(names(scene).length);
    expect(scene.outlines).toEqual([]);
    const drawn = scene.areas.map(({ d }) => turkeyMap.provinces.findIndex((item) => item.d === d) + 1);
    expect(drawn).toEqual(expect.arrayContaining([23, 44, ...neighborsOf(23)]));
    expect(drawn).not.toContain(34);
  });

  it('ilçe çizimlerinde dış çizgi vurgulanmaz; beklerken hiçbir şey çizilmez', () => {
    const scene = mapScene({ ...base, ground: { type: 'districts', maps: [map], outlined: false }, district: 'Palu' });
    expect(scene.outlines).toEqual([]);
    expect(scene.areas).toHaveLength(3);
    expect(mapScene({ ...base, ground: { type: 'pending' } })).toMatchObject({ areas: [], outlines: [], names: [], centers: [] });
  });
});

describe('çizgi ve daire', () => {
  it('çizgi noktaları sırayla, çerçevenin pikselinde yazar', () => {
    const { x, y } = coordinatesToPixel(view, centerOf(23));
    const [first, second, ...rest] = linePoints(view, [centerOf(23), centerOf(44)]).split(' ');
    expect(first).toBe(`${x.toFixed(1)},${y.toFixed(1)}`);
    expect(second).not.toBe(first);
    expect(rest).toEqual([]);
  });

  it('dairenin yarıçapı ölçekle ve kuş uçuşu uzaklıkla tutar', () => {
    const center = centerOf(23);
    const circle = circleShape(view, { center, radiusKm: 20 });
    expect(circle.rx * kmPerPixel(view)).toBeCloseTo(20, 0);
    const north = { lat: center.lat + 0.17986, lon: center.lon };
    expect(distanceKm(center, north)).toBeCloseTo(20, 1);
    expect(circle.y - circle.ry).toBeCloseTo(coordinatesToPixel(view, north).y, 0);
  });
});
