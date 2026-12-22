// Defterden türetilen bilgiler (saf): il ilerlemesi, genel sayaçlar, haritada boyanan iller, Defterim listesi.
// İşaretli kayıt, en az bir ziyareti olandır; yalnızca istekli olan sayılmaz.
// Atlasta bulunmayan kayıtlar (ve “Ne alınır” kayıtları) dosyada aynen kalır; burada sayılmaz ve listelenmez.
import { atlasByPlate } from '../../data/atlas/index.ts';
import type { AtlasFile, AtlasFood, AtlasPlace, AtlasVenue } from '../../data/atlas/types.ts';
import type { ProvinceProgress } from '../progress';
import type { RecordType } from '../route';
import { compareTr } from '../turkish';
import { isVisited, latestVisit, type Journal, type Visit } from './model';

export type AtlasSource = Readonly<Record<number, AtlasFile>>;

// latest: kaydın en yeni ziyareti.
export type JournalEntry =
  | { key: string; type: 'yer'; plate: number; record: AtlasPlace; latest: Visit }
  | { key: string; type: 'lezzet'; plate: number; record: AtlasFood; latest: Visit }
  | { key: string; type: 'mekan'; plate: number; record: AtlasVenue; latest: Visit };

export interface JournalCounters {
  places: number;
  foods: number;
  venues: number;
  // En az bir işaretli kaydı (atlasta bulunan) olan il sayısı.
  provinces: number;
}

type IndexedRecord =
  | { type: 'yer'; plate: number; record: AtlasPlace }
  | { type: 'lezzet'; plate: number; record: AtlasFood }
  | { type: 'mekan'; plate: number; record: AtlasVenue };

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

// Bir ilin ilerlemesi: o ilin atlasında bulunan işaretli kayıtlar.
export function provinceProgress(journal: Journal, atlas: AtlasFile): ProvinceProgress {
  return {
    visitedPlaces: countMarked(journal, 'yer', atlas.places),
    tastedFoods: countMarked(journal, 'lezzet', atlas.foods),
    visitedVenues: countMarked(journal, 'mekan', atlas.venues),
  };
}

// Atlasta bulunan işaretli kayıtlar, türü ve iliyle birlikte (sırasız).
function resolveVisited(journal: Journal, source: AtlasSource): JournalEntry[] {
  const index = recordIndex(source);
  const entries: JournalEntry[] = [];
  for (const key of Object.keys(journal.entries)) {
    // Dizinde yalnızca yer, lezzet ve mekân anahtarları vardır.
    const found = index.get(key);
    const latest = found && latestVisit(journal, found.type, found.record.id);
    if (latest) {
      entries.push({ key, ...found, latest } as JournalEntry);
    }
  }
  return entries;
}

// Haritada boyanan iller: atlasta bulunan en az bir işaretli kaydı olan illerin plakaları.
export function visitedProvincePlates(journal: Journal, source: AtlasSource = atlasByPlate): Set<number> {
  return new Set(resolveVisited(journal, source).map((entry) => entry.plate));
}

export function journalCounters(journal: Journal, source: AtlasSource = atlasByPlate): JournalCounters {
  const counters: JournalCounters = { places: 0, foods: 0, venues: 0, provinces: 0 };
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
  return counters;
}

// Defterim listesi: en yeni tarih önce, aynı günde ada göre Türkçe sıra.
export function journalEntries(journal: Journal, source: AtlasSource = atlasByPlate): JournalEntry[] {
  return resolveVisited(journal, source).sort((a, b) => {
    if (a.latest.date !== b.latest.date) {
      return a.latest.date < b.latest.date ? 1 : -1;
    }
    const byName = compareTr(a.record.name, b.record.name);
    return byName !== 0 ? byName : a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });
}
