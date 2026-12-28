import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { entryKey } from '../src/lib/journal/keys.ts';
import { logText } from './lib/log-text.ts';
import { CANDIDATES_PATH, readPairs, run } from './match-osm.ts';

const pairs = readPairs();
const { attribution, records } = JSON.parse(readFileSync(CANDIDATES_PATH, 'utf8'));
const byKey = new Map(records.map((row) => [row.key, row]));

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('data-raw/kimlik/osm-adaylari.json', () => {
  it('günceldir (değilse: npm run match:osm)', () => {
    expect(run(['--check'], CANDIDATES_PATH, pairs)).toBe(0);
  });

  it('OpenStreetMap atfını taşır', () => {
    expect(attribution).toBe('© OpenStreetMap katkıda bulunanlar, ODbL 1.0');
  });

  it('kaydında OpenStreetMap kimliği yazılı olan her konumlu kayıt aynı kimlikle durur', () => {
    const known = pairs
      .flatMap(({ atlas }) => [
        ...atlas.places.map((record) => ({ key: entryKey('yer', record.id), record })),
        ...atlas.venues.map((record) => ({ key: entryKey('mekan', record.id), record })),
      ])
      .filter(({ record }) => record.ids?.osm !== undefined && record.lat !== null);
    expect(known.length).toBeGreaterThan(0);
    for (const { key, record } of known) expect(byKey.get(key)?.osm, key).toBe(record.ids.osm);
  });

  it('aynı öğeyi paylaşan kayıtlar ayrı satırdadır ve yalnızca onlar ortak işaretlidir', () => {
    const computed = records.filter((row) => row.kapali !== true && row.elle !== true);
    for (const row of computed) {
      const others = records.filter((other) => other !== row && other.osm === row.osm);
      expect(row.shared, row.key).toBe(others.length > 0);
    }
    expect(byKey.size).toBe(records.length);
  });
});

describe('npm run match:osm', () => {
  const dir = mkdtempSync(join(tmpdir(), 'osm-adaylari-'));
  const path = join(dir, 'kimlik/osm-adaylari.json');
  const read = () => readFileSync(path, 'utf8');
  // Dosyanın ilk satırını elle değiştirilmiş gibi yazar.
  const editFirst = (patch) => {
    const file = JSON.parse(read());
    Object.assign(file.records[0], patch);
    writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
  };
  afterAll(() => rmSync(dir, { recursive: true }));

  it('tanınmayan argümanda hata verir, dosya yazmaz', () => {
    expect(run(['--chek'], path, pairs)).toBe(1);
    expect(console.error).toHaveBeenCalledWith('Tanınmayan argüman: --chek. Kullanım: npm run match:osm [-- --check]');
    expect(() => read()).toThrow();
  });

  it('dosya yokken denetim hata verir ve dosya yazmaz; iki çalıştırma aynı dosyayı verir', () => {
    expect(run(['--check'], path, pairs)).toBe(1);
    expect(() => read()).toThrow();
    expect(run([], path, pairs)).toBe(0);
    const first = read();
    expect(run([], path, pairs)).toBe(0);
    expect(read()).toBe(first);
    expect(run(['--check'], path, pairs)).toBe(0);
  });

  it('işaretsiz satır elle değiştirilmişse denetim hata verir, dosyaya dokunmaz; yeniden üretince düzelir', () => {
    const clean = read();
    editFirst({ osm: 'node/1' });
    const edited = read();
    expect(run(['--check'], path, pairs)).toBe(1);
    expect(read()).toBe(edited);
    run([], path, pairs);
    expect(read()).toBe(clean);
  });

  it('elle işaretli satır denetimden geçer ve yeniden üretimde korunur', () => {
    editFirst({ osm: 'node/1', elle: true });
    const edited = read();
    expect(run(['--check'], path, pairs)).toBe(0);
    run([], path, pairs);
    expect(read()).toBe(edited);
  });

  it('bozuk dosyada hata verir, elle yazılmış satırları ezmez', () => {
    writeFileSync(path, '{ "records": [');
    expect(() => run([], path, pairs)).toThrow();
    expect(read()).toBe('{ "records": [');
  });
});

describe('günlük çıktısındaki dış metin', () => {
  const dir = mkdtempSync(join(tmpdir(), 'osm-gunluk-'));
  afterAll(() => rmSync(dir, { recursive: true }));

  it('denetim karakterleri ve satır sonları boşluk olur, öteki metin değişmez', () => {
    expect(logText('Gürkent Otel\n\n::error::x\r\ty\u2028z\u0085')).toBe('Gürkent Otel ::error::x y z ');
    expect(logText('Kız Kulesi — İmera')).toBe('Kız Kulesi — İmera');
  });

  it.each([
    ['a ##[error]x', 'a ## [error]x'],
    ['##[add-mask]x', '## [add-mask]x'],
    ['###[group] ##[##[', '### [group] ## [## ['],
  ])('eski "##[komut]" biçimi satırın her yerinde bölünür: %s', (value, expected) => {
    expect(logText(value)).toBe(expected);
  });

  it('adlar ve etiketler günlükte yeni satır açmaz; dosyaya olduğu gibi yazılır', () => {
    const name = 'Kale\n::error::sahte';
    const element = (osm, patch = {}) => ({ osm, name, lat: 38, lon: 39, tags: {}, ...patch });
    const record = (id, lat) => ({ id, name: 'Kale', lat, lon: 39 });
    const atlas = { province: 23, places: [record('23-a', 38), record('23-b', 37)], foods: [], venues: [] };
    const elements = [element('node/1'), element('node/2'), element('node/3', { lat: 37, tags: { wikidata: 'x\n::error::y' } })];
    const path = join(dir, 'aday.json');
    expect(run([], path, [{ atlas, extract: { fetchedOn: '2026-12-12', elements } }])).toBe(0);
    const lines = console.log.mock.calls.flatMap(([text]) => text.split(/[\r\n]/));
    expect(lines.join('|')).toContain('sahte');
    expect(lines.join('|')).toContain('Biçimi bozuk Wikidata etiketi: 1');
    expect(lines.filter((line) => line.trim().startsWith('::'))).toEqual([]);
    expect(JSON.parse(readFileSync(path, 'utf8')).records[0].name).toBe(name);
  });
});
