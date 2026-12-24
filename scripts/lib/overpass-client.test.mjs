import { describe, expect, it } from 'vitest';
import { runOverpassQuery } from './overpass-client.mjs';

const MAIN = 'https://ana.example/api/interpreter';
const BACKUP = 'https://yedek.example/api/interpreter';

// Sahte yanıt: yalnızca istemcinin kullandığı alanlar.
function reply(status, body) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, text: async () => text };
}

// Her sunucu için sıradaki yanıtları (ya da fırlatılacak hataları) veren, çağrıları kaydeden sahte fetch.
function fakeFetch(script) {
  const calls = [];
  const queues = Object.fromEntries(Object.entries(script).map(([url, list]) => [url, [...list]]));
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const next = queues[url]?.shift();
    if (next === undefined) throw new Error(`beklenmeyen istek: ${url}`);
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetchImpl, calls };
}

function fakeSleep() {
  const waits = [];
  return { sleepImpl: async (ms) => void waits.push(ms), waits };
}

function run(fetchImpl, sleepImpl, extra = {}) {
  const logs = [];
  const promise = runOverpassQuery({
    query: '[out:json];node(1);out;',
    timeoutS: 180,
    endpoints: [MAIN, BACKUP],
    userAgent: 'turkiye-atlasi-veri/0.1',
    fetchImpl,
    sleepImpl,
    log: (line) => logs.push(line),
    ...extra,
  });
  return { promise, logs };
}

const OK = { elements: [{ type: 'node', id: 1 }] };

describe('runOverpassQuery', () => {
  it('ilk denemede başarılı olursa beklemez ve öğeleri olduğu gibi döndürür', async () => {
    const { fetchImpl, calls } = fakeFetch({ [MAIN]: [reply(200, OK)] });
    const { sleepImpl, waits } = fakeSleep();
    const { promise } = run(fetchImpl, sleepImpl);
    const result = await promise;
    expect(result.endpoint).toBe(MAIN);
    expect(result.data.elements).toEqual(OK.elements);
    expect(waits).toEqual([]);
    expect(calls).toHaveLength(1);
    const { init } = calls[0];
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'User-Agent': 'turkiye-atlasi-veri/0.1', Accept: 'application/json' });
    expect(init.body.get('data')).toBe('[out:json];node(1);out;');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('ilk sunucu hep 502 verirse deneme hakkı bitince ikinci sunucuya geçer', async () => {
    const { fetchImpl, calls } = fakeFetch({
      [MAIN]: [reply(502, 'at capacity'), reply(502, 'at capacity'), reply(502, 'at capacity')],
      [BACKUP]: [reply(200, OK)],
    });
    const { sleepImpl, waits } = fakeSleep();
    const { promise, logs } = run(fetchImpl, sleepImpl);
    const result = await promise;
    expect(result.endpoint).toBe(BACKUP);
    expect(waits).toEqual([30_000, 60_000]);
    expect(calls.map((call) => call.url)).toEqual([MAIN, MAIN, MAIN, BACKUP]);
    expect(logs.some((line) => line.includes('ana.example') && line.includes('HTTP 502') && line.includes('30 sn'))).toBe(true);
    expect(logs).toContain('ana.example vazgeçildi: HTTP 502: at capacity; sıradaki sunucu deneniyor.');
  });

  it('200 yanıtındaki "runtime error" notunda aynı sunucuda yeniden denemez, sıradakine geçer', async () => {
    const { fetchImpl, calls } = fakeFetch({
      [MAIN]: [reply(200, { remark: 'runtime error: Query timed out in "query" at line 3', elements: [] })],
      [BACKUP]: [reply(200, OK)],
    });
    const { sleepImpl, waits } = fakeSleep();
    const { promise, logs } = run(fetchImpl, sleepImpl);
    const result = await promise;
    expect(result.endpoint).toBe(BACKUP);
    expect(waits).toEqual([]);
    expect(calls.map((call) => call.url)).toEqual([MAIN, BACKUP]);
    expect(logs.some((line) => line.startsWith('ana.example vazgeçildi: sorgu yarıda kaldı'))).toBe(true);
  });

  it('fetch bir kez hata fırlatıp sonra başarılı olursa aynı sunucuyu döndürür', async () => {
    const { fetchImpl, calls } = fakeFetch({ [MAIN]: [new TypeError('fetch failed'), reply(200, OK)] });
    const { sleepImpl, waits } = fakeSleep();
    const { promise } = run(fetchImpl, sleepImpl);
    const result = await promise;
    expect(result.endpoint).toBe(MAIN);
    expect(waits).toEqual([30_000]);
    expect(calls).toHaveLength(2);
  });

  it('JSON olmayan yanıtta ve başka HTTP hatalarında sıradaki sunucuya geçer', async () => {
    const { fetchImpl } = fakeFetch({
      [MAIN]: [reply(400, 'bad request')],
      [BACKUP]: [reply(200, '<html>hata</html>')],
    });
    const { sleepImpl, waits } = fakeSleep();
    const { promise } = run(fetchImpl, sleepImpl);
    await expect(promise).rejects.toThrow(/ana\.example: HTTP 400.*yedek\.example: yanıt JSON değil/);
    expect(waits).toEqual([]);
  });

  it('HTML hata sayfasından etiketleri ayıklar, sunucunun "Error" iletisini nedene yazar', async () => {
    const page = (...errors) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN"
    "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en">
<head>
  <meta http-equiv="content-type" content="text/html; charset=utf-8" lang="en"/>
  <title>OSM3S Response</title>
</head>
<body>

<p>The data included in this document is from www.openstreetmap.org. The data is made available under ODbL.</p>
${errors.map((error) => `<p><strong style="color:#FF0000">Error</strong>: ${error} </p>`).join('\n')}

</body>
</html>`;
    const { fetchImpl, calls } = fakeFetch({
      [MAIN]: [reply(504, page('runtime error: open64: 0 Success\n /osm3s_osm_base.')), reply(502, '<html><head><title>502</title></head><body><h1>502 Bad Gateway</h1></body></html>')],
      [BACKUP]: [reply(200, page('line 3: parse error: &quot;;&quot; expected.', 'line 4: static error: a &lt; b &amp;lt;'))],
    });
    const { sleepImpl, waits } = fakeSleep();
    const { promise, logs } = run(fetchImpl, sleepImpl, { retryWaitsMs: [30_000] });
    await expect(promise).rejects.toThrow(
      'ana.example: HTTP 502: 502 Bad Gateway | yedek.example: yanıt JSON değil: Error: line 3: parse error: ";" expected. Error: line 4: static error: a < b &lt;',
    );
    expect(logs[0]).toBe('Overpass ana.example: HTTP 504: Error: runtime error: open64: 0 Success /osm3s_osm_base.; 30 sn sonra yeniden denenecek (1/1).');
    // Hata sayfası yeniden deneme kuralını değiştirmez: 504 yeniden denenir, JSON olmayan 200 denenmez.
    expect(waits).toEqual([30_000]);
    expect(calls.map((call) => call.url)).toEqual([MAIN, MAIN, BACKUP]);
  });

  it('hata gövdesi okunamazsa durum kodu yeter ve yeniden denenir', async () => {
    const broken = { ok: false, status: 502, text: () => Promise.reject(new Error('bağlantı koptu')) };
    const { fetchImpl } = fakeFetch({ [MAIN]: [broken, reply(200, OK)] });
    const { sleepImpl } = fakeSleep();
    const { promise, logs } = run(fetchImpl, sleepImpl);
    expect((await promise).endpoint).toBe(MAIN);
    expect(logs[0]).toContain('ana.example: HTTP 502; 30 sn');
  });

  it('bütün sunucular başarısızsa her iki sunucuyu da sayan bir hatayla reddeder', async () => {
    const { fetchImpl } = fakeFetch({
      [MAIN]: [reply(504, ''), reply(504, ''), reply(504, '')],
      [BACKUP]: [reply(200, { version: 0.6 }), new Error('kullanılmamalı')],
    });
    const { sleepImpl, waits } = fakeSleep();
    const { promise, logs } = run(fetchImpl, sleepImpl);
    const error = await promise.catch((caught) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toContain('ana.example: HTTP 504');
    expect(error.message).toContain('yedek.example: yanıtta "elements" dizisi yok');
    expect(waits).toEqual([30_000, 60_000]);
    // Son sunucudan sonra "sıradaki sunucu" satırı yazılmaz.
    expect(logs.filter((line) => line.includes('vazgeçildi'))).toHaveLength(1);
  });

  it('hata olmayan notu günlüğe yazar', async () => {
    const { fetchImpl } = fakeFetch({ [MAIN]: [reply(200, { remark: 'bilgi notu', elements: [] })] });
    const { sleepImpl } = fakeSleep();
    const { promise, logs } = run(fetchImpl, sleepImpl);
    await promise;
    expect(logs).toContain('Overpass notu (ana.example): bilgi notu');
  });

  describe('sunucunun metni istenmediğinde', () => {
    const TEXT = '##[error]SUNUCU METNİ\n::error::x';
    const quiet = async (answer) => {
      const { fetchImpl } = fakeFetch({ [MAIN]: [answer, answer], [BACKUP]: [answer, answer] });
      const { sleepImpl } = fakeSleep();
      const { promise, logs } = run(fetchImpl, sleepImpl, { retryWaitsMs: [30_000], serverText: false });
      const error = await promise.catch((caught) => caught);
      return { logs, message: error.message };
    };

    it.each([
      ['yeniden denenen hata', reply(504, `<p>Error: ${TEXT}</p>`), 'HTTP 504'],
      ['başka hata', reply(400, TEXT), 'HTTP 400'],
      ['yarım yanıt', reply(200, `{"elements": [{"name": "${TEXT}`), 'yanıt JSON değil'],
      ['yarıda kalan sorgu', reply(200, { remark: `runtime error: ${TEXT}`, elements: [] }), 'sorgu yarıda kaldı'],
      ['ağ hatası', new TypeError(TEXT), 'istek başarısız'],
    ])('%s: günlükte ve hatada yalnızca sunucu adı ve sabit neden vardır', async (_, answer, reason) => {
      const { logs, message } = await quiet(answer);
      expect(message).toBe(`Overpass sunucularının hiçbiri yanıt veremedi — ana.example: ${reason} | yedek.example: ${reason}`);
      expect(logs).toContain(`ana.example vazgeçildi: ${reason}; sıradaki sunucu deneniyor.`);
      expect(logs.join('\n')).not.toMatch(/SUNUCU|##|::|error/);
    });

    it('hata olmayan notun yalnızca varlığı yazılır', async () => {
      const { logs } = await quiet(reply(200, { remark: TEXT, elements: [] }));
      expect(logs).toEqual(['Overpass ana.example: yanıtta not var.']);
    });
  });
});
