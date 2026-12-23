// ZIP yazıcısı (saf): dosyalar sıkıştırılmadan, verilen sırayla girer. Zaman hep aynıdır, böylece aynı girdi aynı baytları
// verir ve dosya ne zaman yazıldığını söylemez.
export interface ZipFile {
  // Yalnızca ASCII; klasör ayracı "/".
  readonly name: string;
  readonly bytes: Uint8Array;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return crc;
});

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// Küçük uçlu sayılar.
const u16 = (value: number): number[] => [value & 0xff, (value >>> 8) & 0xff];
const u32 = (value: number): number[] => [...u16(value & 0xffff), ...u16(value >>> 16)];

const LOCAL_HEADER = u32(0x04034b50);
const CENTRAL_HEADER = u32(0x02014b50);
const END_RECORD = u32(0x06054b50);
// Sürüm 1.0; bayrak ve sıkıştırma yok; saat 00.00, gün biçimin ilk günü (1 Ocak 1980).
const FIXED_FIELDS = [10, 0, 0, 0, 0x21].flatMap(u16);

export function zipFiles(files: readonly ZipFile[]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const parts: ArrayLike<number>[] = [];
  const directory: ArrayLike<number>[] = [];
  let offset = 0;
  for (const { name, bytes } of files) {
    const nameBytes = encoder.encode(name);
    // Dosyanın başında da merkez dizinde de aynı yazılan alanlar: sağlama, iki boy (aynı), adın boyu, ek alan yok.
    const fields = [...FIXED_FIELDS, ...u32(crc32(bytes)), ...u32(bytes.length), ...u32(bytes.length), ...u16(nameBytes.length), ...u16(0)];
    parts.push(LOCAL_HEADER, fields, nameBytes, bytes);
    // Açıklama, disk numarası, iç ve dış öznitelikler sıfırdır; sonda dosyanın yeri.
    directory.push([...CENTRAL_HEADER, ...u16(10), ...fields, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)], nameBytes);
    offset += LOCAL_HEADER.length + fields.length + nameBytes.length + bytes.length;
  }
  const directorySize = directory.reduce((sum, { length }) => sum + length, 0);
  parts.push(...directory, [...END_RECORD, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(directorySize), ...u32(offset), ...u16(0)]);
  const zip = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    zip.set(part, at);
    at += part.length;
  }
  return zip;
}
