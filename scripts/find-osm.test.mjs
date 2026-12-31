import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readInput, run } from './find-osm.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const input = readInput();
const read = () => input;
const printed = () => console.log.mock.calls.map(([text]) => text).join('\n');

// Atlastaki koordinatsız yer ve mekân sayısı, betikten bağımsız sayılır.
const unlocated = readdirSync(join(root, 'src/data/atlas'))
  .filter((name) => name.endsWith('.json'))
  .map((name) => JSON.parse(readFileSync(join(root, 'src/data/atlas', name), 'utf8')))
  .flatMap(({ places, venues }) => [...places, ...venues])
  .filter(({ lat }) => lat === null).length;

// Verilen yollardaki bütün dosyaların adı ve içeriğinin özeti.
function snapshot(paths) {
  const hash = createHash('sha256');
  const visit = (path) => {
    if (statSync(path).isDirectory()) for (const name of readdirSync(path).sort()) visit(join(path, name));
    else hash.update(path).update(readFileSync(path));
  };
  for (const path of paths) visit(join(root, path));
  return hash.digest('hex');
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockReset().mockImplementation(() => {});
  vi.spyOn(console, 'error').mockReset().mockImplementation(() => {});
});

describe('npm run find:osm', () => {
  it.each([
    [['--jsn']],
    [['35']],
    [['--plates']],
    [['--plates', '0']],
    [['--plates', '82']],
    [['--plates', '35,35']],
    [['--plates', 'izmir']],
    [['--plates', 'abc']],
    [['--plates', '35, 34']],
    [['--plates', '35', '--plates', '34']],
  ])('%o: hata verir ve bir şey yazdırmaz', (args) => {
    expect(run(args, read)).toBe(1);
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/^Hata: .*Kullanım: npm run find:osm/));
    expect(console.log).not.toHaveBeenCalled();
  });

  it('gerçek veride 81 ili yazdırır; koordinatsız kayıt toplamı atlastaki sayıdır; dosya değiştirmez', () => {
    const paths = ['src/data/atlas', 'src/data/sources.json', 'data-raw'];
    const before = snapshot(paths);
    expect(run(['--json'])).toBe(0);
    const { provinces, records } = JSON.parse(printed());
    expect(provinces).toHaveLength(81);
    expect(provinces.reduce((sum, { unlocated: count }) => sum + count, 0)).toBe(unlocated);
    expect(records.length).toBe(provinces.reduce((sum, { matched }) => sum + matched, 0));
    expect(records.length).toBeGreaterThan(0);
    console.log.mockClear();
    expect(run([], read)).toBe(0);
    expect(printed()).toContain(`Toplam (81 il): koordinatsız ${unlocated},`);
    expect(snapshot(paths)).toBe(before);
  });

  it('--plates yalnızca seçilen illeri plaka sırasıyla verir', () => {
    expect(run(['--plates', '35,6', '--json'], read)).toBe(0);
    const { provinces, records } = JSON.parse(printed());
    expect(provinces.map(({ plate }) => plate)).toEqual([6, 35]);
    expect(records.every(({ plate }) => plate === 6 || plate === 35)).toBe(true);
  });

  it('komut olarak çalışınca "--json" yalnızca JSON yazar', () => {
    const output = execFileSync(process.execPath, ['scripts/find-osm.ts', '--plates', '35', '--json'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(JSON.parse(output).provinces.map(({ plate }) => plate)).toEqual([35]);
  });

  it('metin çıktısında başka addan eşleşen adayın satırında "eşleşen ad" yazar', () => {
    const record = { id: '35-a', name: 'Kale Büfe', district: 'Konak', address: 'x', lat: null, lon: null };
    const atlas = { province: 35, places: [], foods: [], venues: [record] };
    const element = (osm, name, tags = {}) => ({ osm, name, lat: 38, lon: 27, tags: { shop: 'yes', ...tags } });
    const elements = [element('node/1', 'Sahil', { alt_name: 'Kale Büfe' }), element('node/2', 'Kale Büfe')];
    expect(run([], () => ({ ...input, pairs: [{ atlas, extract: { nameQuery: 'ok', elements } }], rows: [] }))).toBe(0);
    const lines = printed().split('\n');
    expect(lines.find((line) => line.includes('node/1 '))).toContain('; eşleşen ad: "Kale Büfe"');
    expect(lines.find((line) => line.includes('node/2 '))).not.toContain('eşleşen ad');
  });

  // İki il, iki koordinatsız kayıt; 35'in öğesi "node/1".
  const twoProvinces = ({ other = {}, rows = [], elements = [] } = {}) => {
    const venue = (id) => ({ id, name: 'Kale Büfe', district: 'Konak', address: 'x', lat: null, lon: null });
    const element = { osm: 'node/1', name: 'Kale Büfe', lat: 38, lon: 27, tags: { shop: 'yes' } };
    const pair = (province, atlas, list) => ({
      atlas: { province, places: [], foods: [], venues: [], ...atlas },
      extract: { elements: list },
    });
    const pairs = [pair(34, other, elements), pair(35, { venues: [venue('35-a')] }, [element])];
    return () => ({ ...input, pairs, rows, districtStatus: () => 'icinde' });
  };
  const reasons = (fake) => {
    expect(run(['--plates', '35', '--json'], fake)).toBe(0);
    return JSON.parse(printed()).records[0].candidates[0].reasons;
  };

  it('başka bir kayıt yoksa aday temizdir', () => {
    expect(reasons(twoProvinces())).toEqual([]);
  });

  it('"--plates" ile de seçilmeyen ilin atlasındaki "ids.osm" "baska-kayitta" verir', () => {
    const other = { places: [{ id: '34-x', lat: 41, lon: 29, ids: { osm: 'node/1' } }] };
    expect(reasons(twoProvinces({ other }))).toEqual(['baska-kayitta']);
  });

  it('aday dosyasının satırı "baska-kayitta" verir', () => {
    expect(reasons(twoProvinces({ rows: [{ key: 'yer:34-x', osm: 'node/1' }] }))).toEqual(['baska-kayitta']);
  });

  it('"--plates" ile tek il seçilince de öteki ilin adayı "ortak-aday" verir', () => {
    const other = { venues: [{ id: '34-a', name: 'Kale Büfe', district: 'Fatih', lat: null, lon: null }] };
    const elements = [{ osm: 'node/1', name: 'Kale Büfe', lat: 38, lon: 27, tags: { shop: 'yes' } }];
    expect(reasons(twoProvinces({ other, elements }))).toEqual(['ortak-aday']);
  });

  it('metin çıktısı sokak sonucunu yalnız bilinince yazar; "nameQuery" yoksa "bilinmiyor" yazar', () => {
    const record = { id: '35-a', name: 'Kale Büfe', district: 'Konak', address: 'Gazi Cad. No:1', lat: null, lon: null };
    const atlas = { province: 35, places: [], foods: [], venues: [record] };
    const element = (osm, tags = {}) => ({ osm, name: 'Kale Büfe', lat: 38, lon: 27, tags: { shop: 'yes', ...tags } });
    const elements = [
      element('node/1', { 'addr:street': 'Gazi Caddesi' }),
      element('node/2', { 'addr:street': 'Okul Sokak' }),
      element('node/3'),
    ];
    expect(run([], () => ({ ...input, pairs: [{ atlas, extract: { elements } }], rows: [] }))).toBe(0);
    const lines = printed().split('\n');
    const line = (osm) => lines.find((item) => item.includes(`${osm} `));
    expect(line('node/1')).toContain('; sokak: uyuyor');
    expect(line('node/2')).toContain('; sokak: uymuyor');
    expect(line('node/3')).not.toContain('sokak:');
    expect(lines[0]).toContain('nameQuery: bilinmiyor');
    expect(printed()).not.toContain('undefined');
  });

  it('gerçek süreçte hatalı argümanın çıkış kodu 1', () => {
    const start = () =>
      execFileSync(process.execPath, ['scripts/find-osm.ts', '--plates', '0'], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
    expect(start).toThrow(expect.objectContaining({ status: 1 }));
  });

  it('çekimden gelen metin günlükte yeni satır ya da iş akışı komutu açmaz', () => {
    const name = 'Kale Büfe\n::error::sahte ##[error]x';
    const record = { id: '35-a', name: 'Kale Büfe', district: 'Konak', address: 'x', lat: null, lon: null };
    const atlas = { province: 35, places: [], foods: [], venues: [record] };
    const element = { osm: 'node/1', name, lat: 38, lon: 27, tags: { alt_name: 'Kale Büfe', shop: 'a\n::warning::b' } };
    const fake = () => ({
      ...input,
      pairs: [{ atlas, extract: { nameQuery: 'ok', elements: [element] } }],
      rows: [],
    });
    expect(run([], fake)).toBe(0);
    const lines = printed().split(/[\r\n]/);
    expect(lines.join('|')).toContain('sahte');
    expect(lines.filter((line) => line.trim().startsWith('::'))).toEqual([]);
    expect(printed()).not.toContain('##[');
    console.log.mockClear();
    expect(run(['--json'], fake)).toBe(0);
    expect(printed()).not.toContain('##[');
    expect(JSON.parse(printed()).records[0].candidates[0].name).toBe(name);
  });
});
