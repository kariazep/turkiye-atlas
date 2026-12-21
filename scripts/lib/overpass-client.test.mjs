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
    expect(logs).toContain('ana.example vazgeçildi: HTTP 502; sıradaki sunucu deneniyor.');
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
});
