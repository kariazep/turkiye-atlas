import { describe, expect, it } from 'vitest';
import { fakeClock } from './fakeClock.testHelper.mjs';
import { fakeOverpass, idsInQuery, osmElement } from './fakeOverpass.testHelper.mjs';
import { OSM_BUDGET_MS, checkOsm, closedTag, parseCandidates } from './osm.mjs';

const POINT = { lat: 38.7, lon: 39.25 };
// 0,001 enlem derecesi yaklaşık 111 metredir.
const north = (degrees) => ({ lat: POINT.lat + degrees, lon: POINT.lon });

function candidate(id, osm, extra = {}) {
  return { key: `yer:23-${id}`, osm, fetchedOn: '2026-12-12', name: 'Harput Kalesi', ...POINT, nameMatches: true, shared: false, ...extra };
}
const same = (osm, extra = {}) => osmElement(osm, { ...POINT, tags: { name: 'Harput Kalesi', ...extra } });

async function run(candidates, elements, { answer, names, log } = {}) {
  const { clock, run: play, elapsed } = fakeClock();
  const server = fakeOverpass(elements, { now: elapsed, answer });
  const atlasNames = names ?? new Map(candidates.map(({ key }) => [key, 'Harput Kalesi']));
  const result = await play(checkOsm({ candidates, names: atlasNames, clock, fetchImpl: server.fetchImpl, log }));
  return { result, calls: server.calls, elapsed: elapsed() };
}

// Yüzde 10 sınırına takılmayacak kadar düzgün öğe.
const FILLER = Array.from({ length: 20 }, (_, index) => candidate(`dolgu-${index}`, `node/${1000 + index}`));
const FILLER_ELEMENTS = FILLER.map(({ osm }) => same(osm));

async function findingsOf(row, element) {
  const { result } = await run([row, ...FILLER], [...FILLER_ELEMENTS, ...(element ? [element] : [])]);
  expect(result.status).toBe('read');
  return result.findings;
}

describe('OpenStreetMap bulguları', () => {
  it('değişmeyen öğe bulgu vermez', async () => {
    expect(await findingsOf(candidate('kale', 'way/1'), same('way/1'))).toEqual([]);
  });

  it('yanıtta olmayan öğe bulgudur', async () => {
    expect(await findingsOf(candidate('kale', 'way/1'))).toEqual([{ record: 'yer:23-kale', reason: 'missing' }]);
  });

  it('kullanım dışı etiketi alan öğe bulgudur; etiketin değeri sonuca girmez', async () => {
    const element = same('way/1', { 'disused:amenity': '<!-- @biri -->' });
    expect(await findingsOf(candidate('kale', 'way/1'), element)).toEqual([{ record: 'yer:23-kale', reason: 'closed', tag: 'disused' }]);
  });

  it('kapanma, kaydın türüne göre ölçülür', async () => {
    const element = same('way/1', { 'disused:amenity': 'restaurant', tourism: 'attraction' });
    expect(await findingsOf(candidate('han', 'way/1', { key: 'mekan:23-han' }), element)).toEqual([{ record: 'mekan:23-han', reason: 'closed', tag: 'disused' }]);
    expect(await findingsOf(candidate('han', 'way/1'), element)).toEqual([]);
  });

  it('200 metreden çok kayan öğe metresiyle bulgudur, daha az kayan değildir', async () => {
    const row = candidate('kale', 'way/1');
    const moved = (degrees) => osmElement('way/1', { ...north(degrees), tags: { name: 'Harput Kalesi' } });
    expect(await findingsOf(row, moved(0.0017))).toEqual([]);
    expect(await findingsOf(row, moved(0.0019))).toEqual([{ record: 'yer:23-kale', reason: 'moved', meters: 211 }]);
  });

  it('adı artık uymayan öğe bulgudur; yeni ad sonuca girmez', async () => {
    const element = same('way/1', { name: 'Yeni Ad' });
    expect(await findingsOf(candidate('kale', 'way/1'), element)).toEqual([{ record: 'yer:23-kale', reason: 'renamed' }]);
  });

  it('ad, kimlik eşlemesindeki kuralla karşılaştırılır: yazımı değişen ya da uzayan ad değişmiş sayılmaz', async () => {
    expect(await findingsOf(candidate('kale', 'way/1'), same('way/1', { name: 'HARPUT KALESİ (İç Kale)' }))).toEqual([]);
  });

  it('adı baştan uymayan aday ad değişikliği vermez', async () => {
    const row = candidate('kale', 'way/1', { name: 'Süt Kalesi', nameMatches: false });
    expect(await findingsOf(row, same('way/1', { name: 'Yeni Ad' }))).toEqual([]);
  });

  it('atlastaki ad düzeltildiyse, haritadaki aynı ad değişmiş sayılmaz', async () => {
    const row = candidate('kale', 'way/1', { name: 'Süt Kalesi' });
    expect(await findingsOf(row, same('way/1', { name: 'Süt Kalesi' }))).toEqual([]);
  });

  it('bir öğede birden çok neden ayrı ayrı bulunur', async () => {
    const element = osmElement('way/1', { ...north(0.01), tags: { abandoned: 'yes' } });
    const findings = await findingsOf(candidate('kale', 'way/1'), element);
    expect(findings.map(({ reason }) => reason)).toEqual(['closed', 'moved', 'renamed']);
  });
});

describe('kullanım dışı etiketleri', () => {
  const yer = (tags) => closedTag(tags, 'yer');
  const mekan = (tags) => closedTag(tags, 'mekan');

  it.each(['disused', 'abandoned', 'demolished', 'razed', 'removed', 'was', 'destroyed'])('%s hem ön ek hem =yes olarak yakalanır', (tag) => {
    expect(yer({ [`${tag}:tourism`]: 'museum', building: 'yes', name: 'Müze' })).toBe(tag);
    expect(mekan({ [`${tag}:amenity`]: 'cafe' })).toBe(tag);
    expect(yer({ [tag]: 'yes', tourism: 'museum' })).toBe(tag);
    expect(yer({ [tag]: 'no', [`${tag}:tourism`]: 'no' })).toBeNull();
  });

  it('işlevi değişen yer kapanmış sayılmaz', () => {
    expect(yer({ 'was:amenity': 'prison', tourism: 'museum' })).toBeNull();
    expect(yer({ 'disused:amenity': 'school', amenity: 'place_of_worship' })).toBeNull();
    expect(yer({ 'disused:amenity': 'school', tourism: 'no' })).toBe('disused');
  });

  it('müzesi kapanan tarihî yapı bulgudur', () => {
    expect(yer({ 'disused:tourism': 'museum', historic: 'building', building: 'yes' })).toBe('disused');
  });

  it('gezi noktası olan yapıdaki lokanta kapanırsa mekânda bulgudur, yerde değildir', () => {
    const tags = { 'disused:amenity': 'restaurant', tourism: 'attraction', historic: 'yes' };
    expect(mekan(tags)).toBe('disused');
    expect(yer(tags)).toBeNull();
  });

  it('yerin kendisini anlatmayan alt etiketler sayılmaz', () => {
    expect(yer({ 'was:religion': 'christian', 'disused:railway': 'rail', 'was:website': 'https://ornek.com', 'abandoned:place': 'village' })).toBeNull();
    expect(yer({ 'was:name': 'Eski Ad', 'disused:old_name': 'Eski Ad', 'abandoned:building': 'house', 'was:building': 'church' })).toBeNull();
    expect(yer({ 'disused:amenity:end_date': '1923' })).toBeNull();
  });

  it('yıkılan yapı, öteki etiketleri dursa da bulgudur; yerine yenisi çizildiyse değildir', () => {
    const tags = { amenity: 'place_of_worship', tourism: 'attraction' };
    for (const tag of ['demolished', 'razed', 'removed', 'destroyed']) {
      for (const key of ['building', 'historic', 'man_made', 'bridge']) {
        expect(yer({ ...tags, [`${tag}:${key}`]: 'yes' })).toBe(tag);
        expect(yer({ ...tags, [`${tag}:${key}`]: 'yes', [key]: 'yeni' })).toBeNull();
      }
    }
    for (const value of ['construction', 'ruins', 'collapsed', 'no']) {
      expect(yer({ ...tags, 'destroyed:building': 'mosque', building: value })).toBe('destroyed');
    }
    expect(yer({ ...tags, 'disused:building': 'yes', 'was:historic': 'yes' })).toBeNull();
  });

  it.each(['amenity', 'shop', 'craft', 'tourism', 'leisure', 'historic'])('%s kapanabilir; işlev sayılması kaydın türüne bağlıdır', (key) => {
    expect(yer({ [`disused:${key}`]: 'yes' })).toBe('disused');
    expect(mekan({ [`disused:${key}`]: 'yes' })).toBe('disused');
    const working = { 'disused:amenity': 'restaurant', [key]: 'yes' };
    expect(yer(working)).toBe(key === 'historic' ? 'disused' : null);
    expect(mekan(working)).toBe(['amenity', 'shop', 'craft'].includes(key) ? null : 'disused');
  });

  it('ruins ve historic=ruins kullanım dışı sayılmaz', () => {
    expect(yer({ ruins: 'yes', historic: 'ruins', 'ruins:building': 'yes' })).toBeNull();
  });

  // 24 Aralık 2026'daki deneme çalışmasının dört bulgusu; etiketler haritadakilerin ilgili bölümüdür.
  it('denemede yanlış alarm veren üç yer bulgu değildir, yıkıldı yazan dördüncüsü bulgudur', () => {
    expect(yer({ amenity: 'place_of_worship', building: 'church', historic: 'church', 'was:religion': 'christian' })).toBeNull();
    expect(yer({ bridge: 'aqueduct', historic: 'aqueduct', man_made: 'bridge', tourism: 'attraction', 'was:waterway': 'canal' })).toBeNull();
    expect(yer({ 'abandoned:place': 'village', 'abandoned:village:end_date': '1923', tourism: 'attraction' })).toBeNull();
    expect(yer({ amenity: 'place_of_worship', historic: 'yes', 'destroyed:building': 'yes', 'earthquake:damage': 'yes' })).toBe('destroyed');
  });
});

describe('OpenStreetMap sorguları', () => {
  it('kimlikler türüne göre ayrılır, 300 öğelik öbeklerle ve 10 saniye arayla sorulur', async () => {
    const rows = Array.from({ length: 700 }, (_, index) => candidate(`k-${index}`, `${['relation', 'way', 'node'][index % 3]}/${index + 1}`));
    const { result, calls, elapsed } = await run(rows, rows.map(({ osm }) => same(osm)));
    expect(result.status).toBe('read');
    expect(calls.map(({ query }) => idsInQuery(query).length)).toEqual([300, 300, 100]);
    expect(calls.map(({ at }) => at)).toEqual([0, 10_000, 20_000]);
    expect(elapsed).toBe(20_000);
    expect(calls[0].query).toMatch(/^\[out:json\]\[timeout:180\];\n\(\n {2}node\(id:3,6,[\d,]+\);\n {2}way\(id:2,5,[\d,]+\);\n\);\nout center tags;$/);
    expect(new Set(calls.flatMap(({ query }) => idsInQuery(query))).size).toBe(700);
  });

  it('iki kaydın paylaştığı öğe bir kez sorulur, iki kayda da bulgu verir', async () => {
    const shared = [candidate('han', 'way/1'), candidate('han-restoran', 'way/1')];
    const { result, calls } = await run([...shared, ...FILLER], FILLER_ELEMENTS);
    expect(idsInQuery(calls[0].query).filter((id) => id === 'way/1')).toHaveLength(1);
    expect(result.findings.map(({ record }) => record)).toEqual(['yer:23-han', 'yer:23-han-restoran']);
    expect(result.counts).toMatchObject({ records: 22, elements: 21, missingElements: 1 });
  });

  it('kapalı işaretli aday ve atlasta olmayan kayıt sorulmaz, sayılır', async () => {
    const rows = [candidate('kapali', 'way/7', { kapali: true }), candidate('silinmis', 'way/8'), ...FILLER];
    const names = new Map([['yer:23-kapali', 'Kapalı'], ...FILLER.map(({ key, name }) => [key, name])]);
    const { result, calls } = await run(rows, FILLER_ELEMENTS, { names });
    expect(calls[0].query).not.toMatch(/way/);
    expect(result.findings).toEqual([]);
    expect(result.counts).toMatchObject({ records: 20, skippedClosed: 1, skippedUnknown: 1 });
  });

  it('istekte yalnızca kimlikler ve depodaki tanıtım adı vardır', async () => {
    const { calls } = await run(FILLER, FILLER_ELEMENTS);
    expect(calls[0].headers).toEqual({ 'User-Agent': 'turkiye-atlasi-veri/0.1', Accept: 'application/json' });
  });
});

describe('OpenStreetMap okunamadığında', () => {
  const rows = Array.from({ length: 20 }, (_, index) => candidate(`k-${index}`, `way/${index + 1}`));
  const elements = rows.map(({ osm }) => same(osm));

  it('öğelerin yüzde 10u yoksa bulgudur, daha çoğu yoksa denetim okunamadı olur ve silinmiş yazılmaz', async () => {
    const { result: atLimit } = await run(rows, elements.slice(2));
    expect(atLimit.findings).toHaveLength(2);
    const { result } = await run(rows, elements.slice(3));
    expect(result).toMatchObject({ status: 'unread', reason: 'too-many-missing', answered: true, findings: [] });
    expect(result.counts.missingElements).toBe(3);
  });

  it.each(['runtime error: Query timed out in "query" at line 3', 'runtime remark: yarım'])('remark taşıyan yanıt (%s) okunmaz', async (remark) => {
    const { result } = await run(rows, elements, { answer: () => ({ body: { elements, remark } }) });
    expect(result).toMatchObject({ status: 'unread', findings: [] });
  });

  it('yarıda kesilen yanıt okunmaz', async () => {
    const { result } = await run(rows, elements, { answer: () => ({ body: '{"elements": [{"type": "way"' }) });
    expect(result).toMatchObject({ status: 'unread', reason: 'request-failed', answered: false, findings: [] });
  });

  it('ikinci öbek yanıtsız kalırsa birincinin bulgusu da yazılmaz', async () => {
    const many = Array.from({ length: 301 }, (_, index) => candidate(`k-${index}`, `way/${index + 1}`));
    const { result } = await run(many, [], { answer: (call) => (call === 1 ? undefined : { status: 504, body: 'yoğun' }) });
    expect(result).toMatchObject({ status: 'unread', reason: 'request-failed', answered: true, findings: [] });
  });

  it('15 dakikalık süresi dolunca durur', async () => {
    const clock = fakeClock();
    // Hiç yanıt vermeyen, yalnızca kesilince biten istek.
    const fetchImpl = (_url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    const names = new Map(rows.map(({ key }) => [key, 'x']));
    const result = await clock.run(checkOsm({ candidates: rows, names, clock: clock.clock, fetchImpl }));
    expect(clock.elapsed()).toBe(OSM_BUDGET_MS);
    expect(OSM_BUDGET_MS).toBe(15 * 60 * 1000);
    expect(result).toMatchObject({ status: 'unread', reason: 'time-limit', answered: false, findings: [] });
  });

  it.each([
    ['hata sayfası', { status: 504, body: '<p>Error: ##[error]SUNUCU METNİ</p>' }, 'HTTP 504'],
    ['yarım yanıt', { body: '{"elements": [{"tags": {"name": "SUNUCU METNİ' }, 'yanıt JSON değil'],
    ['yarıda kalan sorgu', { body: { elements: [], remark: 'runtime error: SUNUCU METNİ\n::error::sahte' } }, 'sorgu yarıda kaldı'],
    ['not', { body: { elements: [], remark: 'SUNUCU METNİ\n::error::sahte' } }, 'yanıtta not var'],
  ])('sunucunun metni günlüğe girmez, nedeni sabit sözle yazar: %s', async (_, answer, reason) => {
    const lines = [];
    await run(rows, elements, { answer: () => answer, log: (line) => lines.push(line) });
    expect(lines.some((line) => line.includes(reason))).toBe(true);
    expect(lines.join('\n')).not.toMatch(/SUNUCU|##|::/);
  });
});

describe('kimlik dosyası', () => {
  const row = candidate('kale', 'way/1');
  it('geçerli satırları olduğu gibi verir', () => {
    expect(parseCandidates({ records: [row] })).toEqual([row]);
  });
  it.each([
    ['liste değil', {}],
    ['yinelenen anahtar', { records: [row, row] }],
    ['bozuk kimlik', { records: [{ ...row, osm: 'way/1);out;' }] }],
    ['bozuk anahtar', { records: [{ ...row, key: 'kale' }] }],
    ['noktasız', { records: [{ ...row, lat: null }] }],
  ])('%s: hata verir', (_, data) => {
    expect(() => parseCandidates(data)).toThrow(/Kimlik dosyası/);
  });
});
