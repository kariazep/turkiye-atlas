import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ATLAS_DIR, LISTS_DIR, run } from './apply-lists.ts';
import { readAtlasTexts, readJsonTexts } from './lib/atlas-dir.ts';
import { applyLists } from './lib/lists.ts';
import { candidate, list, sampleAtlas, toText } from './lib/lists-sample.testHelper.mjs';
import { CANDIDATES_PATH } from './match-osm.ts';

// Örnek verinin bugünü.
const TODAY = '2026-12-30';
// Depodaki dosyalarda gün denetimi komutundur; bu testlerin sonucu takvime bağlı değildir.
const ANY_DAY = '9999-12-31';

// Dolu disk: adı failsOn'u içeren dosyanın yazımı yarıda kesilir.
const disk = vi.hoisted(() => ({ failsOn: null }));
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal();
  const writeFile = (path, text) => {
    if (disk.failsOn === null || !path.includes(disk.failsOn)) return fs.writeFileSync(path, text);
    fs.writeFileSync(path, text.slice(0, text.length / 2));
    throw new Error('ENOSPC');
  };
  return { ...fs, writeFileSync: writeFile };
});

let logLines;
let errorLines;
beforeEach(() => {
  disk.failsOn = null;
  logLines = [];
  errorLines = [];
  vi.spyOn(console, 'log').mockImplementation((line) => logLines.push(line));
  vi.spyOn(console, 'error').mockImplementation((line) => errorLines.push(line));
});
const warningLines = () => logLines.filter((line) => line.startsWith('UYARI  '));

describe('data-raw/liste', () => {
  it('klasörde liste, her listede satır vardır', () => {
    const lists = readJsonTexts(LISTS_DIR).map(({ name, text }) => ({ name, rows: JSON.parse(text).rows.length }));
    expect(lists.length).toBeGreaterThan(0);
    expect(lists.filter(({ rows }) => rows === 0)).toEqual([]);
  });

  it('atlas listelerle ve kimlik adaylarıyla aynıdır (değilse: listeyi düzelt ya da npm run apply:lists)', () => {
    const code = run(['--check'], LISTS_DIR, ATLAS_DIR, ANY_DAY, CANDIDATES_PATH);
    expect(errorLines).toEqual([]);
    expect(code).toBe(0);
  });

  it('pakete girmez: src/ içinden adı geçmez', () => {
    const files = readdirSync('src', { recursive: true }).filter((name) => /\.(tsx?|css)$/.test(name));
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((name) => readFileSync(join('src', name), 'utf8').includes('data-raw'))).toEqual([]);
  });
});

describe('data-raw/kimlik/osm-adaylari.json', () => {
  const { records: candidates } = JSON.parse(readFileSync(CANDIDATES_PATH, 'utf8'));
  // Kaydın anahtarı → atlastaki kimlikleri.
  const idsByKey = new Map(
    readAtlasTexts(ATLAS_DIR).flatMap(({ text }) => {
      const { places, venues } = JSON.parse(text);
      return [...places.map((record) => [`yer:${record.id}`, record.ids]), ...venues.map((record) => [`mekan:${record.id}`, record.ids])];
    }),
  );
  const applicable = candidates.filter((row) => row.nameMatches === true && row.shared === false && row.kapali === undefined);

  it('adı uyan ve öğesi ortak olmayan her adayın kimliği kaydında yazılıdır', () => {
    // Satırlar boşalırsa aşağıdaki denetimler sessizce geçerdi.
    expect(applicable.length).toBeGreaterThan(candidates.length / 2);
    const empty = applicable.filter(({ key, osm, wikidata }) => {
      const ids = idsByKey.get(key);
      // Öğesi atlastakinden ayrılan adayın Wikidata kimliği yazılmaz.
      return ids?.osm === undefined || (ids.osm === osm && wikidata !== undefined && ids.wikidata === undefined);
    });
    expect(empty.map(({ key }) => key)).toEqual([]);
  });

  it('atlasta dolu olup adaydan ayrılan her kimlik uyarıdır, hata değildir', () => {
    const differing = applicable.flatMap((row) => {
      const ids = idsByKey.get(row.key);
      return ['osm', 'wikidata']
        .filter((part) => row[part] !== undefined && ids[part] !== undefined && ids[part] !== row[part])
        .map((part) => `${row.key.split(':')[1]}  ids.${part}: adayda "${row[part]}", atlasta "${ids[part]}"`);
    });
    expect(run(['--check'], LISTS_DIR, ATLAS_DIR, ANY_DAY, CANDIDATES_PATH)).toBe(0);
    expect(warningLines()).toHaveLength(differing.length);
    expect(warningLines().map((line) => line.split('  ').slice(2).join('  ')).sort()).toEqual(differing.sort());
  });

  it('adaylardan gelen kimlikler silinip yeniden uygulanınca atlas bayt bayt aynıdır: başka hiçbir kimlik değişmez', () => {
    const atlas = readAtlasTexts(ATLAS_DIR);
    const rowById = new Map(applicable.map((row) => [row.key.split(':')[1], row]));
    let removed = 0;
    const stripped = atlas.map(({ name, text }) => {
      const data = JSON.parse(text);
      for (const record of [...data.places, ...data.venues]) {
        for (const part of ['osm', 'wikidata']) {
          const value = rowById.get(record.id)?.[part];
          if (value === undefined || record.ids?.[part] !== value) continue;
          delete record.ids[part];
          removed += 1;
        }
        if (record.ids !== undefined && Object.keys(record.ids).length === 0) delete record.ids;
      }
      return { name, text: toText(data) };
    });
    // Çekim günü eski verilir: yeniden çekilen il, kimliği değişmese de updatedOn'u kaydırırdı.
    const old = candidates.map((row) => ({ ...row, fetchedOn: '2026-01-01' }));
    const { errors, differences, files } = applyLists(stripped, [], old);
    expect(errors).toEqual([]);
    expect(differences).toHaveLength(removed);
    const applied = new Map(files.map(({ name, text }) => [name, text]));
    expect(stripped.map(({ name, text }) => ({ name, text: applied.get(name) ?? text }))).toEqual(atlas);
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

  it('liste klasörü yokken ve boşken hata verir; depodaki atlasın bütün baytları aynı kalır', () => {
    const real = readAtlasTexts(ATLAS_DIR);
    writeAtlas(real);
    for (const folder of [join(dir, 'olmayan'), lists]) {
      errorLines = [];
      expect(run(['--check'], folder, atlas, TODAY)).toBe(1);
      expect(run([], folder, atlas, TODAY)).toBe(1);
      expect(errorLines).toEqual(Array(2).fill(`HATA  Liste dosyası yok: ${folder}`));
      expect(readAtlasTexts(atlas)).toEqual(real);
    }
  });

  it.each([[['--chek']], [['check']], [['--check', '--yaz']]])('tanınmayan argümanda hiçbir şey yazmaz: %j', (args) => {
    writeAtlas(sampleAtlas());
    writeList('kinds.json', list([{ id: '38-ornek-kale', set: { kind: 'kule' } }]));
    expect(run(args, lists, atlas, TODAY)).toBe(1);
    expect(errorLines).toEqual([`Tanınmayan argüman: ${args.at(-1)}. Kullanım: npm run apply:lists [-- --check]`]);
    expect(logLines).toEqual([]);
    expect(readAtlasTexts(atlas)).toEqual(sampleAtlas());
  });

  it('bugünden ileri okuma ve çekim gününde hata verir, hiçbir il dosyası yazılmaz', () => {
    writeAtlas(sampleAtlas());
    const row = { id: '38-ornek-kale', set: { kind: 'kule' } };
    const path = join(dir, 'osm-adaylari.json');
    const writeCandidate = (fetchedOn) =>
      writeFileSync(path, JSON.stringify({ records: [candidate('yer:38-ornek-kale', { fetchedOn })] }));

    writeList('kinds.json', list([row], { readOn: '2026-12-31' }));
    writeCandidate('2026-12-31');
    expect(run([], lists, atlas, TODAY, path)).toBe(1);
    expect(errorLines).toEqual([
      'HATA  kinds.json: "readOn" bugünden ileri: 2026-12-31',
      'HATA  yer:38-ornek-kale kimlik adayının çekim günü bugünden ileri: 2026-12-31',
      '2 hata; hiçbir il dosyası yazılmadı.',
    ]);
    expect(readAtlasTexts(atlas)).toEqual(sampleAtlas());

    writeList('kinds.json', list([row], { readOn: TODAY }));
    writeCandidate(TODAY);
    expect(run([], lists, atlas, TODAY, path)).toBe(0);
    expect(JSON.parse(readAtlasTexts(atlas)[0].text).updatedOn).toBe(TODAY);
  });

  it('hata satırındaki dış metin yeni satır açmaz', () => {
    writeAtlas(sampleAtlas());
    writeList('kinds.json', list([{ id: '38-ornek-kale', set: { kind: 'kule' } }]));
    const path = join(dir, 'osm-adaylari.json');
    writeFileSync(path, JSON.stringify({ records: [candidate('yer:38-yok\n::error::sahte')] }));
    expect(run([], lists, atlas, TODAY, path)).toBe(1);
    expect(errorLines[0]).toContain('yer:38-yok ::error::sahte');
    expect(errorLines.filter((line) => /[\r\n]/.test(line))).toEqual([]);
  });

  it('yazım yarıda kesilirse bütün il dosyaları eski hâliyle durur; geçici dosya kalmaz', () => {
    writeAtlas(sampleAtlas());
    const names = sampleAtlas().map(({ name }) => name);
    const row = (id) => ({ id, set: { kind: 'kule' } });
    writeList('kinds.json', list([row('38-ornek-kale'), row('44-ornek-kopru')]));
    disk.failsOn = '44-malatya';
    expect(() => run([], lists, atlas, TODAY)).toThrow('ENOSPC');
    expect(readdirSync(atlas).sort()).toEqual(names);
    expect(readAtlasTexts(atlas)).toEqual(sampleAtlas());

    disk.failsOn = null;
    expect(run([], lists, atlas, TODAY)).toBe(0);
    expect(readdirSync(atlas).sort()).toEqual(names);
    expect(run(['--check'], lists, atlas, TODAY)).toBe(0);
  });

  it('uygular, ikinci çalıştırmada dosyaya dokunmaz; denetim önce hata verir, sonra temizdir', () => {
    writeAtlas(sampleAtlas());
    writeList('kinds.json', { readOn: '2026-12-24', rows: [{ id: '38-ornek-kale', set: { kind: 'kule' } }] });
    const free = { id: '38-ornek-muze', set: { fee: 'ucretsiz' }, remove: ['museumCard'], addSource: false };
    writeList('fees.json', list([free]));

    expect(run(['--check'], lists, atlas, TODAY)).toBe(1);
    expect(readAtlasTexts(atlas)).toEqual(sampleAtlas());
    // Listeler ada göre sırayla okunur.
    expect(errorLines).toEqual([
      '38-kayseri.json  38-ornek-muze  fee: listede "ucretsiz", atlasta "ucretli"',
      '38-kayseri.json  38-ornek-muze  museumCard: listede silinecek, atlasta true',
      '38-kayseri.json  38-ornek-kale  kind: listede "kule", atlasta "kale"',
      'Atlas listelerden 3 yerde ayrılıyor. Listedeki doğruysa "npm run apply:lists" ile uygula; atlastaki doğruysa listeyi düzelt.',
    ]);

    expect(run([], lists, atlas, TODAY)).toBe(0);
    const applied = readAtlasTexts(atlas);
    expect(applied[0].text).toContain('"kind": "kule"');
    expect(applied[1]).toEqual(sampleAtlas()[1]);
    expect(run([], lists, atlas, TODAY)).toBe(0);
    expect(readAtlasTexts(atlas)).toEqual(applied);
    expect(run(['--check'], lists, atlas, TODAY)).toBe(0);
  });

  it('denetim atlasta olmayan alanı yazar, updatedOn ayrılığına bakmaz', () => {
    writeAtlas(sampleAtlas());
    writeList('months.json', list([{ province: 38, set: { bestMonths: [5, 6] } }]));
    expect(run(['--check'], lists, atlas, TODAY)).toBe(1);
    expect(errorLines[0]).toBe('38-kayseri.json  38  bestMonths: listede [5,6], atlasta yok');
    writeList('months.json', { readOn: '2026-12-30', rows: [{ id: '38-ornek-kale', set: { kind: 'kale' } }] });
    expect(run(['--check'], lists, atlas, TODAY)).toBe(0);
  });

  it('kimlik adaylarını da uygular; dolu alandan ayrılan aday uyarıdır, çıkış kodunu değiştirmez', () => {
    writeAtlas(sampleAtlas());
    const path = join(dir, 'osm-adaylari.json');
    const records = [candidate('yer:38-ornek-kale'), candidate('yer:38-ornek-muze'), candidate('yer:44-ornek-kopru', { shared: true })];
    writeFileSync(path, JSON.stringify({ records }));
    // Atlastakiyle aynı bir liste: ayrılık yalnızca adaydan gelir.
    writeList('kinds.json', list([{ id: '38-ornek-kale', set: { kind: 'kale' }, addSource: false }]));
    const warning = 'UYARI  38-kayseri.json  38-ornek-muze  ids.osm: adayda "way/10", atlasta "way/1"';

    expect(run(['--check'], lists, atlas, TODAY, path)).toBe(1);
    expect(errorLines).toEqual([
      '38-kayseri.json  38-ornek-kale  ids.osm: listede "way/10", atlasta yok',
      'Atlas listelerden 1 yerde ayrılıyor. Listedeki doğruysa "npm run apply:lists" ile uygula; atlastaki doğruysa listeyi düzelt.',
    ]);
    expect(warningLines()).toEqual([warning]);
    expect(readAtlasTexts(atlas)).toEqual(sampleAtlas());

    expect(run([], lists, atlas, TODAY, path)).toBe(0);
    const [kayseri, malatya] = readAtlasTexts(atlas);
    expect(JSON.parse(kayseri.text).places.map(({ ids }) => ids)).toEqual([{ osm: 'way/10' }, { osm: 'way/1' }]);
    expect(malatya).toEqual(sampleAtlas()[1]);

    logLines = [];
    errorLines = [];
    expect(run(['--check'], lists, atlas, TODAY, path)).toBe(0);
    expect(errorLines).toEqual([]);
    expect(warningLines()).toEqual([warning]);
  });

  it('bir listede hata varsa hiçbir il dosyası yazılmaz', () => {
    writeAtlas(sampleAtlas());
    writeList('fees.json', list([{ id: '38-ornek-kale', set: { fee: 'ucretsiz' } }]));
    writeList('kinds.json', list([{ id: '44-ornek-kopru', set: { kind: 'viyaduk' } }]));
    expect(run([], lists, atlas, TODAY)).toBe(1);
    expect(errorLines[0]).toMatch(/^HATA {2}44-malatya\.json, places\[0\] \(44-ornek-kopru\)\.kind: /);
    expect(errorLines.at(-1)).toBe('1 hata; hiçbir il dosyası yazılmadı.');
    expect(readAtlasTexts(atlas)).toEqual(sampleAtlas());
    expect(run(['--check'], lists, atlas, TODAY)).toBe(1);
  });
});
