import { describe, expect, it } from 'vitest';
import { provinces } from '../data/provinces';
import { strings } from '../strings';
import {
  compareTr,
  formatDateRangeLabelTr,
  formatDateRangeTr,
  formatDateTr,
  formatPlate,
  numberPossessive,
  ordinalWord,
  partitiveDativeWord,
  placeLocative,
  toLowerTr,
  toUpperTr,
  yearAblative,
  yearGenitive,
  yearLocative,
} from './turkish';

describe('formatPlate', () => {
  it('iki haneli yazar', () => {
    expect(formatPlate(1)).toBe('01');
    expect(formatPlate(9)).toBe('09');
    expect(formatPlate(23)).toBe('23');
    expect(formatPlate(81)).toBe('81');
  });
});

describe('compareTr', () => {
  it('Türkçe alfabe sırasına uyar', () => {
    expect(compareTr('Iğdır', 'İstanbul')).toBeLessThan(0);
    expect(compareTr('Çankırı', 'Düzce')).toBeLessThan(0);
    expect(compareTr('Sivas', 'Şanlıurfa')).toBeLessThan(0);
    expect(compareTr('Ordu', 'Osmaniye')).toBeLessThan(0);
    expect(compareTr('Ankara', 'Ankara')).toBe(0);
  });

  it('listeyi doğru sıralar', () => {
    const sorted = ['Şanlıurfa', 'İstanbul', 'Düzce', 'Iğdır', 'Çankırı', 'Sivas'].sort(compareTr);
    expect(sorted).toEqual(['Çankırı', 'Düzce', 'Iğdır', 'İstanbul', 'Sivas', 'Şanlıurfa']);
  });
});

describe('toLowerTr', () => {
  it('İ ve I Türkçe kurala göre küçülür', () => {
    expect(['Tatlı', 'İçecek', 'IĞDIR'].map(toLowerTr)).toEqual(['tatlı', 'içecek', 'ığdır']);
  });
});

describe('toUpperTr', () => {
  it('i ve ı harflerini Türkçe kurala göre çevirir', () => {
    expect(toUpperTr('iğdır')).toBe('İĞDIR');
    expect(toUpperTr('izmir')).toBe('İZMİR');
    expect(toUpperTr('ılgaz')).toBe('ILGAZ');
  });
});

describe('formatDateTr', () => {
  it('ISO tarihi GG.AA.YYYY yazar', () => {
    expect(formatDateTr('2026-12-12')).toBe('12.12.2026');
    expect(formatDateTr('2027-01-05')).toBe('05.01.2027');
  });

  it('biçim tutmazsa girdiyi aynen döndürür', () => {
    expect(formatDateTr('')).toBe('');
    expect(formatDateTr('12.12.2026')).toBe('12.12.2026');
    expect(formatDateTr('2026-1-5')).toBe('2026-1-5');
    expect(formatDateTr('2026-12-12T10:00')).toBe('2026-12-12T10:00');
  });
});

describe('yearAblative', () => {
  it('ek, yılın okunuşuna uyar', () => {
    expect([1920, 1926, 1927, 1923, 1950, 1960, 1970, 1940, 1980, 1990, 1910, 1930, 1900, 2000, 1921, 1929].map(yearAblative)).toEqual([
      "1920'den", "1926'dan", "1927'den", "1923'ten", "1950'den", "1960'tan", "1970'ten", "1940'tan", "1980'den", "1990'dan",
      "1910'dan", "1930'dan", "1900'den", "2000'den", "1921'den", "1929'dan",
    ]);
  });
});

describe('yazıyla sayı', () => {
  const ones = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
  const tens = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen'];
  const endings: Record<string, [ordinal: string, dative: string]> = {
    bir: ['birinci', 'birine'],
    iki: ['ikinci', 'ikisine'],
    üç: ['üçüncü', 'üçüne'],
    dört: ['dördüncü', 'dördüne'],
    beş: ['beşinci', 'beşine'],
    altı: ['altıncı', 'altısına'],
    yedi: ['yedinci', 'yedisine'],
    sekiz: ['sekizinci', 'sekizine'],
    dokuz: ['dokuzuncu', 'dokuzuna'],
    on: ['onuncu', 'onuna'],
    yirmi: ['yirminci', 'yirmisine'],
    otuz: ['otuzuncu', 'otuzuna'],
    kırk: ['kırkıncı', 'kırkına'],
    elli: ['ellinci', 'ellisine'],
    altmış: ['altmışıncı', 'altmışına'],
    yetmiş: ['yetmişinci', 'yetmişine'],
    seksen: ['sekseninci', 'seksenine'],
  };

  it('1–81: ek yalnızca son sözcüğe gelir', () => {
    for (let value = 1; value <= 81; value += 1) {
      const words = [tens[Math.floor(value / 10)], ones[value % 10]].filter((word) => word !== '');
      const last = words.pop() ?? '';
      expect([ordinalWord(value), partitiveDativeWord(value)], String(value)).toEqual(
        endings[last].map((ending) => [...words, ending].join(' ')),
      );
    }
  });

  it('örnekler', () => {
    expect([1, 6, 20, 81].map(ordinalWord)).toEqual(['birinci', 'altıncı', 'yirminci', 'seksen birinci']);
    expect([1, 5, 8, 20, 81].map(partitiveDativeWord)).toEqual(['birine', 'beşine', 'sekizine', 'yirmisine', 'seksen birine']);
  });
});

describe('yılın ekleri', () => {
  it('bulunma ve tamlayan eki, yılın okunuşuna uyar', () => {
    const expected: [year: number, locative: string, genitive: string][] = [
      [2021, 'de', 'in'],
      [2022, 'de', 'nin'],
      [2023, 'te', 'ün'],
      [2024, 'te', 'ün'],
      [2025, 'te', 'in'],
      [2026, 'da', 'nın'],
      [2027, 'de', 'nin'],
      [2028, 'de', 'in'],
      [2029, 'da', 'un'],
      [2010, 'da', 'un'],
      [2020, 'de', 'nin'],
      [2030, 'da', 'un'],
      [2040, 'ta', 'ın'],
      [2050, 'de', 'nin'],
      [2060, 'ta', 'ın'],
      [2070, 'te', 'in'],
      [2080, 'de', 'in'],
      [2090, 'da', 'ın'],
      [2000, 'de', 'in'],
      [1900, 'de', 'ün'],
      [2100, 'de', 'ün'],
    ];
    for (const [year, locative, genitive] of expected) {
      expect([yearLocative(year), yearGenitive(year)]).toEqual([`${year}'${locative}`, `${year}'${genitive}`]);
    }
  });

  it('1900–2100 arasında her yılın eki, yüzyıldan bağımsız son iki basamağına göredir', () => {
    for (let year = 1900; year <= 2100; year += 1) {
      expect(yearLocative(year)).toMatch(/^\d{4}'(?:de|da|te|ta)$/);
      expect(yearGenitive(year)).toMatch(/^\d{4}'n?[ıiuü]n$/);
      if (year % 100 !== 0) {
        const sameEnding = 2000 + (year % 100);
        expect(yearLocative(year).slice(4)).toBe(yearLocative(sameEnding).slice(4));
        expect(yearGenitive(year).slice(4)).toBe(yearGenitive(sameEnding).slice(4));
      }
    }
  });
});

describe('numberPossessive', () => {
  it('0–18: ek, sayının okunuşuna uyar', () => {
    expect(Array.from({ length: 19 }, (_, value) => numberPossessive(value))).toEqual([
      "0'ı", "1'i", "2'si", "3'ü", "4'ü", "5'i", "6'sı", "7'si", "8'i", "9'u",
      "10'u", "11'i", "12'si", "13'ü", "14'ü", "15'i", "16'sı", "17'si", "18'i",
    ]);
  });

  it('onlar ve yüzler: ek, okunan son sözcüğe uyar', () => {
    const values = [20, 30, 40, 50, 60, 70, 80, 90, 99, 100, 101, 110, 120, 200, 230, 306, 400, 500, 540, 903, 999];
    expect(values.map(numberPossessive)).toEqual([
      "20'si", "30'u", "40'ı", "50'si", "60'ı", "70'i", "80'i", "90'ı", "99'u", "100'ü", "101'i", "110'u", "120'si",
      "200'ü", "230'u", "306'sı", "400'ü", "500'ü", "540'ı", "903'ü", "999'u",
    ]);
  });

  it('100–999: sonu sıfır olmayan sayı son iki basamağının ekini, yüzün katları “yüz”ünkini alır', () => {
    for (let value = 100; value <= 999; value += 1) {
      const ending = value % 100;
      const expected = ending === 0 ? "'ü" : numberPossessive(ending).replace(/^\d+/, '');
      expect(numberPossessive(value)).toBe(`${value}${expected}`);
    }
  });
});

describe('formatDateRangeTr', () => {
  it.each([
    ['2026-09-05', '2026-09-05', '05.09.2026'],
    ['2026-07-12', '2026-07-16', '12 – 16.07.2026'],
    ['2026-07-01', '2026-07-09', '01 – 09.07.2026'],
    ['2026-10-29', '2026-11-02', '29.10 – 02.11.2026'],
    ['2026-12-30', '2027-01-02', '30.12.2026 – 02.01.2027'],
    ['2026-07-12', '2027-07-11', '12.07.2026 – 11.07.2027'],
  ])('%s, %s → %s', (start, end, expected) => {
    expect(formatDateRangeTr(start, end)).toBe(expected);
  });
});

describe('formatDateRangeLabelTr', () => {
  it.each([
    ['2026-07-12', '2026-07-12', '12 TEMMUZ 2026'],
    ['2026-07-12', '2026-07-16', '12 – 16 TEMMUZ 2026'],
    ['2026-07-28', '2026-08-02', '28 TEMMUZ – 2 AĞUSTOS 2026'],
    ['2026-12-30', '2027-01-02', '30 ARALIK 2026 – 2 OCAK 2027'],
    // Baştaki sıfır yazılmaz; ayın harfleri Türkçe kuralla büyür.
    ['2026-04-01', '2026-04-09', '1 – 9 NİSAN 2026'],
    ['2026-09-30', '2026-10-01', '30 EYLÜL – 1 EKİM 2026'],
    ['2026-04-05', '2027-04-05', '5 NİSAN 2026 – 5 NİSAN 2027'],
  ])('%s, %s → %s', (start, end, expected) => {
    expect(formatDateRangeLabelTr(start, end, strings.yearSummary.monthName)).toBe(expected);
  });
});

describe('placeLocative', () => {
  it('81 ilin bulunma eki', () => {
    const expected = (
      "Adana'da Adıyaman'da Afyonkarahisar'da Ağrı'da Amasya'da Ankara'da Antalya'da Artvin'de Aydın'da Balıkesir'de " +
      "Bilecik'te Bingöl'de Bitlis'te Bolu'da Burdur'da Bursa'da Çanakkale'de Çankırı'da Çorum'da Denizli'de " +
      "Diyarbakır'da Edirne'de Elazığ'da Erzincan'da Erzurum'da Eskişehir'de Gaziantep'te Giresun'da Gümüşhane'de Hakkâri'de " +
      "Hatay'da Isparta'da Mersin'de İstanbul'da İzmir'de Kars'ta Kastamonu'da Kayseri'de Kırklareli'de Kırşehir'de " +
      "Kocaeli'de Konya'da Kütahya'da Malatya'da Manisa'da Kahramanmaraş'ta Mardin'de Muğla'da Muş'ta Nevşehir'de " +
      "Niğde'de Ordu'da Rize'de Sakarya'da Samsun'da Siirt'te Sinop'ta Sivas'ta Tekirdağ'da Tokat'ta " +
      "Trabzon'da Tunceli'de Şanlıurfa'da Uşak'ta Van'da Yozgat'ta Zonguldak'ta Aksaray'da Bayburt'ta Karaman'da " +
      "Kırıkkale'de Batman'da Şırnak'ta Bartın'da Ardahan'da Iğdır'da Yalova'da Karabük'te Kilis'te Osmaniye'de Düzce'de"
    ).split(' ');
    expect(provinces.map(({ name }) => placeLocative(name))).toEqual(expected);
  });
});
