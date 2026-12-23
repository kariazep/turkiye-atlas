import { describe, expect, it } from 'vitest';
import { MAX_REQUESTS_PER_PROVINCE, fetchDistrictData } from './district-fetch.mjs';
import { buildDistrictIdsQuery, buildDistrictQuery, buildProvinceMembersQuery, buildRelationsQuery, buildSubareaQuery } from './district-query.mjs';
import { relationOf, sampleResponse } from './district-sample.testHelper.mjs';

const MAIN = 'https://ana.example/api/interpreter';
const BACKUP = 'https://yedek.example/api/interpreter';
const PLATE = 23;
const AREA = buildDistrictQuery(PLATE);
const SUBAREA = buildSubareaQuery(PLATE);
const MEMBERS = buildProvinceMembersQuery(PLATE);
const IDS = buildDistrictIdsQuery(PLATE);

const reply = (status, body) => ({ ok: status === 200, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
const DOWN = reply(502, 'Bad Gateway');

// Örnek yanıtın il ilişkisine verilen ilçeleri "subarea" üyesi yapar.
function sampleWith(subareas) {
  const data = sampleResponse();
  const province = relationOf(data, 100);
  province.members = [...province.members.filter((member) => member.type === 'way'), ...subareas.map((ref) => ({ type: 'relation', ref, role: 'subarea' }))];
  return data;
}

// "rel(id:…)" sorgusuna örnekteki ilişkilerle yanıt.
function relationsReply(query, data, base = data.osm3s.timestamp_osm_base) {
  const ids = /rel\(id:([\d,]+)\)/.exec(query)[1].split(',').map(Number);
  return reply(200, { osm3s: { timestamp_osm_base: base }, elements: data.elements.filter((element) => ids.includes(element.id)) });
}

async function run(answer) {
  const calls = [];
  const waits = [];
  const logs = [];
  const promise = fetchDistrictData({
    plate: PLATE,
    endpoints: [MAIN, BACKUP],
    fetchImpl: async (url, init) => {
      const query = init.body.get('data');
      calls.push({ url, query });
      return answer(query, url, calls.length);
    },
    sleepImpl: async (ms) => void waits.push(ms),
    log: (line) => logs.push(line),
  });
  const outcome = await promise.then(
    (result) => ({ result }),
    (error) => ({ error }),
  );
  return { ...outcome, calls, waits, logs };
}

describe('ilçe sorguları', () => {
  it('birinci biçim il sınırını ISO koduyla, ilçeleri hem alanla hem il sınırındaki yollarla ister', () => {
    expect(buildDistrictQuery(4)).toBe(`[out:json][timeout:180];
rel["boundary"="administrative"]["admin_level"="4"]["ISO3166-2"="TR-04"]->.il;
area["ISO3166-2"="TR-04"]->.alan;
way(r.il)->.sinir;
(
  .il;
  rel["boundary"="administrative"]["admin_level"="6"](area.alan);
  rel["boundary"="administrative"]["admin_level"="6"](bw.sinir);
);
out geom;`);
  });

  it('ikinci biçim ilçeleri il ilişkisinin üyelerinden alır', () => {
    expect(buildSubareaQuery(4)).toBe(`[out:json][timeout:90];
rel["boundary"="administrative"]["admin_level"="4"]["ISO3166-2"="TR-04"]->.il;
(
  .il;
  rel(r.il:"subarea");
);
out geom;`);
  });

  it('üçüncü biçim önce üyeleri ya da kimlikleri, sonra verilen ilişkilerin geometrisini ister', () => {
    expect(buildProvinceMembersQuery(4)).toBe(`[out:json][timeout:60];
rel["boundary"="administrative"]["admin_level"="4"]["ISO3166-2"="TR-04"];
out body;`);
    expect(buildDistrictIdsQuery(4)).toBe(`[out:json][timeout:60];
rel["boundary"="administrative"]["admin_level"="4"]["ISO3166-2"="TR-04"]->.il;
area["ISO3166-2"="TR-04"]->.alan;
way(r.il)->.sinir;
(
  rel["boundary"="administrative"]["admin_level"="6"](area.alan);
  rel["boundary"="administrative"]["admin_level"="6"](bw.sinir);
);
out ids;`);
    expect(buildRelationsQuery([5, 7])).toBe('[out:json][timeout:60];\nrel(id:5,7);\nout geom;');
  });
});

describe('ilçe verisinin alınması', () => {
  it('birinci biçim tutarsa tek istek gider', async () => {
    const { result, calls, waits, logs } = await run(() => reply(200, sampleResponse()));
    expect(result).toEqual({ data: sampleResponse(), server: 'ana.example', queryMode: 'area' });
    expect(calls).toEqual([{ url: MAIN, query: AREA }]);
    expect(waits).toEqual([]);
    expect(logs).toEqual(['TR-23: sorgunun "area" biçimi yanıtlandı (ana.example; toplam 1 istek).']);
  });

  it('birinci biçim bütün sunucularda düşerse kısa beklemeyle ikincisi denenir', async () => {
    const { result, calls, waits, logs } = await run((query) => (query === AREA ? DOWN : reply(200, sampleResponse())));
    expect(result).toMatchObject({ server: 'ana.example', queryMode: 'subarea' });
    expect(calls.map((call) => call.query)).toEqual([AREA, AREA, AREA, AREA, SUBAREA]);
    expect(waits).toEqual([15_000, 15_000, 12_000]);
    expect(logs.some((line) => line.startsWith('TR-23: sorgunun "area" biçimi başarısız') && line.includes('HTTP 502: Bad Gateway'))).toBe(true);
    expect(logs.at(-1)).toBe('TR-23: sorgunun "subarea" biçimi yanıtlandı (ana.example; toplam 5 istek).');
  });

  it('il ya da ilçe ilişkisi olmayan yanıt başarısız sayılır', async () => {
    const onlyProvince = sampleResponse();
    onlyProvince.elements = onlyProvince.elements.slice(0, 1);
    const { result, logs } = await run((query) => {
      if (query === AREA) return reply(200, { ...sampleResponse(), elements: [] });
      if (query === SUBAREA) return reply(200, onlyProvince);
      return query === MEMBERS ? reply(200, sampleWith([201, 202])) : relationsReply(query, sampleResponse());
    });
    expect(result.queryMode).toBe('split');
    expect(logs).toContain('TR-23: sorgunun "area" biçimi başarısız: yanıtta il ilişkisi yok');
    expect(logs).toContain('TR-23: sorgunun "subarea" biçimi başarısız: yanıtta ilçe ilişkisi yok');
  });

  it('üçüncü biçim parçaları tek yanıtta birleştirir; yanıt veren sunucu öne alınır, veri zamanı en eskisidir', async () => {
    const data = sampleWith([204, 201, 203, 202]);
    const { result, calls, waits } = await run((query, url) => {
      if (query === AREA || query === SUBAREA || url === MAIN) return DOWN;
      if (query === MEMBERS) return reply(200, data);
      return relationsReply(query, data, query.includes('id:100') ? '2026-12-20T00:05:00Z' : '2026-12-20T00:01:00Z');
    });
    expect(result).toMatchObject({ server: 'yedek.example', queryMode: 'split' });
    expect(result.data.osm3s.timestamp_osm_base).toBe('2026-12-20T00:01:00Z');
    expect(result.data.elements).toEqual(data.elements.filter((element) => element.id !== 300));
    expect(calls.slice(8)).toEqual([
      { url: MAIN, query: MEMBERS },
      { url: MAIN, query: MEMBERS },
      { url: BACKUP, query: MEMBERS },
      { url: BACKUP, query: buildRelationsQuery([100]) },
      { url: BACKUP, query: buildRelationsQuery([201, 202, 203, 204]) },
    ]);
    expect(waits.slice(-2)).toEqual([5_000, 5_000]);
  });

  it('il ilişkisinin "subarea" üyesi yoksa ilçe kimlikleri aranır', async () => {
    const data = sampleWith([]);
    const { result, calls } = await run((query) => {
      if (query === AREA || query === SUBAREA) return DOWN;
      if (query === MEMBERS) return reply(200, data);
      if (query === IDS) return reply(200, { elements: [203, 201, 300, 202, 204].map((id) => ({ type: 'relation', id })) });
      return relationsReply(query, data);
    });
    expect(result.data.elements).toEqual(data.elements);
    expect(calls.slice(8).map((call) => call.query)).toEqual([MEMBERS, IDS, buildRelationsQuery([100]), buildRelationsQuery([201, 202, 203, 204, 300])]);
  });

  it('parçada istenen ilişkilerden biri gelmezse eksik veri döndürülmez', async () => {
    const data = sampleWith([201, 202, 999]);
    const { result, error } = await run((query) => {
      if (query === AREA || query === SUBAREA) return DOWN;
      return query === MEMBERS ? reply(200, data) : relationsReply(query, data);
    });
    expect(result).toBeUndefined();
    expect(error.message).toContain('[split] parça 2/2: yanıtta eksik ilişki: 999');
  });

  it('hepsi düşerse neden üç biçimi de sayar', async () => {
    const { error, calls } = await run(() => DOWN);
    expect(error.message).toMatch(/^üç sorgu biçimi de başarısız \(12 istek\): \[area\] .*\[subarea\] .*\[split\] .*ana\.example: HTTP 502/);
    expect(calls).toHaveLength(12);
  });

  it('il başına istek sayısı sınırı aşmaz', async () => {
    // Her parça ancak son denemede yanıtlanır.
    const data = sampleWith(Array.from({ length: 90 }, (_, index) => 1000 + index));
    data.elements.push(...Array.from({ length: 90 }, (_, index) => ({ type: 'relation', id: 1000 + index })));
    const tries = new Map();
    const { error, calls } = await run((query) => {
      tries.set(query, (tries.get(query) ?? 0) + 1);
      if (query === AREA || query === SUBAREA || tries.get(query) < 4) return DOWN;
      return query === MEMBERS ? reply(200, data) : relationsReply(query, data);
    });
    expect(error.message).toContain('il başına istek sınırı (24) doldu');
    expect(calls.length).toBeLessThanOrEqual(MAX_REQUESTS_PER_PROVINCE);
  });
});
