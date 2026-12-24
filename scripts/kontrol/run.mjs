// Aylık kontrol: atlasta hangi kaydın eskidiğini söyleyen bulgu listesi. Üç denetim: OpenStreetMap'te silinen ya da değişen öğe,
// açılmayan kaynak adresi, raf ömrü dolan kayıt. Depodaki dosyaları yalnızca okur; tek çıktısı <klasör>/sonuc.json'dır.
// Kullanım: npm run check:monthly -- --out <klasör> --state <dosya>
//   --state: { "state": "<!-- aylik-kontrol-durum:… -->" | null, "checked": ["<kısa özet>", …] }
//   state: konunun gövdesindeki durum satırı (yoksa null); checked: işaretli kutuların kısa özetleri. Dosyada okuma adımının
//   yazma adımına bıraktığı bir alan daha olabilir (issue); burada kullanılmaz.
// Okunamayan denetim hata değildir, sonuçta yazar; çıkış kodu yalnızca betik ya da girdi hatasında 1'dir.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { getSourceRegistry } from '../../src/data/sources.ts';
import { readAtlasDir } from '../lib/atlas-dir.ts';
import { realClock, turkeyDate } from './clock.mjs';
import { checkLinks, collectAddresses } from './links.mjs';
import { checkOsm, parseCandidates } from './osm.mjs';
import { atlasRecords } from './records.ts';
import { createRequest } from './request.mjs';
import { buildResult } from './result.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const ATLAS_DIR = join(root, 'src/data/atlas');
const CANDIDATES_PATH = join(root, 'data-raw/kimlik/osm-adaylari.json');
export const RESULT_FILE = 'sonuc.json';

// Bozuk girdi hatadır, boş durum sayılmaz: yoksa "baktım"lar boş durumla ezilirdi.
function readStateFile(path) {
  const { state, checked } = JSON.parse(readFileSync(path, 'utf8'));
  const valid =
    (state === null || typeof state === 'string') && Array.isArray(checked) && checked.every((item) => typeof item === 'string');
  if (!valid) throw new Error('--state dosyası { "state": metin ya da null, "checked": [metin, …] } olmalı');
  return { stateLine: state, marks: checked };
}

// Komutun tamamı. Ağ, saat ve kimlik dosyası testlerde dışarıdan verilir.
export async function runMonthlyCheck(argv, deps = {}) {
  const { clock = realClock, fetchImpl = fetch, request = createRequest(), candidatesPath = CANDIDATES_PATH, log = console.log } = deps;
  const { values } = parseArgs({ args: argv, options: { out: { type: 'string' }, state: { type: 'string' } } });
  if (!values.out) throw new Error('--out çıktı klasörü verilmeli');
  if (!values.state) throw new Error('--state durum dosyası verilmeli');

  const { stateLine, marks } = readStateFile(values.state);
  const records = atlasRecords(readAtlasDir(ATLAS_DIR));
  const candidates = parseCandidates(JSON.parse(readFileSync(candidatesPath, 'utf8')));
  const addresses = collectAddresses([...getSourceRegistry().values()], records);
  const today = turkeyDate(clock.now());

  const [osm, links] = await Promise.all([
    checkOsm({ candidates, names: new Map(records.map(({ key, name }) => [key, name])), clock, fetchImpl, log }),
    checkLinks({ urls: addresses.map(({ url }) => url), clock, request }),
  ]);
  const result = buildResult({ today, records, candidates, addresses, osm, links, stateLine, marks });

  mkdirSync(values.out, { recursive: true });
  writeFileSync(join(values.out, RESULT_FILE), `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  for (const [name, { status, reason, counts }] of Object.entries(result.checks)) {
    log(`${name}: ${status === 'read' ? 'okundu' : `okunamadı (${reason})`} ${JSON.stringify(counts)}`);
  }
  log(`Bulgular: ${JSON.stringify(result.totals)}; bekleyen adres: ${result.pending.length}`);
  return result;
}

// Testten içe aktarılınca çalışmaz.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await runMonthlyCheck(process.argv.slice(2));
  } catch (error) {
    console.error(`Hata: ${error.message}`);
    // Öteki denetimin süren istekleri beklenmez.
    process.exit(1);
  }
}
