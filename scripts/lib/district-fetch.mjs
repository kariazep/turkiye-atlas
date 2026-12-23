// Bir ilin ilçe sınırı verisini Overpass'tan alır. Sunucuların reddettiği il için üç sorgu biçimi sırayla denenir
// (district-query.mjs): "area", "subarea", "split". Ağ ve bekleme dışarıdan verilebilir.
import {
  DISTRICT_QUERY_TIMEOUT_S,
  PART_QUERY_TIMEOUT_S,
  SUBAREA_QUERY_TIMEOUT_S,
  buildDistrictIdsQuery,
  buildDistrictQuery,
  buildProvinceMembersQuery,
  buildRelationsQuery,
  buildSubareaQuery,
} from './district-query.mjs';
import { mergeElements } from './osm-query.mjs';
import { ENDPOINTS, USER_AGENT, runOverpassQuery } from './overpass-client.mjs';
import { isoForPlate } from './plates.mjs';

// Aynı sunucuda tek yeniden deneme, kısa beklemeyle: kalıcı hatada beklemek yerine sıradaki biçim denenir.
export const RETRY_WAITS_MS = [15_000];
export const BETWEEN_MODES_MS = 12_000;
export const BETWEEN_PARTS_MS = 5_000;
// "split" biçiminde tek istekte istenen ilçe sayısı.
export const DISTRICTS_PER_PART = 8;
// Bir il için gönderilebilecek en çok istek; yeniden denemeler dâhil.
export const MAX_REQUESTS_PER_PROVINCE = 24;

const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isRelation = (element) => element.type === 'relation';
const isProvince = (iso) => (element) => isRelation(element) && element.tags?.admin_level === '4' && element.tags['ISO3166-2'] === iso;

// İl ya da ilçe ilişkisi olmayan yanıt da başarısız sayılır; ilçelerin tam olup olmadığını çizim kurulurken
// district-geometry.mjs denetler.
function requireDistricts(data, iso) {
  if (!data.elements.some(isProvince(iso))) throw new Error('yanıtta il ilişkisi yok');
  if (!data.elements.some((element) => isRelation(element) && element.tags?.admin_level === '6')) {
    throw new Error('yanıtta ilçe ilişkisi yok');
  }
  return data;
}

/**
 * @param {{
 *   plate: number,
 *   endpoints?: string[],
 *   fetchImpl?: typeof fetch,
 *   sleepImpl?: (ms: number) => Promise<void>,
 *   log?: (line: string) => void,
 * }} options
 * @returns {Promise<{ data: object, server: string, queryMode: 'area' | 'subarea' | 'split' }>}
 */
export async function fetchDistrictData({ plate, endpoints = ENDPOINTS, fetchImpl = fetch, sleepImpl = realSleep, log = console.log }) {
  const iso = isoForPlate(plate);
  let requests = 0;
  const countingFetch = (...args) => {
    requests += 1;
    return fetchImpl(...args);
  };

  // Tek sorgu. En kötü durumda bile sınır aşılmasın diye, bütün denemelerine yer kalmadıysa hiç gönderilmez.
  const run = async (query, timeoutS, servers = endpoints) => {
    if (requests + servers.length * (RETRY_WAITS_MS.length + 1) > MAX_REQUESTS_PER_PROVINCE) {
      throw new Error(`il başına istek sınırı (${MAX_REQUESTS_PER_PROVINCE}) doldu`);
    }
    const { data, endpoint } = await runOverpassQuery({
      query,
      timeoutS,
      endpoints: servers,
      userAgent: USER_AGENT,
      fetchImpl: countingFetch,
      sleepImpl,
      retryWaitsMs: RETRY_WAITS_MS,
      log,
    });
    return { data, endpoint };
  };

  const runSingle = async (query, timeoutS) => {
    const { data, endpoint } = await run(query, timeoutS);
    return { data: requireDistricts(data, iso), servers: [endpoint] };
  };

  const runSplit = async () => {
    const first = await run(buildProvinceMembersQuery(plate), PART_QUERY_TIMEOUT_S);
    const provinces = first.data.elements.filter(isProvince(iso));
    if (provinces.length !== 1) throw new Error(`tek il ilişkisi beklenir, ${provinces.length} bulundu`);
    const [province] = provinces;
    // Yanıt veren sunucu sonraki isteklerde öne alınır; düşen sunucu her parçada yeniden denenmesin.
    const servers = [first.endpoint, ...endpoints.filter((endpoint) => endpoint !== first.endpoint)];
    const next = async (query) => {
      await sleepImpl(BETWEEN_PARTS_MS);
      return run(query, PART_QUERY_TIMEOUT_S, servers);
    };

    let ids = (province.members ?? []).filter((member) => member.type === 'relation' && member.role === 'subarea').map((member) => member.ref);
    if (ids.length === 0) {
      log(`${iso}: il ilişkisinin "subarea" üyesi yok; ilçe kimlikleri aranıyor.`);
      ids = (await next(buildDistrictIdsQuery(plate))).data.elements.filter(isRelation).map((element) => element.id);
    }
    ids = [...new Set(ids)].sort((a, b) => a - b);
    if (ids.length === 0) throw new Error('ilçe ilişkisi bulunamadı');

    const parts = [[province.id]];
    for (let start = 0; start < ids.length; start += DISTRICTS_PER_PART) parts.push(ids.slice(start, start + DISTRICTS_PER_PART));
    const answered = [first.endpoint];
    const bases = [];
    let elements = [];
    for (const [index, part] of parts.entries()) {
      let result;
      try {
        result = await next(buildRelationsQuery(part));
        const missing = part.filter((id) => !result.data.elements.some((element) => isRelation(element) && element.id === id));
        if (missing.length > 0) throw new Error(`yanıtta eksik ilişki: ${missing.join(', ')}`);
      } catch (error) {
        throw new Error(`parça ${index + 1}/${parts.length}: ${error.message}`, { cause: error });
      }
      elements = mergeElements(elements, result.data.elements);
      bases.push(result.data.osm3s?.timestamp_osm_base);
      answered.push(result.endpoint);
    }
    log(`${iso}: il ve ${ids.length} ilişki ${parts.length} parçada alındı.`);
    // Veri zamanı parçaların en eskisidir; biri bile zamansızsa boş kalır ve çizim kurulmaz.
    const osmBase = bases.includes(undefined) ? undefined : bases.sort()[0];
    return { data: requireDistricts({ osm3s: { timestamp_osm_base: osmBase }, elements }, iso), servers: answered };
  };

  const modes = [
    ['area', () => runSingle(buildDistrictQuery(plate), DISTRICT_QUERY_TIMEOUT_S)],
    ['subarea', () => runSingle(buildSubareaQuery(plate), SUBAREA_QUERY_TIMEOUT_S)],
    ['split', runSplit],
  ];
  const failures = [];
  for (const [index, [queryMode, runMode]] of modes.entries()) {
    if (index > 0) {
      log(`${iso}: ${BETWEEN_MODES_MS / 1000} sn sonra sorgunun "${queryMode}" biçimi denenecek.`);
      await sleepImpl(BETWEEN_MODES_MS);
    }
    try {
      const { data, servers } = await runMode();
      const server = [...new Set(servers.map((endpoint) => new URL(endpoint).host))].join(', ');
      log(`${iso}: sorgunun "${queryMode}" biçimi yanıtlandı (${server}; toplam ${requests} istek).`);
      return { data, server, queryMode };
    } catch (error) {
      log(`${iso}: sorgunun "${queryMode}" biçimi başarısız: ${error.message}`);
      failures.push(`[${queryMode}] ${error.message}`);
    }
  }
  throw new Error(`üç sorgu biçimi de başarısız (${requests} istek): ${failures.join(' ')}`);
}
