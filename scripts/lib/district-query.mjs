// İlçe sınırı sorgusu: ilin yönetim sınırı ilişkisi ve onunla ilgili ilçe ilişkileri, geometrileriyle. Ağa çıkmaz.
import { isoForPlate } from './plates.mjs';

export const DISTRICT_QUERY_TIMEOUT_S = 180;

/**
 * Tek ilin sorgusu. İki ilçe süzgeci birlikte gerekir:
 * - (area.alan) ilin içindeki ilçeleri bulur, ama yalnızca sınırın üstünde kalan ilçeyi atlayabilir (Bozcaada gibi
 *   bütün sınırı aynı zamanda il sınırı olan ada ilçesi: hiçbir üyesi alanın "tam içinde" değildir);
 * - (bw.sinir) il sınırındaki yolları kullanan ilçeleri bulur; iç ilçeleri bulmaz.
 * İkincisi komşu illerin sınırdaş ilçelerini de getirir; onları district-geometry.mjs ayıklar.
 * @param {number} plate
 * @returns {string}
 */
export function buildDistrictQuery(plate) {
  const iso = isoForPlate(plate);
  return `[out:json][timeout:${DISTRICT_QUERY_TIMEOUT_S}];
rel["boundary"="administrative"]["admin_level"="4"]["ISO3166-2"="${iso}"]->.il;
area["ISO3166-2"="${iso}"]->.alan;
way(r.il)->.sinir;
(
  .il;
  rel["boundary"="administrative"]["admin_level"="6"](area.alan);
  rel["boundary"="administrative"]["admin_level"="6"](bw.sinir);
);
out geom;`;
}
