// Katlanmış metinden özgün metne konum eşlemesi ve eşleşmenin çevresinden alınan parça.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index';
import { MAX_EXCERPT_LENGTH, MAX_WORD_LEAD, excerptAround, originalIndex } from './excerpt';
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
  }, 30_000);
});

describe('excerptAround', () => {
  it('kısa metinde baştaki eşleşme metnin tamamını verir', () => {
    expect(excerpt('Köfte odun ateşinde pişer.', 'kofte')).toBe('Köfte odun ateşinde pişer.');
  });

  it('uzaktaki eşleşmede baş, uzun metinde son sözcük sınırından kesilir', () => {
    const text =
      "Çarşının arka sokağındaki küçük dükkânda Amca'nın köftesi yıllardır aynı tarifle, meşe kömüründe pişirilir ve yanında ayranla gelir.";
    const result = excerpt(text, 'kofte');
    expect(result).toBe('…köftesi yıllardır aynı tarifle, meşe kömüründe pişirilir ve yanında ayranla…');
    expect(excerpt(text, 'ayran')).toBe('…ayranla gelir.');
    expect(excerpt(text, 'carsi').startsWith('Çarşının arka')).toBe(true);
  });

  it('parça eşleşmenin sözcüğüyle başlar; önünde bağlam sözcüğü yoktur', () => {
    expect(excerpt('Odun ateşinde pişen köfte.', 'kofte')).toBe('…köfte.');
    expect(excerpt('Bir (köfteli) tabak', 'kofte')).toBe('…(köfteli) tabak');
    expect(excerpt("Usta 'köfte’si meşhur", 'koftesi')).toBe("…'köfte’si meşhur");
  });

  it('sözcüğün ortasındaki eşleşmede sözcüğün başından, baş 12 karakterden uzaksa eşleşmeden başlanır', () => {
    expect(excerpt('Yöre sulukofte sever', 'kofte')).toBe('…sulukofte sever');
    const lead = (length: number) => excerpt(`Bir ${'x'.repeat(length)}kofte var`, 'kofte');
    expect(MAX_WORD_LEAD).toBe(12);
    expect(lead(12)).toBe(`…${'x'.repeat(12)}kofte var`);
    expect(lead(13)).toBe('…kofte var');
    // Metnin ilk sözcüğünde de aynı kural; sözcüğün başı metnin başıysa üç nokta yoktur.
    expect(excerpt(`${'x'.repeat(12)}kofte var`, 'kofte')).toBe(`${'x'.repeat(12)}kofte var`);
    expect(excerpt(`${'x'.repeat(13)}kofte var`, 'kofte')).toBe('…kofte var');
    // Eşleşmenin ilk harfi birleşik aksanlıysa harf bölünmez.
    expect(excerpt(`${'x'.repeat(20)}o\u0308rdek`, 'ordek')).toBe('…o\u0308rdek');
  });

  it('son sözcük ortasından kesilmez', () => {
    const text = `kofte ${'abcdefghi '.repeat(12)}`.trim();
    expect(excerpt(text, 'kofte')).toBe(`kofte${' abcdefghi'.repeat(7)}…`);
  });

  it('her uzunlukta sınırlar tutar: 80 karakter, eşleşme parçanın başında, kesilen uçta üç nokta', () => {
    for (let before = 0; before < 90; before += 1) {
      for (const after of [0, 1, 20, 54, 55, 56, 79, 120]) {
        for (const filler of ['abc def ', 'x', '🏰']) {
          const text = `${filler.repeat(40).slice(0, before)} KÖFTE${' son'.repeat(40).slice(0, after)}`.trim();
          const result = excerpt(text, 'kofte');
          const label = `${before}/${after}/${filler}`;
          expect(result.length, label).toBeLessThanOrEqual(MAX_EXCERPT_LENGTH);
          const body = result.replace(/^…|…$/g, '');
          expect(body.startsWith('KÖFTE'), label).toBe(true);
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
