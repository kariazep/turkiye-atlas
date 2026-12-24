// Günün kaydı, "Bu ay" ve "Şansıma": saf işlevler. Yalnızca atlastan seçer; kendi eklediğin yerler aday olmaz,
// kapandı dediğin kayıt önerilmez. Gün, ay ve rastgele sayı dışarıdan verilir; hiçbir seçim saklanmaz.
import { PRIORITIES, type AtlasFiles, type AtlasSource } from '../data/atlas/types.ts';
import { entryKey, isVisited, type Journal } from './journal/model';
import { fnv1a } from './prefs/prefs';
import { allHits, compareHits, type RecordHit } from './search';
import { matchesMonth } from './searchFilters';

// Yer ya da lezzet; mekân ve "Ne alınır" aday olmaz.
export type DiscoverRecord = Exclude<RecordHit, { type: 'mekan' }>;

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function buildCandidates(atlas: AtlasFiles): readonly DiscoverRecord[] {
  return Object.values(atlas)
    .sort((a, b) => a.province - b.province)
    .flatMap(({ province: plate, places, foods }): DiscoverRecord[] => [
      ...[...places].sort(byId).map((record) => ({ type: 'yer' as const, plate, record })),
      ...[...foods].sort(byId).map((record) => ({ type: 'lezzet' as const, plate, record })),
    ])
    .filter(({ record }) => record.status === undefined);
}

// Atlas değişmez; adaylar her çizimde yeniden kurulmasın.
const cache = new WeakMap<AtlasFiles, readonly DiscoverRecord[]>();

// Durumu yazılmamış yer ve lezzetler; plaka, tür (yer, lezzet) ve kimlik sırasıyla.
export function discoverCandidates(atlas: AtlasFiles): readonly DiscoverRecord[] {
  let candidates = cache.get(atlas);
  if (!candidates) {
    candidates = Object.freeze(buildCandidates(atlas));
    cache.set(atlas, candidates);
  }
  return candidates;
}

// Defterin kapandı listesi; kaydın orada olup olmadığını söyler.
type Closed = NonNullable<Journal['closed']>;

function isOpenIn(closed: Closed | undefined): (candidate: DiscoverRecord) => boolean {
  const keys = new Set(closed);
  return ({ type, record }) => !keys.has(entryKey(type, record.id));
}

// today: YYYY-AA-GG (todayIso). Aynı gün ve aynı atlasla hep aynı kayıt; aday yoksa undefined. Günün kaydına kapandı denmişse
// sıradaki aday gelir: aday listesi kısalmadığı için öteki günlerin kaydı değişmez.
export function recordOfTheDay(today: string, atlas: AtlasFiles, closed?: Closed): DiscoverRecord | undefined {
  const candidates = discoverCandidates(atlas);
  const first = Number.parseInt(fnv1a(today), 16) % candidates.length;
  return [...candidates.slice(first), ...candidates.slice(0, first)].find(isOpenIn(closed));
}

function priorityRank({ record: { priority } }: DiscoverRecord): number {
  return priority === undefined ? PRIORITIES.length : PRIORITIES.indexOf(priority);
}

// Verilen ayda (1–12) gidilecek yerler ve mevsimi gelen lezzetler; önceliğe, sonra ada göre.
export function recordsOfMonth(month: number, atlas: AtlasFiles, closed?: Closed): DiscoverRecord[] {
  return discoverCandidates(atlas)
    .filter((candidate) => matchesMonth(candidate, month))
    .filter(isOpenIn(closed))
    .sort((a, b) => priorityRank(a) - priorityRank(b) || compareHits(a, b));
}

// "Tümünü gör (N)"deki N: Ara'nın "Bu ay" süzgecinin listeleyeceği kayıtlar. Süzgeç kapalı kaydı etiketiyle listeler; bu
// yüzden önerilmeyenler (durumu yazılı olanlar, kapandı dediklerin) de sayılır.
export function countOfMonth(month: number, source: AtlasSource): number {
  return allHits(source).filter((hit) => matchesMonth(hit, month)).length;
}

// Ziyareti olmayan adaylardan (istek listesindekiler dahil) biri. random: [0, 1); aday kalmadıysa undefined.
export function randomUnvisited(
  journal: Journal,
  random: number,
  atlas: AtlasFiles,
): DiscoverRecord | undefined {
  const isOpen = isOpenIn(journal.closed);
  const unvisited = discoverCandidates(atlas).filter((candidate) => !isVisited(journal, candidate.type, candidate.record.id) && isOpen(candidate));
  return unvisited[Math.floor(random * unvisited.length)];
}
