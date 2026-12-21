// Overpass sorgularını kuran ve yanıt öğelerini birleştiren saf yardımcılar.
// scripts/fetch-osm.mjs kullanır; ağa çıkmaz.

export const TAG_QUERY_TIMEOUT_S = 180;
export const NAME_QUERY_TIMEOUT_S = 300;

// Etiket sorgusu: il alanındaki adı olan turistik, tarihî, doğal, dinî, yeme-içme ve benzeri noktalar.
const TAG_STATEMENTS = [
  'nwr["name"]["tourism"](area.il);',
  'nwr["name"]["historic"](area.il);',
  'nwr["name"]["natural"~"^(cave_entrance|hot_spring|waterfall|water|valley|gorge|spring)$"](area.il);',
  'nwr["name"]["amenity"~"^(restaurant|cafe|fast_food|place_of_worship|marketplace|ice_cream)$"](area.il);',
  'nwr["name"]["shop"~"^(bakery|confectionery|pastry)$"](area.il);',
  'nwr["name"]["waterway"="dam"](area.il);',
  'nwr["name"]["man_made"="bridge"](area.il);',
  'nwr["name"]["landuse"="winter_sports"](area.il);',
  'nwr["name"]["leisure"="nature_reserve"](area.il);',
];

/**
 * @param {number} timeoutS
 * @param {string} iso
 * @param {string[]} statements
 * @returns {string}
 */
function wrapQuery(timeoutS, iso, statements) {
  return `[out:json][timeout:${timeoutS}];
area["ISO3166-2"="${iso}"]->.il;
(
${statements.map((line) => `  ${line}`).join('\n')}
);
out center tags;`;
}

/**
 * Etiketlere dayalı sorguyu kurar.
 * @param {string} iso "TR-23" biçiminde il kodu
 * @returns {string}
 */
export function buildTagQuery(iso) {
  return wrapQuery(TAG_QUERY_TIMEOUT_S, iso, TAG_STATEMENTS);
}

/**
 * Etiket sorgusunun bölünme yedeği: her etiket ifadesi için ayrı bir sorgu (aynı süre sınırıyla).
 * Yalnızca birleşik etiket sorgusu bütün sunucularda başarısız olursa kullanılır.
 * @param {string} iso "TR-23" biçiminde il kodu
 * @returns {string[]}
 */
export function buildTagPartQueries(iso) {
  return TAG_STATEMENTS.map((statement) => wrapQuery(TAG_QUERY_TIMEOUT_S, iso, [statement]));
}

/**
 * Ada göre arama sorgusunu kurar: büyük-küçük harf duyarsız tek ifade, yalnızca nokta ve yollar.
 * Parça yoksa null döner.
 * @param {string} iso "TR-23" biçiminde il kodu
 * @param {string[]} fragments düzenli ifade parçaları
 * @returns {string | null}
 */
export function buildNameQuery(iso, fragments) {
  if (!Array.isArray(fragments) || fragments.length === 0) return null;
  return wrapQuery(NAME_QUERY_TIMEOUT_S, iso, [`nw["name"~"${fragments.join('|')}",i](area.il);`]);
}

/**
 * İki ham Overpass öğe listesini type/id'ye göre tekilleştirerek birleştirir; ilk görülen kalır.
 * @param {Array<{type: string, id: number}>} listA
 * @param {Array<{type: string, id: number}>} listB
 * @returns {Array<{type: string, id: number}>}
 */
export function mergeElements(listA, listB) {
  const seen = new Set();
  const merged = [];
  for (const element of [...listA, ...listB]) {
    const key = `${element.type}/${element.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(element);
  }
  return merged;
}

// Sunucu adresinden yalnızca sunucu adı.
function hostOf(endpoint) {
  try {
    return new URL(endpoint).host;
  } catch {
    return endpoint;
  }
}

/**
 * Etiket sorgusunu çalıştırır: önce birleşik sorgu; o başarısız olursa ifadeler sırayla ve aralıklı
 * ayrı ayrı sorulup birleştirilir. Parçalardan biri bile başarısızsa hata fırlatır (eksik veri döndürmez).
 * @param {{
 *   iso: string,
 *   runQuery: (query: string) => Promise<{ data: { elements: Array<{type: string, id: number}> }, endpoint: string }>,
 *   sleep: (ms: number) => Promise<void>,
 *   betweenMs: number,
 *   log?: (line: string) => void,
 * }} options
 * @returns {Promise<{ elements: Array<{type: string, id: number}>, mode: 'single' | 'split', servers: string }>}
 */
export async function runTagQueries({ iso, runQuery, sleep, betweenMs, log = () => {} }) {
  try {
    const result = await runQuery(buildTagQuery(iso));
    return { elements: result.data.elements, mode: 'single', servers: hostOf(result.endpoint) };
  } catch (error) {
    log(`Etiket sorgusu başarısız (${error?.message ?? String(error)}); ifadeler ayrı ayrı sorulacak.`);
  }
  const parts = buildTagPartQueries(iso);
  let elements = [];
  const hosts = [];
  for (let index = 0; index < parts.length; index += 1) {
    await sleep(betweenMs);
    let result;
    try {
      result = await runQuery(parts[index]);
    } catch (error) {
      throw new Error(`parça ${index + 1}/${parts.length} (${TAG_STATEMENTS[index]}): ${error?.message ?? String(error)}`, {
        cause: error,
      });
    }
    const host = hostOf(result.endpoint);
    if (!hosts.includes(host)) hosts.push(host);
    log(`Etiket parçası ${index + 1}/${parts.length}: ${result.data.elements.length} ham öğe (${host}).`);
    elements = mergeElements(elements, result.data.elements);
  }
  return { elements, mode: 'split', servers: hosts.join(', ') };
}
