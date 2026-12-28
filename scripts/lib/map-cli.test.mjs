// Harita verisi komut satırı betiklerinin ağa çıkmayan yolları: fetch-map-data.mjs girdi denetimi ve
// map-report.mjs kipleri. fetch-map-data.mjs geçerli girdiyle hiç çalıştırılmaz (ağa çıkar).
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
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
    expect(yellow.stdout).toContain('::warning title=Wikidata verisi eksik::TR-12: Wikidata verisi çekilemedi (süre aşımı)');
    const half = { ...ok(12), wikidata: null };
    const cut = run('scripts/map-report.mjs', ['check', '--plates', '12', '--results', writeResults([half])]);
    expect(cut.status).toBe(0);
    expect(cut.stdout).toContain('::warning title=Wikidata verisi eksik::TR-12: Wikidata çekimi çalışmadı');
    expect(cut.stdout).not.toContain('çekilemedi');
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
      'Harita verisi: TR-44, TR-62',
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

// Gerçek fetch-map-data.mjs, geçici klasördeki sahte çekim betikleriyle: ağa çıkmaz.
describe('fetch-map-data.mjs bitiş işareti', () => {
  const fake = (body) => `import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
const out = process.argv[process.argv.indexOf('--out') + 1];
const write = () => {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, '{"count":1}');
};
${body}
`;

  function fetchWith(wikidata) {
    mkdirSync(join(dir, 'scripts'));
    writeFileSync(join(dir, 'scripts/fetch-osm.mjs'), fake('write();'));
    writeFileSync(join(dir, 'scripts/fetch-wikidata.mjs'), fake(wikidata));
    return spawnSync(
      process.execPath,
      [resolve('scripts/fetch-map-data.mjs'), '--plates', '44', '--results', 'sonuc.json', '--between-ms', '0'],
      { encoding: 'utf8', cwd: dir },
    );
  }
  const report = (mode) =>
    spawnSync(process.execPath, [resolve('scripts/map-report.mjs'), mode, '--plates', '44', '--results', 'sonuc.json'], {
      encoding: 'utf8',
      cwd: dir,
    });

  it('bütün iller işlenince yazılır; bir ilin çekim hatası kesilme sayılmaz', () => {
    expect(fetchWith('process.exit(1);').status).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, 'sonuc.json'), 'utf8')).complete).toBe(true);
    expect(report('complete').status).toBe(0);
  });

  it('sonuç dosyası yerinde yazılmaz, yenisiyle değiştirilir; geçici dosya kalmaz', () => {
    // Wikidata adımı sırasındaki dosyaya sabit bağ: yerinde yazılsaydı bağın içeriği de sonradan değişirdi.
    expect(fetchWith("import('node:fs').then(({ linkSync }) => { linkSync('sonuc.json', 'ara.json'); write(); });").status).toBe(0);
    const read = (name) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
    expect(read('ara.json')).toMatchObject({ complete: false, results: [{ plate: 44, wikidata: null }] });
    expect(read('sonuc.json')).toMatchObject({ complete: true, results: [{ plate: 44, wikidata: { ok: true } }] });
    expect(readdirSync(dir).sort()).toEqual(['ara.json', 'data-raw', 'scripts', 'sonuc.json']);
  });

  it('Wikidata sırasında kesilirse işaret yoktur, o ilin OSM sonucu kalır', () => {
    expect(fetchWith('process.kill(process.ppid);').status).not.toBe(0);
    expect(report('complete').status).toBe(1);
    expect(report('paths').stdout.trim()).toBe('data-raw/osm/44.json');
    expect(report('commit-message').stdout.trim()).toBe('Harita verisi: TR-44');
    expect(report('summary').stdout).toContain('çalışmadı');
  });
});

describe('map-report.mjs complete', () => {
  it.each([
    ['{"results":[],"complete":true}', 0],
    ['{"results":[]}', 1],
    ['{"results":[],"complete":"true"}', 1],
    ['{', 1],
    [null, 1],
  ])('sonuç dosyası %s: çıkış kodu %i', (content, status) => {
    const file = join(dir, 'sonuc.json');
    if (content !== null) writeFileSync(file, content);
    expect(run('scripts/map-report.mjs', ['complete', '--plates', '44', '--results', file]).status).toBe(status);
  });
});
