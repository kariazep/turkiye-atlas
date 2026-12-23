// Takvim günleri: saf işlevler. Tarihler "YYYY-AA-GG" biçiminde, yerel takvim günüdür.

// Yerel takvim tarihi (UTC değil): gece yarısından sonra işaretlenen kayıt o günün tarihini alır.
export function todayIso(now: Date): string {
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

// Gerçek bir takvim günü mü: "2028-02-29" evet, "2027-02-29" ve "2026-04-31" hayır.
export function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Takvim gününün sıra sayısı; iki günün farkı aradaki gün sayısıdır. ISO günü UTC'de okunur: yaz saati farkı bozmaz.
export function dayNumber(date: string): number {
  return Date.parse(date) / DAY_MS;
}

// dayNumber'ın tersi.
export function dateOfDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

const MIN_SUMMARY_YEAR = 1900;
const MAX_SUMMARY_YEAR = 2100;

// Özeti açılabilen ve hedef konabilen yıl.
export function isSummaryYear(year: number): boolean {
  return Number.isInteger(year) && year >= MIN_SUMMARY_YEAR && year <= MAX_SUMMARY_YEAR;
}

// "YYYY-AA-GG" → yıl.
export function yearOf(date: string): number {
  return Number(date.slice(0, 4));
}

// Sıralama: yeniden eskiye; tarihi bilinmeyen (undefined) hepsinden sonra. Eşitse 0.
export function newestFirst(a: string | undefined, b: string | undefined): number {
  if (a === b) {
    return 0;
  }
  if (a === undefined) {
    return 1;
  }
  return b === undefined || a > b ? -1 : 1;
}

// Kullanıcının seçebileceği tarih: gerçek takvim günü ve bugünden sonra değil.
// ISO biçiminde metin karşılaştırması tarih sırasıyla aynıdır.
export function isValidMarkDate(value: string, today: string): boolean {
  return isCalendarDate(value) && value <= today;
}
