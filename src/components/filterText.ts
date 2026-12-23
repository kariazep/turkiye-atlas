// Süzgeçlerin ekrandaki yazıları, tür çiplerinin sırası ve seçili süzgeçlerin listesi (saf metin işleri).
import { provinces } from '../data/provinces';
import type { OwnList } from '../lib/journal/lists';
import { sectionForType } from '../lib/route';
import {
  DEFAULT_ATLAS_FILTERS,
  type AtlasFilters,
  type PracticalFilter,
  type RegistrationFilter,
} from '../lib/searchFilters';
import { compareTr } from '../lib/turkish';
import { strings } from '../strings';

const { record, search } = strings;

const REGISTRATION_NAMES: Readonly<Record<Exclude<RegistrationFilter, 'all'>, string>> = {
  registered: record.registered,
  ...search.registrations,
};

const PRACTICAL_NAMES: Readonly<Record<PracticalFilter, string>> = {
  thisMonth: search.thisMonth,
  free: record.fees.ucretsiz.text,
  museumCard: record.museumCardAccepted.text,
  kids: search.withKids,
  accessible: record.access.uygun.text,
};

// Türler ada göre; "Diğer" sonda.
export function sortKinds<K extends string>(kinds: readonly K[], names: Readonly<Record<K, string>>): K[] {
  return [...kinds].sort((a, b) => Number(a === 'diger') - Number(b === 'diger') || compareTr(names[a], names[b]));
}

export interface SelectedFilter {
  readonly key: keyof AtlasFilters;
  readonly name: string;
}

// Süzgeç değerinin adı; varsayılan değerinki "Hepsi". Listenin adı defterdedir, burada yoktur.
export const FILTER_NAMES: { readonly [K in keyof Omit<AtlasFilters, 'list'>]: (value: AtlasFilters[K]) => string } = {
  province: (plate) => provinces.find((province) => province.plate === plate)?.name ?? String(plate),
  district: (district) => district,
  kind: (kind) => (kind === 'all' ? search.allKinds : strings.sections[sectionForType(kind)]),
  placeKind: (kind) => (kind === 'all' ? search.allKinds : strings.placeKinds[kind]),
  foodCategory: (category) => (category === 'all' ? search.allKinds : strings.foodCategories[category]),
  status: (status) => search.statuses[status],
  registration: (registration) => (registration === 'all' ? search.allKinds : REGISTRATION_NAMES[registration]),
  thisMonth: () => PRACTICAL_NAMES.thisMonth,
  free: () => PRACTICAL_NAMES.free,
  museumCard: () => PRACTICAL_NAMES.museumCard,
  kids: () => PRACTICAL_NAMES.kids,
  accessible: () => PRACTICAL_NAMES.accessible,
};

// Varsayılandan farklı süzgeçler, Süzgeçler sayfasındaki sırayla. lists: seçili listenin aranacağı listeler.
export function selectedFilters(filters: AtlasFilters, lists: readonly OwnList[] = []): SelectedFilter[] {
  const nameOf = <K extends keyof typeof FILTER_NAMES>(key: K) => FILTER_NAMES[key](filters[key]);
  const list = lists.find(({ id }) => id === filters.list);
  return (Object.keys(DEFAULT_ATLAS_FILTERS) as (keyof AtlasFilters)[]).flatMap((key): SelectedFilter[] => {
    if (key === 'list') {
      return list ? [{ key, name: list.name }] : [];
    }
    return filters[key] === DEFAULT_ATLAS_FILTERS[key] ? [] : [{ key, name: nameOf(key) }];
  });
}
