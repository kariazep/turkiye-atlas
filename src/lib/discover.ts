// Günün kaydı, "Bu ay" ve "Şansıma": saf işlevler. Gün, ay ve rastgele sayı dışarıdan verilir; hiçbir seçim saklanmaz.
import { atlasByPlate } from '../data/atlas/index.ts';
import { PRIORITIES } from '../data/atlas/types.ts';
import { isVisited, type Journal } from './journal/model';
import { fnv1a } from './prefs/prefs';
import { compareHits, type AtlasSource, type RecordHit } from './search';
import { matchesMonth } from './searchFilters';

// Yer ya da lezzet; mekân ve "Ne alınır" aday olmaz.
export type DiscoverRecord = Exclude<RecordHit, { type: 'mekan' }>;

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function buildCandidates(source: AtlasSource): readonly DiscoverRecord[] {
  return Object.values(source)
    .sort((a, b) => a.province - b.province)
    .flatMap(({ province: plate, places, foods }): DiscoverRecord[] => [
      ...[...places].sort(byId).map((record) => ({ type: 'yer' as const, plate, record })),
      ...[...foods].sort(byId).map((record) => ({ type: 'lezzet' as const, plate, record })),
    ])
    .filter(({ record }) => record.status === undefined);
}

// Atlas değişmez; adaylar her çizimde yeniden kurulmasın.
const cache = new WeakMap<AtlasSource, readonly DiscoverRecord[]>();

// Durumu yazılmamış yer ve lezzetler; plaka, tür (yer, lezzet) ve kimlik sırasıyla.
export function discoverCandidates(source: AtlasSource = atlasByPlate): readonly DiscoverRecord[] {
  let candidates = cache.get(source);
  if (!candidates) {
    candidates = Object.freeze(buildCandidates(source));
    cache.set(source, candidates);
  }
  return candidates;
}

// today: YYYY-AA-GG (todayIso). Aynı gün ve aynı atlasla hep aynı kayıt; aday yoksa undefined.
export function recordOfTheDay(today: string, source: AtlasSource = atlasByPlate): DiscoverRecord | undefined {
  const candidates = discoverCandidates(source);
  return candidates[Number.parseInt(fnv1a(today), 16) % candidates.length];
}

function priorityRank({ record: { priority } }: DiscoverRecord): number {
  return priority === undefined ? PRIORITIES.length : PRIORITIES.indexOf(priority);
}

// Verilen ayda (1–12) gidilecek yerler ve mevsimi gelen lezzetler; önceliğe, sonra ada göre.
export function recordsOfMonth(month: number, source: AtlasSource = atlasByPlate): DiscoverRecord[] {
  return discoverCandidates(source)
    .filter((candidate) => matchesMonth(candidate, month))
    .sort((a, b) => priorityRank(a) - priorityRank(b) || compareHits(a, b));
}

// Ziyareti olmayan adaylardan (istek listesindekiler dahil) biri. random: [0, 1); aday kalmadıysa undefined.
export function randomUnvisited(
  journal: Journal,
  random: number,
  source: AtlasSource = atlasByPlate,
): DiscoverRecord | undefined {
  const unvisited = discoverCandidates(source).filter(({ type, record }) => !isVisited(journal, type, record.id));
  return unvisited[Math.floor(random * unvisited.length)];
}
