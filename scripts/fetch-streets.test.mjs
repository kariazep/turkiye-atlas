// Yol çekimi ve ters arama: sahte fetch ve sahte bekleme ile; gerçek ağa çıkılmaz.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { distanceKm, KM_PER_DEGREE } from '../src/lib/distance.ts';
import { buildQuery, rootPattern, run } from './fetch-streets.mjs';

const LAT_M = 1 / (KM_PER_DEGREE * 1000);
let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'sokak-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const venue = (id, address, extra = {}) => ({ id, name: id, district: 'Seyhan', address, lat: null, lon: null, ...extra });
const input = (provinces) => () => ({
  pairs: provinces.map(([plate, venues]) => ({ atlas: { province: plate, places: [], venues, foods: [] }, extract: { elements: [] } })),
  provinces: provinces.map(([plate]) => ({ plate, name: `İl ${plate}` })),
  rows: [],
  districtStatus: () => 'icinde',
});

// Sokağın iki köşesi: (39, 32)'den doğuya "length" metre; "north" kadar kuzeyde.
const geometry = (north = 0, length = 200) => [
  { lat: 39 + north * LAT_M, lon: 32 },
  { lat: 39 + north * LAT_M, lon: 32 + (length * LAT_M) / Math.cos((39 * Math.PI) / 180) },
];
const element = (id, tags, geom = geometry()) => ({ type: 'way', id, tags: { highway: 'residential', ...tags }, geometry: geom });

const jsonResponse = (body, status = 200) => ({ ok: status === 200, status, text: async () => JSON.stringify(body) });

// Sırayla verilen yanıtlar; istekler kaydedilir. Fazla istek test hatasıdır.
function fakeFetch(...responses) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    const response = responses[calls.length - 1];
    if (!response) throw new Error('beklenmeyen istek');
    return response;
  };
  return { fetchImpl, calls };
}

async function fetchStreets(args, read, fetchImpl) {
  const waits = [];
  const lines = [];
  const code = await run([...args, '--sokak-dizini', dir], {
    read,
    fetchImpl,
    sleepImpl: async (ms) => waits.push(ms),
    log: (line) => lines.push(line),
  });
  return { code, waits, output: lines.join('\n') };
}

const readSokak = (plate) => JSON.parse(readFileSync(join(dir, `${plate}.json`), 'utf8'));
const readCache = () => JSON.parse(readFileSync(join(dir, 'ters-arama.json'), 'utf8'));
const queryOf = ({ options }) => options.body.get('data');

describe('süzgeç ve sorgu', () => {
  const matches = (root, name) => new RegExp(rootPattern(root), 'i').test(name);

  it('noktalı, tireli ve Türkçe harfli adları geçirir', () => {
    expect(matches('4 okul', '4. Okul Sokak')).toBe(true);
    expect(matches('prof dr nusret fisek', 'Prof.Dr. Nusret Fişek Caddesi')).toBe(true);
    expect(matches('53 7', '53-7. Sokak')).toBe(true);
    expect(matches('inonu', 'İnönü Caddesi')).toBe(true);
    expect(matches('aydin mugla', 'Aydın - Muğla Yolu')).toBe(true);
  });

  it('rakam kökü başka sayının parçasını getirmez', () => {
    expect(matches('1', '1466. Sokak')).toBe(false);
    expect(matches('1', '21. Sokak')).toBe(false);
    expect(matches('1', '1. Sokak')).toBe(true);
    expect(matches('1', 'Sokak 1')).toBe(true);
  });

  it('düzenli ifade özel karakterleri kaçırılır', () => {
    expect(matches('a+', 'a+')).toBe(true);
    expect(matches('a+', 'aaa')).toBe(false);
  });

  it('üç etiketi de süzer', () => {
    const query = buildQuery('TR-06', ['lale', 'gul']);
    expect(query).toContain('[out:json][timeout:180];');
    expect(query).toContain('area["ISO3166-2"="TR-06"]->.il;');
    for (const tag of ['name', 'alt_name', 'old_name']) {
      expect(query).toContain(`way["highway"]["${tag}"~"${rootPattern('lale')}|${rootPattern('gul')}",i](area.il);`);
    }
    expect(query).toContain('out tags geom;');
  });
});

describe('npm run fetch:streets', () => {
  const atlas = [
    [
      1,
      [
        venue('1-aday', 'Lale Sokak No:1'),
        venue('1-konumlu', 'Menekşe Caddesi', { lat: 39, lon: 32 }),
        venue('1-yaklasik', 'Papatya Bulvarı', { approx: { lat: 39, lon: 32, radius: 5 } }),
      ],
    ],
    [2, [venue('2-aday', 'Gül Sokak')]],
  ];

  it('aday, approx ve sınama köklerini sorar; yalnız eşleşen yolu ve kök sayısını yazar; iller arası 90 sn bekler', async () => {
    const first = {
      elements: [
        element(1, { name: 'Lale Sokak' }),
        element(2, { name: 'Lale Caddesi' }),
        element(3, { name: 'Lale' }),
        element(4, { name: 'Lale Sokak', highway: 'construction' }),
        element(5, { name: 'Zambak Sokak', alt_name: 'Menekşe Caddesi' }),
      ],
    };
    const { fetchImpl, calls } = fakeFetch(jsonResponse(first), jsonResponse({ elements: [] }));
    const { code, waits } = await fetchStreets([], input(atlas), fetchImpl);
    expect(code).toBe(0);
    expect(waits).toEqual([90_000]);
    expect(calls).toHaveLength(2);
    for (const root of ['lale', 'menekse', 'papatya']) expect(queryOf(calls[0])).toContain(rootPattern(root));
    expect(calls[0].options.headers['User-Agent']).toBe('turkiye-atlasi-veri/0.1');
    const file = readSokak(1);
    expect(file.attribution).toBe('© OpenStreetMap katkıda bulunanlar, ODbL 1.0');
    expect(file.fetchedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(file.roots).toEqual([
      { root: 'lale', family: 'sokak', rootOnly: 2 },
      { root: 'menekse', family: 'cadde', rootOnly: 0 },
      { root: 'papatya', family: 'bulvar', rootOnly: 0 },
    ]);
    expect(file.ways.map((item) => item.id)).toEqual(['way/1', 'way/5']);
    expect(file.ways[0]).toEqual({ id: 'way/1', highway: 'residential', name: 'Lale Sokak', points: geometry().map((p) => [p.lat, p.lon]) });
  });

  it('bütün sokakları listede olan il yeniden çekilmez; eksiği olan çekilir; --force hepsini çeker', async () => {
    const empty = () => jsonResponse({ elements: [] });
    await fetchStreets([], input(atlas), fakeFetch(empty(), empty()).fetchImpl);
    const again = fakeFetch();
    expect((await fetchStreets([], input(atlas), again.fetchImpl)).code).toBe(0);
    expect(again.calls).toHaveLength(0);

    const added = [atlas[0], [2, [venue('2-aday', 'Gül Sokak'), venue('2-yeni', 'Nergis Sokak')]]];
    const missing = fakeFetch(empty());
    await fetchStreets([], input(added), missing.fetchImpl);
    expect(missing.calls).toHaveLength(1);
    expect(queryOf(missing.calls[0])).toContain('TR-02');
    expect(readSokak(2).roots.map(({ root }) => root)).toEqual(['gul', 'nergis']);

    const forced = fakeFetch(empty());
    await fetchStreets(['--force', '--plates', '1'], input(added), forced.fetchImpl);
    expect(forced.calls).toHaveLength(1);
  });

  it('boş yanıt: dolu dosyanın üstüne yazılmaz, uyarı verilir', async () => {
    await fetchStreets(['--plates', '1'], input(atlas), fakeFetch(jsonResponse({ elements: [element(1, { name: 'Lale Sokak' })] })).fetchImpl);
    const before = readFileSync(join(dir, '1.json'), 'utf8');
    const { code, output } = await fetchStreets(['--plates', '1', '--force'], input(atlas), fakeFetch(jsonResponse({ elements: [] })).fetchImpl);
    expect(code).toBe(0);
    expect(output).toContain('1: 0 yol geldi');
    expect(readFileSync(join(dir, '1.json'), 'utf8')).toBe(before);
  });

  it('boş yanıt: dosya yoksa ya da yolsuzsa yazılır, uyarı yine verilir', async () => {
    for (const args of [['--plates', '2'], ['--plates', '2', '--force']]) {
      const { output } = await fetchStreets(args, input(atlas), fakeFetch(jsonResponse({ elements: [] })).fetchImpl);
      expect(output).toContain('2: 0 yol geldi');
      expect(readSokak(2)).toMatchObject({ roots: [{ root: 'gul' }], ways: [] });
    }
  });

  it('sunucu başına 90 sn arayla yeniden dener; il düşerse durur, çekilen il kalır', async () => {
    const busy = () => jsonResponse({}, 429);
    const { fetchImpl, calls } = fakeFetch(jsonResponse({ elements: [] }), busy(), busy(), busy(), busy(), busy(), busy());
    const { code, waits, output } = await fetchStreets([], input(atlas), fetchImpl);
    expect(code).toBe(1);
    expect(calls).toHaveLength(7);
    // İller arası bekleme, sonra her sunucuda iki yeniden deneme.
    expect(waits).toEqual([90_000, 90_000, 90_000, 90_000, 90_000]);
    expect(output).toContain('Hata:');
    expect(existsSync(join(dir, '1.json'))).toBe(true);
    expect(existsSync(join(dir, '2.json'))).toBe(false);
  });

  it.each([[['--jsn']], [['--sinama']], [['--reverse', '--force']], [['--plates', '0']]])('%o: hata verir, istek göndermez', async (args) => {
    const { fetchImpl, calls } = fakeFetch();
    expect((await fetchStreets(args, input(atlas), fetchImpl)).code).toBe(1);
    expect(calls).toHaveLength(0);
  });
});

describe('npm run fetch:streets -- --reverse', () => {
  const roots = [
    { root: 'lale', family: 'sokak', rootOnly: 0 },
    { root: 'gul', family: 'sokak', rootOnly: 0 },
    { root: 'uzun', family: 'sokak', rootOnly: 0 },
  ];
  const stored = (id, name, north, length) => ({
    id: `way/${id}`,
    highway: 'residential',
    name,
    points: geometry(north, length).map((p) => [p.lat, p.lon]),
  });
  const ways = [stored(1, 'Lale Sokak', 0), stored(2, 'Gül Sokak', 3000), stored(3, 'Uzun Sokak', 6000, 3000)];
  const atlas = [
    [
      1,
      [
        venue('1-aday', 'Reşatbey Mahallesi, Lale Sokak'),
        venue('1-komsu', 'Reşatbey Mahallesi, Lale Sokak No:5'),
        venue('1-mahallesiz', 'Gül Sokak'),
        venue('1-uzun', 'Reşatbey Mahallesi, Uzun Sokak'),
        venue('1-sinama', 'Toros Mahallesi, Gül Sokak', { lat: 39.03, lon: 32 }),
      ],
    ],
  ];
  beforeEach(() => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, '1.json'), JSON.stringify({ attribution: 'x', fetchedOn: '2026-12-31', roots, ways }));
  });
  const answer = (address = { suburb: 'Reşatbey' }) => jsonResponse({ address });

  it('yalnız koşulu tutan aday sorulur; aynı nokta bir kez; yanıt diske yazılır', async () => {
    const { fetchImpl, calls } = fakeFetch(answer());
    expect((await fetchStreets(['--reverse'], input(atlas), fetchImpl)).code).toBe(0);
    expect(calls).toHaveLength(1);
    const url = new URL(calls[0].url);
    expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/reverse');
    expect([...url.searchParams.keys()].sort()).toEqual(['accept-language', 'addressdetails', 'format', 'lat', 'lon', 'zoom']);
    expect(url.searchParams.get('zoom')).toBe('18');
    expect(url.searchParams.get('accept-language')).toBe('tr');
    expect(calls[0].options.headers['User-Agent']).toBe('turkiye-atlasi-veri/0.1');
    const cache = readCache();
    expect(cache.attribution).toBe('© OpenStreetMap katkıda bulunanlar, ODbL 1.0');
    expect(Object.keys(cache.records)).toEqual(['1-aday', '1-komsu']);
    expect(cache.records['1-aday']).toEqual({
      lat: Number(url.searchParams.get('lat')),
      lon: Number(url.searchParams.get('lon')),
      fetchedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      address: { suburb: 'Reşatbey' },
    });
  });

  it('--sinama sınama kayıtlarını da sorar; istekler arası en az 1,5 sn', async () => {
    const { fetchImpl, calls } = fakeFetch(answer(), answer());
    const { waits } = await fetchStreets(['--reverse', '--sinama'], input(atlas), fetchImpl);
    expect(calls).toHaveLength(2);
    expect(waits).toEqual([1500]);
    expect(Object.keys(readCache().records)).toContain('1-sinama');
  });

  it('30 m altı kayan nokta (25 m de) sorulmaz; 30 m ve üstü kayan bir kez sorulur ve sayılır', async () => {
    await fetchStreets(['--reverse'], input(atlas), fakeFetch(answer()).fetchImpl);
    const asked = readCache();
    const shift = (meters) => {
      const records = Object.fromEntries(Object.entries(asked.records).map(([id, entry]) => [id, { ...entry, lat: entry.lat + meters * LAT_M }]));
      writeFileSync(join(dir, 'ters-arama.json'), JSON.stringify({ ...asked, records }));
    };
    shift(25);
    const near = fakeFetch();
    await fetchStreets(['--reverse'], input(atlas), near.fetchImpl);
    expect(near.calls).toHaveLength(0);
    shift(31);
    const far = fakeFetch(answer());
    const { output } = await fetchStreets(['--reverse'], input(atlas), far.fetchImpl);
    expect(far.calls).toHaveLength(1);
    expect(output).toContain('kaymış: 1');
  });

  it('approx taşıyan kaydın kayan noktası sorulur', async () => {
    const approx = [[1, [venue('1-yaklasik', 'Reşatbey Mahallesi, Lale Sokak', { approx: { lat: 39, lon: 32, radius: 100 } })]]];
    writeFileSync(
      join(dir, 'ters-arama.json'),
      JSON.stringify({ attribution: 'x', records: { '1-yaklasik': { lat: 39.001, lon: 32, fetchedOn: '2026-12-31', address: {} } } }),
    );
    const { fetchImpl, calls } = fakeFetch(answer());
    await fetchStreets(['--reverse'], input(approx), fetchImpl);
    expect(calls).toHaveLength(1);
    const sent = { lat: Number(new URL(calls[0].url).searchParams.get('lat')), lon: Number(new URL(calls[0].url).searchParams.get('lon')) };
    expect(distanceKm(sent, { lat: 39, lon: 32 }) * 1000).toBeLessThan(105);
  });

  it('200 dışı ilk yanıtta durur; önceki yanıtlar diskte kalır', async () => {
    const { fetchImpl, calls } = fakeFetch(answer(), jsonResponse({}, 429));
    const { code, output } = await fetchStreets(['--reverse', '--sinama'], input(atlas), fetchImpl);
    expect(code).toBe(1);
    expect(calls).toHaveLength(2);
    expect(output).toContain('429');
    expect(Object.keys(readCache().records)).toEqual(['1-aday', '1-komsu']);
  });

  it.each([204, 301, 500])('200 olmayan her durum (%i) durdurur', async (status) => {
    const response = { ok: status < 300, status, text: async () => JSON.stringify({ address: {} }) };
    const { fetchImpl, calls } = fakeFetch(response);
    const { code, output } = await fetchStreets(['--reverse', '--sinama'], input(atlas), fetchImpl);
    expect(code).toBe(1);
    expect(calls).toHaveLength(1);
    expect(output).toContain(`HTTP ${status}`);
    expect(existsSync(join(dir, 'ters-arama.json'))).toBe(false);
  });

  it('adres bulamayan yanıt boş adresle saklanır; adressiz başka yanıtta durur', async () => {
    const none = fakeFetch(jsonResponse({ error: 'Unable to geocode' }), jsonResponse({}));
    const { code } = await fetchStreets(['--reverse', '--sinama'], input(atlas), none.fetchImpl);
    expect(code).toBe(1);
    expect(readCache().records['1-aday'].address).toEqual({});
    expect(readCache().records['1-sinama']).toBeUndefined();
  });
});
