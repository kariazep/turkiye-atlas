// YouTube Data API v3 istemcisi: tek bir GET isteği, geçici hatalarda yeniden deneme.
// API anahtarı yalnızca istek adresine eklenir; günlüğe, hata iletisine ya da dosyaya yazılmaz.
// İstek adresi hiçbir zaman günlüğe yazılmaz. Ağ ve bekleme dışarıdan verilebilir; testler sahte fetch kullanır.
import { redact } from './youtube.mjs';

const BASE_URL = 'https://youtube.googleapis.com/youtube/v3/';
const REQUEST_TIMEOUT_MS = 30_000;

const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Yeniden denenen durumlar: yoğunluk (429) ve sunucu hataları (5xx).
const isRetryableStatus = (status) => status === 429 || (status >= 500 && status <= 599);

// Bilinen hata nedenleri için kısa Türkçe açıklama.
const REASON_HINTS = {
  keyInvalid: 'anahtar geçersiz',
  API_KEY_INVALID: 'anahtar geçersiz',
  accessNotConfigured: 'YouTube Data API v3 projede etkin değil',
  SERVICE_DISABLED: 'YouTube Data API v3 projede etkin değil',
  quotaExceeded: 'günlük kota doldu',
  dailyLimitExceeded: 'günlük kota doldu',
  API_KEY_SERVICE_BLOCKED: "anahtarın API kısıtı bu API'yi kapsamıyor",
};

// API hata gövdesinden nedenleri ve iletiyi savunmacı biçimde çıkarır.
// Neden önce error.errors[0].reason'dan, yoksa error.details[] içindeki ErrorInfo.reason'dan alınır.
function parseApiError(data) {
  const error = data && typeof data === 'object' ? data.error : undefined;
  if (!error || typeof error !== 'object') return { reasons: [], message: undefined };
  const reasons = [];
  const first = Array.isArray(error.errors) ? error.errors[0]?.reason : undefined;
  if (typeof first === 'string' && first !== '') reasons.push(first);
  if (Array.isArray(error.details)) {
    for (const detail of error.details) {
      const reason = detail?.reason;
      if (typeof reason === 'string' && reason !== '' && !reasons.includes(reason)) reasons.push(reason);
    }
  }
  const message = typeof error.message === 'string' && error.message !== '' ? error.message : undefined;
  return { reasons, message };
}

// GET isteği gönderir ve ayrıştırılmış JSON'u döndürür. Başarısızlıkta anahtarı silinmiş bir Error fırlatır;
// API hatasında Error üzerinde "status", "reason" ve "reasons" alanları bulunur.
export async function ytGet({
  path,
  params = {},
  apiKey,
  userAgent,
  fetchImpl = fetch,
  sleepImpl = realSleep,
  retryWaitsMs = [5_000, 15_000],
  log = console.log,
}) {
  if (typeof apiKey !== 'string' || apiKey === '') throw new Error('YouTube: API anahtarı verilmedi');
  const query = new URLSearchParams(params);
  query.set('key', apiKey);
  const url = `${BASE_URL}${path}?${query.toString()}`;
  // Önce tam adres (anahtarı içerir), sonra anahtarın kendisi silinir; adres hiçbir iletiye girmez.
  const clean = (text) => redact(redact(text, url), apiKey);

  for (let attempt = 0; ; attempt += 1) {
    const waitMs = retryWaitsMs[attempt];
    let response;
    try {
      response = await fetchImpl(url, {
        method: 'GET',
        headers: { 'User-Agent': userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      // Ağ hatası ya da süre aşımı; ileti adres içerebileceğinden anahtar silinir.
      const reason = clean(error?.message ?? String(error));
      if (waitMs === undefined) {
        // Özgün hata "cause" olarak eklenmez: iletisi anahtarlı adresi içerebilir.
        // eslint-disable-next-line preserve-caught-error -- anahtar sızmasın diye bilerek
        throw new Error(`YouTube ${path}: istek başarısız (${reason})`);
      }
      log(`YouTube ${path}: istek başarısız (${reason}); ${waitMs / 1000} sn sonra yeniden denenecek.`);
      await sleepImpl(waitMs);
      continue;
    }

    if (isRetryableStatus(response.status) && waitMs !== undefined) {
      log(`YouTube ${path}: HTTP ${response.status}; ${waitMs / 1000} sn sonra yeniden denenecek.`);
      await sleepImpl(waitMs);
      continue;
    }

    let text;
    try {
      text = await response.text();
    } catch (error) {
      // Özgün hata "cause" olarak eklenmez: iletisi anahtarlı adresi içerebilir.
      // eslint-disable-next-line preserve-caught-error -- anahtar sızmasın diye bilerek
      throw new Error(`YouTube ${path}: yanıt okunamadı (${clean(error?.message ?? String(error))})`);
    }
    let data;
    let parsed = true;
    try {
      data = JSON.parse(text);
    } catch {
      parsed = false;
    }

    if (!response.ok) {
      const { reasons, message } = parsed ? parseApiError(data) : { reasons: [], message: undefined };
      const parts = [`HTTP ${response.status}`];
      if (reasons.length > 0) parts.push(reasons.join(', '));
      const hint = reasons.map((reason) => REASON_HINTS[reason]).find(Boolean);
      if (hint) parts.push(hint);
      if (message) parts.push(message);
      else if (!parsed) parts.push(clean(text).slice(0, 200));
      const error = new Error(clean(`YouTube ${path}: ${parts.join(' — ')}`));
      error.status = response.status;
      error.reason = reasons[0];
      error.reasons = reasons;
      throw error;
    }
    if (!parsed) {
      throw new Error(clean(`YouTube ${path}: yanıt JSON değil: ${clean(text).slice(0, 200)}`));
    }
    return data;
  }
}
