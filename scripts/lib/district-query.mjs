// İlçe sınırı sorguları: ilin yönetim sınırı ilişkisi ve onunla ilgili ilçe ilişkileri, geometrileriyle. Ağa çıkmaz.
// Aynı veriyi isteyen üç biçim vardır; hangisinin ne zaman denendiği district-fetch.mjs'dedir.
import { isoForPlate } from './plates.mjs';

export const DISTRICT_QUERY_TIMEOUT_S = 180;
export const SUBAREA_QUERY_TIMEOUT_S = 90;
export const PART_QUERY_TIMEOUT_S = 60;

const header = (timeoutS) => `[out:json][timeout:${timeoutS}];`;
const provinceStatement = (iso) => `rel["boundary"="administrative"]["admin_level"="4"]["ISO3166-2"="${iso}"]`;

// İl (.il) bilinirken ilçelerini arayan ifadeler. İki ilçe süzgeci birlikte gerekir:
// - (area.alan) ilin içindeki ilçeleri bulur, ama yalnızca sınırın üstünde kalan ilçeyi atlayabilir (Bozcaada gibi
//   bütün sınırı aynı zamanda il sınırı olan ada ilçesi: hiçbir üyesi alanın "tam içinde" değildir);
// - (bw.sinir) il sınırındaki yolları kullanan ilçeleri bulur; iç ilçeleri bulmaz.
// İkincisi komşu illerin sınırdaş ilçelerini de getirir; onları district-geometry.mjs ayıklar.
const searchStatements = (iso) => `area["ISO3166-2"="${iso}"]->.alan;
way(r.il)->.sinir;`;
const DISTRICT_FILTERS = `  rel["boundary"="administrative"]["admin_level"="6"](area.alan);
  rel["boundary"="administrative"]["admin_level"="6"](bw.sinir);`;

/**
 * Birinci biçim: tek istek; ilçeler alan ve il sınırındaki yollarla bulunur.
 * @param {number} plate
 * @returns {string}
 */
export function buildDistrictQuery(plate) {
  const iso = isoForPlate(plate);
  return `${header(DISTRICT_QUERY_TIMEOUT_S)}
${provinceStatement(iso)}->.il;
${searchStatements(iso)}
(
  .il;
${DISTRICT_FILTERS}
);
out geom;`;
}

/**
 * İkinci biçim: tek istek; ilçeler il ilişkisinin "subarea" rolündeki üyeleridir, alan araması yoktur.
 * @param {number} plate
 * @returns {string}
 */
export function buildSubareaQuery(plate) {
  return `${header(SUBAREA_QUERY_TIMEOUT_S)}
${provinceStatement(isoForPlate(plate))}->.il;
(
  .il;
  rel(r.il:"subarea");
);
out geom;`;
}

/**
 * Üçüncü biçimin ilk isteği: geometrisiz il ilişkisi; kimliği ve üyeleri (ilçelerin kimlikleri) öğrenilir.
 * @param {number} plate
 * @returns {string}
 */
export function buildProvinceMembersQuery(plate) {
  return `${header(PART_QUERY_TIMEOUT_S)}
${provinceStatement(isoForPlate(plate))};
out body;`;
}

/**
 * Üçüncü biçimde, il ilişkisinin "subarea" üyesi yoksa: birinci biçimin araması, yalnızca kimliklerle.
 * @param {number} plate
 * @returns {string}
 */
export function buildDistrictIdsQuery(plate) {
  const iso = isoForPlate(plate);
  return `${header(PART_QUERY_TIMEOUT_S)}
${provinceStatement(iso)}->.il;
${searchStatements(iso)}
(
${DISTRICT_FILTERS}
);
out ids;`;
}

/**
 * Üçüncü biçimin geometri isteği: kimliği verilen birkaç ilişki.
 * @param {Array<number | string>} ids
 * @returns {string}
 */
export function buildRelationsQuery(ids) {
  return `${header(PART_QUERY_TIMEOUT_S)}
rel(id:${ids.join(',')});
out geom;`;
}

/**
 * Bütün biçimler, denenme sırasıyla (--print-query için).
 * @param {number} plate
 * @returns {string}
 */
export function describeDistrictQueries(plate) {
  const iso = isoForPlate(plate);
  return [
    [`${iso}, 1. biçim (area)`, buildDistrictQuery(plate)],
    [`${iso}, 2. biçim (subarea): birincisi bütün sunucularda düşerse`, buildSubareaQuery(plate)],
    [`${iso}, 3. biçim (split): ikincisi de düşerse; önce il ilişkisinin üyeleri`, buildProvinceMembersQuery(plate)],
    [`${iso}, 3. biçim: il ilişkisinde "subarea" üyesi yoksa ilçe kimlikleri`, buildDistrictIdsQuery(plate)],
    [`${iso}, 3. biçim: önce il, sonra ilçeler birkaçar; kimlikler önceki yanıttan`, buildRelationsQuery(['KIMLIK_1', 'KIMLIK_2'])],
  ]
    .map(([title, query]) => `// ${title}\n${query}`)
    .join('\n\n');
}
