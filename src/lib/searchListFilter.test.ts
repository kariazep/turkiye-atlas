// Ara'nın liste süzgeci: eşleşme, görünürlük, il ve tür değişince sıfırlanma, depo. Listeler gerçek kayıtlardan kurulur.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index';
import { listOptions, ownLists } from './journal/lists';
import { EMPTY_JOURNAL, MAX_LISTS, MAX_LIST_ITEMS, addVisit, deleteList, type Journal, type RecordList } from './journal/model';
import { recordKeys } from './journal/sampleJournal.testHelper';
import { KIND_FILTERS, allHits, type ProvinceFilter } from './search';
import { searchAtlas } from './searchCore';
import { DEFAULT_ATLAS_FILTERS, changeFilter, dropHiddenFilters, filterScope, isDefaultAtlasFilters, isOnlyProvinceFiltered, matchesFilters, type AtlasFilters } from './searchFilters';
import { createSearchStore } from './searchState';

const ELAZIG = 23;
const MALATYA = 44;
const everything = allHits(atlasByPlate);
const [E_PLACE, E_PLACE_2] = recordKeys(ELAZIG, 'yer');
const [E_FOOD] = recordKeys(ELAZIG, 'lezzet');
const [M_FOOD] = recordKeys(MALATYA, 'lezzet');
const [MIXED, FOODS, EMPTY, GONE, WIDE] = ['lmja3k9z0', 'lmja3k9z1', 'lmja3k9z2', 'lmja3k9z3', 'lmja3k9z4'];
const LISTS: Record<string, RecordList> = {
  [MIXED]: { name: 'Çocuklarla', color: 'teal', items: [E_PLACE, E_PLACE_2, E_FOOD, 'yer:23-yok'] },
  [FOODS]: { name: 'Kebaplarım', color: 'navy', items: [E_FOOD, M_FOOD] },
  [EMPTY]: { name: 'Boş liste', color: 'pine' },
  [GONE]: { name: 'Düşmüş', color: 'purple', items: ['yer:23-yok'] },
  // Atlasın her yerinden seyrek kayıtlar.
  [WIDE]: { name: 'Dağınık', color: 'brown', items: everything.filter((_, index) => index % 23 === 0).map(({ type, record }) => `${type}:${record.id}`) },
};
const JOURNAL: Journal = { ...EMPTY_JOURNAL, lists: LISTS };

const filters = (patch: Partial<AtlasFilters>): AtlasFilters => ({ ...DEFAULT_ATLAS_FILTERS, ...patch });
const keysOf = (patch: Partial<AtlasFilters>, journal = JOURNAL) =>
  everything.filter((hit) => matchesFilters(hit, filters(patch), journal, 12)).map(({ type, record }) => `${type}:${record.id}`);
const namesIn = (province: ProvinceFilter, kind: AtlasFilters['kind'], journal = JOURNAL) =>
  listOptions(journal, province, atlasByPlate)[kind].map(({ name }) => name);

describe('liste süzgeci', () => {
  it('yalnızca listedeki kayıtları getirir; öteki süzgeçlerle birlikte daraltır', () => {
    expect(keysOf({ list: MIXED }).sort()).toEqual([E_PLACE, E_PLACE_2, E_FOOD].sort());
    expect(keysOf({ list: MIXED, kind: 'lezzet' })).toEqual([E_FOOD]);
    expect(keysOf({ list: FOODS, province: MALATYA })).toEqual([M_FOOD]);
    const visited = addVisit(JOURNAL, 'yer', E_PLACE.slice('yer:'.length), '2026-10-01');
    expect(keysOf({ list: MIXED, status: 'marked' }, visited)).toEqual([E_PLACE]);
    expect(keysOf({ list: MIXED, status: 'unmarked' }, visited).sort()).toEqual([E_PLACE_2, E_FOOD].sort());
    expect(searchAtlas('', filters({ list: FOODS }), JOURNAL, 12, atlasByPlate)).toHaveLength(2);
  });

  it('listede olmayan ve silinmiş kimlik kayıt getirmez', () => {
    expect(keysOf({ list: EMPTY })).toEqual([]);
    expect(keysOf({ list: 'lyok' })).toEqual([]);
    expect(keysOf({ list: MIXED }, EMPTY_JOURNAL)).toEqual([]);
  });

  it('seçiliyken süzgeçler varsayılan değildir, il sonuçları da dönmez', () => {
    expect(isDefaultAtlasFilters(filters({ list: MIXED }))).toBe(false);
    expect(isOnlyProvinceFiltered(filters({ list: MIXED }))).toBe(false);
  });

  it('listeler seçili ilde ve türde kaydı varsa, oluşturulma sırasıyla görünür', () => {
    const own = { ...JOURNAL, lists: { [FOODS]: LISTS[FOODS], [EMPTY]: LISTS[EMPTY], [GONE]: LISTS[GONE], [MIXED]: LISTS[MIXED] } };
    expect(namesIn('all', 'all', own)).toEqual(['Çocuklarla', 'Kebaplarım']);
    expect(namesIn('all', 'yer', own)).toEqual(['Çocuklarla']);
    expect(namesIn('all', 'mekan', own)).toEqual([]);
    expect(namesIn(MALATYA, 'all', own)).toEqual(['Kebaplarım']);
    expect(namesIn(MALATYA, 'yer', own)).toEqual([]);
    expect(namesIn('all', 'all', EMPTY_JOURNAL)).toEqual([]);
  });

  // İki yönlü: görünen boş sonuç vermez, kayıt bulacak olan gizlenmez.
  it('her il ve türde tam olarak tek başına kayıt bulan listeler görünür', () => {
    let shownCount = 0;
    for (const province of ['all', ...Object.keys(atlasByPlate).map(Number)] as ProvinceFilter[]) {
      const hits = everything.filter(({ plate }) => province === 'all' || plate === province);
      const visible = listOptions(JOURNAL, province, atlasByPlate);
      const scope = filterScope(province, 12, atlasByPlate);
      for (const kind of KIND_FILTERS) {
        for (const { id } of ownLists(JOURNAL)) {
          const used = filters({ province, kind, list: id });
          const shown = visible[kind].some((list) => list.id === id);
          expect(hits.some((hit) => matchesFilters(hit, used, JOURNAL, 12)), `${province}/${kind}/${id}`).toBe(shown);
          expect(dropHiddenFilters(used, scope, visible), `${province}/${kind}/${id}`).toEqual(shown ? used : filters({ province, kind }));
          shownCount += Number(shown);
        }
      }
    }
    expect(shownCount).toBeGreaterThan(80);
  });

  it('50 dolu listede seçenekler ve arama hızlıdır', () => {
    const items = everything.slice(0, MAX_LIST_ITEMS).map(({ type, record }) => `${type}:${record.id}`);
    const lists = Object.fromEntries(Array.from({ length: MAX_LISTS }, (_, index) => [`lmja3k${100 + index}`, { name: `Liste ${index}`, color: 'navy' as const, items }]));
    const journal = { ...EMPTY_JOURNAL, lists };
    searchAtlas('', filters({}), journal, 12, atlasByPlate);
    const start = performance.now();
    expect(listOptions(journal, 'all', atlasByPlate).all).toHaveLength(MAX_LISTS);
    expect(searchAtlas('', filters({ list: 'lmja3k100' }), journal, 12, atlasByPlate)).toHaveLength(MAX_LIST_ITEMS);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('süzgeç değişikliği', () => {
  const change = <K extends keyof AtlasFilters>(from: AtlasFilters, key: K, value: AtlasFilters[K], journal = JOURNAL) =>
    changeFilter(from, key, value, 12, atlasByPlate, (province) => listOptions(journal, province, atlasByPlate));

  it('seçili il ve türde kaydı kalmayan liste bırakılır, kalan durur', () => {
    const from = filters({ list: MIXED });
    expect(change(from, 'province', ELAZIG)).toEqual(filters({ province: ELAZIG, list: MIXED }));
    expect(change(from, 'province', MALATYA)).toEqual(filters({ province: MALATYA }));
    expect(change(from, 'kind', 'lezzet')).toEqual(filters({ kind: 'lezzet', list: MIXED }));
    expect(change(filters({ list: FOODS }), 'kind', 'yer')).toEqual(filters({ kind: 'yer' }));
  });

  it('görünmeyen liste seçilemez; seçim kaldırılınca “Hepsi”dir', () => {
    expect(change(filters({ province: MALATYA }), 'list', MIXED)).toEqual(filters({ province: MALATYA }));
    expect(change(filters({ list: MIXED }), 'list', undefined)).toEqual(DEFAULT_ATLAS_FILTERS);
  });

  it('depo o anki deftere bakar: il değişip geri gelince seçim dönmez, silinen liste seçilemez, “Sıfırla” listeyi de sıfırlar', () => {
    let journal = JOURNAL;
    const store = createSearchStore({}, () => journal);
    store.setList(MIXED);
    expect(store.getState().filters.list).toBe(MIXED);
    store.setProvince(MALATYA);
    store.setProvince('all');
    expect(store.getState().filters).toEqual(DEFAULT_ATLAS_FILTERS);
    store.setList(MIXED);
    store.clearFilter('list');
    expect(store.getState().filters).toEqual(DEFAULT_ATLAS_FILTERS);
    store.setList(MIXED);
    store.setKind('yer');
    store.resetFilters();
    expect(store.getState().filters).toEqual(DEFAULT_ATLAS_FILTERS);
    store.setList(MIXED);
    journal = deleteList(journal, MIXED);
    store.setStatus('unmarked');
    expect(store.getState().filters).toEqual(filters({ status: 'unmarked' }));
    store.setList(MIXED);
    expect(store.getState().filters.list).toBeUndefined();
  });

  it('seçim satır sınırını başa döndürür; ilçe bağlantısı listeyi sıfırlar', () => {
    const store = createSearchStore({}, () => JOURNAL);
    store.showMoreRows();
    const { rowLimit } = store.getState();
    store.setList(MIXED);
    expect(store.getState().rowLimit).toBeLessThan(rowLimit);
    store.openDistrict(ELAZIG, 'Merkez');
    expect(store.getState().filters).toEqual(filters({ province: ELAZIG, district: 'Merkez' }));
  });
});
