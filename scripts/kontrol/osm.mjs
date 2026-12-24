// OpenStreetMap denetimi: kimlik adaylarının bugünkü öğeleri kimlikle sorulur, silinen, kullanım dışı etiketi alan, yeri kayan
// ve adı değişen öğeler bulunur. Haritadan gelen hiçbir metin sonuca girmez; bulguda yalnızca neden, etiket adı ve metre vardır.
import { distanceKm } from '../../src/lib/distance.ts';
import { parseEntryKey } from '../../src/lib/journal/keys.ts';
import { ENDPOINTS, USER_AGENT, runOverpassQuery } from '../lib/overpass-client.mjs';
import { namesMatch } from '../lib/osm-match.ts';
import { TAG_QUERY_TIMEOUT_S } from '../lib/osm-query.mjs';
import { TimeLimitError, pause, withTimeLimit } from './clock.mjs';

export const OSM_BUDGET_MS = 15 * 60_000;
const BLOCK_SIZE = 300;
const BETWEEN_BLOCKS_MS = 10_000;
// Bundan çoğu yanıtta yoksa yanıta güvenilmez.
const MAX_MISSING_SHARE = 0.1;
// Durum satırı da bununla denetlenir (state.mjs): eşik yükseltilirse o arada kalan eski kaymalar satırı bozuk saydırır, "baktım"lar
// gider.
export const MAX_SHIFT_M = 200;

const TYPES = ['node', 'way', 'relation'];
export const OSM_ID = /^(node|way|relation)\/([1-9]\d*)$/;

// Kullanım dışı anlamına gelen etiketler: "=yes" ya da ön ek ("disused:amenity"). ruins bilerek yok, ören yerinde olağandır.
export const CLOSED_TAGS = ['disused', 'abandoned', 'demolished', 'razed', 'removed', 'was', 'destroyed'];
// Bunların ön eki, STRUCTURE_KEYS'te yapının kendisinin yıkıldığını söyler.
const DESTROYED_TAGS = ['demolished', 'razed', 'removed', 'destroyed'];
const STRUCTURE_KEYS = ['building', 'historic', 'man_made', 'bridge'];
// Yapının anahtarı bu değerlerdeyse yapı ayakta sayılmaz.
const NOT_REBUILT = ['construction', 'ruins', 'collapsed'];
// Öğenin bugünkü işlevini söyleyen anahtarlar. Gezi noktası olan bir handaki lokanta kapanabilir; mekânda tourism ve
// leisure bu yüzden sayılmaz.
const VENUE_KEYS = ['amenity', 'shop', 'craft'];
const FUNCTION_KEYS = [...VENUE_KEYS, 'tourism', 'leisure'];
// Ön ekin yalnızca bunlarda kapanma sayıldığı anahtarlar; "was:religion", "disused:railway" ya da "abandoned:place" yeri anlatmaz.
const PLACE_KEYS = [...FUNCTION_KEYS, 'historic'];

// Kimlik dosyasını doğrular (elle düzeltilebilir bir dosyadır). Kimlikler sorguya ve bağlantıya girer; bozuk satır hatadır.
export function parseCandidates(data) {
  if (!Array.isArray(data?.records)) throw new Error('Kimlik dosyası: records bir dizi olmalı');
  const seen = new Set();
  return data.records.map((row, index) => {
    const where = `Kimlik dosyası, records[${index}]`;
    if (typeof row?.key !== 'string' || parseEntryKey(row.key) === undefined) throw new Error(`${where}: key kayıt anahtarı olmalı`);
    if (seen.has(row.key)) throw new Error(`${where}: ${row.key} yineleniyor`);
    seen.add(row.key);
    if (typeof row.osm !== 'string' || !OSM_ID.test(row.osm)) throw new Error(`${where} (${row.key}): osm "way/123" biçiminde olmalı`);
    if (typeof row.name !== 'string' || typeof row.nameMatches !== 'boolean') throw new Error(`${where} (${row.key}): name ya da nameMatches eksik`);
    if (!Number.isFinite(row.lat) || !Number.isFinite(row.lon)) throw new Error(`${where} (${row.key}): lat ve lon sayı olmalı`);
    return row;
  });
}

// İzlenen adaylar: kaydı atlasta olan ve elle kapalı işaretlenmemiş olanlar. atlas: anahtarları kayıt anahtarı olan Map.
export const watchedCandidates = (candidates, atlas) => candidates.filter(({ key, kapali }) => atlas.has(key) && kapali !== true);

// Öğeleri kimlikle soran sorgular, 300'lük öbeklerle. Nokta, çekim dosyasındakiyle aynı biçimde istenir (out center tags).
export function buildIdQueries(osmIds) {
  const parsed = [...new Set(osmIds)]
    .map((osm) => OSM_ID.exec(osm))
    .map(([, type, id]) => ({ type, id: Number(id) }))
    .sort((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || a.id - b.id);
  const queries = [];
  for (let start = 0; start < parsed.length; start += BLOCK_SIZE) {
    const block = parsed.slice(start, start + BLOCK_SIZE);
    const statements = TYPES.map((type) => [type, block.filter((item) => item.type === type).map((item) => item.id)])
      .filter(([, ids]) => ids.length > 0)
      .map(([type, ids]) => `  ${type}(id:${ids.join(',')});`);
    queries.push(`[out:json][timeout:${TAG_QUERY_TIMEOUT_S}];\n(\n${statements.join('\n')}\n);\nout center tags;`);
  }
  return queries;
}

// Öğedeki ilk kullanım dışı etiketi (CLOSED_TAGS sırasıyla); yoksa null. type: kaydın türü.
// "=yes" her zaman sayılır. Ön ek, öğenin bugün başka bir işlevi yoksa sayılır. Yıkım ön eki yapıdaysa işleve bakılmaz, çünkü
// depremden sonra haritada yalnızca yapı etiketi değiştirilmiş olabilir; aynı anahtar yeniden yazıldıysa sayılmaz.
export function closedTag(tags, type) {
  const has = (key) => tags[key] !== undefined && tags[key] !== 'no';
  const standing = (key) => has(key) && !NOT_REBUILT.includes(tags[key]);
  const working = (type === 'mekan' ? VENUE_KEYS : FUNCTION_KEYS).some(has);
  return (
    CLOSED_TAGS.find(
      (tag) =>
        tags[tag] === 'yes' ||
        (!working && PLACE_KEYS.some((key) => has(`${tag}:${key}`))) ||
        (DESTROYED_TAGS.includes(tag) && STRUCTURE_KEYS.some((key) => has(`${tag}:${key}`) && !standing(key))),
    ) ?? null
  );
}

// Bir adayın bugünkü öğeyle karşılaştırması: { reason, tag?, meters? } listesi. atlasName: kaydın atlastaki adı.
export function compareElement(candidate, element, atlasName) {
  if (element === undefined) return [{ reason: 'missing' }];
  const findings = [];
  const tags = element.tags ?? {};
  const tag = closedTag(tags, parseEntryKey(candidate.key).type);
  if (tag !== null) findings.push({ reason: 'closed', tag });
  const lat = element.lat ?? element.center?.lat;
  const lon = element.lon ?? element.center?.lon;
  if (typeof lat === 'number' && typeof lon === 'number') {
    const meters = Math.round(distanceKm(candidate, { lat, lon }) * 1000);
    if (meters > MAX_SHIFT_M) findings.push({ reason: 'moved', meters });
  }
  // Atlasın adı düzeltildiyse haritadaki ad değişmiş sayılmaz; bu yüzden öğenin kendi eski adına da bakılır.
  const name = typeof tags.name === 'string' ? tags.name : '';
  if (candidate.nameMatches && name !== candidate.name && !namesMatch(atlasName, name)) findings.push({ reason: 'renamed' });
  return findings;
}

/**
 * Denetimi yürütür. names: kayıt anahtarı → atlastaki ad (atlasta olmayan aday sorulmaz, sayılır).
 * Okunamadıysa status 'unread' olur ve findings boştur. answered: en az bir öbek yanıtlandı mı.
 */
export async function checkOsm({ candidates, names, clock, fetchImpl, log = () => {} }) {
  const watched = watchedCandidates(candidates, names);
  const skippedUnknown = candidates.filter(({ key }) => !names.has(key)).length;
  const ids = new Set(watched.map(({ osm }) => osm));
  const counts = {
    records: watched.length,
    elements: ids.size,
    skippedClosed: candidates.length - skippedUnknown - watched.length,
    skippedUnknown,
    missingElements: null,
  };
  const elements = new Map();
  let answered = false;
  const unread = (reason) => ({ status: 'unread', reason, answered, counts, findings: [] });

  const askAll = async (signal) => {
    const queries = buildIdQueries(ids);
    for (const [index, query] of queries.entries()) {
      if (index > 0) await pause(clock, BETWEEN_BLOCKS_MS, signal);
      const result = await runOverpassQuery({
        query,
        timeoutS: TAG_QUERY_TIMEOUT_S,
        endpoints: ENDPOINTS,
        userAgent: USER_AGENT,
        fetchImpl: (url, init) => fetchImpl(url, { ...init, signal: AbortSignal.any([init.signal, signal]) }),
        sleepImpl: (ms) => pause(clock, ms, signal),
        log,
        // İş akışının günlüğü herkese açıktır.
        serverText: false,
      }).catch((error) => {
        signal.throwIfAborted();
        log(`OpenStreetMap: ${error.message}`);
        return null;
      });
      if (result === null) return 'request-failed';
      const { data } = result;
      answered = true;
      // Overpass yarıda kalan yanıtı 200 koduyla ve "remark" ile verir.
      if (data.remark !== undefined) return 'partial';
      for (const element of data.elements) elements.set(`${element?.type}/${element?.id}`, element);
      log(`OpenStreetMap: öbek ${index + 1}/${queries.length} okundu.`);
    }
    return null;
  };

  let problem;
  try {
    problem = await withTimeLimit(clock, OSM_BUDGET_MS, askAll);
  } catch (error) {
    if (!(error instanceof TimeLimitError)) throw error;
    problem = 'time-limit';
  }
  if (problem !== null) return unread(problem);

  counts.missingElements = [...ids].filter((osm) => !elements.has(osm)).length;
  if (counts.missingElements > ids.size * MAX_MISSING_SHARE) return unread('too-many-missing');
  const findings = watched.flatMap((candidate) =>
    compareElement(candidate, elements.get(candidate.osm), names.get(candidate.key)).map((finding) => ({ record: candidate.key, ...finding })),
  );
  return { status: 'read', reason: null, answered, counts, findings };
}
