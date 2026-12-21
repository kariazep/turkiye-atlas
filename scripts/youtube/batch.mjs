// YouTube çekiminin il bağımsız çekirdeği: her kanalın yükleme listesi BİR KEZ taranır, her video
// her ilin terim listesiyle ayrı ayrı süzülür; il sayısı API çağrısı sayısını (kotayı) değiştirmez.
// Ayrıca il çıktısını, çok illi birleşik veriyi, birleşik veriyi illere ayırmayı ve iş özeti tablosunu üretir.
// Ağa kendisi çıkmaz: API çağrısı "call" işleviyle dışarıdan verilir (testlerde sahte istemci).
import { matchesTerms, pickVideo } from './youtube.mjs';

export const PAGE_SIZE = 50;
export const NOTE = 'YouTube Data API verisi; depoya kaydedilmez, en çok 30 gün saklanır.';
// Çok illi birleşik verinin biçim adı (günlükteki kodlanmış blokta da bu biçim taşınır).
export const MULTI_FORMAT = 'atlas-youtube-coklu';

// Her çağrıyı etkileyen hata nedenleri: biri görülürse iş hemen durur.
export const FATAL_REASONS = new Set([
  'keyInvalid',
  'API_KEY_INVALID',
  'accessNotConfigured',
  'SERVICE_DISABLED',
  'quotaExceeded',
  'dailyLimitExceeded',
  'API_KEY_SERVICE_BLOCKED',
]);

// Bütün çağrıları etkileyen API hatası: tarama durur.
export class FatalApiError extends Error {
  constructor(message, { channel, cause } = {}) {
    super(message, { cause });
    this.name = 'FatalApiError';
    this.channel = channel;
  }
}

function errorReasons(error) {
  return Array.isArray(error?.reasons) ? error.reasons : [error?.reason].filter(Boolean);
}

function emptyChannelResult(channel) {
  return {
    name: channel.name,
    handle: channel.handle,
    channelId: null,
    channelTitle: null,
    scanned: 0,
    capped: false,
    matched: [],
  };
}

// Yeniden eskiye; tarihi olmayanlar sonda.
function byNewest(a, b) {
  if (!a.publishedAt && !b.publishedAt) return 0;
  if (!a.publishedAt) return 1;
  if (!b.publishedAt) return -1;
  return b.publishedAt.localeCompare(a.publishedAt);
}

// Bir kanalı tarar; her il için ayrı kanal sonucu döndürür (taranan sayısı her ilde aynıdır).
async function scanChannel({ channel, provinces, call, maxVideos, pageSize }) {
  const perProvince = provinces.map(() => emptyChannelResult(channel));
  const setAll = (key, value) => {
    for (const result of perProvince) result[key] = value;
  };

  const channelData = await call('channels', { part: 'snippet,contentDetails', forHandle: channel.handle });
  const item = Array.isArray(channelData?.items) ? channelData.items[0] : undefined;
  if (!item) {
    setAll('error', 'kanal bulunamadı');
    return perProvince;
  }
  setAll('channelId', typeof item.id === 'string' ? item.id : null);
  setAll('channelTitle', typeof item.snippet?.title === 'string' ? item.snippet.title : null);
  const uploads = item.contentDetails?.relatedPlaylists?.uploads;
  if (typeof uploads !== 'string' || uploads === '') {
    setAll('error', 'kanalın yükleme listesi bulunamadı');
    return perProvince;
  }

  let scanned = 0;
  let capped = false;
  let pageToken;
  for (;;) {
    const remaining = maxVideos - scanned;
    const params = { part: 'snippet,contentDetails', playlistId: uploads, maxResults: String(Math.min(pageSize, remaining)) };
    if (pageToken) params.pageToken = pageToken;
    const page = await call('playlistItems', params);
    const items = Array.isArray(page?.items) ? page.items : [];
    for (const entry of items) {
      if (scanned >= maxVideos) break;
      scanned += 1;
      const video = pickVideo(entry);
      if (!video) continue;
      const text = `${video.title}\n${video.description}`;
      provinces.forEach((province, index) => {
        const matchedTerms = matchesTerms(text, province.terms);
        if (matchedTerms.length > 0) perProvince[index].matched.push({ ...video, matchedTerms });
      });
    }
    pageToken = typeof page?.nextPageToken === 'string' && page.nextPageToken !== '' ? page.nextPageToken : undefined;
    if (!pageToken) break;
    if (scanned >= maxVideos) {
      capped = true;
      break;
    }
    // Boş sayfada ilerleme olmazsa sonsuz döngüye girilmez.
    if (items.length === 0) break;
  }
  setAll('scanned', scanned);
  setAll('capped', capped);
  for (const result of perProvince) result.matched.sort(byNewest);
  return perProvince;
}

/**
 * Kanalları sırayla tarar; her kanal bir kez çekilir, videolar her ilin terimleriyle ayrı süzülür.
 * Kanal bazında hata o kanalın sonucuna yazılır ve sürülür; FATAL_REASONS içindeki bir neden
 * görülürse FatalApiError fırlatılır.
 * @param {{
 *   channels: Array<{ name: string, handle: string }>,
 *   provinces: Array<{ plate: number, terms: string[] }>,
 *   call: (path: string, params: Record<string, string>) => Promise<any>,
 *   maxVideos: number,
 *   pageSize?: number,
 *   cleanMessage?: (text: string) => string,
 *   log?: (line: string) => void,
 * }} options
 * @returns {Promise<Map<number, object[]>>} plaka → kanal sonuçları (kanal sırasıyla)
 */
export async function scanChannels({
  channels,
  provinces,
  call,
  maxVideos,
  pageSize = PAGE_SIZE,
  cleanMessage = (text) => text,
  log = console.log,
}) {
  const byPlate = new Map(provinces.map((province) => [province.plate, []]));
  for (const channel of channels) {
    let perProvince;
    try {
      perProvince = await scanChannel({ channel, provinces, call, maxVideos, pageSize });
    } catch (error) {
      const message = cleanMessage(error?.message ?? String(error));
      if (errorReasons(error).some((reason) => FATAL_REASONS.has(reason))) {
        throw new FatalApiError(`tüm çağrıları etkileyen API hatası, iş durduruldu (${channel.name}): ${message}`, {
          channel: channel.name,
        });
      }
      perProvince = provinces.map(() => ({ ...emptyChannelResult(channel), error: message }));
    }
    provinces.forEach((province, index) => byPlate.get(province.plate).push(perProvince[index]));

    const first = perProvince[0];
    if (first.error) {
      log(`${channel.name}: hata — ${first.error}`);
    } else {
      const counts =
        provinces.length === 1
          ? `eşleşen ${first.matched.length}`
          : `eşleşen ${provinces.map((province, index) => `${province.plate}:${perProvince[index].matched.length}`).join(' ')}`;
      log(`${channel.name}: taranan ${first.scanned}, ${counts}${first.capped ? ' (üst sınıra ulaşıldı)' : ''}`);
    }
  }
  return byPlate;
}

/**
 * Bir ilin çıktısı; tek il çalışmasının bugünkü çıktı biçimiyle aynıdır.
 * @param {{ plate: number, terms: string[], channelResults: object[], fetchedOn: string }} options
 */
export function buildProvinceOutput({ plate, terms, channelResults, fetchedOn }) {
  const failedChannels = channelResults.filter((result) => result.error).length;
  return {
    note: NOTE,
    fetchedOn,
    plate,
    terms,
    totals: {
      channels: channelResults.length,
      scanned: channelResults.reduce((sum, result) => sum + result.scanned, 0),
      matched: channelResults.reduce((sum, result) => sum + result.matched.length, 0),
      failedChannels,
    },
    channels: channelResults,
  };
}

/**
 * Çok illi çalışmanın birleşik verisi (günlükteki kodlanmış blok bunu taşır).
 * @param {{ outputs: object[], fetchedOn: string, apiCalls: object }} options
 */
export function buildCombinedPayload({ outputs, fetchedOn, apiCalls }) {
  return {
    format: MULTI_FORMAT,
    note: NOTE,
    fetchedOn,
    plates: outputs.map((output) => output.plate),
    apiCalls,
    provinces: outputs,
  };
}

const isPlate = (value) => Number.isInteger(value) && value >= 1 && value <= 81;

/**
 * Günlükten çözülen veriyi il il ayırır. Birleşik veride her il; tek il verisinde o il döner.
 * Biçim tanınmazsa Error fırlatır.
 * @param {any} data
 * @returns {Array<{ plate: number, data: object }>}
 */
export function splitProvinces(data) {
  if (data && typeof data === 'object' && data.format === MULTI_FORMAT) {
    if (!Array.isArray(data.provinces) || data.provinces.length === 0) {
      throw new Error('birleşik veride "provinces" dizisi yok ya da boş');
    }
    const seen = new Set();
    return data.provinces.map((province, index) => {
      if (!isPlate(province?.plate)) throw new Error(`birleşik verideki ${index}. ilin plakası geçersiz`);
      if (seen.has(province.plate)) throw new Error(`birleşik veride plaka iki kez var: ${province.plate}`);
      seen.add(province.plate);
      return { plate: province.plate, data: province };
    });
  }
  if (data && typeof data === 'object' && isPlate(data.plate)) return [{ plate: data.plate, data }];
  throw new Error('veri biçimi tanınmadı: ne tek il verisi (plate) ne de birleşik veri (format)');
}

// Markdown tablo hücresi.
function cell(text) {
  return String(text).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
}

/**
 * Çok illi çalışmanın iş özeti: il başına eşleşen video sayısı, kanal başına taranan sayısı ve kota.
 * Yalnızca sayılar ve hatalar yazılır; video başlığı ya da açıklaması yazılmaz.
 * @param {object} combined buildCombinedPayload çıktısı
 * @param {(plate: number) => string | null} [nameOf]
 * @returns {string}
 */
export function buildYoutubeSummary(combined, nameOf = () => null) {
  const lines = ['## YouTube verisi', '', '| İl | Eşleşen video | Hatalı kanal |', '|---|---|---|'];
  for (const output of combined.provinces) {
    const name = nameOf(output.plate);
    lines.push(
      `| ${cell(`${output.plate}${name ? ` ${name}` : ''}`)} | ${output.totals.matched} | ${output.totals.failedChannels} |`,
    );
  }
  lines.push('');
  lines.push('Kanallar (her kanal bir kez tarandı):');
  const first = combined.provinces[0];
  for (const channel of first?.channels ?? []) {
    lines.push(
      channel.error
        ? `- ${cell(channel.name)}: hata — ${cell(channel.error)}`
        : `- ${cell(channel.name)}: taranan ${channel.scanned}${channel.capped ? ' (üst sınıra ulaşıldı)' : ''}`,
    );
  }
  const calls = combined.apiCalls ?? {};
  lines.push('');
  lines.push(
    `Kota: channels.list ${calls.channels ?? 0}, playlistItems.list ${calls.playlistItems ?? 0} çağrı; HTTP isteği ${calls.requests ?? 0} (yaklaşık ${calls.units ?? 0} birim, günlük sınır 10.000).`,
  );
  return `${lines.join('\n')}\n`;
}
