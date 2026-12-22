// Atlas klasöründeki il dosyalarını okur (betikler için; ağa çıkmaz).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AtlasFile } from '../../src/data/atlas/types.ts';

// Klasör yoksa ya da içinde .json dosyası yoksa hata verir; yanlış yol sessizce boş atlas sayılmaz.
export function readAtlasDir(dir: string): AtlasFile[] {
  const names = readdirSync(dir).filter((name) => name.endsWith('.json'));
  if (names.length === 0) {
    throw new Error(`Atlas dosyası yok: ${dir}`);
  }
  return names.map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as AtlasFile);
}

// Dosyanın dört bölümündeki bütün kayıtlar.
export function allRecords(file: AtlasFile) {
  return [...file.places, ...file.foods, ...file.venues, ...(file.buys ?? [])];
}
