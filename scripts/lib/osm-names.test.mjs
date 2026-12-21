import { describe, expect, it } from 'vitest';
import { parseNameFragments } from './osm-names.mjs';

describe('parseNameFragments', () => {
  it('yorumları ve boş satırları atlar, satırları kırpar', () => {
    const text = '# açıklama\n\nUlu Cami\n  Kur(ş|s)unlu  \r\n# başka yorum\nSara ?hatun\n';
    expect(parseNameFragments(text)).toEqual(['Ulu Cami', 'Kur(ş|s)unlu', 'Sara ?hatun']);
  });

  it('yalnızca yorumdan oluşan metinde boş dizi döner', () => {
    expect(parseNameFragments('# yalnız yorum\n\n')).toEqual([]);
  });

  it('çift tırnağı satır numarasıyla reddeder', () => {
    expect(() => parseNameFragments('Ulu Cami\nKöprü"x')).toThrow(/2\. satır.*çift tırnak/);
  });

  it('ters eğik çizgiyi reddeder', () => {
    expect(() => parseNameFragments('Ulu\\sCami')).toThrow(/1\. satır.*ters eğik çizgi/);
  });

  it('köşeli parantezi reddeder', () => {
    expect(() => parseNameFragments('# yorum\nKur[şs]unlu')).toThrow(/2\. satır.*köşeli parantez/);
  });
});
