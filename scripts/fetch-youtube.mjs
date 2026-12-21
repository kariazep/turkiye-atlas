// Seçili YouTube kanallarının, başlığında ya da açıklamasında ilin adı geçen videolarını
// resmî YouTube Data API v3 ile çeker; ekip açıklamaları okuyup yer ve mekân adlarını seçer.
// Uygulamaya paketlenmez ve depoya kaydedilmez (YouTube geliştirici politikası: en çok 30 gün saklama).
// GitHub Actions'taki "YouTube verisi çek" iş akışında çalışır; çıktı kısa ömürlü yapıt olarak saklanır.
// Tek il:  node scripts/fetch-youtube.mjs --plate 23 --channels data-raw/youtube/kanallar.json
//   --terms-file data-raw/youtube/23-terimler.txt --out out/youtube-23.json [--max-videos 3000] [--print-plan]
//   [--print-data]
// Çok il:  node scripts/fetch-youtube.mjs --plates 44,62,12 --channels data-raw/youtube/kanallar.json
//   [--terms-dir data-raw/youtube] --out-dir out/youtube [--summary-file <dosya>] [--max-videos 3000]
//   [--print-plan] [--print-data]
//   Kanalların yükleme listesi BİR KEZ çekilir; her video her ilin <plaka>-terimler.txt listesiyle ayrı süzülür.
//   Her il için <out-dir>/<plaka>.json yazılır (tek il çıktısıyla aynı biçim). Bir ilin terim dosyası yoksa
//   hiçbir API çağrısı yapılmadan hata verilir.
// API anahtarı yalnızca YOUTUBE_API_KEY ortam değişkeninden okunur; hiçbir yere yazılmaz.
// --print-plan: kanalları, terimleri ve yapılacak API çağrılarını yazdırır; anahtar istemez, ağa çıkmaz.
// --print-data: çıktı yazıldıktan sonra aynı veriyi iş günlüğüne kodlanmış blok olarak da yazar
//   (yapıt indirilemeyen yerde günlükten okumak için; çözmek için scripts/read-log-data.mjs). Çok ilde blok,
//   bütün illeri taşıyan birleşik veridir; read-log-data.mjs --out-dir ile il il ayrılır.
// Kota kullanımı (çağrı ve HTTP isteği sayısı) günlüğe yazılır.
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { parseTerms, redact, validateChannels } from './youtube/youtube.mjs';
import { ytGet } from './youtube/youtube-client.mjs';
import { encodeForLog } from './youtube/log-transfer.mjs';
import {
  FatalApiError,
  PAGE_SIZE,
  buildCombinedPayload,
  buildProvinceOutput,
  buildYoutubeSummary,
  scanChannels,
} from './youtube/batch.mjs';
import { parsePlateList, provinceName, youtubePaths } from './lib/plates.mjs';

const USER_AGENT = 'turkiye-atlasi-veri/0.1';
// Kotayı ve sunucuyu yormamak için iki istek arasında beklenir.
const BETWEEN_CALLS_MS = 100;
const DEFAULT_MAX_VIDEOS = 3000;
const PROVINCES_FILE = 'src/data/provinces.json';

function fail(message) {
  console.error(`Hata: ${message}`);
  process.exit(1);
}

let values;
try {
  ({ values } = parseArgs({
    options: {
      plate: { type: 'string' },
      plates: { type: 'string' },
      channels: { type: 'string' },
      'terms-file': { type: 'string' },
      'terms-dir': { type: 'string' },
      out: { type: 'string' },
      'out-dir': { type: 'string' },
      'summary-file': { type: 'string' },
      'max-videos': { type: 'string' },
      'print-plan': { type: 'boolean', default: false },
      'print-data': { type: 'boolean', default: false },
    },
  }));
} catch (error) {
  fail(error.message);
}

const multi = values.plates !== undefined;
if (multi && values.plate !== undefined) fail('--plate ile --plates birlikte verilemez');

// İller ve terim listeleri: tek ilde --terms-file, çok ilde --terms-dir altındaki <plaka>-terimler.txt.
let provinces;
if (multi) {
  if (values['terms-file'] !== undefined || values.out !== undefined) {
    fail('--plates ile --terms-file ve --out kullanılmaz; --terms-dir ve --out-dir verilmeli');
  }
  let plates;
  try {
    plates = parsePlateList(values.plates);
  } catch (error) {
    fail(`--plates: ${error.message}`);
  }
  if (!values['out-dir']) fail('--out-dir çıktı klasörü verilmeli');
  const termsDir = values['terms-dir'] ?? 'data-raw/youtube';
  provinces = plates.map((plate) => ({ plate, ...youtubePaths(plate, { termsDir, outDir: values['out-dir'] }) }));
  const missing = provinces.filter((province) => !existsSync(province.termsFile)).map((province) => province.termsFile);
  if (missing.length > 0) fail(`terim dosyası bulunamadı: ${missing.join(', ')}`);
} else {
  const plate = Number(values.plate);
  if (!Number.isInteger(plate) || plate < 1 || plate > 81) fail('--plate 1 ile 81 arasında bir sayı olmalı');
  if (!values['terms-file']) fail('--terms-file terim dosyası verilmeli');
  if (!existsSync(values['terms-file'])) fail(`--terms-file dosyası bulunamadı: ${values['terms-file']}`);
  if (!values.out) fail('--out çıktı dosyası yolu verilmeli');
  provinces = [{ plate, termsFile: values['terms-file'], out: values.out }];
}
if (!values.channels) fail('--channels kanal listesi dosyası verilmeli');
if (!existsSync(values.channels)) fail(`--channels dosyası bulunamadı: ${values.channels}`);
const maxVideos = values['max-videos'] === undefined ? DEFAULT_MAX_VIDEOS : Number(values['max-videos']);
if (!Number.isInteger(maxVideos) || maxVideos < 1) fail('--max-videos pozitif bir tam sayı olmalı');

let channels;
try {
  channels = validateChannels(JSON.parse(readFileSync(values.channels, 'utf8')));
} catch (error) {
  fail(`${values.channels}: ${error.message}`);
}

for (const province of provinces) {
  try {
    province.terms = parseTerms(readFileSync(province.termsFile, 'utf8'));
  } catch (error) {
    fail(`${province.termsFile}: ${error.message}`);
  }
}

if (values['print-plan']) {
  if (multi) {
    console.log(`Plakalar: ${provinces.map((province) => province.plate).join(', ')}`);
  } else {
    console.log(`Plaka: ${provinces[0].plate}`);
  }
  console.log(`Kanallar (${channels.length}):`);
  for (const channel of channels) console.log(`  - ${channel.name} (${channel.handle})`);
  for (const province of provinces) {
    const label = multi ? `Aranan sözcükler, plaka ${province.plate}` : 'Aranan sözcükler';
    console.log(`${label} (${province.terms.length}): ${province.terms.join(', ')}`);
  }
  console.log(`Her kanal için yapılacak API çağrıları${multi ? ' (il sayısından bağımsız; kanal bir kez taranır)' : ''}:`);
  console.log('  1. channels.list (forHandle ile; yükleme listesinin kimliği alınır)');
  console.log(
    `  2. playlistItems.list (sayfa başına ${PAGE_SIZE} video; sonraki sayfa kalmayana ya da ${maxVideos} videoya dek)`,
  );
  const maxPages = Math.ceil(maxVideos / PAGE_SIZE);
  console.log(
    `Kota üst sınırı: kanal başına en çok 1 + ${maxPages} çağrı, toplam en çok ${channels.length * (1 + maxPages)} birim (yeniden denemeler hariç; her çağrı 1 birim).`,
  );
  if (multi) {
    for (const province of provinces) console.log(`Çıktı: ${province.out}`);
  } else {
    console.log(`Çıktı: ${provinces[0].out}`);
  }
  console.log(
    `Günlüğe veri yazma (--print-data): ${values['print-data'] ? 'açık' : 'kapalı'}; açıkken veri iş günlüğüne kodlanmış blok olarak da yazılır`,
  );
  process.exit(0);
}

const apiKey = (process.env.YOUTUBE_API_KEY ?? '').trim();
if (apiKey === '') fail('YOUTUBE_API_KEY ortam değişkeni yok');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Kota sayımı: mantıksal çağrılar uç noktaya göre, gerçek HTTP istekleri (yeniden denemeler dahil) ayrı.
const apiCalls = { channels: 0, playlistItems: 0, requests: 0, units: 0 };
const countingFetch = (...args) => {
  apiCalls.requests += 1;
  return fetch(...args);
};

// İki API çağrısı arasında kısa bekleme; ilk çağrıdan önce beklenmez.
let callCount = 0;
async function call(path, params) {
  if (callCount > 0) await sleep(BETWEEN_CALLS_MS);
  callCount += 1;
  apiCalls[path] = (apiCalls[path] ?? 0) + 1;
  return ytGet({ path, params, apiKey, userAgent: USER_AGENT, fetchImpl: countingFetch, sleepImpl: sleep });
}

function logQuota() {
  // Her istek 1 birim sayılır (channels.list ve playlistItems.list); yeniden denemeler de sayılır.
  apiCalls.units = apiCalls.requests;
  console.log(
    `Kota: channels.list ${apiCalls.channels} çağrı, playlistItems.list ${apiCalls.playlistItems} çağrı; HTTP isteği ${apiCalls.requests} (yaklaşık ${apiCalls.units} birim; günlük sınır 10.000).`,
  );
}

let byPlate;
try {
  byPlate = await scanChannels({
    channels,
    provinces: provinces.map(({ plate, terms }) => ({ plate, terms })),
    call,
    maxVideos,
    cleanMessage: (text) => redact(text, apiKey),
  });
} catch (error) {
  logQuota();
  if (error instanceof FatalApiError) fail(error.message);
  fail(redact(error?.message ?? String(error), apiKey));
}
logQuota();

const fetchedOn = new Date().toISOString().slice(0, 10);
const outputs = provinces.map((province) =>
  buildProvinceOutput({
    plate: province.plate,
    terms: province.terms,
    channelResults: byPlate.get(province.plate),
    fetchedOn,
  }),
);

provinces.forEach((province, index) => {
  const output = outputs[index];
  mkdirSync(dirname(province.out), { recursive: true });
  writeFileSync(province.out, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  const prefix = multi ? `Plaka ${province.plate} — toplam` : 'Toplam';
  console.log(
    `${prefix}: ${output.totals.channels} kanal, taranan ${output.totals.scanned}, eşleşen ${output.totals.matched}, hatalı kanal ${output.totals.failedChannels} → ${province.out}`,
  );
});

let logPayload = outputs[0];
if (multi) {
  logPayload = buildCombinedPayload({ outputs, fetchedOn, apiCalls });
  if (values['summary-file']) {
    let provinceList = [];
    try {
      provinceList = JSON.parse(readFileSync(PROVINCES_FILE, 'utf8'));
    } catch {
      // İl adları yalnızca okunurluk için.
    }
    appendFileSync(values['summary-file'], buildYoutubeSummary(logPayload, (plate) => provinceName(provinceList, plate)));
  }
}

if (values['print-data']) {
  console.log('Bilgi: aşağıdaki blok, iş günlüğü üzerinden aktarım için çekilen verinin kodlanmış hâlidir (scripts/read-log-data.mjs ile çözülür).');
  for (const line of encodeForLog(logPayload)) console.log(line);
}

// Kanal hataları her ilde aynıdır.
if (outputs[0].totals.failedChannels === outputs[0].totals.channels) fail('kanalların hiçbiri taranamadı');
