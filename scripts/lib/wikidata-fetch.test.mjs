import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildDetailQuery,
  buildProvinceQuery,
  buildShallowQuery,
  buildSplitChildrenQuery,
  buildSubtreeQuery,
} from './wikidata.mjs';
import { fetchProvinceItems } from './wikidata-fetch.mjs';

const uri = (qid) => `http://www.wikidata.org/entity/${qid}`;
const ok = (bindings) => ({ ok: true, bindings });
const FAIL = { ok: false, reason: 'HTTP 500: zaman aşımı' };
const listRow = (qid, coord) => ({ item: { value: uri(qid) }, coord: { value: coord } });
const detailRow = (qid, label, inst, description) => ({
  item: { value: uri(qid) },
  ...(label ? { itemLabel: { value: label } } : {}),
  ...(description ? { itemDescription: { value: description } } : {}),
  ...(inst ? { instLabel: { value: inst } } : {}),
});
const province = (...qids) => ok(qids.map((qid) => ({ il: { value: uri(qid) } })));
const children = (...qids) => ok(qids.map((qid) => ({ child: { value: uri(qid) } })));

// Sorgu metnine göre yanıt veren sahte çalıştırıcı. Değer bir dizi ise sırayla verilir.
// Tanımsız sorguda test başarısız olur; ayrıntı sorguları için handler işlevi verilebilir.
function fakeRunner(script, detailHandler) {
  const queries = [];
  const queues = new Map(Object.entries(script).map(([query, value]) => [query, Array.isArray(value) ? [...value] : [value]]));
  const runQuery = async (query) => {
    queries.push(query);
    if (queues.has(query)) {
      const queue = queues.get(query);
      const next = queue.length > 1 ? queue.shift() : queue[0];
      return next;
    }
    if (detailHandler && query.includes('?itemLabel')) {
      const qids = [...query.matchAll(/wd:(Q\d+)/g)].map((match) => match[1]);
      return detailHandler(qids);
    }
    throw new Error(`beklenmeyen sorgu:\n${query}`);
  };
  return { runQuery, queries };
}

function run(runQuery, extra = {}) {
  const waits = [];
  const logs = [];
  const promise = fetchProvinceItems({
    iso: 'TR-34',
    runQuery,
    sleep: async (ms) => void waits.push(ms),
    log: (line) => logs.push(line),
    ...extra,
  });
  return { promise, waits, logs };
}

const ROOT = 'Q100';

describe('fetchProvinceItems', () => {
  it('(a) tek liste sorgusu ve iki ayrıntı öbeği birleşir; alan sırası doğru', async () => {
    const { runQuery, queries } = fakeRunner({
      [buildProvinceQuery('TR-34')]: province(ROOT),
      [buildSubtreeQuery(ROOT)]: ok([
        listRow('Q3', 'Point(29.0 41.0)'),
        listRow('Q1', 'Point(28.9 41.1)'),
        listRow('Q2', 'Point(29.1 40.9)'),
      ]),
      [buildDetailQuery(['Q1', 'Q2'])]: ok([
        detailRow('Q1', 'Ayasofya', 'müze', 'İstanbul’da yapı'),
        detailRow('Q1', 'Ayasofya', 'cami', 'İstanbul’da yapı'),
        detailRow('Q1', 'Ayasofya', 'müze'),
        detailRow('Q2', 'Kız Kulesi'),
      ]),
      [buildDetailQuery(['Q3'])]: ok([detailRow('Q3', 'Galata Kulesi', 'kule')]),
    });
    const { promise } = run(runQuery, { batchSize: 2, minBatchSize: 1 });
    const { items, stats } = await promise;
    expect(items).toEqual([
      { qid: 'Q1', label: 'Ayasofya', description: 'İstanbul’da yapı', lat: 41.1, lon: 28.9, instanceOf: ['cami', 'müze'] },
      { qid: 'Q2', label: 'Kız Kulesi', lat: 40.9, lon: 29.1, instanceOf: [] },
      { qid: 'Q3', label: 'Galata Kulesi', lat: 41, lon: 29, instanceOf: ['kule'] },
    ]);
    expect(Object.keys(items[0])).toEqual(['qid', 'label', 'description', 'lat', 'lon', 'instanceOf']);
    expect(Object.keys(items[1])).toEqual(['qid', 'label', 'lat', 'lon', 'instanceOf']);
    expect(stats).toMatchObject({ listRows: 3, listMode: 'single', detailBatches: 2, requests: 4 });
    expect(queries).toHaveLength(4);
  });

  it('(b) liste başarısızsa kök ve doğrudan çocuklar ile iki çocuk alt ağacı sorulur; öğeler tekilleşir', async () => {
    const { runQuery, queries } = fakeRunner(
      {
        [buildProvinceQuery('TR-34')]: province(ROOT),
        [buildSubtreeQuery(ROOT)]: FAIL,
        [buildShallowQuery(ROOT)]: ok([listRow(ROOT, 'Point(29 41)'), listRow('Q10', 'Point(28 41)'), listRow('Q20', 'Point(30 41)')]),
        [buildSplitChildrenQuery(ROOT)]: children('Q20', 'Q10'),
        [buildSubtreeQuery('Q10')]: ok([listRow('Q10', 'Point(28 41)'), listRow('Q11', 'Point(28.1 41.1)'), listRow('Q5', 'Point(28.2 41.2)')]),
        [buildSubtreeQuery('Q20')]: ok([listRow('Q20', 'Point(30 41)'), listRow('Q5', 'Point(28.2 41.2)')]),
      },
      (qids) => ok(qids.map((qid) => detailRow(qid, `Ad ${qid}`))),
    );
    const { promise, logs } = run(runQuery);
    const { items, stats } = await promise;
    expect(items.map((item) => item.qid)).toEqual(['Q5', 'Q10', 'Q11', 'Q20', 'Q100']);
    expect(stats.listMode).toBe('split');
    expect(stats.listRows).toBe(8);
    // Çocuklar kimlik sırasıyla listelenir.
    expect(queries.indexOf(buildSubtreeQuery('Q10'))).toBeLessThan(queries.indexOf(buildSubtreeQuery('Q20')));
    expect(logs.some((line) => line.includes('Q100') && line.includes('bölünüyor'))).toBe(true);
    expect(logs).toContain('Liste: 8 satır (bölünmüş), 5 kimlik.');
  });

  it('(c) çocuk alt ağacı da başarısızsa bir düzey daha bölünür', async () => {
    const { runQuery, queries } = fakeRunner(
      {
        [buildProvinceQuery('TR-34')]: province(ROOT),
        [buildSubtreeQuery(ROOT)]: FAIL,
        [buildShallowQuery(ROOT)]: ok([listRow('Q10', 'Point(28 41)')]),
        [buildSplitChildrenQuery(ROOT)]: children('Q10'),
        [buildSubtreeQuery('Q10')]: FAIL,
        [buildShallowQuery('Q10')]: ok([listRow('Q10', 'Point(28 41)'), listRow('Q11', 'Point(28.1 41)')]),
        [buildSplitChildrenQuery('Q10')]: children('Q11'),
        [buildSubtreeQuery('Q11')]: ok([listRow('Q11', 'Point(28.1 41)'), listRow('Q12', 'Point(28.2 41)')]),
      },
      (qids) => ok(qids.map((qid) => detailRow(qid, `Ad ${qid}`))),
    );
    const { promise } = run(runQuery);
    const { items, stats } = await promise;
    expect(items.map((item) => item.qid)).toEqual(['Q10', 'Q11', 'Q12']);
    expect(stats.splits).toBe(2);
    expect(queries).toContain(buildShallowQuery('Q10'));
  });

  it('(d) bölme derinliği aşılınca kimliği ve nedeni yazan hata fırlatır', async () => {
    const { runQuery } = fakeRunner({
      [buildProvinceQuery('TR-34')]: province(ROOT),
      [buildSubtreeQuery(ROOT)]: FAIL,
      [buildShallowQuery(ROOT)]: ok([]),
      [buildSplitChildrenQuery(ROOT)]: children('Q10'),
      [buildSubtreeQuery('Q10')]: FAIL,
    });
    const { promise } = run(runQuery, { maxSplitDepth: 1 });
    await expect(promise).rejects.toThrow(/Q10 listesi başarısız \(HTTP 500: zaman aşımı\).*derinliği sınırına \(1\)/);
  });

  it('bölme yedeği sorgusu başarısızsa hata fırlatır', async () => {
    const { runQuery } = fakeRunner({
      [buildProvinceQuery('TR-34')]: province(ROOT),
      [buildSubtreeQuery(ROOT)]: FAIL,
      [buildShallowQuery(ROOT)]: ok([]),
      [buildSplitChildrenQuery(ROOT)]: FAIL,
    });
    const { promise } = run(runQuery);
    await expect(promise).rejects.toThrow(/Q100 alt birim sorgusu başarısız/);
  });

  it('aynı kimlik ikinci kez listelenmez ya da bölünmez (P131 döngüsü)', async () => {
    const { runQuery, queries } = fakeRunner(
      {
        [buildProvinceQuery('TR-34')]: province(ROOT),
        [buildSubtreeQuery(ROOT)]: FAIL,
        [buildShallowQuery(ROOT)]: ok([listRow('Q10', 'Point(28 41)')]),
        [buildSplitChildrenQuery(ROOT)]: children('Q10'),
        [buildSubtreeQuery('Q10')]: FAIL,
        [buildShallowQuery('Q10')]: ok([listRow('Q10', 'Point(28 41)')]),
        // Döngü: Q10'un çocuğu yine kök.
        [buildSplitChildrenQuery('Q10')]: children(ROOT),
      },
      (qids) => ok(qids.map((qid) => detailRow(qid, `Ad ${qid}`))),
    );
    const { promise } = run(runQuery);
    const { items } = await promise;
    expect(items.map((item) => item.qid)).toEqual(['Q10']);
    expect(queries.filter((query) => query === buildSubtreeQuery(ROOT))).toHaveLength(1);
  });

  it('(e) başarısız ayrıntı öbeği ikiye bölünür ve başarır', async () => {
    const qids = Array.from({ length: 20 }, (_, index) => `Q${index + 1}`);
    const { runQuery } = fakeRunner(
      {
        [buildProvinceQuery('TR-34')]: province(ROOT),
        [buildSubtreeQuery(ROOT)]: ok(qids.map((qid) => listRow(qid, 'Point(29 41)'))),
      },
      (batch) => (batch.length > 10 ? FAIL : ok(batch.map((qid) => detailRow(qid, `Ad ${qid}`)))),
    );
    const { promise, logs } = run(runQuery, { batchSize: 20, minBatchSize: 10 });
    const { items, stats } = await promise;
    expect(items).toHaveLength(20);
    expect(items.every((item) => item.label === `Ad ${item.qid}`)).toBe(true);
    expect(stats.detailBatches).toBe(2);
    expect(logs.some((line) => line.includes('20 kimlik') && line.includes('ikiye bölünüyor'))).toBe(true);
  });

  it('(f) tek kimlikli öbek de başarısızsa hata fırlatır', async () => {
    const qids = Array.from({ length: 4 }, (_, index) => `Q${index + 1}`);
    const { runQuery, queries } = fakeRunner(
      {
        [buildProvinceQuery('TR-34')]: province(ROOT),
        [buildSubtreeQuery(ROOT)]: ok(qids.map((qid) => listRow(qid, 'Point(29 41)'))),
      },
      () => FAIL,
    );
    const { promise } = run(runQuery, { batchSize: 4 });
    await expect(promise).rejects.toThrow(/1 kimlikli ayrıntı öbeği başarısız \(Q1…\): HTTP 500/);
    // 4 → 2 → 1: il, liste, 4'lük, 2'lik ve 1'lik öbek.
    expect(queries.slice(2)).toEqual([buildDetailQuery(qids), buildDetailQuery(['Q1', 'Q2']), buildDetailQuery(['Q1'])]);
  });

  it('küçük son öbek geçici hatada yarılarına bölünür ve başarır (3 → 2 + 1)', async () => {
    const qids = ['Q1', 'Q2', 'Q3'];
    const { runQuery, queries } = fakeRunner({
      [buildProvinceQuery('TR-34')]: province(ROOT),
      [buildSubtreeQuery(ROOT)]: ok(qids.map((qid) => listRow(qid, 'Point(29 41)'))),
      [buildDetailQuery(qids)]: FAIL,
      [buildDetailQuery(['Q1', 'Q2'])]: ok([detailRow('Q1', 'A'), detailRow('Q2', 'B')]),
      [buildDetailQuery(['Q3'])]: ok([detailRow('Q3', 'C')]),
    });
    const { promise, logs } = run(runQuery);
    const { items, stats } = await promise;
    expect(items.map((item) => [item.qid, item.label])).toEqual([
      ['Q1', 'A'],
      ['Q2', 'B'],
      ['Q3', 'C'],
    ]);
    expect(stats.detailBatches).toBe(2);
    expect(queries.slice(2)).toEqual([buildDetailQuery(qids), buildDetailQuery(['Q1', 'Q2']), buildDetailQuery(['Q3'])]);
    expect(logs.some((line) => line.includes('3 kimlik') && line.includes('ikiye bölünüyor'))).toBe(true);
  });

  it('(g) ayrıntı satırı gelmeyen kimlik atılmaz: label = kimlik, instanceOf = []', async () => {
    const { runQuery } = fakeRunner({
      [buildProvinceQuery('TR-34')]: province(ROOT),
      [buildSubtreeQuery(ROOT)]: ok([listRow('Q1', 'Point(29 41)'), listRow('Q2', 'Point(30 41)')]),
      [buildDetailQuery(['Q1', 'Q2'])]: ok([detailRow('Q1', 'Ayasofya')]),
    });
    const { items } = await run(runQuery).promise;
    expect(items[1]).toEqual({ qid: 'Q2', label: 'Q2', lat: 41, lon: 30, instanceOf: [] });
  });

  it('(h) kimlik başına ilk geçerli koordinat tutulur, geçersiz satır atlanır', async () => {
    const { runQuery } = fakeRunner({
      [buildProvinceQuery('TR-34')]: province(ROOT),
      [buildSubtreeQuery(ROOT)]: ok([
        listRow('Q1', 'Point(x y)'),
        listRow('Q1', 'Point(29 41)'),
        listRow('Q1', 'Point(30 42)'),
        listRow('Q2', 'bozuk'),
      ]),
      [buildDetailQuery(['Q1'])]: ok([detailRow('Q1', 'Ayasofya')]),
    });
    const { items } = await run(runQuery).promise;
    expect(items).toEqual([{ qid: 'Q1', label: 'Ayasofya', lat: 41, lon: 29, instanceOf: [] }]);
  });

  it('(i) il kimliği çözülemezse hata fırlatır', async () => {
    const { runQuery } = fakeRunner({ [buildProvinceQuery('TR-34')]: ok([]) });
    await expect(run(runQuery).promise).rejects.toThrow('TR-34 için il öğesi bulunamadı');
  });

  it('il öğesi sorgusu başarısızsa hata fırlatır', async () => {
    const { runQuery } = fakeRunner({ [buildProvinceQuery('TR-34')]: FAIL });
    await expect(run(runQuery).promise).rejects.toThrow(/TR-34 il öğesi sorgusu başarısız/);
  });

  it('birden çok il öğesi varsa hepsi kök olarak işlenir', async () => {
    const { runQuery } = fakeRunner({
      [buildProvinceQuery('TR-34')]: province('Q100', 'Q200'),
      [buildSubtreeQuery('Q100')]: ok([listRow('Q1', 'Point(29 41)')]),
      [buildSubtreeQuery('Q200')]: ok([listRow('Q1', 'Point(29 41)'), listRow('Q2', 'Point(30 41)')]),
      [buildDetailQuery(['Q1', 'Q2'])]: ok([detailRow('Q1', 'A'), detailRow('Q2', 'B')]),
    });
    const { items, stats } = await run(runQuery).promise;
    expect(items.map((item) => item.qid)).toEqual(['Q1', 'Q2']);
    expect(stats.roots).toEqual(['Q100', 'Q200']);
  });

  it('(j) istekler arasında beklenir, ilk istekten önce beklenmez', async () => {
    const { runQuery } = fakeRunner({
      [buildProvinceQuery('TR-34')]: province(ROOT),
      [buildSubtreeQuery(ROOT)]: ok([listRow('Q1', 'Point(29 41)')]),
      [buildDetailQuery(['Q1'])]: ok([detailRow('Q1', 'A')]),
    });
    const { promise, waits } = run(runQuery, { betweenMs: 1234 });
    const { stats } = await promise;
    expect(stats.requests).toBe(3);
    expect(waits).toEqual([1234, 1234]);
  });

  it('ayrıntı öbekleri kimliğin sayısal değerine göre sıralanır', async () => {
    const { runQuery, queries } = fakeRunner(
      {
        [buildProvinceQuery('TR-34')]: province(ROOT),
        [buildSubtreeQuery(ROOT)]: ok([listRow('Q10', 'Point(29 41)'), listRow('Q9', 'Point(29 41)'), listRow('Q100', 'Point(29 41)')]),
      },
      (batch) => ok(batch.map((qid) => detailRow(qid, qid))),
    );
    await run(runQuery, { batchSize: 2, minBatchSize: 1 }).promise;
    expect(queries.slice(2)).toEqual([buildDetailQuery(['Q9', 'Q10']), buildDetailQuery(['Q100'])]);
  });
});

// Betiğin uçtan uca yolları: global fetch, betik başlamadan önce yüklenen bir modülle sahtesiyle değiştirilir; ağa çıkılmaz.
describe('fetch-wikidata.mjs', () => {
  let dir;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'atlas-wikidata-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function runScript(fakeFetchSource, args) {
    const preload = `data:text/javascript,${encodeURIComponent(`globalThis.fetch = ${fakeFetchSource};`)}`;
    return spawnSync(process.execPath, ['--import', preload, 'scripts/fetch-wikidata.mjs', ...args], { encoding: 'utf8' });
  }

  it('hiçbir yol sonuç vermezse "Hata:" iletisiyle sıfır olmayan kodla çıkar, dosya yazmaz', () => {
    const out = join(dir, 'alt', '34.json');
    const result = runScript(`async () => new Response('java.util.concurrent.TimeoutException', { status: 500 })`, [
      '--iso',
      'TR-34',
      '--out',
      out,
    ]);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/^Hata: Wikidata çekimi başarısız: TR-34 il öğesi sorgusu başarısız: HTTP 500/);
    expect(existsSync(out)).toBe(false);
    expect(existsSync(join(dir, 'alt'))).toBe(false);
  });

  it('ayrıntı aşaması başarısızsa liste başarılı olsa da dosya yazılmaz', { timeout: 30_000 }, () => {
    const out = join(dir, '34.json');
    const fake = `async (url, init) => {
      const query = init.body.get('query');
      const json = (body) => new Response(JSON.stringify(body), { status: 200 });
      if (query.includes('P300')) return json({ results: { bindings: [{ il: { value: 'http://www.wikidata.org/entity/Q100' } }] } });
      if (query.includes('P131*')) return json({ results: { bindings: [{ item: { value: 'http://www.wikidata.org/entity/Q1' }, coord: { value: 'Point(29 41)' } }] } });
      return new Response('<html>zaman aşımı</html>', { status: 200 });
    }`;
    const result = runScript(fake, ['--iso', 'TR-34', '--out', out]);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/^Hata: Wikidata çekimi başarısız: 1 kimlikli ayrıntı öbeği başarısız \(Q1…\): yanıt JSON değil/);
    expect(existsSync(out)).toBe(false);
  });

  it('başarılı çekimde dosyayı bugünkü biçimde yazar', { timeout: 30_000 }, () => {
    const out = join(dir, '34.json');
    const fake = `async (url, init) => {
      const query = init.body.get('query');
      const entity = (qid) => ({ value: 'http://www.wikidata.org/entity/' + qid });
      const json = (bindings) => new Response(JSON.stringify({ results: { bindings } }), { status: 200 });
      if (query.includes('P300')) return json([{ il: entity('Q100') }]);
      if (query.includes('P131*')) return json([
        { item: entity('Q2'), coord: { value: 'Point(29.1 41.1)' } },
        { item: entity('Q1'), coord: { value: 'Point(28.9 41.0)' } },
      ]);
      return json([
        { item: entity('Q1'), itemLabel: { value: 'Ayasofya' }, itemDescription: { value: 'yapı' }, instLabel: { value: 'müze' } },
        { item: entity('Q2'), itemLabel: { value: 'Ağaçlı' } },
      ]);
    }`;
    const result = runScript(fake, ['--iso', 'TR-34', '--out', out]);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Liste: 2 satır (tek sorgu), 2 kimlik.');
    expect(result.stdout).toContain('Ayrıntı: 1 öbek, 2 satır.');
    expect(result.stdout).toContain(`TR-34: 2 Wikidata öğesi yazıldı → ${out}`);
    const text = readFileSync(out, 'utf8');
    expect(text.endsWith('}\n')).toBe(true);
    const data = JSON.parse(text);
    expect(Object.keys(data)).toEqual(['attribution', 'fetchedOn', 'iso', 'count', 'items']);
    expect(data.attribution).toBe('Wikidata, CC0 1.0');
    expect(data.fetchedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(data).toMatchObject({ iso: 'TR-34', count: 2 });
    // tr-TR sırası: "Ağaçlı" "Ayasofya"dan önce gelir.
    expect(data.items).toEqual([
      { qid: 'Q2', label: 'Ağaçlı', lat: 41.1, lon: 29.1, instanceOf: [] },
      { qid: 'Q1', label: 'Ayasofya', description: 'yapı', lat: 41, lon: 28.9, instanceOf: ['müze'] },
    ]);
    expect(text).toBe(`${JSON.stringify(data, null, 2)}\n`);
  });

  it('--print-query ağa çıkmadan beş sorguyu yazdırır', () => {
    const result = runScript(`async () => { throw new Error('ağa çıkılmamalı'); }`, [
      '--iso',
      'TR-34',
      '--out',
      join(dir, 'x.json'),
      '--print-query',
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('SELECT ?il WHERE { ?il wdt:P300 "TR-34" . }');
    expect(result.stdout).toContain(buildSubtreeQuery('Q1'));
    expect(result.stdout).toContain(buildShallowQuery('Q1'));
    expect(result.stdout).toContain(buildSplitChildrenQuery('Q1'));
    expect(result.stdout).toContain(buildDetailQuery(['Q1', 'Q2']));
    expect(existsSync(join(dir, 'x.json'))).toBe(false);
  });
});
