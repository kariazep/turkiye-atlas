// Geziler ekranının ve gezi sayfasının satır metinleri.
import { provinces } from '../../data/provinces';
import type { Trip } from '../../lib/journal/model';
import type { LooseDays, TripSummary } from '../../lib/journal/trips';
import { formatDateRangeTr } from '../../lib/turkish';
import { strings } from '../../strings';

const text = strings.trips;

// "12 – 16.07.2026"; tarihsiz gezide undefined.
export function tripDates({ start, end }: Pick<Trip, 'start' | 'end'>): string | undefined {
  return start === undefined || end === undefined ? undefined : formatDateRangeTr(start, end);
}

const joined = (parts: readonly (string | undefined)[]) => parts.filter((part) => part !== undefined).join(strings.separator);

// Tek il adıyla, çoksa sayısıyla.
const provincesText = (plates: readonly number[]) =>
  plates.length === 1 ? provinces[plates[0] - 1].name : text.provinceCount(plates.length);

// "12 – 16.07.2026 · 3 il · 18 kayıt".
export function tripMeta({ trip, provinces: plates, records }: TripSummary): string {
  return joined([tripDates(trip), ...(records === 0 ? [text.noRecords] : [provincesText(plates), text.recordCount(records)])]);
}

// "10 – 11.04.2027 · rotada 5 durak".
export function plannedMeta({ trip, stops }: TripSummary): string {
  return joined([tripDates(trip), stops === 0 ? text.noRoute : text.routeStops(stops)]);
}

// Geziye bağlı olmayan günler: başlık, ek bilgi ve gezi açan düğmenin okunuşu.
export function looseText({ start, end, provinces: plates, records }: LooseDays): { name: string; meta: string; spoken: string } {
  const name = formatDateRangeTr(start, end);
  const parts = [provincesText(plates), text.recordCount(records)] as const;
  return { name, meta: joined([...parts, text.loose]), spoken: text.makeTrip(name, ...parts) };
}
