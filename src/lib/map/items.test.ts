import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas';
import { parseDistrictMap } from '../../data/districtMap';
import { toMapPoint, turkeyMap } from '../../data/turkeyMap';
import { districtBaseBox, provinceBaseBox, recordPoints, recordPosition, toMapItems } from './items';
import { atLeastWide, fitBox, frameFor, pathBox, toPixel, type Box } from './view';

const records = [
  { id: 'b', name: 'Buzluk', lat: 38.7, lon: 39.3 },
  { id: 'a', name: 'Ara Lokantası', lat: null, lon: null },
  { id: 'c', name: 'Cami', lat: 38.6, lon: null },
];

describe('kayıtlardan harita öğeleri', () => {
  it('konumluyu haritaya çevirir, konumsuzu ayırır; kayıtlar değişmez', () => {
    const copy = structuredClone(records);
    const { items, unlocated } = toMapItems(records, ({ id }) => `mekan:${id}`);
    const [x, y] = toMapPoint(38.7, 39.3);
    expect(items).toEqual([{ key: 'mekan:b', name: 'Buzluk', lat: 38.7, lon: 39.3, x, y, record: records[0] }]);
    expect(unlocated).toEqual([records[1], records[2]]);
    expect(records).toEqual(copy);
  });

  it('yaklaşık konumlu mekân konumsuz sayılır', () => {
    const approx = { id: 'd', name: 'Yaklaşık', lat: null, lon: null, approx: { lat: 38.7, lon: 39.3, radius: 100 } };
    expect(toMapItems([approx], ({ id }) => id)).toEqual({ items: [], unlocated: [approx] });
  });
});

describe('kaydın konumu', () => {
  it('yer ve mekânda kayıttaki gibidir; lezzetin konumu yoktur', () => {
    const { places: [place], foods: [food], venues: [venue] } = atlasByPlate[23];
    expect(recordPosition({ record: place })).toEqual({ lat: place.lat, lon: place.lon });
    expect(recordPosition({ record: venue })).toEqual({ lat: venue.lat, lon: venue.lon });
    expect(recordPosition({ record: food })).toEqual({ lat: null, lon: null });
  });

  it('konumsuz kayıt nokta vermez', () => {
    const [x, y] = toMapPoint(38.7, 39.3);
    expect(recordPoints(records.map((record) => ({ record })))).toEqual([{ x, y }]);
  });
});

describe('ilçenin taban kutusu', () => {
  const drawing = { d: 'M700 200L720 200L720 215Z' };

  it('çizim varsa çizimin ve ilçedeki kayıtların birleşik kutusudur', () => {
    expect(districtBaseBox([drawing], [{ x: 705, y: 205 }])).toEqual({ minX: 700, minY: 200, maxX: 720, maxY: 215 });
    expect(districtBaseBox([drawing], [{ x: 698, y: 218 }])).toEqual({ minX: 698, minY: 200, maxX: 720, maxY: 218 });
    expect(districtBaseBox([drawing], [])).toEqual({ minX: 700, minY: 200, maxX: 720, maxY: 215 });
  });

  it('birden çok ilçenin çizimi varsa hepsini kapsar', () => {
    const drawings = [drawing, { d: 'M730 190L740 190L740 205Z' }, { d: 'M690 230L695 230L695 240Z' }];
    expect(districtBaseBox(drawings, [{ x: 705, y: 205 }])).toEqual({ minX: 690, minY: 190, maxX: 740, maxY: 240 });
  });

  it('çizim yoksa kayıtların kutusudur, en az 5 km genişliktedir; kayıt da yoksa null', () => {
    const far = [{ x: 700, y: 200 }, { x: 712, y: 204 }];
    expect(districtBaseBox([], far)).toEqual({ minX: 700, minY: 200, maxX: 712, maxY: 204 });
    expect(districtBaseBox([], [{ x: 700, y: 200 }])).toEqual(atLeastWide({ minX: 700, minY: 200, maxX: 700, maxY: 200 }, 5));
    expect(districtBaseBox([], [])).toBeNull();
  });
});

describe('il haritasının taban kutusu', () => {
  const outline = provinceBaseBox(23, []);

  it('kayıt yokken ya da hepsi içerideyken il çokgeninin kutusudur', () => {
    expect(outline).toEqual(pathBox(turkeyMap.provinces[22].d));
    expect(provinceBaseBox(23, toMapItems(records, ({ id }) => id).items)).toEqual(outline);
  });

  it('çokgenin dışına düşen kaydı da kapsar', () => {
    expect(provinceBaseBox(23, [{ x: outline.maxX + 4, y: outline.minY - 3 }])).toEqual({
      ...outline,
      maxX: outline.maxX + 4,
      minY: outline.minY - 3,
    });
  });

  it('bilinmeyen plakada hata verir', () => {
    expect(() => provinceBaseBox(82, [])).toThrow('82');
  });

  it('ilçe çizimi varsa kaba çokgenin değil, çizilen il hattının ve kayıtların kutusudur', () => {
    const drawing = { outline: 'M600 190L640 190L640 230Z' };
    expect(provinceBaseBox(23, [], drawing)).toEqual({ minX: 600, minY: 190, maxX: 640, maxY: 230 });
    expect(provinceBaseBox(23, [{ x: 650, y: 200 }], drawing)).toEqual({ minX: 600, minY: 190, maxX: 650, maxY: 230 });
    expect(provinceBaseBox(23, [], null)).toEqual(outline);
  });
});

// Ekrandaki gibi: çerçeve ilçe dosyasına bağlı değildir, görünüm çizilen hatta sığar.
describe('depodaki ilçe çizimlerinde “Tüm il” görünümü', () => {
  const files = import.meta.glob<unknown>('../../data/districts/*.json', { eager: true, import: 'default' });
  const plates = Object.keys(files).map((path) => Number(/(\d+)\.json$/.exec(path)?.[1]));

  it.each(plates)('plaka %i: il hattı ve bütün kayıtlar görünümün içindedir', (plate) => {
    const drawing = parseDistrictMap(files[`../../data/districts/${plate}.json`], plate);
    const { places, venues } = atlasByPlate[plate];
    for (const records of [places, venues]) {
      const points = recordPoints(records.map((record) => ({ record })));
      const frame = frameFor(provinceBaseBox(plate, points));
      const view = fitBox(provinceBaseBox(plate, points, drawing), frame);
      const drawn = [drawing.outline, ...drawing.districts.map(({ d }) => d)].map((d) => pathBox(d) as Box);
      const corners = drawn.flatMap(({ minX, minY, maxX, maxY }) => [{ x: minX, y: minY }, { x: maxX, y: maxY }]);
      for (const { x, y } of [...corners, ...points].map((point) => toPixel(view, point))) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(frame.width);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(frame.height);
      }
    }
  });
});
