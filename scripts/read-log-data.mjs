// İndirilen bir GitHub Actions iş günlüğünden (job log), fetch-youtube.mjs --print-data ile yazılmış
// kodlanmış veri bloğunu çözer. Yapıt (artifact) indirilemeyen ortamlarda veriyi almak içindir.
// Günlükte birden çok blok varsa sonuncusu alınır; sha256 özeti tutmazsa hata verir.
// Ağa çıkmaz. Günlük dosyası okunduktan sonra silinmeli; veri en çok 30 gün saklanır.
// Kullanım: node scripts/read-log-data.mjs <günlük-dosyası> [--out <json-dosyası> | --out-dir <klasör>]
//   --out verilirse çözülen JSON olduğu gibi dosyaya yazılır (klasör yoksa açılır); verilmezse ekrana yazılır.
//   --out-dir verilirse veri il il ayrılır ve her il <klasör>/<plaka>.json olarak yazılır: çok illi çalışmanın
//   birleşik bloğunda her il, tek il bloğunda o il (dosyalar tek il çıktısıyla aynı biçimdedir).
import { Buffer } from 'node:buffer';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { decodeFromLog } from './youtube/log-transfer.mjs';
import { splitProvinces } from './youtube/batch.mjs';

const USAGE = 'Kullanım: node scripts/read-log-data.mjs <günlük-dosyası> [--out <json-dosyası> | --out-dir <klasör>]';

function fail(message) {
  console.error(`Hata: ${message}`);
  process.exit(1);
}

let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      'out-dir': { type: 'string' },
    },
  });
} catch (error) {
  fail(`${error.message}\n${USAGE}`);
}

const { values, positionals } = parsed;
if (positionals.length !== 1) {
  fail(`tek bir günlük dosyası verilmeli\n${USAGE}`);
}
if (values.out !== undefined && values['out-dir'] !== undefined) {
  fail(`--out ile --out-dir birlikte verilemez\n${USAGE}`);
}
const logFile = positionals[0];

let text;
try {
  text = readFileSync(logFile, 'utf8');
} catch (error) {
  fail(`günlük dosyası okunamadı: ${logFile} (${error.message})`);
}

let data;
try {
  data = decodeFromLog(text);
} catch (error) {
  fail(`${logFile}: ${error.message}`);
}

const pretty = (value) => `${JSON.stringify(value, null, 2)}\n`;

if (values['out-dir'] !== undefined) {
  let parts;
  try {
    parts = splitProvinces(data);
  } catch (error) {
    fail(`${logFile}: ${error.message}`);
  }
  try {
    mkdirSync(values['out-dir'], { recursive: true });
    for (const { plate, data: provinceData } of parts) {
      const path = join(values['out-dir'], `${plate}.json`);
      const body = pretty(provinceData);
      writeFileSync(path, body, 'utf8');
      console.log(`Çözülen veri yazıldı: ${path} (${Buffer.byteLength(body, 'utf8')} bayt)`);
    }
  } catch (error) {
    fail(`çıktı klasörüne yazılamadı: ${values['out-dir']} (${error.message})`);
  }
} else if (values.out) {
  const body = pretty(data);
  try {
    mkdirSync(dirname(values.out), { recursive: true });
    writeFileSync(values.out, body, 'utf8');
  } catch (error) {
    fail(`çıktı dosyası yazılamadı: ${values.out} (${error.message})`);
  }
  console.log(`Çözülen veri yazıldı: ${values.out} (${Buffer.byteLength(body, 'utf8')} bayt)`);
} else {
  process.stdout.write(pretty(data));
}
