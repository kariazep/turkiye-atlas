import { strings } from '../strings';
import { dayNumber, isCalendarDate } from './journal/dates';

// Bu yaştan (gün) başlayarak sürüm eski sayılır.
export const STALE_AFTER_DAYS = 90;

export type BuildAge = { kind: 'hidden' } | { kind: 'date'; date: string } | { kind: 'stale'; days: number };

// Sürümün yaşı. raw: derleme tarihi (YYYY-AA-GG); today: yerel bugün (todayIso). Tarih yoksa, geçersizse ya da
// bugünden sonraysa (telefonun saati geri) satır gösterilmez.
// İki takvim günü de UTC gece yarısı olarak okunup çıkarılır (dayNumber): saat dilimi ve yaz saati günü kaydırmaz.
export function buildAge(raw: string | undefined, today: string): BuildAge {
  const date = raw?.trim() ?? '';
  if (!isCalendarDate(date)) {
    return { kind: 'hidden' };
  }
  const days = dayNumber(today) - dayNumber(date);
  if (days < 0) {
    return { kind: 'hidden' };
  }
  return days >= STALE_AFTER_DAYS ? { kind: 'stale', days } : { kind: 'date', date };
}

// Derlemeden gelen sürüm metnini temizler; boş ya da yoksa yerel derleme adını döndürür.
export function resolveVersion(raw: string | undefined): string {
  const trimmed = raw?.trim() ?? '';
  return trimmed === '' ? strings.app.localVersion : trimmed;
}

// Ekranda gösterilen uygulama sürümü.
export const appVersion = resolveVersion(import.meta.env.VITE_APP_VERSION);
