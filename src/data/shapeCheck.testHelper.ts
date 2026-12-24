// Noktanın harita çizimine göre yeri, testler için: SVG yolu doğrudan okunur, uygulamanın geometri işlevleri kullanılmaz.
import { toMapPoint, turkeyMap } from './turkeyMap';

type Edge = readonly [ax: number, ay: number, bx: number, by: number];
interface Shape {
  readonly edges: readonly Edge[];
  readonly xs: readonly [min: number, max: number];
  readonly ys: readonly [min: number, max: number];
}

const KM_PER_LATITUDE_DEGREE = 111.195;
const shapes = new Map<string, Shape>();

function shapeOf(d: string): Shape {
  const known = shapes.get(d);
  if (known) {
    return known;
  }
  const edges = d
    .split('Z')
    .filter(Boolean)
    .flatMap((ring) => {
      const points = ring.slice(1).split('L').map((pair) => pair.split(' ').map(Number));
      return points.map(([ax, ay], index): Edge => {
        const [bx, by] = points[(index + 1) % points.length];
        return [ax, ay, bx, by];
      });
    });
  const [xs, ys] = [edges.map(([x]) => x), edges.map(([, y]) => y)];
  const shape: Shape = { edges, xs: [Math.min(...xs), Math.max(...xs)], ys: [Math.min(...ys), Math.max(...ys)] };
  shapes.set(d, shape);
  return shape;
}

// Noktadan doğuya giden ışın, içeren çizimin kenarlarını tek sayıda keser.
export function isInShape(d: string, lat: number, lon: number): boolean {
  const [x, y] = toMapPoint(lat, lon);
  const { edges, xs, ys } = shapeOf(d);
  if (x < xs[0] || x > xs[1] || y < ys[0] || y > ys[1]) {
    return false;
  }
  return edges.filter(([ax, ay, bx, by]) => ay > y !== by > y && ax + ((y - ay) / (by - ay)) * (bx - ax) > x).length % 2 === 1;
}

// Noktanın çizimin en yakın kenarına uzaklığı.
export function kmToEdge(d: string, lat: number, lon: number): number {
  const [x, y] = toMapPoint(lat, lon);
  const units = shapeOf(d).edges.map(([ax, ay, bx, by]) => {
    const length = Math.hypot(bx - ax, by - ay);
    const along = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length;
    const across = ((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / length;
    return along > 0 && along < length ? Math.abs(across) : Math.min(Math.hypot(x - ax, y - ay), Math.hypot(x - bx, y - by));
  });
  // Bir enlem derecesi projection.scale birimdir.
  return (Math.min(...units) / turkeyMap.projection.scale) * KM_PER_LATITUDE_DEGREE;
}
