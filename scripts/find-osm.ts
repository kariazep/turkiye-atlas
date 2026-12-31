// Koordinatı olmayan yer ve mekânlara, kendi ilinin çekim dosyasında ada göre aday arar ve yazdırır. Kullanım:
//   npm run find:osm                          (81 il)
//   npm run find:osm -- --plates 35,34        (yalnız bu iller)
//   npm run -s find:osm -- --json             (aynı içerik JSON olarak)
// Dosya yazmaz, ağa çıkmaz; uygulamaya paketlenmez. Aday kanıt değildir, atlasa elle bakılmadan yazılmaz.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parseDistrictMap } from '../src/data/districtMap.ts';
import type { MapProjection } from '../src/data/provinceGeometry.ts';
import { groupThousands } from '../src/lib/distance.ts';
import { readAtlasDir } from './lib/atlas-dir.ts';
import { logText } from './lib/log-text.ts';
import type { OsmCandidate } from './lib/osm-match.ts';
import {
  createDistrictStatus,
  findNameCandidates,
  type NameMatchInput,
  type NamePair,
  type NameReport,
} from './lib/osm-name-match.ts';
// @ts-expect-error: .mjs dosyasının tür bildirimi yok.
import { districtPaths, parsePlateList } from './lib/plates.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const USAGE = 'Kullanım: npm run find:osm [-- --plates 35,34] [-- --json]';

export interface FindInput extends Omit<NameMatchInput, 'pairs' | 'atlases'> {
  // 81 ilin atlas dosyası, her biri kendi ilinin çekimiyle.
  pairs: readonly NamePair[];
  provinces: readonly { plate: number; name: string }[];
}

const readJson = (path: string): unknown => JSON.parse(readFileSync(join(root, path), 'utf8'));

// Depodaki veri; yalnızca okunur.
export function readInput(): FindInput {
  const provinces = readJson('src/data/provinces.json') as FindInput['provinces'];
  const { projection } = readJson('src/data/turkey-map.json') as { projection: MapProjection };
  const maps = provinces.map(({ plate }) => parseDistrictMap(readJson(districtPaths(plate).mapOut), plate));
  const candidates = 'data-raw/kimlik/osm-adaylari.json';
  return {
    pairs: readAtlasDir(join(root, 'src/data/atlas')).map((atlas) => ({
      atlas,
      extract: readJson(`data-raw/osm/${atlas.province}.json`) as NamePair['extract'],
    })),
    provinces,
    rows: existsSync(join(root, candidates)) ? (readJson(candidates) as { records: OsmCandidate[] }).records : [],
    districtStatus: createDistrictStatus(maps, provinces, projection),
  };
}

function formatReport({ provinces, records }: NameReport, names: ReadonlyMap<number, string>): string {
  const n = groupThousands;
  const total = (pick: (item: NameReport['provinces'][number]) => number): string => n(provinces.reduce((sum, item) => sum + pick(item), 0));
  const counts = (unlocated: string, matched: string, clean: string): string =>
    `koordinatsız ${unlocated}, adayı olan ${matched}, temiz adayı olan ${clean}`;
  const lines = [
    ...provinces.map(
      ({ plate, unlocated, matched, clean, nameQuery }) =>
        `${plate} ${names.get(plate) ?? ''}: ${counts(n(unlocated), n(matched), n(clean))}; nameQuery: ${nameQuery}`,
    ),
    `Toplam (${n(provinces.length)} il): ${counts(
      total((item) => item.unlocated),
      total((item) => item.matched),
      total((item) => item.clean),
    )}`,
  ];
  for (const { key, name, district, address, candidates } of records) {
    lines.push('', `${key} — ${name}`, `  İlçe: ${district}`, ...(address === undefined ? [] : [`  Adres: ${address}`]));
    for (const candidate of candidates) {
      const { osm, lat, lon, match, matchedName, districtStatus, street, reasons, temiz, tags } = candidate;
      const notes = temiz ? 'temiz' : `nedenler: ${reasons.join(', ')}`;
      const onStreet = street === 'bilinmiyor' ? '' : `; sokak: ${street}`;
      const matched = matchedName === undefined ? '' : `; eşleşen ad: "${matchedName}"`;
      const labels = Object.entries(tags).map(([tag, value]) => `${tag}=${value}`);
      lines.push(
        `  - ${osm} "${candidate.name}" (${lat}, ${lon}); ${match}, ${districtStatus}; ${notes}${onStreet}${matched}`,
        ...(labels.length === 0 ? [] : [`    ${labels.join('; ')}`]),
      );
    }
  }
  // Adlar ve etiketler çekimden gelir; satır satır temizlenir.
  return lines.map(logText).join('\n');
}

// Komutun kendisi; çıkış kodunu döndürür.
export function run(args: readonly string[], read: () => FindInput = readInput): number {
  let plates: number[] | null = null;
  let json: boolean;
  try {
    const { values } = parseArgs({
      args: [...args],
      options: { plates: { type: 'string', multiple: true }, json: { type: 'boolean' } },
    });
    if (values.plates !== undefined) {
      // Sonuncusu sessizce kazanmasın.
      if (values.plates.length > 1) throw new Error('"--plates" bir kez yazılır');
      plates = parsePlateList(values.plates[0]) as number[];
    }
    json = values.json === true;
  } catch (error) {
    console.error(logText(`Hata: ${(error as Error).message}. ${USAGE}`));
    return 1;
  }
  const { pairs, provinces, rows, districtStatus } = read();
  const report = findNameCandidates({
    pairs,
    plates,
    atlases: pairs.map(({ atlas }) => atlas),
    rows,
    districtStatus,
  });
  // "##[" dizisi JSON'da aynı metni veren kaçışla yazılır (lib/log-text.ts).
  console.log(
    json
      ? JSON.stringify(report, null, 2).replaceAll('##[', '#\\u0023[')
      : formatReport(report, new Map(provinces.map(({ plate, name }) => [plate, name]))),
  );
  return 0;
}

// Testten içe aktarılınca çalışmaz.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = run(process.argv.slice(2));
}
