// "Harita verisi çek" iş akışının çok illi çalışması için saf yardımcılar: il il OSM ve Wikidata adımlarını
// sırayla yürütür (biri başarısız olsa da öteki iller sürer), sonuçları toplar, özet tablo, kaydedilecek
// dosyalar, kayıt iletisi ve iş sonucu (kırmızı/sarı) üretir.
// Ağa ve alt sürece kendisi çıkmaz; adım çalıştırıcı, bekleme ve dosya okuma dışarıdan verilir.
import { isoForPlate, mapPaths, provinceName } from './plates.mjs';

// İller arasında Overpass sunucusuna nazik olmak için beklenen süre (ilk ilden önce beklenmez).
export const BETWEEN_PROVINCES_MS = 30_000;

// Özet tablosunda hata iletisinin en çok uzunluğu.
const MAX_ERROR_LENGTH = 160;

/**
 * Alt sürecin hata çıktısından özet için kısa bir neden çıkarır: son "Hata:" satırı, yoksa son dolu satır.
 * @param {string} stderr
 * @param {number | null} code
 * @returns {string}
 */
export function errorReason(stderr, code) {
  const lines = String(stderr ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const hata = [...lines].reverse().find((line) => line.startsWith('Hata:'));
  const picked = hata ? hata.slice('Hata:'.length).trim() : lines.at(-1);
  if (picked) return picked.length > MAX_ERROR_LENGTH ? `${picked.slice(0, MAX_ERROR_LENGTH - 1)}…` : picked;
  return `çıkış kodu ${code ?? 'yok'}`;
}

/**
 * İlleri sırayla işler. Her il için önce OSM, sonra Wikidata adımı çalışır; bir adımın başarısızlığı
 * ne öteki adımı ne de sonraki illeri durdurur. onResult her ilde iki kez çağrılır: OSM adımı bitince
 * (wikidata: null, henüz çalışmadı) ve Wikidata adımı bitince. Sonuç dosyası böylece adım adım yazılır;
 * iş yarıda kesilse de biten adımların dosyası kaybolmaz.
 * @param {{
 *   plates: number[],
 *   runStep: (step: { kind: 'osm' | 'wikidata', script: string, args: string[] }) => Promise<{ code: number | null, stderr?: string }>,
 *   readJson: (path: string) => any,
 *   fileExists: (path: string) => boolean,
 *   sleep: (ms: number) => Promise<void>,
 *   betweenMs?: number,
 *   log?: (line: string) => void,
 *   onResult?: (results: object[]) => void,
 * }} options
 * @returns {Promise<object[]>}
 */
export async function runMapBatch({
  plates,
  runStep,
  readJson,
  fileExists,
  sleep,
  betweenMs = BETWEEN_PROVINCES_MS,
  log = console.log,
  onResult = () => {},
}) {
  const results = [];
  for (let index = 0; index < plates.length; index += 1) {
    const plate = plates[index];
    const iso = isoForPlate(plate);
    const paths = mapPaths(plate);
    if (index > 0 && betweenMs > 0) {
      log(`Overpass sunucusunu yormamak için ${betweenMs / 1000} sn bekleniyor.`);
      await sleep(betweenMs);
    }
    log(`── ${iso} (plaka ${plate}) ──`);

    const osmArgs = ['--plate', String(plate), '--iso', iso, '--out', paths.osmOut];
    // Ada göre arama listesi isteğe bağlıdır; yoksa yalnızca etiket sorgusu çalışır.
    if (fileExists(paths.namesFile)) {
      osmArgs.push('--names-file', paths.namesFile);
    } else {
      log(`Ada göre arama listesi yok: ${paths.namesFile}`);
    }
    const osm = await runCountedStep({
      kind: 'osm',
      script: 'scripts/fetch-osm.mjs',
      args: osmArgs,
      out: paths.osmOut,
      runStep,
      readJson,
      fileExists,
    });

    const result = { plate, iso, osm, wikidata: null };
    results.push(result);
    onResult(results);

    result.wikidata = await runCountedStep({
      kind: 'wikidata',
      script: 'scripts/fetch-wikidata.mjs',
      args: ['--iso', iso, '--out', paths.wikidataOut],
      out: paths.wikidataOut,
      runStep,
      readJson,
      fileExists,
    });

    onResult(results);
  }
  return results;
}

// Tek adımı çalıştırır; başarıda çıktı dosyasından öğe sayısını okur.
async function runCountedStep({ kind, script, args, out, runStep, readJson, fileExists }) {
  let outcome;
  try {
    outcome = await runStep({ kind, script, args });
  } catch (error) {
    return { ok: false, path: out, error: errorReason(`Hata: ${error?.message ?? String(error)}`, null) };
  }
  if (outcome.code !== 0) return { ok: false, path: out, error: errorReason(outcome.stderr, outcome.code) };
  if (!fileExists(out)) return { ok: false, path: out, error: 'adım başarılı göründü ama çıktı dosyası yok' };
  try {
    const data = readJson(out);
    const result = { ok: true, path: out, count: typeof data?.count === 'number' ? data.count : null };
    if (kind === 'osm') result.nameQuery = typeof data?.nameQuery === 'string' ? data.nameQuery : null;
    return result;
  } catch (error) {
    return { ok: false, path: out, error: `çıktı dosyası okunamadı (${error?.message ?? String(error)})` };
  }
}

// Markdown tablo hücresi: dikey çizgi ve satır sonu tabloyu bozmasın.
function cell(text) {
  return String(text).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
}

function provinceLabel(plate, provinces) {
  const name = provinceName(provinces, plate);
  return `${plate}${name ? ` ${name}` : ''} (${isoForPlate(plate)})`;
}

/**
 * Çalışma özetini Markdown olarak üretir: il başına OSM ve Wikidata öğe sayısı ya da hata.
 * Sonucu olmayan il (iş yarıda kesildiyse) "çalışmadı" olarak yazılır.
 * @param {number[]} plates
 * @param {object[]} results
 * @param {Array<{ plate: number, name: string }>} [provinces]
 * @returns {string}
 */
export function buildMapSummary(plates, results, provinces = []) {
  const byPlate = new Map(results.map((result) => [result.plate, result]));
  const lines = ['## Harita verisi', '', '| İl | OSM öğe sayısı | Wikidata öğe sayısı |', '|---|---|---|'];
  for (const plate of plates) {
    const result = byPlate.get(plate);
    let osmCell = 'çalışmadı';
    let wdCell = 'çalışmadı';
    if (result) {
      osmCell = result.osm.ok
        ? `${result.osm.count ?? '?'} (ada göre arama: ${result.osm.nameQuery ?? 'bilinmiyor'})`
        : `hata: ${result.osm.error}`;
      if (result.wikidata) {
        wdCell = result.wikidata.ok ? `${result.wikidata.count ?? '?'}` : `hata: ${result.wikidata.error}`;
      }
    }
    lines.push(`| ${cell(provinceLabel(plate, provinces))} | ${cell(osmCell)} | ${cell(wdCell)} |`);
  }
  const outcome = checkMapOutcome(plates, results);
  lines.push('');
  lines.push(
    `OSM: ${outcome.osmOk}/${plates.length} il başarılı. Wikidata: ${outcome.wikidataOk}/${plates.length} il başarılı.`,
  );
  lines.push('');
  lines.push(
    'Dosyalar: `data-raw/osm/<plaka>.json` ve `data-raw/wikidata/<plaka>.json`. Veri © OpenStreetMap katkıda bulunanlar, ODbL 1.0; Wikidata, CC0 1.0. Hata ayrıntısı adım günlüğünde.',
  );
  return `${lines.join('\n')}\n`;
}

/**
 * Bu çalışmada başarıyla çekilen ve diskte bulunan dosyalar (kaydedilecekler).
 * @param {object[]} results
 * @param {(path: string) => boolean} fileExists
 * @returns {string[]}
 */
export function successfulPaths(results, fileExists) {
  const paths = [];
  for (const result of results) {
    for (const step of [result.osm, result.wikidata]) {
      if (step?.ok && fileExists(step.path)) paths.push(step.path);
    }
  }
  return paths;
}

/**
 * Kayıt iletisi: en az bir dosyası başarıyla çekilen illerin ISO kodları. Tek ilde bugünküyle aynıdır.
 * @param {object[]} results
 * @returns {string}
 */
export function commitMessage(results) {
  const isos = results.filter((result) => result.osm?.ok || result.wikidata?.ok).map((result) => result.iso);
  return `Harita verisi: ${isos.join(', ')}`;
}

/**
 * İş sonucu: OSM'si başarısız (ya da hiç çalışmamış) il varsa hata (kırmızı); yalnız Wikidata
 * başarısızsa uyarı (sarı). Kural bugünkü tek il kuralının il başına uygulanmasıdır.
 * @param {number[]} plates
 * @param {object[]} results
 * @returns {{ errors: string[], warnings: string[], osmOk: number, wikidataOk: number }}
 */
export function checkMapOutcome(plates, results) {
  const byPlate = new Map(results.map((result) => [result.plate, result]));
  const errors = [];
  const warnings = [];
  let osmOk = 0;
  let wikidataOk = 0;
  for (const plate of plates) {
    const result = byPlate.get(plate);
    const iso = isoForPlate(plate);
    if (!result) {
      errors.push(`${iso}: il işlenmedi (iş yarıda kesilmiş olabilir)`);
      continue;
    }
    if (result.osm.ok) osmOk += 1;
    else errors.push(`${iso}: OSM verisi çekilemedi (${result.osm.error})`);
    // null: OSM adımı bitti, Wikidata sırasında kesildi; kırmızı kararı çekim adımının sonucundan gelir.
    if (!result.wikidata) warnings.push(`${iso}: Wikidata çekimi çalışmadı (iş yarıda kesilmiş olabilir)`);
    else if (result.wikidata.ok) wikidataOk += 1;
    else warnings.push(`${iso}: Wikidata verisi çekilemedi (${result.wikidata.error})`);
  }
  return { errors, warnings, osmOk, wikidataOk };
}
