// Liste hesabı: sıra, sayılar, hazır liste, atlasta olmayan öğe, ad ve renk kuralları.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index.ts';
import {
  AGAIN_LIST,
  groupList,
  hasRanking,
  isListNameTaken,
  listRecords,
  listsOfRecord,
  nextListColor,
  ownList,
  ownLists,
  summarizeList,
  type ListRecord,
} from './lists';
import {
  EMPTY_JOURNAL,
  LIST_COLORS,
  MAX_LIST_ITEMS,
  parseJournalFile,
  serializeJournal,
  setAgain,
  setListItem,
  type Journal,
  type RecordList,
} from './model';
import { journalCounters } from './derived';
import { deepFreeze, journalWith, recordKeys } from './sampleJournal.testHelper';

const [KALE, KALE_2] = recordKeys(23, 'yer');
const [FOOD] = recordKeys(23, 'lezzet');
const [VENUE] = recordKeys(23, 'mekan');
const [BUY] = (atlasByPlate[23].buys ?? []).map(({ id }) => `alinir:${id}`);
const MISSING = 'yer:23-atlastan-dusen';
const ID = 'lmja3k9z0';

const withLists = (lists: Record<string, RecordList>, root: Partial<Journal> = {}): Journal =>
  deepFreeze({ ...EMPTY_JOURNAL, lists, ...root });
const listOfItems = (items: readonly string[], root: Partial<Journal> = {}) =>
  withLists({ [ID]: { name: 'Çocuklarla', color: 'teal', items } }, root);
const recordsOf = (journal: Journal, id = ID) => listRecords(journal, id, atlasByPlate) as ListRecord[];
const keys = (records: readonly ListRecord[]) => records.map(({ key }) => key);

describe('kendi listelerin', () => {
  it('oluşturulma sırasıyladır; kimliği uzayan liste daha yenidir', () => {
    const list: RecordList = { name: 'A', color: 'navy' };
    const journal = withLists({ lz00000000: list, lmja3k9z1: list, l1000000000: list, lmja3k9z0: list });
    expect(ownLists(journal).map(({ id }) => id)).toEqual(['lmja3k9z0', 'lmja3k9z1', 'lz00000000', 'l1000000000']);
    expect(ownLists(EMPTY_JOURNAL)).toEqual([]);
  });

  it('bilinmeyen kimlikte liste ve kayıt yoktur; nesnelerin kendi adları liste sayılmaz', () => {
    for (const id of ['lyoktur00', 'constructor', '__proto__', '']) {
      expect(ownList(listOfItems([KALE]), id), id).toBeUndefined();
      expect(listRecords(listOfItems([KALE]), id, atlasByPlate), id).toBeUndefined();
    }
    expect(ownList(listOfItems([KALE]), ID)?.name).toBe('Çocuklarla');
  });

  it('kaydın listeleri: üçüne girer, birinden çıkar, ötekiler durur; istek, ziyaret ve sayaçlar değişmez', () => {
    const start = withLists(
      { lmja3k9z0: { name: 'A', color: 'navy' }, lmja3k9z1: { name: 'B', color: 'pine' }, lmja3k9z2: { name: 'C', color: 'teal' } },
      { entries: { [KALE]: { visits: [{ date: '2026-07-01' }] }, [KALE_2]: { wish: '2026-07-02' } } },
    );
    const added = Object.keys(start.lists ?? {}).reduce((journal, id) => setListItem(journal, id, KALE, true), start);
    expect(listsOfRecord(added, KALE).map(({ name }) => name)).toEqual(['A', 'B', 'C']);
    const removed = setListItem(added, 'lmja3k9z1', KALE, false);
    expect(listsOfRecord(removed, KALE).map(({ name }) => name)).toEqual(['A', 'C']);
    expect(listsOfRecord(removed, KALE_2)).toEqual([]);
    expect(removed.entries).toBe(start.entries);
    expect(journalCounters(removed, atlasByPlate)).toEqual(journalCounters(start, atlasByPlate));
  });
});

describe('listenin kayıtları ve sayıları', () => {
  it('gidilmemiş, istekli ve gidilmiş kayıt sayılır; yalnızca ziyareti olan gidilmiştir', () => {
    const journal = listOfItems([KALE, KALE_2, FOOD], {
      entries: { [KALE]: { visits: [{}] }, [KALE_2]: { wish: '2026-07-02' } },
    });
    expect(summarizeList(journal, recordsOf(journal))).toEqual({ count: 3, visited: 1, plates: [23], mixed: true });
  });

  it('tek türlü liste karışık değildir; boş listenin sayıları sıfırdır', () => {
    const single = listOfItems([KALE, recordKeys(61, 'yer')[0]]);
    expect(summarizeList(single, recordsOf(single))).toEqual({ count: 2, visited: 0, plates: [23, 61], mixed: false });
    const empty = withLists({ [ID]: { name: 'Boş', color: 'navy' } });
    expect(summarizeList(empty, recordsOf(empty))).toEqual({ count: 0, visited: 0, plates: [], mixed: false });
  });

  it('atlasta olmayan öğe sayılmaz ve listelenmez; dosyada durur, öğe eklemek ve çıkarmak onu silmez', () => {
    const journal = listOfItems([MISSING, KALE]);
    expect(keys(recordsOf(journal))).toEqual([KALE]);
    expect(summarizeList(journal, recordsOf(journal)).count).toBe(1);
    const changed = setListItem(setListItem(journal, ID, FOOD, true), ID, KALE, false);
    expect(parseJournalFile(serializeJournal(changed)).journal.lists?.[ID].items).toEqual([MISSING, FOOD]);
  });

  it('il adına göre gruplu, içinde ada göredir; tür seçilince yalnızca o tür kalır', () => {
    // Plaka sırası (1, 34, 67, 81) ad sırasından farklıdır: Adana, Düzce, İstanbul, Zonguldak.
    const items = [67, 34, 81, 1].flatMap((plate) => [...recordKeys(plate, 'yer').slice(0, 3), recordKeys(plate, 'lezzet')[0]]);
    const records = Object.freeze(recordsOf(listOfItems(items)));
    const groups = groupList(records);
    expect(groups.map(({ plate }) => plate)).toEqual([1, 81, 34, 67]);
    for (const { records: shown } of groups) {
      const names = shown.map(({ record }) => record.name);
      expect(names).toHaveLength(4);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'tr')));
    }
    const foods = groupList(records, 'lezzet');
    expect(foods.map(({ records: shown }) => shown.map(({ type }) => type))).toEqual([['lezzet'], ['lezzet'], ['lezzet'], ['lezzet']]);
    expect(groupList(records, 'mekan')).toEqual([]);
  });

  it('kayıtlar verilen atlas kaynağından okunur', () => {
    const own = atlasByPlate[23].places[0];
    const source = { 23: { ...atlasByPlate[23], places: [{ ...own, id: 'kmja3kb12', name: 'Dedemin bağı' }], foods: [], venues: [] } };
    const journal = listOfItems(['yer:kmja3kb12', KALE]);
    expect(listRecords(journal, ID, source)?.map(({ record }) => record.name)).toEqual(['Dedemin bağı']);
    expect(keys(recordsOf(journal))).toEqual([KALE]);
  });
});

describe('“Tekrar giderim”', () => {
  const visits = [{ date: '2026-07-01' }];

  it('yalnızca “Evet” denmiş kayıtları gösterir; “Ne alınır” ve atlastan düşen kayıt sayılmaz', () => {
    const journal = deepFreeze<Journal>({
      ...EMPTY_JOURNAL,
      entries: {
        [KALE]: { visits, again: true },
        [KALE_2]: { visits, again: false },
        [FOOD]: { visits },
        [VENUE]: { visits, again: true },
        [BUY]: { visits, again: true },
        [MISSING]: { visits, again: true },
      },
    });
    expect(keys(recordsOf(journal, AGAIN_LIST)).sort()).toEqual([VENUE, KALE].sort());
  });

  it('yanıt değişince düzelir; dosyaya liste olarak yazılmaz', () => {
    const [type, id] = ['yer', KALE.slice(4)] as const;
    const yes = setAgain(journalWith({ [KALE]: ['2026-07-01'] }), type, id, true);
    expect(keys(recordsOf(yes, AGAIN_LIST))).toEqual([KALE]);
    expect(serializeJournal(yes)).not.toContain('lists');
    expect(recordsOf(setAgain(yes, type, id, false), AGAIN_LIST)).toEqual([]);
    expect(recordsOf(setAgain(yes, type, id, null), AGAIN_LIST)).toEqual([]);
  });
});

describe('liste formunun kuralları', () => {
  const journal = withLists({ [ID]: { name: 'Kebaplarım', color: 'brown' }, lmja3k9z1: { name: 'Çocuklarla', color: 'navy' } });

  it('katlanmış adı aynı olan liste vardır; düzenlenen listenin kendi adı engel değildir', () => {
    for (const name of ['kebaplarım', 'KEBAPLARIM ', ' Kebaplarim', 'çocuklarla', 'COCUKLARLA']) {
      expect(isListNameTaken(journal, name), name).toBe(true);
    }
    expect(isListNameTaken(journal, 'KEBAPLARIM', ID)).toBe(false);
    expect(isListNameTaken(journal, 'çocuklarla', ID)).toBe(true);
    expect(isListNameTaken(journal, 'Kebap')).toBe(false);
  });

  it('yeni listenin rengi ilk kullanılmayandır; altısı da kullanılıyorsa ilkidir', () => {
    expect(nextListColor(EMPTY_JOURNAL)).toBe('navy');
    expect(nextListColor(journal)).toBe('pine');
    const all = LIST_COLORS.map((color, index) => [`lmja3k9z${index}`, { name: color, color }]);
    expect(nextListColor(withLists(Object.fromEntries(all)))).toBe('navy');
  });

  it('listenin sıralaması olup olmadığını bilir', () => {
    const ranked = withLists(journal.lists ?? {}, { rankings: { [`liste:${ID}`]: [KALE] } });
    expect([hasRanking(ranked, ID), hasRanking(ranked, 'lmja3k9z1'), hasRanking(journal, ID)]).toEqual([true, false, false]);
  });
});

it('50 dolu listenin sayıları ve 500 kayıtlık listenin sırası kısa sürer', () => {
  const all = Object.keys(atlasByPlate).flatMap((plate) => recordKeys(Number(plate), 'yer'));
  const lists = Object.fromEntries(
    Array.from({ length: 50 }, (_, index) => [`lmja3k${100 + index}`, { name: `Liste ${index}`, color: 'navy' as const, items: all.slice(index, index + MAX_LIST_ITEMS) }]),
  );
  const journal = withLists(lists);
  const run = () => {
    const start = performance.now();
    for (const { id } of ownLists(journal)) {
      expect(summarizeList(journal, recordsOf(journal, id)).count).toBe(MAX_LIST_ITEMS);
    }
    groupList(recordsOf(journal, 'lmja3k100'));
    return performance.now() - start;
  };
  // En iyisi: makine o an yüklüyse tek ölçüm yanıltırdı.
  expect(Math.min(run(), run(), run())).toBeLessThan(200);
});
