// Türkiye il sınırları haritasını hazırlar (bağımlılıksız Node betiği).
//
// Girdi: Natural Earth 10m Admin-1 GeoJSON dosyası (kamu malı; depoya girmez, ~40 MB).
// Çıktı: src/data/turkey-map.json — 81 ilin sadeleştirilmiş SVG yolları, etiket noktaları ve izdüşüm
// değerleri.
//
// Kullanım:
//   npm run build:map -- <ne_10m_admin_1_states_provinces.geojson> [çıktı yolu]
//
// Yalnızca adm0_a3 === 'TUR' olan öğeler ve iso_3166_2 (TR-01 … TR-81) okunur; başka hiçbir öznitelik
// çıktıya taşınmaz (il adları uygulamanın kendi il listesinden gelir). Çıktı deterministiktir:
// aynı girdi her çalıştırmada bayt bayt aynı dosyayı üretir.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Kaynak bilgisi (çıktıya yazılır).
const SOURCE = 'Natural Earth 10m Admin-1 (kamu malı)';
const SOURCE_COMMIT = 'ca96624';

// İzdüşüm: eşdikdörtgen; boylam farkı cos(39°) ile çarpılır (Türkiye'nin orta enlemi), y aşağı doğru.
const REFERENCE_LATITUDE = 39;
// Çıktı koordinat sistemi: viewBox genişliği 1000 birim, dört yanda kenar payı.
const VIEW_WIDTH = 1000;
// (src/data/provinceGeometry.ts aynı payı kullanır.)
const VIEW_MARGIN = 8;
// Douglas–Peucker sadeleştirme eşiği (çıktı birimi; 1 birim ≈ 1,6 km).
const SIMPLIFY_TOLERANCE = 0.6;
// Bu alanın (birim²) altında kalan halkalar (küçük adalar) atılır; her ilin en büyük halkası her zaman kalır.
const MIN_RING_AREA = 2;
// Koordinatlar bu kadar ondalığa yuvarlanır.
const DECIMALS = 1;
// Çıktı dosyası için üst sınır (bayt).
const MAX_OUTPUT_BYTES = 120 * 1024;
const PROVINCE_COUNT = 81;

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_OUTPUT = resolve(repoRoot, 'src/data/turkey-map.json');

function fail(message) {
  console.error(`Hata: ${message}`);
  process.exit(1);
}

// "TR-23" → 23; başka biçimler reddedilir.
function plateFromIso(code) {
  const match = /^TR-(\d{2})$/.exec(code ?? '');
  const plate = match ? Number(match[1]) : NaN;
  if (!Number.isInteger(plate) || plate < 1 || plate > PROVINCE_COUNT) {
    throw new Error(`Geçersiz il kodu: ${String(code)}`);
  }
  return plate;
}

// Polygon ve MultiPolygon'u halka listesine çevirir (her halka [boylam, enlem] dizisi, kapalı).
function ringsOf(geometry) {
  if (geometry.type === 'Polygon') {
    return geometry.coordinates;
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.flat();
  }
  throw new Error(`Beklenmeyen geometri türü: ${geometry.type}`);
}

function round(value) {
  const factor = 10 ** DECIMALS;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

// Noktanın [a, b] doğru parçasına uzaklığının karesi.
function segmentDistanceSq(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSq = dx * dx + dy * dy;
  let t = lengthSq === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  const x = a[0] + t * dx - p[0];
  const y = a[1] + t * dy - p[1];
  return x * x + y * y;
}

// Douglas–Peucker: açık bir çoklu çizgide uçlar korunur, eşikten yakın ara noktalar atılır (yinelemeli).
export function douglasPeucker(points, tolerance) {
  if (points.length <= 2) {
    return points.slice();
  }
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const toleranceSq = tolerance * tolerance;
  const stack = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop();
    let maxDistanceSq = -1;
    let index = -1;
    for (let i = start + 1; i < end; i += 1) {
      const distanceSq = segmentDistanceSq(points[i], points[start], points[end]);
      if (distanceSq > maxDistanceSq) {
        maxDistanceSq = distanceSq;
        index = i;
      }
    }
    if (index !== -1 && maxDistanceSq > toleranceSq) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  return points.filter((_, i) => keep[i] === 1);
}

// Komşu illerin ortak sınırları aynı biçimde sadeleşsin diye halka "kavşak" noktalarından parçalanır:
// iki ya da daha çok ilin paylaştığı ve komşu sayısının değiştiği noktalar sabit kalır, aradaki parçalar
// ayrı ayrı sadeleştirilir. Böylece ortak sınırda boşluk ya da üst üste binme oluşmaz.
function simplifyRing(ring, owners, tolerance) {
  // Kapalı halkanın son noktası ilkinin tekrarıdır; çalışırken çıkarılır.
  const points = ring.slice(0, -1);
  const n = points.length;
  const signature = points.map((point) => owners.get(point.key));
  const junctions = [];
  for (let i = 0; i < n; i += 1) {
    const current = signature[i];
    const shared = current.split(',').length >= 2;
    if (shared && (current !== signature[(i - 1 + n) % n] || current !== signature[(i + 1) % n])) {
      junctions.push(i);
    }
  }
  if (junctions.length === 0) {
    // Kavşaksız halka (ada ya da tek başına kalan il): ilk nokta ile ona en uzak nokta sabitlenir.
    let far = 0;
    let farDistance = -1;
    for (let i = 1; i < n; i += 1) {
      const distance = (points[i].xy[0] - points[0].xy[0]) ** 2 + (points[i].xy[1] - points[0].xy[1]) ** 2;
      if (distance > farDistance) {
        farDistance = distance;
        far = i;
      }
    }
    junctions.push(0);
    if (far !== 0) {
      junctions.push(far);
    }
  }
  const result = [];
  for (let k = 0; k < junctions.length; k += 1) {
    const start = junctions[k];
    const end = junctions[(k + 1) % junctions.length];
    const piece = [];
    for (let i = start; ; i = (i + 1) % n) {
      piece.push(points[i].xy);
      if (i === end && piece.length > 1) {
        break;
      }
    }
    const simplified = douglasPeucker(piece, tolerance);
    // Parçanın son noktası sonraki parçanın ilk noktasıdır; bir kez yazılır.
    result.push(...simplified.slice(0, -1));
  }
  return result;
}

// Yuvarlanmış ve ardışık tekrarları ayıklanmış nokta listesi (kapanış noktası olmadan).
function roundRing(points) {
  const out = [];
  for (const [x, y] of points) {
    const point = [round(x), round(y)];
    const last = out[out.length - 1];
    if (!last || last[0] !== point[0] || last[1] !== point[1]) {
      out.push(point);
    }
  }
  while (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) {
    out.pop();
  }
  return out;
}

// İşaretli alan (ayakkabı bağı formülü).
export function signedArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

export function pointInRing([px, py], points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// Etiket noktası: en büyük halkanın ağırlık merkezi; içeride değilse o yükseklikteki en geniş iç aralığın ortası.
function labelPoint(points) {
  const area = signedArea(points);
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i += 1) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    const cross = x1 * y2 - x2 * y1;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  const centroid = [cx / (6 * area), cy / (6 * area)];
  if (pointInRing(centroid, points)) {
    return centroid;
  }
  // Ağırlık merkezinin yüksekliğinde yatay çizginin halkayı kestiği aralıklar.
  const y = centroid[1];
  const crossings = [];
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y) {
      crossings.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
    }
  }
  crossings.sort((a, b) => a - b);
  let best = centroid;
  let bestWidth = -1;
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    const width = crossings[i + 1] - crossings[i];
    if (width > bestWidth) {
      bestWidth = width;
      best = [(crossings[i] + crossings[i + 1]) / 2, y];
    }
  }
  return best;
}

function formatNumber(value) {
  return String(round(value));
}

function pathData(rings) {
  return rings
    .map((ring) => `M${ring.map(([x, y]) => `${formatNumber(x)} ${formatNumber(y)}`).join('L')}Z`)
    .join('');
}

export function buildTurkeyMap(geojson) {
  const features = geojson.features.filter((feature) => feature.properties?.adm0_a3 === 'TUR');
  const provinces = features.map((feature) => ({
    plate: plateFromIso(feature.properties.iso_3166_2),
    rings: ringsOf(feature.geometry),
  }));
  provinces.sort((a, b) => a.plate - b.plate);
  const plates = provinces.map((province) => province.plate);
  if (plates.length !== PROVINCE_COUNT || plates.some((plate, index) => plate !== index + 1)) {
    throw new Error(`Plakalar 1..${PROVINCE_COUNT} birer kez olmalı; bulunan: ${plates.join(',')}`);
  }

  // İzdüşüm sınırları.
  const lonScale = Math.cos((REFERENCE_LATITUDE * Math.PI) / 180);
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const province of provinces) {
    for (const ring of province.rings) {
      for (const [lon, lat] of ring) {
        minLon = Math.min(minLon, lon);
        maxLon = Math.max(maxLon, lon);
        minLat = Math.min(minLat, lat);
        maxLat = Math.max(maxLat, lat);
      }
    }
  }
  const scale = (VIEW_WIDTH - 2 * VIEW_MARGIN) / ((maxLon - minLon) * lonScale);
  const viewHeight = Math.ceil((maxLat - minLat) * scale + 2 * VIEW_MARGIN);
  const project = ([lon, lat]) => [VIEW_MARGIN + (lon - minLon) * lonScale * scale, VIEW_MARGIN + (maxLat - lat) * scale];

  // Her ham noktanın hangi illere ait olduğu (ortak sınır tespiti için).
  const ownerSets = new Map();
  const prepared = provinces.map((province) => ({
    plate: province.plate,
    rings: province.rings.map((ring) =>
      ring.map((coordinate) => {
        const key = `${coordinate[0]},${coordinate[1]}`;
        if (!ownerSets.has(key)) {
          ownerSets.set(key, new Set());
        }
        ownerSets.get(key).add(province.plate);
        return { key, xy: project(coordinate) };
      }),
    ),
  }));
  const owners = new Map();
  for (const [key, set] of ownerSets) {
    owners.set(key, [...set].sort((a, b) => a - b).join(','));
  }

  let inputPoints = 0;
  let outputPoints = 0;
  let droppedRings = 0;
  const output = prepared.map((province) => {
    const candidates = province.rings.map((ring) => {
      inputPoints += ring.length - 1;
      const points = roundRing(simplifyRing(ring, owners, SIMPLIFY_TOLERANCE));
      return { points, area: points.length >= 3 ? Math.abs(signedArea(points)) : 0 };
    });
    // En büyük halka (eşitlikte ilk) her zaman kalır.
    let largest = 0;
    candidates.forEach((candidate, index) => {
      if (candidate.area > candidates[largest].area) {
        largest = index;
      }
    });
    const kept = candidates.filter((candidate, index) => index === largest || (candidate.points.length >= 3 && candidate.area >= MIN_RING_AREA));
    droppedRings += candidates.length - kept.length;
    if (candidates[largest].points.length < 3) {
      throw new Error(`İl ${province.plate}: sadeleştirmeden sonra geçerli halka kalmadı`);
    }
    for (const ring of kept) {
      outputPoints += ring.points.length;
    }
    const [lx, ly] = labelPoint(candidates[largest].points);
    return { plate: province.plate, d: pathData(kept.map((ring) => ring.points)), lx: round(lx), ly: round(ly) };
  });

  return {
    map: {
      source: SOURCE,
      sourceCommit: SOURCE_COMMIT,
      viewBox: `0 0 ${VIEW_WIDTH} ${viewHeight}`,
      // İl sınırı denetimi (src/data/provinceGeometry.ts) enlem ve boylamı bu değerlerle harita birimine çevirir.
      projection: { minLon, maxLat, scale, lonScale },
      provinces: output,
    },
    stats: { inputPoints, outputPoints, droppedRings },
  };
}

// Okunur ve deterministik yazım: her il tek satırda.
export function serializeTurkeyMap(map) {
  const lines = map.provinces.map((province) => `    ${JSON.stringify(province)}`);
  return [
    '{',
    `  "source": ${JSON.stringify(map.source)},`,
    `  "sourceCommit": ${JSON.stringify(map.sourceCommit)},`,
    `  "viewBox": ${JSON.stringify(map.viewBox)},`,
    `  "projection": ${JSON.stringify(map.projection)},`,
    '  "provinces": [',
    lines.join(',\n'),
    '  ]',
    '}',
    '',
  ].join('\n');
}

function main() {
  const [inputPath, outputArg] = process.argv.slice(2);
  if (!inputPath) {
    fail('Girdi dosyası verilmedi. Kullanım: npm run build:map -- <ne_10m_admin_1_states_provinces.geojson> [çıktı]');
  }
  const outputPath = outputArg ? resolve(outputArg) : DEFAULT_OUTPUT;
  const geojson = JSON.parse(readFileSync(inputPath, 'utf8'));
  const { map, stats } = buildTurkeyMap(geojson);
  const text = serializeTurkeyMap(map);
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > MAX_OUTPUT_BYTES) {
    fail(`Çıktı ${bytes} bayt; üst sınır ${MAX_OUTPUT_BYTES}. Sadeleştirme eşiğini büyüt.`);
  }
  writeFileSync(outputPath, text);
  console.log(
    `${outputPath}: ${map.provinces.length} il, viewBox ${map.viewBox}, ${stats.inputPoints} → ${stats.outputPoints} nokta, ` +
      `${stats.droppedRings} küçük halka atıldı, ${bytes} bayt (eşik ${SIMPLIFY_TOLERANCE}, en küçük halka alanı ${MIN_RING_AREA}).`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
