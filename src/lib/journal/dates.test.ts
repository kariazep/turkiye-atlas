import { describe, expect, it } from 'vitest';
import { dateOfDay, dayNumber, isCalendarDate, isValidMarkDate, todayIso } from './dates';

const TODAY = '2026-12-13';

describe('tarihler', () => {
  it('gerçek takvim günleri: artık gün ve ay uzunlukları', () => {
    expect(isCalendarDate('2028-02-29')).toBe(true);
    expect(isCalendarDate('2000-02-29')).toBe(true);
    expect(isCalendarDate('2027-02-29')).toBe(false);
    expect(isCalendarDate('1900-02-29')).toBe(false);
    expect(isCalendarDate('2026-02-28')).toBe(true);
    expect(isCalendarDate('2026-04-30')).toBe(true);
    expect(isCalendarDate('2026-04-31')).toBe(false);
    expect(isCalendarDate('2026-06-31')).toBe(false);
    expect(isCalendarDate('2026-09-31')).toBe(false);
    expect(isCalendarDate('2026-11-31')).toBe(false);
    expect(isCalendarDate('2026-01-31')).toBe(true);
    expect(isCalendarDate('2026-12-31')).toBe(true);
  });

  it('biçim dışı değerler reddedilir', () => {
    for (const value of ['', '2026-1-01', '2026-13-01', '2026-00-10', '2026-01-00', '26-01-01', '2026/01/01', '2026-01-01T00:00', ' 2026-01-01', '0000-01-01']) {
      expect(isCalendarDate(value), value).toBe(false);
    }
  });

  it('ileri tarih seçilemez; bugün seçilebilir', () => {
    expect(isValidMarkDate(TODAY, TODAY)).toBe(true);
    expect(isValidMarkDate('2026-12-12', TODAY)).toBe(true);
    expect(isValidMarkDate('2026-12-14', TODAY)).toBe(false);
    expect(isValidMarkDate('2027-01-01', TODAY)).toBe(false);
  });

  it('todayIso yerel takvim gününü verir (UTC değil), gece yarısı çevresinde', () => {
    // Yerel saatle kurulan tarihler: hangi saat diliminde çalışırsa çalışsın yerel gün beklenir.
    expect(todayIso(new Date(2026, 11, 13, 0, 0, 1))).toBe('2026-12-13');
    expect(todayIso(new Date(2026, 11, 12, 23, 59, 59))).toBe('2026-12-12');
    expect(todayIso(new Date(2026, 0, 1, 0, 0, 0))).toBe('2026-01-01');
    expect(todayIso(new Date(2025, 11, 31, 23, 59, 59))).toBe('2025-12-31');
    expect(todayIso(new Date(2028, 1, 29, 12))).toBe('2028-02-29');
  });

  it('todayIso Türkiye saatinde UTC gününden farklı olabilen anı doğru yazar', () => {
    // Bu an UTC'de 12 Aralık 21:30'dur; yerel gün hangi saat dilimindeysek odur.
    const instant = new Date(Date.UTC(2026, 11, 12, 21, 30));
    const expected = `${instant.getFullYear()}-${String(instant.getMonth() + 1).padStart(2, '0')}-${String(instant.getDate()).padStart(2, '0')}`;
    expect(todayIso(instant)).toBe(expected);
  });

  it('günlerin sıra sayısı artık yılda ve saat değişen günlerde birer artar', () => {
    const between = (start: string, end: string) => dayNumber(end) - dayNumber(start);
    expect([between('2028-02-28', '2028-03-01'), between('2027-02-28', '2027-03-01'), between('2026-12-31', '2027-01-01')]).toEqual([2, 1, 1]);
    expect([between('2015-03-28', '2015-03-30'), between('2015-01-01', '2016-01-01')]).toEqual([2, 365]);
    expect(dateOfDay(dayNumber('2028-02-28') + 1)).toBe('2028-02-29');
  });
});
