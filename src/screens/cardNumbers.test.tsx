// Paylaşım kartının sayıları ekrandakilerdir: rastgele defterlerde kart ile Harita, Defterim, yıl özeti ve gezi sayfasının
// çizdikleri karşılaştırılır.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atlasByPlate } from '../data/atlas/index.ts';
import { atlasFor } from '../data/atlas/merged';
import { provinces } from '../data/provinces';
import { readyState } from '../lib/journal/controller';
import { dateOfDay, dayNumber } from '../lib/journal/dates';
import { NO_TRIP, STAMP_FOOD_OPTIONS, STAMP_PLACE_OPTIONS, type Journal, type OwnPlace, type Trip, type Visit } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_TRIP_JOURNAL, journalWith, recordKeys } from '../lib/journal/sampleJournal.testHelper';
import { randomOf } from '../lib/journal/tripJournals.testHelper';
import { measureText, textsOf } from '../lib/share/card.testHelper';
import { cardContent, type CardContent, type CardRequest } from '../lib/share/cardContent';
import { cardScene } from '../lib/share/cardScene';
import { strings } from '../strings';
import { classesOf, descendants, parseMarkup, textOf, type Element } from './a11yRules.testHelper';
import { JournalScreen } from './JournalScreen';
import { MapScreen } from './MapScreen';
import { TripScreen } from './TripScreen';
import { YearScreen } from './YearScreen';

const NOW = new Date(2026, 11, 23, 12);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

function draw(journal: Journal, screen: ReactNode): Element[] {
  return descendants(parseMarkup(renderToStaticMarkup(<JournalProvider initialState={readyState(journal)}>{screen}</JournalProvider>)));
}

// Ekranın sayaçları: { Yer: 65, … }.
const countersOf = (elements: readonly Element[]): Record<string, number> =>
  Object.fromEntries(
    elements
      .filter(({ tag }) => tag === 'dl')
      .flatMap((list) => descendants(list).filter(({ children }) => children.length === 2))
      .map((pair) => descendants(pair).map(textOf))
      .map(([label, value]) => [label, Number(value)]),
  );
// Ekrandaki haritada boyalı iller.
const paintedIn = (elements: readonly Element[]) =>
  elements.filter((item) => item.attrs['data-plate'] !== undefined && classesOf(item).includes('fill-accent')).map(({ attrs }) => Number(attrs['data-plate']));

const contentOf = (request: CardRequest, journal: Journal) => cardContent(request, journal, atlasFor(journal), atlasByPlate);
// Kartta yazan sayı; yazılmayan sayı sıfırdır.
const numberOf = ({ stats }: CardContent, label: string) => stats.find((item) => item.label === label)?.value ?? 0;
// Görselde sayılar ve adları içerikteki sırayla yazar.
function expectDrawn(content: CardContent) {
  const texts = textsOf(cardScene(content, measureText));
  const from = texts.indexOf(content.note) + 1;
  expect(texts.slice(from, -1)).toEqual(content.stats.flatMap(({ value, label }) => [String(value), label]));
}

function compareMap(journal: Journal) {
  const content = contentOf({ kind: 'map' }, journal);
  const screen = draw(journal, <JournalScreen />);
  const counters = countersOf(screen);
  if (!content) {
    expect(counters).toMatchObject({ Yer: 0, Lezzet: 0, Mekân: 0, İl: 0 });
    return;
  }
  expectDrawn(content);
  expect(counters).toMatchObject({ İl: numberOf(content, 'il'), Yer: numberOf(content, 'yer'), Lezzet: numberOf(content, 'lezzet'), Mekân: numberOf(content, 'mekân') });
  expect(screen.map(({ attrs }) => attrs['aria-label'])).toContain(`Pasaport, ${numberOf(content, 'damga')} damga`);
}

// Harita sekmesinde boyalı iller.
function comparePainted(journal: Journal) {
  const labels = new Set(draw(journal, <MapScreen />).map(({ attrs }) => attrs['aria-label']));
  const painted = provinces.filter(({ name }) => labels.has(strings.map.provinceLabel(name, true))).map(({ plate }) => plate);
  expect(contentOf({ kind: 'map' }, journal)?.provinces ?? []).toEqual(painted);
}

function compareYear(journal: Journal, year: number) {
  const content = contentOf({ kind: 'year', year }, journal);
  const screen = draw(journal, <YearScreen year={year} />);
  if (!content) {
    expect(countersOf(screen)).toEqual({});
    return;
  }
  expectDrawn(content);
  expect(countersOf(screen)).toMatchObject({ Yer: numberOf(content, 'yer'), Lezzet: numberOf(content, 'lezzet') });
  const sentence = strings.yearSummary.provinces(year, year === NOW.getFullYear(), numberOf(content, 'il'), numberOf(content, 'yeni il'));
  expect(screen.filter(({ tag }) => tag === 'p').map(textOf)).toContain(sentence);
  expect(paintedIn(screen)).toEqual(content.provinces);
  const stamps = screen.flatMap(({ attrs }) => /^#\/pasaport\/(\d+)$/.exec(attrs.href ?? '')?.[1] ?? []).map(Number);
  expect(stamps).toEqual(content.stamps);
  expect(numberOf(content, 'damga')).toBe(stamps.length);
}

function compareTrip(journal: Journal, id: string) {
  const content = contentOf({ kind: 'trip', id }, journal);
  const counters = countersOf(draw(journal, <TripScreen id={id} />));
  if (!content) {
    expect(counters).toEqual({ Gün: 0, İl: 0, Yer: 0, Lezzet: 0, Mekân: 0 });
    return;
  }
  expectDrawn(content);
  expect(counters).toEqual(Object.fromEntries(Object.entries({ Gün: 'gün', İl: 'il', Yer: 'yer', Lezzet: 'lezzet', Mekân: 'mekân' }).map(([name, label]) => [name, numberOf(content, label)])));
}

const YEARS = [2025, 2026, 2027];

// Birkaç ilde damgaya yetecek kadar kayıt; tarihsiz ziyaretler, çakışan geziler, elle bağlar, kendi yerler, değişen eşik.
function randomJournal(random: () => number): Journal {
  const int = (limit: number) => Math.floor(random() * limit);
  const pick = <T,>(items: readonly T[]): T => items[int(items.length)];
  const day = () => dateOfDay(dayNumber('2025-12-01') + int(400));
  const ids = Array.from({ length: int(4) }, (_, index) => `gaaaa0${index}`);
  const trips = ids.map((id): [string, Trip] => {
    const start = day();
    return [id, { name: `Gezi ${id}`, ...(random() < 0.8 && { start, end: dateOfDay(dayNumber(start) + int(200)) }) }];
  });
  const visits = (): Visit[] =>
    Array.from({ length: 1 + int(2) }, () => ({ ...(random() < 0.85 && { date: day() }), ...(random() < 0.3 && { trip: pick([...ids, NO_TRIP]) }) }));
  const plates = Array.from({ length: int(4) }, () => pick([6, 8, 23, 34, 53, 61, 77]));
  const keys = plates.flatMap((plate) => [
    ...recordKeys(plate, 'yer').slice(0, 3 + int(5)),
    ...recordKeys(plate, 'lezzet').slice(0, int(6)),
    ...recordKeys(plate, 'mekan').slice(0, int(2)),
  ]);
  const own = Array.from({ length: int(3) }, (_, index): [string, OwnPlace] => [
    `${pick(['yer', 'mekan'])}:kaaaa0${index}`,
    { name: `Kendi yerim ${index}`, province: pick([23, 42, 61]) },
  ]);
  const visited = [...keys, ...own.map(([key]) => key).filter(() => random() < 0.7)];
  return journalWith(Object.fromEntries(visited.map((key) => [key, visits()])), {
    ...(random() < 0.5 && { stamp: { places: pick(STAMP_PLACE_OPTIONS), foods: pick(STAMP_FOOD_OPTIONS) } }),
    ...(ids.length > 0 && { trips: Object.fromEntries(trips) }),
    ...(own.length > 0 && { own: Object.fromEntries(own) }),
  });
}

describe('kart ile ekranlar aynı sayıları yazar', () => {
  it('örnek defterde', () => {
    compareMap(SAMPLE_TRIP_JOURNAL);
    comparePainted(SAMPLE_TRIP_JOURNAL);
    YEARS.forEach((year) => compareYear(SAMPLE_TRIP_JOURNAL, year));
    Object.keys(SAMPLE_TRIP_JOURNAL.trips ?? {}).forEach((id) => compareTrip(SAMPLE_TRIP_JOURNAL, id));
  });

  // 200 defter, tek testin süresi uzamasın diye dörde bölünür.
  // Çizim işlemciye bağlı; makine yüklüyken varsayılan 5 saniyenin aşıldığı ölçüldü, sınır bu yüzden verilir.
  it.each([1, 2, 3, 4])('rastgele 200 defterde, %i. elli', (seed) => {
    const random = randomOf(seed);
    const seen = { map: 0, stamps: 0, years: 0, trips: 0, tripStamps: 0, own: 0 };
    for (let index = 0; index < 50; index += 1) {
      const journal = randomJournal(random);
      const year = YEARS[index % YEARS.length];
      const ids = Object.keys(journal.trips ?? {});
      compareMap(journal);
      compareYear(journal, year);
      ids.forEach((id) => compareTrip(journal, id));
      if (index < 5) {
        comparePainted(journal);
      }
      const content = contentOf({ kind: 'map' }, journal);
      const tripCards = ids.flatMap((id) => contentOf({ kind: 'trip', id }, journal) ?? []);
      seen.map += content ? 1 : 0;
      seen.stamps += content?.stamps.length ? 1 : 0;
      seen.own += Object.keys(journal.own ?? {}).some((key) => key in journal.entries) ? 1 : 0;
      seen.years += contentOf({ kind: 'year', year }, journal) ? 1 : 0;
      seen.trips += tripCards.length;
      seen.tripStamps += tripCards.filter(({ stamps }) => stamps.length > 0).length;
    }
    // Defterler her hâli gerçekten üretiyor.
    expect(Math.min(...Object.values(seen)), JSON.stringify(seen)).toBeGreaterThan(0);
    expect(Math.min(seen.map, seen.stamps, seen.years, seen.trips, seen.own), JSON.stringify(seen)).toBeGreaterThan(10);
  }, 30_000);
});
