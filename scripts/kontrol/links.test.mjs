import { describe, expect, it } from 'vitest';
import { fakeClock } from './fakeClock.testHelper.mjs';
import { LINKS_BUDGET_MS, advanceGone, checkLinks, collectAddresses, countOutcomes } from './links.mjs';

const failure = (code) => Object.assign(new Error('metin'), { code });

// Sahte ağ. routes: adres → yanıt (durum kodu, { status, location } ya da hata kodu); işlevse yönteme göre.
async function run(routes, { delay = 0, urls = Object.keys(routes) } = {}) {
  const { clock, run: play, elapsed } = fakeClock();
  const calls = [];
  const active = new Map();
  let peak = 0;
  let hostPeak = 0;
  const request = async ({ method, url, signal }) => {
    const { hostname } = new URL(url);
    calls.push({ method, url, at: elapsed() });
    active.set(hostname, (active.get(hostname) ?? 0) + 1);
    hostPeak = Math.max(hostPeak, active.get(hostname));
    peak = Math.max(peak, [...active.values()].reduce((sum, count) => sum + count, 0));
    try {
      const route = routes[url];
      const answer = typeof route === 'function' ? route(method) : route;
      const wait = answer?.delay ?? delay;
      if (wait > 0) {
        await new Promise((resolve, reject) => {
          clock.after(wait, resolve);
          signal.addEventListener('abort', () => reject(signal.reason));
        });
      }
      if (typeof answer === 'string') throw failure(answer);
      return typeof answer === 'number' ? { status: answer } : { status: answer.status, location: answer.location };
    } finally {
      active.set(hostname, active.get(hostname) - 1);
    }
  };
  const result = await play(checkLinks({ urls, clock, request }));
  return { result, calls, elapsed: elapsed(), peak, hostPeak };
}

const A = 'https://a.example/';
const B = 'https://b.example/';
const outcomeOf = async (route) => (await run({ [A]: route, [B]: 200 })).result.outcomes.get(A);

describe('adresin sonucu', () => {
  it.each([
    [404, 404],
    [410, 410],
    ['ENOTFOUND', 'ENOTFOUND'],
  ])('%s "sayfa yok" sayılır', async (route, code) => {
    expect(await outcomeOf(route)).toEqual({ outcome: 'gone', code });
  });

  it.each([
    [401, 'refused'],
    [403, 'refused'],
    [429, 'refused'],
    [500, 'server'],
    [503, 'server'],
    [400, 'other'],
    ['ECONNREFUSED', 'connection'],
    ['ECONNRESET', 'connection'],
    ['ETIMEDOUT', 'timeout'],
    ['EAI_AGAIN', 'dns'],
    ['CERT_HAS_EXPIRED', 'certificate'],
    ['DEPTH_ZERO_SELF_SIGNED_CERT', 'certificate'],
    ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'certificate'],
    ['ERR_TLS_CERT_ALTNAME_INVALID', 'certificate'],
    ['ADDRESS_FORBIDDEN', 'forbidden'],
  ])('%s yalnızca "ulaşılamadı" (%s) sayılır', async (route, kind) => {
    expect(await outcomeOf(route)).toEqual({ outcome: 'unreachable', kind });
  });

  it('HEAD hata verirse GET denenir ve son söz onundur', async () => {
    const { result, calls } = await run({ [A]: (method) => (method === 'HEAD' ? 404 : 200), [B]: (method) => (method === 'HEAD' ? 405 : 404) });
    expect(calls.filter(({ url }) => url === A).map(({ method }) => method)).toEqual(['HEAD', 'GET']);
    expect(result.outcomes.get(A)).toEqual({ outcome: 'ok' });
    expect(result.outcomes.get(B)).toEqual({ outcome: 'gone', code: 404 });
  });

  it('HEAD düzgün yanıt verirse GET yapılmaz', async () => {
    const { calls } = await run({ [A]: 200 });
    expect(calls.map(({ method }) => method)).toEqual(['HEAD']);
  });
});

describe('yönlendirme', () => {
  const chain = (count) =>
    Object.fromEntries(
      Array.from({ length: count + 1 }, (_, index) => [`https://s${index}.example/`, index < count ? { status: 302, location: `https://s${index + 1}.example/` } : 200]),
    );

  it('beş yönlendirme izlenir, altıncıda bırakılır', async () => {
    const first = ['https://s0.example/'];
    const five = await run(chain(5), { urls: first });
    expect(five.result.outcomes.get(first[0])).toEqual({ outcome: 'ok' });
    const six = await run(chain(6), { urls: first });
    expect(six.result.outcomes.get(first[0])).toEqual({ outcome: 'unreachable', kind: 'redirect' });
    // HEAD ve GET denemelerinin ikisi de altıncı istekte durur; yedinci sunucuya hiç gidilmez.
    expect(six.calls).toHaveLength(12);
    expect(six.calls.some(({ url }) => url === 'https://s6.example/')).toBe(false);
  });

  it('göreli adres izlenir; yönlendirilen sayfa yoksa "sayfa yok" sayılır', async () => {
    const routes = { 'https://a.example/eski': { status: 301, location: '../yeni' }, 'https://a.example/yeni': 404 };
    const { result } = await run(routes, { urls: ['https://a.example/eski'] });
    expect(result.outcomes.get('https://a.example/eski')).toEqual({ outcome: 'gone', code: 404 });
  });

  it.each([{ status: 302 }, { status: 302, location: 'http://[' }])('gidilecek yeri okunamayan yönlendirme (%o) ulaşılamadı sayılır', async (route) => {
    expect(await outcomeOf(route)).toEqual({ outcome: 'unreachable', kind: 'redirect' });
  });
});

describe('istek sınırları', () => {
  it('aynı anda en çok 8 istek, sunucu başına bir istek yapılır', async () => {
    const urls = Array.from({ length: 60 }, (_, index) => `https://s${index % 20}.example/${index}`);
    const { result, peak, hostPeak } = await run(Object.fromEntries(urls.map((url) => [url, 200])), { delay: 1000 });
    expect(result.outcomes.size).toBe(60);
    expect(peak).toBe(8);
    expect(hostPeak).toBe(1);
  });

  it('başka adreslerin yönlendiği sunucuya da aynı anda bir istek gider', async () => {
    const urls = Array.from({ length: 8 }, (_, index) => `https://s${index}.example/`);
    const routes = Object.fromEntries(urls.map((url) => [url, { status: 302, location: 'https://ortak.example/' }]));
    const { result, hostPeak } = await run({ ...routes, 'https://ortak.example/': { status: 200, delay: 1000 } }, { urls });
    expect(hostPeak).toBe(1);
    expect([...result.outcomes.values()].every(({ outcome }) => outcome === 'ok')).toBe(true);
  });

  it('20 saniyede yanıt gelmezse bırakılır ve GET ile yeniden beklenmez', async () => {
    const { result, calls, elapsed } = await run({ [A]: { status: 200, delay: 60_000 }, [B]: 200 });
    expect(result.outcomes.get(A)).toEqual({ outcome: 'unreachable', kind: 'timeout' });
    expect(calls.filter(({ url }) => url === A)).toHaveLength(1);
    expect(elapsed).toBe(20_000);
  });

  it('20 saniye yönlendirmeleri de kapsar', async () => {
    const routes = { [A]: { status: 302, location: B, delay: 15_000 }, [B]: { status: 200, delay: 15_000 } };
    const { result, elapsed } = await run(routes, { urls: [A] });
    expect(result.outcomes.get(A)).toEqual({ outcome: 'unreachable', kind: 'timeout' });
    expect(elapsed).toBe(20_000);
  });

  it('20 dakikalık süresi dolunca denetim okunamadı olur, yarım sonuç dönmez', async () => {
    // 100 yavaş adres aynı sunucuda: sırayla 100 × 19 saniye sürerdi.
    const urls = Array.from({ length: 100 }, (_, index) => `https://yavas.example/${index}`);
    const { result, elapsed, calls } = await run(Object.fromEntries(urls.map((url) => [url, 200])), { delay: 19_000 });
    expect(LINKS_BUDGET_MS).toBe(20 * 60 * 1000);
    expect(elapsed).toBe(LINKS_BUDGET_MS);
    expect(result).toMatchObject({ status: 'unread', reason: 'time-limit', answered: true });
    expect(result.outcomes.size).toBe(0);
    expect(calls.length).toBeLessThan(70);
  });

  it('hiçbir adres yanıt vermezse denetim okunamadı olur', async () => {
    const { result } = await run({ [A]: 'ENOTFOUND', [B]: 'ECONNREFUSED' });
    expect(result).toMatchObject({ status: 'unread', reason: 'no-response', answered: false });
    expect(result.outcomes.size).toBe(0);
    // Tek bir yanıt, hata kodu taşısa da, ağın çalıştığını gösterir.
    const { result: partly } = await run({ [A]: 'ENOTFOUND', [B]: 403 });
    expect(partly.status).toBe('read');
  });
});

describe('kütükteki adresler', () => {
  it('aynı adresi paylaşan kaynaklar tek satırdır; kayıt sayısı her kaydı bir kez sayar', () => {
    const sources = [
      { name: 'Gazete', url: A },
      { name: 'Gazete (ajans)', url: A },
      { name: 'Adressiz' },
      { name: 'Valilik', url: B },
    ];
    const records = [{ sources: ['Gazete', 'Gazete (ajans)'] }, { sources: ['Gazete (ajans)'] }, { sources: ['Adressiz'] }];
    expect(collectAddresses(sources, records)).toEqual([
      { url: A, sources: ['Gazete', 'Gazete (ajans)'], recordCount: 2 },
      { url: B, sources: ['Valilik'], recordCount: 0 },
    ]);
  });

  it('sayılar nedenlere ve isteği reddeden sitelere göre toplanır', () => {
    const outcomes = new Map([
      [A, { outcome: 'ok' }],
      [B, { outcome: 'gone', code: 404 }],
      ['https://c.example/1', { outcome: 'unreachable', kind: 'refused' }],
      ['https://c.example/2', { outcome: 'unreachable', kind: 'refused' }],
      ['https://d.example/', { outcome: 'unreachable', kind: 'timeout' }],
    ]);
    expect(countOutcomes(outcomes)).toMatchObject({ ok: 1, gone: 1, unreachable: 3, unreachableBy: { refused: 2, timeout: 1, server: 0 }, refusedHosts: 1 });
  });
});

describe('iki ay kuralı', () => {
  const GONE = { outcome: 'gone', code: 404 };
  const NO_HOST = { outcome: 'gone', code: 'ENOTFOUND' };
  const OK = { outcome: 'ok' };
  const LOST = { outcome: 'unreachable', kind: 'refused' };
  // Çalışmaları sırayla uygular; her birinden sonra adres bulgu mu (true), bekliyor mu (false), hiç yok mu (undefined).
  function play(...runs) {
    let entries = [];
    return runs.map(([today, outcome]) => {
      entries = advanceGone(entries, new Map([[A, outcome]]), today);
      return entries[0]?.confirmed;
    });
  }

  it('ilk çalışmada yalnızca bekler, sonraki ay bulgu olur', () => {
    expect(play(['2027-02-03', GONE], ['2027-03-03', GONE])).toEqual([false, true]);
    expect(play(['2027-02-03', NO_HOST], ['2027-03-03', NO_HOST])).toEqual([false, true]);
  });

  it('aynı aydaki iki çalışma bir sayılır', () => {
    expect(play(['2027-03-02', GONE], ['2027-03-30', GONE])).toEqual([false, false]);
  });

  it('ayrı aylarda ama 20 günden yakın çalışma sayılmaz: 30 Aralık ve 3 Ocak', () => {
    expect(play(['2026-12-30', GONE], ['2027-01-03', GONE], ['2027-01-18', GONE], ['2027-01-19', GONE])).toEqual([false, false, false, true]);
  });

  it('404ten sonra gelen ENOTFOUND aynı sayacı sürdürür; kod son yanıtındır', () => {
    const first = advanceGone([], new Map([[A, GONE]]), '2027-02-03');
    expect(advanceGone(first, new Map([[A, NO_HOST]]), '2027-03-03')).toEqual([{ url: A, firstOn: '2027-02-03', code: 'ENOTFOUND', confirmed: true }]);
  });

  it('hiç çalışılmayan aylar sayacı değiştirmez', () => {
    expect(play(['2027-02-03', GONE], ['2027-06-03', GONE])).toEqual([false, true]);
  });

  it('düzgün yanıt sayacı sıfırlar', () => {
    expect(play(['2027-02-03', GONE], ['2027-03-03', OK], ['2027-04-03', GONE], ['2027-05-03', GONE])).toEqual([false, undefined, false, true]);
    expect(play(['2027-02-03', GONE], ['2027-03-03', GONE], ['2027-04-03', OK])).toEqual([false, true, undefined]);
  });

  it('ulaşılamayan çalışma ne artırır ne sıfırlar', () => {
    expect(play(['2027-02-03', GONE], ['2027-03-03', LOST], ['2027-04-03', GONE], ['2027-05-03', LOST])).toEqual([false, false, true, true]);
    expect(play(['2027-02-03', LOST], ['2027-03-03', GONE])).toEqual([undefined, false]);
  });

  it('kütükten çıkan adres artık izlenmez', () => {
    const first = advanceGone([], new Map([[A, GONE]]), '2027-02-03');
    expect(advanceGone(first, new Map([[B, OK]]), '2027-03-03')).toEqual([]);
  });
});
