import { describe, expect, it } from 'vitest';
import {
  buildDetailQuery,
  buildProvinceQuery,
  buildShallowQuery,
  buildSplitChildrenQuery,
  buildSubtreeQuery,
  parseWktPoint,
  qidFromUri,
} from './wikidata.mjs';

describe('parseWktPoint', () => {
  it('önce boylamı, sonra enlemi okur', () => {
    expect(parseWktPoint('Point(39.2264 38.6748)')).toEqual({ lat: 38.6748, lon: 39.2264 });
  });

  it('negatif ve tam sayı değerleri okur', () => {
    expect(parseWktPoint('Point(-3 40)')).toEqual({ lat: 40, lon: -3 });
  });

  it('çözülemeyen metinde null döner', () => {
    expect(parseWktPoint('Point(abc)')).toBeNull();
    expect(parseWktPoint('<http://www.wikidata.org/entity/Q2> Point(1 2)')).toBeNull();
    expect(parseWktPoint(undefined)).toBeNull();
    expect(parseWktPoint('Point(10 95)')).toBeNull();
  });
});

describe('qidFromUri', () => {
  it('varlık adresinden kimliği çıkarır', () => {
    expect(qidFromUri('http://www.wikidata.org/entity/Q42')).toBe('Q42');
  });

  it('kimlik biçimine uymayan değerde null döner', () => {
    expect(qidFromUri('http://www.wikidata.org/entity/P31')).toBeNull();
    expect(qidFromUri('http://www.wikidata.org/entity/Q0')).toBeNull();
    expect(qidFromUri(undefined)).toBeNull();
  });
});

describe('Wikidata sorgu kurucuları', () => {
  it('il öğesi sorgusu', () => {
    expect(buildProvinceQuery('TR-34')).toBe('SELECT ?il WHERE { ?il wdt:P300 "TR-34" . }');
  });

  it('alt ağaç listesi sorgusu', () => {
    expect(buildSubtreeQuery('Q123')).toBe(`SELECT ?item ?coord WHERE {
  ?item wdt:P131* wd:Q123 ;
        wdt:P625 ?coord .
}`);
  });

  it('kök ve doğrudan çocuklar sorgusu', () => {
    expect(buildShallowQuery('Q123')).toBe(`SELECT ?item ?coord WHERE {
  { VALUES ?item { wd:Q123 } } UNION { ?item wdt:P131 wd:Q123 . }
  ?item wdt:P625 ?coord .
}`);
  });

  it('içinde öğe bulunan doğrudan çocuklar sorgusu', () => {
    expect(buildSplitChildrenQuery('Q123')).toBe(`SELECT DISTINCT ?child WHERE {
  ?child wdt:P131 wd:Q123 .
  FILTER EXISTS { ?x wdt:P131 ?child . }
}`);
  });

  it('ayrıntı sorgusu', () => {
    expect(buildDetailQuery(['Q1', 'Q2'])).toBe(`SELECT ?item ?itemLabel ?itemDescription ?instLabel WHERE {
  VALUES ?item { wd:Q1 wd:Q2 }
  OPTIONAL { ?item wdt:P31 ?inst . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "tr,en". }
}`);
  });

  it('geçersiz il kodunda hata fırlatır', () => {
    for (const iso of ['TR-1', 'tr-34', 'TR-34"', 'TR-34 . } #', undefined]) {
      expect(() => buildProvinceQuery(iso)).toThrow(/geçersiz il kodu/);
    }
  });

  it('geçersiz Wikidata kimliğinde hata fırlatır', () => {
    for (const qid of ['Q0', 'Q01', 'P31', 'q1', 'Q1 }', '', undefined]) {
      expect(() => buildSubtreeQuery(qid)).toThrow(/geçersiz Wikidata kimliği/);
      expect(() => buildShallowQuery(qid)).toThrow(/geçersiz Wikidata kimliği/);
      expect(() => buildSplitChildrenQuery(qid)).toThrow(/geçersiz Wikidata kimliği/);
      expect(() => buildDetailQuery(['Q1', qid])).toThrow(/geçersiz Wikidata kimliği/);
    }
  });

  it('boş kimlik öbeğinde hata fırlatır', () => {
    expect(() => buildDetailQuery([])).toThrow();
  });
});
