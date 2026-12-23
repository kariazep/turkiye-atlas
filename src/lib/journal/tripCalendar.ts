// Geziler ekranındaki takvimin hesabı (saf): ayın günleri, günün kayıtları, aylar arası geçiş ve yıl seçenekleri.
// Ayın ızgarası pazartesiyle başlar; gün adları ve ay adları ekran metnidir.
import { daysInMonth, isSummaryYear, yearOf } from './dates';
import type { AtlasSource } from './derived';
import { tripByDate, type Journal } from './model';
import { dayRecords, oldestTripFirst, tripBook, type DayRecord, type PlacedVisit, type TripBook } from './trips';

export interface MonthId {
  readonly year: number;
  // 1–12
  readonly month: number;
}

export interface CalendarDay {
  readonly date: string;
  // Ayın kaçı.
  readonly day: number;
  // O gün gidilen farklı kayıt sayısı; sıfırdan büyükse gün doludur.
  readonly records: number;
  // Gün bir gezinin tarih aralığında.
  readonly inTrip: boolean;
  // Günün gezileri: kaydı varsa ziyaretlerin gerçek gezileri (elle bağlar dahil), yoksa aralığına düştüğü gezi.
  readonly tripNames: readonly string[];
}

export interface CalendarMonth extends MonthId {
  // Ayın 1'inden önceki boş hücre sayısı: pazartesi 0, pazar 6.
  readonly leadingBlanks: number;
  readonly days: readonly CalendarDay[];
}

const pad = (value: number, length: number) => String(value).padStart(length, '0');

const isoDate = (year: number, month: number, day: number): string => `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;

export const monthOf = (date: string): MonthId => ({ year: yearOf(date), month: Number(date.slice(5, 7)) });

// Önceki (-1) ya da sonraki (1) ay; 1900 Ocak'tan önce ve 2100 Aralık'tan sonra undefined.
export function shiftMonth({ year, month }: MonthId, step: -1 | 1): MonthId | undefined {
  const index = year * 12 + month - 1 + step;
  const next = { year: Math.floor(index / 12), month: (index % 12) + 1 };
  return isSummaryYear(next.year) ? next : undefined;
}

function tripNames(journal: Journal, { summaries }: TripBook, date: string, visits: readonly PlacedVisit[]): string[] {
  const ids = new Set(visits.length > 0 ? visits.map(({ tripId }) => tripId) : [tripByDate(journal, date)]);
  return [...ids]
    .flatMap((id) => (id === undefined ? [] : (summaries.get(id) ?? [])))
    .sort(oldestTripFirst)
    .map(({ trip }) => trip.name);
}

function dayOf(journal: Journal, book: TripBook, date: string): CalendarDay {
  const visits = book.byDay.get(date) ?? [];
  return {
    date,
    day: Number(date.slice(8)),
    records: new Set(visits.map(({ entry }) => entry)).size,
    inTrip: tripByDate(journal, date) !== undefined,
    tripNames: tripNames(journal, book, date, visits),
  };
}

export function calendarMonth(journal: Journal, { year, month }: MonthId, source: AtlasSource): CalendarMonth {
  const book = tripBook(journal, source);
  return {
    year,
    month,
    // getUTCDay'de pazar 0'dır.
    leadingBlanks: (new Date(isoDate(year, month, 1)).getUTCDay() + 6) % 7,
    days: Array.from({ length: daysInMonth(year, month) }, (_, index) => dayOf(journal, book, isoDate(year, month, index + 1))),
  };
}

// Bir günün bölümü: günün bilgisi ve kayıtları, gün içi sırada.
export function calendarDay(journal: Journal, date: string, source: AtlasSource): CalendarDay & { readonly rows: readonly DayRecord[] } {
  const book = tripBook(journal, source);
  return { ...dayOf(journal, book, date), rows: dayRecords(book.byDay.get(date) ?? []) };
}

// Yıl seçicinin yılları, yeniden eskiye: kaydı ya da gezisi olan yıllar, bu yıl ve açık olan yıl.
export function calendarYears(journal: Journal, today: string, openYear: number, source: AtlasSource): number[] {
  const { byDay, summaries } = tripBook(journal, source);
  const years = new Set([yearOf(today), openYear]);
  for (const date of byDay.keys()) {
    years.add(yearOf(date));
  }
  // Gezi en çok 366 gündür: ilk ve son gününün yılları bütün yıllarıdır.
  for (const { trip } of summaries.values()) {
    for (const date of [trip.start, trip.end]) {
      if (date !== undefined) {
        years.add(yearOf(date));
      }
    }
  }
  return [...years].filter(isSummaryYear).sort((a, b) => b - a);
}
