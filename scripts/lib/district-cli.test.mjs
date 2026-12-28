// İlçe kipinin komut satırı betikleri, ağa çıkmadan: örnek yanıt --raw-dir ile okunur, çıktı geçici klasöre yazılır.
// Ayrıca iş akışındaki girdi denetimi adımı bash ile çalıştırılır.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { relationOf, sampleResponse } from './district-sample.testHelper.mjs';

// Her test birkaç süreç başlatır; bütün testler aynı anda koşarken bu saniyeler sürebilir.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'atlas-ilce-'));
  cpSync('src/data', join(dir, 'src/data'), { recursive: true });
  rmSync(join(dir, 'src/data/districts'), { recursive: true, force: true });
  mkdirSync(join(dir, 'ham'));
  // Örnek dört ilçelidir; ilçe sayısı tutan bir ilin (79 Kilis) yerine geçer.
  const data = sampleResponse();
  relationOf(data, 100).tags['ISO3166-2'] = 'TR-79';
  writeFileSync(join(dir, 'ham/79.json'), JSON.stringify(data));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const run = (script, args) => spawnSync(process.execPath, [resolve(script), ...args], { encoding: 'utf8', cwd: dir });
const fetchDistricts = (plates, results = 'out/sonuc.json') =>
  run('scripts/fetch-districts.mjs', ['--plates', plates, '--results', results, '--between-ms', '0', '--raw-dir', 'ham']);

describe('fetch-districts.mjs', () => {
  it('örnek girdiyle iki çalışma aynı dosyaları verir', () => {
    expect(fetchDistricts('79').status).toBe(0);
    const files = ['src/data/districts/79.json', 'data-raw/ilce/79.json'];
    const first = files.map((path) => readFileSync(join(dir, path), 'utf8'));
    expect(fetchDistricts('79').status).toBe(0);
    expect(files.map((path) => readFileSync(join(dir, path), 'utf8'))).toEqual(first);
  });

  it('--print-query ilin üç sorgu biçimini de yazdırır, dosya yazmaz', () => {
    const { status, stdout } = run('scripts/fetch-districts.mjs', ['--plates', '34', '--print-query']);
    expect(status).toBe(0);
    for (const part of ['1. biçim (area)', '(area.alan)', '2. biçim (subarea)', 'rel(r.il:"subarea");', '3. biçim (split)', 'out body;', 'out ids;', 'rel(id:']) {
      expect(stdout).toContain(part);
    }
    expect(existsSync(join(dir, 'out'))).toBe(false);
  });

  it.each([['0'], ['23, 34'], ['']])('geçersiz plaka listesini reddeder: "%s"', (plates) => {
    const result = fetchDistricts(plates);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Hata: --plates/);
  });
});

describe('district-outcome.mjs ve district-report.mjs', () => {
  const outcome = (mode, plates) => run('scripts/district-outcome.mjs', [mode, '--plates', plates, '--results', 'out/sonuc.json']);

  it('eksik il varken başarılı ilin dosyaları listelenir, check kırmızıdır ve eksikleri söyler', () => {
    const fetched = fetchDistricts('79,34');
    expect(fetched.status).toBe(0);
    expect(fetched.stdout).toContain('Eksik iller (yalnızca bunları yeniden çalıştır): `34`');
    expect(readdirSync(join(dir, 'src/data/districts'))).toEqual(['79.json']);
    expect(outcome('paths', '79,34').stdout.trim().split('\n')).toEqual(['src/data/districts/79.json', 'data-raw/ilce/79.json']);
    expect(outcome('commit-message', '79,34').stdout.trim()).toBe('İlçe sınırları: TR-79');
    expect(outcome('summary', '79,34').stdout).toContain('| 79 Kilis | 4 |');
    const check = outcome('check', '79,34');
    expect(check.status).toBe(1);
    expect(check.stdout).toContain('Eksik iller; yalnızca bunları yeniden çalıştır: 34');
    expect(outcome('check', '79').status).toBe(0);
  });

  it('sonuç dosyası yoksa check kırmızıdır; bilinmeyen kip reddedilir', () => {
    const check = outcome('check', '79');
    expect(check.status).toBe(1);
    expect(check.stdout).toContain('TR-79: il işlenmedi');
    expect(outcome('sil', '79').status).toBe(1);
  });

  it('rapor var olan çizimleri sayar, eksik illeri listeler', () => {
    fetchDistricts('79');
    const report = run('scripts/district-report.mjs', ['--plates', '79,34']);
    expect(report.status).toBe(0);
    expect(report.stdout).toMatch(/\| 79 Kilis \| 4 \| \d+,\d KB \|/);
    expect(report.stdout).toContain('- 34 İstanbul: dosya yok');
    expect(run('scripts/district-report.mjs', []).stdout).toContain('Toplam: 1 il, 4 ilçe');
  });
});

describe('iş akışının girdi denetimi', () => {
  const text = readFileSync('.github/workflows/osm-veri.yml', 'utf8');
  const step = text.split('- name: Girdileri denetle')[1].split('- name:')[0].split('run: |\n')[1];
  const script = step.replace(/^ {10}/gm, '');

  function validate(env) {
    const envFile = join(dir, 'env');
    writeFileSync(envFile, '');
    const result = spawnSync('bash', ['-eo', 'pipefail', '-c', script], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, GITHUB_ENV: envFile, GITHUB_REF_TYPE: 'branch', GITHUB_REF_NAME: 'is-dali', MODE_INPUT: '', PLATES_INPUT: '', PLATE_INPUT: '23', ISO_INPUT: 'TR-23', ...env },
    });
    return { status: result.status, stdout: result.stdout, env: readFileSync(envFile, 'utf8').trim().split('\n') };
  }

  it('kip boşken ya da poi iken ilgi noktası betikleri çalışır', () => {
    for (const MODE_INPUT of ['', 'poi']) {
      expect(validate({ MODE_INPUT }).env).toEqual([
        'PLATES=23',
        'FETCH_SCRIPT=scripts/fetch-map-data.mjs',
        'OUTCOME_SCRIPT=scripts/map-report.mjs',
      ]);
    }
  });

  it('ilce kipinde yalnızca ilçe betikleri çalışır', () => {
    expect(validate({ MODE_INPUT: 'ilce', PLATES_INPUT: '23,34,42' }).env).toEqual([
      'PLATES=23,34,42',
      'FETCH_SCRIPT=scripts/fetch-districts.mjs',
      'OUTCOME_SCRIPT=scripts/district-outcome.mjs',
    ]);
  });

  it('daldan başlatılmadıysa çekimden önce durur', () => {
    const result = validate({ GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v1.0.0' });
    expect(result).toMatchObject({ status: 1, env: [''] });
    expect(result.stdout).toContain('::error title=Daldan başlatılmadı::');
  });

  it('bilinmeyen kip ve geçersiz plaka işi durdurur', () => {
    expect(validate({ MODE_INPUT: 'x"; echo sizdi; "' })).toMatchObject({ status: 1, env: [''] });
    expect(validate({ MODE_INPUT: 'ilce', PLATES_INPUT: '23,82' })).toMatchObject({ status: 1, env: [''] });
  });
});
