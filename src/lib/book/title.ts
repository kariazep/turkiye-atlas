// Kitabın başlığı (saf). book.ts'ten ayrıdır: ekranın kodu yüklenirken de, kitabı olmayan yılda ve gezide de yazar.
import { strings } from '../../strings';
import { getTrip, type Journal, type Trip } from '../journal/model';
import type { BookRoute } from '../route';

// "12 – 16 TEMMUZ 2026"; tarihsiz gezide undefined.
export const tripDates = ({ start, end }: Trip): string | undefined =>
  start === undefined || end === undefined ? undefined : strings.book.dates(start, end);

// Adresteki yıl ya da gezinin adı ve tarih aralığı. journal: yükleniyorsa ya da okunamadıysa null.
export function bookTitle(route: BookRoute, journal: Journal | null): { title: string; dates?: string } {
  if (route.name === 'bookYear') {
    return { title: String(route.year) };
  }
  const trip = journal ? getTrip(journal, route.id) : undefined;
  return trip ? { title: trip.name, dates: tripDates(trip) } : { title: strings.trips.unnamed };
}
