// ZIP yazıcısı: sağlama toplamı, başlıklar, bağımsız okuyucuyla geri okuma.
import { describe, expect, it } from 'vitest';
import { randomOf } from '../journal/tripJournals.testHelper';
import { readZip, slowCrc } from './xlsx.testHelper';
import { crc32, zipFiles } from './zip';

const bytesOf = (text: string) => new TextEncoder().encode(text);

describe('crc32', () => {
  it('bilinen değerler', () => {
    expect(crc32(bytesOf('123456789')).toString(16)).toBe('cbf43926');
    expect(crc32(bytesOf('The quick brown fox jumps over the lazy dog')).toString(16)).toBe('414fa339');
    expect(crc32(new Uint8Array(32).fill(0xff)).toString(16)).toBe('ff6cab0b');
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('rastgele baytlarda ayrı yazılmış hesapla aynıdır', () => {
    const random = randomOf(5);
    for (let length = 1; length < 600; length += 37) {
      const bytes = Uint8Array.from({ length }, () => Math.floor(random() * 256));
      expect(crc32(bytes)).toBe(slowCrc(bytes));
    }
  });
});

describe('zipFiles', () => {
  const files = [
    { name: '[Content_Types].xml', bytes: bytesOf('ığüşöç 🏔️') },
    { name: 'xl/bos.xml', bytes: new Uint8Array() },
    { name: 'xl/worksheets/sheet1.xml', bytes: Uint8Array.from({ length: 70_000 }, (_, index) => index % 256) },
  ];

  it('dosyalar verilen sırayla, aynı baytlarla geri okunur', () => {
    expect(readZip(zipFiles(files)).map(({ name, bytes }) => ({ name, bytes: new Uint8Array(bytes) }))).toEqual(files);
    expect(readZip(zipFiles([]))).toEqual([]);
  });

  it('sıkıştırma yoktur; zaman her dosyada 1 Ocak 1980’dir, bayrak yoktur', () => {
    const zip = zipFiles(files);
    const names = files.reduce((sum, { name, bytes }) => sum + 2 * name.length + bytes.length, 0);
    expect(zip).toHaveLength(names + files.length * (30 + 46) + 22);
    expect(readZip(zip).map(({ time, date, flags }) => [time, date, flags])).toEqual(files.map(() => [0, 0x21, 0]));
  });

  it('bozulan bayt sağlama toplamından anlaşılır', () => {
    const zip = zipFiles(files);
    zip[30 + files[0].name.length] ^= 1;
    expect(() => readZip(zip)).toThrow(/Sağlama toplamı/);
  });
});
