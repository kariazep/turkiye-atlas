// Koordinatı olmayan mekânlar için adresteki sokaktan yaklaşık konum adayı hesaplar ve yazdırır. Kullanım:
//   npm run find:street                        (bütün iller)
//   npm run find:street -- --plates 35,34      (yalnız bu iller)
//   npm run -s find:street -- --json           (aynı içerik JSON olarak)
//   npm run find:street -- --sinama            (ayrıca: koordinatı bilinen mekânlarda sapma)
//   -- --sokak-dizini <yol>                    (varsayılan data-raw/sokak)
// Dosya yazmaz, ağa çıkmaz. Sokak verisi "fetch:streets" ile çekilir. Aday kanıt değildir; atlasa bu komut yazmaz.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { entryKey } from '../src/lib/journal/keys.ts';
import { readInput, type FindInput } from './find-osm.ts';
import { logText } from './lib/log-text.ts';
import { findNameCandidates } from './lib/osm-name-match.ts';
// @ts-expect-error: .mjs dosyasının tür bildirimi yok.
import { parsePlateList } from './lib/plates.mjs';
import { createAssessor, readReverseCache, streetDir } from './lib/street-files.ts';
import {
  MAX_RADIUS,
  meters,
  selectStreetRecords,
  type Assessment,
  type MahalleResult,
  type SelectedVenue,
  type StreetClass,
} from './lib/street-locate.ts';

const USAGE = 'Kullanım: npm run find:street [-- --plates 35,34] [-- --json] [-- --sinama] [-- --sokak-dizini <yol>]';
const MAHALLE_RESULTS: MahalleResult[] = ['uyuyor', 'uymuyor', 'yanitta-yok', 'adreste-yok', 'sorulmadi'];

type ClassCounts = Partial<Record<StreetClass, number>>;
type Assess = (record: SelectedVenue) => Assessment;

const classCounts = (items: readonly { class: StreetClass }[]): ClassCounts => {
  const counts: ClassCounts = {};
  for (const item of items) counts[item.class] = (counts[item.class] ?? 0) + 1;
  return counts;
};

// Çıktıya çizginin noktaları girmez.
function summaryOf(assessment: Assessment) {
  const result = { ...assessment };
  delete result.line;
  return result;
}

// --- Yaklaşık konum taşıyan kayıtlar ---

function approxReport(record: SelectedVenue, assess: Assess) {
  const { id, plate, name, address, approx } = record;
  const assessment = assess(record);
  const { point, radius, decision } = assessment;
  const computed = point && radius !== undefined ? { lat: point.lat, lon: point.lon, radius } : null;
  const same =
    computed !== null && computed.lat === approx?.lat && computed.lon === approx.lon && computed.radius === approx.radius;
  let status: 'gecerli' | 'yeniden-sorulmali' | 'dayanagi-kalmadi' = 'dayanagi-kalmadi';
  if (decision === 'yazilabilir') status = 'gecerli';
  else if (decision === 'mahalle-sorulmadi') status = 'yeniden-sorulmali';
  return { id, plate, name, address, written: approx, computed, decision, same, status };
}

// --- Sınama ---

// En yakın sıra yöntemi; ölçümün sayılarıyla karşılaştırılabilsin.
function statistics(values: readonly number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (share: number): number | null => sorted[Math.ceil(share * sorted.length) - 1] ?? null;
  return { count: sorted.length, median: at(0.5), p90: at(0.9), max: at(1), over500: sorted.filter((value) => value > 500).length };
}

function sinamaReport(records: readonly SelectedVenue[], assess: Assess) {
  const items = records.map((record) => {
    const assessment = assess(record);
    const { id, plate, name } = record;
    const { point, line } = assessment;
    const known = { lat: record.lat as number, lon: record.lon as number };
    const distances =
      point && line
        ? {
            distance: Math.round(meters(known, point)),
            lineDistance: Math.round(line.reduce((best, p) => Math.min(best, meters(known, p)), Infinity)),
          }
        : {};
    return { id, plate, name, ...summaryOf(assessment), ...distances };
  });
  const located = items.filter((item) => item.distance !== undefined);
  // Dar kural: tek sokak ve belirsizlik sınırda.
  const narrow = located.filter((item) => (item.radius ?? Infinity) <= MAX_RADIUS);
  const groups: [string, typeof located][] = [
    ['tek', located],
    ['dar', narrow],
    ...MAHALLE_RESULTS.map((result): [string, typeof located] => [
      `dar, mahalle ${result}`,
      narrow.filter((item) => item.mahalle === result),
    ]),
  ];
  const summary = (pick: (item: (typeof located)[number]) => number) =>
    Object.fromEntries(groups.map(([label, group]) => [label, statistics(group.map(pick))]));
  return {
    classes: classCounts(items),
    summary: summary((item) => item.distance as number),
    lineSummary: summary((item) => item.lineDistance as number),
    records: items,
  };
}

// --- Rapor ---

export function buildReport({ pairs, provinces, rows, districtStatus }: FindInput, dir: string, plates: number[] | null, sinama: boolean) {
  const atlases = pairs.map(({ atlas }) => atlas);
  const all = selectStreetRecords(atlases);
  const selected = ({ plate }: { plate: number }): boolean => !plates || plates.includes(plate);
  const assess = createAssessor(dir, readReverseCache(dir), provinces, districtStatus);
  // "find:osm"nin adayı olan kayıtlar.
  const withCandidate = new Set(
    findNameCandidates({ pairs, plates, atlases, rows, districtStatus }).records.map((record) => record.key),
  );

  const records = all.candidates.filter(selected).map((record) => {
    const { id, plate, name, district, address } = record;
    return {
      id,
      plate,
      name,
      district,
      address,
      ...summaryOf(assess(record)),
      findOsmAdayi: withCandidate.has(entryKey('mekan', id)),
    };
  });
  const names = new Map(provinces.map(({ plate, name }) => [plate, name]));
  const byProvince = [...new Set(records.map((record) => record.plate))].map((plate) => {
    const own = records.filter((record) => record.plate === plate);
    return {
      plate,
      name: names.get(plate) ?? '',
      candidates: own.length,
      classes: classCounts(own),
      writable: own.filter((record) => record.decision === 'yazilabilir').length,
    };
  });
  return {
    ...(sinama ? { sinama: sinamaReport(all.sinama.filter(selected), assess) } : {}),
    provinces: byProvince,
    records,
    approx: all.approx.filter(selected).map((record) => approxReport(record, assess)),
  };
}

type Report = ReturnType<typeof buildReport>;

const countText = (counts: ClassCounts): string =>
  Object.entries(counts)
    .map(([name, count]) => `${name} ${count}`)
    .join(', ');

const streetText = ({ street, via }: Pick<Assessment, 'street' | 'via'>): string =>
  street ? `${street.root} (${street.family}${via === 'parantez' ? ', parantez içi' : ''})` : '-';

const pointText = (point: { lat: number; lon: number } | undefined | null, radius: number | undefined): string =>
  point ? `(${point.lat}, ${point.lon}) ±${radius} m` : '-';

function formatReport({ sinama, provinces, records, approx }: Report): string {
  const writable = records.filter((record) => record.decision === 'yazilabilir').length;
  const lines = [
    ...provinces.map(
      (item) => `${item.plate} ${item.name}: aday ${item.candidates}; ${countText(item.classes)}; yazılabilir ${item.writable}`,
    ),
    `Toplam: aday ${records.length}; ${countText(classCounts(records))}; yazılabilir ${writable}`,
  ];
  for (const record of records) {
    lines.push(
      '',
      `${record.id} — ${record.name}`,
      `  Adres: ${record.address}`,
      `  Sokak: ${streetText(record)}; sınıf: ${record.class}; yalnız kökü tutan yol: ${record.rootOnly}`,
      `  Nokta: ${pointText(record.point, record.radius)}; mahalle: ${record.mahalle}${record.mahalleName ? ` (${record.mahalleName})` : ''}`,
      `  Karar: ${record.decision}; findOsmAdayi: ${record.findOsmAdayi ? 'evet' : 'hayır'}`,
    );
  }

  const approxLine = (item: Report['approx'][number]): string =>
    `  ${item.id}: yazılı ${pointText(item.written, item.written?.radius)}; hesaplanan ${pointText(item.computed, item.computed?.radius)}; ` +
    `${item.same ? 'aynı' : 'farklı'}; karar: ${item.decision}`;
  const groups = [
    ['geçerli', 'gecerli'],
    ['dayanağı kalmadı', 'dayanagi-kalmadi'],
    ['yeniden sorulmalı', 'yeniden-sorulmali'],
  ] as const;
  lines.push('', `Yaklaşık konum taşıyan kayıt: ${approx.length}`);
  for (const [label, status] of groups) {
    const items = approx.filter((item) => item.status === status);
    if (items.length > 0) lines.push(` ${label}: ${items.length}`, ...items.map(approxLine));
  }

  if (sinama) {
    lines.push('', `Sınama: ${sinama.records.length} kayıt; ${countText(sinama.classes)}`);
    for (const item of sinama.records) {
      const distances = item.distance === undefined ? '' : `; sapma ${item.distance} m; çizgiye ${item.lineDistance} m`;
      lines.push(`  ${item.id}: ${streetText(item)}; ${item.class}; ${pointText(item.point, item.radius)}; mahalle: ${item.mahalle}${distances}`);
    }
    for (const [title, summary] of [
      ['Hesaplanan noktanın bilinen noktaya uzaklığı', sinama.summary],
      ['Bilinen noktanın çizgiye uzaklığı', sinama.lineSummary],
    ] as const) {
      lines.push('', `${title} (m):`);
      for (const [label, { count, median, p90, max, over500 }] of Object.entries(summary)) {
        const numbers = count === 0 ? '' : `: ortanca ${median}, yüzde 90 ${p90}, en büyük ${max}, 500 m'den çok ${over500}`;
        lines.push(`  ${label}: ${count} kayıt${numbers}`);
      }
    }
  }
  // Adlar ve adresler veriden gelir; satır satır temizlenir.
  return lines.map(logText).join('\n');
}

// Komutun kendisi; çıkış kodunu döndürür.
export function run(args: readonly string[], read: () => FindInput = readInput): number {
  let plates: number[] | null = null;
  let values: { json?: boolean; sinama?: boolean; 'sokak-dizini'?: string };
  try {
    const parsed = parseArgs({
      args: [...args],
      options: {
        plates: { type: 'string', multiple: true },
        json: { type: 'boolean' },
        sinama: { type: 'boolean' },
        'sokak-dizini': { type: 'string' },
      },
    });
    if (parsed.values.plates !== undefined) {
      if (parsed.values.plates.length > 1) throw new Error('"--plates" bir kez yazılır');
      plates = parsePlateList(parsed.values.plates[0]) as number[];
    }
    values = parsed.values;
  } catch (error) {
    console.error(logText(`Hata: ${(error as Error).message}. ${USAGE}`));
    return 1;
  }
  const report = buildReport(read(), streetDir(values['sokak-dizini']), plates, values.sinama === true);
  console.log(values.json ? JSON.stringify(report, null, 2).replaceAll('##[', '#\\u0023[') : formatReport(report));
  return 0;
}

// Testten içe aktarılınca çalışmaz.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = run(process.argv.slice(2));
}
