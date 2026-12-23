// Koordinat okuyucusu: üç yazılış, geri çevrilenler, Türkiye kutusunun sınırları, yuvarlama ve yazım.
import { describe, expect, it } from 'vitest';
import { provinceAt } from '../data/turkeyMap';
import { formatCoordinates, isInTurkeyBox, parseCoordinates, roundCoordinates, type CoordinateError } from './coordinates';

const POINT = { lat: 38.44512, lon: 39.3124 };

describe('koordinat okuma', () => {
  it.each([
    ['virgüllü çift, noktalı ondalık', '38.44512, 39.31240'],
    ['boşlukla ayrılmış, noktalı ondalık', '38.44512 39.31240'],
    ['boşlukla ayrılmış, virgüllü ondalık', '38,44512 39,31240'],
    ['virgülden sonra boşluk yok', '38.44512,39.31240'],
    ['baştaki, sondaki ve aradaki fazla boşluk', '  38.44512 ,\u00a0 39.31240\n'],
  ])('%s okunur', (_name, text) => {
    expect(parseCoordinates(text)).toEqual({ ok: true, point: POINT });
  });

  it('Google Haritalar gibi çok basamaklı koordinat beş ondalığa yuvarlanır', () => {
    expect(parseCoordinates('38.445123456789, 39.312396789')).toEqual({ ok: true, point: POINT });
    expect(parseCoordinates('38.445126, 39.312404')).toEqual({ ok: true, point: { lat: 38.44513, lon: 39.3124 } });
  });

  it.each<[string, CoordinateError]>([
    ['https://www.google.com/maps/@38.44512,39.31240,15z', 'link'],
    ['http://example.com', 'link'],
    ['HTTPS://MAPS.APP.GOO.GL/abc', 'link'],
    ['maps.app.goo.gl/abc123', 'link'],
    ['goo.gl/maps/abc123', 'link'],
    ['maps.google.com/?q=38.44512,39.31240', 'link'],
    ['Dedemin bağı https://maps.app.goo.gl/abc123', 'link'],
    ['', 'unreadable'],
    ['   ', 'unreadable'],
    ['Elazığ', 'unreadable'],
    ['38.44512N, 39.31240E', 'unreadable'],
    ['enlem 38.44512, boylam 39.31240', 'unreadable'],
    // Derece ve dakika.
    [`38°26'42.4"N 39°18'44.6"E`, 'unreadable'],
    ['38 26.707 39 18.744', 'unreadable'],
    ['38 26.707', 'unreadable'],
    ['38 26', 'unreadable'],
    // Tek sayı.
    ['38.44512', 'unreadable'],
    ['38,44512', 'unreadable'],
    ['38.44512,', 'unreadable'],
    // Üç ve dört sayı.
    ['38.44512, 39.31240, 12.5', 'unreadable'],
    ['38.44512 39.31240 38.44512 39.31240', 'unreadable'],
    ['38,44512, 39,31240', 'unreadable'],
    ['38,44512,39,31240', 'unreadable'],
    // Karışık ondalık.
    ['38,44512 39.31240', 'unreadable'],
    ['38.445.12, 39.31240', 'unreadable'],
    ['3844512.0, 39.31240', 'unreadable'],
    // Selanik, Bağdat, eksi değerler, enlem olamayacak sayı.
    ['40.64010, 22.94440', 'outside'],
    ['33.31520, 44.36610', 'outside'],
    ['38.44512, -39.31240', 'outside'],
    ['-38,44512 39,31240', 'outside'],
    ['138.44512, 39.31240', 'outside'],
  ])('%j geri çevrilir: %s', (text, error) => {
    expect(parseCoordinates(text)).toEqual({ ok: false, error });
  });

  it.each<[string, boolean]>([
    ['35.0, 25.0', true],
    ['43.0, 46.0', true],
    ['34.99999, 35.0', false],
    ['43.00001, 35.0', false],
    ['39.0, 24.99999', false],
    ['39.0, 46.00001', false],
    // Kutuya saklanacak değerle bakılır.
    ['34.999996, 24.999996', true],
    ['43.000004, 46.000004', true],
    ['34.999994, 35.0', false],
    ['39.0, 46.000006', false],
  ])('kutunun sınırı: %s → %s', (text, inside) => {
    const result = parseCoordinates(text);
    expect(result.ok).toBe(inside);
    if (result.ok) {
      expect(isInTurkeyBox(result.point)).toBe(true);
    } else {
      expect(result.error).toBe('outside');
    }
  });

  it.each([
    ['Halep', '36.20210, 37.13430'],
    ['Lefkoşa', '35.18560, 33.38230'],
    ['Tiflis', '41.71510, 44.82710'],
  ])('%s kutunun içindedir, hiçbir ile düşmez, yine de okunur', (_name, text) => {
    const result = parseCoordinates(text);
    expect(result.ok && provinceAt(result.point.lat, result.point.lon)).toBeNull();
  });
});

describe('koordinat yazımı', () => {
  it('noktalı ve beş basamaklıdır', () => {
    expect(formatCoordinates(POINT)).toBe('38.44512, 39.31240');
    expect(formatCoordinates({ lat: 38, lon: 39.5 })).toBe('38.00000, 39.50000');
  });

  it('yazılan metin aynı noktayı geri verir', () => {
    for (let i = 0; i < 2000; i += 1) {
      const point = roundCoordinates({ lat: 35 + i * 0.0039991, lon: 25 + i * 0.0104987 });
      expect(parseCoordinates(formatCoordinates(point))).toEqual({ ok: true, point });
    }
  });

  it('yuvarlama girdiyi değiştirmez', () => {
    const point = Object.freeze({ lat: 38.4451234, lon: 39.3123987 });
    expect(roundCoordinates(point)).toEqual(POINT);
    expect(point.lat).toBe(38.4451234);
  });
});
