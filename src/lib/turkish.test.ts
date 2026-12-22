import { describe, expect, it } from 'vitest';
import { compareTr, formatDateTr, formatPlate, toUpperTr, yearAblative } from './turkish';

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
