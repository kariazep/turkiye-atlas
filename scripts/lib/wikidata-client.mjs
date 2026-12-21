// Wikidata SPARQL istemcisi: tek sorguyu çalıştırır, geçici hatalarda yeniden dener.
// Ağ ve bekleme dışarıdan verilebilir; testler sahte fetch ve sahte bekleme kullanır.
// Hata fırlatmaz: { ok: true, bindings } ya da { ok: false, reason } döner; ne yapılacağına çağıran karar verir.

// Yeniden denenen HTTP durumları (ağ geçidi hataları). 429 ayrıca ele alınır (Retry-After).
const RETRY_STATUSES = new Set([502, 503, 504]);

const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Retry-After başlığını saniye olarak okur; yoksa ya da geçersizse null.
function retryAfterMs(response) {
  const raw = response.headers?.get?.('Retry-After');
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  return seconds * 1000;
}

/**
 * @param {{
 *   query: string,
 *   fetchImpl?: typeof fetch,
 *   sleepImpl?: (ms: number) => Promise<void>,
 *   log?: (line: string) => void,
 *   userAgent: string,
 *   endpoint: string,
 *   timeoutMs?: number,
 *   retryWaitsMs?: number[],
 *   maxRetryAfterMs?: number,
 * }} options
 * @returns {Promise<{ ok: true, bindings: Array<Record<string, { value: string }>> } | { ok: false, reason: string }>}
 */
export async function runSparql({
  query,
  fetchImpl = fetch,
  sleepImpl = realSleep,
  log = console.log,
  userAgent,
  endpoint,
  timeoutMs = 90_000,
  retryWaitsMs = [30_000, 60_000],
  maxRetryAfterMs = 120_000,
}) {
  for (let attempt = 0; ; attempt += 1) {
    const fallbackWaitMs = retryWaitsMs[attempt];
    const canRetry = fallbackWaitMs !== undefined;
    let response;
    let text;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'User-Agent': userAgent,
          Accept: 'application/sparql-results+json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ query }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status === 429 || RETRY_STATUSES.has(response.status)) {
        const reason = `HTTP ${response.status}`;
        if (!canRetry) return { ok: false, reason };
        let waitMs = fallbackWaitMs;
        if (response.status === 429) waitMs = retryAfterMs(response) ?? fallbackWaitMs;
        waitMs = Math.min(waitMs, maxRetryAfterMs);
        log(`Wikidata ${reason} döndü; ${waitMs / 1000} sn sonra yeniden denenecek (${attempt + 1}/${retryWaitsMs.length}).`);
        await sleepImpl(waitMs);
        continue;
      }
      text = await response.text();
    } catch (error) {
      // Ağ hatası ya da istemci süre aşımı yeniden denenir.
      const reason = `istek başarısız (${error?.message ?? String(error)})`;
      if (!canRetry) return { ok: false, reason };
      const waitMs = Math.min(fallbackWaitMs, maxRetryAfterMs);
      log(`Wikidata ${reason}; ${waitMs / 1000} sn sonra yeniden denenecek (${attempt + 1}/${retryWaitsMs.length}).`);
      await sleepImpl(waitMs);
      continue;
    }
    // Öteki HTTP hataları (sunucu süre aşımı 500 olarak gelir) yeniden denenmez: aynı sorgu yine aşar.
    if (!response.ok) return { ok: false, reason: `HTTP ${response.status}: ${text.slice(0, 300)}` };
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return { ok: false, reason: `yanıt JSON değil: ${text.slice(0, 300)}` };
    }
    const bindings = data?.results?.bindings;
    if (!Array.isArray(bindings)) return { ok: false, reason: 'yanıtta "results.bindings" dizisi yok' };
    return { ok: true, bindings };
  }
}
