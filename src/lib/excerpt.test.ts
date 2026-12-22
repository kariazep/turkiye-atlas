// Katlanmış metinden özgün metne konum eşlemesi ve eşleşmenin çevresinden alınan parça.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index';
import { MATCH_WINDOW, MAX_EXCERPT_LENGTH, excerptAround, originalIndex } from './excerpt';
import { foldTr } from './search';

const at = (text: string, word: string) => originalIndex(text, foldTr(text).indexOf(word));
const excerpt = (text: string, word: string) => excerptAround(text, foldTr(text).indexOf(word));

describe('originalIndex', () => {
  it('katlanınca boyu değişen metinde eşleşmenin özgün yerini bulur', () => {
    const cases: [string, string, string][] = [
      ["Amca'nın ’Harput’ köftesi", 'kofte', 'köftesi'],
      ['Tarihî  hân   ve\t köprü', 'kopru', 'köprü'],
      ['  Baştaki boşluk', 'bosluk', 'boşluk'],
      ['İSKENDER ile Iğdır ve ığıl', 'igil', 'ığıl'],
      ['Ko\u0308fte ve c\u0327o\u0308rek', 'corek', 'c\u0327o\u0308rek'],
      ['i\u0307ri I\u0307nce söz', 'ince', 'I\u0307nce söz'],
      ['𝒜 işareti 🏰 kale', 'kale', 'kale'],
      ["a ' b", 'b', 'b'],
      ["'köfte", 'kofte', 'köfte'],
    ];
    for (const [text, word, rest] of cases) {
      expect(text.slice(at(text, word)), text).toMatch(new RegExp(`^${rest}`));
    }
  });

  it('baştaki boşluk sayılmaz, iç boşluklar tek sayılır', () => {
    expect([0, 1, 2, 3].map((index) => originalIndex('  ab   c', index))).toEqual([2, 3, 7, 7]);
  });

  it('metnin dışındaki konum metnin sonudur', () => {
    expect(originalIndex('kale', 4)).toBe(4);
    expect(originalIndex('', 0)).toBe(0);
  });

  it('gerçek atlas metinlerinde her sözcüğün başı doğru eşlenir', () => {
    let checked = 0;
    for (const atlas of Object.values(atlasByPlate)) {
      const texts = [
        ...atlas.places.flatMap((place) => [place.hook, place.why]),
        ...atlas.foods.flatMap((food) => [food.hook, food.description]),
        ...atlas.venues.flatMap((venue) => [venue.hook, venue.why, venue.address]),
      ];
      const wrong = texts.filter((text) => {
        if (text === undefined) {
          return false;
        }
        const folded = foldTr(text);
        let position = 0;
        return folded.split(' ').some((word) => {
          checked += 1;
          // Özgün metnin o konumdan sonrası, katlanmış metnin o konumdan sonrasına katlanmalı.
          const matches = foldTr(text.slice(originalIndex(text, position))) === folded.slice(position);
          position += word.length + 1;
          return !matches;
        });
      });
      expect(wrong).toEqual([]);
    }
    expect(checked).toBeGreaterThan(10000);
  });
});

describe('excerptAround', () => {
  it('kısa metinde baştaki eşleşme metnin tamamını verir', () => {
    expect(excerpt('Odun ateşinde pişen köfte.', 'kofte')).toBe('Odun ateşinde pişen köfte.');
  });

  it('uzaktaki eşleşmede baş, uzun metinde son sözcük sınırından kesilir', () => {
    const text =
      "Çarşının arka sokağındaki küçük dükkânda Amca'nın köftesi yıllardır aynı tarifle, meşe kömüründe pişirilir ve yanında ayranla gelir.";
    const result = excerpt(text, 'kofte');
    expect(result).toBe("…dükkânda Amca'nın köftesi yıllardır aynı tarifle, meşe kömüründe pişirilir ve…");
    expect(excerpt(text, 'ayran')).toBe('…pişirilir ve yanında ayranla gelir.');
    expect(excerpt(text, 'carsi').startsWith('Çarşının arka')).toBe(true);
  });

  it('her uzunlukta sınırlar tutar: 80 karakter, eşleşme ilk 25 içinde, kesilen uçta üç nokta', () => {
    for (let before = 0; before < 90; before += 1) {
      for (const after of [0, 1, 20, 54, 55, 56, 79, 120]) {
        for (const filler of ['abc def ', 'x', '🏰']) {
          const text = `${filler.repeat(40).slice(0, before)} KÖFTE${' son'.repeat(40).slice(0, after)}`.trim();
          const result = excerpt(text, 'kofte');
          const label = `${before}/${after}/${filler}`;
          expect(result.length, label).toBeLessThanOrEqual(MAX_EXCERPT_LENGTH);
          expect(result.indexOf('KÖFTE'), label).toBeGreaterThanOrEqual(0);
          expect(result.indexOf('KÖFTE'), label).toBeLessThan(MATCH_WINDOW);
          const body = result.replace(/^…|…$/g, '');
          expect(text.includes(body), label).toBe(true);
          expect(result.startsWith('…'), label).toBe(!text.startsWith(body));
          expect(result.endsWith('…'), label).toBe(!text.endsWith(body));
        }
      }
    }
  });

  it('parçaya sığmayan sözcük harf ortasından bölünmeden kesilir', () => {
    const long = excerpt(`kofte${'🏰'.repeat(60)}`, 'kofte');
    expect(long.length).toBeLessThanOrEqual(MAX_EXCERPT_LENGTH);
    expect(long).toMatch(/^kofte(?:🏰)+…$/u);
    const inner = excerpt(`${'a'.repeat(60)}kofte`, 'kofte');
    expect(inner).toBe('…kofte');
  });
});
