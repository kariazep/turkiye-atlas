import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createProvinceContains } from '../../src/data/provinceGeometry.ts';
import { isValidDistrictPath, parseDistrictMap } from '../../src/data/districtMap.ts';
import { isValidPathData } from '../../src/data/turkeyMap.ts';
import { signedArea } from '../build-turkey-map.mjs';
import { SIMPLIFY_TOLERANCE, assembleRings, buildDistrictMap, labelPoint, serializeDistrictMap } from './district-geometry.mjs';
import { SAMPLE_BASE, SAMPLE_PLATE, relationOf, sampleResponse } from './district-sample.testHelper.mjs';

const { projection } = JSON.parse(readFileSync('src/data/turkey-map.json', 'utf8'));
const build = (data = sampleResponse(), extra = {}) => buildDistrictMap({ plate: SAMPLE_PLATE, data, projection, ...extra });
const shape = (map, name) => map.districts.find((item) => item.name === name);
const rings = (d) => d.split('Z').filter(Boolean).map((ring) => ring.slice(1).split('L'));
const toPoints = (ring) => ring.map((pair) => pair.split(' ').map(Number));
const area = (d) => rings(d).reduce((total, ring) => total + signedArea(toPoints(ring)), 0);
const points = (d) => new Set(rings(d).flat());
const node = (lat, lon) => ({ lat, lon });

describe('ilçe çizimi', () => {
  it('aynı girdi bayt bayt aynı dosyayı verir; ilişki ve üye sırası sonucu değiştirmez', () => {
    const first = serializeDistrictMap(build().map);
    expect(serializeDistrictMap(build().map)).toBe(first);
    const shuffled = sampleResponse();
    shuffled.elements.reverse();
    for (const element of shuffled.elements) element.members.reverse();
    expect(serializeDistrictMap(build(shuffled).map)).toBe(first);
  });

  it('girdiyi değiştirmez', () => {
    const data = sampleResponse();
    build(data);
    expect(data).toEqual(sampleResponse());
  });

  it('ilin kendi ilçelerini alır, sınırdaş komşu ilçeyi ayıklar', () => {
    const { map, origin } = build();
    expect(map.districts.map((item) => item.name)).toEqual(['Ağın', 'Elazığ Merkez', 'Keban', 'Palu']);
    expect(origin.excludedNeighbors).toEqual([{ name: 'Komşu', relation: 300 }]);
    expect(origin).toMatchObject({ plate: 23, iso: 'TR-23', osmBase: SAMPLE_BASE, provinceRelation: 100, districtCount: 4, warnings: [] });
    expect(origin.districts[0]).toEqual({ name: 'Ağın', relation: 203 });
  });

  it('ortak sınır iki ilçede de aynı noktalardan geçer: ne boşluk ne bindirme', () => {
    const { map } = build();
    const shared = [...points(shape(map, 'Elazığ Merkez').d)].filter((point) => points(shape(map, 'Palu').d).has(point));
    // İki uç ve aradaki girintiler; ayrıntı eşikle azalmıştır.
    expect(shared.length).toBeGreaterThan(5);
    expect(shared.length).toBeLessThan(40);
    const total = map.districts.reduce((sum, item) => sum + area(item.d), 0);
    expect(total).toBeCloseTo(area(map.outline), 6);
  });

  it('dış çizgi yalnızca tek ilçenin yollarından kurulur ve kapalıdır', () => {
    const { map } = build();
    const palu = points(shape(map, 'Palu').d);
    const inner = [...points(shape(map, 'Elazığ Merkez').d)].filter((point) => palu.has(point));
    // Ortak sınırın iki ucu il çizgisindedir, arası değildir.
    expect(inner.filter((point) => points(map.outline).has(point))).toHaveLength(2);
    // Ana kara, Palu'nun adası ve Keban; Ağın'ın çevresi il çizgisinde yoktur.
    expect(rings(map.outline)).toHaveLength(3);
    expect(map.outline).toMatch(/^M.*Z$/);
  });

  it('sadeleştirme yolun uçlarını sabit tutar ve nokta sayısını azaltır', () => {
    const { map } = build();
    const rough = build(sampleResponse(), { tolerance: 0.6 }).map;
    expect(points(rough.outline).size).toBeLessThan(points(map.outline).size);
    const corners = (d) => [...points(shape(rough, 'Palu').d)].filter((point) => points(d).has(point));
    expect(corners(map.outline).length).toBeGreaterThanOrEqual(4);
    // 7 yol × 61 düğümden çok azı kalır.
    expect(points(map.outline).size).toBeLessThan(150);
  });

  it('eşik verilmezse 0,25 birimdir; köken kaydına yazılır', () => {
    expect(SIMPLIFY_TOLERANCE).toBe(0.25);
    expect(build().origin.tolerance).toBe(0.25);
    expect(build().map).toEqual(build(sampleResponse(), { tolerance: 0.25 }).map);
    expect(points(build().map.outline).size).toBeLessThan(points(build(sampleResponse(), { tolerance: 0.15 }).map.outline).size);
  });

  it('yol metni mutlak M, L, Z ve en çok iki ondalıktır', () => {
    const { map } = build();
    for (const d of [map.outline, ...map.districts.map((item) => item.d)]) {
      expect(isValidPathData(d)).toBe(true);
      expect(isValidDistrictPath(d)).toBe(true);
    }
    expect(parseDistrictMap(JSON.parse(serializeDistrictMap(map)), 23)).toEqual(map);
  });

  it('küçük ada atılır, büyük ada ve ilçenin tek halkası kalır', () => {
    expect(rings(shape(build().map, 'Palu').d)).toHaveLength(2);
    const onlySmall = sampleResponse();
    relationOf(onlySmall, 204).members = relationOf(onlySmall, 202).members.filter((member) => member.ref === 11);
    relationOf(onlySmall, 202).members = relationOf(onlySmall, 202).members.filter((member) => member.ref !== 11);
    expect(rings(shape(build(onlySmall, { tolerance: 0.01 }).map, 'Keban').d)).toHaveLength(1);
  });

  it('iç halka ters yönlü yazılır; etiket deliğe düşmez', () => {
    const { map } = build();
    const center = shape(map, 'Elazığ Merkez');
    const [outer, hole] = rings(center.d).map((ring) => signedArea(toPoints(ring)));
    expect(outer).toBeGreaterThan(0);
    expect(hole).toBeLessThan(0);
    const donut = [
      [[0, 0], [10, 0], [10, 10], [0, 10]],
      [[3, 3], [3, 7], [7, 7], [7, 3]],
    ];
    const [x, y] = labelPoint(donut);
    expect(x > 3 && x < 7 && y > 3 && y < 7).toBe(false);
  });

  it('her etiket kendi ilçesinin içindedir ve harita iğneyle aynı birimdedir', () => {
    const { map } = build();
    const contains = createProvinceContains({ projection, provinces: map.districts.map((item, index) => ({ plate: index, d: item.d })) });
    const at = (lat, lon) => map.districts.filter((_, index) => contains(index, lat, lon, 0)).map((item) => item.name);
    expect(at(38.6, 39.3)).toEqual(['Elazığ Merkez']);
    expect(at(38.55, 39.15)).toEqual(['Ağın']);
    expect(at(38.6, 39.8)).toEqual(['Palu']);
    expect(at(39.14, 39.14)).toEqual(['Keban']);
    for (const item of map.districts) {
      const lon = projection.minLon + (item.lx - 8) / (projection.lonScale * projection.scale);
      const lat = projection.maxLat - (item.ly - 8) / projection.scale;
      expect(at(lat, lon)).toEqual([item.name]);
    }
  });

  it('iki kez yazılmış üye yol bir kez sayılır; sınır dışı roldeki yol atlanır ve bildirilir', () => {
    const data = sampleResponse();
    const palu = relationOf(data, 202);
    palu.members.push({ ...palu.members[0] }, { ...palu.members[0], ref: 999, role: 'label' });
    const { map, origin } = build(data);
    expect(map).toEqual(build().map);
    expect(origin.warnings).toEqual(['ilişki 202: yol 999 atlandı (rolü "label")']);
  });

  it('il sınırı ilişkisindeki kopukluk ili düşürmez', () => {
    const data = sampleResponse();
    const province = relationOf(data, 100);
    province.members = province.members.filter((member) => member.ref !== 2);
    expect(build(data).map).toEqual(build().map);
  });
});

describe('bozuk veri', () => {
  it('ilin ilçesinde yol eksikse il yazılmaz; neden ilçeyi, düğümü ve yolları söyler', () => {
    const data = sampleResponse();
    const palu = relationOf(data, 202);
    palu.members = palu.members.filter((member) => member.ref !== 4);
    expect(() => build(data)).toThrow(/^Palu \(ilişki 202\): halka kapanmıyor, 2 açık uç: 38\.3,40\.1 \(yol 3\); 38\.3,39\.5 \(yol 7\)$/);
  });

  it('komşu ilin bozuk ilçesi bu ili etkilemez', () => {
    const data = sampleResponse();
    const neighbor = relationOf(data, 300);
    neighbor.members = [neighbor.members[0], { ...neighbor.members[1], geometry: neighbor.members[1].geometry.slice(0, -1) }];
    const { map, origin } = build(data);
    expect(map).toEqual(build().map);
    expect(origin.excludedNeighbors).toEqual([{ name: 'Komşu', relation: 300 }]);
  });

  it('düğümü eksik yol, adsız ilçe, veri zamanı ya da il ilişkisi olmayan yanıt reddedilir', () => {
    const missingNode = sampleResponse();
    relationOf(missingNode, 201).members[2].geometry[5] = null;
    expect(() => build(missingNode)).toThrow('Elazığ Merkez (ilişki 201): yol 7 geometrisi eksik');
    const unnamed = sampleResponse();
    delete relationOf(unnamed, 203).tags.name;
    expect(() => build(unnamed)).toThrow('adsız (ilişki 203): adı yok');
    expect(() => build({ ...sampleResponse(), osm3s: {} })).toThrow('veri zamanı yok');
    expect(() => build({ ...sampleResponse(), elements: [] })).toThrow('TR-23 için tek il sınırı ilişkisi beklenir, 0 bulundu');
    const noDistricts = sampleResponse();
    noDistricts.elements = noDistricts.elements.filter((element) => element.id === 100 || element.id === 300);
    expect(() => build(noDistricts)).toThrow('TR-23 içinde ilçe sınırı bulunamadı');
  });

  it('içeride eksik ilçe ve bindiren ilçe uyarı verir', () => {
    const gap = sampleResponse();
    gap.elements = gap.elements.filter((element) => element.id !== 203);
    expect(build(gap).origin.warnings).toEqual([expect.stringMatching(/^il çiziminin içinde 1 boşluk var .* ilçe eksik olabilir$/)]);
    const overlap = sampleResponse();
    const palu = relationOf(overlap, 202);
    overlap.elements.push({ ...palu, id: 205, tags: { ...palu.tags, name: 'Palu' } });
    const { warnings } = build(overlap).origin;
    expect(warnings).toContain('yol 7 3 ilçenin sınırında');
    expect(warnings).toContain('"Palu" adında birden çok ilçe var');
    expect(warnings.some((warning) => warning.includes('ilçeler bindirebilir'))).toBe(true);
  });
});

describe('eksik ilçe uyarıları', () => {
  it('il sınırındaki eksik ilçe boşluk bırakmasa da bildirilir', () => {
    const data = sampleResponse();
    data.elements = data.elements.filter((element) => element.id !== 202);
    const { map, origin } = build(data);
    expect(map.districts.map((item) => item.name)).toEqual(['Ağın', 'Elazığ Merkez', 'Keban']);
    expect(origin.warnings).toEqual([expect.stringMatching(/^il sınırının %\d+\.\d kadarı hiçbir ilçenin sınırında değil; ilçe eksik olabilir$/)]);
  });

  it('il ilişkisinin alt birimi olup çizime girmeyen ilişki bildirilir', () => {
    const data = sampleResponse();
    relationOf(data, 100).members.push({ type: 'relation', ref: 777, role: 'subarea' });
    expect(build(data).origin.warnings).toEqual(['il ilişkisinin alt birimlerinden 1 tanesi çizimde yok (ilişki 777)']);
  });
});

describe('halka kurma', () => {
  it('tek düğümde değen iki halkayı ayırır, tek yolluk kapalı halkayı alır', () => {
    const [a, b, c, d, e] = [node(0, 0), node(0, 1), node(1, 1), node(-1, 0), node(-1, -1)];
    const ways = new Map([
      [1, [a, b, c]],
      [2, [a, c]],
      [3, [d, a]],
      [4, [a, e, d]],
      [5, [node(5, 5), node(5, 6), node(6, 6), node(5, 5)]],
    ]);
    const result = assembleRings(ways).map((ring) => ring.map((item) => item.ref).sort());
    expect(result).toEqual([[1, 2], [3, 4], [5]]);
  });
});
