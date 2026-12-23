// Defterden türetilen bilgiler (saf): il ilerlemesi, genel sayaçlar, haritada boyanan iller, Defterim listeleri,
// mekânda tadılanlar ve “kiminle” önerileri.
// İşaretli kayıt, en az bir ziyareti olandır; yalnızca istekli olan işaretli sayılmaz, wishes'ta ayrı sayılır.
// source: kayıtların bilindiği yer. Ekranlar birleşik dizini verir (useAtlas: atlas ve kendi eklediğin yerler), yalnızca
// atlası sayan hesaplar atlası. Kaynakta bulunmayan kayıtlar (ve “Ne alınır” kayıtları) dosyada aynen kalır; burada
// sayılmaz ve listelenmez.
import type { AtlasFile, AtlasFood, AtlasSource, Place, Venue } from '../../data/atlas/types.ts';
import type { ProvinceProgress } from '../progress';
import type { RecordType } from '../route';
import { compareTr } from '../turkish';
import { newestFirst } from './dates';
import {
  getEntry,
  isVisited,
  isWished,
  parseEntryKey,
  sortedVisits,
  type Journal,
  type Rating,
  type Visit,
} from './model';

export type { AtlasSource };

export interface JournalCounters {
  places: number;
  foods: number;
  venues: number;
  // En az bir işaretli kaydı (kaynakta bulunan) olan il sayısı.
  provinces: number;
  // İstek listesindeki kayıtlar (kaynakta bulunan).
  wishes: number;
}

// Kaynaktaki yer, lezzet ya da mekân; türü ve iliyle.
export type IndexedRecord =
  | { type: 'yer'; plate: number; record: Place }
  | { type: 'lezzet'; plate: number; record: AtlasFood }
  | { type: 'mekan'; plate: number; record: Venue };

// Gidilen kayıt. latest: en yeni ziyaret; count: ziyaret sayısı; rating: puanı olan en yeni ziyaretin puanı.
export type JournalEntry = IndexedRecord & { key: string; latest: Visit; count: number; rating: Rating | undefined };

// Gidilen kaydın bütün ziyaretleriyle hâli; pasaport, istatistik ve yıl özeti bundan hesaplanır (stamps.ts, stats.ts,
// years.ts).
export type VisitedRecord = JournalEntry & {
  // Ekran sırasıyla: yeniden eskiye, tarihi bilinmeyenler sonda. Aynı günün, ayın ve yılın ziyaretleri yan yanadır.
  readonly visits: readonly Visit[];
  // Tarihi bilinen en eski ziyaretin günü; hepsi tarihsizse undefined.
  readonly earliest: string | undefined;
  // Kaydın ilk tarihi: tarihsiz ziyareti varsa undefined (bilinmiyor; her tarihten önce sayılır), yoksa earliest.
  readonly firstDate: string | undefined;
  // En az bir ziyaretinin tarihi bilinmiyor.
  readonly undated: boolean;
};

// İstekli kayıt. wish: isteğin eklendiği gün.
export type WishEntry = IndexedRecord & { key: string; wish: string };

// Bir mekânda tadılan lezzet. date: o mekândaki en yeni ziyaretin tarihi; hepsi tarihsizse undefined.
export interface VenueTasting {
  key: string;
  plate: number;
  record: AtlasFood;
  date: string | undefined;
}

// Atlas kaynağı başına bir kez kurulan "tür:kimlik" → kayıt dizini.
const indexCache = new WeakMap<AtlasSource, Map<string, IndexedRecord>>();

export function recordIndex(source: AtlasSource): Map<string, IndexedRecord> {
  const cached = indexCache.get(source);
  if (cached) {
    return cached;
  }
  const index = new Map<string, IndexedRecord>();
  for (const atlas of Object.values(source)) {
    const plate = atlas.province;
    for (const record of atlas.places) {
      index.set(`yer:${record.id}`, { type: 'yer', plate, record });
    }
    for (const record of atlas.foods) {
      index.set(`lezzet:${record.id}`, { type: 'lezzet', plate, record });
    }
    for (const record of atlas.venues) {
      index.set(`mekan:${record.id}`, { type: 'mekan', plate, record });
    }
  }
  indexCache.set(source, index);
  return index;
}

function countMarked(journal: Journal, type: RecordType, records: readonly { id: string }[]): number {
  return records.filter((record) => isVisited(journal, type, record.id)).length;
}

function countWished(journal: Journal, type: RecordType, records: readonly { id: string }[]): number {
  return records.filter((record) => isWished(journal, type, record.id)).length;
}

// Bir ilin ilerlemesi: o ilin atlasında bulunan işaretli kayıtlar ve istek sayısı. Paydası atlasın kayıt sayısı olduğu
// için kendi eklediğin yerler sayılmaz.
export function provinceProgress(journal: Journal, atlas: AtlasFile): ProvinceProgress {
  return {
    visitedPlaces: countMarked(journal, 'yer', atlas.places),
    tastedFoods: countMarked(journal, 'lezzet', atlas.foods),
    visitedVenues: countMarked(journal, 'mekan', atlas.venues),
    wishes:
      countWished(journal, 'yer', atlas.places) +
      countWished(journal, 'lezzet', atlas.foods) +
      countWished(journal, 'mekan', atlas.venues),
  };
}

// Defterdeki kayıtlardan kaynakta bulunanlar, türü ve iliyle birlikte (sırasız).
// Dizinde yalnızca yer, lezzet ve mekân anahtarları vardır; “Ne alınır” kayıtları burada elenir.
function resolveRecords(journal: Journal, source: AtlasSource): (IndexedRecord & { key: string })[] {
  const index = recordIndex(source);
  return Object.keys(journal.entries).flatMap((key) => {
    const found = index.get(key);
    return found ? [{ key, ...found }] : [];
  });
}

// Öğeleri anahtarına göre toplar; grupların ve içlerinin sırası verilen sıradır.
export function groupBy<T, K>(items: Iterable<T>, keyOf: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) {
      group.push(item);
    } else {
      groups.set(key, [item]);
    }
  }
  return groups;
}

function toVisited(found: IndexedRecord & { key: string }, visits: readonly Visit[]): VisitedRecord {
  // Yeniden eskiye giden sıranın son bilinen tarihi.
  const earliest = visits.reduce<string | undefined>((last, { date }) => date ?? last, undefined);
  const undated = visits[visits.length - 1].date === undefined;
  return {
    ...found,
    // latestVisit ve lastRating ile aynı kural (model.ts): ekran sırasının ilki, puanlıların ilki.
    latest: visits[0],
    count: visits.length,
    rating: visits.find(({ rating }) => rating !== undefined)?.rating,
    visits,
    earliest,
    firstDate: undated ? undefined : earliest,
    undated,
  };
}

// Kaydın ziyaretleriyle hâli; ziyareti yoksa boş dizi.
function visitedOf(journal: Journal, found: IndexedRecord & { key: string }): VisitedRecord[] {
  const visits = sortedVisits(journal, found.type, found.record.id).map(({ visit }) => visit);
  return visits.length > 0 ? [toVisited(found, visits)] : [];
}

// Defter değişmez bir nesnedir: ziyaretler defter ve atlas başına bir kez dolaşılır, bütün hesaplar bunu paylaşır.
const visitedCache = new WeakMap<Journal, WeakMap<AtlasSource, readonly VisitedRecord[]>>();

// Kaynakta bulunan gidilmiş kayıtlar (sırasız).
export function visitedRecords(journal: Journal, source: AtlasSource): readonly VisitedRecord[] {
  let bySource = visitedCache.get(journal);
  if (!bySource) {
    bySource = new WeakMap();
    visitedCache.set(journal, bySource);
  }
  let visited = bySource.get(source);
  if (!visited) {
    visited = Object.freeze(
      resolveRecords(journal, source).flatMap((found) => visitedOf(journal, found)),
    );
    bySource.set(source, visited);
  }
  return visited;
}

// Verilen anahtarlardan gidilmiş olanlar, verilen sırayla. Kısa bir liste için defterin bütün ziyaretlerini dolaşmaz.
export function visitedAmong(journal: Journal, keys: readonly string[], source: AtlasSource): VisitedRecord[] {
  const index = recordIndex(source);
  return keys.flatMap((key) => {
    const found = index.get(key);
    return found ? visitedOf(journal, { key, ...found }) : [];
  });
}

function resolveWished(journal: Journal, source: AtlasSource): WishEntry[] {
  return resolveRecords(journal, source).flatMap((found) => {
    const wish = getEntry(journal, found.type, found.record.id)?.wish;
    return wish === undefined ? [] : [{ ...found, wish }];
  });
}

// Ada göre Türkçe sıra; aynı adda kayıt anahtarı, böylece sıra defterdeki anahtar sırasına bağlı kalmaz.
export function compareRecords(a: { key: string; record: { name: string } }, b: { key: string; record: { name: string } }): number {
  return compareTr(a.record.name, b.record.name) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

// Liste sırası: en yeni tarih önce, tarihi bilinmeyenler sonda; aynı günde ve tarihsizler arasında ada göre Türkçe sıra.
function byDateThenName<T extends { key: string; record: { name: string } }>(dateOf: (entry: T) => string | undefined) {
  return (a: T, b: T): number => newestFirst(dateOf(a), dateOf(b)) || compareRecords(a, b);
}

// Haritada boyanan iller: kaynakta bulunan en az bir işaretli kaydı olan illerin plakaları.
export function visitedProvincePlates(journal: Journal, source: AtlasSource): Set<number> {
  return new Set(visitedRecords(journal, source).map((entry) => entry.plate));
}

export function journalCounters(journal: Journal, source: AtlasSource): JournalCounters {
  const counters: JournalCounters = { places: 0, foods: 0, venues: 0, provinces: 0, wishes: 0 };
  const plates = new Set<number>();
  for (const entry of visitedRecords(journal, source)) {
    plates.add(entry.plate);
    if (entry.type === 'yer') {
      counters.places += 1;
    } else if (entry.type === 'lezzet') {
      counters.foods += 1;
    } else {
      counters.venues += 1;
    }
  }
  counters.provinces = plates.size;
  counters.wishes = resolveWished(journal, source).length;
  return counters;
}

// Gittiklerim sırası: en yeni ziyarete göre.
export function sortEntries<T extends JournalEntry>(entries: readonly T[]): T[] {
  return [...entries].sort(byDateThenName((entry) => entry.latest.date));
}

// Gidilen kayıtlar, en yeni ziyarete göre.
export function journalEntries(journal: Journal, source: AtlasSource): JournalEntry[] {
  return sortEntries(visitedRecords(journal, source));
}

// İstekli kayıtlar, isteğin eklendiği güne göre.
export function wishEntries(journal: Journal, source: AtlasSource): WishEntry[] {
  return resolveWished(journal, source).sort(byDateThenName((entry) => entry.wish));
}

// Ziyaretinde bu mekân seçilmiş lezzetler, en yeni tarihe göre.
export function venueTastings(journal: Journal, venueId: string, source: AtlasSource): VenueTasting[] {
  const tastings = resolveRecords(journal, source).flatMap((found): VenueTasting[] => {
    if (found.type !== 'lezzet') {
      return [];
    }
    const { key, plate, record } = found;
    const here = sortedVisits(journal, 'lezzet', record.id).find(
      ({ visit: { where } }) => where !== undefined && 'venue' in where && where.venue === venueId,
    );
    return here ? [{ key, plate, record, date: here.visit.date }] : [];
  });
  return tastings.sort(byDateThenName((tasting) => tasting.date));
}

const MAX_WITH_SUGGESTIONS = 6;

// En son kullanılan farklı “kiminle” değerleri: ziyaret tarihine göre yeniden eskiye, tarihi bilinmeyenler sonda; aynı
// günde (ve tarihsizler arasında) kayıt anahtarının sırası, aynı kayıtta sonra eklenen önce.
export function withSuggestions(journal: Journal): string[] {
  const values = Object.keys(journal.entries)
    .sort()
    .flatMap((key) => {
      const parsed = parseEntryKey(key);
      return parsed && parsed.type !== 'alinir' ? sortedVisits(journal, parsed.type, parsed.id) : [];
    })
    // Sıralama kararlıdır: eşit tarihte yukarıdaki düzen korunur.
    .sort((a, b) => newestFirst(a.visit.date, b.visit.date))
    .flatMap(({ visit }) => visit.with ?? []);
  return [...new Set(values)].slice(0, MAX_WITH_SUGGESTIONS);
}
