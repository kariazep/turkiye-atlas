import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KM_PER_DEGREE } from '../src/lib/distance.ts';
import { run } from './find-street.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const LAT_M = 1 / (KM_PER_DEGREE * 1000);
const LON_M = LAT_M / Math.cos((39 * Math.PI) / 180);
const printed = () => console.log.mock.calls.map(([text]) => text).join('\n');

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'sokak-'));
  vi.spyOn(console, 'log').mockReset().mockImplementation(() => {});
  vi.spyOn(console, 'error').mockReset().mockImplementation(() => {});
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function snapshot(path, hash = createHash('sha256')) {
  if (statSync(path).isDirectory()) for (const name of readdirSync(path).sort()) snapshot(join(path, name), hash);
  else hash.update(path).update(readFileSync(path));
  return hash;
}
const digest = (paths) => paths.map((path) => snapshot(path).digest('hex')).join();

const venue = (id, address, extra = {}) => ({ id, name: `Ad ${id}`, district: 'Seyhan', address, lat: null, lon: null, ...extra });
const venues = [
  venue('1-aday', 'Lale Sokak'),
  venue('1-uzun', 'Uzun Sokak'),
  venue('1-adayli', 'Gül Sokak'),
  venue('1-ayni', 'Lale Sokak', { approx: { lat: 39, lon: 32.00116, radius: 101 } }),
  venue('1-kalmadi', 'Alsancak', { approx: { lat: 39, lon: 32, radius: 5 } }),
  venue('1-sor', 'Reşatbey Mahallesi, Lale Sokak', { approx: { lat: 39, lon: 32, radius: 5 } }),
  venue('1-konumlu', 'Lale Sokak', { lat: 39 + 30 * LAT_M, lon: 32 + 100 * LON_M }),
];
// "find:osm" adayı: "Ad 1-adayli" adlı öğe.
const read = () => ({
  pairs: [
    {
      atlas: { province: 1, places: [], venues, foods: [] },
      extract: { elements: [{ osm: 'node/1', name: 'Ad 1-adayli', lat: 39, lon: 32, tags: {} }] },
    },
  ],
  provinces: [{ plate: 1, name: 'Adana' }],
  rows: [],
  districtStatus: () => 'icinde',
});

const line = (id, name, north, length) => ({
  id: `way/${id}`,
  highway: 'residential',
  name,
  points: [
    [39 + north * LAT_M, 32],
    [39 + north * LAT_M, 32 + length * LON_M],
  ],
});
const writeData = () =>
  writeFileSync(
    join(dir, '1.json'),
    JSON.stringify({
      attribution: 'x',
      fetchedOn: '2026-12-31',
      roots: ['lale', 'uzun', 'gul'].map((value) => ({ root: value, family: 'sokak', rootOnly: value === 'lale' ? 2 : 0 })),
      ways: [line(1, 'Lale Sokak', 0, 200), line(2, 'Uzun Sokak', 3000, 4000)],
    }),
  );
const json = (args = []) => {
  expect(run([...args, '--json', '--sokak-dizini', dir], read)).toBe(0);
  return JSON.parse(printed());
};

describe('npm run find:street', () => {
  it.each([[['--jsn']], [['--plates']], [['--plates', '0']], [['--plates', '1', '--plates', '2']]])('%o: hata verir', (args) => {
    expect(run(args, read)).toBe(1);
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/^Hata: .*Kullanım: npm run find:street/));
    expect(console.log).not.toHaveBeenCalled();
  });

  it('il dökümü, kayıtlar ve find:osm adayı; approx kayıtları ayrı; dosya yazmaz', () => {
    writeData();
    const before = digest([dir]);
    const { provinces, records, approx, sinama } = json();
    expect(provinces).toEqual([{ plate: 1, name: 'Adana', candidates: 3, classes: { tek: 2, bulunamadi: 1 }, writable: 1 }]);
    expect(records.map(({ id }) => id)).toEqual(['1-aday', '1-uzun', '1-adayli']);
    expect(records[0]).toMatchObject({
      street: { root: 'lale', family: 'sokak' },
      class: 'tek',
      rootOnly: 2,
      radius: 101,
      mahalle: 'adreste-yok',
      decision: 'yazilabilir',
      findOsmAdayi: false,
    });
    expect(records[2]).toMatchObject({ class: 'bulunamadi', findOsmAdayi: true });
    expect(records[1].decision).toBe('uzun-sokak');
    expect(approx.map(({ id, status, same }) => ({ id, status, same }))).toEqual([
      { id: '1-ayni', status: 'gecerli', same: true },
      { id: '1-kalmadi', status: 'dayanagi-kalmadi', same: false },
      { id: '1-sor', status: 'yeniden-sorulmali', same: false },
    ]);
    expect(sinama).toBeUndefined();
    expect(digest([dir])).toBe(before);
    console.log.mockClear();
    expect(run(['--sokak-dizini', dir], read)).toBe(0);
    expect(printed()).toContain('1 Adana: aday 3');
    expect(printed()).toContain('dayanağı kalmadı');
    expect(printed()).toContain('yeniden sorulmalı');
  });

  it('--sinama bilinen noktaya ve çizgiye uzaklığı, özetiyle verir', () => {
    writeData();
    const { sinama } = json(['--sinama']);
    expect(sinama.records).toHaveLength(1);
    expect(sinama.records[0]).toMatchObject({ id: '1-konumlu', class: 'tek' });
    expect(sinama.records[0].distance).toBe(30);
    expect(sinama.records[0].lineDistance).toBe(30);
    expect(sinama.summary.dar).toEqual({ count: 1, median: 30, p90: 30, max: 30, over500: 0 });
    expect(sinama.summary['dar, mahalle adreste-yok'].count).toBe(1);
    expect(sinama.summary['dar, mahalle uyuyor'].count).toBe(0);
  });

  it('--sinama: 500 m\'den çok sapan sayacı 501\'i sayar, 499 ve 500\'ü saymaz', () => {
    writeData();
    const known = (id, north) => venue(id, 'Lale Sokak', { lat: 39 + north * LAT_M, lon: 32.00116 });
    const base = read();
    const atlas = { ...base.pairs[0].atlas, venues: [known('1-yakin', 499), known('1-sinirda', 500), known('1-uzak', 501)] };
    const far = () => ({ ...base, pairs: [{ ...base.pairs[0], atlas }] });
    expect(run(['--sinama', '--json', '--sokak-dizini', dir], far)).toBe(0);
    const { sinama } = JSON.parse(printed());
    expect(sinama.records.map((item) => item.distance)).toEqual([499, 500, 501]);
    expect(sinama.summary.dar).toMatchObject({ count: 3, max: 501, over500: 1 });
  });

  it('sokak dosyası yokken hata vermez: sokaklar cekilmedi', () => {
    const { records } = json();
    expect(records.map((item) => item.class)).toEqual(['cekilmedi', 'cekilmedi', 'cekilmedi']);
  });

  it('gerçek veride çalışır ve hiçbir dosyayı değiştirmez', () => {
    const paths = ['src/data/atlas', 'data-raw'].map((path) => join(root, path));
    const before = digest(paths);
    expect(run(['--json', '--sinama', '--sokak-dizini', dir])).toBe(0);
    const { records, provinces, sinama } = JSON.parse(printed());
    expect(records.length).toBeGreaterThan(0);
    expect(records.length).toBe(provinces.reduce((sum, { candidates }) => sum + candidates, 0));
    expect(sinama.records.length).toBeGreaterThan(0);
    expect(digest(paths)).toBe(before);
    console.log.mockClear();
    expect(run(['--plates', '35', '--json', '--sokak-dizini', dir])).toBe(0);
    expect(JSON.parse(printed()).provinces.map(({ plate }) => plate)).toEqual([35]);
  });
});
