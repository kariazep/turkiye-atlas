// Durum satırını konuyu düzenleyebilen biri değiştirebilir. Okunup kabul edilen hiçbir durum konunun yazılmasını düşürmemelidir:
// düşürseydi satır yenilenmez, sonraki her çalışma da aynı yerde kalırdı. Rastgele durumlarla sınanır; tohum sabittir.
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { getSourceRegistry } from '../../src/data/sources.ts';
import { readAtlasDir } from '../lib/atlas-dir.ts';
import { issueBody, issueComment, runSummary, stateInput } from './issue.mjs';
import { collectAddresses } from './links.mjs';
import { CLOSED_TAGS } from './osm.mjs';
import { atlasRecords } from './records.ts';
import { buildResult } from './result.mjs';
import { findStateLine, readStateLine } from './state.mjs';

// Küçük bir atlas: iki ilin gerçek kayıtları ve adayları, kütüğün ilk on adresi.
const records = atlasRecords(readAtlasDir('src/data/atlas')).filter(({ plate }) => plate === 23 || plate === 62);
const keys = new Set(records.map(({ key }) => key));
const candidates = JSON.parse(readFileSync('data-raw/kimlik/osm-adaylari.json', 'utf8'))
  .records.filter(({ key }) => keys.has(key))
  .map((row, index) => (index === 0 ? { ...row, kapali: true } : row));
// Denetim kapalı işaretli adaya bakmaz: sayılmaz, bulgu da vermez. Eski durum satırında ise geçebilir.
const watched = candidates.filter(({ kapali }) => kapali !== true);
const addresses = collectAddresses([...getSourceRegistry().values()], records).slice(0, 10);

// Sabit tohumlu üreteç (mulberry32).
function randomSource(seed) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
  const chance = (share) => next() < share;
  const pick = (list) => list[Math.floor(next() * list.length)];
  const some = (max, make) => Array.from({ length: Math.floor(next() * (max + 1)) }, make);
  return { chance, pick, some };
}

const REASONS = ['missing', 'moved', 'renamed', ...CLOSED_TAGS.map((tag) => `closed:${tag}`)];
const CODES = [404, 410, 'ENOTFOUND'];
const MONTHS = ['2025-06', '2027-01', '2027-02', '2027-03', '2030-01'];
const JUNK = [null, true, -1, 0, 1, 2, 200, 1.5, 1e21, '', '@biri', '2027-13', '2027-02', '2027-02-31', 'osm|moved|yer:23-x', 'links|gone|https://x.example/', 'https://x.example/', [], [[]], {}];

// Biçimi doğru bir durumun satırları; içinde artık izlenmeyen hedefler de vardır. consistent değilse kaymanın metresi ve
// bağlantı bulgusunun adres satırı eksik olabilir.
function randomRows({ chance, pick, some }, consistent) {
  const recordKeys = [...candidates, ...records.slice(0, 20)].map(({ key }) => key).concat('yer:23-silinen-kayit', 'mekan:99-olmayan-il');
  const urls = [...addresses.map(({ url }) => url), 'https://eski.example/'];
  const life = () => [pick(MONTHS), chance(0.7) ? 0 : pick(MONTHS), chance(0.3) ? 1 : 0];
  const findings = new Map();
  const gone = new Map();
  for (const url of some(6, () => pick(urls))) gone.set(url, [url, `${pick(MONTHS)}-03`, pick(CODES), chance(0.6) ? 1 : 0]);
  for (const reason of some(12, () => pick(REASONS))) {
    const key = `osm|${reason}|${pick(recordKeys)}`;
    findings.set(key, [key, ...life(), reason === 'moved' ? pick(consistent ? [201, 350, 12_400] : [0, 1, 200, 201]) : 0]);
  }
  for (const target of some(12, () => pick(recordKeys))) findings.set(`shelf|stale|${target}`, [`shelf|stale|${target}`, ...life(), 0]);
  for (const url of some(4, () => pick(urls))) {
    const key = `links|gone|${url}`;
    findings.set(key, [key, ...life(), 0]);
    if (consistent || chance(0.3)) gone.set(url, [url, '2027-01-03', pick(CODES), 1]);
  }
  return [pick([null, ...MONTHS]), pick([null, ...MONTHS]), [...findings.values()], [...gone.values()]];
}

// Rastgele bir yaprağı anlamsız bir değerle değiştirir.
function spoil(rows, { chance, pick }) {
  let parent = rows;
  for (;;) {
    const index = pick([...parent.keys()]);
    if (Array.isArray(parent[index]) && parent[index].length > 0 && chance(0.95)) parent = parent[index];
    else {
      parent[index] = pick(JUNK);
      return rows;
    }
  }
}

const pack = (rows) => `<!-- aylik-kontrol-durum:1 ${deflateRawSync(JSON.stringify(rows)).toString('base64')} -->`;

// Bir ayın denetimleri: her biri ya okunamadı ya da rastgele bulgular verdi.
function randomChecks({ chance, pick }) {
  const unread = { status: 'unread', reason: 'time-limit', answered: false };
  const finding = ({ key }) => {
    const [reason, tag] = pick(REASONS).split(':');
    return { record: key, reason, ...(tag && { tag }), ...(reason === 'moved' && { meters: pick([201, 350, 12_400]) }) };
  };
  const outcome = () => pick([{ outcome: 'ok' }, { outcome: 'unreachable', kind: 'refused' }, ...CODES.map((code) => ({ outcome: 'gone', code }))]);
  const counts = { records: watched.length, elements: watched.length, missingElements: 0 };
  return {
    osm: chance(0.4) ? { ...unread, counts, findings: [] } : { status: 'read', reason: null, answered: true, counts, findings: watched.filter(() => chance(0.2)).map(finding) },
    links: chance(0.4) ? { ...unread, outcomes: new Map() } : { status: 'read', reason: null, answered: true, outcomes: new Map(addresses.map(({ url }) => [url, outcome()])) },
  };
}

describe('rastgele durum satırları', () => {
  it('okunan her durumdan, art arda üç ay, gövde, yorum ve özet yazılır; yazılan durum geri okunur', () => {
    const random = randomSource(18);
    const seen = { accepted: 0, broken: 0, openLinks: 0, moved: 0 };
    for (let round = 0; round < 200; round += 1) {
      const rows = randomRows(random, random.chance(0.7));
      const line = pack(random.chance(0.2) ? spoil(rows, random) : rows);
      const { state, reset } = readStateLine(line);
      seen[reset ?? 'accepted'] += 1;
      if (state.findings.some(({ key, fixed }) => key.startsWith('links|') && fixed === null)) seen.openLinks += 1;
      if (state.findings.some(({ key }) => key.startsWith('osm|moved|'))) seen.moved += 1;

      let body = line;
      for (const today of ['2027-02-03', '2027-03-03', '2027-04-03']) {
        const { state: stateLine, checked: marks } = stateInput(body);
        const result = buildResult({ today, records, candidates, addresses, ...randomChecks(random), stateLine, marks });
        body = issueBody(result);
        expect(readStateLine(findStateLine(body))).toEqual({ state: result.state.next, reset: null });
        expect(issueComment(result)).toMatch(/^\S+ 2027: yeni \d+, düzelen \d+, süren \d+\.$/);
        expect(runSummary(result, 'yaz')).toMatch(/^## Aylık kontrol: /);
        // Satırların bir bölümünün kutusu işaretlenir.
        body = body.replaceAll('- [ ] ', (box) => (random.chance(0.3) ? '- [x] ' : box));
      }
    }
    // Üreteç iki yolu da, cümlesi duruma bağlı bulguları da gerçekten dener.
    expect(seen.accepted).toBeGreaterThan(60);
    expect(seen.broken).toBeGreaterThan(40);
    expect(seen.openLinks).toBeGreaterThan(20);
    expect(seen.moved).toBeGreaterThan(20);
  });
});
