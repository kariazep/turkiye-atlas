// Tek listeden okunan bilgiyi atlasa işler: data-raw/liste/*.json dosyalarındaki alanları src/data/atlas'taki kayıtlara
// ve illere, data-raw/kimlik/osm-adaylari.json'daki uygun kimlikleri kayıtların boş kimlik alanlarına yazar. Kullanım:
//   npm run apply:lists              (değişen il dosyalarını yazar)
//   npm run apply:lists -- --check   (atlas listelerden ayrılıyorsa hata verir, yazmaz)
// Listelerin biçimi ve yazma kuralları: lib/lists.ts. Bir listede hata varsa hiçbir dosya yazılmaz. Adaydan ayrılan dolu
// kimlik yalnızca uyarıdır. Ağa çıkmaz, uygulamaya paketlenmez.
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { todayIso } from '../src/lib/journal/dates.ts';
import { readAtlasTexts, readJsonTexts, type TextFile } from './lib/atlas-dir.ts';
import { applyLists, type Difference } from './lib/lists.ts';
import { logText } from './lib/log-text.ts';
import { CANDIDATES_PATH, type CandidatesFile } from './match-osm.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
export const ATLAS_DIR = join(root, 'src/data/atlas');
export const LISTS_DIR = join(root, 'data-raw/liste');

function differenceLine({ file, target, field, list, atlas }: Difference): string {
  const listed = list === undefined ? 'silinecek' : JSON.stringify(list);
  const present = atlas === undefined ? 'atlasta yok' : `atlasta ${JSON.stringify(atlas)}`;
  return `${file}  ${target}  ${field}: listede ${listed}, ${present}`;
}

const warningLine = ({ file, target, field, list, atlas }: Difference): string =>
  `UYARI  ${file}  ${target}  ${field}: adayda ${JSON.stringify(list)}, atlasta ${JSON.stringify(atlas)}`;

// Dosyalar geçici adla yazılır, hepsi yazılınca adları değişir: disk dolarsa hiçbir il dosyası yarım kalmaz.
function writeFiles(dir: string, files: readonly TextFile[]) {
  const writes = files.map(({ name, text }) => ({ path: join(dir, name), temporary: join(dir, `${name}.tmp`), text }));
  try {
    for (const { temporary, text } of writes) writeFileSync(temporary, text);
    for (const { temporary, path } of writes) renameSync(temporary, path);
  } finally {
    for (const { temporary } of writes) rmSync(temporary, { force: true });
  }
}

// Komutun kendisi; çıkış kodunu döndürür. today: bugünün tarihi. Aday dosyasının yolu verilmezse aday yoktur.
export function run(
  args: readonly string[],
  listsDir: string,
  atlasDir: string,
  today: string,
  candidatesPath?: string,
): number {
  const unknown = args.find((arg) => arg !== '--check');
  if (unknown !== undefined) {
    console.error(`Tanınmayan argüman: ${unknown}. Kullanım: npm run apply:lists [-- --check]`);
    return 1;
  }
  const lists = existsSync(listsDir) ? readJsonTexts(listsDir) : [];
  if (lists.length === 0) {
    console.error(`HATA  Liste dosyası yok: ${listsDir}`);
    return 1;
  }
  const candidates =
    candidatesPath === undefined ? [] : (JSON.parse(readFileSync(candidatesPath, 'utf8')) as CandidatesFile).records;
  const { errors, differences, warnings, files } = applyLists(readAtlasTexts(atlasDir), lists, candidates, today);
  const check = args.includes('--check');
  for (const warning of warnings) console.log(logText(warningLine(warning)));
  if (check) {
    for (const difference of differences) console.error(logText(differenceLine(difference)));
  }
  for (const message of errors) console.error(logText(`HATA  ${message}`));
  if (errors.length > 0) {
    console.error(`${errors.length} hata; hiçbir il dosyası yazılmadı.`);
    return 1;
  }
  const read = `${lists.length} liste ve ${candidates.length} kimlik adayı okundu`;
  if (differences.length === 0) {
    console.log(`${read}; atlas listelerle aynı.`);
    return 0;
  }
  if (check) {
    console.error(
      `Atlas listelerden ${differences.length} yerde ayrılıyor. ` +
        'Listedeki doğruysa "npm run apply:lists" ile uygula; atlastaki doğruysa listeyi düzelt.',
    );
    return 1;
  }
  writeFiles(atlasDir, files);
  console.log(`${read}; ${files.length} il dosyasında ${differences.length} değişiklik yazıldı.`);
  return 0;
}

// Testten içe aktarılınca çalışmaz.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = run(process.argv.slice(2), LISTS_DIR, ATLAS_DIR, todayIso(new Date()), CANDIDATES_PATH);
}
