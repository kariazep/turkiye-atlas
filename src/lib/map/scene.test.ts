import { describe, expect, it } from 'vitest';
import type { DistrictMap } from '../../data/districtMap';
import { centerOf, neighborsOf } from '../../data/provinceGraph';
import { turkeyMap } from '../../data/turkeyMap';
import { distanceKm } from '../distance';
import { POSITION_RING_SIZE } from './constants';
import { provinceBaseBox } from './items';
import { NAME_SIZE, nameWidth } from './names';
import { circleShape, coordinatesToPixel, linePoints, mapScene, type ScenePoint } from './scene';
import { fitBox, frameFor, kmPerPixel, unionBoxes, type XY } from './view';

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

  it('kaydın ilçe alanı birden çok ilçe sayıyorsa hepsi vurgulanır ve adları önce yerleşir', () => {
    const ground = { type: 'districts', maps: [{ ...map, districts: [...map.districts, shape('Ağın', 50)] }], outlined: true } as const;
    const scene = mapScene({ ...base, ground, district: 'Baskil / Ağın, Yok' });
    expect(scene.outlines.map(({ d }) => d)).toEqual([map.outline, map.districts[2].d, shape('Ağın', 50).d]);
    expect(new Set(scene.outlines.map(({ key }) => key)).size).toBe(3);
    expect(names(scene)).toEqual(['Elazığ', 'Baskil', 'Ağın', 'Palu']);
  });
});

describe('seçili ilçenin içi', () => {
  // Palu geniş bir kare; Baskil'in noktası onun hemen solunda.
  const square = (left: number) => `M${left} ${middle.y - 20}L${left + 40} ${middle.y - 20}L${left + 40} ${middle.y + 20}L${left} ${middle.y + 20}Z`;
  const palu = { name: 'Palu', d: square(middle.x + 5), lx: middle.x + 25, ly: middle.y };
  const baskil = { name: 'Baskil', d: square(middle.x - 35), lx: middle.x + 3, ly: middle.y - 15 };
  const ground = { type: 'districts', maps: [{ ...map, districts: [palu, baskil] }], outlined: true } as const;
  const baskilIn = (district?: string) => mapScene({ ...base, ground, district }).names.find(({ text }) => text === 'Baskil') as XY;

  it('komşu ilçenin adı seçili ilçeye taşmaz; seçim yokken adlar eskisi gibidir', () => {
    const point = { x: (baskil.lx - view.x) * view.scale, y: (baskil.ly - view.y) * view.scale };
    expect(baskilIn()).toMatchObject({ x: expect.closeTo(point.x, 6), y: expect.closeTo(point.y, 6) });
    const edge = (middle.x + 5 - view.x) * view.scale;
    expect(baskilIn('Palu').x + nameWidth('Baskil', NAME_SIZE) / 2).toBeLessThanOrEqual(edge);
  });
});

describe('merkez ilçenin adı', () => {
  const center = coordinatesToPixel(view, centerOf(23));
  const namesWith = (name: string, input: Partial<Parameters<typeof mapScene>[0]> = {}) => {
    const maps = [{ ...map, districts: [shape(name, 0), shape('Palu', 25)] }];
    return names(mapScene({ ...base, ground: { type: 'districts', maps, outlined: true }, ...input }));
  };

  it.each(['Elâzığ Merkez', 'Merkez', 'Elazığ', 'Merkez Belediyesi'])('il merkezi yazılıyken ayrıca yazılmaz: %s', (name) => {
    expect(namesWith(name)).toEqual(['Elazığ', 'Palu']);
  });

  it('merkez olmayan ilçe, adı benzese de yazılır', () => {
    expect(namesWith('Merkezefendi')).toEqual(['Elazığ', 'Merkezefendi', 'Palu']);
  });

  it('il merkezinin adı görünümde değilse yazılır', () => {
    // İl merkezi, görünümün solunda kalır; ilçenin etiketi görünür.
    const { x, y } = { x: center.x / view.scale + view.x, y: center.y / view.scale + view.y };
    const near = { ...map, districts: [{ ...shape('Elâzığ Merkez', 0), lx: x + 10, ly: y }] };
    const ground = { type: 'districts', maps: [near], outlined: true } as const;
    const closer = fitBox({ minX: x + 5, maxX: x + 15, minY: y - 5, maxY: y + 5 }, frame);
    expect(names(mapScene({ ...base, ground, view: closer }))).toEqual(['Elâzığ Merkez']);
  });
});

describe('konum', () => {
  const position = centerOf(23);
  const here = coordinatesToPixel(view, position);
  const at = (dx: number, members: number) => ({ x: here.x + dx, y: here.y, members: Array.from({ length: members }) });
  const positionWith = (...marks: ReturnType<typeof at>[]) => mapScene({ ...base, ground: { type: 'provinces' }, marks, position }).position;

  it('işarete değmiyorsa halkasızdır; iğnenin ya da kümenin altında kalınca halkalanır', () => {
    expect(positionWith()).toEqual({ ...here, ringed: false });
    // Nokta 14, iğne 28, küme 32 piksel: iğneye 21, kümeye 23 pikselden yakınsa çakışır.
    expect([at(0, 1), at(20, 1), at(22, 1), at(22, 5), at(24, 5)].map((mark) => positionWith(mark)?.ringed)).toEqual([true, true, false, true, false]);
  });

  it('verilmediyse ya da çerçevede değilse yoktur', () => {
    const ground = { type: 'provinces' } as const;
    expect(mapScene({ ...base, ground }).position).toBeNull();
    expect(mapScene({ ...base, ground, position: centerOf(34) }).position).toBeNull();
  });

  it('halkanın çizgisi adların üstünden geçmez', () => {
    const scene = mapScene({ ...base, ground: { type: 'provinces' }, marks: [at(0, 5)], position });
    const name = scene.names.find(({ text }) => text === 'Elazığ') as XY;
    expect(name).toBeDefined();
    const [dx, dy] = [Math.abs(name.x - here.x), Math.abs(name.y - here.y)];
    const gap = Math.hypot(Math.max(0, dx - nameWidth('Elazığ', NAME_SIZE) / 2), Math.max(0, dy - NAME_SIZE / 2));
    expect(gap).toBeGreaterThan(POSITION_RING_SIZE / 2);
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
