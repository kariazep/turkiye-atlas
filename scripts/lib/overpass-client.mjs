// Overpass API istemcisi: sunucuları sırayla dener, geçici hatalarda aynı sunucuda yeniden dener.
// Ağ ve bekleme dışarıdan verilebilir; testler sahte fetch ve sahte bekleme kullanır.

// Sırayla denenen Overpass sunucuları. İkincisi, OSM vikisindeki herkese açık sunucular
// listesinden alınan yedektir (anahtarsız, ücretsiz); ana sunucu yoğunken kullanılır.
export const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
export const USER_AGENT = 'turkiye-atlasi-veri/0.1';

// Aynı sunucuda yeniden denenen HTTP durumları (yoğunluk, ağ geçidi hataları).
const RETRY_STATUSES = new Set([429, 502, 503, 504]);

const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Günlükte yalnızca sunucu adı gösterilir.
function hostOf(endpoint) {
  try {
    return new URL(endpoint).host;
  } catch {
    return endpoint;
  }
}

// Tek bir sunucuya tek istek. Sonuç türleri:
//   { ok: true, data }                         başarılı
//   { ok: false, retryable: true, reason }     aynı sunucuda yeniden denenebilir
//   { ok: false, retryable: false, reason }    bu sunucudan vazgeçilir, sıradaki denenir
async function attemptOnce({ endpoint, query, timeoutS, userAgent, fetchImpl }) {
  let response;
  let text;
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
      body: new URLSearchParams({ data: query }),
      // Sunucu tarafı süre sınırına biraz pay eklenir.
      signal: AbortSignal.timeout((timeoutS + 60) * 1000),
    });
    if (RETRY_STATUSES.has(response.status)) {
      return { ok: false, retryable: true, reason: `HTTP ${response.status}` };
    }
    text = await response.text();
  } catch (error) {
    // Ağ hatası, süre aşımı ya da gövde okunurken hata.
    return { ok: false, retryable: true, reason: `istek başarısız (${error?.message ?? String(error)})` };
  }
  if (!response.ok) {
    return { ok: false, retryable: false, reason: `HTTP ${response.status}: ${text.slice(0, 300)}` };
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, retryable: false, reason: `yanıt JSON değil: ${text.slice(0, 300)}` };
  }
  // Sunucu süre aşımı gibi hatalar 200 yanıtında "remark" olarak gelir.
  if (typeof data?.remark === 'string' && data.remark.includes('runtime error')) {
    return { ok: false, retryable: false, reason: `sorgu yarıda kaldı: ${data.remark}` };
  }
  if (!data || !Array.isArray(data.elements)) {
    return { ok: false, retryable: false, reason: 'yanıtta "elements" dizisi yok' };
  }
  return { ok: true, data };
}

// Sorguyu sunucularda sırayla çalıştırır. Başarıda { data, endpoint } döner;
// hiçbir sunucu yanıt vermezse her sunucunun son hata nedenini sayan bir Error fırlatır.
export async function runOverpassQuery({
  query,
  timeoutS,
  endpoints,
  userAgent,
  fetchImpl = fetch,
  sleepImpl = realSleep,
  retryWaitsMs = [30_000, 60_000],
  log = console.log,
}) {
  if (!Array.isArray(endpoints) || endpoints.length === 0) {
    throw new Error('Overpass: en az bir sunucu adresi verilmeli');
  }
  const failures = [];
  for (let index = 0; index < endpoints.length; index += 1) {
    const endpoint = endpoints[index];
    const host = hostOf(endpoint);
    let reason;
    for (let attempt = 0; ; attempt += 1) {
      const result = await attemptOnce({ endpoint, query, timeoutS, userAgent, fetchImpl });
      if (result.ok) {
        if (result.data.remark) log(`Overpass notu (${host}): ${result.data.remark}`);
        return { data: result.data, endpoint };
      }
      reason = result.reason;
      const waitMs = retryWaitsMs[attempt];
      if (!result.retryable || waitMs === undefined) break;
      log(
        `Overpass ${host}: ${reason}; ${waitMs / 1000} sn sonra yeniden denenecek (${attempt + 1}/${retryWaitsMs.length}).`,
      );
      await sleepImpl(waitMs);
    }
    failures.push(`${host}: ${reason}`);
    if (index < endpoints.length - 1) log(`${host} vazgeçildi: ${reason}; sıradaki sunucu deneniyor.`);
  }
  throw new Error(`Overpass sunucularının hiçbiri yanıt veremedi — ${failures.join(' | ')}`);
}
