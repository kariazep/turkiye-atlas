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

const MAX_REASON_LENGTH = 300;
const ENTITIES = { quot: '"', apos: "'", '#39': "'", nbsp: ' ', lt: '<', gt: '>', amp: '&' };

// Hata yanıtının okunur nedeni, tek satırda. Overpass hatayı bir HTML sayfasındaki "Error: …" paragraflarında bildirir
// (200 durum koduyla da gelebilir); öyle bir paragraf yoksa sayfanın bütün metni alınır.
function errorText(body) {
  let text = body;
  if (/^\s*</.test(body)) {
    const page = body.replace(/<!--[\s\S]*?-->|<(head|style|script)\b[\s\S]*?<\/\1>/gi, ' ');
    const strip = (html) => html.replace(/<\/?(?:strong|b|em|i|a|span)\b[^>]*>/gi, '').replace(/<[^>]*>/g, ' ');
    const paragraphs = [...page.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((match) => strip(match[1]));
    const errors = paragraphs.filter((paragraph) => /^\s*error\b/i.test(paragraph));
    text = (errors.length > 0 ? errors.join(' ') : strip(page)).replace(/&(quot|apos|#39|nbsp|lt|gt|amp);/g, (_, name) => ENTITIES[name]);
  }
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_REASON_LENGTH);
}

const withDetail = (label, body) => {
  const detail = errorText(body);
  return detail === '' ? label : `${label}: ${detail}`;
};

// Tek bir sunucuya tek istek. Sonuç türleri:
//   { ok: true, data }                         başarılı
//   { ok: false, retryable: true, reason }     aynı sunucuda yeniden denenebilir
//   { ok: false, retryable: false, reason }    bu sunucudan vazgeçilir, sıradaki denenir
async function attemptOnce({ endpoint, query, timeoutS, userAgent, fetchImpl, serverText }) {
  // serverText kapalıysa neden yalnızca buradaki sabit sözler ve durum kodudur.
  const explain = serverText ? withDetail : (label) => label;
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
      // Gövde yalnızca neden için okunur; okunamazsa durum kodu yeter.
      const body = await response.text().catch(() => '');
      return { ok: false, retryable: true, reason: explain(`HTTP ${response.status}`, body) };
    }
    text = await response.text();
  } catch (error) {
    // Ağ hatası, süre aşımı ya da gövde okunurken hata.
    const message = serverText ? ` (${error?.message ?? String(error)})` : '';
    return { ok: false, retryable: true, reason: `istek başarısız${message}` };
  }
  if (!response.ok) {
    return { ok: false, retryable: false, reason: explain(`HTTP ${response.status}`, text) };
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, retryable: false, reason: explain('yanıt JSON değil', text) };
  }
  // Sunucu süre aşımı gibi hatalar 200 yanıtında "remark" olarak gelir.
  if (typeof data?.remark === 'string' && data.remark.includes('runtime error')) {
    return { ok: false, retryable: false, reason: serverText ? `sorgu yarıda kaldı: ${data.remark}` : 'sorgu yarıda kaldı' };
  }
  if (!data || !Array.isArray(data.elements)) {
    return { ok: false, retryable: false, reason: 'yanıtta "elements" dizisi yok' };
  }
  return { ok: true, data };
}

// Sorguyu sunucularda sırayla çalıştırır. Başarıda { data, endpoint } döner;
// hiçbir sunucu yanıt vermezse her sunucunun son hata nedenini sayan bir Error fırlatır.
// serverText: false verilirse sunucudan gelen metin (hata sayfası, not) günlüğe ve hataya hiç yazılmaz.
export async function runOverpassQuery({
  query,
  timeoutS,
  endpoints,
  userAgent,
  fetchImpl = fetch,
  sleepImpl = realSleep,
  retryWaitsMs = [30_000, 60_000],
  log = console.log,
  serverText = true,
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
      const result = await attemptOnce({ endpoint, query, timeoutS, userAgent, fetchImpl, serverText });
      if (result.ok) {
        if (result.data.remark) log(serverText ? `Overpass notu (${host}): ${result.data.remark}` : `Overpass ${host}: yanıtta not var.`);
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
