// İl komşuluklarını ve il merkezlerini hazırlar (bağımlılıksız Node betiği; ağa çıkmaz).
//
// Girdi: src/data/turkey-map.json (il çokgenleri), src/data/provinces.json ve data-raw/wikidata/<plaka>.json.
// Çıktı: src/data/province-neighbors.json (plaka → komşu plakalar, artan sırada) ve
//        src/data/province-centers.json (plaka → [enlem, boylam], 4 ondalık).
//
// Kullanım:
//   npm run build:graph               iki dosyayı yazar
//   npm run build:graph -- --report   dosya yazmaz; merkez tablosunu, tek noktada değen ve çıkarılan çiftleri basar
//
// Çıktı deterministiktir: aynı girdi her çalıştırmada bayt bayt aynı dosyaları üretir.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unprojectPoint } from '../src/data/provinceGeometry.ts';
import { distanceKm } from '../src/lib/distance.ts';

// İki il, çokgenlerinde en az bu kadar ortak köşe noktası varsa komşudur.
const MIN_SHARED_POINTS = 2;

// Haritada yalnızca bir köşe noktasında değen (sadeleştirme yüzünden belirsiz kalan) çiftlerden, komşu olduğu il
// sınırlarını gösteren resmî bir kaynaktan doğrulananlar elle eklenir. Doğrulanmayan çift yazılmaz.
// Biçim: { plates: [küçük plaka, büyük plaka], source: 'kaynak ve erişim tarihi' }
export const EXTRA_NEIGHBORS = [
  { plates: [25, 61], source: 'Erzurum İl Çevre Durum Raporu 2024 (webdosya.csb.gov.tr), 23.12.2026' },
  { plates: [47, 56], source: 'Siirt İl Çevre Durum Raporu 2023 (webdosya.csb.gov.tr), 23.12.2026' },
  { plates: [53, 69], source: 'Bayburt İl Çevre Durum Raporu 2023 (webdosya.csb.gov.tr), 23.12.2026' },
];

// Kaba Türkiye çiziminde ortak kenarı olan ama gerçekte değmeyen çiftlerden, Yol üstü'nün önerdiği güzergâhı yanlış
// ilden geçirenler elle çıkarılır. Gerekçe yazılmadan çift çıkarılmaz.
// Biçim: { plates: [küçük plaka, büyük plaka], reason: 'gerekçe' }
export const REMOVED_NEIGHBORS = [
  // Kaba çizim kıyıdaki dar şeridi yutar. İlçe çizimlerinde (src/data/districts/34.json, 39.json, 59.json) iki ilin ortak
  // noktası yoktur; aralarında Tekirdağ'ın Saray ilçesi Karadeniz'e iner. Kenar kalırsa Edirne – İstanbul önerisi
  // Tekirdağ yerine Kırklareli'den geçer.
  { plates: [34, 39], reason: "Arada Tekirdağ'ın Saray ilçesi var (ilçe çizimleri, OpenStreetMap)" },
];

// Merkez yerleşiminin adı il adından farklı olan iller.
const CENTER_LABELS = { 31: 'Antakya', 41: 'İzmit', 54: 'Adapazarı' };
// "il" ve "ilçe" öğeleri merkez yerleşimi değildir (koordinatları alanın ortasını gösterebilir).
const EXCLUDED_TYPES = ['il', 'ilçe'];
// Wikidata'da il merkezi yerleşimlerinin taşıdığı türler.
const SETTLEMENT_TYPES = [
  'belediye',
  'büyük şehir (100+)',
  'büyük şehir (250+)',
  'büyükşehir belediyesi',
  'kasaba',
  'şehir',
  "Türkiye'de büyükşehir belediyeleri",
];
// Süzgeçten tek aday çıkmayan illerde (ve Antakya'da) elle seçilen öğeler. Bilecik, İzmit, Adapazarı ve Tunceli'nin
// şehir öğesi "ilçe" türünü de taşıdığı için süzgeçte elenir; Antakya'da antik kent öğesi de aynı adı taşır.
export const PICKED_CENTERS = {
  11: 'Q208006',
  31: 'Q80561',
  41: 'Q129649',
  54: 'Q175323',
  62: 'Q202195',
  // Bu iki ilde şehir öğesinin koordinatı şehrin yaklaşık 10 km dışındadır (23.12.2026: iki ham verideki şehir içi
  // öğelerle karşılaştırıldı). Çankırı'da merkez ilçe öğesi, Siirt'te Siirt Ulu Camii şehrin ortasındadır.
  18: 'Q2739668',
  56: 'Q98091621',
};

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (path) => JSON.parse(readFileSync(resolve(repoRoot, path), 'utf8'));

export function loadInputs() {
  const { projection, provinces: shapes } = readJson('src/data/turkey-map.json');
  return {
    projection,
    shapes,
    provinces: readJson('src/data/provinces.json'),
    wikidataItems: (plate) => readJson(`data-raw/wikidata/${plate}.json`).items,
  };
}

// Ortak köşe noktası olan il çiftleri: komşular ve yalnızca tek noktada değenler (plaka sırasıyla).
export function touchingPairs(shapes) {
  const points = shapes.map(({ plate, d }) => ({ plate, set: new Set(d.match(/[\d.]+ [\d.]+/g)) }));
  const neighbors = [];
  const singlePoint = [];
  points.forEach((a, i) => {
    for (const b of points.slice(i + 1)) {
      const shared = [...a.set].filter((point) => b.set.has(point)).length;
      if (shared >= MIN_SHARED_POINTS) neighbors.push([a.plate, b.plate]);
      else if (shared === 1) singlePoint.push([a.plate, b.plate]);
    }
  });
  return { neighbors, singlePoint };
}

// Plaka → komşu plakalar (artan sırada, iki yönlü).
export function buildNeighbors(shapes, extra = EXTRA_NEIGHBORS, removed = REMOVED_NEIGHBORS) {
  const { neighbors, singlePoint } = touchingPairs(shapes);
  const added = extra.map(({ plates: [a, b], source }) => {
    if (!singlePoint.some(([x, y]) => x === a && y === b)) {
      throw new Error(`Ekleme tablosu: ${a}-${b} haritada tek noktada değen bir çift değil`);
    }
    if (typeof source !== 'string' || source.trim() === '') throw new Error(`Ekleme tablosu: ${a}-${b} için kaynak yazılmamış`);
    return [a, b];
  });
  const dropped = new Set(
    removed.map(({ plates: [a, b], reason }) => {
      if (!neighbors.some(([x, y]) => x === a && y === b)) {
        throw new Error(`Çıkarma tablosu: ${a}-${b} haritada komşu bir çift değil`);
      }
      if (typeof reason !== 'string' || reason.trim() === '') throw new Error(`Çıkarma tablosu: ${a}-${b} için gerekçe yazılmamış`);
      return `${a}-${b}`;
    }),
  );
  const result = Object.fromEntries(shapes.map(({ plate }) => [plate, []]));
  for (const [a, b] of [...neighbors.filter((pair) => !dropped.has(pair.join('-'))), ...added]) {
    result[a].push(b);
    result[b].push(a);
  }
  for (const list of Object.values(result)) list.sort((a, b) => a - b);
  return result;
}

const hasLocation = ({ lat, lon }) => Number.isFinite(lat) && Number.isFinite(lon);

// İlin merkez yerleşimi olabilecek öğeler: adı, konumu ve türü tutanlar.
function centerCandidates(items, label) {
  return items.filter(
    (item) =>
      item.label === label &&
      hasLocation(item) &&
      !item.instanceOf.some((type) => EXCLUDED_TYPES.includes(type)) &&
      item.instanceOf.some((type) => SETTLEMENT_TYPES.includes(type)),
  );
}

export function buildCenters(provinces, itemsOf, picked = PICKED_CENTERS) {
  return provinces.map(({ plate, name }) => {
    const items = itemsOf(plate);
    const candidates = centerCandidates(items, CENTER_LABELS[plate] ?? name);
    const qid = picked[plate];
    const item = qid ? items.find((entry) => entry.qid === qid && hasLocation(entry)) : candidates[0];
    if (!item) throw new Error(`${name}: il merkezi öğesi bulunamadı${qid ? ` (${qid})` : ''}`);
    if (!qid && candidates.length > 1) {
      throw new Error(`${name}: birden çok aday (${candidates.map((entry) => entry.qid).join(', ')}); PICKED_CENTERS'a yaz`);
    }
    return {
      plate,
      name,
      qid: item.qid,
      label: item.label,
      lat: Number(item.lat.toFixed(4)),
      lon: Number(item.lon.toFixed(4)),
      candidates: candidates.length,
      picked: Boolean(qid),
    };
  });
}

// Her il tek satırda, plaka sırasıyla.
function serialize(entries) {
  return `{\n${entries.map(([plate, value]) => `  "${plate}": ${JSON.stringify(value)}`).join(',\n')}\n}\n`;
}

export function serializeNeighbors(neighbors) {
  return serialize(Object.entries(neighbors));
}

export function serializeCenters(centers) {
  return serialize(centers.map(({ plate, lat, lon }) => [plate, [lat, lon]]));
}

// Elle okunacak denetim: merkezler (il çokgeninin etiket noktasına kuş uçuşu uzaklıkla), tek noktada değen ve çıkarılan çiftler.
export function reportLines({ projection, shapes, provinces, wikidataItems }) {
  const nameOf = (plate) => provinces.find((province) => province.plate === plate)?.name;
  const rows = buildCenters(provinces, wikidataItems).map(({ plate, name, label, qid, lat, lon, candidates, picked }) => {
    const { lx, ly } = shapes.find((shape) => shape.plate === plate);
    const km = distanceKm({ lat, lon }, unprojectPoint(projection, lx, ly));
    const choice = picked ? `elle (süzgeçte ${candidates} aday)` : 'süzgeç';
    return `| ${plate} | ${name} | ${label} | ${qid} | ${lat.toFixed(4)}, ${lon.toFixed(4)} | ${km.toFixed(1)} | ${choice} |`;
  });
  const { neighbors, singlePoint } = touchingPairs(shapes);
  const added = new Set(EXTRA_NEIGHBORS.map(({ plates }) => plates.join('-')));
  return [
    '| Plaka | İl | Wikidata öğesi | QID | Koordinat | Etiket noktasına km | Seçim |',
    '|---|---|---|---|---|---|---|',
    ...rows,
    '',
    `En az ${MIN_SHARED_POINTS} ortak köşeyle komşu: ${neighbors.length} çift. Yalnızca tek noktada değen: ${singlePoint.length} çift.`,
    ...singlePoint.map(([a, b]) => `- ${nameOf(a)} (${a}) – ${nameOf(b)} (${b}): ${added.has(`${a}-${b}`) ? 'ekleme tablosunda' : 'eklenmedi'}`),
    ...REMOVED_NEIGHBORS.map(({ plates: [a, b] }) => `- ${nameOf(a)} (${a}) – ${nameOf(b)} (${b}): çıkarma tablosunda`),
  ];
}

function main() {
  const inputs = loadInputs();
  if (process.argv.includes('--report')) {
    console.log(reportLines(inputs).join('\n'));
    return;
  }
  const outputs = [
    ['src/data/province-neighbors.json', serializeNeighbors(buildNeighbors(inputs.shapes))],
    ['src/data/province-centers.json', serializeCenters(buildCenters(inputs.provinces, inputs.wikidataItems))],
  ];
  for (const [path, text] of outputs) {
    writeFileSync(resolve(repoRoot, path), text);
    console.log(`${path}: ${Buffer.byteLength(text, 'utf8')} bayt`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
