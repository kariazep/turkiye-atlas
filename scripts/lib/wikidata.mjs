// Wikidata SPARQL sorgularını kuran ve yanıtlarını çözen saf işlevler. Ağa çıkmaz.

const WKT_POINT = /^\s*Point\(\s*(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\s+(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\s*\)\s*$/i;
const ISO_PATTERN = /^TR-\d{2}$/;
const QID_PATTERN = /^Q[1-9]\d*$/;

/**
 * WKT "Point(<boylam> <enlem>)" metnini çözer. Dikkat: önce boylam gelir.
 * Çözülemezse ya da değerler geçersizse null döner.
 * @param {string} text
 * @returns {{ lat: number, lon: number } | null}
 */
export function parseWktPoint(text) {
  if (typeof text !== 'string') return null;
  const match = WKT_POINT.exec(text);
  if (!match) return null;
  const lon = Number(match[1]);
  const lat = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

// Sorgulara yalnızca biçimi denetlenmiş il kodu ve Wikidata kimliği girer.
function assertIso(iso) {
  if (typeof iso !== 'string' || !ISO_PATTERN.test(iso)) {
    throw new Error(`geçersiz il kodu: ${JSON.stringify(iso)} ("TR-23" biçiminde olmalı)`);
  }
}

function assertQid(qid) {
  if (typeof qid !== 'string' || !QID_PATTERN.test(qid)) {
    throw new Error(`geçersiz Wikidata kimliği: ${JSON.stringify(qid)}`);
  }
}

/**
 * Wikidata varlık adresinden kimliği çıkarır ("http://www.wikidata.org/entity/Q42" → "Q42").
 * Kimlik biçimine uymayan değerde null döner.
 * @param {unknown} uri
 * @returns {string | null}
 */
export function qidFromUri(uri) {
  if (typeof uri !== 'string') return null;
  const qid = uri.slice(uri.lastIndexOf('/') + 1);
  return QID_PATTERN.test(qid) ? qid : null;
}

/**
 * Sorgu 1: ilin Wikidata öğesini ISO 3166-2 koduyla (P300) bulur.
 * @param {string} iso "TR-23" biçiminde il kodu
 * @returns {string}
 */
export function buildProvinceQuery(iso) {
  assertIso(iso);
  return `SELECT ?il WHERE { ?il wdt:P300 "${iso}" . }`;
}

/**
 * Sorgu 2: bir kökün alt ağacındaki (P131*) koordinatlı öğeler; yalnızca kimlik ve koordinat.
 * @param {string} qid
 * @returns {string}
 */
export function buildSubtreeQuery(qid) {
  assertQid(qid);
  return `SELECT ?item ?coord WHERE {
  ?item wdt:P131* wd:${qid} ;
        wdt:P625 ?coord .
}`;
}

/**
 * Sorgu 3 (bölme yedeği): kökün kendisi ve doğrudan çocukları (P131), koordinatlı olanlar.
 * @param {string} qid
 * @returns {string}
 */
export function buildShallowQuery(qid) {
  assertQid(qid);
  return `SELECT ?item ?coord WHERE {
  { VALUES ?item { wd:${qid} } } UNION { ?item wdt:P131 wd:${qid} . }
  ?item wdt:P625 ?coord .
}`;
}

/**
 * Sorgu 4 (bölme yedeği): kökün, içinde başka öğe bulunan doğrudan çocukları.
 * @param {string} qid
 * @returns {string}
 */
export function buildSplitChildrenQuery(qid) {
  assertQid(qid);
  return `SELECT DISTINCT ?child WHERE {
  ?child wdt:P131 wd:${qid} .
  FILTER EXISTS { ?x wdt:P131 ?child . }
}`;
}

/**
 * Sorgu 5: bir kimlik öbeğinin etiketi, açıklaması ve türleri.
 * @param {string[]} qids
 * @returns {string}
 */
export function buildDetailQuery(qids) {
  if (!Array.isArray(qids) || qids.length === 0) throw new Error('ayrıntı sorgusu için en az bir kimlik verilmeli');
  qids.forEach(assertQid);
  return `SELECT ?item ?itemLabel ?itemDescription ?instLabel WHERE {
  VALUES ?item { ${qids.map((qid) => `wd:${qid}`).join(' ')} }
  OPTIONAL { ?item wdt:P31 ?inst . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "tr,en". }
}`;
}
