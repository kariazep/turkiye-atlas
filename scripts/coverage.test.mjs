import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COVERAGE_PATH, buildCoverage, renderCoverage } from './coverage.ts';

const base = { sources: ['A'], verifiedOn: '2026-12-01' };
const place = (id, patch = {}) => ({ ...base, id, name: id, kind: 'kale', ...patch });
const food = (id, patch = {}) => ({ ...base, id, name: id, category: 'yemek', registered: false, ...patch });
const venue = (id, foods, patch = {}) => ({ ...base, id, name: id, foods, lat: null, lon: null, ...patch });
const POINT = { lat: 38.7, lon: 39.2 };
const APPROX = { lat: 38.7, lon: 39.2, radius: 100 };

const provinces = [
  { plate: 1, name: 'Adana', region: 'Akdeniz' },
  { plate: 2, name: 'Adıyaman', region: 'Güneydoğu Anadolu' },
  { plate: 3, name: 'Afyonkarahisar', region: 'Ege' },
];
const adana = {
  schemaVersion: 2,
  province: 1,
  updatedOn: '2026-12-22',
  contentLevel: 2,
  places: [place('1-a', { hook: 'K.', fee: 'ucretsiz', ids: { osm: 'node/1' } }), place('1-b', { kind: 'diger' }), place('1-c', { museumCard: false })],
  foods: [
    food('1-d', { registered: true, registration: { no: 1, date: '2020-01-01' } }),
    food('1-e', { registered: true }),
    food('1-f', { howToFind: 'Pazarda.' }),
    food('1-g', { category: 'diger' }),
  ],
  venues: [venue('1-h', ['1-d'], POINT), venue('1-i', ['1-e'], { role: 'satis', approx: APPROX })],
  buys: [{ ...base, id: '1-j', name: 'j', kind: 'hediyelik', hook: 'K.' }],
};
const adiyaman = {
  schemaVersion: 2,
  province: 2,
  updatedOn: '2026-12-22',
  contentLevel: 1,
  places: [place('2-a')],
  foods: [food('2-b')],
  venues: [venue('2-c', ['2-b'], POINT), venue('2-d', ['2-b'], POINT), venue('2-e', ['2-b'])],
};

const text = buildCoverage([adiyaman, adana], provinces);
const cells = (start) =>
  text
    .split('\n')
    .find((line) => line.startsWith(`| ${start} |`))
    ?.split('|')
    .slice(1, -1)
    .map((cell) => cell.trim());

describe('buildCoverage', () => {
  it('sütunlar tasarımdaki sırayla', () => {
    expect(cells('Plaka')).toEqual([
      'Plaka',
      'İl',
      'Düzey',
      'Yer',
      'Lezzet',
      'Mekân',
      'Koordinatlı mekân',
      'Yaklaşık konumlu mekân',
      'Ne alınır',
      'Mekânlı lezzet %',
      'Yenir / alınır / bulunur / boş',
      'Pratik bilgili yer %',
      'Kancalı kayıt %',
      'Künyeli tescilli lezzet %',
      'Kimlikli kayıt %',
      '“Diğer”',
    ]);
  });

  it('il satırları plaka sırasıyla ve doğru sayılarla; yüzde aşağı yuvarlanır', () => {
    // 4 lezzetin 2'sinin bağlı mekânı var; 3 yerin 2'sinde pratik bilgi; 10 kaydın 2'sinde kanca, 1'inde kimlik.
    expect(cells('1')).toEqual(['1', 'Adana', '2', '3', '4', '2', '1', '1', '1', '50', '1 / 1 / 1 / 1', '66', '20', '50', '10', '2']);
    // Tescilli lezzet yoksa oran yazılmaz.
    expect(cells('2')).toEqual(['2', 'Adıyaman', '1', '1', '1', '3', '2', '0', '0', '100', '1 / 0 / 0 / 0', '0', '0', '–', '0', '0']);
    expect(text.indexOf('| Adana |')).toBeLessThan(text.indexOf('| Adıyaman |'));
  });

  it('dosyası olmayan il boş satırla görünür', () => {
    expect(cells('3')).toEqual(['3', 'Afyonkarahisar', '–', '0', '0', '0', '0', '0', '0', '–', '0 / 0 / 0 / 0', '–', '–', '–', '–', '0']);
  });

  it('toplam satırı oranları bütün kayıtlardan hesaplar', () => {
    expect(cells('')).toEqual(['', 'Toplam', '', '4', '5', '5', '3', '1', '1', '60', '2 / 1 / 1 / 1', '50', '13', '50', '6', '2']);
  });

  it('asgari hedefler ve tutmayan iller, eksik sayısıyla', () => {
    const goals = text.slice(text.indexOf('## Asgari hedefler'));
    expect(goals).toContain('**Her ilde en az 3 mekân.** Tutmayan 2 il: Adana (2), Afyonkarahisar (0).');
    expect(goals).toContain('**Ulaşma yolu boş lezzet yok.** Tutmayan 1 il: Adana (1).');
    expect(goals).toContain('**“Diğer” türünde kayıt yok.** Tutmayan 1 il: Adana (2).');
    expect(buildCoverage([adiyaman], [provinces[1]])).toContain('**Her ilde en az 3 mekân.** Bütün iller tutuyor.');
  });
});

describe('docs/KAPSAM.md', () => {
  it('günceldir (değilse: npm run coverage)', () => {
    expect(readFileSync(COVERAGE_PATH, 'utf8')).toBe(renderCoverage());
  });
});
