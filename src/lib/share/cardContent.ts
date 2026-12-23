// Paylaşım kartının içeriği (saf): bütün defterin, bir yılın ya da bir gezinin yazıları, sayıları, boyalı illeri ve
// damgaları. Kart başkasına gider: kayıt adı, not, “kiminle”, gün ve konum buraya hiç girmez; defterden alınan tek metin
// gezinin adıdır. Sayılar ekranların kullandığı hesaplardandır, burada yeniden sayılmaz.
import type { AtlasFiles } from '../../data/atlas/types.ts';
import { strings } from '../../strings';
import { newestFirst } from '../journal/dates';
import { journalCounters, visitedProvincePlates, type AtlasSource } from '../journal/derived';
import type { Journal } from '../journal/model';
import { stampSummary, type ProvinceStamp } from '../journal/stamps';
import { tripSummary } from '../journal/trips';
import { compareProvinces, yearSummary } from '../journal/years';

const text = strings.card;

export type CardRequest =
  | { readonly kind: 'map' }
  | { readonly kind: 'year'; readonly year: number }
  | { readonly kind: 'trip'; readonly id: string };

export interface CardStat {
  readonly value: number;
  readonly label: string;
}

export interface CardContent {
  readonly kind: CardRequest['kind'];
  // Üst etiket, başlık ve haritanın altındaki açıklama.
  readonly kicker: string;
  readonly title: string;
  readonly note: string;
  // Sıfır olanlar yoktur. İl her zaman vardır: kaydı olmayan kart üretilmez.
  readonly stats: readonly CardStat[];
  // Damgalı illerin plakaları, damganın tarihine göre eskiden yeniye; tarihi bilinmeyen başta.
  readonly stamps: readonly number[];
  // Boyalı illerin plakaları.
  readonly provinces: readonly number[];
}

// Sıfır olan sayı yazılmaz; sıra verilen sıradır. Kitabın kapağı da kullanır.
export const statsOf = (values: Partial<Record<keyof typeof text.stats, number>>): CardStat[] =>
  (Object.entries(values) as [keyof typeof text.stats, number][]).flatMap(([key, value]) =>
    value > 0 ? [{ value, label: text.stats[key] }] : [],
  );

// Yıl özetindeki sıranın aynısı: tarih, sonra il adı.
const stampedProvinces = (journal: Journal, atlas: AtlasFiles): ProvinceStamp[] =>
  stampSummary(journal, atlas)
    .regions.flatMap(({ provinces }) => provinces)
    .filter(({ state }) => state === 'stamped')
    .sort((a, b) => newestFirst(b.date, a.date) || compareProvinces(a.plate, b.plate));

const platesOf = (stamps: readonly ProvinceStamp[]): number[] => stamps.map(({ plate }) => plate);

function mapContent(journal: Journal, source: AtlasSource, atlas: AtlasFiles): CardContent | null {
  const { provinces, places, foods, venues } = journalCounters(journal, source);
  if (provinces === 0) {
    return null;
  }
  const stamps = stampedProvinces(journal, atlas);
  return {
    kind: 'map',
    kicker: text.mapKicker(provinces),
    title: text.mapTitle,
    note: text.mapNote,
    stats: statsOf({ provinces, places, foods, venues, stamps: stamps.length }),
    stamps: platesOf(stamps),
    provinces: [...visitedProvincePlates(journal, source)].sort((a, b) => a - b),
  };
}

// Sayılar en çok beştir; yılda mekân yazılmaz.
function yearContent(year: number, journal: Journal, source: AtlasSource, atlas: AtlasFiles): CardContent | null {
  const { records, provinces, newProvinces, places, foods, stamps } = yearSummary(journal, year, source, atlas);
  if (records === 0) {
    return null;
  }
  return {
    kind: 'year',
    kicker: text.yearKicker,
    title: String(year),
    note: text.yearNote(year),
    stats: statsOf({ provinces: provinces.length, newProvinces: newProvinces.length, places, foods, stamps: stamps.length }),
    stamps: platesOf(stamps),
    provinces,
  };
}

function tripContent(id: string, journal: Journal, source: AtlasSource, atlas: AtlasFiles): CardContent | null {
  const summary = tripSummary(journal, id, source);
  if (!summary || summary.records === 0) {
    return null;
  }
  const { trip, days, provinces, places, foods, venues } = summary;
  const { name, start, end } = trip;
  // Gezinin günlerinde ve illerinde alınan damgalar; tarihsiz gezinin günü bilinmez.
  const stamps =
    start === undefined || end === undefined
      ? []
      : stampedProvinces(journal, atlas).filter(
          ({ plate, date }) => date !== undefined && date >= start && date <= end && provinces.includes(plate),
        );
  return {
    kind: 'trip',
    kicker: text.tripKicker,
    title: name,
    note: text.tripNote,
    stats: statsOf({ days, provinces: provinces.length, places, foods, venues }),
    stamps: platesOf(stamps),
    provinces,
  };
}

// source: ekranların kaynağı (birleşik dizin); atlas: damgaların kaynağı. Kartlık kayıt yoksa null.
export function cardContent(request: CardRequest, journal: Journal, source: AtlasSource, atlas: AtlasFiles): CardContent | null {
  switch (request.kind) {
    case 'map':
      return mapContent(journal, source, atlas);
    case 'year':
      return yearContent(request.year, journal, source, atlas);
    case 'trip':
      return tripContent(request.id, journal, source, atlas);
  }
}

// Görselin ekran okuyucuya okunuşu.
export function cardSpoken({ title, stats }: CardContent): string {
  return text.spoken(title, stats);
}
