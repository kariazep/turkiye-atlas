// İlçe çizimlerinin raporu: ilçe sayısı, dosya boyutu, atlastaki ilçe adlarının eşleşmesi ve kayıtların kendi ilçesinin
// çokgenine uzaklığı. Saf işlevler; dosya okuma ve yazdırma scripts/district-report.mjs'dedir.
import { findDistrict } from '../../src/data/districtMap.ts';
import { createProvinceContains } from '../../src/data/provinceGeometry.ts';
import { expectedDistricts } from './district-counts.mjs';
import { signedArea } from '../build-turkey-map.mjs';
import { MAX_FILE_BYTES, MAX_TOTAL_BYTES, kilobytes } from './district-batch.mjs';

// Kaydın kendi ilçesine bu kadar (harita birimi; yaklaşık 1 km) yakın olması yeterlidir.
export const NEAR_UNITS = 0.6;
const UNIT_KM = 1.7;
// Türkiye çizimindeki il alanına oran bu aralığın dışındaysa işaretlenir: deniz payı ya da eksik ilçe.
const AREA_RATIO_RANGE = [0.9, 1.1];

const decimal = (value, digits) => value.toFixed(digits).replace('.', ',');

const pathRings = (d) => d.split('Z').filter(Boolean).map((ring) => ring.slice(1).split('L').map((pair) => pair.split(' ').map(Number)));

// Alan ve ağırlık merkezi. holes: ters yönlü halkalar deliktir ve düşülür (ilçe çizimleri); Türkiye çiziminde bütün
// halkalar dıştır.
function measurePath(d, { holes }) {
  let [area, cx, cy] = [0, 0, 0];
  for (const ring of pathRings(d)) {
    const size = signedArea(ring);
    const sign = !holes && size < 0 ? -1 : 1;
    area += sign * size;
    ring.forEach(([x, y], index) => {
      const [px, py] = ring.at(index - 1);
      const cross = (sign * (px * y - x * py)) / 6;
      cx += (px + x) * cross;
      cy += (py + y) * cross;
    });
  }
  return { area: Math.abs(area), center: [cx / area, cy / area] };
}

// Noktanın çokgene uzaklığı: içerme işlevinin payı büyütülerek 0,01 birim duyarlıkla bulunur.
function distanceUnits(contains, index, record) {
  let far = 1;
  while (far < 2000 && !contains(index, record.lat, record.lon, far)) far *= 2;
  let near = 0;
  while (far - near > 0.01) {
    const middle = (near + far) / 2;
    if (contains(index, record.lat, record.lon, middle)) far = middle;
    else near = middle;
  }
  return far;
}

/**
 * Tek ilin raporu.
 * @param {{
 *   province: { plate: number, name: string },
 *   map: import('../../src/data/districtMap.ts').DistrictMap,
 *   bytes: number,
 *   records: Array<{ id: string, district?: string, lat?: number | null, lon?: number | null }>,
 *   projection: object,
 *   provincePath: string,
 * }} options
 */
export function reportProvince({ province, map, bytes, records, projection, provincePath }) {
  const contains = createProvinceContains({
    projection,
    provinces: map.districts.map((district, index) => ({ plate: index, d: district.d })),
  });
  const names = new Map();
  for (const { district } of records) {
    if (district !== undefined && !names.has(district)) names.set(district, findDistrict(map, district, province.name));
  }
  // Koordinatı bulunamamış mekânlarda lat ve lon null'dur.
  const located = records.filter(
    (record) => record.district !== undefined && Number.isFinite(record.lat) && Number.isFinite(record.lon),
  );
  const matched = located.filter((record) => names.get(record.district));
  let inside = 0;
  let near = 0;
  const outside = [];
  for (const record of matched) {
    const index = map.districts.indexOf(names.get(record.district));
    if (contains(index, record.lat, record.lon, 0)) {
      inside += 1;
    } else if (contains(index, record.lat, record.lon, NEAR_UNITS)) {
      near += 1;
    } else {
      const actual = map.districts.find((_, other) => contains(other, record.lat, record.lon, 0));
      outside.push({
        id: record.id,
        district: record.district,
        actual: actual?.name ?? null,
        units: distanceUnits(contains, index, record),
      });
    }
  }
  const drawn = measurePath(map.outline, { holes: true });
  const expected = measurePath(provincePath, { holes: false });
  return {
    plate: province.plate,
    name: province.name,
    districts: map.districts.length,
    bytes,
    areaRatio: drawn.area / expected.area,
    centerOffset: Math.hypot(drawn.center[0] - expected.center[0], drawn.center[1] - expected.center[1]),
    matchedNames: [...names.values()].filter(Boolean).length,
    unmatchedNames: [...names].filter(([, shape]) => !shape).map(([name]) => name),
    located: located.length,
    unmatchedLocated: located.length - matched.length,
    inside,
    near,
    outside,
  };
}

// Eksik ya da kaymış çizimin sınırları (harita birimi). 23.12.2026'da 81 ilde ölçülen uç değerler: ağırlık merkezi farkı
// 7,4 (Siirt), 4,6 (İstanbul; deniz payı), 4,5 (Mardin), ortanca 1,6; alan oranı 0,79 (Bilecik) – 1,27 (Uşak); kaydın ilçesine
// uzaklığı 1,5 (Ağrı Dağı). Türkiye çizimi kaba olduğu için fark sıfır olmaz: Siirt'te ilçe çizimi doğrudur, Türkiye
// haritasındaki ilin doğu ucu yanlıştır. Sınır Siirt'i geçirecek, 10 birimlik kaymayı yakalayacak kadardır; daha küçük
// kaymayı kayıtların uzaklığı ve komşu illerin ortak sınırı gösterir.
export const FILE_LIMITS = { centerOffset: 8, areaRatio: [0.7, 1.3], recordUnits: 2 };

/**
 * Çizimin yayına girmesini engelleyen sorunlar; sağlamsa boş.
 * @param {ReturnType<typeof reportProvince>} report
 * @returns {string[]}
 */
export function districtFileProblems({ plate, name, districts, centerOffset, areaRatio, outside }) {
  const expected = expectedDistricts(plate);
  const far = outside.filter(({ units }) => units > FILE_LIMITS.recordUnits);
  const [least, most] = FILE_LIMITS.areaRatio;
  return [
    ...(districts === expected ? [] : [`ilçe sayısı ${districts}, beklenen ${expected}`]),
    ...(centerOffset <= FILE_LIMITS.centerOffset ? [] : [`çizim Türkiye haritasındaki ilden ${decimal(centerOffset, 1)} birim uzakta`]),
    ...(areaRatio >= least && areaRatio <= most ? [] : [`alan oranı ${decimal(areaRatio, 2)}`]),
    ...far.map(({ id, units }) => `${id} kendi ilçesine ${decimal(units, 1)} birim uzakta`),
  ].map((problem) => `${plate} ${name}: ${problem}`);
}

/**
 * Rapor metni (Markdown): il tablosu, ayrıntılar ve toplamlar.
 * @param {ReturnType<typeof reportProvince>[]} reports
 * @param {Array<{ plate: number, name: string, reason: string }>} missing
 */
export function formatDistrictReport(reports, missing) {
  const lines = [
    '## İlçe çizimi raporu',
    '',
    `| İl | İlçe | Boyut | Alan oranı | Eşleşen ad | Konumlu kayıt | İlçesinde | ${decimal(NEAR_UNITS, 1)} birim yakınında | Uzak | Adı eşleşmeyen |`,
    '|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const item of reports) {
    const ratioMark = item.areaRatio < AREA_RATIO_RANGE[0] || item.areaRatio > AREA_RATIO_RANGE[1] ? ' (!)' : '';
    const cells = [
      `${item.plate} ${item.name}`,
      item.districts,
      `${kilobytes(item.bytes)}${item.bytes > MAX_FILE_BYTES ? ' (!)' : ''}`,
      `${decimal(item.areaRatio, 2)}${ratioMark}`,
      `${item.matchedNames}/${item.matchedNames + item.unmatchedNames.length}`,
      item.located,
      item.inside,
      item.near,
      item.outside.length,
      item.unmatchedLocated,
    ];
    lines.push(`| ${cells.join(' | ')} |`);
  }
  const total = (pick) => reports.reduce((value, item) => value + pick(item), 0);
  const bytes = total((item) => item.bytes);
  lines.push(
    '',
    `Toplam: ${reports.length} il, ${total((item) => item.districts)} ilçe, ${kilobytes(bytes)} (sınır ${kilobytes(MAX_TOTAL_BYTES)}${bytes > MAX_TOTAL_BYTES ? '; AŞILDI' : ''}).`,
    `Konumlu kayıt ${total((item) => item.located)}: ilçesinde ${total((item) => item.inside)}, ${decimal(NEAR_UNITS, 1)} birim yakınında ${total((item) => item.near)}, uzak ${total((item) => item.outside.length)}, ilçe adı eşleşmeyen ${total((item) => item.unmatchedLocated)}.`,
    'Alan oranı: ilçe çiziminin alanı bölü Türkiye haritasındaki il alanı; (!) işaretlilerde deniz payı ya da eksik ilçe olabilir.',
  );
  const list = (title, entries) => {
    if (entries.length > 0) lines.push('', `### ${title}`, ...entries.map((entry) => `- ${entry}`));
  };
  list(
    'Eşleşmeyen ilçe adları',
    reports.filter((item) => item.unmatchedNames.length > 0).map((item) => `${item.plate} ${item.name}: ${item.unmatchedNames.join('; ')}`),
  );
  list(
    `İlçesinden ${decimal(NEAR_UNITS, 1)} birimden uzak kayıtlar`,
    reports.flatMap((item) =>
      item.outside.map(
        ({ id, district, actual, units }) =>
          `${id}: "${district}" ilçesine ${decimal(units, 2)} birim (yaklaşık ${decimal(units * UNIT_KM, 1)} km); bulunduğu ilçe: ${actual ?? 'yok'}`,
      ),
    ),
  );
  list('Çizimi olmayan iller', missing.map(({ plate, name, reason }) => `${plate} ${name}: ${reason}`));
  return `${lines.join('\n')}\n`;
}
