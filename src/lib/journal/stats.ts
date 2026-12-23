// İstatistik ekranının toplamları (saf): bölgeler, türler, en çok kaydın olduğu iller, tarihi bilinmeyenler. Yıl
// satırları years.ts'tedir. Tür oranları yalnızca atlasın kayıtlarını, ötekiler kendi eklediğin yerleri de sayar.
import type { AtlasFiles, FoodCategory, PlaceKind } from '../../data/atlas/types.ts';
import { provinces, type Region } from '../../data/provinces.ts';
import { strings } from '../../strings';
import { compareTr } from '../turkish';
import { visitedRecords, type AtlasSource } from './derived';
import type { Journal } from './model';
import { compareProvinces } from './years';

// count: gidilen; total: atlastaki (bölgede: bölgenin il sayısı).
export interface Share<K extends string> {
  readonly key: K;
  readonly count: number;
  readonly total: number;
}

export interface TypeCounts {
  readonly places: number;
  readonly foods: number;
  readonly venues: number;
}

export interface JournalStats {
  // Gidilen bütün kayıtlar (yer, lezzet, mekân) ve en az bir kaydı olan iller.
  readonly records: number;
  readonly provinces: number;
  // En az bir tarihsiz ziyareti olan kayıtlar.
  readonly undated: TypeCounts;
  // Yedi bölgenin hepsi; gidilen il / bölgenin ili.
  readonly regions: readonly Share<Region>[];
  // Yalnızca atlasta kaydı olan türler; gidilen / atlastaki.
  readonly placeKinds: readonly Share<PlaceKind>[];
  readonly foodCategories: readonly Share<FoodCategory>[];
  // En çok 5 il: kayıt sayısına, sonra ada göre.
  readonly topProvinces: readonly { readonly plate: number; readonly count: number }[];
}

const MAX_TOP_PROVINCES = 5;

// Değer başına kaç kez geçtiği.
function tally<K>(values: Iterable<K>): Map<K, number> {
  const counts = new Map<K, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

// Sayıya göre çoktan aza; eşitlikte orana, sonra ada göre.
function sortShares<K extends string>(shares: Share<K>[], nameOf: (key: K) => string): Share<K>[] {
  return shares.sort(
    // Sayılar eşitken oranı büyük olan, toplamı küçük olandır.
    (a, b) => b.count - a.count || (a.count > 0 ? a.total - b.total : 0) || compareTr(nameOf(a.key), nameOf(b.key)),
  );
}

function shares<K extends string>(counts: ReadonlyMap<K, number>, totals: ReadonlyMap<K, number>, nameOf: (key: K) => string) {
  return sortShares(
    [...counts].map(([key, count]) => ({ key, count, total: totals.get(key) ?? 0 })),
    nameOf,
  );
}

interface KindTotals {
  placeKinds: ReadonlyMap<PlaceKind, number>;
  foodCategories: ReadonlyMap<FoodCategory, number>;
}

// Atlas değişmez; tür toplamları kaynak başına bir kez sayılır.
const totalsCache = new WeakMap<AtlasFiles, KindTotals>();

function kindTotals(atlas: AtlasFiles): KindTotals {
  let totals = totalsCache.get(atlas);
  if (!totals) {
    const files = Object.values(atlas);
    totals = {
      placeKinds: tally(files.flatMap(({ places }) => places.map(({ kind }) => kind))),
      foodCategories: tally(files.flatMap(({ foods }) => foods.map(({ category }) => category))),
    };
    totalsCache.set(atlas, totals);
  }
  return totals;
}

const regionTotals = tally(provinces.map(({ region }) => region));

// source: sayılan bütün kayıtlar (birleşik dizin); atlas: tür oranlarının pay ve paydası.
export function journalStats(journal: Journal, source: AtlasSource, atlas: AtlasFiles): JournalStats {
  const visited = visitedRecords(journal, source);
  const undated = tally(visited.flatMap(({ undated, type }) => (undated ? [type] : [])));
  const provinceCounts = tally(visited.map(({ plate }) => plate));
  const regionCounts = tally(provinces.flatMap(({ plate, region }) => (provinceCounts.has(plate) ? [region] : [])));
  const { placeKinds, foodCategories } = kindTotals(atlas);
  const inAtlas = visitedRecords(journal, atlas);
  return {
    records: visited.length,
    provinces: provinceCounts.size,
    undated: { places: undated.get('yer') ?? 0, foods: undated.get('lezzet') ?? 0, venues: undated.get('mekan') ?? 0 },
    regions: sortShares(
      [...regionTotals].map(([key, total]) => ({ key, count: regionCounts.get(key) ?? 0, total })),
      (region) => region,
    ),
    placeKinds: shares(
      tally(inAtlas.flatMap((entry) => (entry.type === 'yer' ? [entry.record.kind] : []))),
      placeKinds,
      (kind) => strings.placeKinds[kind],
    ),
    foodCategories: shares(
      tally(inAtlas.flatMap((entry) => (entry.type === 'lezzet' ? [entry.record.category] : []))),
      foodCategories,
      (category) => strings.foodCategories[category],
    ),
    topProvinces: [...provinceCounts]
      .map(([plate, count]) => ({ plate, count }))
      .sort((a, b) => b.count - a.count || compareProvinces(a.plate, b.plate))
      .slice(0, MAX_TOP_PROVINCES),
  };
}
