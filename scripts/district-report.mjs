// İlçe çizimlerinin raporunu yazdırır: il başına ilçe sayısı, dosya boyutu, atlastaki ilçe adlarıyla eşleşme ve
// ilçesinin çokgeninden uzak kayıtlar. Dosya yazmaz, ağa çıkmaz.
// Kullanım: node scripts/district-report.mjs [--plates 23,34,42]   (plaka verilmezse 81 il)
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseDistrictMap } from '../src/data/districtMap.ts';
import { allRecords, readAtlasDir } from './lib/atlas-dir.ts';
import { formatDistrictReport, reportProvince } from './lib/district-report.mjs';
import { districtPaths, parsePlateList } from './lib/plates.mjs';

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

let plates = null;
try {
  const { values } = parseArgs({ options: { plates: { type: 'string' } } });
  if (values.plates !== undefined) plates = parsePlateList(values.plates);
} catch (error) {
  console.error(`Hata: ${error.message}`);
  process.exit(1);
}

const turkeyMap = readJson('src/data/turkey-map.json');
const atlas = new Map(readAtlasDir('src/data/atlas').map((file) => [file.province, file]));
const provinces = readJson('src/data/provinces.json').filter(({ plate }) => plates === null || plates.includes(plate));

const reports = [];
const missing = [];
for (const province of provinces) {
  const { plate, name } = province;
  let text;
  try {
    text = readFileSync(districtPaths(plate).mapOut, 'utf8');
  } catch {
    missing.push({ plate, name, reason: 'dosya yok' });
    continue;
  }
  let map;
  try {
    map = parseDistrictMap(JSON.parse(text), plate);
  } catch (error) {
    missing.push({ plate, name, reason: `dosya bozuk (${error.message})` });
    continue;
  }
  reports.push(
    reportProvince({
      province,
      map,
      bytes: Buffer.byteLength(text, 'utf8'),
      records: allRecords(atlas.get(plate)),
      projection: turkeyMap.projection,
      provincePath: turkeyMap.provinces.find((item) => item.plate === plate).d,
    }),
  );
}
process.stdout.write(formatDistrictReport(reports, missing));
