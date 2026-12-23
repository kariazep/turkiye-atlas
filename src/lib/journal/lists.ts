// Liste hesabı (saf): kendi listelerin, hazır listeler ("Tekrar giderim", "Kendi yerlerin"), listelerin kayıtları ve sayıları. Hiçbiri
// saklanmaz; defterden hesaplanır. Kaynakta (atlasta ve kendi yerlerinde) bulunmayan öğe dosyada durur, burada sayılmaz ve listelenmez.
import { provinces } from '../../data/provinces';
import type { KindFilter, ProvinceFilter } from '../search';
import { compareTr, foldTr } from '../turkish';
import { compareRecords, groupBy, recordIndex, type AtlasSource, type IndexedRecord } from './derived';
import { LIST_COLORS, isVisited, type Journal, type ListColor, type RecordList } from './model';
import { listScope } from './sections';

// Hazır listelerin adresteki kimlikleri; listelerin kimliği "l" ile başladığı için karışmaz.
export const AGAIN_LIST = 'tekrar';
export const OWN_PLACES_LIST = 'kendi-yerlerin';

export type OwnList = RecordList & { readonly id: string };
export type ListRecord = IndexedRecord & { readonly key: string };

export interface ListSummary {
  count: number;
  visited: number;
  // Kaydı olan illerin plakaları.
  plates: readonly number[];
  // Yer, lezzet ve mekândan en az ikisi var.
  mixed: boolean;
}

export interface ListGroup {
  plate: number;
  records: readonly ListRecord[];
}

export function ownList(journal: Journal, id: string): OwnList | undefined {
  const { lists = {} } = journal;
  return Object.hasOwn(lists, id) ? { id, ...lists[id] } : undefined;
}

// Kendi listelerin, oluşturulma sırasıyla: kimlik, oluşturma anının 36'lık yazımıdır; uzun olan daha yenidir.
export function ownLists(journal: Journal): OwnList[] {
  return Object.entries(journal.lists ?? {})
    .map(([id, list]) => ({ id, ...list }))
    .sort((a, b) => a.id.length - b.id.length || (a.id < b.id ? -1 : 1));
}

// Kaydın girdiği listeler, aynı sırayla.
export function listsOfRecord(journal: Journal, key: string): OwnList[] {
  return ownLists(journal).filter(({ items = [] }) => items.includes(key));
}

// Listenin öğelerinin anahtarları, kaynakta bulunmayanlar dahil; kimlik bilinmiyorsa undefined.
export function itemsOf(journal: Journal, id: string): readonly string[] | undefined {
  if (id === AGAIN_LIST) {
    return Object.keys(journal.entries).filter((key) => journal.entries[key].again === true);
  }
  if (id === OWN_PLACES_LIST) {
    return Object.keys(journal.own ?? {});
  }
  const list = ownList(journal, id);
  return list && (list.items ?? []);
}

// Listenin kayıtları (sırasız); kimlik bilinmiyorsa undefined.
export function listRecords(journal: Journal, id: string, source: AtlasSource): ListRecord[] | undefined {
  const index = recordIndex(source);
  return itemsOf(journal, id)?.flatMap((key) => {
    const found = index.get(key);
    return found ? [{ key, ...found }] : [];
  });
}

export function summarizeList(journal: Journal, records: readonly ListRecord[]): ListSummary {
  return {
    count: records.length,
    visited: records.filter(({ type, record }) => isVisited(journal, type, record.id)).length,
    plates: [...new Set(records.map(({ plate }) => plate))],
    mixed: new Set(records.map(({ type }) => type)).size > 1,
  };
}

// Ara'nın tür süzgecinin her değeri için liste süzgecinde görünen listeler, aynı sırayla.
export type ListOptions = Readonly<Record<KindFilter, readonly OwnList[]>>;

// Seçili ilde (il seçili değilse atlasta) o türden en az bir kaydı olan listeler.
export function listOptions(
  journal: Journal,
  province: ProvinceFilter,
  source: AtlasSource,
): ListOptions {
  const options = ownLists(journal).map((list) => {
    const records = (listRecords(journal, list.id, source) ?? []).filter(({ plate }) => province === 'all' || plate === province);
    return { list, types: records.map(({ type }) => type) };
  });
  const shownIn = (kind: KindFilter) =>
    options.filter(({ types }) => (kind === 'all' ? types.length > 0 : types.includes(kind))).map(({ list }) => list);
  return { all: shownIn('all'), yer: shownIn('yer'), lezzet: shownIn('lezzet'), mekan: shownIn('mekan') };
}

const provinceName = (plate: number) => provinces[plate - 1].name;

// Seçili türdeki kayıtlar il adına göre gruplu, grubun içinde ada göre.
export function groupList(records: readonly ListRecord[], kind: KindFilter = 'all'): ListGroup[] {
  const shown = records.filter(({ type }) => kind === 'all' || type === kind);
  return [...groupBy(shown, ({ plate }) => plate)]
    .map(([plate, items]) => ({ plate, records: items.sort(compareRecords) }))
    .sort((a, b) => compareTr(provinceName(a.plate), provinceName(b.plate)));
}

// Bu adda başka bir liste var mı; büyük küçük harf, Türkçe harf ve boşluk farkı sayılmaz. exceptId: düzenlenen liste.
export function isListNameTaken(journal: Journal, name: string, exceptId?: string): boolean {
  const folded = foldTr(name);
  return ownLists(journal).some((list) => list.id !== exceptId && foldTr(list.name) === folded);
}

// Yeni listenin rengi: listelerde kullanılmayan ilk renk; altısı da kullanılıyorsa ilki.
export function nextListColor(journal: Journal): ListColor {
  const used = new Set(ownLists(journal).map(({ color }) => color));
  return LIST_COLORS.find((color) => !used.has(color)) ?? LIST_COLORS[0];
}

// Listenin sıralaması var mı (liste silinirken o da silinir).
export function hasRanking(journal: Journal, id: string): boolean {
  return Object.hasOwn(journal.rankings ?? {}, listScope(id));
}
