// "Harita verisi çek" iş akışının sonuç dosyasını (scripts/fetch-map-data.mjs --results) okur ve
// istenen çıktıyı yazar. Ağa çıkmaz.
// Kullanım: node scripts/map-report.mjs <summary|paths|commit-message|check|complete> --plates 44,62 --results out/harita/sonuc.json
//   summary         Markdown özet tablosu (il, OSM öğe sayısı ya da hata, Wikidata öğe sayısı ya da hata)
//   paths           kaydedilecek dosyalar, satır başına bir yol (yalnız başarıyla çekilenler)
//   commit-message  kayıt iletisi
//   check           GitHub uyarı/hata satırları; OSM'si çekilemeyen ya da işlenmeyen il varsa çıkış kodu 1
//   complete        çekim bütün illeri işleyip bittiyse çıkış kodu 0, kesildiyse (ya da sonuç dosyası yoksa) 1
import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { buildMapSummary, checkMapOutcome, commitMessage, successfulPaths } from './lib/map-batch.mjs';
import { parsePlateList } from './lib/plates.mjs';

const MODES = new Set(['summary', 'paths', 'commit-message', 'check', 'complete']);
const PROVINCES_FILE = 'src/data/provinces.json';

function fail(message) {
  console.error(`Hata: ${message}`);
  process.exit(1);
}

let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      plates: { type: 'string' },
      results: { type: 'string' },
    },
  });
} catch (error) {
  fail(error.message);
}
const { values, positionals } = parsed;
const mode = positionals[0];
if (positionals.length !== 1 || !MODES.has(mode)) fail(`kip şunlardan biri olmalı: ${[...MODES].join(', ')}`);

let plates;
try {
  plates = parsePlateList(values.plates);
} catch (error) {
  fail(`--plates: ${error.message}`);
}
if (!values.results) fail('--results sonuç dosyası yolu verilmeli');

// Sonuç dosyası yoksa ya da bozuksa hiçbir il işlenmemiş sayılır (check kırmızı döner).
let results = [];
let complete = false;
if (existsSync(values.results)) {
  try {
    const data = JSON.parse(readFileSync(values.results, 'utf8'));
    if (Array.isArray(data?.results)) results = data.results;
    complete = data?.complete === true;
  } catch (error) {
    console.error(`Uyarı: sonuç dosyası okunamadı (${error.message}); hiçbir il işlenmemiş sayılır.`);
  }
} else {
  console.error(`Uyarı: sonuç dosyası yok: ${values.results}; hiçbir il işlenmemiş sayılır.`);
}

if (mode === 'complete') {
  process.exitCode = complete ? 0 : 1;
} else if (mode === 'summary') {
  let provinces = [];
  try {
    provinces = JSON.parse(readFileSync(PROVINCES_FILE, 'utf8'));
  } catch {
    // İl adları yalnızca okunurluk için; dosya okunamazsa plaka ve ISO kodu yeter.
  }
  process.stdout.write(buildMapSummary(plates, results, provinces));
} else if (mode === 'paths') {
  for (const path of successfulPaths(results, existsSync)) console.log(path);
} else if (mode === 'commit-message') {
  console.log(commitMessage(results));
} else {
  const outcome = checkMapOutcome(plates, results);
  for (const warning of outcome.warnings) console.log(`::warning title=Wikidata verisi eksik::${warning}`);
  for (const error of outcome.errors) console.log(`::error title=OSM verisi çekilemedi::${error}`);
  if (outcome.errors.length > 0) process.exit(1);
  console.log(`OSM verisi ${outcome.osmOk} ilin hepsinde başarıyla çekildi.`);
}
