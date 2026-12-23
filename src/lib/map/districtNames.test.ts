// Depodaki ilçe çizimleri ve gerçek kayıtlarla: haritada hiçbir ilçe adı başka bir ilçenin içine yazılmaz; ilçe
// seçilince harita o ilçeyi gösterir ve komşu adlar içine taşmaz.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas';
import { findDistricts, parseDistrictMap, type DistrictMap } from '../../data/districtMap';
import { provinces } from '../../data/provinces';
import { frameFor } from './view';
import { districtBaseBox, provinceBaseBox, recordPosition, toMapItems } from './items';
import { NAME_SIZE, nameWidth } from './names';
import { areaFinder, mapScene } from './scene';
import { emptyZoom, layoutMap } from './zoom';

const files = import.meta.glob<unknown>('../../data/districts/*.json', { eager: true, import: 'default' });
const plates = Object.keys(files).map((path) => Number(/(\d+)\.json$/.exec(path)?.[1]));
const maps = Object.values(files).map((data, index) => parseDistrictMap(data, plates[index]));

// Bölümlerin konumlu kayıtları, haritadaki öğeler olarak.
const sectionItems = (plate: number) =>
  [atlasByPlate[plate].places, atlasByPlate[plate].venues].map(
    (records) =>
      toMapItems(
        records.map((record) => ({ ...recordPosition({ record }), name: record.name, id: record.id, district: record.district })),
        ({ id }) => id,
      ).items,
  );

function sceneOf(map: DistrictMap, all: ReturnType<typeof sectionItems>[number], district: string | null) {
  const items = district === null ? all : all.filter(({ record }) => record.district === district);
  const chosen = district === null ? [] : findDistricts(map, district, provinces[map.plate - 1].name);
  const box = (district === null ? null : districtBaseBox(chosen, items)) ?? provinceBaseBox(map.plate, all, map);
  const frame = frameFor(provinceBaseBox(map.plate, all));
  const { view, marks } = layoutMap(items, emptyZoom(''), box, frame);
  const scene = mapScene({ ground: { type: 'districts', maps: [map], outlined: true }, view, frame, marks, points: [], textScale: 1, district });
  return { ...scene, chosen, areaAt: areaFinder(map.districts, view) };
}

describe('gerçek ilçe çizimlerinde adlar', () => {
  it.each(maps.map((map) => [map.plate, map] as const))('%i: adın ortası kendi ilçesinde ya da ilçelerin dışındadır', (plate, map) => {
    for (const items of sectionItems(plate)) {
      const { names, areaAt } = sceneOf(map, items, null);
      const written = names.filter(({ key }) => key.startsWith('ilce-'));
      expect(written.length).toBeGreaterThan(0);
      for (const name of written) {
        const own = map.districts.find((district) => district.name === name.text)?.d;
        expect([null, own], name.text).toContain(areaAt(name));
      }
    }
  });

  // Kutunun yüzde 15'i: yerleşim kaba bir ızgarayla yüzde 10'a bakar, buradaki ızgara daha sıktır.
  it.each(maps.map((map) => [map.plate, map] as const))('%i: seçilen ilçe vurgulanır, başkasının adı içine taşmaz', (plate, map) => {
    for (const items of sectionItems(plate)) {
      for (const district of new Set(items.map(({ record }) => record.district))) {
        const { names, centers, chosen, areaAt } = sceneOf(map, items, district);
        expect(chosen.length, district).toBeGreaterThan(0);
        const keys = chosen.map(({ d }) => d);
        for (const { key, text, x, y } of names) {
          const square = key.startsWith('il-');
          const own = square ? areaAt(centers[0]) : map.districts[Number(key.split('-')[2])].d;
          if (own === null || keys.includes(own)) continue;
          const [halfWidth, halfHeight] = [nameWidth(text, NAME_SIZE) / 2, NAME_SIZE / 2 + 1];
          const spots = [-0.8, -0.4, 0, 0.4, 0.8].flatMap((dy) =>
            Array.from({ length: 20 }, (_, index) => ({ x: x + halfWidth * ((2 * index + 1) / 20 - 1), y: y + halfHeight * dy })),
          );
          const inside = spots.filter((spot) => keys.includes(areaAt(spot) ?? '')).length;
          expect(inside / spots.length, `${district}: ${text}`).toBeLessThanOrEqual(0.15);
        }
      }
    }
  });
});
