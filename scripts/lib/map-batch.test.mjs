import { describe, expect, it } from 'vitest';
import {
  BETWEEN_PROVINCES_MS,
  buildMapSummary,
  checkMapOutcome,
  commitMessage,
  errorReason,
  runMapBatch,
  successfulPaths,
} from './map-batch.mjs';

// Sahte ortam: adım çalıştırıcı, dosya sistemi ve bekleme. "fail" kümesindeki adımlar
// ("osm:44" gibi) hata kodu döndürür; başarılı adım çıktı dosyasını sahte diske yazar.
function fakeEnv({ fail = [], names = [], throwOn = [] } = {}) {
  const files = new Map(names.map((path) => [path, '']));
  const calls = [];
  const waits = [];
  const logs = [];
  const snapshots = [];
  const runStep = async ({ kind, script, args }) => {
    calls.push({ kind, script, args });
    const out = args[args.indexOf('--out') + 1];
    const plate = out.match(/\/(\d+)\.json$/)[1];
    if (throwOn.includes(`${kind}:${plate}`)) throw new Error('başlatılamadı');
    if (fail.includes(`${kind}:${plate}`)) return { code: 1, stderr: `bilgi satırı\nHata: ${kind} ${plate} sunucu yanıt vermedi\n` };
    const data = kind === 'osm' ? { count: Number(plate) * 10, nameQuery: 'ok' } : { count: Number(plate) * 100 };
    files.set(out, JSON.stringify(data));
    return { code: 0, stderr: '' };
  };
  return {
    files,
    calls,
    waits,
    logs,
    snapshots,
    options: {
      runStep,
      readJson: (path) => JSON.parse(files.get(path)),
      fileExists: (path) => files.has(path),
      sleep: async (ms) => void waits.push(ms),
      log: (line) => logs.push(line),
      onResult: (results) =>
        snapshots.push(results.map((result) => `${result.plate}:${result.wikidata === null ? 'osm' : 'tam'}`)),
    },
  };
}

describe('runMapBatch', () => {
  it('her il için OSM ve Wikidata adımını kendi dosya yollarıyla çalıştırır', async () => {
    const env = fakeEnv();
    const results = await runMapBatch({ plates: [44, 4], ...env.options });
    expect(env.calls).toEqual([
      {
        kind: 'osm',
        script: 'scripts/fetch-osm.mjs',
        args: ['--plate', '44', '--iso', 'TR-44', '--out', 'data-raw/osm/44.json'],
      },
      { kind: 'wikidata', script: 'scripts/fetch-wikidata.mjs', args: ['--iso', 'TR-44', '--out', 'data-raw/wikidata/44.json'] },
      {
        kind: 'osm',
        script: 'scripts/fetch-osm.mjs',
        args: ['--plate', '4', '--iso', 'TR-04', '--out', 'data-raw/osm/4.json'],
      },
      { kind: 'wikidata', script: 'scripts/fetch-wikidata.mjs', args: ['--iso', 'TR-04', '--out', 'data-raw/wikidata/4.json'] },
    ]);
    expect(results).toEqual([
      {
        plate: 44,
        iso: 'TR-44',
        osm: { ok: true, path: 'data-raw/osm/44.json', count: 440, nameQuery: 'ok' },
        wikidata: { ok: true, path: 'data-raw/wikidata/44.json', count: 4400 },
      },
      {
        plate: 4,
        iso: 'TR-04',
        osm: { ok: true, path: 'data-raw/osm/4.json', count: 40, nameQuery: 'ok' },
        wikidata: { ok: true, path: 'data-raw/wikidata/4.json', count: 400 },
      },
    ]);
  });

  it('ada göre arama listesi varsa ekler, yoksa hata saymadan atlar', async () => {
    const env = fakeEnv({ names: ['data-raw/osm/62-aranan.txt'] });
    const results = await runMapBatch({ plates: [62, 12], ...env.options });
    const osmCalls = env.calls.filter((call) => call.kind === 'osm');
    expect(osmCalls[0].args).toContain('--names-file');
    expect(osmCalls[0].args.at(-1)).toBe('data-raw/osm/62-aranan.txt');
    expect(osmCalls[1].args).not.toContain('--names-file');
    expect(env.logs).toContain('Ada göre arama listesi yok: data-raw/osm/12-aranan.txt');
    expect(results.every((result) => result.osm.ok)).toBe(true);
  });

  it('iller arasında bekler, ilk ilden önce beklemez', async () => {
    const env = fakeEnv();
    await runMapBatch({ plates: [44, 62, 12], ...env.options });
    expect(env.waits).toEqual([BETWEEN_PROVINCES_MS, BETWEEN_PROVINCES_MS]);
    expect(BETWEEN_PROVINCES_MS).toBeGreaterThanOrEqual(10_000);
  });

  it('tek ilde beklemez; bekleme süresi verilebilir', async () => {
    const single = fakeEnv();
    await runMapBatch({ plates: [23], ...single.options });
    expect(single.waits).toEqual([]);
    const custom = fakeEnv();
    await runMapBatch({ plates: [1, 2], betweenMs: 0, ...custom.options });
    expect(custom.waits).toEqual([]);
  });

  it('bir ilin OSM ya da Wikidata adımı başarısız olsa da öteki adım ve öteki iller sürer', async () => {
    const env = fakeEnv({ fail: ['osm:62', 'wikidata:12'] });
    const results = await runMapBatch({ plates: [44, 62, 12], ...env.options });
    expect(env.calls).toHaveLength(6);
    expect(results.map((result) => [result.plate, result.osm.ok, result.wikidata.ok])).toEqual([
      [44, true, true],
      [62, false, true],
      [12, true, false],
    ]);
    expect(results[1].osm).toEqual({ ok: false, path: 'data-raw/osm/62.json', error: 'osm 62 sunucu yanıt vermedi' });
  });

  it('alt süreç başlatılamazsa adımı hatalı sayar ve sürer', async () => {
    const env = fakeEnv({ throwOn: ['osm:44'] });
    const results = await runMapBatch({ plates: [44, 62], ...env.options });
    expect(results[0].osm).toEqual({ ok: false, path: 'data-raw/osm/44.json', error: 'başlatılamadı' });
    expect(results[1].osm.ok).toBe(true);
  });

  it('adım başarılı görünse de çıktı dosyası yoksa hatalı sayar', async () => {
    const env = fakeEnv();
    const results = await runMapBatch({
      plates: [44],
      ...env.options,
      runStep: async () => ({ code: 0 }),
    });
    expect(results[0].osm.ok).toBe(false);
    expect(results[0].osm.error).toMatch(/çıktı dosyası yok/);
  });

  it('OSM adımından ve Wikidata adımından sonra sonuçları bildirir (iş yarıda kesilse de biten adımlar kalır)', async () => {
    const env = fakeEnv();
    await runMapBatch({ plates: [44, 62], ...env.options });
    expect(env.snapshots).toEqual([['44:osm'], ['44:tam'], ['44:tam', '62:osm'], ['44:tam', '62:tam']]);
  });
});

describe('errorReason', () => {
  it('son "Hata:" satırını alır', () => {
    expect(errorReason('Hata: ilk\nbilgi\nHata: son neden\n', 1)).toBe('son neden');
  });

  it('"Hata:" yoksa son dolu satırı, o da yoksa çıkış kodunu yazar', () => {
    expect(errorReason('birinci\nikinci\n\n', 2)).toBe('ikinci');
    expect(errorReason('', 3)).toBe('çıkış kodu 3');
    expect(errorReason(undefined, null)).toBe('çıkış kodu yok');
  });

  it('uzun nedeni kısaltır', () => {
    const reason = errorReason(`Hata: ${'x'.repeat(500)}`, 1);
    expect(reason.length).toBe(160);
    expect(reason.endsWith('…')).toBe(true);
  });
});

const ok = (plate, osmCount = 10, wdCount = 20) => ({
  plate,
  iso: `TR-${String(plate).padStart(2, '0')}`,
  osm: { ok: true, path: `data-raw/osm/${plate}.json`, count: osmCount, nameQuery: 'skipped' },
  wikidata: { ok: true, path: `data-raw/wikidata/${plate}.json`, count: wdCount },
});

describe('buildMapSummary', () => {
  const provinces = [
    { plate: 44, name: 'Malatya' },
    { plate: 62, name: 'Tunceli' },
    { plate: 12, name: 'Bingöl' },
  ];

  it('il başına OSM ve Wikidata sayısını ya da hatayı tablo olarak yazar', () => {
    const results = [
      ok(44, 312, 540),
      { ...ok(62), osm: { ok: false, path: 'data-raw/osm/62.json', error: 'HTTP 504 | yoğun\nikinci satır' } },
      { ...ok(12, 90), wikidata: { ok: false, path: 'data-raw/wikidata/12.json', error: 'süre aşımı' } },
    ];
    const summary = buildMapSummary([44, 62, 12], results, provinces);
    expect(summary).toContain('| İl | OSM öğe sayısı | Wikidata öğe sayısı |');
    expect(summary).toContain('| 44 Malatya (TR-44) | 312 (ada göre arama: skipped) | 540 |');
    // Dikey çizgi ve satır sonu tabloyu bozmaz.
    expect(summary).toContain('| 62 Tunceli (TR-62) | hata: HTTP 504 \\| yoğun ikinci satır | 20 |');
    expect(summary).toContain('| 12 Bingöl (TR-12) | 90 (ada göre arama: skipped) | hata: süre aşımı |');
    expect(summary).toContain('OSM: 2/3 il başarılı. Wikidata: 2/3 il başarılı.');
    expect(summary).toContain('ODbL 1.0');
    expect(summary).toContain('CC0 1.0');
  });

  it('sonucu olmayan ili "çalışmadı" yazar; il adı yoksa plaka ve ISO yeter', () => {
    const summary = buildMapSummary([44, 4], [ok(44)], []);
    expect(summary).toContain('| 4 (TR-04) | çalışmadı | çalışmadı |');
  });
});

describe('successfulPaths ve commitMessage', () => {
  it('yalnızca başarıyla çekilen ve diskte olan dosyaları verir', () => {
    const results = [
      ok(44),
      { ...ok(62), osm: { ok: false, path: 'data-raw/osm/62.json', error: 'x' } },
      ok(12),
    ];
    const onDisk = new Set(['data-raw/osm/44.json', 'data-raw/wikidata/44.json', 'data-raw/osm/62.json', 'data-raw/wikidata/62.json', 'data-raw/osm/12.json']);
    expect(successfulPaths(results, (path) => onDisk.has(path))).toEqual([
      'data-raw/osm/44.json',
      'data-raw/wikidata/44.json',
      'data-raw/wikidata/62.json',
      'data-raw/osm/12.json',
    ]);
  });

  it('tek ilde ileti bugünküyle aynıdır', () => {
    expect(commitMessage([ok(23)])).toBe('Harita verisi: TR-23');
  });

  it('çok ilde en az bir dosyası çekilen illeri sayar', () => {
    const failedBoth = {
      ...ok(12),
      osm: { ok: false, path: '', error: 'x' },
      wikidata: { ok: false, path: '', error: 'y' },
    };
    expect(commitMessage([ok(44), failedBoth, ok(4)])).toBe('Harita verisi: TR-44, TR-04');
  });
});

describe('checkMapOutcome', () => {
  it('hepsi başarılıysa hata ve uyarı yoktur', () => {
    expect(checkMapOutcome([44, 62], [ok(44), ok(62)])).toEqual({ errors: [], warnings: [], osmOk: 2, wikidataOk: 2 });
  });

  it('bir ilin OSM hatası kırmızıdır, yalnız Wikidata hatası sarıdır', () => {
    const results = [
      { ...ok(44), wikidata: { ok: false, path: '', error: 'süre aşımı' } },
      { ...ok(62), osm: { ok: false, path: '', error: 'HTTP 504' } },
    ];
    const outcome = checkMapOutcome([44, 62], results);
    expect(outcome.errors).toEqual(['TR-62: OSM verisi çekilemedi (HTTP 504)']);
    expect(outcome.warnings).toEqual(['TR-44: Wikidata verisi çekilemedi (süre aşımı)']);
  });

  it('yalnız Wikidata hatasında iş kırmızı olmaz', () => {
    const results = [{ ...ok(23), wikidata: { ok: false, path: '', error: 'HTTP 429' } }];
    const outcome = checkMapOutcome([23], results);
    expect(outcome.errors).toEqual([]);
    expect(outcome.warnings).toHaveLength(1);
  });

  it('işlenmeyen il kırmızıdır', () => {
    const outcome = checkMapOutcome([44, 62], [ok(44)]);
    expect(outcome.errors).toEqual(['TR-62: il işlenmedi (iş yarıda kesilmiş olabilir)']);
  });
});

describe('yarıda kalan il (OSM bitti, Wikidata çalışmadı)', () => {
  const half = { ...ok(62, 90), wikidata: null };

  it('OSM dosyası kaydedilir, il kayıt iletisine girer', () => {
    expect(successfulPaths([half], () => true)).toEqual(['data-raw/osm/62.json']);
    expect(commitMessage([half])).toBe('Harita verisi: TR-62');
    expect(commitMessage([{ ...half, osm: { ok: false, path: '', error: 'x' } }])).toBe('Harita verisi: ');
  });

  it('özette Wikidata "çalışmadı" yazar', () => {
    const summary = buildMapSummary([62], [half]);
    expect(summary).toContain('| 62 (TR-62) | 90 (ada göre arama: skipped) | çalışmadı |');
    expect(summary).toContain('OSM: 1/1 il başarılı. Wikidata: 0/1 il başarılı.');
  });

  it('OSM sayılır, Wikidata için "çalışmadı" uyarısı verir, "başarısız" demez', () => {
    expect(checkMapOutcome([62], [half])).toEqual({
      errors: [],
      warnings: ['TR-62: Wikidata çekimi çalışmadı (iş yarıda kesilmiş olabilir)'],
      osmOk: 1,
      wikidataOk: 0,
    });
  });
});
