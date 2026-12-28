// Birden çok ilin harita verisini sırayla çeker: her il için scripts/fetch-osm.mjs ve scripts/fetch-wikidata.mjs
// ayrı alt süreç olarak çalışır; çıktılar data-raw/osm/<plaka>.json ve data-raw/wikidata/<plaka>.json olur.
// Bir ilin bir adımı başarısız olsa da öteki adım ve sonraki iller sürer; iller arasında Overpass sunucusunu
// yormamak için beklenir. Sonuçlar her adımdan sonra --results dosyasına yazılır (iş yarıda kesilse de kalır).
// Bütün iller işlenince dosyaya "complete": true yazılır (il hatası olsa da); işaret yoksa çekim kesilmiştir.
// Bu betik adım başarısızlığında hata kodu döndürmez; kırmızı/sarı kararını scripts/map-report.mjs check verir.
// Uygulamaya paketlenmez. GitHub Actions'taki "Harita verisi çek" iş akışında çalışır.
// Kullanım: node scripts/fetch-map-data.mjs --plates 44,62,12 --results out/harita/sonuc.json [--between-ms 30000]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { BETWEEN_PROVINCES_MS, runMapBatch } from './lib/map-batch.mjs';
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
if (!values.results) fail('--results sonuç dosyası yolu verilmeli');
const betweenMs = values['between-ms'] === undefined ? BETWEEN_PROVINCES_MS : Number(values['between-ms']);
if (!Number.isInteger(betweenMs) || betweenMs < 0) fail('--between-ms sıfır ya da pozitif bir tam sayı olmalı');
const resultsFile = values.results;

// Alt süreç: standart çıktı doğrudan günlüğe gider; hata çıktısı hem günlüğe yazılır hem özet için tutulur.
function runStep({ script, args }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, ...args], { stdio: ['ignore', 'inherit', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
      stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => resolve({ code: null, stderr: `Hata: alt süreç başlatılamadı (${error.message})` }));
    child.on('close', (code) => resolve({ code, stderr }));
  });
}

function writeResults(results, complete = false) {
  mkdirSync(dirname(resultsFile), { recursive: true });
  // Geçici adla yazılıp adı değişir: yazım sırasında kesilirse önceki sonuç dosyası sağlam kalır.
  const temporary = `${resultsFile}.tmp`;
  writeFileSync(temporary, `${JSON.stringify({ plates, results, complete }, null, 2)}\n`, 'utf8');
  renameSync(temporary, resultsFile);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Hiçbir il işlenmeden kesilirse de sonuç dosyası bulunsun.
writeResults([]);
const results = await runMapBatch({
  plates,
  runStep,
  readJson: (path) => JSON.parse(readFileSync(path, 'utf8')),
  fileExists: existsSync,
  sleep,
  betweenMs,
  // onResult'a ikinci bir argüman geçse de bitiş işareti erken yazılmasın.
  onResult: (partial) => writeResults(partial),
});
writeResults(results, true);

const osmFailed = results.filter((result) => !result.osm.ok).length;
const wdFailed = results.filter((result) => !result.wikidata.ok).length;
console.log(
  `Bitti: ${results.length} il; OSM hatası ${osmFailed}, Wikidata hatası ${wdFailed}. Sonuçlar: ${resultsFile}`,
);
