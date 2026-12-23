// İllerin ilçe sınırlarını OpenStreetMap'ten (Overpass API) çeker, sadeleştirir ve her il için iki dosya yazar:
// src/data/districts/<plaka>.json (uygulamadaki çizim) ve data-raw/ilce/<plaka>.json (köken kaydı; paketlenmez).
// Ham geometri hiçbir yere yazılmaz. GitHub Actions'taki "Harita verisi çek" iş akışının ilçe kipinde çalışır.
// Bir ilin hatası ötekileri durdurmaz ve hata kodu döndürmez; kırmızı kararını scripts/district-outcome.mjs check verir.
// Kullanım: node scripts/fetch-districts.mjs --plates 23,34 --results out/harita/sonuc.json [--between-ms 30000]
//   [--raw-dir klasör]   ağa çıkmaz; her ilin ham Overpass yanıtını <klasör>/<plaka>.json dosyasından okur
//   [--print-query]      sorguları yazdırır ve çıkar
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { buildDistrictSummary, runDistrictBatch } from './lib/district-batch.mjs';
import { DISTRICT_QUERY_TIMEOUT_S, buildDistrictQuery } from './lib/district-query.mjs';
import { BETWEEN_PROVINCES_MS } from './lib/map-batch.mjs';
import { ENDPOINTS, USER_AGENT, runOverpassQuery } from './lib/overpass-client.mjs';
import { parsePlateList } from './lib/plates.mjs';

function fail(message) {
  console.error(`Hata: ${message}`);
  process.exit(1);
}

let values;
try {
  ({ values } = parseArgs({
    options: {
      plates: { type: 'string' },
      results: { type: 'string' },
      'between-ms': { type: 'string' },
      'raw-dir': { type: 'string' },
      'print-query': { type: 'boolean', default: false },
    },
  }));
} catch (error) {
  fail(error.message);
}

let plates;
try {
  plates = parsePlateList(values.plates);
} catch (error) {
  fail(`--plates: ${error.message}`);
}
if (values['print-query']) {
  for (const plate of plates) console.log(buildDistrictQuery(plate));
  process.exit(0);
}
if (!values.results) fail('--results sonuç dosyası yolu verilmeli');
const rawDir = values['raw-dir'];
const betweenMs = values['between-ms'] === undefined ? BETWEEN_PROVINCES_MS : Number(values['between-ms']);
if (!Number.isInteger(betweenMs) || betweenMs < 0) fail('--between-ms sıfır ya da pozitif bir tam sayı olmalı');

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

function writeText(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, 'utf8');
}

const writeResults = (results) => writeText(values.results, `${JSON.stringify({ plates, results }, null, 2)}\n`);

async function fetchRaw(plate) {
  if (rawDir !== undefined) return { data: readJson(join(rawDir, `${plate}.json`)), server: 'yerel dosya' };
  const { data, endpoint } = await runOverpassQuery({
    query: buildDistrictQuery(plate),
    timeoutS: DISTRICT_QUERY_TIMEOUT_S,
    endpoints: ENDPOINTS,
    userAgent: USER_AGENT,
  });
  return { data, server: new URL(endpoint).host };
}

// Hiçbir il işlenmeden kesilirse de sonuç dosyası bulunsun.
writeResults([]);
const results = await runDistrictBatch({
  plates,
  projection: readJson('src/data/turkey-map.json').projection,
  fetchRaw,
  writeText,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  betweenMs,
  onResult: writeResults,
});
// İş özeti sayfası günlükten okunamadığı için sayılar ve eksik iller burada da yazılır.
console.log(buildDistrictSummary(plates, results, readJson('src/data/provinces.json')));
