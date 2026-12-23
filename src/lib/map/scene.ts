// Haritanın işaretler dışındaki çizimi (saf işlev): sınırlar, adlar, il merkezleri, çizgi ve daire. Hem ekran
// (components/MapGround.tsx) hem de resme çevirme betiği (scripts/map-sheet.ts) aynı sonucu çizer. Sınır yolları harita
// biriminde kalır ve "transform" ile çerçeveye taşınır; geri kalan her şey çerçevenin pikselindedir.
import { findDistrict, findDistricts } from '../../data/districtMap.ts';
import { centerOf } from '../../data/provinceGraph.ts';
import { parseRings, ringsContain, type Point } from '../../data/provinceGeometry.ts';
import { provinces } from '../../data/provinces.ts';
import { toMapPoint, turkeyMap } from '../../data/turkeyMap.ts';
import { distanceKm, type Coordinates } from '../distance.ts';
import { compareTr } from '../turkish.ts';
import { CLUSTER_SIZE, PIN_SIZE, POSITION_DOT_SIZE, POSITION_RING_SIZE } from './constants.ts';
import type { Ground } from './ground.ts';
import { placeNames, type AreaAt, type NameAnchor, type PlacedName } from './names.ts';
import { pathBox, toPixel, type Box, type Frame, type MapView, type XY } from './view.ts';

interface Shape {
  readonly key: string;
  readonly d: string;
}

export interface MapScene {
  // Harita biriminden çerçevenin pikseline.
  readonly transform: string;
  readonly areas: readonly Shape[];
  // Mürekkeple çizilenler: ilin dış çizgisi ve seçili ilçe ya da ilçeler.
  readonly outlines: readonly Shape[];
  // İl merkezlerinin kareleri; adı sığmayan merkezin karesi de çizilmez.
  readonly centers: readonly XY[];
  readonly names: readonly PlacedName[];
  // Bulunulan yer, çerçevedeyse. ringed: bir işaretin altında kalıyor; yeri çevresindeki halkayla gösterilir.
  readonly position: (XY & { readonly ringed: boolean }) | null;
}

// Haritadaki işaret: tek üyeli olan iğne, ötekiler kümedir.
interface SceneMark extends XY {
  readonly members: readonly unknown[];
}

interface Drawing {
  readonly areas: readonly Shape[];
  readonly outlines: readonly Shape[];
  readonly anchors: readonly NameAnchor[];
  // Çizilen ilçeler ya da iller; birinin adı ötekinin içine yazılmaz.
  readonly areaAt?: AreaAt;
  // Seçili ilçenin (kayıt birden çok ilçe sayıyorsa ilçelerin) çizgisi; areaAt'in verdiği anahtardır.
  readonly chosen?: readonly string[];
}

// Haritada gösterilen kaydın ili, ilçesi ve yeri; yedek çizimin ilçe adları buradan gelir.
export interface ScenePoint extends XY {
  readonly plate: number;
  // Kendi yerinde yazılmamış olabilir.
  readonly district?: string;
}

export interface SceneInput {
  readonly ground: Ground;
  readonly view: MapView;
  readonly frame: Frame;
  readonly marks: readonly SceneMark[];
  readonly points: readonly ScenePoint[];
  // İl haritasında çizgisi vurgulanacak ilçe; atlastaki adıyla.
  readonly district?: string | null;
  // Adı önce yerleştirilecek iller (ör. güzergâhtakiler), öncelik sırasıyla.
  readonly namedPlates?: readonly number[];
  readonly position?: Coordinates | null;
  // Yazı boyu ayarının katsayısı.
  readonly textScale: number;
}

const provinceName = (plate: number) => provinces[plate - 1].name;

export const isInFrame = ({ x, y }: XY, { width, height }: Frame) => x >= 0 && x <= width && y >= 0 && y <= height;

export function coordinatesToPixel(view: MapView, { lat, lon }: Coordinates): XY {
  const [x, y] = toMapPoint(lat, lon);
  return toPixel(view, { x, y });
}

// İl çokgenlerinin kutuları; ilk gerektiğinde bir kez hesaplanır.
let provinceBoxes: readonly (Box | null)[] | undefined;

// Kutusu görünüme giren iller, plaka sırasıyla.
export function visibleProvinces({ x, y, width, height }: MapView) {
  provinceBoxes ??= turkeyMap.provinces.map(({ d }) => pathBox(d));
  const boxes = provinceBoxes;
  return turkeyMap.provinces.filter((_, index) => {
    const box = boxes[index];
    return box !== null && box.minX <= x + width && box.maxX >= x && box.minY <= y + height && box.maxY >= y;
  });
}

const provinceShape = (plate: number): Shape => ({ key: `il-${plate}`, d: turkeyMap.provinces[plate - 1].d });

// Yedek çizimde ilçe adının yeri: o ilçedeki kayıtların ortası.
function recordDistricts(points: readonly ScenePoint[], view: MapView): NameAnchor[] {
  return [...new Set(points.flatMap(({ district }) => district ?? []))].sort(compareTr).map((text) => {
    const members = points.filter((point) => point.district === text);
    const x = members.reduce((sum, point) => sum + point.x, 0) / members.length;
    const y = members.reduce((sum, point) => sum + point.y, 0) / members.length;
    return { key: `ilce-${text}`, text, square: false, ...toPixel(view, { x, y }) };
  });
}

const centerKey = (plate: number) => `il-${plate}`;

function provinceCenter(plate: number, view: MapView): NameAnchor {
  return { key: centerKey(plate), text: provinceName(plate), square: true, ...coordinatesToPixel(view, centerOf(plate)) };
}

// Sınırların çözülmüş yolları; sınır başına bir kez.
const shapeRings = new WeakMap<{ readonly d: string }, Point[][]>();

function ringsOf(shape: { readonly d: string }): Point[][] {
  let rings = shapeRings.get(shape);
  if (!rings) {
    rings = parseRings(shape.d);
    shapeRings.set(shape, rings);
  }
  return rings;
}

// Çerçevedeki noktanın hangi alanın (ilçenin ya da ilin) içinde olduğu; anahtar alanın çizgisidir.
export const areaFinder =
  (shapes: readonly { readonly d: string }[], view: MapView): AreaAt =>
  ({ x, y }) => {
    const point: Point = [x / view.scale + view.x, y / view.scale + view.y];
    return shapes.find((shape) => ringsContain(ringsOf(shape), point))?.d ?? null;
  };

// Sıra yerleşme önceliğidir: önce merkezler, sonra ilçeler; il çokgenlerinde önce istenen iller, sonra kaydı olanlar.
function drawingOf({ ground, view, frame, points, district = null, namedPlates = [] }: SceneInput): Drawing {
  switch (ground.type) {
    case 'pending':
      return { areas: [], outlines: [], anchors: [] };
    case 'outline': {
      const shape = provinceShape(ground.plate);
      return { areas: [shape], outlines: [shape], anchors: [provinceCenter(ground.plate, view), ...recordDistricts(points, view)] };
    }
    case 'districts': {
      const { maps, outlined } = ground;
      const chosen = outlined && district !== null ? findDistricts(maps[0], district, provinceName(maps[0].plate)) : [];
      // Merkez ilçenin adı, il merkezi yazılıysa ayrıca yazılmaz.
      const centrals = new Map(maps.map((map) => [map.plate, findDistrict(map, 'Merkez', provinceName(map.plate))]));
      const shapes = maps.flatMap(({ plate, districts }) =>
        districts.map((shape, index) => ({ key: `ilce-${plate}-${index}`, plate, shape })),
      );
      return {
        areas: shapes.map(({ key, shape }) => ({ key, d: shape.d })),
        outlines: [
          ...(outlined ? [{ key: 'il', d: maps[0].outline }] : []),
          ...chosen.map(({ d }, index) => ({ key: `secili-ilce-${index}`, d })),
        ],
        chosen: chosen.map(({ d }) => d),
        areaAt: areaFinder(shapes.map(({ shape }) => shape), view),
        anchors: [
          ...maps.map(({ plate }) => ({ ...provinceCenter(plate, view), area: centrals.get(plate)?.d })),
          ...shapes
            .sort((a, b) => Number(chosen.includes(b.shape)) - Number(chosen.includes(a.shape)))
            .map(({ key, plate, shape }) => ({
              key,
              text: shape.name,
              square: false,
              insteadOf: shape === centrals.get(plate) ? centerKey(plate) : undefined,
              ...toPixel(view, { x: shape.lx, y: shape.ly }),
            })),
        ],
      };
    }
    case 'provinces': {
      const visible = visibleProvinces(view);
      const withRecords = new Set(points.map(({ plate }) => plate));
      const order = new Map(namedPlates.map((plate, index) => [plate, index]));
      const rank = (plate: number) => order.get(plate) ?? namedPlates.length + (withRecords.has(plate) ? 0 : 1);
      return {
        areas: visible.map(({ plate }) => provinceShape(plate)),
        outlines: [],
        areaAt: areaFinder(visible, view),
        anchors: [...visible]
          .sort((a, b) => rank(a.plate) - rank(b.plate))
          .map(({ plate, d, lx, ly }) => {
            const center = { ...provinceCenter(plate, view), area: d };
            // Merkezi görünmeyen ilin adı, görünüyorsa çokgeninin iç noktasına yazılır.
            return isInFrame(center, frame) ? center : { ...center, square: false, ...toPixel(view, { x: lx, y: ly }) };
          }),
      };
    }
  }
}

// Harita biriminden çerçevenin pikseline çeviren svg "transform" değeri.
export function viewTransform({ x, y, scale }: MapView): string {
  return `matrix(${scale} 0 0 ${scale} ${-x * scale} ${-y * scale})`;
}

// Konum noktası bir işaretle çakışıyor mu?
const isCovered = (point: XY, marks: readonly SceneMark[]) =>
  marks.some(({ x, y, members }) => {
    const size = members.length > 1 ? CLUSTER_SIZE : PIN_SIZE;
    return Math.hypot(x - point.x, y - point.y) < (size + POSITION_DOT_SIZE) / 2;
  });

function placePosition({ position, view, frame, marks }: SceneInput): MapScene['position'] {
  if (!position) {
    return null;
  }
  const point = coordinatesToPixel(view, position);
  return isInFrame(point, frame) ? { ...point, ringed: isCovered(point, marks) } : null;
}

export function mapScene(input: SceneInput): MapScene {
  const { view, frame, marks, textScale } = input;
  const { areas, outlines, anchors, areaAt, chosen } = drawingOf(input);
  const position = placePosition(input);
  const obstacles = position?.ringed ? [...marks, { x: position.x, y: position.y, clearance: POSITION_RING_SIZE / 2 + 1 }] : marks;
  const names = placeNames(anchors.filter((anchor) => isInFrame(anchor, frame)), obstacles, frame, textScale, areaAt, chosen);
  const named = new Set(names.map(({ key }) => key));
  return {
    transform: viewTransform(view),
    areas,
    outlines,
    centers: anchors.filter(({ square, key }) => square && named.has(key)).map(({ x, y }) => ({ x, y })),
    names,
    position,
  };
}

// Noktaları sırayla bağlayan çizgi: svg "points" değeri.
export function linePoints(view: MapView, line: readonly Coordinates[]): string {
  return line
    .map((point) => coordinatesToPixel(view, point))
    .map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');
}

export interface MapCircle {
  readonly center: Coordinates;
  readonly radiusKm: number;
}

// Yarıçap dairesi. İzdüşüm 39. enleme göre olduğu için öteki enlemlerde hafif basıktır (elips).
export function circleShape(view: MapView, { center, radiusKm }: MapCircle): XY & { readonly rx: number; readonly ry: number } {
  const { lat, lon } = center;
  const middle = coordinatesToPixel(view, center);
  const degrees = (oneDegreeAway: Coordinates) => radiusKm / distanceKm(center, oneDegreeAway);
  const right = coordinatesToPixel(view, { lat, lon: lon + 1 });
  const above = coordinatesToPixel(view, { lat: lat + 1, lon });
  return {
    ...middle,
    rx: (right.x - middle.x) * degrees({ lat, lon: lon + 1 }),
    ry: (middle.y - above.y) * degrees({ lat: lat + 1, lon }),
  };
}
