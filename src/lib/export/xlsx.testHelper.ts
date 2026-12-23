// Testler için küçük ve katı okuyucular: ZIP ve tek sayfalı Excel çalışma kitabı. Yazıcılardan bağımsızdırlar; sağlama
// toplamı, sayılar ya da başvurular tutmazsa hata fırlatırlar.
import { childrenNamed, readXml, type XmlElement } from './xml.testHelper';

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

// CRC-32, tablo kullanmadan bit bit.
export function slowCrc(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntry {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly crc: number;
  readonly flags: number;
  readonly time: number;
  readonly date: number;
}

// Sondaki kayıttan merkez dizine, oradan dosyalara gider. Dosyaların arasında boşluk ya da fazlalık olamaz.
export function readZip(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (at: number) => view.getUint16(at, true);
  const u32 = (at: number) => view.getUint32(at, true);
  const nameAt = (at: number, length: number) => new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(at, at + length));
  const end = bytes.length - 22;
  assert(end >= 0 && u32(end) === 0x06054b50, 'ZIP sonu yok');
  assert(u16(end + 4) === 0 && u16(end + 6) === 0 && u16(end + 20) === 0, 'Birden çok disk ya da açıklama var');
  const [count, size, start] = [u16(end + 10), u32(end + 12), u32(end + 16)];
  assert(u16(end + 8) === count && start + size === end, 'Merkez dizinin yeri tutmuyor');
  const entries: ZipEntry[] = [];
  let at = start;
  let local = 0;
  while (at < end) {
    assert(u32(at) === 0x02014b50, 'Merkez dizin kaydı bekleniyordu');
    const [nameLength, extra, comment] = [u16(at + 28), u16(at + 30), u16(at + 32)];
    assert(extra === 0 && comment === 0 && u16(at + 34) === 0, 'Ek alan var');
    const name = nameAt(at + 46, nameLength);
    assert(u32(at + 42) === local && u32(local) === 0x04034b50, `Dosyanın yeri tutmuyor: ${name}`);
    // Dosyanın başındaki alanlar merkez dizindekilerle aynıdır.
    for (let field = 0; field < 26; field += 1) {
      assert(bytes[local + 4 + field] === bytes[at + 6 + field], `Başlıklar ayrı: ${name}`);
    }
    const data = local + 30 + nameLength;
    assert(nameAt(local + 30, nameLength) === name, `Ad ayrı: ${name}`);
    const [method, crc, packed, length] = [u16(at + 10), u32(at + 16), u32(at + 20), u32(at + 24)];
    const content = bytes.subarray(data, data + length);
    assert(method === 0 && packed === length && content.length === length, `Boy tutmuyor: ${name}`);
    assert(slowCrc(content) === crc, `Sağlama toplamı tutmuyor: ${name}`);
    entries.push({ name, bytes: content, crc, flags: u16(at + 8), time: u16(at + 12), date: u16(at + 14) });
    local = data + length;
    at += 46 + nameLength;
  }
  assert(at === end && local === start && entries.length === count, 'Kayıt sayısı tutmuyor');
  return entries;
}

// Tarih "YYYY-AA-GG", sayı yazıldığı gibi.
export interface ReadCell {
  readonly kind: 'text' | 'number' | 'date';
  readonly value: string;
  readonly bold: boolean;
  readonly wrap: boolean;
}

export interface ReadWorkbook {
  readonly sheetName: string;
  // Satırlar; yazılmamış hücre undefined'dır. Sütun sayısı genişliği verilen sütunlardır.
  readonly rows: readonly (readonly (ReadCell | undefined)[])[];
  readonly widths: readonly number[];
  readonly parts: ReadonlyMap<string, XmlElement>;
  // Bütün parçaların ham metni.
  readonly raw: string;
}

const only = (element: XmlElement, name: string): XmlElement => {
  const found = childrenNamed(element, name);
  assert(found.length === 1, `Tek olmalı: ${name}`);
  return found[0];
};

// Excel'in kaçışı: "_x0041_" bir harftir.
const decodeEscapes = (text: string): string => text.replace(/_x([0-9A-Fa-f]{4})_/g, (_, code: string) => String.fromCharCode(parseInt(code, 16)));

function readStrings(sst: XmlElement): string[] {
  const texts = sst.children.map((item) => {
    const { text, attributes } = only(item, 't');
    assert(text === text.trim() && !text.includes('\n') ? true : attributes['xml:space'] === 'preserve', 'Boşluk korunmuyor');
    return decodeEscapes(text);
  });
  assert(sst.attributes.uniqueCount === String(texts.length) && new Set(texts).size === texts.length, 'Metin sayısı tutmuyor');
  return texts;
}

const DATE_CODE = 'dd\\.mm\\.yyyy';

function readStyles(sheet: XmlElement) {
  const fonts = only(sheet, 'fonts').children;
  const formats = new Map(only(sheet, 'numFmts').children.map(({ attributes }) => [attributes.numFmtId, attributes.formatCode]));
  for (const name of ['numFmts', 'fonts', 'fills', 'borders', 'cellStyleXfs', 'cellXfs', 'cellStyles']) {
    const list = only(sheet, name);
    assert(list.attributes.count === String(list.children.length), `Sayı tutmuyor: ${name}`);
  }
  return only(sheet, 'cellXfs').children.map((format) => {
    const code = formats.get(format.attributes.numFmtId);
    assert(code === undefined ? format.attributes.numFmtId === '0' : code === DATE_CODE, 'Tanınmayan sayı biçimi');
    return {
      isDate: code !== undefined,
      bold: childrenNamed(fonts[Number(format.attributes.fontId)], 'b').length === 1,
      wrap: childrenNamed(format, 'alignment').some(({ attributes }) => attributes.wrapText === '1'),
    };
  });
}

// Excel'in gün sayısı → takvim günü. 60 ve altı, Excel'in olmayan 29 Şubat 1900'ü yüzünden bir gün kayar.
function dateOf(serial: string): string {
  assert(/^[1-9]\d*$/.test(serial) && Number(serial) > 60, `Gün sayısı değil: ${serial}`);
  return new Date(Date.UTC(1899, 11, 30 + Number(serial))).toISOString().slice(0, 10);
}

export function readWorkbook(bytes: Uint8Array): ReadWorkbook {
  const texts = readZip(bytes).map((entry): [string, string] => [entry.name, new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(entry.bytes)]);
  const parts = new Map(texts.map(([name, text]) => [name, readXml(text)]));
  const part = (name: string) => {
    const found = parts.get(name);
    assert(found !== undefined, `Parça yok: ${name}`);
    return found;
  };
  const sheet = part('xl/worksheets/sheet1.xml');
  const strings = readStrings(part('xl/sharedStrings.xml'));
  const styles = readStyles(part('xl/styles.xml'));
  const widths = only(sheet, 'cols').children.map(({ attributes }, index) => {
    assert(attributes.min === String(index + 1) && attributes.max === attributes.min && attributes.customWidth === '1', 'Sütun sırası');
    return Number(attributes.width);
  });
  let references = 0;
  const used = new Set<number>();
  const rows = only(sheet, 'sheetData').children.map((row, rowIndex) => {
    assert(row.name === 'row' && row.attributes.r === String(rowIndex + 1), 'Satır sırası');
    const cells: (ReadCell | undefined)[] = widths.map(() => undefined);
    let last = -1;
    for (const { name, attributes, children } of row.children) {
      const column = /^([A-Z])(\d+)$/.exec(attributes.r);
      assert(name === 'c' && column !== null && Number(column[2]) === rowIndex + 1, `Hücre adresi: ${attributes.r}`);
      const index = column[1].charCodeAt(0) - 65;
      assert(index > last && index < widths.length, `Hücre sırası: ${attributes.r}`);
      last = index;
      assert(children.length === 1 && children[0].name === 'v' && /^\d+$/.test(children[0].text), `Hücrenin değeri: ${attributes.r}`);
      const value = children[0].text;
      const { isDate, bold, wrap } = styles[Number(attributes.s ?? 0)];
      if (attributes.t === 's') {
        const text = strings[Number(value)];
        assert(text !== undefined && text !== '' && !isDate, `Metin: ${attributes.r}`);
        references += 1;
        used.add(Number(value));
        cells[index] = { kind: 'text', value: text, bold, wrap };
      } else {
        assert(attributes.t === undefined, `Hücre türü: ${attributes.r}`);
        cells[index] = { kind: isDate ? 'date' : 'number', value: isDate ? dateOf(value) : value, bold, wrap };
      }
    }
    return cells;
  });
  assert(part('xl/sharedStrings.xml').attributes.count === String(references) && used.size === strings.length, 'Metin başvuruları tutmuyor');
  const { name: sheetName } = only(only(part('xl/workbook.xml'), 'sheets'), 'sheet').attributes;
  return { sheetName, rows, widths, parts, raw: texts.map(([, text]) => text).join('\n') };
}
