import { describe, expect, it } from 'vitest';
import { serifTextWidth } from './stampGeometry';
import { titleWordStyle, widestWordEm } from './titleFit';

describe('widestWordEm', () => {
  it('tek sözcüklü adın em genişliğidir; yukarı yuvarlanır, gerçeğin altına inmez', () => {
    for (const name of ['Rize', 'Kahramanmaraş', 'Afyonkarahisar', 'Gümüşhane']) {
      const exact = serifTextWidth(name, 1);
      expect(widestWordEm(name), name).toBeGreaterThanOrEqual(exact);
      expect(widestWordEm(name) - exact, name).toBeLessThan(0.01);
    }
  });

  it('çok sözcüklü adda en geniş sözcüğü ölçer, bütün adı değil', () => {
    expect(widestWordEm('Uzunca Ad')).toBe(widestWordEm('Uzunca'));
    expect(widestWordEm('Ad  Uzunca')).toBe(widestWordEm('Uzunca'));
  });
});

describe('titleWordStyle', () => {
  it('genişliği birimsiz CSS değişkeni olarak verir', () => {
    expect(titleWordStyle('Kahramanmaraş')).toEqual({ '--title-word-em': widestWordEm('Kahramanmaraş') });
  });
});
