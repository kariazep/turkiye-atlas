import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildDistrictSummary,
  checkDistrictOutcome,
  districtCommitMessage,
  districtOutputPaths,
  runDistrictBatch,
} from './district-batch.mjs';
import { relationOf, sampleResponse } from './district-sample.testHelper.mjs';

const { projection } = JSON.parse(readFileSync('src/data/turkey-map.json', 'utf8'));

// Örnek dört ilçelidir; dört ilçeli illerin (74 Bartın, 76 Iğdır, 79 Kilis) plakasıyla kullanılır, yalnızca ISO kodu değişir.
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

const fetchOk = async (plate) => ({ data: responseFor(plate), server: 'overpass.example', queryMode: 'subarea' });

describe('çok illi ilçe çekimi', () => {
  it('her il için çizim ve köken kaydı yazar; iller arasında 30 sn bekler', async () => {
    const { results, files, waits, logs, steps } = await run([74, 76], fetchOk);
    expect([...files.keys()]).toEqual([
      'src/data/districts/74.json',
      'data-raw/ilce/74.json',
      'src/data/districts/76.json',
      'data-raw/ilce/76.json',
    ]);
    expect(waits).toEqual([30_000]);
    expect(steps).toEqual([1, 2]);
    expect(logs.some((line) => line.startsWith('TR-76: 4 ilçe') && line.includes('(overpass.example, "subarea" sorgusu)'))).toBe(true);
    const text = files.get('src/data/districts/74.json');
    expect(results[0]).toMatchObject({ plate: 74, ok: true, districts: 4, bytes: Buffer.byteLength(text), warnings: [] });
    expect(results[0].sizes['0.3']).toBeLessThan(results[0].sizes['0.25']);
    expect(JSON.parse(files.get('data-raw/ilce/74.json'))).toMatchObject({
      osmBase: '2026-12-20T00:00:00Z',
      provinceRelation: 100,
      districtCount: 4,
      tolerance: 0.25,
      server: 'overpass.example',
      queryMode: 'subarea',
    });
  });

  it('bozuk ya da çekilemeyen il yazılmaz, neden günlüktedir, öteki iller sürer', async () => {
    const { results, files, logs } = await run([74, 76, 79], async (plate) => {
      if (plate === 76) throw new Error('Overpass sunucularının hiçbiri yanıt veremedi');
      const data = responseFor(plate);
      if (plate === 74) relationOf(data, 202).members.shift();
      return { data, server: 'overpass.example' };
    });
    expect(results.map((result) => result.ok)).toEqual([false, false, true]);
    expect([...files.keys()]).toEqual(['src/data/districts/79.json', 'data-raw/ilce/79.json']);
    expect(logs.some((line) => /^Hata \(TR-74\): Palu \(ilişki 202\): halka kapanmıyor/.test(line))).toBe(true);
    expect(logs).toContain('Hata (TR-76): Overpass sunucularının hiçbiri yanıt veremedi');

    const outcome = checkDistrictOutcome([74, 76, 79, 6], results);
    expect(outcome).toMatchObject({ ok: 1, missing: [74, 76, 6] });
    expect(outcome.errors[2]).toBe('TR-06: il işlenmedi (iş yarıda kesilmiş olabilir)');
    const summary = buildDistrictSummary([74, 76, 79, 6], results, [{ plate: 79, name: 'Kilis' }]);
    expect(summary).toMatch(/\| 79 Kilis \| 4 \| \d+,\d KB \| – \|/);
    expect(summary).toContain('Eksik iller (yalnızca bunları yeniden çalıştır): `74,76,6`');
    expect(summary).toMatch(/0\.25 birimde .* 0\.3 birimde/);
    expect(districtCommitMessage(results)).toBe('İlçe sınırları: TR-79 [skip ci]');
    expect(districtOutputPaths(results, (path) => path.startsWith('src/'))).toEqual(['src/data/districts/79.json']);
  });

  it('ilçe sayısı tutmayan il yazılmaz ve başarısız sayılır; neden sayıyı ve gelen adları söyler', async () => {
    const { results, files } = await run([79, 34], async (plate) => {
      const data = responseFor(plate);
      if (plate === 79) data.elements = data.elements.filter(({ id }) => id !== 202);
      return { data, server: 'overpass.example' };
    });
    expect(files.size).toBe(0);
    expect(results.map(({ ok }) => ok)).toEqual([false, false]);
    expect(results[0].error).toMatch(/^ilçe sayısı 3, beklenen 4; gelenler: Ağın, Elazığ Merkez, Keban; il sınırının/);
    expect(results[1].error).toContain('ilçe sayısı 4, beklenen 39');
    expect(checkDistrictOutcome([79, 34], results).missing).toEqual([79, 34]);
  });
});
