// Bir ilin adlı ilgi noktalarını OpenStreetMap'ten (Overpass API) çeker ve ham başvuru verisi olarak yazar.
// Uygulamaya paketlenmez. GitHub Actions'taki "Harita verisi çek" iş akışında çalışır.
// Kullanım: node scripts/fetch-osm.mjs --plate 23 --iso TR-23 --out data-raw/osm/23.json
//   [--names-file data-raw/osm/23-aranan.txt] [--print-query]
// İki ayrı istek gönderilir: etiket sorgusu (zorunlu) ve varsa ada göre arama sorgusu (başarısızlığı uyarıdır).
// Birleşik etiket sorgusu bütün sunucularda başarısız olursa etiket ifadeleri ayrı ayrı sorulup birleştirilir
// (büyük iller için); çıktıdaki "tagQueryMode" alanı hangi yolun kullanıldığını gösterir ("single" ya da "split").
// Ana Overpass sunucusu yoğun ya da hatalıysa her istek sıradaki herkese açık sunucuyla yeniden denenir;
// çıktıdaki "servers" alanı hangi sunucunun yanıt verdiğini gösterir.
// --print-query: sorguları yazdırır ve ağa çıkmadan çıkar.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { parseNameFragments } from './lib/osm-names.mjs';
import {
  NAME_QUERY_TIMEOUT_S,
  TAG_QUERY_TIMEOUT_S,
  buildNameQuery,
  buildTagPartQueries,
  buildTagQuery,
  mergeElements,
  runTagQueries,
} from './lib/osm-query.mjs';
import { runOverpassQuery } from './lib/overpass-client.mjs';

// Sırayla denenen Overpass sunucuları. İkincisi, OSM vikisindeki herkese açık sunucular
// listesinden alınan yedektir (anahtarsız, ücretsiz); ana sunucu yoğunken kullanılır.
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const USER_AGENT = 'turkiye-atlasi-veri/0.1';
// Herkese açık sunucuyu yormamak için iki istek arasında beklenir.
const BETWEEN_QUERIES_MS = 5_000;
const ATTRIBUTION = '© OpenStreetMap katkıda bulunanlar, ODbL 1.0';

// Çıktıda tutulan etiketler.
const KEPT_TAGS = [
  'name',
  'name:tr',
  'name:en',
  'alt_name',
  'old_name',
  'tourism',
  'historic',
  'natural',
  'amenity',
  'cuisine',
  'religion',
  'shop',
  'water',
  'waterway',
  'man_made',
  'landuse',
  'leisure',
  'building',
  'bridge',
  'highway',
  'railway',
  'place',
  'sport',
  'addr:street',
  'addr:suburb',
  'addr:district',
  'addr:city',
  'wikidata',
  'wikipedia',
];

function fail(message) {
  console.error(`Hata: ${message}`);
  process.exit(1);
}

const { values } = parseArgs({
  options: {
    plate: { type: 'string' },
    iso: { type: 'string' },
    out: { type: 'string' },
    'names-file': { type: 'string' },
    'print-query': { type: 'boolean', default: false },
  },
});

const plate = Number(values.plate);
if (!Number.isInteger(plate) || plate < 1 || plate > 81) fail('--plate 1 ile 81 arasında bir sayı olmalı');
if (!values.iso || !/^TR-\d{2}$/.test(values.iso)) fail('--iso "TR-23" biçiminde olmalı');
if (!values.out) fail('--out çıktı dosyası yolu verilmeli');
const iso = values.iso;
const out = values.out;

// İsteğe bağlı ada göre arama listesi: her satır bir düzenli ifade parçası.
let nameFragments = [];
const namesFile = values['names-file'];
if (namesFile !== undefined) {
  if (!existsSync(namesFile)) fail(`--names-file dosyası bulunamadı: ${namesFile}`);
  try {
    nameFragments = parseNameFragments(readFileSync(namesFile, 'utf8'));
  } catch (error) {
    fail(`${namesFile}: ${error.message}`);
  }
}

const tagQuery = buildTagQuery(iso);
const nameQuery = buildNameQuery(iso, nameFragments);

if (values['print-query']) {
  console.log('// etiket sorgusu');
  console.log(tagQuery);
  console.log('// etiket sorgusu parçaları (yalnızca birleşik sorgu başarısız olursa)');
  for (const partQuery of buildTagPartQueries(iso)) console.log(partQuery);
  if (nameQuery) {
    console.log('// ad sorgusu');
    console.log(nameQuery);
  }
  process.exit(0);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Tek bir Overpass sorgusu (sunucu yedeğiyle); başarısızlıkta Error fırlatır, ölümcül olup olmadığına çağıran karar verir.
function runQuery(query, timeoutS) {
  return runOverpassQuery({ query, timeoutS, endpoints: ENDPOINTS, userAgent: USER_AGENT, sleepImpl: sleep });
}

const hostOf = (endpoint) => new URL(endpoint).host;

const collator = new Intl.Collator('tr-TR', { sensitivity: 'base' });

// 1. istek: etiket sorgusu (gerekirse ifade ifade). Başarısızlığı ölümcüldür; eksik veriyle dosya yazılmaz.
let tagElements;
let tagMode;
let tagServer;
try {
  const result = await runTagQueries({
    iso,
    runQuery: (query) => runQuery(query, TAG_QUERY_TIMEOUT_S),
    sleep,
    betweenMs: BETWEEN_QUERIES_MS,
    log: console.log,
  });
  tagElements = result.elements;
  tagMode = result.mode;
  tagServer = result.servers;
} catch (error) {
  fail(`etiket sorgusu başarısız: ${error.message}`);
}
console.log(`Etiket sorgusu: ${tagElements.length} ham öğe (${tagMode === 'split' ? 'bölünmüş, ' : ''}${tagServer}).`);

// 2. istek: ad sorgusu. Başarısızlığı yalnızca uyarıdır; etiket sonuçlarıyla devam edilir.
let nameStatus = 'skipped';
let nameElements = [];
let nameServer = null;
if (nameQuery) {
  await sleep(BETWEEN_QUERIES_MS);
  try {
    const nameResult = await runQuery(nameQuery, NAME_QUERY_TIMEOUT_S);
    nameElements = nameResult.data.elements;
    nameServer = hostOf(nameResult.endpoint);
    nameStatus = 'ok';
    console.log(`Ad sorgusu: ${nameElements.length} ham öğe (${nameServer}).`);
  } catch (error) {
    nameStatus = 'failed';
    console.log(`Uyarı: ad sorgusu başarısız: ${error.message}`);
  }
} else {
  console.log('Ad sorgusu atlandı (ada göre arama listesi yok ya da boş).');
}

const rawElements = mergeElements(tagElements, nameElements);

let skipped = 0;
const elements = [];
for (const element of rawElements) {
  const tags = element.tags ?? {};
  // Yollar ve ilişkiler için merkez koordinatı kullanılır.
  const lat = element.lat ?? element.center?.lat;
  const lon = element.lon ?? element.center?.lon;
  if (typeof tags.name !== 'string' || typeof lat !== 'number' || typeof lon !== 'number') {
    skipped += 1;
    continue;
  }
  const kept = {};
  for (const key of KEPT_TAGS) {
    if (tags[key] !== undefined) kept[key] = tags[key];
  }
  elements.push({ osm: `${element.type}/${element.id}`, name: tags.name, lat, lon, tags: kept });
}

if (elements.length === 0) fail(`${iso} için hiç öğe bulunamadı`);

// Türkçe alfabe sırası; aynı adlarda OSM kimliğiyle sabit sıra.
elements.sort((a, b) => collator.compare(a.name, b.name) || a.osm.localeCompare(b.osm));

const output = {
  attribution: ATTRIBUTION,
  fetchedOn: new Date().toISOString().slice(0, 10),
  iso,
  tagQuery: 'ok',
  // Etiket sorgusu tek istekte mi ("single"), ifade ifade mi ("split") yanıtlandı.
  tagQueryMode: tagMode,
  nameQuery: nameStatus,
  // Yanıt veren sunucuların adları (bölünmüş etiket sorgusunda virgülle birleştirilmiş); ad sorgusu atlandı ya da başarısızsa null.
  servers: { tag: tagServer, name: nameServer },
  count: elements.length,
  elements,
};

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(`${iso}: ${elements.length} öğe yazıldı → ${out}${skipped ? ` (${skipped} öğe ad ya da koordinat olmadığı için atlandı)` : ''}`);
