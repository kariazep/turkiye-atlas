// Aylık kontrolün metinleri: konunun başlığı, gövdesi, aylık yorumu ve çalışmanın özet sayfası (saf işlevler). Girdi sonuc.json'dur.
// Hepsi herkese açıktır. Yazılan yalnızca atlasın ve kütüğün kendi adları, buradaki sabit cümleler ve kimlikten kurulan
// bağlantılardır; OpenStreetMap'in ya da sitelerin metni hiç gelmez. Bulgu denetlenmemiştir, dil de bunu söyler.
import { groupThousands } from '../../src/lib/distance.ts';
import { formatDateTr, numberPossessive } from '../../src/lib/turkish.ts';
import { CLOSED_TAGS, OSM_ID } from './osm.mjs';
import { findStateLine, shortKey, writeStateLine } from './state.mjs';

// GitHub'ın sınırı 65.536 harftir.
export const MAX_BODY_LENGTH = 60_000;
// Bölümlerin satır sınırı. Raf ömründe il başına tek satır vardır; süresi dolan kaydı olan her il görünsün diye sınırı il sayısıdır.
export const MAX_ROWS = 30;
export const MAX_SHELF_ROWS = 81;
const ROW_STEP = 5;
const MAX_NAMES = 5;

const MANUAL_CHECK_URL = 'https://ci.turkpatent.gov.tr/';
const UNREAD = 'bu ay okunamadı';

// --- Adlar ve bağlantılar ---

// GitHub bildirimi ve gönderme bağlantısını biçimden sonra, düz metinde arar; ters bölü bunları durdurmaz, araya sıfır
// genişlikli harf girer.
const ZERO_WIDTH = '\u200B';

// Adı konuda yalnızca okunan metne çevirir: biçim, bağlantı, bildirim, gönderme, gizli satır ya da liste kuramaz.
export function plainText(value) {
  return value
    .replace(/\p{Cf}/gu, '')
    .replace(/[\p{Z}\p{Cc}]+/gu, ' ')
    .trim()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\\`*_~|[\]$]/g, '\\$&')
    // Satır başında liste ya da başlık çizgisi olabilecekler.
    .replace(/^\d+(?=[.)])/, '$&\\')
    .replace(/^[-+=]/, '\\$&')
    .replace(/[@#]|:(?=\/\/)|gh-(?=\d)|www(?=\.)/gi, `$&${ZERO_WIDTH}`);
}

const SAFE_ADDRESS = /^https?:\/\/[^\s\p{C}<>()"'`\\]+$/u;

// text hazır metindir. Bağlantı olamayan adres yanında düz metin olarak yazılır.
function link(text, address) {
  return SAFE_ADDRESS.test(address) ? `[${text}](${address.replaceAll('&', '&amp;')})` : `${text} (${plainText(address)})`;
}

// En çok beş ad, kalanı sayıyla: "A, B ve 3 kayıt daha".
function nameList(names, total, noun) {
  const shown = names.slice(0, MAX_NAMES);
  return { shown: shown.map(plainText).join(', '), rest: total > shown.length ? ` ${more(total - shown.length, noun)}` : '' };
}

// --- Sayılar ve tarihler ---

const more = (count, noun) => `ve ${groupThousands(count)} ${noun} daha`;

// İyelik ekli sayı: 2 → "2'si", 1240 → "1.240'ı", 2000 → "2.000'i".
function possessive(count) {
  const suffix = count > 0 && count % 1000 === 0 ? "'i" : numberPossessive(count).slice(String(count).length);
  return `${groupThousands(count)}${suffix}`;
}

const monthFormat = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// "2027-02" → "Şubat 2027"
function monthLabel(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Sonuç dosyası: ay tanınmıyor');
  return monthFormat.format(Date.parse(`${month}-01T00:00:00Z`));
}

// --- Bulgu satırları ---

const STATUS_ORDER = ['new', 'ongoing', 'fixed'];
const STATUS_TAGS = { new: 'yeni', ongoing: 'geçen aydan süren', fixed: 'düzeldi' };

// Sonuç dosyasından cümleye giren kod ve sayılar yalnızca bilinen değerlerdir; değilse hiçbir şey yazılmaz.
function known(value, isKnown, field) {
  if (!isKnown(value)) throw new Error(`Sonuç dosyası: ${field} tanınmıyor`);
  return value;
}
const tagName = ({ tag }) => known(tag, (value) => CLOSED_TAGS.includes(value), 'etiket');
const metersText = ({ meters }) => groupThousands(known(meters, Number.isInteger, 'metre'));

function goneText(code) {
  known(code, (value) => [404, 410, 'ENOTFOUND'].includes(value), 'yanıt kodu');
  return code === 'ENOTFOUND' ? null : `“sayfa yok” (${code}) yanıtı`;
}

const SENTENCES = {
  missing: () => 'Öğe silinmiş ya da başka öğeyle birleşmiş, denetlenmedi',
  closed: (finding) => `kullanım dışı etiketi var (${tagName(finding)}): kullanım dışı olabilir, denetlenmedi`,
  renamed: () => 'Haritadaki adı değişmiş, denetlenmedi',
  moved: (finding) => `Haritadaki yeri ${metersText(finding)} metre kaymış, denetlenmedi`,
  gone: ({ code }) => `İki aydır ${goneText(code) ?? 'sunucu bulunamıyor'}`,
};
// Düzelen bulguda eski cümle bugün için doğru değildir.
const FIXED_SENTENCES = {
  missing: () => 'öğe haritada yoktu',
  closed: (finding) => `kullanım dışı etiketi vardı (${tagName(finding)})`,
  renamed: () => 'haritadaki adı değişmişti',
  moved: (finding) => `haritadaki yeri ${metersText(finding)} metre kaymıştı`,
  gone: () => 'adres açılmıyordu',
};

function sentenceOf(finding) {
  const sentence = (finding.status === 'fixed' ? FIXED_SENTENCES : SENTENCES)[finding.reason](finding);
  return finding.status === 'fixed' ? `Bu ay görülmedi; önceki bulgu: ${sentence}` : sentence;
}

// Bulgunun kalın yazılan adı, yanındaki kısa bilgi ve alt satırı.
const DESCRIBE = {
  osm(finding) {
    const osm = known(finding.osm, (value) => OSM_ID.test(value), 'öğe');
    const title = link(plainText(finding.name), `https://www.openstreetmap.org/${osm}`);
    return { title, aside: ` · ${plainText(finding.province)}`, detail: sentenceOf(finding) };
  },
  links(finding) {
    const { shown, rest } = nameList(finding.sources, finding.sources.length, 'kaynak');
    return { title: link(shown, finding.url), aside: rest, detail: sentenceOf(finding) };
  },
  shelf({ province, recordCount, names }) {
    const { shown, rest } = nameList(names, recordCount, 'kayıt');
    return { title: `${plainText(province)}: ${groupThousands(recordCount)} kayıt`, aside: '', detail: `${shown}${rest}` };
  },
};

const MARK_START = '<!-- kontrol:';

// Düzelen satırda kutu yoktur, gelecek ay zaten çıkar. Satır sonundaki iki boşluk satır sonunu her yerde korur.
function findingRow(finding, ticked) {
  const { title, aside, detail } = DESCRIBE[finding.check](finding);
  const short = shortKey(finding.key);
  const box = finding.status === 'fixed' ? '' : `[${ticked.has(short) ? 'x' : ' '}] `;
  const tags = [STATUS_TAGS[finding.status], ...(finding.unread ? [UNREAD] : [])].map((tag) => `\`${tag}\``).join(' ');
  return `- ${box}**${title}**${aside} · ${tags} ${MARK_START}${short} -->  \n  ${detail}`;
}

// --- Bölümler ---

const sum = (findings, field) => findings.reduce((total, finding) => total + finding[field], 0);
const countRecords = (findings) => new Set(findings.map(({ record }) => record)).size;

const TYPE_NOUNS = { yer: 'yer', lezzet: 'lezzet', mekan: 'mekân', alinir: 'ne alınır kaydı' };

function nextStaleText(next) {
  if (next === null) return [];
  const counts = Object.entries(next.byType).map(([type, count]) => `${groupThousands(count)} ${TYPE_NOUNS[type]}`);
  return [`İlk dolacaklar: ${counts.join(', ')}, ${monthLabel(next.month)}.`];
}

// share: süren ve yeni bulguların bölümdeki payı; hidden: listeye sığmayan satırların sayısı; notes: bölümün son satırları.
const SECTIONS = [
  {
    check: 'osm',
    title: "OpenStreetMap'te değişen kayıtlar",
    share: (open, { counts }) => `${groupThousands(counts.records)} kayıttan ${possessive(countRecords(open))}`,
    hidden: (rows) => more(countRecords(rows), 'kayıt'),
    notes: () => [],
  },
  {
    check: 'links',
    title: 'Açılmayan kaynak adresleri',
    share: (open, { counts }) => `${groupThousands(counts.addresses)} adresten ${possessive(open.length)}`,
    hidden: (rows) => more(rows.length, 'adres'),
    notes: (open, { counts }) =>
      counts.unreachable > 0
        ? [`${groupThousands(counts.unreachable)} adrese bu ay ulaşılamadı; engel ya da geçici kesinti olabilir, bulgu sayılmaz.`]
        : [],
  },
  {
    check: 'shelf',
    title: 'Raf ömrü dolan kayıtlar',
    share: (open, { counts }) => `${groupThousands(counts.records)} kayıttan ${possessive(sum(open, 'recordCount'))}`,
    hidden: (rows) => more(sum(rows, 'recordCount'), 'kayıt'),
    notes: (open, { next }) => (open.length === 0 ? nextStaleText(next) : []),
  },
];

// Bölümün paragrafları: başlık, pay, liste, kalan sayı, notlar.
function sectionBlocks({ check, title, share, hidden, notes }, { findings, checks }, { ticked, limits }) {
  const status = checks[check];
  const rows = findings
    .filter((finding) => finding.check === check)
    .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
  const maxRows = limits[check];
  const open = rows.filter((finding) => finding.status !== 'fixed');
  const shown = rows.slice(0, maxRows).map((finding) => findingRow(finding, ticked));
  const isRead = status.status === 'read';
  return [
    `### ${title}`,
    isRead ? (open.length > 0 ? share(open, status) : 'yok') : UNREAD,
    ...(shown.length > 0 ? [shown.join('\n')] : []),
    ...(rows.length > shown.length ? [hidden(rows.slice(maxRows))] : []),
    ...(isRead ? notes(open, status) : []),
  ];
}

// Konunun okunan bölümü; özet sayfası da bunu yazar.
function reportBlocks(result, options) {
  const { totals } = result;
  const seen = totals.checked > 0 ? ` · baktıkların ${groupThousands(totals.checked)}` : '';
  return [
    `**Bu ay yeni ${groupThousands(totals.new)} bulgu · düzelen ${groupThousands(totals.fixed)} · geçen aydan süren ${groupThousands(totals.ongoing)}${seen}**`,
    ...SECTIONS.flatMap((section) => sectionBlocks(section, result, options)),
    '### Elle bakılacak',
    // Bulgu değildir: görünmez özeti yoktur, kutusu okunmaz ve her ay boş gelir.
    `- [ ] **${link('Yeni coğrafi işaret tescilleri', MANUAL_CHECK_URL)}**  \n  TÜRKPATENT sayfası açılır; betik bu siteyi okumaz`,
    '---',
    'Bulgular betiğin çıktısıdır, denetlenmedi. Kaydı insan düzeltir. Baktığın satırın kutusunu işaretlersen bir daha listelenmez.',
  ];
}

const page = (blocks) => `${blocks.join('\n\n')}\n`;

// --- Konu ---

export const issueTitle = ({ month }) => `Aylık kontrol: ${monthLabel(month)}`;

// Denenecek sınırlar, en genişten: önce yalnızca raf ömrünün satırları öteki bölümlerinkine iner, sonra üçü birlikte sıfıra.
const ROW_LIMITS = [];
for (let shelf = MAX_SHELF_ROWS; shelf > MAX_ROWS; shelf -= ROW_STEP) ROW_LIMITS.push({ osm: MAX_ROWS, links: MAX_ROWS, shelf });
for (let rows = MAX_ROWS; rows >= 0; rows -= ROW_STEP) ROW_LIMITS.push({ osm: rows, links: rows, shelf: rows });

/**
 * Konunun gövdesi; son satırı durum satırıdır ve hiç kesilmez. ticked: işaretli yazılacak kutuların kısa özetleri.
 * Sınıra sığmazsa bölümlerin satırları azaltılır; satırsız da sığmıyorsa hata verir, gövde yarım yazılmaz.
 */
export function issueBody(result, ticked = new Set()) {
  const stateLine = writeStateLine(result.state.next);
  for (const limits of ROW_LIMITS) {
    const body = page([...reportBlocks(result, { ticked, limits }), stateLine]);
    if (body.length <= MAX_BODY_LENGTH) return body;
  }
  throw new Error(`Konunun gövdesi ${groupThousands(MAX_BODY_LENGTH)} harfe sığmıyor`);
}

export const issueComment = ({ month, totals }) =>
  `${monthLabel(month)}: yeni ${groupThousands(totals.new)}, düzelen ${groupThousands(totals.fixed)}, süren ${groupThousands(totals.ongoing)}.`;

const TICKED_ROW = new RegExp(`^\\s*[-*+] \\[[xX]\\].*${MARK_START}([0-9a-f]{12}) -->`);

// Gövdede işaretli kutuların kısa özetleri. Satırın metnine bakılmaz; özeti olmayan kutu yok sayılır.
export function tickedMarks(body) {
  return new Set(body.split(/\r\n|\r|\n/).flatMap((line) => TICKED_ROW.exec(line)?.[1] ?? []));
}

// Denetimlerin girdisi (--state dosyası). body: konunun gövdesi; konu yoksa ya da gövdesi boşsa null.
export function stateInput(body) {
  return { state: findStateLine(body ?? ''), checked: [...tickedMarks(body ?? '')] };
}

// --- Özet sayfası ---

const RESET_NOTES = {
  missing: 'Önceki durum bulunamadı, kontrol sıfırdan başladı: bütün bulgular yeni sayıldı.',
  broken: 'Konudaki durum satırı okunamadı, kontrol sıfırdan başladı: bütün bulgular yeni sayıldı.',
};

const UNREAD_REASONS = {
  'time-limit': 'süre doldu',
  'request-failed': 'sunucu yanıt vermedi',
  partial: 'yanıt yarım geldi',
  'too-many-missing': "öğelerin yüzde 10'undan çoğu yanıtta yoktu",
  'no-response': 'hiçbir adres yanıt vermedi',
};

function countLines({ osm, links, shelf }) {
  const count = groupThousands;
  const line = (name, { status, reason }, text) => `- ${name}: ${status === 'read' ? text() : `okunamadı, ${UNREAD_REASONS[reason]}.`}`;
  return [
    line('OpenStreetMap', osm, () => `${count(osm.counts.records)} kayıt için ${count(osm.counts.elements)} öğe soruldu; yanıtta olmayan ${count(osm.counts.missingElements)}.`),
    line(
      'Kaynak adresleri',
      links,
      () =>
        `${count(links.counts.hosts)} sitede ${count(links.counts.addresses)} adres; açılan ${count(links.counts.ok)}, “sayfa yok” diyen ya da sunucusu bulunamayan ${count(links.counts.gone)}, ulaşılamayan ${count(links.counts.unreachable)}. İsteği reddeden site ${count(links.counts.refusedHosts)}.`,
    ),
    line('Raf ömrü', shelf, () => `${count(shelf.counts.records)} kayıt; süresi dolan ${count(shelf.counts.stale)}.`),
  ].join('\n');
}

const pendingRow = ({ url, sources, code, firstOn }) => {
  const { shown, rest } = nameList(sources, sources.length, 'kaynak');
  return `- ${link(shown, url)}${rest} · ${goneText(code) ?? 'sunucu bulunamadı'}, ilk kez ${formatDateTr(firstOn)}`;
};

/**
 * Çalışmanın özet sayfası: konudaki gövdenin okunan bölümü (durum satırı olmadan), bekleyen adresler ve çalışmanın sayıları.
 * mode: 'deneme' | 'yaz'.
 */
export function runSummary(result, mode) {
  const { checks, pending, state } = result;
  const isTrial = mode !== 'yaz';
  return page([
    `## ${issueTitle(result)}${isTrial ? ' (deneme)' : ''}`,
    ...(isTrial ? ['Deneme: konuya dokunulmadı. Kipte “yaz” seçilseydi konuya bu metin yazılırdı; bekleyen adresler ve sayılar yalnızca bu sayfadadır.'] : []),
    ...(state.reset === null ? [] : [RESET_NOTES[state.reset]]),
    ...reportBlocks(result, { ticked: new Set(), limits: ROW_LIMITS[0] }),
    '### Bekleyen adresler',
    ...(pending.length === 0
      ? ['yok']
      : [
          'Bir kez “sayfa yok” diyen ya da sunucusu bulunamayan adresler; bulgu sayılmaz. En az 20 gün sonra, başka bir ayda yine böyleyse konuya yazılır.',
          pending.map(pendingRow).join('\n'),
        ]),
    '### Çalışmanın sayıları',
    countLines(checks),
  ]);
}
