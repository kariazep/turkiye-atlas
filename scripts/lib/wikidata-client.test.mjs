import { describe, expect, it } from 'vitest';
import { runSparql } from './wikidata-client.mjs';

const ENDPOINT = 'https://sorgu.example/sparql';

// Sahte yanıt: yalnızca istemcinin kullandığı alanlar.
function reply(status, body, headers = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const lower = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => lower[name.toLowerCase()] ?? null },
    text: async () => text,
  };
}

// Sıradaki yanıtları (ya da fırlatılacak hataları) veren, çağrıları kaydeden sahte fetch.
function fakeFetch(list) {
  const calls = [];
  const queue = [...list];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const next = queue.shift();
    if (next === undefined) throw new Error('beklenmeyen istek');
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetchImpl, calls };
}

function run(responses, extra = {}) {
  const { fetchImpl, calls } = fakeFetch(responses);
  const waits = [];
  const logs = [];
  const promise = runSparql({
    query: 'SELECT ?item WHERE { }',
    fetchImpl,
    sleepImpl: async (ms) => void waits.push(ms),
    log: (line) => logs.push(line),
    userAgent: 'turkiye-atlasi-veri/0.1',
    endpoint: ENDPOINT,
    ...extra,
  });
  return { promise, calls, waits, logs };
}

const BINDINGS = [{ item: { value: 'http://www.wikidata.org/entity/Q1' } }];
const OK = { results: { bindings: BINDINGS } };

describe('runSparql', () => {
  it('200 yanıtında satırları döndürür; isteği bugünkü biçimde gönderir', async () => {
    const { promise, calls, waits } = run([reply(200, OK)]);
    expect(await promise).toEqual({ ok: true, bindings: BINDINGS });
    expect(waits).toEqual([]);
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0];
    expect(url).toBe(ENDPOINT);
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'User-Agent': 'turkiye-atlasi-veri/0.1',
      Accept: 'application/sparql-results+json',
      'Content-Type': 'application/x-www-form-urlencoded',
    });
    expect(init.body.get('query')).toBe('SELECT ?item WHERE { }');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('429 ve Retry-After: 7 → 7000 ms bekleyip aynı sorguyu yeniden dener', async () => {
    const { promise, calls, waits, logs } = run([reply(429, 'yavaş', { 'Retry-After': '7' }), reply(200, OK)]);
    expect(await promise).toEqual({ ok: true, bindings: BINDINGS });
    expect(waits).toEqual([7000]);
    expect(calls).toHaveLength(2);
    expect(calls[1].init.body.get('query')).toBe('SELECT ?item WHERE { }');
    expect(logs.some((line) => line.includes('HTTP 429') && line.includes('7 sn'))).toBe(true);
  });

  it('429 ve Retry-After yokken retryWaitsMs kullanılır', async () => {
    const { promise, waits } = run([reply(429, ''), reply(200, OK)]);
    expect((await promise).ok).toBe(true);
    expect(waits).toEqual([30_000]);
  });

  it('429 ve geçersiz Retry-After yine retryWaitsMs kullanır', async () => {
    const { promise, waits } = run([reply(429, '', { 'Retry-After': 'Wed, 21 Oct 2026 07:28:00 GMT' }), reply(200, OK)]);
    expect((await promise).ok).toBe(true);
    expect(waits).toEqual([30_000]);
  });

  it('Retry-After en çok maxRetryAfterMs kadar beklenir', async () => {
    const { promise, waits } = run([reply(429, '', { 'Retry-After': '600' }), reply(200, OK)]);
    expect((await promise).ok).toBe(true);
    expect(waits).toEqual([120_000]);
  });

  it('429 deneme hakkı bitince ok: false döner', async () => {
    const { promise, calls, waits } = run([reply(429, ''), reply(429, ''), reply(429, '')]);
    expect(await promise).toEqual({ ok: false, reason: 'HTTP 429' });
    expect(calls).toHaveLength(3);
    expect(waits).toEqual([30_000, 60_000]);
  });

  it('503 yeniden denenir', async () => {
    const { promise, calls, waits } = run([reply(503, 'meşgul'), reply(200, OK)]);
    expect((await promise).ok).toBe(true);
    expect(calls).toHaveLength(2);
    expect(waits).toEqual([30_000]);
  });

  it('500 yeniden denenmez (sunucu süre aşımı)', async () => {
    const { promise, calls, waits } = run([reply(500, 'java.util.concurrent.TimeoutException'), reply(200, OK)]);
    const result = await promise;
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/^HTTP 500: java\.util\.concurrent\.TimeoutException/);
    expect(calls).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  it('JSON olmayan gövdede ok: false döner, yeniden denemez', async () => {
    const { promise, calls } = run([reply(200, '<html>zaman aşımı</html>')]);
    const result = await promise;
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/^yanıt JSON değil/);
    expect(calls).toHaveLength(1);
  });

  it('results.bindings dizisi yoksa ok: false döner', async () => {
    const { promise } = run([reply(200, { head: {} })]);
    expect(await promise).toEqual({ ok: false, reason: 'yanıtta "results.bindings" dizisi yok' });
  });

  it('ağ hatası yeniden denenir ve hak bitince ok: false döner', async () => {
    const { promise, calls, waits } = run([
      new TypeError('fetch failed'),
      new TypeError('fetch failed'),
      new TypeError('fetch failed'),
    ]);
    const result = await promise;
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('fetch failed');
    expect(calls).toHaveLength(3);
    expect(waits).toEqual([30_000, 60_000]);
  });

  it('ağ hatasından sonra başarılı olursa satırları döndürür', async () => {
    const { promise, waits } = run([new TypeError('fetch failed'), reply(200, OK)]);
    expect(await promise).toEqual({ ok: true, bindings: BINDINGS });
    expect(waits).toEqual([30_000]);
  });
});
