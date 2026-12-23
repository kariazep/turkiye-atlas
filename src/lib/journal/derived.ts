// Defterden türetilen bilgiler (saf): il ilerlemesi, genel sayaçlar, haritada boyanan iller, Defterim listeleri,
// mekânda tadılanlar ve “kiminle” önerileri.
// İşaretli kayıt, en az bir ziyareti olandır; yalnızca istekli olan işaretli sayılmaz, wishes'ta ayrı sayılır.
// Atlasta bulunmayan kayıtlar (ve “Ne alınır” kayıtları) dosyada aynen kalır; burada sayılmaz ve listelenmez.
import { atlasByPlate } from '../../data/atlas/index.ts';
import type { AtlasFile, AtlasFood, AtlasPlace, AtlasVenue } from '../../data/atlas/types.ts';
import type { ProvinceProgress } from '../progress';
import type { RecordType } from '../route';
import { compareTr } from '../turkish';
import { newestFirst } from './dates';
import {
  getEntry,
  isVisited,
  isWished,
  lastRating,
  latestVisit,
  parseEntryKey,
  sortedVisits,
  visitCount,
  type Journal,
  type Rating,
  type Visit,
} from './model';

export type AtlasSource = Readonly<Record<number, AtlasFile>>;

export interface JournalCounters {
  places: number;
  foods: number;
  venues: number;
  // En az bir işaretli kaydı (atlasta bulunan) olan il sayısı.
  provinces: number;
  // İstek listesindeki kayıtlar (atlasta bulunan).
  wishes: number;
}

type IndexedRecord =
  | { type: 'yer'; plate: number; record: AtlasPlace }
  | { type: 'lezzet'; plate: number; record: AtlasFood }
  | { type: 'mekan'; plate: number; record: AtlasVenue };

// Gidilen kayıt. latest: en yeni ziyaret; count: ziyaret sayısı; rating: puanı olan en yeni ziyaretin puanı.
export type JournalEntry = IndexedRecord & { key: string; latest: Visit; count: number; rating: Rating | undefined };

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

function recordIndex(source: AtlasSource): Map<string, IndexedRecord> {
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

// Bir ilin ilerlemesi: o ilin atlasında bulunan işaretli kayıtlar ve istek sayısı.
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

// Defterdeki kayıtlardan atlasta bulunanlar, türü ve iliyle birlikte (sırasız).
// Dizinde yalnızca yer, lezzet ve mekân anahtarları vardır; “Ne alınır” kayıtları burada elenir.
function resolveRecords(journal: Journal, source: AtlasSource): (IndexedRecord & { key: string })[] {
  const index = recordIndex(source);
  return Object.keys(journal.entries).flatMap((key) => {
    const found = index.get(key);
    return found ? [{ key, ...found }] : [];
  });
}

function resolveVisited(journal: Journal, source: AtlasSource): JournalEntry[] {
  return resolveRecords(journal, source).flatMap((found) => {
    const { type, record } = found;
    const latest = latestVisit(journal, type, record.id);
    return latest
      ? [{ ...found, latest, count: visitCount(journal, type, record.id), rating: lastRating(journal, type, record.id) }]
      : [];
  });
}

function resolveWished(journal: Journal, source: AtlasSource): WishEntry[] {
  return resolveRecords(journal, source).flatMap((found) => {
    const wish = getEntry(journal, found.type, found.record.id)?.wish;
    return wish === undefined ? [] : [{ ...found, wish }];
  });
}

// Liste sırası: en yeni tarih önce, tarihi bilinmeyenler sonda; aynı günde ve tarihsizler arasında ada göre Türkçe sıra.
function byDateThenName<T extends { key: string; record: { name: string } }>(dateOf: (entry: T) => string | undefined) {
  return (a: T, b: T): number => {
    const byDate = newestFirst(dateOf(a), dateOf(b));
    if (byDate !== 0) {
      return byDate;
    }
    const byName = compareTr(a.record.name, b.record.name);
    return byName !== 0 ? byName : a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  };
}

// Haritada boyanan iller: atlasta bulunan en az bir işaretli kaydı olan illerin plakaları.
export function visitedProvincePlates(journal: Journal, source: AtlasSource = atlasByPlate): Set<number> {
  return new Set(resolveVisited(journal, source).map((entry) => entry.plate));
}

export function journalCounters(journal: Journal, source: AtlasSource = atlasByPlate): JournalCounters {
  const counters: JournalCounters = { places: 0, foods: 0, venues: 0, provinces: 0, wishes: 0 };
  const plates = new Set<number>();
  for (const entry of resolveVisited(journal, source)) {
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

// Gidilen kayıtlar, en yeni ziyarete göre.
export function journalEntries(journal: Journal, source: AtlasSource = atlasByPlate): JournalEntry[] {
  return resolveVisited(journal, source).sort(byDateThenName((entry) => entry.latest.date));
}

// İstekli kayıtlar, isteğin eklendiği güne göre.
export function wishEntries(journal: Journal, source: AtlasSource = atlasByPlate): WishEntry[] {
  return resolveWished(journal, source).sort(byDateThenName((entry) => entry.wish));
}

// Ziyaretinde bu mekân seçilmiş lezzetler, en yeni tarihe göre.
export function venueTastings(journal: Journal, venueId: string, source: AtlasSource = atlasByPlate): VenueTasting[] {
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
