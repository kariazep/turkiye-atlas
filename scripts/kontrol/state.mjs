// Bulguların aydan aya taşınan durumu: kuralları ve konunun sonunda duran görünmez satırı (saf işlevler).
// Durum: { month, commented, findings, gone }
//   month: son çalışılan ay (YYYY-AA; hiç çalışılmadıysa null); commented: son yorum yazılan ay ya da null
//   findings: { key, since, fixed, checked, meters } — since ilk görülen ay; fixed düzeldiği ay ya da null; checked "baktım"
//   gone: { url, firstOn, code, confirmed } — "sayfa yok" diyen adresler (links.mjs, advanceGone)
// Bulgu anahtarı "denetim|neden|hedef"tir: osm|closed:disused|yer:23-x, links|gone|https://…, shelf|stale|mekan:23-y.
import { createHash } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { CLOSED_TAGS, MAX_SHIFT_M } from './osm.mjs';

const VERSION = 1;
const LINE_START = '<!-- aylik-kontrol-durum:';
const LINE = /^<!-- aylik-kontrol-durum:(\d+) ([A-Za-z0-9+/]+=*) -->$/;
// Açılmış durumun sınırı; bütün kayıtlar aynı anda bulgu olsa da 300 KB'ı geçmez.
const MAX_STATE_BYTES = 1_000_000;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const WEB_ADDRESS = /^https?:\/\/[^\s<>"`\\]+$/;
const RECORD = '(?:yer|lezzet|mekan|alinir):([1-9]\\d?)-[a-z0-9-]+';
const RECORD_KEY = new RegExp(
  `^(?:osm\\|(?:missing|moved|renamed|closed:(?:${CLOSED_TAGS.join('|')}))|shelf\\|stale)\\|${RECORD}$`,
);
const LINK_KEY_START = 'links|gone|';

export const emptyState = () => ({ month: null, commented: null, findings: [], gone: [] });

export const findingKey = (check, reason, target) => `${check}|${reason}|${target}`;

export function parseFindingKey(key) {
  const [check, reason] = key.split('|', 2);
  return { check, reason, target: key.slice(check.length + reason.length + 2) };
}

// Kayıt anahtarının plakası: "mekan:23-x" → 23.
const plateOf = (record) => Number(/:(\d+)-/.exec(record)[1]);

// Bulgu satırının sonundaki görünmez yorumda duran kısa özet; işaretli kutu bununla eşleşir.
export function shortKey(key) {
  return createHash('sha256').update(key).digest('hex').slice(0, 12);
}

// --- Durum satırı ---

// Yazılan satır geri okunur; okunamıyorsa hata verir. Yoksa "baktım"lar bir sonraki ay sessizce silinirdi.
export function writeStateLine({ month, commented, findings, gone }) {
  const rows = [
    month,
    commented,
    findings.map(({ key, since, fixed, checked, meters }) => [key, since, fixed ?? 0, checked ? 1 : 0, meters ?? 0]),
    gone.map(({ url, firstOn, code, confirmed }) => [url, firstOn, code, confirmed ? 1 : 0]),
  ];
  const line = `${LINE_START}${VERSION} ${deflateRawSync(JSON.stringify(rows), { level: 9 }).toString('base64')} -->`;
  if (readStateLine(line).reset !== null) throw new Error('Durum satırı geri okunamıyor');
  return line;
}

// Gövdedeki durum satırı (birden çoksa sonuncusu), bozuk olsa da olduğu gibi; hiç yoksa null.
export function findStateLine(body) {
  return body.split(/\r\n|\r|\n/).findLast((line) => line.startsWith(LINE_START)) ?? null;
}

const isFlag = (value) => value === 0 || value === 1;
const isMonth = (value) => typeof value === 'string' && MONTH.test(value);
const isAddress = (value) => typeof value === 'string' && WEB_ADDRESS.test(value) && URL.canParse(value);
const isKey = (value) =>
  typeof value === 'string' &&
  (RECORD_KEY.test(value) || (value.startsWith(LINK_KEY_START) && isAddress(value.slice(LINK_KEY_START.length))));
// Metre yalnızca kaymada vardır ve bulgu sayılan eşiği aşar.
const isMeters = (value, key) => Number.isInteger(value) && (parseFindingKey(key).reason === 'moved' ? value > MAX_SHIFT_M : value === 0);
const isFinding = (row) =>
  Array.isArray(row) &&
  row.length === 5 &&
  isKey(row[0]) &&
  isMonth(row[1]) &&
  (row[2] === 0 || isMonth(row[2])) &&
  isFlag(row[3]) &&
  isMeters(row[4], row[0]);
const isGone = (row) =>
  Array.isArray(row) &&
  row.length === 4 &&
  isAddress(row[0]) &&
  typeof row[1] === 'string' &&
  DAY.test(row[1]) &&
  [404, 410, 'ENOTFOUND'].includes(row[2]) &&
  isFlag(row[3]);
const isListOf = (value, isRow) =>
  Array.isArray(value) && value.every(isRow) && new Set(value.map(([id]) => id)).size === value.length;

// Süren bağlantı bulgusunun cümlesi, adresin iki ayda sayılmış satırındaki koddan kurulur; o satır yoksa durum tutarsızdır.
function linksHaveRows(findings, gone) {
  const confirmed = new Set(gone.filter((row) => row[3] === 1).map(([url]) => url));
  return findings
    .filter(([key, , fixed]) => fixed === 0 && key.startsWith(LINK_KEY_START))
    .every(([key]) => confirmed.has(key.slice(LINK_KEY_START.length)));
}

/**
 * Satırı okur. Satır yoksa ('missing') ya da bozuksa ('broken') durum sıfırdan başlar ve reset bunu söyler; yoksa reset null.
 * Konuyu düzenleyebilen biri satırı değiştirebilir; bu yüzden her alan ve alanların birbirini tuttuğu denetlenir, açılan boyut
 * sınırlıdır. Kabul edilen durum konunun yazılmasını durdurmamalıdır: yoksa satır hiç yenilenmez, her çalışma yarıda kalırdı.
 */
export function readStateLine(line) {
  if (line === null) return { state: emptyState(), reset: 'missing' };
  const broken = { state: emptyState(), reset: 'broken' };
  const [, version, data] = LINE.exec(line.trimEnd()) ?? [];
  if (Number(version) !== VERSION) return broken;
  let rows;
  try {
    rows = JSON.parse(inflateRawSync(Buffer.from(data, 'base64'), { maxOutputLength: MAX_STATE_BYTES }).toString('utf8'));
  } catch {
    return broken;
  }
  if (!Array.isArray(rows) || rows.length !== 4) return broken;
  const [month, commented, findings, gone] = rows;
  if (![month, commented].every((value) => value === null || isMonth(value))) return broken;
  if (!isListOf(findings, isFinding) || !isListOf(gone, isGone) || !linksHaveRows(findings, gone)) return broken;
  return {
    state: {
      month,
      commented,
      findings: findings.map(([key, since, fixed, checked, meters]) => ({
        key,
        since,
        fixed: fixed === 0 ? null : fixed,
        checked: checked === 1,
        meters: meters === 0 ? null : meters,
      })),
      gone: gone.map(([url, firstOn, code, confirmed]) => ({ url, firstOn, code, confirmed: confirmed === 1 })),
    },
    reset: null,
  };
}

// --- Bulgunun ömrü ---

/**
 * Durumdaki bulguların satırları: { key, short, entries }. Raf ömründe il başına tek satır vardır ve bakılmamış kayıtları
 * kapsar (hepsi düzeldiyse düzelenleri); satırın anahtarı kapsadığı kayıtlardan kurulur, kutusu yalnızca onları kapsar.
 */
export function findingRows(findings) {
  const rows = [];
  const byPlate = new Map();
  for (const entry of findings) {
    const { check, target } = parseFindingKey(entry.key);
    if (entry.checked) continue;
    if (check !== 'shelf') rows.push({ key: entry.key, short: shortKey(entry.key), entries: [entry] });
    else byPlate.set(plateOf(target), [...(byPlate.get(plateOf(target)) ?? []), entry]);
  }
  for (const entries of byPlate.values()) {
    const open = entries.filter(({ fixed }) => fixed === null);
    const covered = open.length > 0 ? open : entries;
    const key = findingKey('shelf', 'stale', covered.map((entry) => parseFindingKey(entry.key).target).sort().join(','));
    rows.push({ key, short: shortKey(key), entries: covered });
  }
  return rows;
}

const tick = (findings, marks) => {
  const ticked = new Set(findingRows(findings).filter(({ short }) => marks.has(short)).flatMap(({ entries }) => entries));
  return findings.map((entry) => (ticked.has(entry) ? { ...entry, checked: true } : entry));
};

/**
 * Bulguların bu ayki hâli. current: denetim → bugünkü bulgular ({ key, meters? } listesi) ya da okunamadıysa null.
 * marks: gövdede işaretli kutuların kısa özetleri. Karşılaştırma önceki ayladır: aynı ay ikinci çalışma "yeni"yi "süren"e
 * çevirmez, düzeleni düşürmez. Okunamayan denetimin bulguları olduğu gibi kalır.
 * isTracked(denetim, hedef): hedef hâlâ izleniyor mu. İzlenmeyen hedefe bakılmamıştır; bulgusu düzeldi diye yazılmaz, düşer.
 */
export function advanceFindings({ findings, marks, reset, month, current, isTracked = () => true }) {
  const found = new Map(
    Object.values(current).flatMap((list) => (list ?? []).map(({ key, meters = null }) => [key, meters])),
  );
  const isUnread = ({ key }) => current[parseFindingKey(key).check] === null;
  // İşaretler önce uygulanır: il satırının kısa özeti, önceki listedeki bütün kayıtlardan kuruludur.
  const previous = tick(findings, marks).filter(({ key, fixed }) => {
    const { check, target } = parseFindingKey(key);
    // Geçmiş aylarda düzelenler listeden çıkar.
    return isTracked(check, target) && (fixed === null || fixed === month);
  });
  const kept = previous.flatMap((entry) => {
    if (isUnread(entry)) return entry;
    if (found.has(entry.key)) return { ...entry, fixed: null, meters: found.get(entry.key) };
    // Bu ay görülüp yine bu ay kaybolan bulgu önceki ayda yoktu; düzelen sayılmaz.
    return entry.since === month ? [] : { ...entry, fixed: month };
  });
  const known = new Set(previous.map(({ key }) => key));
  const added = [...found]
    .filter(([key]) => !known.has(key))
    .map(([key, meters]) => ({ key, since: month, fixed: null, checked: false, meters }));
  // Durum satırı kaybolduysa gövdedeki işaretler yeni kurulan bulgulara uygulanır.
  return [...kept, ...(reset === null ? added : tick(added, marks))];
}

// Bulgunun bu ayki durumu.
export function statusOf({ since, fixed }, month) {
  if (fixed !== null) return 'fixed';
  return since === month ? 'new' : 'ongoing';
}
