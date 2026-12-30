import { describe, expect, it, vi } from 'vitest';
import { createDistrictReader, findDistrict, findDistricts, unresolvedDistricts, isValidDistrictPath, parseDistrictMap, type DistrictMap } from './districtMap';
import { loadDistricts, peekDistricts } from './districts';
import { provinces } from './provinces';

const SQUARE = 'M1 1L2.25 1L2 2.5Z';
const shape = (name: string) => ({ name, d: SQUARE, lx: 1.5, ly: 1.25 });
const sample = (plate = 23) => ({
  plate,
  source: '© OpenStreetMap katkıda bulunanlar, ODbL 1.0',
  osmBase: '2026-12-20T00:00:00Z',
  outline: SQUARE,
  districts: [shape('Elazığ Merkez'), shape('Ağın')],
});
const withNames = (...names: string[]) => ({ ...sample(), districts: names.map(shape) }) as DistrictMap;

describe('ilçe çizimi dosyalarının biçimi', () => {
  it('geçerli dosyayı okur', () => {
    expect(parseDistrictMap(sample(), 23)).toEqual(sample());
  });

  it.each([
    ['nesne değil', null],
    ['plaka tutmuyor', sample(44)],
    ['kaynak yok', { ...sample(), source: undefined }],
    ['veri zamanı yok', { ...sample(), osmBase: '' }],
    ['il çizgisi yok', { ...sample(), outline: undefined }],
    ['il çizgisi kapalı değil', { ...sample(), outline: 'M1 1L2 1L2 2' }],
    ['ilçe listesi boş', { ...sample(), districts: [] }],
    ['adsız ilçe', { ...sample(), districts: [{ ...shape('Ağın'), name: ' ' }] }],
    ['geçersiz yol', { ...sample(), districts: [{ ...shape('Ağın'), d: 'M1 1C2 1 2 2 3 3Z' }] }],
    ['etiket noktası yok', { ...sample(), districts: [{ ...shape('Ağın'), lx: undefined }] }],
  ])('bozuk dosyayı reddeder: %s', (_, data) => {
    expect(() => parseDistrictMap(data, 23)).toThrow();
  });

  it('yol metninde en çok iki ondalık, yalnızca mutlak M, L, Z ve en az üç nokta vardır', () => {
    expect(isValidDistrictPath(SQUARE)).toBe(true);
    expect(isValidDistrictPath('M-1.5 1L2 1L2 2ZM3 3L4 3L4 4Z')).toBe(true);
    for (const d of ['', 'M1 1L2 2Z', 'M1 1L2 1.234L2 2Z', 'm1 1l2 1l2 2z', 'M1,1L2,1L2,2Z']) {
      expect(isValidDistrictPath(d), d).toBe(false);
    }
  });
});

describe('ilçe adı eşleştirme', () => {
  const nameOf = (map: DistrictMap, district: string, province = 'Elazığ') => findDistrict(map, district, province)?.name ?? null;

  it('adları katlayarak karşılaştırır', () => {
    expect(nameOf(withNames('AĞIN', 'Karakoçan'), 'Ağın')).toBe('AĞIN');
    expect(nameOf(withNames('Doğubeyazıt', 'İnebolu'), 'inebolu')).toBe('İnebolu');
  });

  it('"Merkez" değeri il merkezi ilçesiyle eşleşir', () => {
    expect(nameOf(withNames('Ağın', 'Merkez'), 'Merkez')).toBe('Merkez');
    expect(nameOf(withNames('Ağın', 'Elazığ Merkez'), 'Merkez')).toBe('Elazığ Merkez');
    expect(nameOf(withNames('Ağın', 'Elazığ'), 'Merkez')).toBe('Elazığ');
    expect(nameOf(withNames('Ağın', 'Merkez (Elazığ)'), 'Merkez')).toBe('Merkez (Elazığ)');
  });

  it('"Merkezefendi" merkez ilçe sayılmaz; karşılığı olmayan ad hata vermez', () => {
    expect(nameOf(withNames('Merkezefendi', 'Pamukkale'), 'Merkez', 'Denizli')).toBeNull();
    expect(nameOf(withNames('Tunceli Merkez', 'Ovacık'), 'Merkez / Ovacık', 'Tunceli')).toBeNull();
    expect(nameOf(withNames('Ağın'), '')).toBeNull();
  });
});

describe('kaydın ilçe alanındaki ilçeler', () => {
  const map = withNames('Tunceli Merkez', 'Ovacık', 'Pülümür', 'Tuşba', 'Edremit');
  const namesOf = (value: string, source = map) => findDistricts(source, value, 'Tunceli').map(({ name }) => name);

  it('tek ilçede findDistrict ile aynıdır', () => {
    expect(namesOf('Ovacık')).toEqual(['Ovacık']);
    expect(namesOf('Merkez')).toEqual(['Tunceli Merkez']);
  });

  it('“/” ve “,” ile ayrılan ilçelerin hepsini verir; çizimi olmayan atlanır, yinelenen bir kez gelir', () => {
    expect(namesOf('Merkez / Ovacık')).toEqual(['Tunceli Merkez', 'Ovacık']);
    expect(namesOf('Tuşba, Edremit, Gevaş')).toEqual(['Tuşba', 'Edremit']);
    expect(namesOf('Ovacık/Ovacık')).toEqual(['Ovacık']);
  });

  it('adında ayraç geçen ilçe bölünmez; hiçbiri eşleşmezse boştur', () => {
    expect(namesOf('Merkez / Ovacık', withNames('Merkez / Ovacık', 'Ovacık'))).toEqual(['Merkez / Ovacık']);
    expect(namesOf('Şehir merkezi (ilçe doğrulanmadı)')).toEqual([]);
    expect(namesOf('')).toEqual([]);
  });

  it('adında ayraç geçen ilçe çözülemeyen parça sayılmaz', () => {
    expect(unresolvedDistricts(withNames('Merkez / Ovacık'), 'Merkez / Ovacık', 'Tunceli')).toEqual([]);
  });
});

describe('ilçe çizimi okuyucusu', () => {
  it('dosyası olmayan plaka için yükleme yapmadan null verir', async () => {
    const reader = createDistrictReader({});
    expect(reader.peek(23)).toBeNull();
    await expect(reader.load(23)).resolves.toBeNull();
  });

  it('dosyayı bir kez yükler; yüklenene dek undefined, sonra çizimi eşzamanlı verir', async () => {
    const file = vi.fn(async () => sample());
    const reader = createDistrictReader({ './districts/23.json': file });
    expect(reader.peek(23)).toBeUndefined();
    const [first, second] = await Promise.all([reader.load(23), reader.load(23)]);
    expect(first).toEqual(sample());
    expect(second).toBe(first);
    expect(reader.peek(23)).toBe(first);
    expect(await reader.load(23)).toBe(first);
    expect(file).toHaveBeenCalledTimes(1);
    expect(reader.peek(2)).toBeNull();
  });

  it('bozuk ya da yüklenemeyen dosyada hata fırlatmaz, null verir', async () => {
    const reader = createDistrictReader({
      './districts/23.json': async () => sample(44),
      './districts/34.json': () => Promise.reject(new Error('parça yok')),
    });
    await expect(reader.load(23)).resolves.toBeNull();
    await expect(reader.load(34)).resolves.toBeNull();
    expect(reader.peek(23)).toBeNull();
    expect(reader.peek(34)).toBeNull();
  });

  it('depodaki her ilçe dosyası geçerlidir ve okuyucudan yüklenir', async () => {
    const files = import.meta.glob<unknown>('./districts/*.json', { eager: true, import: 'default' });
    const plates = Object.keys(files).map((path) => Number(/(\d+)\.json$/.exec(path)?.[1]));
    expect(plates.length).toBeGreaterThan(0);
    for (const [index, data] of Object.values(files).entries()) {
      const map = parseDistrictMap(data, plates[index]);
      // Adlar tekildir: iki ilçe aynı adı taşırsa kayıt yanlış ilçede görünebilir.
      expect(new Set(map.districts.map(({ name }) => name)).size, `plaka ${map.plate}`).toBe(map.districts.length);
    }
    for (const { plate } of provinces) {
      const map = await loadDistricts(plate);
      expect(map?.plate ?? null).toBe(plates.includes(plate) ? plate : null);
      expect(peekDistricts(plate)).toBe(map);
    }
  });
});
