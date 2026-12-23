// İl sınırı denetiminin geometrisi. JSON yüklemez; bu yüzden hem uygulama (turkeyMap.ts) hem de Node betikleri
// (scripts/validate-atlas.ts) aynı kodu kullanır.

// Haritanın izdüşüm değerleri; scripts/build-turkey-map.mjs yazar.
export interface MapProjection {
  minLon: number;
  maxLat: number;
  // Enlem derecesi başına birim.
  scale: number;
  // Boylam farkının çarpanı: cos(39°).
  lonScale: number;
}

export interface ProvinceShapes {
  projection: MapProjection;
  provinces: readonly { plate: number; d: string }[];
}

export type ProvinceContains = (plate: number, lat: number, lon: number, toleranceUnits?: number) => boolean;
export type ProvinceAt = (lat: number, lon: number) => number | null;

export type Point = readonly [x: number, y: number];

// Çizimin kenar payı; build-turkey-map.mjs'deki VIEW_MARGIN ile aynı olmalı.
const VIEW_MARGIN = 8;
// Harita sınırları kaba olduğu için dışarıya tanınan pay (1 birim yaklaşık 1,6 km). 22.12.2026 ölçümü: 3 birimde
// doğru ildeki 13 kayıt dışarıda kalıyor, en uzağı 5,4 birim; 6 birimde hiçbiri kalmıyor.
const DEFAULT_TOLERANCE_UNITS = 6;

// Enlem ve boylamı harita birimine çevirir (y aşağı doğru artar). Haritanın tek izdüşüm hesabıdır.
export function projectPoint({ minLon, maxLat, scale, lonScale }: MapProjection, lat: number, lon: number): Point {
  return [VIEW_MARGIN + (lon - minLon) * lonScale * scale, VIEW_MARGIN + (maxLat - lat) * scale];
}

// projectPoint'in tersi.
export function unprojectPoint({ minLon, maxLat, scale, lonScale }: MapProjection, x: number, y: number): { lat: number; lon: number } {
  return { lat: maxLat - (y - VIEW_MARGIN) / scale, lon: minLon + (x - VIEW_MARGIN) / (lonScale * scale) };
}

// "M x y L x y … Z" yolunu halkalara ayırır (kapanış noktası olmadan).
export function parseRings(d: string): Point[][] {
  return d
    .split('Z')
    .filter((ring) => ring !== '')
    .map((ring) =>
      ring
        .slice(1)
        .split('L')
        .map((pair): Point => {
          const [x, y] = pair.split(' ').map(Number);
          return [x, y];
        }),
    );
}

// Noktanın [a, b] doğru parçasına uzaklığının karesi.
function segmentDistanceSq([px, py]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq));
  return (ax + t * dx - px) ** 2 + (ay + t * dy - py) ** 2;
}

// Nokta halkaların içinde mi (tek-çift kuralı)? Harita adları çok sayıda alanı bununla dener; kenarlara uzaklık bu
// yüzden ayrı hesaplanır.
export function ringsContain(rings: readonly Point[][], [px, py]: Point): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
  }
  return inside;
}

// Noktanın halkaların kenarlarına uzaklığının karesi.
function edgeDistanceSq(rings: readonly Point[][], point: Point): number {
  let distanceSq = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      distanceSq = Math.min(distanceSq, segmentDistanceSq(point, ring[j], ring[i]));
    }
  }
  return distanceSq;
}

// Verilen harita için "koordinat bu ilin içinde mi" işlevini kurar. İl yolları ilk kullanımda bir kez çözülür.
export function createProvinceContains({ projection, provinces }: ProvinceShapes): ProvinceContains {
  const ringsByPlate = new Map<number, Point[][]>();
  return (plate, lat, lon, toleranceUnits = DEFAULT_TOLERANCE_UNITS) => {
    let rings = ringsByPlate.get(plate);
    if (!rings) {
      const province = provinces.find((item) => item.plate === plate);
      if (!province) return false;
      rings = parseRings(province.d);
      ringsByPlate.set(plate, rings);
    }
    const point = projectPoint(projection, lat, lon);
    return ringsContain(rings, point) || edgeDistanceSq(rings, point) <= toleranceUnits * toleranceUnits;
  };
}

// Verilen harita için "koordinat hangi ilde" işlevini kurar: noktayı içeren il; yoksa payın içindeki en yakın il;
// o da yoksa null. Paylı "içeriyor" sınır yakınında birden çok ilde doğru olduğu için bu soruya yanıt vermez.
export function createProvinceAt({ projection, provinces }: ProvinceShapes): ProvinceAt {
  let shapes: { plate: number; rings: Point[][] }[] | undefined;
  return (lat, lon) => {
    shapes ??= provinces.map(({ plate, d }) => ({ plate, rings: parseRings(d) }));
    const point = projectPoint(projection, lat, lon);
    let nearest: number | null = null;
    let nearestSq = DEFAULT_TOLERANCE_UNITS * DEFAULT_TOLERANCE_UNITS;
    for (const { plate, rings } of shapes) {
      if (ringsContain(rings, point)) return plate;
      const distanceSq = edgeDistanceSq(rings, point);
      if (distanceSq <= nearestSq && (nearest === null || distanceSq < nearestSq)) {
        nearest = plate;
        nearestSq = distanceSq;
      }
    }
    return nearest;
  };
}
