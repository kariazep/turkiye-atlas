// Bir ilin Wikidata öğelerini iki aşamada toplayan akış: önce kimlik ve koordinat listesi,
// sonra öbeklerle etiket, açıklama ve tür. Sorgu çalıştırıcı ve bekleme dışarıdan verilir; ağa doğrudan çıkmaz.
import {
  buildDetailQuery,
  buildProvinceQuery,
  buildShallowQuery,
  buildSplitChildrenQuery,
  buildSubtreeQuery,
  parseWktPoint,
  qidFromUri,
} from './wikidata.mjs';

const qidNumber = (qid) => Number(qid.slice(1));

/**
 * @param {{
 *   iso: string,
 *   runQuery: (query: string) => Promise<{ ok: true, bindings: Array<Record<string, { value: string }>> } | { ok: false, reason: string }>,
 *   sleep: (ms: number) => Promise<void>,
 *   log?: (line: string) => void,
 *   batchSize?: number,
 *   minBatchSize?: number, // Bu boyun altındaki başarısız öbek bölünmez; varsayılan 2: tek kimliğe inene kadar bölünür.
 *   betweenMs?: number,
 *   maxSplitDepth?: number,
 * }} options
 * @returns {Promise<{
 *   items: Array<{ qid: string, label: string, description?: string, lat: number, lon: number, instanceOf: string[] }>,
 *   stats: { roots: string[], listRows: number, listMode: 'single' | 'split', splits: number, detailBatches: number, detailRows: number, requests: number },
 * }>}
 */
export async function fetchProvinceItems({
  iso,
  runQuery,
  sleep,
  log = () => {},
  batchSize = 200,
  minBatchSize = 2,
  betweenMs = 1000,
  maxSplitDepth = 3,
}) {
  const stats = { roots: [], listRows: 0, listMode: 'single', splits: 0, detailBatches: 0, detailRows: 0, requests: 0 };

  // İstekler sıralı ve aralıklıdır; ilk istekten önce beklenmez.
  async function request(query) {
    if (stats.requests > 0) await sleep(betweenMs);
    stats.requests += 1;
    return runQuery(query);
  }

  // 1. İl kimliği (birden çok sonuç varsa hepsi kök).
  const provinceResult = await request(buildProvinceQuery(iso));
  if (!provinceResult.ok) throw new Error(`${iso} il öğesi sorgusu başarısız: ${provinceResult.reason}`);
  const roots = [...new Set(provinceResult.bindings.map((row) => qidFromUri(row.il?.value)).filter(Boolean))];
  if (roots.length === 0) throw new Error(`${iso} için il öğesi bulunamadı`);
  stats.roots = roots;

  // 2. Liste: kimlik başına ilk geçerli koordinat.
  const coords = new Map();
  function addListRows(bindings) {
    stats.listRows += bindings.length;
    for (const row of bindings) {
      const qid = qidFromUri(row.item?.value);
      if (!qid || coords.has(qid)) continue;
      const point = parseWktPoint(row.coord?.value);
      if (point) coords.set(qid, point);
    }
  }

  // Aynı kimlik bir kez listelenir ya da bölünür (P131 döngüsüne ve çok ebeveynli öğelere karşı).
  const visited = new Set();

  async function listNode(qid, depth) {
    if (visited.has(qid)) return;
    visited.add(qid);
    const subtree = await request(buildSubtreeQuery(qid));
    if (subtree.ok) {
      addListRows(subtree.bindings);
      return;
    }
    if (depth >= maxSplitDepth) {
      throw new Error(`${qid} listesi başarısız (${subtree.reason}) ve bölme derinliği sınırına (${maxSplitDepth}) ulaşıldı`);
    }
    log(`Liste ${qid}: ${subtree.reason}; doğrudan alt birimlere bölünüyor.`);
    stats.listMode = 'split';
    stats.splits += 1;
    const shallow = await request(buildShallowQuery(qid));
    if (!shallow.ok) throw new Error(`${qid} kök ve doğrudan çocuk sorgusu başarısız: ${shallow.reason}`);
    addListRows(shallow.bindings);
    const childrenResult = await request(buildSplitChildrenQuery(qid));
    if (!childrenResult.ok) throw new Error(`${qid} alt birim sorgusu başarısız: ${childrenResult.reason}`);
    const children = [...new Set(childrenResult.bindings.map((row) => qidFromUri(row.child?.value)).filter(Boolean))];
    children.sort((a, b) => qidNumber(a) - qidNumber(b));
    for (const child of children) await listNode(child, depth + 1);
  }

  for (const root of roots) await listNode(root, 0);
  log(`Liste: ${stats.listRows} satır (${stats.listMode === 'split' ? 'bölünmüş' : 'tek sorgu'}), ${coords.size} kimlik.`);

  // 3. Ayrıntı: kimliğin sayısal değerine göre sabit sıra, öbeklerle.
  const qids = [...coords.keys()].sort((a, b) => qidNumber(a) - qidNumber(b));
  const detailRows = [];

  async function detailBatch(batch) {
    const result = await request(buildDetailQuery(batch));
    if (result.ok) {
      stats.detailBatches += 1;
      stats.detailRows += result.bindings.length;
      detailRows.push(...result.bindings);
      return;
    }
    // Başarısız öbek ikiye bölünerek yeniden sorulur; varsayılanla (minBatchSize 2) bu tek kimliğe inene kadar sürer
    // ve tek kimlikli öbek de başarısızsa hata fırlatılır. `batch.length < 2` koruması minBatchSize 1 verilse de
    // sonsuz özyinelemeyi önler.
    if (batch.length < minBatchSize || batch.length < 2) {
      throw new Error(`${batch.length} kimlikli ayrıntı öbeği başarısız (${batch[0]}…): ${result.reason}`);
    }
    log(`Ayrıntı öbeği (${batch.length} kimlik) başarısız: ${result.reason}; ikiye bölünüyor.`);
    const middle = Math.ceil(batch.length / 2);
    await detailBatch(batch.slice(0, middle));
    await detailBatch(batch.slice(middle));
  }

  for (let start = 0; start < qids.length; start += batchSize) {
    await detailBatch(qids.slice(start, start + batchSize));
  }
  log(`Ayrıntı: ${stats.detailBatches} öbek, ${stats.detailRows} satır.`);

  // 4. Birleştirme. Ayrıntı satırı gelmeyen kimlik atılmaz.
  const details = new Map();
  for (const row of detailRows) {
    const qid = qidFromUri(row.item?.value);
    if (!qid) continue;
    let entry = details.get(qid);
    if (!entry) {
      entry = { label: undefined, description: undefined, instances: new Set() };
      details.set(qid, entry);
    }
    if (entry.label === undefined && row.itemLabel?.value) entry.label = row.itemLabel.value;
    if (entry.description === undefined && row.itemDescription?.value) entry.description = row.itemDescription.value;
    if (row.instLabel?.value) entry.instances.add(row.instLabel.value);
  }

  const collator = new Intl.Collator('tr-TR', { sensitivity: 'base' });
  const items = qids.map((qid) => {
    const { lat, lon } = coords.get(qid);
    const detail = details.get(qid);
    const item = { qid, label: detail?.label ?? qid };
    if (detail?.description !== undefined) item.description = detail.description;
    item.lat = lat;
    item.lon = lon;
    item.instanceOf = detail ? [...detail.instances].sort(collator.compare) : [];
    return item;
  });

  return { items, stats };
}
