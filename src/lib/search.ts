// Ada göre arama ve süzgeçler: saf işlevler. Yalnızca telefondaki veride çalışır; hiçbir şey yazmaz, göndermez.
// Verilen diziler ve nesneler hiçbir zaman değiştirilmez; sonuçlar yeni dizidir.
import { atlasByPlate } from '../data/atlas/index.ts';
import type { AtlasFile, AtlasFood, AtlasPlace, AtlasVenue } from '../data/atlas/types.ts';
import { provinces as allProvinces, type Province } from '../data/provinces';
import { isVisited, isWished, type Journal } from './journal/model';
import { RECORD_TYPES, type RecordType } from './route';
import { compareTr } from './turkish';

export type AtlasSource = Readonly<Record<number, AtlasFile>>;

// İl süzgeci: hepsi ya da tek plaka.
export type ProvinceFilter = 'all' | number;
// Tür süzgeci: hepsi ya da yer, lezzet, mekân.
export type KindFilter = 'all' | RecordType;
// Durum süzgeci: hepsi, işaretli (gittim / yedim), işaretsiz (istekliler dahil ziyareti olmayan her kayıt) ya da istekli.
export const STATUS_FILTERS = ['all', 'marked', 'unmarked', 'wished'] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

export const KIND_FILTERS: readonly KindFilter[] = ['all', ...RECORD_TYPES];

export interface SearchFilters {
  readonly province: ProvinceFilter;
  readonly kind: KindFilter;
  readonly status: StatusFilter;
}

export const DEFAULT_FILTERS: SearchFilters = Object.freeze({ province: 'all', kind: 'all', status: 'all' });

export function isDefaultFilters(filters: SearchFilters): boolean {
  return filters.province === 'all' && filters.kind === 'all' && filters.status === 'all';
}

// Türüyle ve iliyle birlikte bulunan kayıt.
export type RecordHit =
  | { type: 'yer'; plate: number; record: AtlasPlace }
  | { type: 'lezzet'; plate: number; record: AtlasFood }
  | { type: 'mekan'; plate: number; record: AtlasVenue };

const TR_LOCALE = 'tr-TR';

// Karşılaştırma için katlanmış biçim. Türkçe kurala göre küçük harfe çevrilir (İ → i, I → ı), sonra ı → i;
// böylece i, İ, ı, I aynı sayılır. Ayrıca ç, ğ, ö, ş, ü ve şapkalı â, î, û düz harfe iner (telefonda
// "kofte" yazan "köfte"yi bulsun); kesme işaretleri atılır ("Amca'nın" → "amcanin"); baştaki ve sondaki
// boşluk kırpılır, iç boşluklar teke iner.
export function foldTr(value: string): string {
  return value
    .toLocaleLowerCase(TR_LOCALE)
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’‘`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Sorguyu katlanmış kelimelere böler; boş sorgu boş dizi verir.
export function queryWords(query: string): string[] {
  const folded = foldTr(query);
  return folded === '' ? [] : folded.split(' ');
}

// Her sorgu kelimesi adın herhangi bir yerinde geçmeli; kelime yoksa her ad eşleşir.
export function matchesName(name: string, words: readonly string[]): boolean {
  if (words.length === 0) {
    return true;
  }
  const folded = foldTr(name);
  return words.every((word) => folded.includes(word));
}

// İl süzgecinin seçenekleri: yalnızca atlas içeriği olan iller, plaka sırasıyla.
export function provinceFilterOptions(
  source: AtlasSource = atlasByPlate,
  provinceList: readonly Province[] = allProvinces,
): Province[] {
  return provinceList.filter((province) => Object.hasOwn(source, province.plate));
}

const TYPE_ORDER: Readonly<Record<RecordType, number>> = { yer: 0, lezzet: 1, mekan: 2 };

// Ada, türe, kimliğe göre kesin sıra.
export function compareHits(a: RecordHit, b: RecordHit): number {
  const byName = compareTr(a.record.name, b.record.name);
  if (byName !== 0) {
    return byName;
  }
  if (a.type !== b.type) {
    return TYPE_ORDER[a.type] - TYPE_ORDER[b.type];
  }
  return a.record.id < b.record.id ? -1 : a.record.id > b.record.id ? 1 : 0;
}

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

// Aranan kayıtların tamamı ("Ne alınır" girmez).
export function allHits(source: AtlasSource): RecordHit[] {
  const hits: RecordHit[] = [];
  for (const atlas of Object.values(source)) {
    const plate = atlas.province;
    for (const record of atlas.places) {
      hits.push({ type: 'yer', plate, record });
    }
    for (const record of atlas.foods) {
      hits.push({ type: 'lezzet', plate, record });
    }
    for (const record of atlas.venues) {
      hits.push({ type: 'mekan', plate, record });
    }
  }
  return hits;
}

// Kayıt sonuçları: ada göre (boş sorguda ad süzgeci yok), il, tür ve durum süzgeciyle; ada göre Türkçe sıralı.
export function searchRecords(
  query: string,
  filters: SearchFilters,
  journal: Journal,
  source: AtlasSource = atlasByPlate,
): RecordHit[] {
  const words = queryWords(query);
  return allHits(source)
    .filter((hit) => {
      if (filters.province !== 'all' && hit.plate !== filters.province) {
        return false;
      }
      if (filters.kind !== 'all' && hit.type !== filters.kind) {
        return false;
      }
      return matchesStatus(journal, hit, filters.status) && matchesName(hit.record.name, words);
    })
    .sort(compareHits);
}

// İl sonuçları: 81 ilin tamamı (içeriği olmayanlar da) adıyla aranır. İl kaydının türü ve işareti olmadığı için
// yalnızca sorgu doluyken ve tür ile durum süzgeci "hepsi"yken döner; il süzgeci seçiliyse yalnızca o il.
export function searchProvinces(
  query: string,
  filters: SearchFilters,
  provinceList: readonly Province[] = allProvinces,
): Province[] {
  const words = queryWords(query);
  if (words.length === 0 || filters.kind !== 'all' || filters.status !== 'all') {
    return [];
  }
  return provinceList
    .filter((province) => filters.province === 'all' || province.plate === filters.province)
    .filter((province) => matchesName(province.name, words))
    .sort((a, b) => compareTr(a.name, b.name) || a.plate - b.plate);
}
