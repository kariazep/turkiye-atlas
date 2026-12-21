import { describe, expect, it } from 'vitest';
import { ytGet } from './youtube-client.mjs';

// Sahte anahtar: gerçek bir anahtar değildir.
const KEY = 'SAHTE-anahtar_123';

// Sahte yanıt: yalnızca istemcinin kullandığı alanlar.
function reply(status, body) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, text: async () => text };
}

// Sıradaki yanıtları (ya da fırlatılacak hataları ya da hata üreten işlevleri) veren, her istekte anahtarın gönderildiğini doğrulayan sahte fetch.
function fakeFetch(list) {
  const calls = [];
  const queue = [...list];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    expect(url).toContain('key=');
    expect(new URL(url).searchParams.get('key')).toBe(KEY);
    const next = queue.shift();
    if (next === undefined) throw new Error('beklenmeyen istek');
    // İşlev verilirse istek adresiyle bir hata üretilip fırlatılır.
    if (typeof next === 'function') throw next(url);
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetchImpl, calls };
}

function fakeSleep() {
  const waits = [];
  return { sleepImpl: async (ms) => void waits.push(ms), waits };
}

function run(fetchImpl, sleepImpl) {
  const logs = [];
  const promise = ytGet({
    path: 'channels',
    params: { part: 'snippet,contentDetails', forHandle: '@kanal' },
    apiKey: KEY,
    userAgent: 'turkiye-atlasi-veri/0.1',
    fetchImpl,
    sleepImpl,
    log: (line) => logs.push(line),
  });
  return { promise, logs };
}

describe('ytGet', () => {
  it('başarılı yanıtı ayrıştırıp döndürür ve doğru isteği gönderir', async () => {
    const { fetchImpl, calls } = fakeFetch([reply(200, { items: [{ id: 'UC1' }] })]);
    const { sleepImpl, waits } = fakeSleep();
    const { promise, logs } = run(fetchImpl, sleepImpl);
    expect(await promise).toEqual({ items: [{ id: 'UC1' }] });
    expect(waits).toEqual([]);
    expect(logs).toEqual([]);
    expect(calls).toHaveLength(1);
    const url = new URL(calls[0].url);
    expect(url.origin + url.pathname).toBe('https://youtube.googleapis.com/youtube/v3/channels');
    expect(url.searchParams.get('forHandle')).toBe('@kanal');
    expect(url.searchParams.get('part')).toBe('snippet,contentDetails');
    expect(calls[0].init.method).toBe('GET');
    expect(calls[0].init.headers['User-Agent']).toBe('turkiye-atlasi-veri/0.1');
    expect(calls[0].init.headers.Accept).toBe('application/json');
  });

  it('500 sonrası bir kez bekleyip yeniden dener', async () => {
    const { fetchImpl, calls } = fakeFetch([reply(500, 'iç hata'), reply(200, { items: [] })]);
    const { sleepImpl, waits } = fakeSleep();
    const { promise, logs } = run(fetchImpl, sleepImpl);
    expect(await promise).toEqual({ items: [] });
    expect(calls).toHaveLength(2);
    expect(waits).toEqual([5_000]);
    expect(logs).toHaveLength(1);
    for (const line of logs) {
      expect(line).not.toContain(KEY);
      expect(line).not.toContain('googleapis');
    }
  });

  it('403 keyInvalid hatasında nedeni taşır ve iletide anahtar geçmez', async () => {
    const body = {
      error: {
        code: 403,
        message: `Bad key ${KEY}`,
        errors: [{ reason: 'keyInvalid', message: 'Bad Request' }],
      },
    };
    const { fetchImpl, calls } = fakeFetch([reply(403, body)]);
    const { sleepImpl, waits } = fakeSleep();
    const { promise } = run(fetchImpl, sleepImpl);
    const error = await promise.catch((caught) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(error.reason).toBe('keyInvalid');
    expect(error.status).toBe(403);
    expect(error.message).toContain('HTTP 403');
    expect(error.message).toContain('keyInvalid');
    expect(error.message).toContain('anahtar geçersiz');
    expect(error.message).not.toContain(KEY);
    expect(error.message).toContain('***');
    expect(calls).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  it('nedeni error.details içindeki ErrorInfo kaydından da okur', async () => {
    const body = {
      error: {
        code: 400,
        message: 'API key not valid.',
        errors: [{ reason: 'badRequest' }],
        details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }],
      },
    };
    const { fetchImpl } = fakeFetch([reply(400, body)]);
    const { sleepImpl } = fakeSleep();
    const error = await run(fetchImpl, sleepImpl).promise.catch((caught) => caught);
    expect(error.reason).toBe('badRequest');
    expect(error.reasons).toEqual(['badRequest', 'API_KEY_INVALID']);
    expect(error.message).toContain('anahtar geçersiz');
  });

  it('fetch hatasının iletisindeki anahtarı *** ile değiştirir', async () => {
    const leak = (url) => new Error(`bağlantı koptu (${KEY}): ${url}`);
    const { fetchImpl, calls } = fakeFetch([leak, leak, leak]);
    const { sleepImpl, waits } = fakeSleep();
    const { promise, logs } = run(fetchImpl, sleepImpl);
    const error = await promise.catch((caught) => caught);
    expect(calls).toHaveLength(3);
    expect(waits).toEqual([5_000, 15_000]);
    expect(error.message).not.toContain(KEY);
    expect(error.message).toContain('bağlantı koptu (***)');
    expect(error.message).not.toContain('googleapis');
    expect(logs).toHaveLength(2);
    for (const line of logs) {
      expect(line).not.toContain(KEY);
      expect(line).not.toContain('googleapis');
    }
  });

  it('JSON olmayan gövdede anahtarı silinmiş, kısaltılmış hata fırlatır', async () => {
    const { fetchImpl } = fakeFetch([reply(200, `<html>${KEY}${'x'.repeat(500)}</html>`)]);
    const { sleepImpl } = fakeSleep();
    const error = await run(fetchImpl, sleepImpl).promise.catch((caught) => caught);
    expect(error.message).toContain('JSON değil');
    expect(error.message).not.toContain(KEY);
    expect(error.message.length).toBeLessThan(300);
  });
});
