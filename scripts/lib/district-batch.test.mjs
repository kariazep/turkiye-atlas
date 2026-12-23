import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildDistrictSummary,
  checkDistrictOutcome,
  districtCommitMessage,
  districtOutputPaths,
  runDistrictBatch,
} from './district-batch.mjs';
import { buildDistrictQuery } from './district-query.mjs';
import { relationOf, sampleResponse } from './district-sample.testHelper.mjs';

const { projection } = JSON.parse(readFileSync('src/data/turkey-map.json', 'utf8'));

// Örnek il başka plakayla da kullanılabilsin diye yalnızca ISO kodu değişir.
function responseFor(plate) {
  const data = sampleResponse();
  relationOf(data, 100).tags['ISO3166-2'] = `TR-${String(plate).padStart(2, '0')}`;
  return data;
}

async function run(plates, fetchRaw) {
  const files = new Map();
  const waits = [];
  const logs = [];
  const steps = [];
  const results = await runDistrictBatch({
    plates,
    projection,
    fetchRaw,
    writeText: (path, text) => files.set(path, text),
    sleep: async (ms) => void waits.push(ms),
    log: (line) => logs.push(line),
    onResult: (list) => steps.push(list.length),
  });
  return { results, files, waits, logs, steps };
}

const fetchOk = async (plate) => ({ data: responseFor(plate), server: 'overpass.example' });

describe('ilçe sorgusu', () => {
  it('il sınırını ISO koduyla, ilçeleri hem alanla hem il sınırındaki yollarla, geometrisiyle ister', () => {
    expect(buildDistrictQuery(4)).toBe(`[out:json][timeout:180];
rel["boundary"="administrative"]["admin_level"="4"]["ISO3166-2"="TR-04"]->.il;
area["ISO3166-2"="TR-04"]->.alan;
way(r.il)->.sinir;
(
  .il;
  rel["boundary"="administrative"]["admin_level"="6"](area.alan);
  rel["boundary"="administrative"]["admin_level"="6"](bw.sinir);
);
out geom;`);
  });
});

describe('çok illi ilçe çekimi', () => {
  it('her il için çizim ve köken kaydı yazar; iller arasında 30 sn bekler', async () => {
    const { results, files, waits, steps } = await run([23, 34], fetchOk);
    expect([...files.keys()]).toEqual([
      'src/data/districts/23.json',
      'data-raw/ilce/23.json',
      'src/data/districts/34.json',
      'data-raw/ilce/34.json',
    ]);
    expect(waits).toEqual([30_000]);
    expect(steps).toEqual([1, 2]);
    const text = files.get('src/data/districts/23.json');
    expect(results[0]).toMatchObject({ plate: 23, ok: true, districts: 4, bytes: Buffer.byteLength(text), warnings: [] });
    expect(results[0].sizes['0.25']).toBeLessThan(results[0].sizes['0.15']);
    expect(JSON.parse(files.get('data-raw/ilce/23.json'))).toMatchObject({
      osmBase: '2026-12-20T00:00:00Z',
      provinceRelation: 100,
      districtCount: 4,
      tolerance: 0.15,
      server: 'overpass.example',
    });
  });

  it('bozuk ya da çekilemeyen il yazılmaz, neden günlüktedir, öteki iller sürer', async () => {
    const { results, files, logs } = await run([23, 34, 42], async (plate) => {
      if (plate === 34) throw new Error('Overpass sunucularının hiçbiri yanıt veremedi');
      const data = responseFor(plate);
      if (plate === 23) relationOf(data, 202).members.shift();
      return { data, server: 'overpass.example' };
    });
    expect(results.map((result) => result.ok)).toEqual([false, false, true]);
    expect([...files.keys()]).toEqual(['src/data/districts/42.json', 'data-raw/ilce/42.json']);
    expect(logs.some((line) => /^Hata \(TR-23\): Palu \(ilişki 202\): halka kapanmıyor/.test(line))).toBe(true);
    expect(logs).toContain('Hata (TR-34): Overpass sunucularının hiçbiri yanıt veremedi');

    const outcome = checkDistrictOutcome([23, 34, 42, 6], results);
    expect(outcome).toMatchObject({ ok: 1, missing: [23, 34, 6] });
    expect(outcome.errors[2]).toBe('TR-06: il işlenmedi (iş yarıda kesilmiş olabilir)');
    const summary = buildDistrictSummary([23, 34, 42, 6], results, [{ plate: 42, name: 'Konya' }]);
    expect(summary).toMatch(/\| 42 Konya \| 4 \| \d+,\d KB \| – \|/);
    expect(summary).toContain('Eksik iller (yalnızca bunları yeniden çalıştır): `23,34,6`');
    expect(summary).toMatch(/0\.15 birimde .* 0\.2 birimde .* 0\.25 birimde/);
    expect(districtCommitMessage(results)).toBe('İlçe sınırları: TR-42 [skip ci]');
    expect(districtOutputPaths(results, (path) => path.startsWith('src/'))).toEqual(['src/data/districts/42.json']);
  });
});
