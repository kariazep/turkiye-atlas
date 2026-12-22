// Ara'nın süzgeçleri: değerler, kapsam verisi, görünürlük ve süzgeç değişikliği. Hepsi saf işlevdir.
// Ay (1–12) dışarıdan verilir. Bir süzgeç, baktığı bilgi yazılmamış kaydı listelemez.
import { atlasByPlate } from '../data/atlas/index.ts';
import {
  FOOD_CATEGORIES,
  PLACE_KINDS,
  type AtlasFood,
  type AtlasPlace,
  type FoodCategory,
  type PlaceKind,
  type RegistrationType,
} from '../data/atlas/types.ts';
import { isVisited, isWished, type Journal } from './journal/model';
import type { AtlasSource, KindFilter, ProvinceFilter, RecordHit, StatusFilter } from './search';
import { compareTr } from './turkish';

// Tescil süzgeci: hepsi, coğrafi işaretli (türü ne olursa olsun), üç tescil türü, tescilsiz.
export type RegistrationFilter = 'all' | 'registered' | RegistrationType | 'unregistered';

// Mevsim ve pratik bilgi: ayrı ayrı açılıp kapanan beş süzgeç, ekrandaki sırasıyla.
export const PRACTICAL_FILTERS = ['thisMonth', 'free', 'museumCard', 'kids', 'accessible'] as const;
export type PracticalFilter = (typeof PRACTICAL_FILTERS)[number];

export interface AtlasFilters extends Readonly<Record<PracticalFilter, boolean>> {
  readonly province: ProvinceFilter;
  // 'all' ya da kayıtta yazıldığı gibi ilçe.
  readonly district: string;
  readonly kind: KindFilter;
  readonly placeKind: 'all' | PlaceKind;
  readonly foodCategory: 'all' | FoodCategory;
  readonly status: StatusFilter;
  readonly registration: RegistrationFilter;
}

export const DEFAULT_ATLAS_FILTERS: AtlasFilters = Object.freeze({
  province: 'all',
  district: 'all',
  kind: 'all',
  placeKind: 'all',
  foodCategory: 'all',
  status: 'all',
  registration: 'all',
  thisMonth: false,
  free: false,
  museumCard: false,
  kids: false,
  accessible: false,
});

const FILTER_KEYS = Object.keys(DEFAULT_ATLAS_FILTERS) as (keyof AtlasFilters)[];

export function sameFilters(a: AtlasFilters, b: AtlasFilters): boolean {
  return FILTER_KEYS.every((key) => a[key] === b[key]);
}

export function isDefaultAtlasFilters(filters: AtlasFilters): boolean {
  return sameFilters(filters, DEFAULT_ATLAS_FILTERS);
}

// "2026-12-22" → 12.
export function monthOf(isoDate: string): number {
  return Number(isoDate.slice(5, 7));
}

// İl dışındaki bütün süzgeçler varsayılan mı (il sonuçlarının koşulu).
export function isOnlyProvinceFiltered(filters: AtlasFilters): boolean {
  return isDefaultAtlasFilters({ ...filters, province: 'all' });
}

// "Bu ay": yerde en iyi aylar, lezzette mevsim verilen ayı (1–12) içeriyor mu.
export function matchesMonth({ type, record }: RecordHit, month: number): boolean {
  const months = type === 'yer' ? record.bestMonths : type === 'lezzet' ? record.months : undefined;
  return months?.includes(month) ?? false;
}

const PRACTICAL_MATCHERS: Readonly<Record<PracticalFilter, (hit: RecordHit, month: number) => boolean>> = {
  thisMonth: matchesMonth,
  free: ({ type, record }) => type === 'yer' && record.fee === 'ucretsiz',
  museumCard: ({ type, record }) => type === 'yer' && record.museumCard === true,
  kids: ({ type, record }) => type === 'yer' && record.kids === 'uygun',
  accessible: ({ type, record }) => type === 'yer' && record.access === 'uygun',
};

function matchesStatus(journal: Journal, { type, record }: RecordHit, status: StatusFilter): boolean {
  switch (status) {
    case 'all':
      return true;
    case 'marked':
      return isVisited(journal, type, record.id);
    case 'unmarked':
      return !isVisited(journal, type, record.id);
    case 'wished':
      return isWished(journal, type, record.id);
  }
}

function matchesRegistration(hit: RecordHit, registration: RegistrationFilter): boolean {
  if (registration === 'all') {
    return true;
  }
  if (hit.type !== 'lezzet') {
    return false;
  }
  switch (registration) {
    case 'registered':
      return hit.record.registered;
    case 'unregistered':
      return !hit.record.registered;
    default:
      return hit.record.registrationType === registration;
  }
}

// Kayıt süzgeçlerin hepsine birden uyuyor mu.
export function matchesFilters(hit: RecordHit, filters: AtlasFilters, journal: Journal, month: number): boolean {
  return (
    (filters.province === 'all' || hit.plate === filters.province) &&
    (filters.district === 'all' || (hit.type !== 'lezzet' && hit.record.district === filters.district)) &&
    (filters.kind === 'all' || hit.type === filters.kind) &&
    (filters.placeKind === 'all' || (hit.type === 'yer' && hit.record.kind === filters.placeKind)) &&
    (filters.foodCategory === 'all' || (hit.type === 'lezzet' && hit.record.category === filters.foodCategory)) &&
    matchesRegistration(hit, filters.registration) &&
    PRACTICAL_FILTERS.every((filter) => !filters[filter] || PRACTICAL_MATCHERS[filter](hit, month)) &&
    matchesStatus(journal, hit, filters.status)
  );
}

// Kapsam: seçili il, il seçili değilse bütün atlas. Arama metnine ve öteki süzgeçlere bakmaz.
export interface FilterScope {
  // İlin yer ve mekân ilçeleri, ada göre ve yinelemesiz; il seçili değilken boş.
  readonly districts: readonly string[];
  // Kapsamda bulunan türler, şemadaki sırayla (ekran ada göre dizer).
  readonly placeKinds: readonly PlaceKind[];
  readonly foodCategories: readonly FoodCategory[];
  // "Geleneksel ürün adı" tescilli lezzet var mı.
  readonly hasTraditional: boolean;
  // Eşleşen en az bir kaydı olan pratik süzgeçler.
  readonly practical: readonly PracticalFilter[];
  // Mevsim ve pratik bilgi alanlarından en az biri yazılı kayıt sayısı (nottaki N).
  readonly practicalCount: number;
  // Önceliği yazılı kayıt var mı ("Önerilen önce" sıralamasının koşulu).
  readonly hasPriority: boolean;
}

function hasPlaceInfo(place: AtlasPlace): boolean {
  return [place.bestMonths, place.fee, place.museumCard, place.kids, place.access].some((value) => value !== undefined);
}

function hasFoodInfo(food: AtlasFood): boolean {
  return food.months !== undefined;
}

export function filterScope(
  province: ProvinceFilter,
  month: number,
  source: AtlasSource = atlasByPlate,
): FilterScope {
  const files = Object.values(source).filter((atlas) => province === 'all' || atlas.province === province);
  const places = files.flatMap((atlas) => atlas.places);
  const foods = files.flatMap((atlas) => atlas.foods);
  const venues = files.flatMap((atlas) => atlas.venues);
  const kinds = new Set(places.map((place) => place.kind));
  const categories = new Set(foods.map((food) => food.category));
  const matchesAny = (filter: PracticalFilter) =>
    places.some((record) => PRACTICAL_MATCHERS[filter]({ type: 'yer', plate: 0, record }, month)) ||
    foods.some((record) => PRACTICAL_MATCHERS[filter]({ type: 'lezzet', plate: 0, record }, month));
  return {
    districts:
      province === 'all' ? [] : [...new Set([...places, ...venues].map((record) => record.district))].sort(compareTr),
    placeKinds: PLACE_KINDS.filter((kind) => kinds.has(kind)),
    foodCategories: FOOD_CATEGORIES.filter((category) => categories.has(category)),
    hasTraditional: foods.some((food) => food.registrationType === 'geleneksel'),
    practical: PRACTICAL_FILTERS.filter(matchesAny),
    practicalCount: places.filter(hasPlaceInfo).length + foods.filter(hasFoodInfo).length,
    hasPriority: [...places, ...foods, ...venues].some((record) => record.priority !== undefined),
  };
}

// Koşullu grupların çizilecek seçenekleri ("Hepsi" ve "Tüm ilçeler" dışında); boş dizi: grup çizilmez.
// İl, tür ve durum her zaman çizilir, burada yer almaz.
export interface FilterVisibility {
  readonly districts: readonly string[];
  readonly placeKinds: readonly PlaceKind[];
  readonly foodCategories: readonly FoodCategory[];
  readonly registrations: readonly Exclude<RegistrationFilter, 'all'>[];
  readonly practical: readonly PracticalFilter[];
}

// scope, il süzgecindeki ilin kapsamıdır; il seçili değilken kapsamda ilçe yoktur.
export function filterVisibility(kind: KindFilter, scope: FilterScope): FilterVisibility {
  const places = kind === 'all' || kind === 'yer';
  const foods = kind === 'all' || kind === 'lezzet';
  return {
    districts: kind === 'lezzet' ? [] : scope.districts,
    placeKinds: kind === 'yer' ? scope.placeKinds : [],
    foodCategories: kind === 'lezzet' ? scope.foodCategories : [],
    registrations: foods
      ? ['registered', 'menşe', 'mahreç', ...(scope.hasTraditional ? (['geleneksel'] as const) : []), 'unregistered']
      : [],
    practical: scope.practical.filter((filter) => (filter === 'thisMonth' ? places || foods : places)),
  };
}

// Görünmeyen süzgeçleri varsayılana döndürür; değişen yoksa aynı nesne döner.
export function dropHiddenFilters(filters: AtlasFilters, scope: FilterScope): AtlasFilters {
  const visible = filterVisibility(filters.kind, scope);
  const keep = <T>(value: T | 'all', options: readonly T[]): T | 'all' =>
    value !== 'all' && options.includes(value) ? value : 'all';
  const shown = (filter: PracticalFilter) => filters[filter] && visible.practical.includes(filter);
  const next: AtlasFilters = {
    ...filters,
    district: keep(filters.district, visible.districts),
    placeKind: keep(filters.placeKind, visible.placeKinds),
    foodCategory: keep(filters.foodCategory, visible.foodCategories),
    registration: keep(filters.registration, visible.registrations),
    thisMonth: shown('thisMonth'),
    free: shown('free'),
    museumCard: shown('museumCard'),
    kids: shown('kids'),
    accessible: shown('accessible'),
  };
  return sameFilters(next, filters) ? filters : next;
}

// Tek süzgeci değiştirir ve görünme koşulu bozulanları varsayılana döndürür. İl değişince ilçe her durumda
// sıfırlanır (aynı adlı ilçe yeni ilde olsa da). Değişen yoksa aynı nesne döner.
export function changeFilter<K extends keyof AtlasFilters>(
  filters: AtlasFilters,
  key: K,
  value: AtlasFilters[K],
  month: number,
  source: AtlasSource = atlasByPlate,
): AtlasFilters {
  let next = filters;
  if (filters[key] !== value) {
    next = { ...filters, [key]: value };
    if (key === 'province') {
      next = { ...next, district: DEFAULT_ATLAS_FILTERS.district };
    }
  }
  return dropHiddenFilters(next, filterScope(next.province, month, source));
}
