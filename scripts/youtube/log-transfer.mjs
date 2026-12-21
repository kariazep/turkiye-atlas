// İş günlüğü (job log) üzerinden veri aktarımı için saf yardımcılar.
// Yapıt (artifact) indirilemeyen ortamlarda çekilen veri, günlüğe sıkıştırılmış ve base64 ile
// kodlanmış kısa satırlar hâlinde yazılır; indirilen günlük dosyasından yeniden çözülür.
// Ağa çıkmaz; fetch-youtube.mjs ve read-log-data.mjs kullanır.
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

export const BEGIN_MARKER = '<<<ATLAS-VERI-BASLA>>>';
export const END_MARKER = '<<<ATLAS-VERI-BITIR>>>';

const SHA_PREFIX = 'sha256:';
// GitHub her günlük satırının başına zaman damgası ekler: 2026-12-12T20:31:35.1234567Z
const TIMESTAMP_PREFIX = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z /;
// Renk ve imleç kodları gibi ANSI kaçış dizileri.
// eslint-disable-next-line no-control-regex
const ANSI_ESCAPE = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;
const BASE64_LINE = /^[A-Za-z0-9+/=]+$/;
const SHA_LINE = /^sha256:([0-9a-f]{64})$/;

function sha256Hex(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

// Değeri günlüğe yazılacak satırlara çevirir: başlangıç işareti, base64 parçaları, sha256 satırı, bitiş işareti.
export function encodeForLog(value, { lineLength = 100 } = {}) {
  if (!Number.isInteger(lineLength) || lineLength < 4) {
    throw new Error('lineLength en az 4 olan bir tam sayı olmalı');
  }
  const json = JSON.stringify(value);
  if (json === undefined) throw new Error('değer JSON olarak yazılamıyor');
  const encoded = gzipSync(Buffer.from(json, 'utf8')).toString('base64');
  const lines = [BEGIN_MARKER];
  for (let start = 0; start < encoded.length; start += lineLength) {
    lines.push(encoded.slice(start, start + lineLength));
  }
  lines.push(`${SHA_PREFIX}${sha256Hex(json)}`);
  lines.push(END_MARKER);
  return lines;
}

// Günlük satırını sadeleştirir: zaman damgası, ANSI kodları ve baştaki/sondaki boşluklar atılır.
function cleanLine(line) {
  return line.replace(/\r$/, '').replace(ANSI_ESCAPE, '').replace(TIMESTAMP_PREFIX, '').trim();
}

// Günlük metnindeki son tam bloğu bulur, çözer, sha256 ile doğrular ve değeri döndürür.
export function decodeFromLog(text) {
  const lines = String(text ?? '')
    .split('\n')
    .map(cleanLine);

  // Son bitiş işaretinden geriye doğru, ona en yakın başlangıç işareti aranır.
  let end = -1;
  let begin = -1;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (end === -1) {
      if (lines[index] === END_MARKER) end = index;
    } else if (lines[index] === BEGIN_MARKER) {
      begin = index;
      break;
    }
  }
  if (end === -1 || begin === -1) {
    throw new Error(`günlükte tam bir veri bloğu bulunamadı (${BEGIN_MARKER} … ${END_MARKER})`);
  }

  const chunks = [];
  let expectedSha;
  for (const line of lines.slice(begin + 1, end)) {
    if (line === '') continue;
    const shaMatch = SHA_LINE.exec(line);
    if (shaMatch) {
      if (expectedSha !== undefined) throw new Error('veri bloğunda birden çok sha256 satırı var');
      expectedSha = shaMatch[1];
      continue;
    }
    if (BASE64_LINE.test(line)) {
      chunks.push(line);
      continue;
    }
    throw new Error(`veri bloğunda tanınmayan satır var: ${line.slice(0, 40)}`);
  }
  if (chunks.length === 0) throw new Error('veri bloğu boş; base64 satırı yok');
  if (expectedSha === undefined) throw new Error('veri bloğunda sha256 satırı yok');

  const encoded = chunks.join('');
  if (encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) {
    throw new Error('veri bloğu bozuk: base64 metni geçersiz');
  }
  let json;
  try {
    json = gunzipSync(Buffer.from(encoded, 'base64')).toString('utf8');
  } catch (error) {
    throw new Error(`veri bloğu bozuk: sıkıştırma açılamadı (${error.message})`, { cause: error });
  }
  if (sha256Hex(json) !== expectedSha) {
    throw new Error('veri bloğu bozuk: sha256 özeti tutmuyor');
  }
  try {
    return JSON.parse(json);
  } catch (error) {
    throw new Error(`veri bloğu bozuk: JSON ayrıştırılamadı (${error.message})`, { cause: error });
  }
}
