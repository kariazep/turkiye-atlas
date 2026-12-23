// Gezi formunun hesabı (saf): tarih aralığının uygunluğu, kaydedilince geziye kendiliğinden girecek ziyaretler ve
// çakışan geziler.
import { dateOfDay, dayNumber, isCalendarDate } from './dates';
import { visitedRecords, type AtlasSource } from './derived';
import { MAX_TRIP_DAYS, tripByDate, type Journal } from './model';
import { tripRange } from './sections';
import { oldestTripFirst, tripBook, tripOfVisit } from './trips';

// Formdaki tarihler; boş metin seçilmemiş tarihtir.
export interface TripDates {
  readonly start: string;
  readonly end: string;
}

// incomplete: yalnızca biri dolu; reversed: bitiş önce; too-long: MAX_TRIP_DAYS'ten uzun; outside: 1900 – 2100 dışında
// ya da gerçek bir gün değil.
export type TripDatesProblem = 'incomplete' | 'reversed' | 'too-long' | 'outside';

// Tarihlerin kaydedilmesini engelleyen neden; ikisi de boşsa ya da aralık uygunsa undefined.
export function tripDatesProblem({ start, end }: TripDates): TripDatesProblem | undefined {
  if (start === '' && end === '') {
    return undefined;
  }
  if (start === '' || end === '') {
    return 'incomplete';
  }
  if (!isCalendarDate(start) || !isCalendarDate(end)) {
    return 'outside';
  }
  if (end < start) {
    return 'reversed';
  }
  if (dayNumber(end) - dayNumber(start) >= MAX_TRIP_DAYS) {
    return 'too-long';
  }
  return tripRange(start, end) ? undefined : 'outside';
}

export interface TripOverlap {
  readonly id: string;
  readonly name: string;
  // Formdaki aralıkla ortak gün sayısı.
  readonly days: number;
  // Kuralın ortak günleri verdiği gezilerin adları, günlerin sırasıyla; null: formdaki gezi.
  readonly winners: readonly (string | null)[];
}

export interface TripPreview {
  // Tarihi aralıkta olup form kaydedilince bu gezide olacak ziyaret sayısı (kayıt değil). Geziye elle bağlı ama tarihsiz
  // ya da aralık dışındaki ziyaretler “bu günlerde” değildir, sayılmaz.
  readonly visits: number;
  // Başlangıca göre eskiden yeniye.
  readonly overlaps: readonly TripOverlap[];
}

// Kaydedilmemiş yeni gezinin yerini tutan kimlik. Gerçek kimlik oluşturma anıdır, var olanlardan büyüktür; bu da öyle.
const NEW_TRIP = `g${'z'.repeat(12)}`;

// Form kaydedilmiş olsaydı. id: düzenlenen gezi; yeni gezide undefined. Tarihler boş ya da uygunsuzsa undefined.
export function tripPreview(
  journal: Journal,
  id: string | undefined,
  dates: TripDates,
  source: AtlasSource,
): TripPreview | undefined {
  if (dates.start === '' || tripDatesProblem(dates) !== undefined) {
    return undefined;
  }
  const { start, end } = dates;
  const draftId = id ?? NEW_TRIP;
  const draft = { trips: { ...journal.trips, [draftId]: { name: '', start, end } } };
  let visits = 0;
  for (const entry of visitedRecords(journal, source)) {
    for (const visit of entry.visits) {
      const inRange = visit.date !== undefined && visit.date >= start && visit.date <= end;
      if (inRange && tripOfVisit(draft, visit) === draftId) {
        visits += 1;
      }
    }
  }
  return { visits, overlaps: overlapsOf(journal, draftId, dates, draft, source) };
}

function overlapsOf(
  journal: Journal,
  draftId: string,
  { start, end }: TripDates,
  draft: Pick<Journal, 'trips'>,
  source: AtlasSource,
): TripOverlap[] {
  const { summaries } = tripBook(journal, source);
  const days = datesBetween(start, end).map((date) => ({ date, winner: tripByDate(draft, date) }));
  return [...summaries.values()]
    .filter(({ id }) => id !== draftId)
    .sort(oldestTripFirst)
    .flatMap(({ id, trip }): TripOverlap[] => {
      const { start: from, end: to } = trip;
      if (from === undefined || to === undefined || from > end || to < start) {
        return [];
      }
      const shared = days.filter(({ date }) => from <= date && date <= to);
      const winners = [...new Set(shared.map(({ winner }) => winner))].flatMap((winner) => {
        if (winner === draftId) {
          return [null];
        }
        return winner === undefined ? [] : (summaries.get(winner)?.trip.name ?? []);
      });
      return [{ id, name: trip.name, days: shared.length, winners }];
    });
}

function datesBetween(first: string, last: string): string[] {
  return Array.from({ length: dayNumber(last) - dayNumber(first) + 1 }, (_, index) => dateOfDay(dayNumber(first) + index));
}
