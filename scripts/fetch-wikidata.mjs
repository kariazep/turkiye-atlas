// Bir ilin koordinatlı Wikidata öğelerini (SPARQL) çeker ve ham başvuru verisi olarak yazar.
// Uygulamaya paketlenmez. GitHub Actions'taki "Harita verisi çek" iş akışında çalışır.
// Kullanım: node scripts/fetch-wikidata.mjs --iso TR-23 --out data-raw/wikidata/23.json [--print-query]
// --print-query: sorguları yazdırır ve ağa çıkmadan çıkar.
// Çekim iki aşamalıdır (büyük illerde sorgu servisinin süre sınırına takılmamak için):
// önce ilin koordinatlı öğelerinin kimlik ve koordinat listesi (başarısızsa il alt birimlerine bölünür),
// sonra 200'lük öbeklerle etiket, açıklama ve tür (başarısız öbek ikiye bölünür).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import {
  buildDetailQuery,
  buildProvinceQuery,
  buildShallowQuery,
  buildSplitChildrenQuery,
  buildSubtreeQuery,
} from './lib/wikidata.mjs';
import { runSparql } from './lib/wikidata-client.mjs';
import { fetchProvinceItems } from './lib/wikidata-fetch.mjs';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const USER_AGENT = 'turkiye-atlasi-veri/0.1';
const ATTRIBUTION = 'Wikidata, CC0 1.0';

function fail(message) {
  console.error(`Hata: ${message}`);
  process.exit(1);
}

const { values } = parseArgs({
  options: {
    iso: { type: 'string' },
    out: { type: 'string' },
    'print-query': { type: 'boolean', default: false },
  },
});

if (!values.iso || !/^TR-\d{2}$/.test(values.iso)) fail('--iso "TR-23" biçiminde olmalı');
if (!values.out) fail('--out çıktı dosyası yolu verilmeli');
const iso = values.iso;
const out = values.out;

if (values['print-query']) {
  console.log('// 1. il öğesi');
  console.log(buildProvinceQuery(iso));
  console.log('// 2. liste: kökün alt ağacı (örnek kimlik)');
  console.log(buildSubtreeQuery('Q1'));
  console.log('// 3. bölme yedeği: kök ve doğrudan çocuklar (örnek kimlik)');
  console.log(buildShallowQuery('Q1'));
  console.log('// 4. bölme yedeği: içinde öğe bulunan doğrudan çocuklar (örnek kimlik)');
  console.log(buildSplitChildrenQuery('Q1'));
  console.log('// 5. ayrıntı: kimlik öbeği (örnek kimlikler)');
  console.log(buildDetailQuery(['Q1', 'Q2']));
  process.exit(0);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const runQuery = (query) => runSparql({ query, userAgent: USER_AGENT, endpoint: ENDPOINT, sleepImpl: sleep });

const collator = new Intl.Collator('tr-TR', { sensitivity: 'base' });

let items;
let stats;
try {
  ({ items, stats } = await fetchProvinceItems({ iso, runQuery, sleep, log: console.log }));
} catch (error) {
  fail(`Wikidata çekimi başarısız: ${error.message}`);
}
if (items.length === 0) fail(`${iso} için hiç öğe bulunamadı`);

// Türkçe alfabe sırası; aynı adlarda Wikidata kimliğiyle sabit sıra.
items.sort((a, b) => collator.compare(a.label, b.label) || a.qid.localeCompare(b.qid));

const output = {
  attribution: ATTRIBUTION,
  fetchedOn: new Date().toISOString().slice(0, 10),
  iso,
  count: items.length,
  items,
};

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(
  `${iso}: ${items.length} Wikidata öğesi yazıldı → ${out} (${stats.listRows} liste satırı, ${stats.detailBatches} ayrıntı öbeği, ${stats.requests} istek)`,
);
