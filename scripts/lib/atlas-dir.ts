// Atlas klasöründeki il dosyalarını okur (betikler için; ağa çıkmaz).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AtlasFile } from '../../src/data/atlas/types.ts';

export interface TextFile {
  name: string;
  text: string;
}

// Klasördeki .json dosyaları, ada göre sırayla.
export function readJsonTexts(dir: string): TextFile[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }));
}

// Klasör yoksa ya da içinde .json dosyası yoksa hata verir; yanlış yol sessizce boş atlas sayılmaz.
export function readAtlasTexts(dir: string): TextFile[] {
  const files = readJsonTexts(dir);
  if (files.length === 0) {
    throw new Error(`Atlas dosyası yok: ${dir}`);
  }
  return files;
}

export function readAtlasDir(dir: string): AtlasFile[] {
  return readAtlasTexts(dir).map(({ text }) => JSON.parse(text) as AtlasFile);
}

// Dosyanın dört bölümündeki bütün kayıtlar.
export function allRecords(file: AtlasFile) {
  return [...file.places, ...file.foods, ...file.venues, ...(file.buys ?? [])];
}
