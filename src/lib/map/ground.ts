// Haritanın altlığı (saf işlevler): hangi görünümde hangi sınır çizimi kullanılır. İlçe çizimleri dosyadan gelir ve
// geç yüklenebilir; okuyucu dışarıdan verilir.
import type { DistrictMap } from '../../data/districtMap.ts';
import { viewWidthKm, type MapView } from './view.ts';

// province: tek ilin haritası. auto: birden çok ilin kayıtları; altlık görünümün genişliğine göre seçilir.
export type GroundRequest = { readonly type: 'province'; readonly plate: number } | { readonly type: 'auto' };

export type Ground =
  // Okuyucu henüz sonuçlanmadı.
  | { readonly type: 'pending' }
  // outlined: tek ilin haritasında ilin dış çizgisi de vurgulanır.
  | { readonly type: 'districts'; readonly maps: readonly DistrictMap[]; readonly outlined: boolean }
  // İlçe çizimi olmayan ilin yedek çizimi: Türkiye haritasındaki çokgeni.
  | { readonly type: 'outline'; readonly plate: number }
  | { readonly type: 'provinces' };

// Bu genişlikten (km) sonra il çokgenleri yeterlidir; altında iğneyi yanlış ilde gösterebilirler.
const PROVINCES_FROM_KM = 150;

// Görünümün altlığı için ilçe çizimi gereken iller, artan sırada. plates: görünen kayıtların illeri.
export function groundPlates(request: GroundRequest, view: MapView, plates: Iterable<number>): number[] {
  if (request.type === 'province') {
    return [request.plate];
  }
  return viewWidthKm(view) >= PROVINCES_FROM_KM ? [] : [...new Set(plates)].sort((a, b) => a - b);
}

// drawings: groundPlates'in illerinin çizimleri, okuyucunun verdiği gibi (yoksa null, yüklenmediyse undefined).
export function resolveGround(request: GroundRequest, drawings: readonly (DistrictMap | null | undefined)[]): Ground {
  const maps = drawings.filter((map) => map !== null && map !== undefined);
  if (maps.length > 0) {
    return { type: 'districts', maps, outlined: request.type === 'province' };
  }
  if (drawings.includes(undefined)) {
    return { type: 'pending' };
  }
  return request.type === 'province' ? { type: 'outline', plate: request.plate } : { type: 'provinces' };
}
