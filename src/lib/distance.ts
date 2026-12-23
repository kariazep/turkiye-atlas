// Kuş uçuşu mesafe: hesap, Türkçe yazım ve yakından uzağa sıralama (saf işlevler).
import { compareTr } from './turkish.ts';

export interface Coordinates {
  lat: number;
  lon: number;
}

// Yerküre ortalama yarıçapı (km, IUGG ortalaması).
const EARTH_RADIUS_KM = 6371.0088;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

// Bir enlem derecesinin uzunluğu (km).
export const KM_PER_DEGREE = toRadians(EARTH_RADIUS_KM);

// İki nokta arası büyük daire mesafesi (haversine), km.
export function distanceKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLon / 2) ** 2;
  // Yuvarlama hatası 1'i aşmasın.
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Binlik ayırıcı nokta: 1240 → "1.240".
export function groupThousands(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

// Mesafeyi yazar: 1 km altı metre (10'a yuvarlı, en az 10), 100 km'ye kadar bir ondalık (virgülle),
// üstü tam sayı. Yuvarlama bir üst aralığa taşırsa o aralığın biçimi kullanılır (999,6 m → "1,0 km").
export function formatDistance(km: number): string {
  const safeKm = Number.isFinite(km) && km > 0 ? km : 0;
  if (safeKm < 1) {
    const meters = Math.max(10, Math.round((safeKm * 1000) / 10) * 10);
    if (meters < 1000) {
      return `${meters} m`;
    }
  }
  if (safeKm < 100) {
    const tenths = Math.max(10, Math.round(safeKm * 10));
    if (tenths < 1000) {
      return `${Math.floor(tenths / 10)},${tenths % 10} km`;
    }
  }
  return `${groupThousands(Math.round(safeKm))} km`;
}

// Koordinatı olabilecek kayıt (mekânlarda koordinat boş olabilir).
export interface Locatable {
  name: string;
  lat: number | null;
  lon: number | null;
}

export interface WithDistance<T> {
  item: T;
  // Koordinatı olmayan kayıtta null.
  distanceKm: number | null;
}

// Koordinatı olanlar yakından uzağa (eşitlikte ada göre), koordinatı olmayanlar sonda ada göre.
// Kaynak diziye dokunmaz.
export function sortByDistance<T extends Locatable>(items: readonly T[], origin: Coordinates): WithDistance<T>[] {
  const result = items.map((item) => ({
    item,
    distanceKm: item.lat === null || item.lon === null ? null : distanceKm(origin, { lat: item.lat, lon: item.lon }),
  }));
  return result.sort((a, b) => {
    if (a.distanceKm === null || b.distanceKm === null) {
      if (a.distanceKm !== b.distanceKm) {
        return a.distanceKm === null ? 1 : -1;
      }
      return compareTr(a.item.name, b.item.name);
    }
    return a.distanceKm - b.distanceKm || compareTr(a.item.name, b.item.name);
  });
}
