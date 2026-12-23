// Harita dosyasına girecek noktalar (saf): seçilebilen kümeler, kümenin kayıtlarından dosyaya girenler ve girmeyenler.
// Kümede defterin, listenin ya da rotanın bütün anahtarları durur; ekranlar atlastan düşmüş kaydı, kapandı denen durağı ve
// konumsuz kaydı söylemeden atar, burada her biri sayılır. “Ne alınır” kaydı hiçbir kümeye girmez.
// Kendi yerin yalnızca withOwn ile girer; girince de yalnızca adı, ili, ilçesi ve konumu yazılır. Notu (birleşik dizinde why
// alanındadır) noktaya hiç geçmez.
import type { AtlasSource } from '../../data/atlas/types';
import { strings } from '../../strings';
import { isSummaryYear, yearOf } from '../journal/dates';
import { groupBy, recordIndex, type IndexedRecord } from '../journal/derived';
import { AGAIN_LIST, OWN_PLACES_LIST, itemsOf, ownLists } from '../journal/lists';
import { parseEntryKey, type Journal, type Visit } from '../journal/model';
import { newestTripFirst, tripOfVisit } from '../journal/trips';
import type { OwnType } from '../route';
import { ITINERARY_SET, VISITED_SET, WISHED_SET, listSetId, tripRouteSetId, tripSetId, yearSetId } from './setIds';

const text = strings.exports.points;

export interface PointSet {
  // Adresteki yazımı (setIds.ts).
  readonly id: string;
  // Listede ve dosyanın içinde görünen adı.
  readonly name: string;
  // Dosya adındaki parçası: base harfleri sadeleştirilerek yazılır, geriye bir şey kalmazsa yerine fallback; suffix sona
  // eklenir ("karadeniz-2026-rota").
  readonly file: { readonly base: string; readonly suffix?: string; readonly fallback: string };
  // Rotam ya da gezinin rotası: noktalar durak sırasıyla numaralanır, kapandı denen durak ekrandaki gibi girmez.
  readonly route: boolean;
  // Kümenin bütün kayıtları, defterdeki, listedeki ya da rotadaki sırayla; en az bir tane.
  readonly keys: readonly string[];
}

const isExported = (key: string): boolean => parseEntryKey(key)?.type !== 'alinir';

// Ziyaretlerinden en az biri o gruba (yıla, geziye) düşen kayıtlar.
function visitedBy<T>(journal: Journal, visited: readonly string[], groupOf: (visit: Visit) => T | undefined): Map<T, string[]> {
  const pairs = visited.flatMap((key) =>
    [...new Set(journal.entries[key].visits?.map(groupOf))].flatMap((group) => (group === undefined ? [] : [{ group, key }])),
  );
  return new Map([...groupBy(pairs, ({ group }) => group)].map(([group, found]) => [group, found.map(({ key }) => key)]));
}

// Kaydı olan kümeler, seçim listesindeki sırayla. itinerary: Rotam'ın saklanan durakları.
export function pointSets(journal: Journal, itinerary: readonly string[]): PointSet[] {
  const { entries } = journal;
  const visited = Object.keys(entries).filter((key) => (entries[key].visits ?? []).length > 0 && isExported(key));
  const byYear = visitedBy(journal, visited, ({ date }) => (date === undefined ? undefined : yearOf(date)));
  const byTrip = visitedBy(journal, visited, (visit) => tripOfVisit(journal, visit));
  const trips = Object.entries(journal.trips ?? {})
    .map(([id, trip]) => ({ id, trip }))
    .sort(newestTripFirst);
  const lists = [
    ...ownLists(journal),
    { id: AGAIN_LIST, name: strings.lists.again },
    { id: OWN_PLACES_LIST, name: strings.lists.ownPlaces },
  ];
  const { visited: visitedName, wished: wishedName } = strings.journal.lists;
  const itineraryName = strings.itinerary.title;
  const sets: PointSet[] = [
    { id: VISITED_SET, name: visitedName, file: { base: visitedName, fallback: VISITED_SET }, route: false, keys: visited },
    {
      id: WISHED_SET,
      name: wishedName,
      file: { base: wishedName, fallback: WISHED_SET },
      route: false,
      keys: Object.keys(entries).filter((key) => entries[key].wish !== undefined),
    },
    { id: ITINERARY_SET, name: itineraryName, file: { base: itineraryName, fallback: ITINERARY_SET }, route: true, keys: itinerary },
    // Uygulamanın özetini açmadığı yılın (isSummaryYear) kümesi de yoktur; kaydı Gittiklerim'dedir.
    ...[...byYear]
      .filter(([year]) => isSummaryYear(year))
      .sort(([a], [b]) => b - a)
      .map(([year, keys]) => ({
        id: yearSetId(year),
        name: text.yearSet(year),
        file: { base: String(year), fallback: String(year) },
        route: false,
        keys,
      })),
    ...trips.map(({ id, trip: { name } }) => ({
      id: tripSetId(id),
      name: text.tripSet(name),
      file: { base: name, fallback: 'gezi' },
      route: false,
      keys: byTrip.get(id) ?? [],
    })),
    ...trips.map(({ id, trip: { name, route } }) => ({
      id: tripRouteSetId(id),
      name: text.tripRouteSet(name),
      file: { base: name, suffix: 'rota', fallback: 'gezi' },
      route: true,
      keys: route?.stops ?? [],
    })),
    ...lists.map(({ id, name }) => ({
      id: listSetId(id),
      name,
      file: { base: name, fallback: 'liste' },
      route: false,
      keys: itemsOf(journal, id) ?? [],
    })),
  ];
  return sets.map((set) => ({ ...set, keys: set.keys.filter(isExported) })).filter(({ keys }) => keys.length > 0);
}

// Adresteki küme; bilinmiyorsa ya da kaydı kalmadıysa ilk küme, hiç küme yoksa undefined.
export function chooseSet(sets: readonly PointSet[], id?: string): PointSet | undefined {
  return sets.find((set) => set.id === id) ?? sets[0];
}

// Dosyaya yazılacak nokta: yalnızca yazılan bilgiler. own: kendi eklediğin yer.
export interface MapPoint {
  readonly type: OwnType;
  readonly name: string;
  readonly plate: number;
  readonly district: string | undefined;
  readonly lat: number;
  readonly lon: number;
  readonly own: boolean;
}

// Kaydın girmeme nedenleri, bakıldıkları ve özette yazıldıkları sırayla. closed: kapandı denen durak (yalnızca rotada);
// own: anahtarı kapalı kendi yerin.
export const SKIP_REASONS = ['dropped', 'closed', 'foods', 'unlocated', 'own'] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

export interface PointSelection {
  // Kümenin sırasıyla.
  readonly points: readonly MapPoint[];
  // points ile toplamı kümenin kayıt sayısıdır.
  readonly skipped: Readonly<Record<SkipReason, number>>;
  // Kümedeki konumlu kendi yerlerin sayısı; anahtar açıkken de kapalıyken de aynıdır.
  readonly ownPoints: number;
}

function pointOrReason(found: IndexedRecord | undefined, route: boolean): MapPoint | Exclude<SkipReason, 'own'> {
  if (found === undefined) {
    return 'dropped';
  }
  if (route && found.record.status === 'kapandi') {
    return 'closed';
  }
  if (found.type === 'lezzet') {
    return 'foods';
  }
  const { type, plate, record } = found;
  const { name, district, lat, lon, own = false } = record;
  return lat === null || lon === null ? 'unlocated' : { type, name, plate, district, lat, lon, own };
}

// withOwn: “Kendi yerlerimin konumu” anahtarı.
export function selectPoints({ keys, route }: PointSet, source: AtlasSource, withOwn: boolean): PointSelection {
  const index = recordIndex(source);
  const skipped: Record<SkipReason, number> = { dropped: 0, closed: 0, foods: 0, unlocated: 0, own: 0 };
  const located = keys.flatMap((key) => {
    const found = pointOrReason(index.get(key), route);
    if (typeof found === 'string') {
      skipped[found] += 1;
      return [];
    }
    return [found];
  });
  const ownPoints = located.filter(({ own }) => own).length;
  if (withOwn) {
    return { points: located, skipped, ownPoints };
  }
  return { points: located.filter(({ own }) => !own), skipped: { ...skipped, own: ownPoints }, ownPoints };
}

// Özet satırı: "69 nokta. Konumu olmayan 44 lezzet girmez."
export function pointsSummary({ points, skipped }: Pick<PointSelection, 'points' | 'skipped'>): string {
  return [
    text.count(points.length),
    ...SKIP_REASONS.filter((reason) => skipped[reason] > 0).map((reason) => text.skipped[reason](skipped[reason])),
  ].join(' ');
}
