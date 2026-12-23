// Harita sekmesinde seçili il ve komşuları (saf işlev): görünüm, çizilecek iller ve adların yeri. Hem ekran
// (screens/MapScreen.tsx) hem de resme çevirme betiği (scripts/map-sheet.ts) aynı sonucu çizer.
import { neighborsOf } from '../../data/provinceGraph.ts';
import { provinces } from '../../data/provinces.ts';
import { turkeyMap, type TurkeyMapProvince } from '../../data/turkeyMap.ts';
import { provinceBaseBox } from './items.ts';
import { placeNames } from './names.ts';
import { areaFinder, viewTransform, visibleProvinces } from './scene.ts';
import { fitBox, frameFor, toPixel, unionBoxes, type Frame, type MapView, type XY } from './view.ts';

export interface ProvinceName extends XY {
  readonly plate: number;
  readonly text: string;
}

export interface Neighborhood {
  readonly frame: Frame;
  readonly view: MapView;
  // Harita biriminden çerçevenin pikseline.
  readonly transform: string;
  // Görünüme giren bütün iller, plaka sırasıyla.
  readonly provinces: readonly TurkeyMapProvince[];
  // Seçili ilin çizgisi.
  readonly outline: string;
  // Seçili ilin ve komşularının adları; yerleri çerçevenin pikselindedir. Hiçbir yere sığmayan komşu adı yazılmaz (çipi vardır).
  readonly names: readonly ProvinceName[];
}

// textScale: yazı boyu ayarının katsayısı.
export function neighborhoodOf(plate: number, textScale: number): Neighborhood {
  const named = [plate, ...neighborsOf(plate)];
  const box = named.reduce((sum, item) => unionBoxes(sum, provinceBaseBox(item, [])), provinceBaseBox(plate, []));
  const frame = frameFor(box);
  const view = fitBox(box, frame);
  // Ad ilin etiket noktasına yazılır; önce yerleşen bir adın üstüne binecekse noktanın hemen yanına geçer, komşu ilin
  // içine geçmez.
  const anchors = named.map((item) => {
    const { lx, ly } = turkeyMap.provinces[item - 1];
    return { key: String(item), text: provinces[item - 1].name, square: false, ...toPixel(view, { x: lx, y: ly }) };
  });
  const visible = visibleProvinces(view);
  return {
    frame,
    view,
    transform: viewTransform(view),
    provinces: visible,
    outline: turkeyMap.provinces[plate - 1].d,
    names: placeNames(anchors, [], frame, textScale, areaFinder(visible, view)).map(({ key, text, x, y }) => ({ plate: Number(key), text, x, y })),
  };
}
