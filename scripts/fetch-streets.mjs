// Adresteki sokakların çizgilerini (Overpass) ve hesaplanan noktaların mahallesini (Nominatim) çeker. Kullanım:
//   npm run fetch:streets [-- --plates 6,35] [-- --force]        yol çekimi, il başına tek sorgu
//   npm run fetch:streets -- --reverse [--sinama] [--plates …]   ters arama
//   -- --sokak-dizini <yol>                                      varsayılan data-raw/sokak
// Atlasa yazmaz; yalnız sokak klasörüne yazar.
//
// Nominatim koşulları (https://operations.osmfoundation.org/policies/nominatim/): istekler arası en az 1,5 saniye,
// tek iş parçacığı, tanıtıcı istemci adı, her nokta bir kez (yanıt önbelleğe yazılır, önbellekteki nokta yeniden
// sorulmaz) ve 200 dışı ilk yanıtta durulur. İsteklerde yalnız koordinat gider.
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { readInput } from './find-osm.ts';
import { logText } from './lib/log-text.ts';
import { ENDPOINTS, USER_AGENT, runOverpassQuery } from './lib/overpass-client.mjs';
import { isoForPlate, parsePlateList } from './lib/plates.mjs';
import {
  ATTRIBUTION,
  createAssessor,
  readReverseCache,
  readStreetFile,
  streetDir,
  streetFilePath,
  writeReverseCache,
  writeStreetFile,
} from './lib/street-files.ts';
import {
  EXCLUDED_HIGHWAYS,
  allStreets,
  meters,
  reversePoint,
  sameAskedPoint,
  sameStreet,
  selectStreetRecords,
  streetKey,
  uniqueStreets,
  wayStreets,
} from './lib/street-locate.ts';

const USAGE =
  'Kullanım: npm run fetch:streets [-- --plates 6,35] [-- --force] [-- --reverse [--sinama]] [-- --sokak-dizini <yol>]';
const TIMEOUT_S = 180;
// Ölçümde 5 saniyelik aralık kota uyarısına yol açtı; 90 saniye hatasız çalıştı.
const BETWEEN_PROVINCES_MS = 90_000;
const RETRY_WAITS_MS = [90_000, 90_000];
const REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';
const BETWEEN_REVERSE_MS = 1_500;
const REVERSE_TIMEOUT_MS = 60_000;
// Bundan yakın iki nokta aynı noktadır (beş haneye yuvarlama en çok 0,7 m kaydırır).
const SAME_POINT_M = 1;
// Sokak dosyalarının toplamı bunu aşarsa sahibine sorulur.
const SIZE_LIMIT_BYTES = 5_000_000;

const realSleep = (ms) => new Promise((done) => setTimeout(done, ms));
const today = () => new Date().toISOString().slice(0, 10);

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Kökün Overpass süzgeci. Kökler katlanmış biçimdedir: sözcük arasında nokta, tire ve boşluk olabilir; a, c, g, i, o,
// s, u harflerinin Türkçe karşılığı da geçmelidir. Yalnız rakam olan kök başka bir sayının parçası olamaz.
export function rootPattern(root) {
  if (/^\d+$/.test(root)) return `(^|[^0-9])${root}([^0-9]|$)`;
  return root
    .split(' ')
    .map((word) => escapeRegex(word).replace(/[acgiosu]/g, '.{1,2}'))
    .join('.{1,3}');
}

export function buildQuery(iso, roots) {
  const pattern = roots.map(rootPattern).join('|').replaceAll('\\', '\\\\').replaceAll('"', '\\"');
  const lines = ['name', 'alt_name', 'old_name'].map((tag) => `  way["highway"]["${tag}"~"${pattern}",i](area.il);`);
  return [`[out:json][timeout:${TIMEOUT_S}];`, `area["ISO3166-2"="${iso}"]->.il;`, '(', ...lines, ');', 'out tags geom;'].join('\n');
}

// Yanıttan yalnız sorulan bir sokakla kök ve aile olarak eşleşen yollar tutulur; yalnız kökü tutanlar sayılır.
function streetFile(elements, asked) {
  const roads = elements
    .filter((element) => element.type === 'way' && element.geometry && !EXCLUDED_HIGHWAYS.has(element.tags?.highway))
    .map((element) => ({ element, streets: wayStreets(element.tags ?? {}) }));
  const matches = ({ streets }, street) => streets.some((named) => sameStreet(named, street));
  return {
    attribution: ATTRIBUTION,
    fetchedOn: today(),
    roots: asked.map((street) => ({
      ...street,
      rootOnly: roads.filter((road) => !matches(road, street) && road.streets.some(({ root }) => root === street.root)).length,
    })),
    ways: roads
      .filter((road) => asked.some((street) => matches(road, street)))
      .sort((a, b) => a.element.id - b.element.id)
      .map(({ element: { id, tags, geometry } }) => ({
        id: `way/${id}`,
        highway: tags.highway,
        name: tags.name,
        alt_name: tags.alt_name,
        old_name: tags.old_name,
        points: geometry.filter(Boolean).map(({ lat, lon }) => [lat, lon]),
      })),
  };
}

const compareStreets = (a, b) => (streetKey(a) < streetKey(b) ? -1 : 1);

async function fetchWays({ dir, records, selected, force, fetchImpl, sleepImpl, log }) {
  const all = [...records.candidates, ...records.approx, ...records.sinama];
  const plates = [...new Set(all.map((record) => record.plate))].filter(selected).sort((a, b) => a - b);
  let queried = 0;
  for (const plate of plates) {
    const asked = uniqueStreets(all.filter((record) => record.plate === plate).flatMap(({ address }) => allStreets(address))).sort(
      compareStreets,
    );
    if (asked.length === 0) continue;
    const stored = new Set(readStreetFile(dir, plate)?.roots.map(streetKey));
    if (!force && asked.every((street) => stored.has(streetKey(street)))) {
      log(`${plate}: sokakların hepsi dosyada; atlandı.`);
      continue;
    }
    if (queried > 0) await sleepImpl(BETWEEN_PROVINCES_MS);
    queried += 1;
    const { data, endpoint } = await runOverpassQuery({
      query: buildQuery(isoForPlate(plate), [...new Set(asked.map(({ root }) => root))]),
      timeoutS: TIMEOUT_S,
      endpoints: ENDPOINTS.slice(0, 2),
      userAgent: USER_AGENT,
      fetchImpl,
      sleepImpl,
      retryWaitsMs: RETRY_WAITS_MS,
      log,
    });
    if (data.elements.length === 0) {
      // Sunucu il alanını bulamayınca da boş yanıt döner; dolu dosya bununla silinmez.
      const kept = (readStreetFile(dir, plate)?.ways.length ?? 0) > 0;
      const outcome = kept ? 'dolu dosya korundu, yanıt yazılmadı' : 'boş yanıt yazılıyor, sonucu denetleyin';
      log(`${plate}: 0 yol geldi; ${outcome} (${new URL(endpoint).host}).`);
      if (kept) continue;
    }
    const file = streetFile(data.elements, asked);
    writeStreetFile(dir, plate, file);
    log(`${plate}: ${asked.length} sokak soruldu, ${data.elements.length} yol geldi, ${file.ways.length} yol yazıldı (${new URL(endpoint).host}).`);
  }

  const size = Array.from({ length: 81 }, (_, index) => streetFilePath(dir, index + 1))
    .filter((path) => existsSync(path))
    .reduce((sum, path) => sum + statSync(path).size, 0);
  log(`Sorgulanan il: ${queried}. Sokak dosyalarının toplamı: ${size} bayt.`);
  if (size > SIZE_LIMIT_BYTES) log('Uyarı: toplam boyut 5 MB sınırını aştı; devam etmeden sahibine sorun.');
}

// Bir noktanın mahallesini sorar. 200 dışı ya da beklenmeyen her yanıt hatadır: komut durur.
async function askAddress({ lat, lon }, fetchImpl) {
  const url = new URL(REVERSE_URL);
  url.search = new URLSearchParams({
    format: 'jsonv2',
    lat: String(lat),
    lon: String(lon),
    zoom: '18',
    addressdetails: '1',
    'accept-language': 'tr',
  });
  const response = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(REVERSE_TIMEOUT_MS) });
  if (response.status !== 200) throw new Error(`Nominatim: HTTP ${response.status}; duruldu`);
  const body = JSON.parse(await response.text());
  if (body?.address && typeof body.address === 'object') return body.address;
  // Noktada adres bulunamadı: yanıt budur, yeniden sorulmaz.
  if (body?.error === 'Unable to geocode') return {};
  throw new Error('Nominatim: yanıtta "address" yok; duruldu');
}

async function fetchReverse({ dir, records, selected, sinama, input, fetchImpl, sleepImpl, log }) {
  const cache = readReverseCache(dir);
  const assess = createAssessor(dir, cache, input.provinces, input.districtStatus);
  const wanted = [...records.candidates, ...records.approx, ...(sinama ? records.sinama : [])].filter((record) => selected(record.plate));
  let asked = 0;
  let moved = 0;
  let copied = 0;
  let valid = 0;
  try {
    for (const record of wanted) {
      const point = reversePoint(assess(record));
      if (!point) continue;
      const cached = cache.records[record.id];
      if (cached && sameAskedPoint(point, cached)) {
        valid += 1;
        continue;
      }
      // Aynı nokta başka bir kayıt için sorulduysa yanıtı kullanılır.
      const twin = Object.values(cache.records).find((entry) => meters(point, entry) < SAME_POINT_M);
      if (twin) {
        copied += 1;
        cache.records[record.id] = { ...twin };
      } else {
        if (asked > 0) await sleepImpl(BETWEEN_REVERSE_MS);
        asked += 1;
        if (cached) moved += 1;
        const address = await askAddress(point, fetchImpl);
        cache.records[record.id] = { lat: point.lat, lon: point.lon, fetchedOn: today(), address };
      }
      // Her yanıt hemen diske yazılır: komut durursa önceki yanıtlar kalır.
      writeReverseCache(dir, cache);
    }
  } finally {
    log(`Ters arama: gönderilen istek ${asked} (kaymış: ${moved}), aynı noktadan alınan ${copied}, önbellekte geçerli ${valid}.`);
  }
}

// Komutun kendisi; çıkış kodunu döndürür.
export async function run(args, { read = readInput, fetchImpl = fetch, sleepImpl = realSleep, log = console.log } = {}) {
  try {
    let values;
    let plates = null;
    try {
      ({ values } = parseArgs({
        args: [...args],
        options: {
          plates: { type: 'string', multiple: true },
          reverse: { type: 'boolean' },
          sinama: { type: 'boolean' },
          force: { type: 'boolean' },
          'sokak-dizini': { type: 'string' },
        },
      }));
      if (values.plates !== undefined) {
        if (values.plates.length > 1) throw new Error('"--plates" bir kez yazılır');
        plates = parsePlateList(values.plates[0]);
      }
      if (values.sinama && !values.reverse) throw new Error('"--sinama" yalnız "--reverse" ile kullanılır');
      if (values.force && values.reverse) throw new Error('"--force" yalnız yol çekiminde kullanılır');
    } catch (error) {
      throw new Error(`${error.message}. ${USAGE}`, { cause: error });
    }
    const input = read();
    const records = selectStreetRecords(input.pairs.map(({ atlas }) => atlas));
    const options = {
      dir: streetDir(values['sokak-dizini']),
      records,
      selected: (plate) => !plates || plates.includes(plate),
      fetchImpl,
      sleepImpl,
      log,
    };
    if (values.reverse) await fetchReverse({ ...options, input, sinama: values.sinama === true });
    else await fetchWays({ ...options, force: values.force === true });
    return 0;
  } catch (error) {
    log(logText(`Hata: ${error.message}`));
    return 1;
  }
}

// Testten içe aktarılınca çalışmaz.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await run(process.argv.slice(2));
}
