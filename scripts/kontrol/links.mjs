// Bağlantı denetimi: kaynak kütüğündeki adresler açılıyor mu. "Sayfa yok" yalnızca 404, 410 ve sunucu adının bulunamamasıdır;
// kalan her yanıt ve hata "ulaşılamadı" diye sayılır, bulgu olmaz. Sitelerin metni okunmaz.
import { TimeLimitError, withTimeLimit } from './clock.mjs';

export const LINKS_BUDGET_MS = 20 * 60_000;
const MAX_CONCURRENT = 8;
// Bir denemenin (HEAD ya da GET) yönlendirmeleriyle birlikte sınırı; sunucu sırasında beklenen süre sayılmaz.
const ATTEMPT_LIMIT_MS = 20_000;
const MAX_REDIRECTS = 5;
// İki ay kuralı: sayılan iki çalışma ayrı aylarda ve en az bu kadar gün arayla olmalıdır.
const MIN_DAYS_BETWEEN = 20;
const DAY_MS = 86_400_000;

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const GONE_STATUSES = new Set([404, 410]);
const REFUSED_STATUSES = new Set([401, 403, 429]);

// "Ulaşılamadı"nın nedenleri. Yalnızca sayılır.
export const UNREACHABLE_KINDS = ['refused', 'server', 'timeout', 'connection', 'dns', 'certificate', 'redirect', 'forbidden', 'other'];

const gone = (code) => ({ outcome: 'gone', code });
const unreachable = (kind) => ({ outcome: 'unreachable', kind });

function outcomeOfStatus(status) {
  if (status >= 200 && status < 300) return { outcome: 'ok' };
  if (GONE_STATUSES.has(status)) return gone(status);
  if (REFUSED_STATUSES.has(status)) return unreachable('refused');
  return unreachable(status >= 500 && status < 600 ? 'server' : 'other');
}

function outcomeOfError(error) {
  const code = String(error?.code ?? '');
  if (error instanceof TimeLimitError || code === 'ETIMEDOUT') return unreachable('timeout');
  if (code === 'ENOTFOUND') return gone('ENOTFOUND');
  if (code === 'ADDRESS_FORBIDDEN') return unreachable('forbidden');
  if (code.startsWith('EAI_')) return unreachable('dns');
  if (/CERT|SIGNATURE|^ERR_TLS|^ERR_SSL/.test(code)) return unreachable('certificate');
  return unreachable('connection');
}

/**
 * Kütükteki adresler, kütük sırasıyla; aynı adresi paylaşan kaynaklar tek satırdır.
 * recordCount: o kaynaklardan en az birini gösteren kayıt sayısı.
 */
export function collectAddresses(sources, records) {
  const byUrl = new Map();
  for (const { name, url } of sources) {
    if (url === undefined) continue;
    const entry = byUrl.get(url) ?? { url, sources: [] };
    entry.sources.push(name);
    byUrl.set(url, entry);
  }
  return [...byUrl.values()].map((entry) => ({
    ...entry,
    recordCount: records.filter((record) => record.sources.some((name) => entry.sources.includes(name))).length,
  }));
}

// Sunucu başına tek istek: aynı sunucuya giden işler sıraya girer.
function hostQueue() {
  const tails = new Map();
  return (host, work) => {
    const result = (tails.get(host) ?? Promise.resolve()).then(work);
    tails.set(host, result.catch(() => {}));
    return result;
  };
}

/**
 * Denetimi yürütür. request: ({ method, url, signal }) => Promise<{ status, location }>.
 * outcomes: adres → { outcome: 'ok' } | { outcome: 'gone', code } | { outcome: 'unreachable', kind }.
 */
export async function checkLinks({ urls, clock, request }) {
  const outcomes = new Map();
  let answered = false;

  const visitAll = async (signal) => {
    const inHostOrder = hostQueue();

    // Adresi tek yöntemle, yönlendirmeleri izleyerek dener.
    const attempt = async (method, start) => {
      let url = start;
      let leftMs = ATTEMPT_LIMIT_MS;
      for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
        let response;
        try {
          response = await inHostOrder(new URL(url).hostname, async () => {
            signal.throwIfAborted();
            const startedAt = clock.now();
            try {
              return await withTimeLimit(clock, leftMs, (limit) =>
                request({ method, url, signal: AbortSignal.any([signal, limit]) }),
              );
            } finally {
              leftMs = Math.max(0, leftMs - (clock.now() - startedAt));
            }
          });
        } catch (error) {
          signal.throwIfAborted();
          return outcomeOfError(error);
        }
        answered = true;
        if (!REDIRECTS.has(response.status)) return outcomeOfStatus(response.status);
        if (response.location === undefined || !URL.canParse(response.location, url)) break;
        url = new URL(response.location, url).href;
      }
      return unreachable('redirect');
    };

    const visit = async (url) => {
      const head = await attempt('HEAD', url);
      // Bazı sunucular HEAD'e hata verir. Süresi dolan ve gidilmeyen adres yeniden denenmez.
      const final = head.outcome === 'ok' || head.kind === 'timeout' || head.kind === 'forbidden';
      outcomes.set(url, final ? head : await attempt('GET', url));
    };

    // Aynı sunucunun adresleri tek işçide sırayla gezilir; işçiler boşuna birbirini beklemesin.
    const groups = [...Map.groupBy(urls, (url) => new URL(url).hostname).values()];
    const worker = async () => {
      for (let group = groups.shift(); group !== undefined; group = groups.shift()) {
        for (const url of group) await visit(url);
      }
    };
    await Promise.all(Array.from({ length: MAX_CONCURRENT }, worker));
  };

  const unread = (reason) => ({ status: 'unread', reason, answered, outcomes: new Map() });
  try {
    await withTimeLimit(clock, LINKS_BUDGET_MS, visitAll);
  } catch (error) {
    if (!(error instanceof TimeLimitError)) throw error;
    return unread('time-limit');
  }
  if (urls.length > 0 && !answered) return unread('no-response');
  return { status: 'read', reason: null, answered, outcomes };
}

// Sayılar: okunan, "sayfa yok" diyen, ulaşılamayan (nedenleriyle) adresler ve isteği reddeden site sayısı.
export function countOutcomes(outcomes) {
  const list = [...outcomes];
  const refused = list.filter(([, { kind }]) => kind === 'refused').map(([url]) => new URL(url).hostname);
  const kinds = list.flatMap(([, { kind }]) => kind ?? []);
  return {
    ok: list.filter(([, { outcome }]) => outcome === 'ok').length,
    gone: list.filter(([, { outcome }]) => outcome === 'gone').length,
    unreachable: kinds.length,
    unreachableBy: Object.fromEntries(UNREACHABLE_KINDS.map((kind) => [kind, kinds.filter((item) => item === kind).length])),
    refusedHosts: new Set(refused).size,
  };
}

const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / DAY_MS;

/**
 * İki ay sayacı. previous: { url, firstOn, code, confirmed } listesi; confirmed: iki ayrı ayda "sayfa yok" denmiş, bulgudur.
 * Düzgün yanıt ve kütükten çıkan adres satırı siler; "ulaşılamadı" satıra dokunmaz; kod son "sayfa yok" yanıtınındır.
 */
export function advanceGone(previous, outcomes, today) {
  const before = new Map(previous.map((entry) => [entry.url, entry]));
  return [...outcomes].flatMap(([url, { outcome, code }]) => {
    const entry = before.get(url);
    if (outcome === 'unreachable') return entry ?? [];
    if (outcome === 'ok') return [];
    if (entry === undefined) return { url, firstOn: today, code, confirmed: false };
    const counts = entry.firstOn.slice(0, 7) !== today.slice(0, 7) && daysBetween(entry.firstOn, today) >= MIN_DAYS_BETWEEN;
    return { ...entry, code, confirmed: entry.confirmed || counts };
  });
}
