// İllerin uygun ayları: aylık ortalama en yüksek sıcaklığı 20 – 30 derece olan aylar (docs/ICERIK.md). İklimi birbirine
// benzemeyen altı ilin beklenen listesi burada, veriden ayrı yazılıdır.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from './index';

describe('illerin uygun ayları', () => {
  it.each([
    ['Elazığ', 23, [5, 6, 9, 10]],
    ['Kayseri', 38, [5, 6, 9, 10]],
    ['Muğla', 48, [4, 5, 10, 11]],
    ['Antalya', 7, [4, 5, 10, 11]],
    ['Erzurum', 25, [6, 7, 8, 9]],
    ['Rize', 53, [6, 7, 8, 9, 10]],
  ])('%s', (_name, plate, months) => {
    expect(atlasByPlate[plate].bestMonths).toEqual(months);
  });

  it('ay listesi ile “Ne zaman gidilir” metni birlikte yazılır; on iki ayın hepsini sayan liste yoktur', () => {
    const files = Object.values(atlasByPlate);
    expect(files.filter(({ bestMonths, whenToGo }) => (bestMonths === undefined) !== (whenToGo === undefined))).toEqual([]);
    expect(files.filter(({ bestMonths = [] }) => bestMonths.length === 12)).toEqual([]);
  });
});
