// Ara'nın çekirdeği: adda, ilçede, kayıt metninde ve kaynak adında arama ile sıralama. Saf işlevlerdir; yalnızca
// telefondaki atlası ve defteri okur. Ay ve konum dışarıdan verilir.
import { PRIORITIES } from '../data/atlas/types.ts';
import { provinces as allProvinces, type Province } from '../data/provinces';
import { distanceKm, type Coordinates } from './distance';
import { excerptAround } from './excerpt';
import type { Journal } from './journal/model';
import {
  allHits,
  compareHits,
  foldTr,
  matchesName,
  queryWords,
  type AtlasSource,
  type ProvinceFilter,
  type RecordHit,
} from './search';
import { isOnlyProvinceFiltered, matchesFilters, type AtlasFilters } from './searchFilters';
import { compareTr } from './turkish';

// Metin ve kaynak yalnızca en az bu uzunluktaki sözcükle aranır ("et" yazınca metninde "etmek" geçenler gelmesin).
export const MIN_TEXT_WORD_LENGTH = 3;

// Eşleşme basamağı (1 ad, 2 ilçe, 3 metin, 4 kaynak) ve ek satırın ham bilgisi.
export type RecordMatch =
  | { readonly tier: 1 }
  | { readonly tier: 2; readonly district: string }
  | { readonly tier: 3; readonly excerpt: string }
  | { readonly tier: 4; readonly source: string };

export type MatchTier = RecordMatch['tier'];

export interface SearchResult {
  readonly hit: RecordHit;
  // Sorgu boşken null.
  readonly match: RecordMatch | null;
}

// Katlanmış alanlarıyla kayıt.
interface IndexedRecord {
  readonly hit: RecordHit;
  readonly name: string;
  readonly district: string;
  readonly texts: readonly string[];
  readonly sources: readonly string[];
}

// Aranan metin alanları, parçanın alındığı sırayla.
function textFields({ type, record }: RecordHit): string[] {
  const fields =
    type === 'yer'
      ? [record.hook, record.why]
      : type === 'lezzet'
        ? [
            record.hook,
            record.description,
            record.ingredients?.join(', '),
            record.origin,
            record.whenEaten,
            record.howEaten,
            record.variants,
            record.howToFind,
          ]
        : [record.hook, record.why, record.address];
  return fields.filter((field) => field !== undefined);
}

// Lezzette ilçe yoktur, kendi yerinde yazılmamış olabilir.
const districtOf = (hit: RecordHit): string => (hit.type === 'lezzet' ? '' : (hit.record.district ?? ''));

type FoldedFields = Omit<IndexedRecord, 'hit'>;

// Kayıt nesnesi başına katlanmış alanlar. Kendi yer ya da kapandı notu değişince kaynak yenilenir ama yalnızca değişen
// kayıt yeni nesnedir (merged.ts); ötekiler yeniden katlanmaz.
const foldedRecords = new WeakMap<RecordHit['record'], FoldedFields>();

function buildIndex(source: AtlasSource): IndexedRecord[] {
  // Aynı kaynak adı yüzlerce kayıtta geçer; bir kez katlanır.
  const foldedSources = new Map<string, string>();
  const foldSource = (name: string): string => {
    const folded = foldedSources.get(name) ?? foldTr(name);
    foldedSources.set(name, folded);
    return folded;
  };
  const foldRecord = (hit: RecordHit): FoldedFields => {
    let folded = foldedRecords.get(hit.record);
    if (folded === undefined) {
      folded = {
        name: foldTr(hit.record.name),
        district: foldTr(districtOf(hit)),
        texts: textFields(hit).map(foldTr),
        sources: (hit.record.sources ?? []).map(foldSource),
      };
      foldedRecords.set(hit.record, folded);
    }
    return folded;
  };
  return allHits(source)
    .sort(compareHits)
    .map((hit) => ({ hit, ...foldRecord(hit) }));
}

// Dizin kaynağın ilk aramasında bir kez hazırlanır; kaynak yalnızca kendi yer ya da kapandı notu değişince yenilenir.
const indexes = new WeakMap<AtlasSource, readonly IndexedRecord[]>();

function indexOf(source: AtlasSource): readonly IndexedRecord[] {
  let index = indexes.get(source);
  if (index === undefined) {
    index = buildIndex(source);
    indexes.set(source, index);
  }
  return index;
}

// Sözcüğün geçtiği en güçlü basamak; hiçbirinde geçmiyorsa undefined.
function wordTier(entry: IndexedRecord, word: string): MatchTier | undefined {
  if (entry.name.includes(word)) {
    return 1;
  }
  if (entry.district.includes(word)) {
    return 2;
  }
  if (word.length < MIN_TEXT_WORD_LENGTH) {
    return undefined;
  }
  if (entry.texts.some((text) => text.includes(word))) {
    return 3;
  }
  return entry.sources.some((name) => name.includes(word)) ? 4 : undefined;
}

// Kaydın basamağı sözcüklerinin en zayıfınınkidir. Ek satır, o basamağı belirleyen ilk sözcükten alınır.
function matchRecord(entry: IndexedRecord, words: readonly string[]): RecordMatch | undefined {
  let tier: MatchTier = 1;
  let weakest = words[0];
  for (const word of words) {
    const current = wordTier(entry, word);
    if (current === undefined) {
      return undefined;
    }
    if (current > tier) {
      tier = current;
      weakest = word;
    }
  }
  const { hit } = entry;
  switch (tier) {
    case 1:
      return { tier };
    case 2:
      return { tier, district: districtOf(hit) };
    case 3: {
      const field = entry.texts.findIndex((text) => text.includes(weakest));
      return { tier, excerpt: excerptAround(textFields(hit)[field], entry.texts[field].indexOf(weakest)) };
    }
    case 4:
      return { tier, source: (hit.record.sources ?? [])[entry.sources.findIndex((name) => name.includes(weakest))] };
  }
}

// Kayıt sonuçları, ada göre (sıralama: sortResults). month: 1–12.
export function searchAtlas(
  query: string,
  filters: AtlasFilters,
  journal: Journal,
  month: number,
  source: AtlasSource,
): SearchResult[] {
  const words = queryWords(query);
  const results: SearchResult[] = [];
  for (const entry of indexOf(source)) {
    if (!matchesFilters(entry.hit, filters, journal, month)) {
      continue;
    }
    if (words.length === 0) {
      results.push({ hit: entry.hit, match: null });
      continue;
    }
    const match = matchRecord(entry, words);
    if (match !== undefined) {
      results.push({ hit: entry.hit, match });
    }
  }
  return results;
}

// İl sonuçları: 81 il yalnızca adıyla aranır. Yalnızca sorgu doluyken ve il dışındaki bütün süzgeçler
// varsayılanken döner; il süzgeci seçiliyse yalnızca o il.
export function searchProvinceNames(
  query: string,
  filters: AtlasFilters,
  provinceList: readonly Province[] = allProvinces,
): Province[] {
  const words = queryWords(query);
  if (words.length === 0 || !isOnlyProvinceFiltered(filters)) {
    return [];
  }
  return provinceList
    .filter((province) => filters.province === 'all' || province.plate === filters.province)
    .filter((province) => matchesName(province.name, words))
    .sort((a, b) => compareTr(a.name, b.name) || a.plate - b.plate);
}

// Sıralama seçenekleri, listedeki sırasıyla; ilki açılıştakidir.
export const SEARCH_SORTS = ['relevance', 'name', 'distance', 'province', 'priority'] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

export const DEFAULT_SEARCH_SORT: SearchSort = 'relevance';

export interface SortContext {
  readonly hasLocation: boolean;
  readonly province: ProvinceFilter;
  // Kapsam verisinden (filterScope).
  readonly hasPriority: boolean;
}

export function availableSorts({ hasLocation, province, hasPriority }: SortContext): SearchSort[] {
  return SEARCH_SORTS.filter((sort) => {
    switch (sort) {
      case 'distance':
        return hasLocation;
      case 'province':
        return province === 'all';
      case 'priority':
        return province !== 'all' && hasPriority;
      default:
        return true;
    }
  });
}

// Seçim koşulunu yitirdiyse "İlgiye göre"; seçimin kendisi değişmez, koşul geri gelince yine geçerlidir.
export function effectiveSort(choice: SearchSort, context: SortContext): SearchSort {
  return availableSorts(context).includes(choice) ? choice : DEFAULT_SEARCH_SORT;
}

function distanceOf({ hit }: SearchResult, origin: Coordinates | null): number {
  if (origin === null || hit.type === 'lezzet') {
    return Infinity;
  }
  const { lat, lon } = hit.record;
  return lat === null || lon === null ? Infinity : distanceKm(origin, { lat, lon });
}

function priorityOf({ hit }: SearchResult): number {
  const { priority } = hit.record;
  return priority === undefined ? PRIORITIES.length : PRIORITIES.indexOf(priority);
}

// Yeni dizi döner; eşitlikte ada göre. origin yalnızca "distance" için gerekir; koordinatsız kayıtlar sondadır.
export function sortResults(
  results: readonly SearchResult[],
  sort: SearchSort,
  origin: Coordinates | null,
  provinceList: readonly Province[] = allProvinces,
): SearchResult[] {
  const byName = (a: SearchResult, b: SearchResult) => compareHits(a.hit, b.hit);
  const byRank = (rankOf: (result: SearchResult) => number): SearchResult[] => {
    const ranks = new Map(results.map((result) => [result, rankOf(result)]));
    const rank = (result: SearchResult) => ranks.get(result) ?? Infinity;
    return [...results].sort((a, b) => (rank(a) === rank(b) ? byName(a, b) : rank(a) - rank(b)));
  };
  switch (sort) {
    case 'relevance':
      return byRank((result) => result.match?.tier ?? 1);
    case 'name':
      return [...results].sort(byName);
    case 'distance':
      return byRank((result) => distanceOf(result, origin));
    case 'province': {
      const order = new Map(
        [...provinceList].sort((a, b) => compareTr(a.name, b.name)).map((province, index) => [province.plate, index]),
      );
      return byRank((result) => order.get(result.hit.plate) ?? Infinity);
    }
    case 'priority':
      return byRank(priorityOf);
  }
}
