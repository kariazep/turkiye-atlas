// GPX dosyasındaki noktaları okur (saf). Dosya dışarıdan gelir; bozuk, yarım ya da kötü niyetli olabilir. Bu yüzden okuyucu
// küçük ve katıdır: metni baştan sona bir kez tarar, geri dönmez, hata fırlatmaz; belge türü ve varlık tanımını kabul etmez.
// Yalnızca kökün hemen altındaki wpt öğelerinin lat ve lon'u ile name'i alınır; rota, iz, not, tarih ve bağlantılar atlanır.
// Ad alanı ön eki önemsizdir; GPX 1.0 ve 1.1 aynı okunur.
import { strings } from '../../strings';
import { roundCoordinates } from '../coordinates';
import type { Coordinates } from '../distance';
import { MAX_OWN_NAME_LENGTH } from '../journal/model';

export const MAX_GPX_BYTES = 2 * 1024 * 1024;
// 2 MB'a otuz binden çok nokta sığar; hepsini işlemek ekranı saniyelerce tutardı.
export const MAX_GPX_POINTS = 2000;

// not-gpx: kök öğe gpx değil ya da dosya UTF-8 değil. malformed: bozuk ya da yarım XML, sayı olmayan lat ya da lon.
// tracks-only: rota ya da iz var, nokta yok.
export type GpxError = 'too-large' | 'too-many-points' | 'not-gpx' | 'malformed' | 'no-points' | 'tracks-only';

// Adı temizlenmiş, beş ondalığa yuvarlanmış nokta. Dünyanın her yerinde olabilir.
export interface GpxPoint extends Coordinates {
  readonly name: string;
}

export type GpxResult =
  | { readonly ok: true; readonly points: readonly GpxPoint[] }
  | { readonly ok: false; readonly error: GpxError };

const fail = (error: GpxError): GpxResult => ({ ok: false, error });

const LT = '<'.charCodeAt(0);
const GT = '>'.charCodeAt(0);
const AMP = '&'.charCodeAt(0);
const SLASH = '/'.charCodeAt(0);
const EQUALS = '='.charCodeAt(0);
const QUOTES: readonly number[] = ['"'.charCodeAt(0), "'".charCodeAt(0)];

// Metnin sonundan sonrası NaN'dır ve hiçbir karşılaştırmayı geçmez.
const isSpace = (code: number) => code === 0x20 || code === 0x0a || code === 0x0d || code === 0x09;
const isDigit = (code: number) => code >= 0x30 && code <= 0x39;
// Harf, "_", ":" ve ASCII dışı; adın devamında rakam, "-" ve "." da olur.
const isNameStart = (code: number) =>
  (code >= 0x61 && code <= 0x7a) || (code >= 0x41 && code <= 0x5a) || code === 0x5f || code === 0x3a || code > 0x7f;
const isNamePart = (code: number) => isNameStart(code) || isDigit(code) || code === 0x2d || code === 0x2e;

function skipSpace(text: string, from: number): number {
  let at = from;
  while (isSpace(text.charCodeAt(at))) {
    at += 1;
  }
  return at;
}

// Öğe ya da öznitelik adının bittiği yer; ad yoksa verilen yer.
function nameEnd(text: string, from: number): number {
  let at = from;
  if (isNameStart(text.charCodeAt(at))) {
    do {
      at += 1;
    } while (isNamePart(text.charCodeAt(at)));
  }
  return at;
}

const localName = (name: string) => name.slice(name.lastIndexOf(':') + 1);

const ENTITIES = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"]]);
// "&" ile ";" arasının en uzunu; geçerli başvurular bundan kısadır.
const MAX_REFERENCE_LENGTH = 16;

// Sayısal başvurunun karakteri; rakam değilse, vekil harfse ya da Unicode'un dışındaysa undefined.
function characterOf(digits: string, radix: 10 | 16): string | undefined {
  let code = 0;
  for (const digit of digits) {
    code = code * radix + parseInt(digit, radix);
  }
  const valid = digits !== '' && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
  return valid ? String.fromCodePoint(code) : undefined;
}

// "&" ile başlayan başvurunun karşılığı ve bittiği yer; yalnızca beş hazır varlık ve sayısal başvuru tanınır.
function readReference(text: string, from: number): { value: string; end: number } | undefined {
  const body = text.slice(from + 1, from + 2 + MAX_REFERENCE_LENGTH);
  const length = body.indexOf(';');
  const name = body.slice(0, Math.max(0, length));
  const value = name.startsWith('#x')
    ? characterOf(name.slice(2), 16)
    : name.startsWith('#')
      ? characterOf(name.slice(1), 10)
      : ENTITIES.get(name);
  return value === undefined ? undefined : { value, end: from + 1 + length + 1 };
}

// Karakter verisini stop karakterine (yoksa metnin sonuna) kadar okur ve orayı döndürür; pieces verilmişse çözülmüş
// parçaları ona ekler. Tanınmayan başvuruda ya da öznitelik değerinin içindeki "<" işaretinde -1.
function readText(text: string, from: number, stop: number, pieces?: string[] | null): number {
  let start = from;
  let at = from;
  while (at < text.length) {
    const code = text.charCodeAt(at);
    if (code === stop) {
      break;
    }
    if (code === LT) {
      return -1;
    }
    if (code === AMP) {
      const reference = readReference(text, at);
      if (!reference) {
        return -1;
      }
      pieces?.push(text.slice(start, at), reference.value);
      at = reference.end;
      start = at;
    } else {
      at += 1;
    }
  }
  pieces?.push(text.slice(start, at));
  return at;
}

// Noktanın öznitelikleri, dosyadaki metniyle.
type RawPosition = Partial<Record<'lat' | 'lon', string>>;

// Başlangıç etiketinin adından sonrasını okur: bittiği yer ve öğenin aynı etikette kapanıp kapanmadığı ("/>"). position
// verilmişse lat ve lon ona yazılır. Etiket bozuksa undefined.
function readTagEnd(text: string, from: number, position: RawPosition | null): { end: number; isEmpty: boolean } | undefined {
  let at = from;
  for (;;) {
    const start = skipSpace(text, at);
    const code = text.charCodeAt(start);
    if (code === GT) {
      return { end: start + 1, isEmpty: false };
    }
    if (code === SLASH) {
      return text.charCodeAt(start + 1) === GT ? { end: start + 2, isEmpty: true } : undefined;
    }
    const stop = nameEnd(text, start);
    const equals = skipSpace(text, stop);
    const open = skipSpace(text, equals + 1);
    const quote = text.charCodeAt(open);
    // Öznitelikler boşlukla ayrılır.
    if (start === at || stop === start || text.charCodeAt(equals) !== EQUALS || !QUOTES.includes(quote)) {
      return undefined;
    }
    const name = position && text.slice(start, stop);
    const pieces = name === 'lat' || name === 'lon' ? [] : null;
    const close = readText(text, open + 1, quote, pieces);
    if (close === -1 || close === text.length) {
      return undefined;
    }
    if (position && pieces && (name === 'lat' || name === 'lon')) {
      if (position[name] !== undefined) {
        return undefined;
      }
      position[name] = pieces.join('');
    }
    at = close + 1;
  }
}

// Ondalık sayı ("38.5", "+38.5", "3.85E1"); değilse NaN. "0x26" ve "Infinity" gibi yazılışları Number kabul ederdi.
function degreeOf(value = ''): number {
  const digits = value.trim();
  for (const char of digits) {
    if (!'0123456789.+-eE'.includes(char)) {
      return NaN;
    }
  }
  const degree = digits === '' ? NaN : Number(digits);
  return Number.isFinite(degree) ? degree : NaN;
}

// Noktanın dosyadaki hâli; adı yoksa null.
interface Waypoint extends Coordinates {
  name: string | null;
}

// XML metnini bir kez tarar. at hep ileri gider: her adım ya ilerler ya da kod döndürür.
function scan(text: string): readonly Waypoint[] | GpxError {
  const waypoints: Waypoint[] = [];
  // Açık öğelerin adları, dıştan içe.
  const open: string[] = [];
  let hasRoot = false;
  let hasTrack = false;
  // İçinde bulunulan wpt ve onun okunmakta olan adı.
  let waypoint: Waypoint | null = null;
  let namePieces: string[] | null = null;
  let at = 0;

  const isInName = () => open.length === 3 && namePieces !== null;
  // Kök daha okunmadıysa dosya GPX değildir; okunduysa bozuktur.
  const broken = () => (hasRoot ? 'malformed' : 'not-gpx');
  // En içteki öğe kapandı.
  const close = () => {
    if (waypoint && open.length === 3 && namePieces) {
      waypoint.name = namePieces.join('');
      namePieces = null;
    } else if (waypoint && open.length === 2) {
      waypoints.push(waypoint);
      waypoint = null;
    }
    open.pop();
  };

  while (at < text.length) {
    if (text.charCodeAt(at) !== LT) {
      // Kökün dışında yalnızca boşluk olabilir.
      const next = open.length === 0 ? skipSpace(text, at) : readText(text, at, LT, isInName() ? namePieces : null);
      if (next === -1 || next === at) {
        return broken();
      }
      at = next;
    } else if (text.startsWith('<!--', at)) {
      const end = text.indexOf('-->', at + 4);
      if (end === -1) {
        return broken();
      }
      at = end + 3;
    } else if (text.startsWith('<?', at)) {
      const end = text.indexOf('?>', at + 2);
      if (end === -1) {
        return broken();
      }
      at = end + 2;
    } else if (open.length > 0 && text.startsWith('<![CDATA[', at)) {
      const end = text.indexOf(']]>', at + 9);
      if (end === -1) {
        return broken();
      }
      if (isInName()) {
        namePieces?.push(text.slice(at + 9, end));
      }
      at = end + 3;
    } else if (text.startsWith('<!', at)) {
      // Belge türü ve varlık tanımı kabul edilmez. GPX yerine kaydedilmiş internet sayfasına "bozuk" denmez.
      const isWebPage = !hasRoot && text.slice(at, at + 14).toLowerCase() === '<!doctype html';
      return isWebPage ? 'not-gpx' : 'malformed';
    } else if (text.charCodeAt(at + 1) === SLASH) {
      const name = open.at(-1);
      const end = name !== undefined && text.startsWith(name, at + 2) ? skipSpace(text, at + 2 + name.length) : -1;
      if (text.charCodeAt(end) !== GT) {
        return broken();
      }
      close();
      at = end + 1;
    } else {
      const nameStop = nameEnd(text, at + 1);
      const name = text.slice(at + 1, nameStop);
      const depth = open.length;
      const local = depth < 3 ? localName(name) : '';
      if (name === '' || (depth === 0 && (hasRoot || local !== 'gpx'))) {
        return broken();
      }
      hasRoot = true;
      const position: RawPosition | null = depth === 1 && local === 'wpt' ? {} : null;
      const tag = readTagEnd(text, nameStop, position);
      if (!tag) {
        return 'malformed';
      }
      if (position) {
        const [lat, lon] = [degreeOf(position.lat), degreeOf(position.lon)];
        if (Number.isNaN(lat) || Number.isNaN(lon)) {
          return 'malformed';
        }
        if (waypoints.length === MAX_GPX_POINTS) {
          return 'too-many-points';
        }
        waypoint = { lat, lon, name: null };
      } else if (depth === 1 && (local === 'rte' || local === 'trk')) {
        hasTrack = true;
      } else if (depth === 2 && waypoint?.name === null && local === 'name') {
        namePieces = [];
      }
      open.push(name);
      if (tag.isEmpty) {
        close();
      }
      at = tag.end;
    }
  }
  if (!hasRoot || open.length > 0) {
    return broken();
  }
  return waypoints.length > 0 ? waypoints : hasTrack ? 'tracks-only' : 'no-points';
}

// Denetim karakterleri, U+FFFE ve U+FFFF ile yazı yönünü çeviren işaretler: satırın kalanını da ters gösterirlerdi.
const isDropped = (code: number) =>
  code < 0x20 ||
  (code >= 0x7f && code <= 0x9f) ||
  (code >= 0x202a && code <= 0x202e) ||
  (code >= 0x2066 && code <= 0x2069) ||
  code === 0xfffe ||
  code === 0xffff;
// Görünmeyen karakterlerden oluşmuş ad boş sayılır.
const VISIBLE = /[^\p{Cc}\p{Cf}\p{Z}]/u;

// Boşluklar teke iner, atılacak karakterler atılır, ad sınırda kesilir. Karakter karakter yürür: vekil çift bölünmez,
// çok uzun adın sınırdan sonrasına bakılmaz. Görünür bir şey kalmıyorsa boş metin.
function cleanName(raw: string): string {
  let name = '';
  let gap = '';
  for (const char of raw) {
    if (char.trim() === '') {
      gap = name === '' ? '' : ' ';
    } else if (!isDropped(char.codePointAt(0) ?? 0)) {
      if (name.length + gap.length + char.length > MAX_OWN_NAME_LENGTH) {
        break;
      }
      name += gap + char;
      gap = '';
    }
  }
  return VISIBLE.test(name) ? name : '';
}

// Adları temizler, noktaları yuvarlar; aynı ad ve aynı yuvarlanmış noktayla yinelenenleri bire indirir.
function pointsOf(waypoints: readonly Waypoint[]): GpxPoint[] {
  const points = new Map<string, GpxPoint>();
  for (const waypoint of waypoints) {
    const point = { name: cleanName(waypoint.name ?? '') || strings.importPlaces.unnamed, ...roundCoordinates(waypoint) };
    const key = `${point.lat} ${point.lon} ${point.name}`;
    if (!points.has(key)) {
      points.set(key, point);
    }
  }
  return [...points.values()];
}

// Dosyanın baytlarını okur. Hangi girdi verilirse verilsin noktaları (en az bir) ya da kodu döndürür.
export function readGpx(bytes: Uint8Array): GpxResult {
  if (bytes.length > MAX_GPX_BYTES) {
    return fail('too-large');
  }
  let text: string;
  try {
    // Baştaki BOM'u çözücü atar.
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return fail('not-gpx');
  }
  const found = scan(text);
  return typeof found === 'string' ? fail(found) : { ok: true, points: pointsOf(found) };
}

// Seçilen dosyanın gereken yüzü (tarayıcının File nesnesi bunu karşılar).
export interface GpxFile {
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

// Dosyayı boyutunu denetleyerek okur; deftere dokunmaz.
export async function readGpxFile(file: GpxFile): Promise<GpxResult> {
  if (file.size > MAX_GPX_BYTES) {
    return fail('too-large');
  }
  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    return fail('malformed');
  }
  return readGpx(new Uint8Array(buffer));
}
