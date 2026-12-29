// Ara'nın süzgeçleri: değerler, kapsam verisi, görünürlük ve süzgeç değişikliği. Hepsi saf işlevdir.
// Ay (1–12) dışarıdan verilir. Bir süzgeç, baktığı bilgi yazılmamış kaydı listelemez.
import {
  FOOD_CATEGORIES,
  PLACE_KINDS,
  type FoodCategory,
  type PlaceKind,
  type RegistrationType,
} from '../data/atlas/types.ts';
import { isVisited, isWished, type Journal } from './journal/model';
import { allHits, type AtlasSource, type KindFilter, type ProvinceFilter, type RecordHit, type StatusFilter } from './search';
import { compareTr } from './turkish';

// Tescil süzgeci: hepsi, coğrafi işaretli (türü ne olursa olsun), üç tescil türü, tescilsiz.
export type RegistrationOption = 'registered' | RegistrationType | 'unregistered';
export type RegistrationFilter = 'all' | RegistrationOption;
// Ekrandaki sırasıyla.
export const REGISTRATION_OPTIONS: readonly RegistrationOption[] = [
  'registered',
  'menşe',
  'mahreç',
  'geleneksel',
  'unregistered',
];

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
  // Kendi listenin kimliği; yoksa hepsi.
  readonly list?: string;
  readonly registration: RegistrationFilter;
}

export const DEFAULT_ATLAS_FILTERS: AtlasFilters = Object.freeze({
  province: 'all',
  district: 'all',
  kind: 'all',
  placeKind: 'all',
  foodCategory: 'all',
  status: 'all',
  list: undefined,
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
    matchesStatus(journal, hit, filters.status) &&
    (filters.list === undefined || journal.lists?.[filters.list]?.items?.includes(`${hit.type}:${hit.record.id}`) === true)
  );
}

// Bir tür seçiliyken çizilecek seçenekler ("Hepsi" ve "Tüm ilçeler" dışında); boş dizi: grup çizilmez. Her seçenek
// tek başına seçilince o ilde ve türde en az bir kayıt bulur. İl, tür ve durum her zaman çizilir, burada yer almaz.
export interface FilterVisibility {
  // Ada göre ve yinelemesiz; il seçili değilken boş.
  readonly districts: readonly string[];
  // Şemadaki sırayla (ekran ada göre dizer).
  readonly placeKinds: readonly PlaceKind[];
  readonly foodCategories: readonly FoodCategory[];
  readonly registrations: readonly RegistrationOption[];
  readonly practical: readonly PracticalFilter[];
  // Her süzgecin tek başına bulduğu kayıt sayısı (çipte yazar); sıfır olan süzgeç practical'da yer almaz.
  readonly practicalCounts: Readonly<Record<PracticalFilter, number>>;
  // Mevsim ve pratik bilgi alanlarından en az biri yazılı kayıt sayısı (nottaki N).
  readonly practicalCount: number;
}

// Kapsam: seçili il, il seçili değilse bütün atlas. Arama metnine, duruma ve öteki süzgeçlere bakmaz.
export interface FilterScope {
  // Tür süzgecinin her değeri için.
  readonly visible: Readonly<Record<KindFilter, FilterVisibility>>;
  // Önceliği yazılı kayıt var mı ("Önerilen önce" sıralamasının koşulu).
  readonly hasPriority: boolean;
}

function hasPracticalInfo({ type, record }: RecordHit): boolean {
  switch (type) {
    case 'yer':
      return [record.bestMonths, record.fee, record.museumCard, record.kids, record.access].some(
        (value) => value !== undefined,
      );
    case 'lezzet':
      return record.months !== undefined;
    case 'mekan':
      return false;
  }
}

export function filterScope(
  province: ProvinceFilter,
  month: number,
  source: AtlasSource,
): FilterScope {
  const hits = allHits(source).filter(({ plate }) => province === 'all' || plate === province);
  const visibleFor = (kind: KindFilter): FilterVisibility => {
    const listed = kind === 'all' ? hits : hits.filter(({ type }) => type === kind);
    const districts = new Set(listed.flatMap((hit) => (hit.type === 'lezzet' ? [] : (hit.record.district ?? []))));
    // Alt türler yalnızca kendi türü seçiliyken çizilir.
    const placeKinds = new Set(listed.map((hit) => (kind === 'yer' && hit.type === 'yer' ? hit.record.kind : null)));
    const categories = new Set(
      listed.map((hit) => (kind === 'lezzet' && hit.type === 'lezzet' ? hit.record.category : null)),
    );
    const practicalCounts = Object.fromEntries(
      PRACTICAL_FILTERS.map((filter) => [filter, listed.filter((hit) => PRACTICAL_MATCHERS[filter](hit, month)).length]),
    ) as Record<PracticalFilter, number>;
    return {
      districts: province === 'all' ? [] : [...districts].sort(compareTr),
      placeKinds: PLACE_KINDS.filter((value) => placeKinds.has(value)),
      foodCategories: FOOD_CATEGORIES.filter((value) => categories.has(value)),
      registrations: REGISTRATION_OPTIONS.filter((value) => listed.some((hit) => matchesRegistration(hit, value))),
      practical: PRACTICAL_FILTERS.filter((filter) => practicalCounts[filter] > 0),
      practicalCounts,
      practicalCount: listed.filter(hasPracticalInfo).length,
    };
  };
  return {
    visible: {
      all: visibleFor('all'),
      yer: visibleFor('yer'),
      lezzet: visibleFor('lezzet'),
      mekan: visibleFor('mekan'),
    },
    hasPriority: hits.some(({ record }) => record.priority !== undefined),
  };
}

// Tür süzgecinin her değeri için liste süzgecinde görünen listeler (journal/lists.ts, listOptions). Kapsamdan ayrıdır:
// atlasa değil deftere bağlıdır, defter değiştikçe değişir.
export type VisibleLists = Readonly<Record<KindFilter, readonly { readonly id: string }[]>>;
export const NO_LISTS: VisibleLists = { all: [], yer: [], lezzet: [], mekan: [] };

// Görünmeyen süzgeçleri varsayılana döndürür; değişen yoksa aynı nesne döner.
export function dropHiddenFilters(filters: AtlasFilters, scope: FilterScope, lists: VisibleLists = NO_LISTS): AtlasFilters {
  const visible = scope.visible[filters.kind];
  const keep = <T>(value: T | 'all', options: readonly T[]): T | 'all' =>
    value !== 'all' && options.includes(value) ? value : 'all';
  const shown = (filter: PracticalFilter) => filters[filter] && visible.practical.includes(filter);
  const next: AtlasFilters = {
    ...filters,
    district: keep(filters.district, visible.districts),
    placeKind: keep(filters.placeKind, visible.placeKinds),
    foodCategory: keep(filters.foodCategory, visible.foodCategories),
    list: lists[filters.kind].some(({ id }) => id === filters.list) ? filters.list : undefined,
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
// sıfırlanır (aynı adlı ilçe yeni ilde olsa da). Değişen yoksa aynı nesne döner. listsIn: ilde görünen listeler.
export function changeFilter<K extends keyof AtlasFilters>(
  filters: AtlasFilters,
  key: K,
  value: AtlasFilters[K],
  month: number,
  source: AtlasSource,
  listsIn: (province: ProvinceFilter) => VisibleLists = () => NO_LISTS,
): AtlasFilters {
  let next = filters;
  if (filters[key] !== value) {
    next = { ...filters, [key]: value };
    if (key === 'province') {
      next = { ...next, district: DEFAULT_ATLAS_FILTERS.district };
    }
  }
  return dropHiddenFilters(next, filterScope(next.province, month, source), listsIn(next.province));
}
