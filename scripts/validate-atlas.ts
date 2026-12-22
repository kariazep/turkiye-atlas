// Atlas içerik dosyalarını doğrular ve rapor yazar. Kullanım:
//   npm run validate:atlas            (src/data/atlas altındaki dosyalar)
//   node scripts/validate-atlas.ts <klasör>
// Node 24 TypeScript'i doğrudan çalıştırır; bu yüzden yalnızca silinebilir (erasable) sözdizimi kullanılır.
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAtlas } from '../src/data/atlas/validate.ts';
import { createProvinceContains, type ProvinceShapes } from '../src/data/provinceGeometry.ts';
import { getSourceRegistry } from '../src/data/sources.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = resolve(process.argv[2] ?? join(root, 'src/data/atlas'));

// İl plakaları uygulamanın kullandığı aynı listeden okunur.
const provinceList = JSON.parse(readFileSync(join(root, 'src/data/provinces.json'), 'utf8')) as { plate: number }[];
const plates = provinceList.map((p) => p.plate);

// İl sınırı denetimi, uygulamanın haritasıyla yapılır.
const map = JSON.parse(readFileSync(join(root, 'src/data/turkey-map.json'), 'utf8')) as ProvinceShapes;
const contains = createProvinceContains(map);

// Kayıtlardaki kaynak adları kaynak kütüğünde bulunmalı.
const sourceNames = new Set(getSourceRegistry().keys());

let files: string[];
try {
  files = readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort();
} catch {
  console.error(`Klasör okunamadı: ${dir}`);
  process.exit(1);
}

if (files.length === 0) {
  console.log(`Atlas dosyası yok: ${dir}`);
  process.exit(0);
}

let errorTotal = 0;
let warningTotal = 0;
// Uyarı kuralı → sayı.
const warningsByRule = new Map<string, number>();

// "places[0] (23-x).kind: ileti" → "ileti"; kayda göre değişen parçalar (kimlik, sayı) atılır.
function ruleOf(message: string): string {
  return message
    .slice(message.indexOf(': ') + 2)
    .replace(/^\S+ kaydına/, 'başka kayda')
    .replace(/ \(\d+ m\)$| \(\d+\/\d+\)$/, '');
}

for (const name of files) {
  const path = join(dir, name);
  let data: unknown;
  let errors: string[];
  let warnings: string[] = [];
  let summary = '';
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
    const result = validateAtlas(data, plates, { contains, sourceNames });
    errors = result.errors;
    warnings = result.warnings;
    const c = result.counts;
    summary = `yer ${c.places}, lezzet ${c.foods}, mekân ${c.venues} (koordinatsız mekân ${c.venuesWithoutCoords})`;
    // Dosya adı "<plaka>-" ile başlamalı.
    const province = (data as { province?: unknown } | null)?.province;
    if (Number.isInteger(province) && !basename(name).startsWith(`${String(province)}-`)) {
      errors = [...errors, `Dosya adı: "${String(province)}-" ile başlamalı`];
    }
  } catch (error) {
    errors = [`Dosya okunamadı ya da JSON değil: ${(error as Error).message}`];
  }

  console.log(`\n${name}`);
  if (summary) console.log(`  Sayılar: ${summary}`);
  console.log(`  Hata: ${errors.length}, uyarı: ${warnings.length}`);
  for (const message of errors) console.log(`  HATA   ${message}`);
  for (const message of warnings) {
    console.log(`  UYARI  ${message}`);
    const rule = ruleOf(message);
    warningsByRule.set(rule, (warningsByRule.get(rule) ?? 0) + 1);
  }
  errorTotal += errors.length;
  warningTotal += warnings.length;
}

if (warningsByRule.size > 0) {
  console.log('\nUyarılar, kurala göre:');
  for (const [rule, count] of [...warningsByRule].sort((a, b) => b[1] - a[1])) console.log(`  ${count}  ${rule}`);
}
console.log(`\nToplam: ${files.length} dosya, ${errorTotal} hata, ${warningTotal} uyarı`);
process.exit(errorTotal > 0 ? 1 : 0);
