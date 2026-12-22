// Bir sürümün yeni ve güncellenen kayıt sayısı (src/data/releases.json'daki added ve updated). Kullanım:
//   node scripts/release-stats.ts <eski atlas klasörü> <yeni atlas klasörü>
// Kayıtlar kimliğine göre eşleşir. Dosya düzeyindeki alanlar, alanların ve kayıtların sırası sayılmaz.
// Yalnızca iki klasörü okur, ağa çıkmaz.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { allRecords, readAtlasDir } from './lib/atlas-dir.ts';

function recordsById(dir: string) {
  return new Map(readAtlasDir(dir).flatMap(allRecords).map((record) => [record.id, record]));
}

export function compareAtlasDirs(oldDir: string, newDir: string): { added: number; updated: number } {
  const oldRecords = recordsById(oldDir);
  let added = 0;
  let updated = 0;
  for (const [id, record] of recordsById(newDir)) {
    const previous = oldRecords.get(id);
    if (previous === undefined) added += 1;
    else if (!isDeepStrictEqual(previous, record)) updated += 1;
  }
  return { added, updated };
}

// Testten içe aktarılınca çalışmaz.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [oldDir, newDir] = process.argv.slice(2);
  if (oldDir === undefined || newDir === undefined) {
    console.error('Kullanım: node scripts/release-stats.ts <eski klasör> <yeni klasör>');
    process.exit(1);
  }
  const { added, updated } = compareAtlasDirs(oldDir, newDir);
  console.log(`Yeni kayıt: ${added}`);
  console.log(`Güncellenen kayıt: ${updated}`);
}
