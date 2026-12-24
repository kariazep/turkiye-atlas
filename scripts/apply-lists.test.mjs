import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ATLAS_DIR, LISTS_DIR, run } from './apply-lists.ts';
import { readAtlasTexts } from './lib/atlas-dir.ts';
import { list, sampleAtlas } from './lib/lists-sample.testHelper.mjs';

let errorLines;
beforeEach(() => {
  errorLines = [];
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation((line) => errorLines.push(line));
});

describe('data-raw/liste', () => {
  it('atlas listelerle aynıdır (değilse: npm run apply:lists)', () => {
    const code = run(['--check'], LISTS_DIR, ATLAS_DIR);
    expect(errorLines).toEqual([]);
    expect(code).toBe(0);
  });

  it('pakete girmez: src/ içinden adı geçmez', () => {
    const files = readdirSync('src', { recursive: true }).filter((name) => /\.(tsx?|css)$/.test(name));
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((name) => readFileSync(join('src', name), 'utf8').includes('data-raw'))).toEqual([]);
  });
});

describe('npm run apply:lists', () => {
  let dir;
  let lists;
  let atlas;
  const writeAtlas = (files) => {
    for (const { name, text } of files) writeFileSync(join(atlas, name), text);
  };
  const writeList = (name, data) => writeFileSync(join(lists, name), JSON.stringify(data));
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'liste-'));
    lists = join(dir, 'liste');
    atlas = join(dir, 'atlas');
    mkdirSync(atlas);
    mkdirSync(lists);
  });
  afterEach(() => rmSync(dir, { recursive: true }));

  it('liste klasörü yokken ve boşken depodaki atlasın bütün baytları aynı kalır', () => {
    const real = readAtlasTexts(ATLAS_DIR);
    writeAtlas(real);
    for (const folder of [join(dir, 'olmayan'), lists]) {
      expect(run(['--check'], folder, atlas)).toBe(0);
      expect(run([], folder, atlas)).toBe(0);
      expect(readAtlasTexts(atlas)).toEqual(real);
    }
  });

  it('uygular, ikinci çalıştırmada dosyaya dokunmaz; denetim önce hata verir, sonra temizdir', () => {
    writeAtlas(sampleAtlas());
    writeList('kinds.json', { readOn: '2026-12-24', rows: [{ id: '38-ornek-kale', set: { kind: 'kule' } }] });
    const free = { id: '38-ornek-muze', set: { fee: 'ucretsiz' }, remove: ['museumCard'], addSource: false };
    writeList('fees.json', list([free]));

    expect(run(['--check'], lists, atlas)).toBe(1);
    expect(readAtlasTexts(atlas)).toEqual(sampleAtlas());
    // Listeler ada göre sırayla okunur.
    expect(errorLines).toEqual([
      '38-kayseri.json  38-ornek-muze  fee: listede "ucretsiz", atlasta "ucretli"',
      '38-kayseri.json  38-ornek-muze  museumCard: listede silinecek, atlasta true',
      '38-kayseri.json  38-ornek-kale  kind: listede "kule", atlasta "kale"',
      'Atlas listelerden 3 yerde ayrılıyor. "npm run apply:lists" ile uygula.',
    ]);

    expect(run([], lists, atlas)).toBe(0);
    const applied = readAtlasTexts(atlas);
    expect(applied[0].text).toContain('"kind": "kule"');
    expect(applied[1]).toEqual(sampleAtlas()[1]);
    expect(run([], lists, atlas)).toBe(0);
    expect(readAtlasTexts(atlas)).toEqual(applied);
    expect(run(['--check'], lists, atlas)).toBe(0);
  });

  it('denetim atlasta olmayan alanı yazar, updatedOn ayrılığına bakmaz', () => {
    writeAtlas(sampleAtlas());
    writeList('months.json', list([{ province: 38, set: { bestMonths: [5, 6] } }]));
    expect(run(['--check'], lists, atlas)).toBe(1);
    expect(errorLines[0]).toBe('38-kayseri.json  38  bestMonths: listede [5,6], atlasta yok');
    writeList('months.json', { readOn: '2026-12-30', rows: [{ id: '38-ornek-kale', set: { kind: 'kale' } }] });
    expect(run(['--check'], lists, atlas)).toBe(0);
  });

  it('bir listede hata varsa hiçbir il dosyası yazılmaz', () => {
    writeAtlas(sampleAtlas());
    writeList('fees.json', list([{ id: '38-ornek-kale', set: { fee: 'ucretsiz' } }]));
    writeList('kinds.json', list([{ id: '44-ornek-kopru', set: { kind: 'viyaduk' } }]));
    expect(run([], lists, atlas)).toBe(1);
    expect(errorLines[0]).toMatch(/^HATA {2}44-malatya\.json, places\[0\] \(44-ornek-kopru\)\.kind: /);
    expect(errorLines.at(-1)).toBe('1 hata; hiçbir il dosyası yazılmadı.');
    expect(readAtlasTexts(atlas)).toEqual(sampleAtlas());
    expect(run(['--check'], lists, atlas)).toBe(1);
  });
});
