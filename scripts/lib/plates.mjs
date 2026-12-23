// Plaka listesi girdisinin (ör. "44,62,12") saf ayrıştırıcısı ve il başına dosya yolları.
// "Harita verisi çek" ve "YouTube verisi çek" iş akışlarının betikleri kullanır; ağa çıkmaz.

// İş akışındaki bash denetimiyle aynı biçim: virgülle ayrılmış bir ya da iki haneli sayılar, boşluksuz.
export const PLATE_LIST_PATTERN = /^[0-9]{1,2}(,[0-9]{1,2})*$/;
export const MIN_PLATE = 1;
export const MAX_PLATE = 81;

/**
 * Plaka listesini ayrıştırır ve denetler. Biçim dışı, 1..81 dışı ya da tekrarlanan plakada Error fırlatır.
 * Baştaki sıfır atılır ("04" → 4); sıra korunur.
 * @param {string} text
 * @returns {number[]}
 */
export function parsePlateList(text) {
  if (typeof text !== 'string' || !PLATE_LIST_PATTERN.test(text)) {
    throw new Error(`plaka listesi "44,62,12" biçiminde olmalı (virgülle ayrılmış, boşluksuz): ${String(text)}`);
  }
  const plates = [];
  for (const part of text.split(',')) {
    const plate = Number(part);
    if (plate < MIN_PLATE || plate > MAX_PLATE) {
      throw new Error(`plaka ${MIN_PLATE} ile ${MAX_PLATE} arasında olmalı: ${part}`);
    }
    if (plates.includes(plate)) throw new Error(`plaka listede iki kez var: ${plate}`);
    plates.push(plate);
  }
  return plates;
}

/**
 * Plakadan ISO 3166-2 kodu: "TR-" ve iki haneli plaka (4 → TR-04).
 * @param {number} plate
 * @returns {string}
 */
export function isoForPlate(plate) {
  if (!Number.isInteger(plate) || plate < MIN_PLATE || plate > MAX_PLATE) {
    throw new Error(`plaka ${MIN_PLATE} ile ${MAX_PLATE} arasında bir tam sayı olmalı: ${String(plate)}`);
  }
  return `TR-${String(plate).padStart(2, '0')}`;
}

/**
 * Harita verisi için il başına dosya yolları (depo köküne göre). Dosya adında plaka baştaki sıfırsız yazılır.
 * @param {number} plate
 * @returns {{ osmOut: string, namesFile: string, wikidataOut: string }}
 */
export function mapPaths(plate) {
  isoForPlate(plate);
  return {
    osmOut: `data-raw/osm/${plate}.json`,
    namesFile: `data-raw/osm/${plate}-aranan.txt`,
    wikidataOut: `data-raw/wikidata/${plate}.json`,
  };
}

/**
 * İlçe çizimi için il başına dosya yolları: uygulamaya giren çizim ve paketlenmeyen köken kaydı.
 * @param {number} plate
 * @returns {{ mapOut: string, originOut: string }}
 */
export function districtPaths(plate) {
  isoForPlate(plate);
  return { mapOut: `src/data/districts/${plate}.json`, originOut: `data-raw/ilce/${plate}.json` };
}

/**
 * YouTube verisi için il başına dosya yolları: terim listesi ve çok illi çalışmadaki çıktı dosyası.
 * @param {number} plate
 * @param {{ termsDir?: string, outDir?: string }} [options]
 * @returns {{ termsFile: string, out: string }}
 */
export function youtubePaths(plate, { termsDir = 'data-raw/youtube', outDir = 'out/youtube' } = {}) {
  isoForPlate(plate);
  return {
    termsFile: `${termsDir.replace(/\/+$/, '')}/${plate}-terimler.txt`,
    out: `${outDir.replace(/\/+$/, '')}/${plate}.json`,
  };
}

/**
 * provinces.json listesinden plakaya göre il adı; bulunamazsa null.
 * @param {Array<{ plate: number, name: string }>} provinces
 * @param {number} plate
 * @returns {string | null}
 */
export function provinceName(provinces, plate) {
  if (!Array.isArray(provinces)) return null;
  const entry = provinces.find((item) => item && item.plate === plate);
  return entry && typeof entry.name === 'string' ? entry.name : null;
}
