// "Harita verisi çek" iş akışının ilçe kipinde sonuç dosyasını (scripts/fetch-districts.mjs --results) okur ve istenen
// çıktıyı yazar; scripts/map-report.mjs ile aynı kipler ve aynı girdiler. Ağa çıkmaz.
// Kullanım: node scripts/district-outcome.mjs <summary|paths|commit-message|check> --plates 23,34 --results out/harita/sonuc.json
//   check: GitHub uyarı/hata satırları; çizimi yazılamayan il varsa eksik plakaları listeler, çıkış kodu 1
import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  buildDistrictSummary,
  checkDistrictOutcome,
  districtCommitMessage,
  districtOutputPaths,
} from './lib/district-batch.mjs';
import { parsePlateList } from './lib/plates.mjs';

const MODES = new Set(['summary', 'paths', 'commit-message', 'check']);

function fail(message) {
  console.error(`Hata: ${message}`);
  process.exit(1);
}

let parsed;
try {
  parsed = parseArgs({ allowPositionals: true, options: { plates: { type: 'string' }, results: { type: 'string' } } });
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
try {
  const data = JSON.parse(readFileSync(values.results, 'utf8'));
  if (Array.isArray(data?.results)) results = data.results;
} catch (error) {
  console.error(`Uyarı: sonuç dosyası okunamadı (${error.message}); hiçbir il işlenmemiş sayılır.`);
}

if (mode === 'summary') {
  process.stdout.write(buildDistrictSummary(plates, results, JSON.parse(readFileSync('src/data/provinces.json', 'utf8'))));
} else if (mode === 'paths') {
  for (const path of districtOutputPaths(results, existsSync)) console.log(path);
} else if (mode === 'commit-message') {
  console.log(districtCommitMessage(results));
} else {
  const outcome = checkDistrictOutcome(plates, results);
  for (const warning of outcome.warnings) console.log(`::warning title=İlçe sınırı uyarısı::${warning}`);
  for (const error of outcome.errors) console.log(`::error title=İlçe sınırı yazılamadı::${error}`);
  if (outcome.missing.length > 0) {
    console.log(`Eksik iller; yalnızca bunları yeniden çalıştır: ${outcome.missing.join(',')}`);
    process.exit(1);
  }
  console.log(`İlçe sınırları ${outcome.ok} ilin hepsinde yazıldı.`);
}
