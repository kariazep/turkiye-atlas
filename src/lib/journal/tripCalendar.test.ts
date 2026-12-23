import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas';
import { EMPTY_JOURNAL, NO_TRIP } from './model';
import { SAMPLE_TODAY, SAMPLE_TRIP_JOURNAL, deepFreeze, journalWith, recordKeys } from './sampleJournal.testHelper';
import { calendarDay, calendarMonth, calendarYears, monthOf, shiftMonth } from './tripCalendar';

const SOURCE = atlasByPlate;
const [A, B] = ['gtest01', 'gtest02'];
const [place, secondPlace] = recordKeys(6, 'yer');
const [food] = recordKeys(6, 'lezzet');
const july = { year: 2026, month: 7 };

describe('ayın ızgarası', () => {
  it('örnek defterin Temmuz 2026’sı: dolu günler, gezi günleri ve çarşambayla başlayan ay', () => {
    const month = calendarMonth(SAMPLE_TRIP_JOURNAL, july, SOURCE);
    expect([month.leadingBlanks, month.days.length]).toEqual([2, 31]);
    expect(month.days.filter(({ records }) => records > 0).map(({ day, records }) => [day, records])).toEqual([[12, 7], [14, 8], [16, 3]]);
    expect(month.days.filter(({ inTrip }) => inTrip).map(({ day }) => day)).toEqual([12, 13, 14, 15, 16]);
    expect(month.days[12]).toEqual({ date: '2026-07-13', day: 13, records: 0, inTrip: true, tripNames: ['Karadeniz 2026'] });
    expect(month.days[0]).toEqual({ date: '2026-07-01', day: 1, records: 0, inTrip: false, tripNames: [] });
  });

  it('pazartesiyle başlar; artık yıl doğrudur', () => {
    const shape = (year: number, month: number) => {
      const { leadingBlanks, days } = calendarMonth(EMPTY_JOURNAL, { year, month }, SOURCE);
      return [leadingBlanks, days.length, days.at(-1)?.date];
    };
    expect(shape(2026, 6)).toEqual([0, 30, '2026-06-30']); // pazartesi
    expect(shape(2026, 11)).toEqual([6, 30, '2026-11-30']); // pazar
    expect(shape(2028, 2)).toEqual([1, 29, '2028-02-29']);
    expect(shape(2026, 2)).toEqual([6, 28, '2026-02-28']);
    expect(shape(2100, 2)).toEqual([0, 28, '2100-02-28']);
    expect(shape(1900, 1)).toEqual([0, 31, '1900-01-31']);
    expect(shape(2100, 12)).toEqual([2, 31, '2100-12-31']);
  });

  it('aylar arası geçiş yıl değiştirir, 1900 Ocak ve 2100 Aralık aşılmaz', () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth(july, 1)).toEqual({ year: 2026, month: 8 });
    expect(shiftMonth({ year: 1900, month: 1 }, -1)).toBeUndefined();
    expect(shiftMonth({ year: 1900, month: 1 }, 1)).toEqual({ year: 1900, month: 2 });
    expect(shiftMonth({ year: 2100, month: 12 }, 1)).toBeUndefined();
    expect(monthOf(SAMPLE_TODAY)).toEqual({ year: 2026, month: 12 });
  });
});

describe('günün bölümü', () => {
  it('kayıtlar gün içi sırasında, gezinin adıyla', () => {
    const day = calendarDay(SAMPLE_TRIP_JOURNAL, '2026-07-14', SOURCE);
    expect([day.records, day.tripNames]).toEqual([8, ['Karadeniz 2026']]);
    expect(day.rows.map(({ type }) => type)).toEqual([...Array<string>(5).fill('yer'), ...Array<string>(3).fill('lezzet')]);
  });

  const journal = deepFreeze(
    journalWith(
      {
        [place]: ['2026-07-02', { date: '2026-07-02', rating: 4 }, { date: '2026-07-03', trip: B }, { date: '2026-07-04', trip: NO_TRIP }],
        [food]: [{ date: '2026-07-02', trip: B }],
        [secondPlace]: [{ date: '2026-07-10', trip: B }],
      },
      { trips: { [A]: { name: 'Geniş', start: '2026-07-01', end: '2026-07-05' }, [B]: { name: 'Eski', start: '2026-05-01', end: '2026-05-02' } } },
    ),
  );
  const names = (date: string) => calendarDay(journal, date, SOURCE).tripNames;

  it('gezi adları ziyaretlerin gerçek gezileridir, birden çoksa başlangıç sırasıyla', () => {
    expect(names('2026-07-02')).toEqual(['Eski', 'Geniş']);
    expect(names('2026-07-03')).toEqual(['Eski']);
    expect(names('2026-07-10')).toEqual(['Eski']);
    expect(names('2026-07-04')).toEqual([]);
  });

  it('kaydı olmayan gezi gününde ad aralıktandır; gezisiz günde yoktur', () => {
    expect(calendarDay(journal, '2026-07-05', SOURCE)).toMatchObject({ records: 0, inTrip: true, tripNames: ['Geniş'], rows: [] });
    expect(calendarDay(journal, '2026-07-06', SOURCE)).toMatchObject({ records: 0, inTrip: false, tripNames: [], rows: [] });
  });

  it('aynı gün iki kez gidilen kayıt tek satır ve tek kayıttır; ay ile gün aynı sayıyı verir', () => {
    const day = calendarDay(journal, '2026-07-02', SOURCE);
    expect(day.rows.map(({ key, count, rating }) => [key, count, rating])).toEqual([[place, 2, 4], [food, 1, undefined]]);
    expect(day.records).toBe(2);
    expect(calendarMonth(journal, july, SOURCE).days[1].records).toBe(2);
  });
});

describe('yıl seçenekleri', () => {
  it('kaydı ya da gezisi olan yıllar, bu yıl ve açık olan yıl; yeniden eskiye', () => {
    expect(calendarYears(SAMPLE_TRIP_JOURNAL, SAMPLE_TODAY, 2026, SOURCE)).toEqual([2027, 2026, 2025]);
    const journal = journalWith({ [place]: ['2019-01-01', undefined, '1850-01-01'] }, { trips: { [A]: { name: 'Yılbaşı', start: '2022-12-30', end: '2023-01-02' }, [B]: { name: 'Bir gün' } } });
    expect(calendarYears(journal, SAMPLE_TODAY, 1999, SOURCE)).toEqual([2026, 2023, 2022, 2019, 1999]);
  });
});
