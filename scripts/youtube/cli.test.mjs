// Komut satırı betiklerinin ağa çıkmayan yolları: read-log-data.mjs çözümü, fetch-youtube.mjs planı ve
// girdi denetimi. Ağa çıkacak hiçbir çağrı yapılmaz (anahtar verilmez ya da --print-plan kullanılır).
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { encodeForLog } from './log-transfer.mjs';
import { MULTI_FORMAT } from './batch.mjs';

function run(script, args, env = {}) {
  // Ortamda gerçek bir anahtar olsa bile alt sürece geçmez.
  const base = { ...process.env };
  delete base.YOUTUBE_API_KEY;
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...base, ...env } });
}

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'atlas-cli-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const province = (plate, matched) => ({
  note: 'not',
  fetchedOn: '2026-12-14',
  plate,
  terms: ['Ad'],
  totals: { channels: 1, scanned: 5, matched, failedChannels: 0 },
  channels: [],
});

function writeLog(payload) {
  const log = join(dir, 'gunluk.txt');
  const lines = encodeForLog(payload).map((line) => `2026-12-14T10:00:00.0000000Z ${line}`);
  writeFileSync(log, ['başka satır', ...lines, 'son'].join('\n'));
  return log;
}

describe('read-log-data.mjs', () => {
  it('çok illi bloğu --out-dir ile il il ayırır', () => {
    const combined = { format: MULTI_FORMAT, plates: [44, 62, 12], provinces: [province(44, 3), province(62, 1), province(12, 0)] };
    const out = join(dir, 'iller');
    const result = run('scripts/read-log-data.mjs', [writeLog(combined), '--out-dir', out]);
    expect(result.status, result.stderr).toBe(0);
    expect(readdirSync(out).sort()).toEqual(['12.json', '44.json', '62.json']);
    expect(JSON.parse(readFileSync(join(out, '44.json'), 'utf8'))).toEqual(province(44, 3));
    expect(result.stdout).toContain('44.json');
  });

  it('tek il bloğunu --out-dir ile <plaka>.json olarak yazar', () => {
    const out = join(dir, 'tek');
    const result = run('scripts/read-log-data.mjs', [writeLog(province(23, 14)), '--out-dir', out]);
    expect(result.status, result.stderr).toBe(0);
    expect(readdirSync(out)).toEqual(['23.json']);
  });

  it('--out bugünkü gibi bütün veriyi olduğu gibi yazar', () => {
    const combined = { format: MULTI_FORMAT, plates: [4], provinces: [province(4, 2)] };
    const file = join(dir, 'hepsi.json');
    const result = run('scripts/read-log-data.mjs', [writeLog(combined), '--out', file]);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(combined);
  });

  it('--out ile --out-dir birlikte verilemez; tanınmayan biçim --out-dir ile hata verir', () => {
    const log = writeLog({ foo: 1 });
    expect(run('scripts/read-log-data.mjs', [log, '--out', join(dir, 'a'), '--out-dir', join(dir, 'b')]).status).toBe(1);
    const result = run('scripts/read-log-data.mjs', [log, '--out-dir', join(dir, 'b')]);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/tanınmadı/);
  });
});

describe('fetch-youtube.mjs (ağa çıkmadan)', () => {
  const base = ['--channels', 'data-raw/youtube/kanallar.json'];

  it('çok illi planda kanalların bir kez tarandığını ve il başına terimleri yazar', () => {
    const result = run('scripts/fetch-youtube.mjs', [...base, '--plates', '44,62,12', '--out-dir', join(dir, 'yt'), '--print-plan']);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('Plakalar: 44, 62, 12');
    expect(result.stdout).toContain('il sayısından bağımsız; kanal bir kez taranır');
    expect(result.stdout).toMatch(/Aranan sözcükler, plaka 44 \(\d+\): Malatya/);
    expect(result.stdout).toContain(`Çıktı: ${join(dir, 'yt')}/12.json`);
    expect(result.stdout).toMatch(/Kota üst sınırı: kanal başına en çok 1 \+ 60 çağrı/);
  });

  it('tek il planı bugünkü gibi çalışır', () => {
    const result = run('scripts/fetch-youtube.mjs', [
      ...base,
      '--plate',
      '23',
      '--terms-file',
      'data-raw/youtube/23-terimler.txt',
      '--out',
      join(dir, 'youtube-23.json'),
      '--print-plan',
    ]);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('Plaka: 23');
    expect(result.stdout).toContain('Aranan sözcükler (10): Elazığ');
  });

  it('Doğu Anadolu\'nun 13 ilinin terim dosyası vardır', () => {
    const result = run('scripts/fetch-youtube.mjs', [
      ...base,
      '--plates',
      '4,12,13,24,25,30,36,44,49,62,65,75,76',
      '--out-dir',
      join(dir, 'yt'),
      '--print-plan',
    ]);
    expect(result.status, result.stderr).toBe(0);
  });

  it('bir ilin terim dosyası yoksa API çağrısı yapmadan hata verir', () => {
    // Depodaki gerçek terim dosyalarına bağlı kalmamak için boş bir terim klasörü verilir.
    const termsDir = join(dir, 'bos-terimler');
    mkdirSync(termsDir);
    const result = run(
      'scripts/fetch-youtube.mjs',
      [...base, '--plates', '44,1', '--terms-dir', termsDir, '--out-dir', join(dir, 'yt')],
      { YOUTUBE_API_KEY: 'SAHTE' },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      `terim dosyası bulunamadı: ${termsDir}/44-terimler.txt, ${termsDir}/1-terimler.txt`,
    );
  });

  it('geçersiz plaka listesini ve karışık kipleri reddeder', () => {
    expect(run('scripts/fetch-youtube.mjs', [...base, '--plates', '44, 62', '--out-dir', dir]).stderr).toMatch(/--plates/);
    expect(run('scripts/fetch-youtube.mjs', [...base, '--plates', '44,44', '--out-dir', dir]).stderr).toMatch(/iki kez/);
    expect(run('scripts/fetch-youtube.mjs', [...base, '--plates', '44', '--plate', '44', '--out-dir', dir]).stderr).toMatch(
      /birlikte verilemez/,
    );
    expect(run('scripts/fetch-youtube.mjs', [...base, '--plates', '44']).stderr).toMatch(/--out-dir/);
  });

  it('anahtar yoksa ağa çıkmadan hata verir', () => {
    const result = run('scripts/fetch-youtube.mjs', [...base, '--plates', '44,62', '--out-dir', join(dir, 'yt')]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('YOUTUBE_API_KEY');
  });
});
