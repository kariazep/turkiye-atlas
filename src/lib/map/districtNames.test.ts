// Depodaki ilçe çizimleri ve gerçek kayıtlarla: haritada hiçbir ilçe adı başka bir ilçenin içine yazılmaz.
import { describe, expect, it } from 'vitest';
import { atlasFilesByPath } from '../../data/atlas';
import { parseDistrictMap } from '../../data/districtMap';
import { frameFor } from './view';
import { provinceBaseBox, recordPosition, toMapItems } from './items';
import { areaFinder, mapScene } from './scene';
import { emptyZoom, layoutMap } from './zoom';

const files = import.meta.glob<unknown>('../../data/districts/*.json', { eager: true, import: 'default' });
const plates = Object.keys(files).map((path) => Number(/(\d+)\.json$/.exec(path)?.[1]));
const maps = Object.values(files).map((data, index) => parseDistrictMap(data, plates[index]));

describe('gerçek ilçe çizimlerinde adlar', () => {
  it.each(maps.map((map) => [map.plate, map] as const))('%i: adın ortası kendi ilçesinde ya da ilçelerin dışındadır', (plate, map) => {
    const atlas = Object.values(atlasFilesByPath).find((file) => file.province === plate);
    for (const records of [atlas?.places ?? [], atlas?.venues ?? []]) {
      const { items } = toMapItems(
        records.map((record) => ({ ...recordPosition({ record }), name: record.name, id: record.id })),
        ({ id }) => id,
      );
      const box = provinceBaseBox(plate, items, map);
      const frame = frameFor(provinceBaseBox(plate, items));
      const { view, marks } = layoutMap(items, emptyZoom(''), box, frame);
      const { names } = mapScene({ ground: { type: 'districts', maps: [map], outlined: true }, view, frame, marks, points: [], textScale: 1 });
      const areaAt = areaFinder(map.districts, view);
      const written = names.filter(({ key }) => key.startsWith('ilce-'));
      expect(written.length).toBeGreaterThan(0);
      for (const name of written) {
        const own = map.districts.find((district) => district.name === name.text)?.d;
        expect([null, own], name.text).toContain(areaAt(name));
      }
    }
  });
});
