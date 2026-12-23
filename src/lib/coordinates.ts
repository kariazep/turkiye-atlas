// Elle yazılan ya da yapıştırılan koordinat: okuma, yuvarlama, Türkiye kutusu ve yazım (saf işlevler). Hata türü döner;
// metnini ekran seçer.
import type { Coordinates } from './distance.ts';

// Defterde saklanan ondalık basamak; beşinci basamak yaklaşık bir metredir.
export const COORDINATE_DECIMALS = 5;

// Defterin kabul ettiği alan, sınırları dahil. Komşu ülkelerin ve denizin bir bölümü de içindedir.
export const TURKEY_BOX = Object.freeze({ minLat: 35, maxLat: 43, minLon: 25, maxLon: 46 });

// link: bağlantı yapıştırılmış; unreadable: üç yazılıştan biri değil (boş metin de); outside: Türkiye kutusunun dışında.
export type CoordinateError = 'link' | 'unreadable' | 'outside';

export type CoordinateResult =
  | { readonly ok: true; readonly point: Coordinates }
  | { readonly ok: false; readonly error: CoordinateError };

const LINK_MARKS = ['http', 'maps.', 'goo.gl'];

// İki sayı da ondalıklı olmalıdır: "38 26.707" derece ve dakika, "38,39" tek sayı olabilir; tahmin edilmez.
const PATTERNS = [
  // "38.44512, 39.31240" ve "38.44512 39.31240"
  /^([+-]?\d{1,3}\.\d+)(?:\s*,\s*|\s+)([+-]?\d{1,3}\.\d+)$/,
  // "38,44512 39,31240"
  /^([+-]?\d{1,3},\d+)\s+([+-]?\d{1,3},\d+)$/,
];

function roundDegree(value: number): number {
  const factor = 10 ** COORDINATE_DECIMALS;
  return Math.round(value * factor) / factor;
}

// Beş ondalığa yuvarlanmış yeni nokta.
export function roundCoordinates({ lat, lon }: Coordinates): Coordinates {
  return { lat: roundDegree(lat), lon: roundDegree(lon) };
}

export function isInTurkeyBox({ lat, lon }: Coordinates): boolean {
  return lat >= TURKEY_BOX.minLat && lat <= TURKEY_BOX.maxLat && lon >= TURKEY_BOX.minLon && lon <= TURKEY_BOX.maxLon;
}

// Önce enlem, sonra boylam. Kutuya saklanacak (yuvarlanmış) değerle bakılır.
export function parseCoordinates(text: string): CoordinateResult {
  const lower = text.toLowerCase();
  if (LINK_MARKS.some((mark) => lower.includes(mark))) {
    return { ok: false, error: 'link' };
  }
  const trimmed = text.trim();
  const match = PATTERNS.map((pattern) => pattern.exec(trimmed)).find((found) => found !== null);
  if (!match) {
    return { ok: false, error: 'unreadable' };
  }
  const [lat, lon] = [match[1], match[2]].map((part) => Number(part.replace(',', '.')));
  const point = roundCoordinates({ lat, lon });
  return isInTurkeyBox(point) ? { ok: true, point } : { ok: false, error: 'outside' };
}

// "38.44512, 39.31240": beş basamak, noktalı; parseCoordinates aynı noktayı geri okur.
export function formatCoordinates({ lat, lon }: Coordinates): string {
  return `${lat.toFixed(COORDINATE_DECIMALS)}, ${lon.toFixed(COORDINATE_DECIMALS)}`;
}
