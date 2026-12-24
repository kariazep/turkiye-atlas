// Widget özetinin içeriği (saf). Sayı ve boyalı iller Harita ekranının, günler Yakınımda'nın işlevlerinden gelir. Dosyaya
// atlastaki ad ve adres dışında kayıt bilgisi girmez: ziyaret, tarih, puan, not, "kiminle", istek, gezi, liste ve kendi
// yerlerin burada yazılmaz.
import { atlasByPlate } from '../../data/atlas/index.ts';
import { atlasFor } from '../../data/atlas/merged';
import { provinces } from '../../data/provinces.ts';
import { strings } from '../../strings';
import { recordOfTheDay, type DiscoverRecord } from '../discover';
import { dateOfDay, dayNumber } from '../journal/dates';
import { visitedProvincePlates } from '../journal/derived';
import type { Journal } from '../journal/model';
import { formatRoute } from '../route';
import type { WidgetDay, WidgetRequest, WidgetSummary } from './types';

// Uygulama açılmadan kaç gün yeter.
const DAY_COUNT = 60;

// Harita resimlerinin dosya adları (mapImage.ts).
export interface MapNames {
  readonly light: string;
  readonly dark: string;
}

// Haritada boyanan iller, plaka sırasıyla.
export function paintedPlates(journal: Journal): number[] {
  return [...visitedProvincePlates(journal, atlasFor(journal))].sort((a, b) => a - b);
}

function metaOf({ type, plate, record }: DiscoverRecord): string {
  const kind = type === 'yer' ? strings.placeKinds[record.kind] : strings.foodCategories[record.category];
  const isOther = (type === 'yer' ? record.kind : record.category) === 'diger';
  return [...(isOther ? [] : [kind]), provinces[plate - 1].name].join(strings.separator);
}

function dayOf(date: string, daily: DiscoverRecord): WidgetDay {
  const { type, plate, record } = daily;
  const route = formatRoute({ name: 'record', plate, type, id: record.id }).slice('#/'.length);
  return { date, name: record.name, meta: metaOf(daily), route };
}

interface DayList {
  readonly today: string;
  readonly closed: Journal['closed'];
  readonly days: readonly WidgetDay[];
}

// Son kurulan liste. Atlas değişmez; işaret dokunuşu da kapandı listesinin nesnesini değiştirmez, o yüzden art arda gelen
// işaretlerde 60 gün baştan hesaplanmaz.
let lastDays: DayList | null = null;

function daysFrom(today: string, closed: Journal['closed']): readonly WidgetDay[] {
  if (lastDays === null || lastDays.today !== today || lastDays.closed !== closed) {
    const first = dayNumber(today);
    const days = Array.from({ length: DAY_COUNT }, (_, index) => dateOfDay(first + index)).flatMap((date) => {
      const daily = recordOfTheDay(date, atlasByPlate, closed);
      return daily ? [dayOf(date, daily)] : [];
    });
    lastDays = { today, closed, days: Object.freeze(days) };
  }
  return lastDays.days;
}

export function buildWidgetSummary({ journal, theme, today }: WidgetRequest, maps: MapNames): WidgetSummary {
  const count = paintedPlates(journal).length;
  const { total, caption, totalShort } = strings.widget;
  return {
    v: 1,
    theme,
    count: String(count),
    total,
    caption,
    totalShort,
    countSpoken: strings.map.summary(count),
    mapLight: maps.light,
    mapDark: maps.dark,
    dayLabel: strings.discover.dailyLabel,
    days: daysFrom(today, journal.closed),
  };
}

// Dosyanın metni; aynı zamanda "değişti mi" sorusunun anahtarıdır: resim adları resmin içeriğine bağlıdır, metin aynıysa
// ana ekranda görünecek her şey aynıdır.
export function summaryText(summary: WidgetSummary): string {
  return JSON.stringify(summary);
}
