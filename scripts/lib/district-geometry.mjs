// İlçe çizimi: Overpass yanıtındaki il ve ilçe ilişkilerinden sadeleşmiş SVG yollarını kurar. Saf işlevler; dosya ve ağ
// yoktur, aynı girdi (ilişkilerin ve üyelerin sırası değişse de) aynı çıktıyı verir.
//
// Sadeleştirme yol (way) düzeyindedir: her yol bir kez sadeleştirilir, uçları sabit kalır. Yol iki ilçenin, hatta iki ilin
// ortak sınırıysa her çizimde aynı noktalardan geçer; arada boşluk ya da bindirme oluşmaz. Bu yüzden eşik bütün illerde
// aynı olmalıdır.
import { projectPoint } from '../../src/data/provinceGeometry.ts';
import { douglasPeucker, pointInRing, signedArea } from '../build-turkey-map.mjs';
import { isoForPlate } from './plates.mjs';

// Harita birimi (1 birim yaklaşık 1,6 km). İl başına 60 KB ve 81 il için 1,3 MB bütçesine göre seçildi. Değişirse 81 ilin
// dosyası birlikte yenilenmelidir; farklı eşikle üretilmiş iki komşu ilin ortak sınırı çakışmaz.
export const SIMPLIFY_TOLERANCE = 0.25;
// Bu alanın (birim²) altındaki halkalar (küçük adalar) atılır; her ilçenin en büyük halkası kalır.
export const MIN_RING_AREA = 0.05;
export const SOURCE = '© OpenStreetMap katkıda bulunanlar, ODbL 1.0';

const DECIMALS = 2;
// Sınırı çizen üye yolların rolleri. Boş rol eski ilişkilerde sık görülür; dış ve iç halka ayrımı role değil geometriye göre.
const BOUNDARY_ROLES = new Set(['', 'outer', 'inner', 'exclave', 'enclave']);
// Çizimdeki ilçe alanlarının toplamı ile il alanı bu orandan çok ayrılırsa uyarı verilir (bindirme).
const AREA_MISMATCH = 0.01;
// İl çiziminin içinde bu alandan (birim²) büyük boşluk varsa uyarı verilir (eksik ilçe olabilir).
const MAX_HOLE_AREA = 0.5;
// İl sınırının bu orandan fazlası hiçbir ilçenin sınırı değilse uyarı verilir (sınırda eksik ilçe boşluk bırakmaz).
const MAX_UNCOVERED_SHARE = 0.01;

const collator = new Intl.Collator('tr-TR', { sensitivity: 'base' });

function round(value) {
  const factor = 10 ** DECIMALS;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

// İlişkinin sınır yolları: Map(yol kimliği → [enlem, boylam] düğümleri). İki kez sayılan üye yol bir kez alınır.
function boundaryWays(relation, warnings) {
  const ways = new Map();
  for (const member of relation.members ?? []) {
    if (member.type !== 'way') continue;
    const role = member.role ?? '';
    if (!BOUNDARY_ROLES.has(role)) {
      warnings.push(`ilişki ${relation.id}: yol ${member.ref} atlandı (rolü "${role}")`);
      continue;
    }
    if (ways.has(member.ref)) continue;
    const nodes = member.geometry;
    const complete =
      Array.isArray(nodes) &&
      nodes.length >= 2 &&
      nodes.every((node) => Number.isFinite(node?.lat) && Number.isFinite(node?.lon));
    if (!complete) throw new Error(`yol ${member.ref} geometrisi eksik`);
    ways.set(member.ref, nodes);
  }
  if (ways.size === 0) throw new Error('sınır yolu yok');
  return ways;
}

const nodeKey = (node) => `${node.lat},${node.lon}`;

/**
 * Yolları uç düğümlerinden birleştirip kapalı halkalara ayırır. Her uçta çift sayıda yol ucu buluşmalıdır; değilse
 * halka kopuktur ve hata verilir. Halkalar bir düğümde değiyorsa orada ayrılır.
 * @param {Map<number, Array<{ lat: number, lon: number }>>} ways
 * @returns {Array<Array<{ ref: number, reversed: boolean }>>}
 */
export function assembleRings(ways) {
  // Kimlik sırası: sonuç üyelerin ilişkideki sırasına bağlı kalmasın.
  const refs = [...ways.keys()].sort((a, b) => a - b);
  const ends = new Map();
  const incident = new Map();
  for (const ref of refs) {
    const nodes = ways.get(ref);
    const pair = [nodeKey(nodes[0]), nodeKey(nodes.at(-1))];
    ends.set(ref, pair);
    for (const key of pair) {
      if (!incident.has(key)) incident.set(key, []);
      incident.get(key).push(ref);
    }
  }
  const broken = [...incident].filter(([, list]) => list.length % 2 === 1);
  if (broken.length > 0) {
    const shown = broken.slice(0, 4).map(([key, list]) => `${key} (yol ${list.join(', ')})`);
    throw new Error(`halka kapanmıyor, ${broken.length} açık uç: ${shown.join('; ')}`);
  }

  const used = new Set();
  const rings = [];
  for (const first of refs) {
    if (used.has(first)) continue;
    let current = ends.get(first)[0];
    const visited = [current];
    const path = [];
    for (;;) {
      const ref = incident.get(current).find((item) => !used.has(item));
      // Uç sayıları çift olduğundan yürüyüş yalnızca başladığı düğümde, bütün halkalar ayrılmışken biter.
      if (ref === undefined) break;
      used.add(ref);
      const [start, end] = ends.get(ref);
      const reversed = start !== current;
      path.push({ ref, reversed });
      current = reversed ? start : end;
      const seen = visited.indexOf(current);
      if (seen === -1) {
        visited.push(current);
      } else {
        rings.push(path.splice(seen));
        visited.length = seen + 1;
      }
    }
  }
  return rings;
}

// Halkadaki yolların noktalarını sırayla ekler; art arda gelen aynı noktalar ve kapanış noktası bir kez yazılır.
function joinRing(ring, points) {
  const out = [];
  for (const { ref, reversed } of ring) {
    const list = points.get(ref);
    for (const point of reversed ? [...list].reverse() : list) {
      const last = out.at(-1);
      if (!last || last[0] !== point[0] || last[1] !== point[1]) out.push(point);
    }
  }
  while (out.length > 1 && out[0][0] === out.at(-1)[0] && out[0][1] === out.at(-1)[1]) out.pop();
  return out;
}

// Tek-çift kuralı: iç halkalar (delikler) dışarıda sayılır.
function pointInRings(point, rings) {
  return rings.reduce((inside, ring) => (pointInRing(point, ring) ? !inside : inside), false);
}

const ringArea = (ring) => (ring.length >= 3 ? Math.abs(signedArea(ring)) : 0);
const sum = (values) => values.reduce((total, value) => total + value, 0);
const largestRing = (rings) => rings.reduce((best, ring) => (ringArea(ring) > ringArea(best) ? ring : best));

/**
 * Etiket için iç nokta: en büyük halkanın ağırlık merkezi; çizimin dışında ya da bir delikte kalıyorsa halkayı kesen yatay
 * çizgilerdeki en geniş iç aralığın ortası.
 * @param {Array<Array<[number, number]>>} rings
 * @returns {[number, number]}
 */
export function labelPoint(rings) {
  const main = largestRing(rings);
  const area = signedArea(main);
  // Büyük koordinatlarda küçük halkanın merkezi duyarlık yitirmesin diye ilk noktaya göre hesaplanır.
  const [ox, oy] = main[0];
  let cx = 0;
  let cy = 0;
  main.forEach(([x1, y1], index) => {
    const [x2, y2] = main[(index + 1) % main.length];
    const cross = (x1 - ox) * (y2 - oy) - (x2 - ox) * (y1 - oy);
    cx += (x1 + x2 - 2 * ox) * cross;
    cy += (y1 + y2 - 2 * oy) * cross;
  });
  const centroid = [ox + cx / (6 * area), oy + cy / (6 * area)];
  if (pointInRings(centroid, rings)) return centroid;

  const ys = main.map(([, y]) => y);
  const top = Math.min(...ys);
  const height = Math.max(...ys) - top;
  let best = centroid;
  let bestWidth = -1;
  for (const y of [centroid[1], ...[0.5, 0.35, 0.65, 0.2, 0.8].map((share) => top + share * height)]) {
    const crossings = [];
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > y !== yj > y) crossings.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
      }
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const width = crossings[i + 1] - crossings[i];
      if (width > bestWidth) {
        bestWidth = width;
        best = [(crossings[i] + crossings[i + 1]) / 2, y];
      }
    }
  }
  return best;
}

const formatRing = (ring) => `M${ring.map(([x, y]) => `${x} ${y}`).join('L')}Z`;

// Halkaları yazıma hazırlar: küçükler atılır, dış halkalar bir yönde, delikler ters yönde yazılır (dolgu kuralı ne olursa
// olsun delik boş görünür), başlangıç noktası ve halka sırası sabitlenir.
function finishRings(rings, minRingArea) {
  const largest = largestRing(rings);
  if (ringArea(largest) === 0) return null;
  const kept = rings.filter((ring) => ring === largest || ringArea(ring) >= Math.max(minRingArea, Number.EPSILON));
  return kept
    .map((ring) => {
      const area = ringArea(ring);
      const inner = labelPoint([ring]);
      const depth = kept.filter((other) => other !== ring && ringArea(other) > area && pointInRing(inner, other)).length;
      const isHole = depth % 2 === 1;
      const oriented = signedArea(ring) > 0 === isHole ? [...ring].reverse() : ring;
      let start = 0;
      oriented.forEach(([x, y], index) => {
        const [sx, sy] = oriented[start];
        if (x < sx || (x === sx && y < sy)) start = index;
      });
      const points = [...oriented.slice(start), ...oriented.slice(0, start)];
      return { points, area: isHole ? -area : area, text: formatRing(points) };
    })
    .sort((a, b) => Math.abs(b.area) - Math.abs(a.area) || (a.text < b.text ? -1 : 1));
}

const isAdministrative = (element, level) =>
  element?.type === 'relation' && element.tags?.boundary === 'administrative' && element.tags?.admin_level === level;

/**
 * Tek ilin çizimi. Bozuk ya da eksik veri Error fırlatır (eksik çizim döndürülmez); şüpheli ama çizilebilir durumlar
 * warnings listesine yazılır.
 * @param {{
 *   plate: number,
 *   data: { osm3s?: { timestamp_osm_base?: string }, elements: object[] },
 *   projection: { minLon: number, maxLat: number, scale: number, lonScale: number },
 *   tolerance?: number,
 *   minRingArea?: number,
 * }} options
 */
export function buildDistrictMap({
  plate,
  data,
  projection,
  tolerance = SIMPLIFY_TOLERANCE,
  minRingArea = MIN_RING_AREA,
}) {
  const iso = isoForPlate(plate);
  const warnings = [];
  const osmBase = data.osm3s?.timestamp_osm_base;
  if (typeof osmBase !== 'string' || osmBase === '') throw new Error('yanıtta OpenStreetMap veri zamanı yok');

  const relations = [...new Map(data.elements.map((item) => [`${item.type}/${item.id}`, item])).values()].sort(
    (a, b) => a.id - b.id,
  );
  const provinceRelations = relations.filter((item) => isAdministrative(item, '4') && item.tags['ISO3166-2'] === iso);
  if (provinceRelations.length !== 1) {
    throw new Error(`${iso} için tek il sınırı ilişkisi beklenir, ${provinceRelations.length} bulundu`);
  }
  const province = provinceRelations[0];

  const project = (node) => projectPoint(projection, node.lat, node.lon);
  const projected = new Map();
  const projectWays = (ways) => {
    for (const [ref, nodes] of ways) if (!projected.has(ref)) projected.set(ref, nodes.map(project));
  };

  // İl sınırı halka kurmadan, kenar kenar sınanır: il ilişkisindeki küçük bir kopukluk ilin tamamını düşürmesin.
  const provinceWays = boundaryWays(province, []);
  projectWays(provinceWays);
  const inProvince = ([px, py]) => {
    let inside = false;
    for (const ref of provinceWays.keys()) {
      const points = projected.get(ref);
      for (let i = 1; i < points.length; i += 1) {
        const [xi, yi] = points[i];
        const [xj, yj] = points[i - 1];
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
      }
    }
    return inside;
  };

  // İlin kendi ilçeleri: iç noktası il sınırının içinde olanlar. Komşu ilin sınırdaş ilçesi bozuk olsa da ili etkilemez.
  const own = [];
  const excluded = [];
  for (const relation of relations.filter((item) => isAdministrative(item, '6'))) {
    const name = relation.tags.name?.trim() ?? '';
    const label = `${name || 'adsız'} (ilişki ${relation.id})`;
    const notes = [];
    let ways;
    let rings;
    let problem;
    try {
      ways = boundaryWays(relation, notes);
      projectWays(ways);
      rings = assembleRings(ways);
    } catch (error) {
      problem = error;
    }
    let isOwn;
    if (rings) {
      const outlines = rings.map((ring) => joinRing(ring, projected)).filter((ring) => ringArea(ring) > 0);
      if (outlines.length === 0) problem = new Error('alanı olan halka yok');
      else isOwn = inProvince(labelPoint(outlines));
    }
    // Halkası kurulamayan ilçe: il sınırında olmayan yollarından birinin ortası ilin içindeyse bu ilindir.
    isOwn ??= (relation.members ?? []).some((member) => {
      if (member.type !== 'way' || provinceWays.has(member.ref) || !Array.isArray(member.geometry)) return false;
      const nodes = member.geometry.filter((node) => Number.isFinite(node?.lat) && Number.isFinite(node?.lon));
      return nodes.length > 2 && inProvince(project(nodes[Math.floor(nodes.length / 2)]));
    });
    if (!isOwn) {
      excluded.push({ name, relation: relation.id });
      continue;
    }
    if (problem) throw new Error(`${label}: ${problem.message}`);
    if (name === '') throw new Error(`${label}: adı yok`);
    warnings.push(...notes);
    own.push({ name, relation: relation.id, ways, rings });
  }
  if (own.length === 0) throw new Error(`${iso} içinde ilçe sınırı bulunamadı`);

  // Her yol bir kez sadeleştirilir ve yuvarlanır.
  const simplified = new Map();
  const useCount = new Map();
  for (const district of own) {
    for (const ref of district.ways.keys()) {
      useCount.set(ref, (useCount.get(ref) ?? 0) + 1);
      if (simplified.has(ref)) continue;
      simplified.set(ref, douglasPeucker(projected.get(ref), tolerance).map(([x, y]) => [round(x), round(y)]));
    }
  }
  for (const [ref, count] of useCount) if (count > 2) warnings.push(`yol ${ref} ${count} ilçenin sınırında`);

  const districts = own
    .map(({ name, relation, rings }) => {
      const finished = finishRings(rings.map((ring) => joinRing(ring, simplified)), minRingArea);
      if (!finished) throw new Error(`${name} (ilişki ${relation}): sadeleştirmeden sonra halka kalmadı`);
      const [lx, ly] = labelPoint(finished.map((ring) => ring.points)).map(round);
      return { name, relation, d: finished.map((ring) => ring.text).join(''), lx, ly, area: sum(finished.map((ring) => ring.area)) };
    })
    .sort((a, b) => collator.compare(a.name, b.name) || a.relation - b.relation);
  const names = districts.map((district) => district.name);
  for (const name of new Set(names.filter((item, index) => names.indexOf(item) !== index))) {
    warnings.push(`"${name}" adında birden çok ilçe var`);
  }

  // İlin dış çizgisi: yalnızca bir ilçeye üye yollar (üç ilçede sayılan bozuk yol da tek sayıdır; halkalar kapalı kalsın).
  const nodesOf = new Map(own.flatMap((district) => [...district.ways]));
  const outerWays = new Map([...nodesOf].filter(([ref]) => useCount.get(ref) % 2 === 1));
  const outlineRings = finishRings(assembleRings(outerWays).map((ring) => joinRing(ring, simplified)), minRingArea);
  if (!outlineRings) throw new Error('ilin dış çizgisi kurulamadı');
  const holes = outlineRings.filter((ring) => ring.area < -MAX_HOLE_AREA);
  if (holes.length > 0) {
    warnings.push(
      `il çiziminin içinde ${holes.length} boşluk var (${sum(holes.map((ring) => -ring.area)).toFixed(1)} birim²); ilçe eksik olabilir`,
    );
  }
  const wayLength = (ref) => {
    const points = projected.get(ref);
    return sum(points.slice(1).map(([x, y], index) => Math.hypot(x - points[index][0], y - points[index][1])));
  };
  const lengthOf = (refs) => sum(refs.map(wayLength));
  const borderRefs = [...provinceWays.keys()];
  const uncovered = lengthOf(borderRefs.filter((ref) => !useCount.has(ref))) / lengthOf(borderRefs);
  if (uncovered > MAX_UNCOVERED_SHARE) {
    warnings.push(`il sınırının %${(uncovered * 100).toFixed(1)} kadarı hiçbir ilçenin sınırında değil; ilçe eksik olabilir`);
  }
  const drawn = new Set(own.map((district) => district.relation));
  const undrawn = (province.members ?? []).filter((member) => member.type === 'relation' && member.role === 'subarea' && !drawn.has(member.ref));
  if (undrawn.length > 0) {
    warnings.push(`il ilişkisinin alt birimlerinden ${undrawn.length} tanesi çizimde yok (ilişki ${undrawn.map((member) => member.ref).join(', ')})`);
  }
  const outlineArea = sum(outlineRings.map((ring) => ring.area));
  const districtArea = sum(districts.map((district) => district.area));
  if (Math.abs(districtArea - outlineArea) > outlineArea * AREA_MISMATCH) {
    warnings.push(`ilçe alanları toplamı il alanından %${((districtArea / outlineArea - 1) * 100).toFixed(1)} farklı; ilçeler bindirebilir`);
  }

  return {
    map: {
      plate,
      source: SOURCE,
      osmBase,
      outline: outlineRings.map((ring) => ring.text).join(''),
      districts: districts.map(({ name, d, lx, ly }) => ({ name, d, lx, ly })),
    },
    origin: {
      attribution: SOURCE,
      plate,
      iso,
      osmBase,
      provinceRelation: province.id,
      districtCount: districts.length,
      tolerance,
      minRingArea,
      districts: districts.map(({ name, relation }) => ({ name, relation })),
      excludedNeighbors: excluded,
      warnings,
    },
  };
}

// Okunur ve belirlenimli yazım: her ilçe tek satırda.
export function serializeDistrictMap(map) {
  return [
    '{',
    `  "plate": ${map.plate},`,
    `  "source": ${JSON.stringify(map.source)},`,
    `  "osmBase": ${JSON.stringify(map.osmBase)},`,
    `  "outline": ${JSON.stringify(map.outline)},`,
    '  "districts": [',
    map.districts.map((district) => `    ${JSON.stringify(district)}`).join(',\n'),
    '  ]',
    '}',
    '',
  ].join('\n');
}
