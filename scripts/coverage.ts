// İçerik kapsamı tablosu: docs/KAPSAM.md dosyasını atlas dosyalarından üretir. Kullanım:
//   npm run coverage              (dosyayı yazar)
//   npm run coverage -- --check   (dosya güncel değilse hata verir, yazmaz)
// Çıktı yalnızca veriye bağlıdır (tarih ve saat yazılmaz). Ağa çıkmaz, uygulamaya paketlenmez.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { foodLayer } from '../src/data/atlas/derive.ts';
import type { AtlasFile, AtlasPlace } from '../src/data/atlas/types.ts';
import { provinces, type Province } from '../src/data/provinces.ts';
import { allRecords, readAtlasDir } from './lib/atlas-dir.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
export const COVERAGE_PATH = join(root, 'docs/KAPSAM.md');

const MIN_VENUES = 3;
const NO_VALUE = '–';

const COLUMNS = [
  'Plaka',
  'İl',
  'Düzey',
  'Yer',
  'Lezzet',
  'Mekân',
  'Koordinatlı mekân',
  'Yaklaşık konumlu mekân',
  'Ne alınır',
  'Mekânlı lezzet %',
  'Yenir / alınır / bulunur / boş',
  'Pratik bilgili yer %',
  'Kancalı kayıt %',
  'Künyeli tescilli lezzet %',
  'Kimlikli kayıt %',
  '“Diğer”',
];

// Bir ilin sayıları; toplam satırı aynı alanların toplamıdır.
const EMPTY_COUNTS = {
  places: 0,
  foods: 0,
  venues: 0,
  locatedVenues: 0,
  approxVenues: 0,
  buys: 0,
  records: 0,
  foodsWithVenue: 0,
  venue: 0,
  buy: 0,
  find: 0,
  none: 0,
  practicalPlaces: 0,
  hooks: 0,
  registeredFoods: 0,
  registrations: 0,
  ids: 0,
  other: 0,
};
type Counts = typeof EMPTY_COUNTS;

// Künye şeridindeki bilgilerden en az biri var mı?
function hasPracticalInfo(place: AtlasPlace): boolean {
  const { bestMonths, duration, fee, museumCard, kids, access } = place;
  return [bestMonths, duration, fee, museumCard, kids, access].some((value) => value !== undefined);
}

function countFile(file: AtlasFile): Counts {
  const { places, foods, venues, buys = [] } = file;
  const records = allRecords(file);
  const linkedFoods = new Set(venues.flatMap((venue) => venue.foods));
  const registered = foods.filter((food) => food.registered);
  const layers = { venue: 0, buy: 0, find: 0, none: 0 };
  for (const food of foods) layers[foodLayer(file, food)] += 1;
  return {
    places: places.length,
    foods: foods.length,
    venues: venues.length,
    locatedVenues: venues.filter((venue) => venue.lat !== null && venue.lon !== null).length,
    approxVenues: venues.filter((venue) => venue.approx !== undefined).length,
    buys: buys.length,
    records: records.length,
    foodsWithVenue: foods.filter((food) => linkedFoods.has(food.id)).length,
    ...layers,
    practicalPlaces: places.filter(hasPracticalInfo).length,
    hooks: records.filter((record) => record.hook !== undefined).length,
    registeredFoods: registered.length,
    registrations: registered.filter((food) => food.registration !== undefined).length,
    ids: records.filter((record) => record.ids !== undefined).length,
    other: places.filter((place) => place.kind === 'diger').length + foods.filter((food) => food.category === 'diger').length,
  };
}

function sumCounts(list: readonly Counts[]): Counts {
  const total = { ...EMPTY_COUNTS };
  for (const counts of list) {
    for (const key of Object.keys(total) as (keyof Counts)[]) total[key] += counts[key];
  }
  return total;
}

// Aşağı yuvarlanır: 100 yalnızca eksik yokken yazılır.
function percent(part: number, whole: number): string {
  return whole === 0 ? NO_VALUE : String(Math.floor((part * 100) / whole));
}

function tableRow(cells: readonly (string | number)[]): string {
  return `| ${cells.join(' | ')} |`;
}

function countsRow(plate: string, name: string, level: string, counts: Counts): string {
  return tableRow([
    plate,
    name,
    level,
    counts.places,
    counts.foods,
    counts.venues,
    counts.locatedVenues,
    counts.approxVenues,
    counts.buys,
    percent(counts.foodsWithVenue, counts.foods),
    `${counts.venue} / ${counts.buy} / ${counts.find} / ${counts.none}`,
    percent(counts.practicalPlaces, counts.places),
    percent(counts.hooks, counts.records),
    percent(counts.registrations, counts.registeredFoods),
    percent(counts.ids, counts.records),
    counts.other,
  ]);
}

// Kapsam tablosunun Markdown metni. Dosyası olmayan il sıfırlarla görünür.
export function buildCoverage(files: AtlasFile[], provinces: Province[]): string {
  const fileByPlate = new Map(files.map((file) => [file.province, file]));
  const rows = provinces.map(({ plate, name }) => {
    const file = fileByPlate.get(plate);
    return { plate, name, level: file ? String(file.contentLevel) : NO_VALUE, counts: file ? countFile(file) : EMPTY_COUNTS };
  });

  const goal = (title: string, misses: (counts: Counts) => boolean, value: (counts: Counts) => number): string => {
    const missing = rows.filter((row) => misses(row.counts)).map((row) => `${row.name} (${value(row.counts)})`);
    const result = missing.length === 0 ? 'Bütün iller tutuyor.' : `Tutmayan ${missing.length} il: ${missing.join(', ')}.`;
    return `- **${title}** ${result}`;
  };

  return [
    '# Kapsam: hangi ilde ne kadar içerik var',
    '',
    'Bu dosya `npm run coverage` ile atlas dosyalarından üretilir; elle düzenlenmez. İl dosyası değişince yeniden üret, yoksa `npm test` hata verir.',
    '',
    '## İller',
    '',
    '- **Düzey**: ilin `contentLevel` değeri (`docs/ICERIK.md`, bölüm 2.1).',
    '- **Mekânlı lezzet**: en az bir mekân kaydına bağlı lezzet; satış yeri de sayılır.',
    '- **Yenir / alınır / bulunur / boş**: lezzete nasıl ulaşıldığı. Her lezzet bir kez, ilk uyan sırada sayılır: yeme-içme mekânı var, satın alınacak yer var, nasıl bulunacağı yazıyor, hiçbiri yok.',
    '- **Pratik bilgili yer**: ay, süre, ücret, Müzekart, çocuk ve erişim bilgilerinden en az biri olan yer.',
    '- **Kancalı kayıt** (`hook`) ve **kimlikli kayıt** (`ids`): bütün kayıtlar içindeki oran.',
    '- **Künyeli tescilli lezzet**: coğrafi işaretli lezzetlerden tescil künyesi (`registration`) olanlar.',
    '- **“Diğer”**: türü `diger` olan yer ve lezzet sayısı.',
    `- Yüzdeler aşağı yuvarlanır. ${NO_VALUE}: oranlanacak kayıt yok.`,
    '',
    tableRow(COLUMNS),
    tableRow(COLUMNS.map((column) => (column === 'İl' ? '---' : '---:'))),
    ...rows.map((row) => countsRow(String(row.plate), row.name, row.level, row.counts)),
    countsRow('', 'Toplam', '', sumCounts(rows.map((row) => row.counts))),
    '',
    '## Asgari hedefler',
    '',
    'Ayraç içindeki sayı, birinci hedefte ildeki mekân, ötekilerde eksik kalan kayıt sayısıdır.',
    '',
    goal(`Her ilde en az ${MIN_VENUES} mekân.`, (counts) => counts.venues < MIN_VENUES, (counts) => counts.venues),
    goal('Ulaşma yolu boş lezzet yok.', (counts) => counts.none > 0, (counts) => counts.none),
    goal('“Diğer” türünde kayıt yok.', (counts) => counts.other > 0, (counts) => counts.other),
    '',
  ].join('\n');
}

// Depodaki atlasın kapsam metni.
export function renderCoverage(): string {
  return buildCoverage(readAtlasDir(join(root, 'src/data/atlas')), [...provinces]);
}

function currentText(): string | null {
  try {
    return readFileSync(COVERAGE_PATH, 'utf8');
  } catch {
    return null;
  }
}

// Testten içe aktarılınca çalışmaz.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = renderCoverage();
  if (!process.argv.includes('--check')) {
    writeFileSync(COVERAGE_PATH, text);
    console.log('docs/KAPSAM.md yazıldı.');
  } else if (currentText() === text) {
    console.log('docs/KAPSAM.md güncel.');
  } else {
    console.error('docs/KAPSAM.md güncel değil. "npm run coverage" ile yeniden üret.');
    process.exit(1);
  }
}
