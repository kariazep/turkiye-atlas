// Kutlama kararı: hangi işaret ilin damgasını tamamlar, kutlamada hangi sayılar yazar.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { atlasByPlate } from '../data/atlas/index.ts';
import { EMPTY_JOURNAL, type Journal, type Visit } from '../lib/journal/model';
import { SAMPLE_JOURNAL, deepFreeze, journalWith, recordKeys, visitsOf } from '../lib/journal/sampleJournal.testHelper';
import * as stamps from '../lib/journal/stamps';
import type { RecordType } from '../lib/route';
import { strings } from '../strings';
import { celebrationOf } from './celebrationLogic';

const GAZIANTEP = 27;
const ANKARA = 6;
const YALOVA = 77;
const TODAY = '2026-12-22';
const EARLIER = '2026-11-14';
const days = (count: number) => Array.from({ length: count }, () => EARLIER);

// İlde bu kadar yere ve lezzete gidilmiş defter.
const visited = (plate: number, places: number, foods: number, root: Partial<Journal> = {}) =>
  deepFreeze(journalWith({ ...visitsOf(plate, 'yer', days(places)), ...visitsOf(plate, 'lezzet', days(foods)) }, root));

// Anahtarı verilen kayda bir ziyaret daha eklenmiş defter ve karar.
function after(before: Journal, key: string, visit: Visit = { date: TODAY }): Journal {
  const record = before.entries[key];
  return deepFreeze({ ...before, entries: { ...before.entries, [key]: { ...record, visits: [...(record?.visits ?? []), visit] } } });
}
const decide = (before: Journal, next: Journal, key: string) => {
  const [type, id] = key.split(':') as [RecordType, string];
  return celebrationOf(before, next, type, id);
};
const mark = (before: Journal, key: string, visit?: Visit) => decide(before, after(before, key, visit), key);
const place = (plate: number, index: number) => recordKeys(plate, 'yer')[index];
const food = (plate: number, index: number) => recordKeys(plate, 'lezzet')[index];

afterEach(() => void vi.restoreAllMocks());

describe('kutlama kararı', () => {
  it('4 yer ve 3 lezzetli ilde beşinci yer damgayı tamamlar', () => {
    expect(mark(visited(GAZIANTEP, 4, 3), place(GAZIANTEP, 4))).toEqual({ plate: GAZIANTEP, date: TODAY, places: 5, foods: 3, stamps: 1 });
  });

  it('5 yer ve 2 lezzetli ilde üçüncü lezzet de tamamlar', () => {
    expect(mark(visited(GAZIANTEP, 5, 2), food(GAZIANTEP, 2))?.plate).toBe(GAZIANTEP);
  });

  it('dördüncü ve altıncı yerde, ikinci ziyarette, mekânda ve istekte yoktur', () => {
    expect(mark(visited(GAZIANTEP, 3, 3), place(GAZIANTEP, 3))).toBeNull();
    expect(mark(visited(GAZIANTEP, 5, 3), place(GAZIANTEP, 5))).toBeNull();
    expect(mark(visited(GAZIANTEP, 4, 3), place(GAZIANTEP, 0))).toBeNull();
    expect(mark(visited(GAZIANTEP, 5, 3), place(GAZIANTEP, 0))).toBeNull();
    expect(mark(visited(GAZIANTEP, 4, 3), recordKeys(GAZIANTEP, 'mekan')[0])).toBeNull();
    const before = visited(GAZIANTEP, 4, 3);
    const wished = { ...before, entries: { ...before.entries, [place(GAZIANTEP, 4)]: { wish: TODAY } } };
    expect(decide(before, wished, place(GAZIANTEP, 4))).toBeNull();
  });

  it('yalnızca işaretlenen kaydın iline bakılır', () => {
    const before = visited(GAZIANTEP, 4, 3);
    expect(mark(before, place(ANKARA, 0))).toBeNull();
    // Başka ilin damgası aynı arada tamamlanmış olsa da.
    const both = after(after(before, place(GAZIANTEP, 4)), place(ANKARA, 0));
    expect(decide(before, both, place(ANKARA, 0))).toBeNull();
  });

  it('iki defter aynı durumdaysa ya da ziyaret kalkmışsa yoktur', () => {
    const before = visited(GAZIANTEP, 4, 3);
    const full = visited(GAZIANTEP, 5, 3);
    const key = place(GAZIANTEP, 4);
    expect(decide(before, before, key)).toBeNull();
    expect(decide(full, full, key)).toBeNull();
    expect(decide(full, before, key)).toBeNull();
  });

  it('tarihsiz ziyaret de tamamlar; damganın tarihi defterden gelir', () => {
    expect(mark(visited(GAZIANTEP, 4, 3), place(GAZIANTEP, 4), {})).toMatchObject({ date: EARLIER });
    const undated = journalWith({
      ...visitsOf(GAZIANTEP, 'yer', [undefined, undefined, undefined, undefined]),
      ...visitsOf(GAZIANTEP, 'lezzet', [undefined, undefined, undefined]),
    });
    const result = mark(undated, place(GAZIANTEP, 4), {});
    expect(result).not.toBeNull();
    expect(result?.date).toBeUndefined();
  });

  it('iki defter aynı eşikle ölçülür: arada eşik düşmüşse işaret tamamlamış sayılmaz', () => {
    const before = visited(GAZIANTEP, 4, 3);
    const lowered = { ...after(before, place(GAZIANTEP, 4)), stamp: { places: 3, foods: 3 } } as const;
    expect(decide(before, lowered, place(GAZIANTEP, 4))).toBeNull();
  });

  it('atlasta bulunmayan kayıtta yoktur', () => {
    expect(mark(visited(GAZIANTEP, 4, 3), 'yer:27-yok')).toBeNull();
  });

  it('hesap hata verirse kutlama yoktur, hata yukarı çıkmaz', () => {
    vi.spyOn(stamps, 'provinceStamp').mockImplementation(() => {
      throw new Error('hesap bozuk');
    });
    expect(mark(visited(GAZIANTEP, 4, 3), place(GAZIANTEP, 4))).toBeNull();
  });
});

describe('kutlama metni', () => {
  const text = (before: Journal, key: string) => {
    const result = mark(before, key);
    return result && strings.celebration.body(result.places, result.foods, result.stamps);
  };

  it('gereken sayılar ve toplam damga yazar', () => {
    expect(strings.celebration.title('Gaziantep')).toBe('Gaziantep tamam');
    expect(text(visited(GAZIANTEP, 4, 3), place(GAZIANTEP, 4))).toBe('5 yer ve 3 lezzete ulaştın. Bu, birinci damgan.');
  });

  it('ilde eşik kadar kayıt yoksa ildeki sayı yazar: üç lezzetli Yalova’da 5 lezzet eşiğinde 3', () => {
    // İlin ilk üç lezzeti alınır: Yalova'ya lezzet eklenmesi beklentiyi değiştirmez.
    const foods = atlasByPlate[YALOVA].foods.slice(0, 3);
    vi.spyOn(atlasByPlate[YALOVA], 'foods', 'get').mockReturnValue(foods);
    const before = visited(YALOVA, 5, 2, { stamp: { places: 5, foods: 5 } });
    expect(recordKeys(YALOVA, 'lezzet')).toHaveLength(3);
    expect(text(before, food(YALOVA, 2))).toBe('5 yer ve 3 lezzete ulaştın. Bu, birinci damgan.');
  });

  it('örnek defterde yedinci damga', () => {
    const entries = { ...EMPTY_JOURNAL.entries, ...SAMPLE_JOURNAL.entries, ...visited(YALOVA, 4, 3).entries };
    expect(text({ ...SAMPLE_JOURNAL, entries }, place(YALOVA, 4))).toBe('5 yer ve 3 lezzete ulaştın. Bu, yedinci damgan.');
  });
});
