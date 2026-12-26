// İl sayfasının ilçe süzgeci ve sıralaması (saf işlevler). Konum dışarıdan verilir; konum katmanı içe aktarılmaz.
import { sortByName, type AtlasRecordRef } from '../data/atlas/lookup';
import { PRIORITIES, type ProvinceRecords } from '../data/atlas/types';
import { strings } from '../strings';
import { sortByDistance, type Coordinates } from './distance';
import type { Section } from './route';
import { compareTr } from './turkish';

// Açılır listedeki sırasıyla; adları strings.sortOptions'tadır.
export const PROVINCE_SORTS = ['byDistance', 'byName', 'byDistrict', 'byKind', 'byPriority'] as const;
export type ProvinceSort = (typeof PROVINCE_SORTS)[number];

type GroupedSort = Exclude<ProvinceSort, 'byDistance' | 'byName'>;

export interface DistrictOption {
  // Kayıtta yazıldığı gibi.
  district: string;
  count: number;
}

export interface SectionItem {
  found: AtlasRecordRef;
  // Konum bellekte değilse ya da kaydın koordinatı yoksa null.
  distanceKm: number | null;
}

export interface SectionGroup {
  key: string;
  // Düz listede null: tek grup vardır, başlığı çizilmez.
  name: string | null;
  items: SectionItem[];
}

// Bölümün kayıtları türleriyle; "Ne alınır" kayıtlarının sırası ve süzgeci yoktur.
export function sectionRecords(atlas: ProvinceRecords, section: Section): AtlasRecordRef[] {
  switch (section) {
    case 'gezilecek':
      return atlas.places.map((record) => ({ type: 'yer', record }));
    case 'lezzetler':
      return atlas.foods.map((record) => ({ type: 'lezzet', record }));
    case 'mekanlar':
      return atlas.venues.map((record) => ({ type: 'mekan', record }));
    case 'alinir':
      return [];
  }
}

// Lezzette ilçe alanı yoktur, kendi yerinde yazılmamış olabilir.
function districtOf({ type, record }: AtlasRecordRef): string | null {
  return type === 'lezzet' ? null : (record.district ?? null);
}

interface GroupInfo {
  key: string;
  name: string;
  // Grupların sırası önce buna, eşitse ada göre.
  rank: number;
}

const VENUE_KIND_ORDER = Object.keys(strings.venueKinds);

function kindGroup({ type, record }: AtlasRecordRef): GroupInfo {
  switch (type) {
    case 'yer':
      return { key: record.kind, name: strings.placeKinds[record.kind], rank: record.kind === 'diger' ? 1 : 0 };
    case 'lezzet':
      return {
        key: record.category,
        name: strings.foodCategories[record.category],
        rank: record.category === 'diger' ? 1 : 0,
      };
    case 'mekan': {
      // Türü yazılmış mekânlar tür sırasında; yazılmamışlar arkalarında, rolüne göre.
      if (record.kind !== undefined) {
        return { key: record.kind, name: strings.venueKinds[record.kind], rank: VENUE_KIND_ORDER.indexOf(record.kind) };
      }
      const role = record.role ?? 'yeme-icme';
      return { key: role, name: strings.venueRoles[role], rank: VENUE_KIND_ORDER.length };
    }
  }
}

// Kaydın verilen sıralamadaki grubu. İlçesi yazılmamış kayıtlar (yalnızca kendi eklediklerin) sonda tek gruptur.
function groupOf(found: AtlasRecordRef, sort: GroupedSort): GroupInfo {
  switch (sort) {
    case 'byDistrict': {
      const district = districtOf(found);
      return district === null ? { key: '', name: strings.province.noDistrict, rank: 1 } : { key: district, name: district, rank: 0 };
    }
    case 'byKind':
      return kindGroup(found);
    case 'byPriority': {
      const { priority } = found.record;
      return priority === undefined
        ? { key: '', name: strings.province.otherPriority, rank: PRIORITIES.length }
        : { key: priority, name: strings.record.priorities[priority], rank: PRIORITIES.indexOf(priority) };
    }
  }
}

// Bölümde sunulan sıralamalar. Başlıklı sıralama, süzülmemiş listede en az iki grup oluşturuyorsa sunulur.
export function sortChoices(records: readonly AtlasRecordRef[], hasPosition: boolean): ProvinceSort[] {
  return PROVINCE_SORTS.filter((sort) => {
    switch (sort) {
      case 'byDistance':
        // Lezzetin konumu yoktur.
        return hasPosition && records.some(({ type }) => type !== 'lezzet');
      case 'byName':
        return true;
      default:
        return new Set(records.map((found) => groupOf(found, sort).key)).size > 1;
    }
  });
}

// Geçerli sıralama: sunuluyorsa kullanıcının seçimi, yoksa açılış sırası (konum varsa yakından uzağa, yoksa ada göre).
export function activeSort(chosen: ProvinceSort | undefined, choices: readonly ProvinceSort[]): ProvinceSort {
  if (chosen !== undefined && choices.includes(chosen)) {
    return chosen;
  }
  return choices.includes('byDistance') ? 'byDistance' : 'byName';
}

// Bölümde kaydı olan ilçeler ada göre, sayılarıyla; seçilecek en az iki ilçe yoksa boş.
export function districtChoices(records: readonly AtlasRecordRef[]): DistrictOption[] {
  const counts = new Map<string, number>();
  for (const found of records) {
    const district = districtOf(found);
    if (district !== null) {
      counts.set(district, (counts.get(district) ?? 0) + 1);
    }
  }
  return counts.size < 2
    ? []
    : [...counts].map(([district, count]) => ({ district, count })).sort((a, b) => compareTr(a.district, b.district));
}

// null: bütün ilçeler.
export function inDistrict(records: readonly AtlasRecordRef[], district: string | null): AtlasRecordRef[] {
  return records.filter((found) => district === null || districtOf(found) === district);
}

function toGroups(items: readonly SectionItem[], sort: GroupedSort): SectionGroup[] {
  const groups = new Map<string, { info: GroupInfo; items: SectionItem[] }>();
  for (const item of items) {
    const info = groupOf(item.found, sort);
    const group = groups.get(info.key);
    if (group) {
      group.items.push(item);
    } else {
      groups.set(info.key, { info, items: [item] });
    }
  }
  return [...groups.values()]
    .sort((a, b) => a.info.rank - b.info.rank || compareTr(a.info.name, b.info.name))
    .map(({ info, items: members }) => ({ key: info.key, name: info.name, items: members }));
}

// Kayıtları seçilen sırayla dizer: yakından uzağa ve ada göre tek düz liste, ötekiler grup içinde ada göre başlıklı.
export function arrangeRecords(
  records: readonly AtlasRecordRef[],
  sort: ProvinceSort,
  origin: Coordinates | null,
): SectionGroup[] {
  const rows = records.map((found) => {
    const { type, record } = found;
    return {
      found,
      name: record.name,
      lat: type === 'lezzet' ? null : record.lat,
      lon: type === 'lezzet' ? null : record.lon,
    };
  });
  const measured = origin ? sortByDistance(rows, origin) : rows.map((item) => ({ item, distanceKm: null }));
  const nearestFirst = measured.map(({ item, distanceKm }) => ({ name: item.name, found: item.found, distanceKm }));
  const ordered = sort === 'byDistance' ? nearestFirst : sortByName(nearestFirst);
  const items = ordered.map(({ found, distanceKm }): SectionItem => ({ found, distanceKm }));
  return sort === 'byDistance' || sort === 'byName' ? [{ key: sort, name: null, items }] : toGroups(items, sort);
}
