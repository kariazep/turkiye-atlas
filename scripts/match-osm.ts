// OpenStreetMap kimlik adayları: atlasın konumlu yer ve mekânlarını kendi ilinin çekim dosyasıyla eşler ve
// data-raw/kimlik/osm-adaylari.json dosyasını yazar. Kullanım:
//   npm run match:osm              (dosyayı yazar)
//   npm run match:osm -- --check   (dosya güncel değilse hata verir, yazmaz)
// Çıktı yalnızca depodaki veriye ve dosyadaki kapali / elle işaretli satırlara bağlıdır. Ağa çıkmaz, uygulamaya
// paketlenmez.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupThousands } from '../src/lib/distance.ts';
import { readAtlasDir } from './lib/atlas-dir.ts';
import { logText } from './lib/log-text.ts';
import { matchOsm, type OsmCandidate, type OsmExtract, type OsmMatchReport, type ProvincePair } from './lib/osm-match.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const FILE_NAME = 'data-raw/kimlik/osm-adaylari.json';
export const CANDIDATES_PATH = join(root, FILE_NAME);

const ATTRIBUTION = '© OpenStreetMap katkıda bulunanlar, ODbL 1.0';

export interface CandidatesFile {
  attribution: string;
  records: OsmCandidate[];
}

// Depodaki atlas dosyaları, her biri kendi ilinin çekimiyle.
export function readPairs(): ProvincePair[] {
  return readAtlasDir(join(root, 'src/data/atlas')).map((atlas) => ({
    atlas,
    extract: JSON.parse(readFileSync(join(root, `data-raw/osm/${atlas.province}.json`), 'utf8')) as OsmExtract,
  }));
}

function summary(report: OsmMatchReport): string {
  const { candidates, located, near, nearNamed, nearMultiple, skipped, invalidWikidata } = report;
  const n = groupThousands;
  const named = candidates.filter((row) => row.nameMatches).length;
  const kept = candidates.filter((row) => row.kapali === true || row.elle === true).length;
  return [
    `Konumlu kayıt: ${n(located.yer + located.mekan)} (${n(located.yer)} yer, ${n(located.mekan)} mekân)`,
    `3 metre içinde öğesi olan: ${n(near.yer + near.mekan)} (${n(near.yer)} yer, ${n(near.mekan)} mekân); ` +
      `${n(nearNamed)} kayıtta ad uyuyor, ${n(nearMultiple)} kayıtta birden çok öğe var`,
    `Dosyadaki aday: ${n(candidates.length)} (${n(named)} ad uyuyor, ${n(candidates.length - named)} uymuyor; ` +
      `${n(candidates.filter((row) => row.shared).length)} satır öğesini paylaşıyor, ${n(kept)} satır elle korunuyor)`,
    `Seçilemeyen: ${n(skipped.length)}`,
    ...skipped.map(({ key, name, options }) => {
      const list = options.map((option) => `${option.name} (${option.osm})`).join(', ');
      return logText(`  ${key} — ${name}: ${list === '' ? 'kaydın kimliği çekimde yok' : list}`);
    }),
    ...(invalidWikidata.length === 0 ? [] : [`Biçimi bozuk Wikidata etiketi: ${n(invalidWikidata.length)}`]),
    ...invalidWikidata.map(({ key, osm, value }) => logText(`  ${key} (${osm}): ${value}`)),
  ].join('\n');
}

// Komutun kendisi; çıkış kodunu döndürür. Bozuk dosyada hata verir: elle yazılmış satırlar sessizce ezilmez.
export function run(args: readonly string[], path: string, pairs: readonly ProvincePair[]): number {
  const unknown = args.find((arg) => arg !== '--check');
  if (unknown !== undefined) {
    console.error(`Tanınmayan argüman: ${unknown}. Kullanım: npm run match:osm [-- --check]`);
    return 1;
  }
  const current = existsSync(path) ? readFileSync(path, 'utf8') : null;
  const previous = current === null ? [] : (JSON.parse(current) as CandidatesFile).records;
  const report = matchOsm(pairs, previous);
  const file: CandidatesFile = { attribution: ATTRIBUTION, records: report.candidates };
  const text = `${JSON.stringify(file, null, 2)}\n`;
  console.log(summary(report));
  if (!args.includes('--check')) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    console.log(`${FILE_NAME} yazıldı.`);
    return 0;
  }
  if (current === text) {
    console.log(`${FILE_NAME} güncel.`);
    return 0;
  }
  console.error(`${FILE_NAME} güncel değil. "npm run match:osm" ile yeniden üret.`);
  return 1;
}

// Testten içe aktarılınca çalışmaz.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = run(process.argv.slice(2), CANDIDATES_PATH, readPairs());
}
