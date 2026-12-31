// Sokak klasörünün (varsayılan data-raw/sokak) okunması ve yazılması: il başına yol dosyası ve ters arama önbelleği.
// Dosyaları yalnız "fetch:streets" yazar.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assess, type AssessContext, type Assessment, type ReverseEntry, type StreetData, type StreetRecord } from './street-locate.ts';

export const ATTRIBUTION = '© OpenStreetMap katkıda bulunanlar, ODbL 1.0';
const DEFAULT_DIR = fileURLToPath(new URL('../../data-raw/sokak', import.meta.url));
const REVERSE_FILE = 'ters-arama.json';

// data-raw/sokak/<plaka>.json
export interface StreetFile extends StreetData {
  attribution: string;
  // ISO tarih: YYYY-AA-GG
  fetchedOn: string;
}

// data-raw/sokak/ters-arama.json; anahtar kayıt kimliğidir.
export interface ReverseCache {
  attribution: string;
  records: Record<string, ReverseEntry>;
}

// "--sokak-dizini" verilmediyse depodaki klasör.
export const streetDir = (option: string | undefined): string => (option === undefined ? DEFAULT_DIR : resolve(option));

const readOptional = <T>(path: string): T | undefined => (existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : undefined);

// Yarıda kesilen yazım eski dosyayı bozmasın: yanına yazılıp yerine taşınır.
function replaceFile(dir: string, name: string, text: string): void {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, name);
  writeFileSync(`${path}.tmp`, text, 'utf8');
  renameSync(`${path}.tmp`, path);
}

export const streetFilePath = (dir: string, plate: number): string => join(dir, `${plate}.json`);

export const readStreetFile = (dir: string, plate: number): StreetFile | undefined =>
  readOptional<StreetFile>(streetFilePath(dir, plate));

// Her sokak ve yol tek satırda: köşe dizileri satır satır açılırsa dosya birkaç katına çıkar.
export function writeStreetFile(dir: string, plate: number, { attribution, fetchedOn, roots, ways }: StreetFile): void {
  const list = (items: readonly unknown[]): string =>
    items.length === 0 ? '[]' : `[\n${items.map((item) => `    ${JSON.stringify(item)}`).join(',\n')}\n  ]`;
  const head = `  "attribution": ${JSON.stringify(attribution)},\n  "fetchedOn": ${JSON.stringify(fetchedOn)},`;
  replaceFile(dir, `${plate}.json`, `{\n${head}\n  "roots": ${list(roots)},\n  "ways": ${list(ways)}\n}\n`);
}

export const readReverseCache = (dir: string): ReverseCache =>
  readOptional<ReverseCache>(join(dir, REVERSE_FILE)) ?? { attribution: ATTRIBUTION, records: {} };

export const writeReverseCache = (dir: string, cache: ReverseCache): void =>
  replaceFile(dir, REVERSE_FILE, `${JSON.stringify(cache, null, 2)}\n`);

// Kayıtları klasördeki verilerle değerlendiren işlev; il dosyaları bir kez okunur. Önbellek her çağrıda güncel hâliyle
// sorulur: ters arama adımı yanıt geldikçe ona ekler.
export function createAssessor(
  dir: string,
  cache: ReverseCache,
  provinces: readonly { plate: number; name: string }[],
  districtStatus: AssessContext['districtStatus'],
): (record: StreetRecord) => Assessment {
  const files = new Map<number, StreetFile | undefined>();
  const names = new Map(provinces.map(({ plate, name }) => [plate, name]));
  return (record) => {
    if (!files.has(record.plate)) files.set(record.plate, readStreetFile(dir, record.plate));
    return assess(record, {
      data: files.get(record.plate),
      districtStatus,
      provinceName: names.get(record.plate) ?? '',
      cached: cache.records[record.id],
    });
  };
}
