import { describe, expect, it } from 'vitest';
import { buildNameQuery, buildTagPartQueries, buildTagQuery, mergeElements, runTagQueries } from './osm-query.mjs';

describe('buildTagQuery', () => {
  const query = buildTagQuery('TR-23');

  it('il alanını ve etiket ifadelerini içerir', () => {
    expect(query).toContain('[out:json][timeout:180];');
    expect(query).toContain('area["ISO3166-2"="TR-23"]->.il;');
    for (const tag of ['tourism', 'historic', 'natural', 'amenity', 'shop']) {
      expect(query).toContain(`nwr["name"]["${tag}"`);
    }
    expect(query).toContain('nwr["name"]["waterway"="dam"](area.il);');
    expect(query).toContain('nwr["name"]["man_made"="bridge"](area.il);');
    expect(query).toContain('nwr["name"]["landuse"="winter_sports"](area.il);');
    expect(query).toContain('nwr["name"]["leisure"="nature_reserve"](area.il);');
    expect(query.trim().endsWith('out center tags;')).toBe(true);
  });

  it('ada göre düzenli ifade içermez', () => {
    expect(query).not.toContain('["name"~');
    expect(query).not.toContain(',i]');
  });
});

describe('buildNameQuery', () => {
  it('nw[ ile, 300 sn süreyle ve birleştirilmiş parçalarla kurulur', () => {
    const query = buildNameQuery('TR-23', ['Ulu Cami', 'Kur(ş|s)unlu']);
    expect(query).toContain('[out:json][timeout:300];');
    expect(query).toContain('area["ISO3166-2"="TR-23"]->.il;');
    expect(query).toContain('nw["name"~"Ulu Cami|Kur(ş|s)unlu",i](area.il);');
    expect(query).not.toContain('nwr[');
    expect(query.trim().endsWith('out center tags;')).toBe(true);
  });

  it('parça yoksa null döner', () => {
    expect(buildNameQuery('TR-23', [])).toBeNull();
  });
});

describe('mergeElements', () => {
  it('type/id ile tekilleştirir ve ilk görüleni tutar', () => {
    const a = [
      { type: 'node', id: 1, tags: { name: 'A1' } },
      { type: 'way', id: 1, tags: { name: 'W1' } },
    ];
    const b = [
      { type: 'node', id: 1, tags: { name: 'A1-yeni' } },
      { type: 'node', id: 2, tags: { name: 'B2' } },
    ];
    expect(mergeElements(a, b)).toEqual([
      { type: 'node', id: 1, tags: { name: 'A1' } },
      { type: 'way', id: 1, tags: { name: 'W1' } },
      { type: 'node', id: 2, tags: { name: 'B2' } },
    ]);
  });

  it('boş listelerle çalışır', () => {
    expect(mergeElements([], [])).toEqual([]);
  });
});

describe('buildTagPartQueries', () => {
  const parts = buildTagPartQueries('TR-34');

  it('her etiket ifadesi için aynı süreli ayrı bir sorgu kurar', () => {
    expect(parts).toHaveLength(9);
    for (const part of parts) {
      expect(part).toContain('[out:json][timeout:180];');
      expect(part).toContain('area["ISO3166-2"="TR-34"]->.il;');
      expect(part.match(/nwr\[/g)).toHaveLength(1);
      expect(part.trim().endsWith('out center tags;')).toBe(true);
    }
  });

  it('parçalardaki ifadeler birleşik sorgudakilerle aynıdır', () => {
    const statementOf = (query) => query.split('\n').find((line) => line.trim().startsWith('nwr[')).trim();
    const combined = buildTagQuery('TR-34')
      .split('\n')
      .filter((line) => line.trim().startsWith('nwr['))
      .map((line) => line.trim());
    expect(parts.map(statementOf)).toEqual(combined);
  });
});

describe('runTagQueries', () => {
  const MAIN = 'https://ana.example/api/interpreter';
  const BACKUP = 'https://yedek.example/api/interpreter';

  function setup(handler) {
    const queries = [];
    const waits = [];
    const logs = [];
    const promise = runTagQueries({
      iso: 'TR-34',
      runQuery: async (query) => {
        queries.push(query);
        return handler(query, queries.length - 1);
      },
      sleep: async (ms) => void waits.push(ms),
      betweenMs: 5000,
      log: (line) => logs.push(line),
    });
    return { promise, queries, waits, logs };
  }

  it('birleşik sorgu başarılıysa tek istek: mode single', async () => {
    const elements = [{ type: 'node', id: 1 }];
    const { promise, queries, waits } = setup(() => ({ data: { elements }, endpoint: MAIN }));
    expect(await promise).toEqual({ elements, mode: 'single', servers: 'ana.example' });
    expect(queries).toEqual([buildTagQuery('TR-34')]);
    expect(waits).toEqual([]);
  });

  it('birleşik sorgu başarısız, bütün parçalar başarılıysa: mode split, öğeler tekil, beklemeler çağrılır', async () => {
    const parts = buildTagPartQueries('TR-34');
    const { promise, queries, waits, logs } = setup((query, index) => {
      if (index === 0) throw new Error('Overpass sunucularının hiçbiri yanıt veremedi');
      // Her parça kendi öğesini ve ortak bir öğeyi döndürür; ilk iki parça ana, ötekiler yedek sunucudan.
      return {
        data: { elements: [{ type: 'node', id: index }, { type: 'way', id: 999 }] },
        endpoint: index <= 2 ? MAIN : BACKUP,
      };
    });
    const result = await promise;
    expect(result.mode).toBe('split');
    expect(result.servers).toBe('ana.example, yedek.example');
    expect(result.elements).toHaveLength(parts.length + 1);
    expect(result.elements.filter((element) => element.type === 'way')).toHaveLength(1);
    expect(queries).toEqual([buildTagQuery('TR-34'), ...parts]);
    expect(waits).toEqual(Array(parts.length).fill(5000));
    expect(logs[0]).toBe(
      'Etiket sorgusu başarısız (Overpass sunucularının hiçbiri yanıt veremedi); ifadeler ayrı ayrı sorulacak.',
    );
  });

  it('parçalardan biri başarısızsa hangi parçada kaldığını yazan hata fırlatır', async () => {
    const { promise, queries } = setup((query, index) => {
      if (index === 0 || index === 3) throw new Error('HTTP 504');
      return { data: { elements: [] }, endpoint: MAIN };
    });
    await expect(promise).rejects.toThrow(/^parça 3\/9 \(nwr\["name"\]\["natural"~.*HTTP 504$/);
    // Başarısız parçadan sonra istek gönderilmez.
    expect(queries).toHaveLength(4);
  });
});
