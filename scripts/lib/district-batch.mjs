// "Harita verisi çek" iş akışının ilçe kipi: illeri sırayla çeker ve işler (biri başarısız olsa da ötekiler sürer),
// özet tablo, kaydedilecek dosyalar, kayıt iletisi ve iş sonucunu üretir. Ağ, bekleme ve dosya yazma dışarıdan verilir.
import { expectedDistricts } from './district-counts.mjs';
import { SIMPLIFY_TOLERANCE, buildDistrictMap, serializeDistrictMap } from './district-geometry.mjs';
import { BETWEEN_PROVINCES_MS } from './map-batch.mjs';
import { districtPaths, isoForPlate, provinceName } from './plates.mjs';

// Boyut bütçesi (bayt). Aşım işi durdurmaz; çizim eşiğini büyütme kararı bu sayılarla verilir. 81 ilin toplamı 0,25 birimlik
// eşikle 1,21 MB tuttu; sınır, eşik büyütülmeden sonraki yenilemelere de pay kalsın diye 1,3 MB'dır. Depodaki dosyaları
// district-files.test.mjs sınar.
export const MAX_FILE_BYTES = 60 * 1024;
export const MAX_TOTAL_BYTES = Math.round(1.3 * 1024 * 1024);
// Yalnızca boyutu ölçülen daha kaba eşik: bütçe yine de aşılırsa yeni bir çekim yapmadan yetip yetmeyeceği görülür.
export const TRIAL_TOLERANCES = [0.3];

const byteLength = (text) => Buffer.byteLength(text, 'utf8');
export const kilobytes = (bytes) => `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;

/**
 * İlleri sırayla işler. Bir ilin çizimi ancak bütünüyle kurulur ve ilçe sayısı tutarsa iki dosyası da yazılır; hata nedeni sonuçta ve günlükte
 * kalır. Her ilden sonra onResult çağrılır (iş yarıda kesilse de işlenen iller kaybolmasın).
 * @param {{
 *   plates: number[],
 *   projection: object,
 *   fetchRaw: (plate: number) => Promise<{ data: object, server: string, queryMode?: string }>,
 *   writeText: (path: string, text: string) => void,
 *   sleep: (ms: number) => Promise<void>,
 *   betweenMs?: number,
 *   log?: (line: string) => void,
 *   onResult?: (results: object[]) => void,
 * }} options
 * @returns {Promise<object[]>}
 */
export async function runDistrictBatch({
  plates,
  projection,
  fetchRaw,
  writeText,
  sleep,
  betweenMs = BETWEEN_PROVINCES_MS,
  log = console.log,
  onResult = () => {},
}) {
  const results = [];
  for (const [index, plate] of plates.entries()) {
    const iso = isoForPlate(plate);
    if (index > 0 && betweenMs > 0) {
      log(`Overpass sunucusunu yormamak için ${betweenMs / 1000} sn bekleniyor.`);
      await sleep(betweenMs);
    }
    log(`── ${iso} (plaka ${plate}) ──`);
    try {
      const { data, server, queryMode } = await fetchRaw(plate);
      const { map, origin } = buildDistrictMap({ plate, data, projection });
      // Eksik ilçe çizimde boşluk bırakmayabilir (il sınırındaysa); sayı tutmuyorsa il yazılmaz.
      const expected = expectedDistricts(plate);
      if (map.districts.length !== expected) {
        const names = map.districts.map((district) => district.name).join(', ');
        throw new Error([`ilçe sayısı ${map.districts.length}, beklenen ${expected}; gelenler: ${names}`, ...origin.warnings].join('; '));
      }
      const text = serializeDistrictMap(map);
      const bytes = byteLength(text);
      const sizes = { [SIMPLIFY_TOLERANCE]: bytes };
      for (const tolerance of TRIAL_TOLERANCES) {
        sizes[tolerance] = byteLength(serializeDistrictMap(buildDistrictMap({ plate, data, projection, tolerance }).map));
      }
      const { warnings } = origin;
      if (bytes > MAX_FILE_BYTES) warnings.push(`dosya ${kilobytes(bytes)}; il başına sınır ${kilobytes(MAX_FILE_BYTES)}`);
      const { mapOut, originOut } = districtPaths(plate);
      writeText(mapOut, text);
      writeText(originOut, `${JSON.stringify({ ...origin, server, queryMode, bytes }, null, 2)}\n`);
      log(
        `${iso}: ${map.districts.length} ilçe, ${kilobytes(bytes)} (${server}${queryMode ? `, "${queryMode}" sorgusu` : ''}); ayıklanan komşu ilçe ${origin.excludedNeighbors.length}; ` +
          `eşiğe göre boyut ${Object.entries(sizes).map(([key, size]) => `${key} → ${kilobytes(size)}`).join(', ')}.`,
      );
      log(`${iso} ilçeleri: ${map.districts.map((district) => district.name).join(', ')}`);
      for (const warning of warnings) log(`Uyarı (${iso}): ${warning}`);
      results.push({ plate, iso, ok: true, districts: map.districts.length, bytes, sizes, warnings, paths: [mapOut, originOut] });
    } catch (error) {
      const reason = error?.message ?? String(error);
      log(`Hata (${iso}): ${reason}`);
      results.push({ plate, iso, ok: false, error: reason });
    }
    onResult(results);
  }
  return results;
}

// Markdown tablo hücresi: dikey çizgi ve satır sonu tabloyu bozmasın.
const cell = (text) => String(text).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');

/**
 * İş sonucu: işlenen iller, hata satırları ve yeniden çalıştırılacak plakalar.
 * @param {number[]} plates
 * @param {object[]} results
 */
export function checkDistrictOutcome(plates, results) {
  const byPlate = new Map(results.map((result) => [result.plate, result]));
  const errors = [];
  const warnings = [];
  const missing = [];
  for (const plate of plates) {
    const iso = isoForPlate(plate);
    const result = byPlate.get(plate);
    if (result?.ok) {
      warnings.push(...result.warnings.map((warning) => `${iso}: ${warning}`));
      continue;
    }
    missing.push(plate);
    errors.push(`${iso}: ${result ? result.error : 'il işlenmedi (iş yarıda kesilmiş olabilir)'}`);
  }
  return { ok: plates.length - missing.length, errors, warnings, missing };
}

/** Markdown özet: il başına ilçe sayısı ve boyut ya da hata; sonda toplamlar ve eksik iller. */
export function buildDistrictSummary(plates, results, provinces = []) {
  const byPlate = new Map(results.map((result) => [result.plate, result]));
  const lines = ['## İlçe sınırları', '', '| İl | İlçe | Boyut | Uyarı ya da hata |', '|---|---|---|---|'];
  for (const plate of plates) {
    const result = byPlate.get(plate);
    const name = provinceName(provinces, plate);
    const label = `${plate}${name ? ` ${name}` : ''}`;
    if (!result) lines.push(`| ${label} | – | – | çalışmadı |`);
    else if (!result.ok) lines.push(`| ${label} | – | – | hata: ${cell(result.error)} |`);
    else lines.push(`| ${label} | ${result.districts} | ${kilobytes(result.bytes)} | ${cell(result.warnings.join('; ') || '–')} |`);
  }
  const done = results.filter((result) => result.ok);
  const outcome = checkDistrictOutcome(plates, results);
  lines.push('', `${outcome.ok}/${plates.length} il başarılı.`);
  if (done.length > 0) {
    const totals = Object.keys(done[0].sizes).map((tolerance) => {
      const total = done.reduce((value, result) => value + result.sizes[tolerance], 0);
      return `${tolerance} birimde ${kilobytes(total)}`;
    });
    lines.push('', `Bu çalışmadaki dosyaların toplam boyutu, sadeleştirme eşiğine göre: ${totals.join(', ')} (81 il için sınır ${kilobytes(MAX_TOTAL_BYTES)}).`);
  }
  if (outcome.missing.length > 0) lines.push('', `Eksik iller (yalnızca bunları yeniden çalıştır): \`${outcome.missing.join(',')}\``);
  lines.push('', 'Dosyalar: `src/data/districts/<plaka>.json` ve `data-raw/ilce/<plaka>.json`. Veri © OpenStreetMap katkıda bulunanlar, ODbL 1.0.');
  return `${lines.join('\n')}\n`;
}

/** Bu çalışmada başarıyla yazılan ve diskte bulunan dosyalar. */
export function districtOutputPaths(results, fileExists) {
  return results.filter((result) => result.ok).flatMap((result) => result.paths.filter(fileExists));
}

export function districtCommitMessage(results) {
  return `İlçe sınırları: ${results.filter((result) => result.ok).map((result) => result.iso).join(', ')} [skip ci]`;
}
