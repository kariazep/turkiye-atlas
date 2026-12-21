// Harita verisi komut satırı betiklerinin ağa çıkmayan yolları: fetch-map-data.mjs girdi denetimi ve
// map-report.mjs kipleri. fetch-map-data.mjs geçerli girdiyle hiç çalıştırılmaz (ağa çıkar).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

function run(script, args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'atlas-harita-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('fetch-map-data.mjs girdi denetimi', () => {
  it.each([['44, 62'], ['0'], ['82'], ['44,44'], ['abc'], ['']])('geçersiz plaka listesini reddeder: "%s"', (plates) => {
    const result = run('scripts/fetch-map-data.mjs', ['--plates', plates, '--results', join(dir, 's.json')]);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Hata: --plates/);
  });

  it('sonuç dosyası yolu ve bekleme süresi denetlenir', () => {
    expect(run('scripts/fetch-map-data.mjs', ['--plates', '44']).stderr).toMatch(/--results/);
    expect(run('scripts/fetch-map-data.mjs', ['--plates', '44', '--results', 'x', '--between-ms', '-1']).stderr).toMatch(
      /--between-ms/,
    );
  });
});

describe('map-report.mjs', () => {
  function writeResults(results) {
    const file = join(dir, 'sonuc.json');
    writeFileSync(file, JSON.stringify({ plates: [], results }));
    return file;
  }
  const ok = (plate) => ({
    plate,
    iso: `TR-${String(plate).padStart(2, '0')}`,
    osm: { ok: true, path: 'package.json', count: 5, nameQuery: 'ok' },
    wikidata: { ok: true, path: 'tsconfig.json', count: 7 },
  });

  it('summary il adlarını provinces.json\'dan alır', () => {
    const result = run('scripts/map-report.mjs', ['summary', '--plates', '44', '--results', writeResults([ok(44)])]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('| 44 Malatya (TR-44) | 5 (ada göre arama: ok) | 7 |');
  });

  it('check: hepsi başarılıysa 0, OSM hatasında 1, yalnız Wikidata hatasında uyarıyla 0', () => {
    expect(run('scripts/map-report.mjs', ['check', '--plates', '44', '--results', writeResults([ok(44)])]).status).toBe(0);
    const osmFail = { ...ok(62), osm: { ok: false, path: '', error: 'HTTP 504' } };
    const red = run('scripts/map-report.mjs', ['check', '--plates', '44,62', '--results', writeResults([ok(44), osmFail])]);
    expect(red.status).toBe(1);
    expect(red.stdout).toContain('::error title=OSM verisi çekilemedi::TR-62: OSM verisi çekilemedi (HTTP 504)');
    const wdFail = { ...ok(12), wikidata: { ok: false, path: '', error: 'süre aşımı' } };
    const yellow = run('scripts/map-report.mjs', ['check', '--plates', '12', '--results', writeResults([wdFail])]);
    expect(yellow.status).toBe(0);
    expect(yellow.stdout).toContain('::warning title=Wikidata verisi çekilemedi::');
  });

  it('check: sonuç dosyası yoksa kırmızıdır', () => {
    const result = run('scripts/map-report.mjs', ['check', '--plates', '44', '--results', join(dir, 'yok.json')]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('il işlenmedi');
  });

  it('paths yalnızca başarılı ve var olan dosyaları, commit-message ISO kodlarını yazar', () => {
    const missing = { ...ok(62), osm: { ok: true, path: join(dir, 'yok.json'), count: 1 } };
    const file = writeResults([ok(44), missing]);
    expect(run('scripts/map-report.mjs', ['paths', '--plates', '44,62', '--results', file]).stdout.trim().split('\n')).toEqual([
      'package.json',
      'tsconfig.json',
      'tsconfig.json',
    ]);
    expect(run('scripts/map-report.mjs', ['commit-message', '--plates', '44,62', '--results', file]).stdout.trim()).toBe(
      'Harita verisi: TR-44, TR-62 [skip ci]',
    );
  });

  it('bilinmeyen kipi reddeder', () => {
    expect(run('scripts/map-report.mjs', ['sil', '--plates', '44', '--results', 'x']).status).toBe(1);
  });

  it('girdi dosyasını değiştirmez', () => {
    const file = writeResults([ok(44)]);
    const before = readFileSync(file, 'utf8');
    run('scripts/map-report.mjs', ['summary', '--plates', '44', '--results', file]);
    expect(readFileSync(file, 'utf8')).toBe(before);
  });
});
