import { describe, expect, it } from 'vitest';
import { readAtlasTexts } from './atlas-dir.ts';
import { applyLists, RECORD_ORDER } from './lists.ts';
import { candidate, kayseri, list, malatya, sampleAtlas, toText } from './lists-sample.testHelper.mjs';

const REGISTRATION = { no: 113, date: '2009-06-10', group: 'Yemekler ve çorbalar' };
const NEW_SOURCE = 'Wikipedia (en)';
const UNCHANGED = { errors: [], differences: [], warnings: [], files: [] };

const asFiles = (lists) => lists.map((data, i) => ({ name: `liste-${i + 1}.json`, text: JSON.stringify(data) }));
const apply = (...lists) => applyLists(sampleAtlas(), asFiles(lists));
// Tek listenin tek satırı.
const applyRow = (row, patch) => apply(list([row], patch));
const errorsOf = (...lists) => {
  const { errors, files } = apply(...lists);
  // Hata varsa hiçbir dosya yazılmaz.
  if (errors.length > 0) expect(files).toEqual([]);
  return errors.join('\n');
};
const rowErrors = (row, patch) => errorsOf(list([row], patch));
// Uygulanmış ilk dosya; hata yoksa.
const written = ({ errors, files }) => {
  expect(errors).toEqual([]);
  expect(files).toHaveLength(1);
  return JSON.parse(files[0].text);
};
// Bir metinde ötekine göre eklenen satırlar; kalanı aynı sırada durmalı.
const addedLines = (before, after) => {
  const rest = before.split('\n');
  const added = after.split('\n').filter((line) => (line === rest[0] ? (rest.shift(), false) : true));
  expect(rest).toEqual([]);
  return added.map((line) => line.trim());
};

describe('kayda yazma', () => {
  it('yalnızca listedeki alan, kaynak adı ve dosyanın günü değişir; öteki baytlar aynıdır', () => {
    const { errors, files } = applyRow({ id: '38-ornek-manti', set: { registration: REGISTRATION } });
    expect(errors).toEqual([]);
    expect(files.map(({ name }) => name)).toEqual(['38-kayseri.json']);
    const expected = kayseri();
    expected.updatedOn = '2026-12-24';
    const { sources, verifiedOn, ...rest } = expected.foods[0];
    expected.foods[0] = { ...rest, registration: REGISTRATION, sources: [...sources, NEW_SOURCE], verifiedOn };
    expect(files[0].text).toBe(toText(expected));
  });

  it('yeni alan, sırada kendisinden önce gelen alanın arkasına girer; alt alanlar da sıraya uyar', () => {
    const row = (id, set) => ({ id, set, addSource: false });
    const data = written(
      apply(
        list([
          row('38-ornek-kale', { ids: { wikidata: 'Q1', osm: 'way/2' }, museumCard: true, fee: 'ucretli' }),
          row('38-ornek-kale', { status: 'gecici-kapali' }),
          row('38-ornek-muze', { badges: ['jeopark'], status: 'gecici-kapali', ids: { wikidata: 'Q2' } }),
          row('38-ornek-manti', { registration: { group: 'Bal', date: '2009-06-10', no: 113 }, badges: ['ab-tescil'] }),
          row('38-ornek-lokanta', { status: 'kapandi' }),
          row('38-ornek-hali', { registration: { date: '2010-01-01', no: 5 } }),
          { province: 38, set: { badges: ['jeopark'], bestMonths: [5, 6], whenToGo: 'Örnek cümle.' } },
        ]),
      ),
    );
    const keys = (record) => Object.keys(record).join();
    expect(keys(data)).toBe(
      'schemaVersion,province,updatedOn,contentLevel,whenToGo,bestMonths,badges,places,foods,venues,buys',
    );
    expect(keys(data.places[0])).toBe(
      'id,name,district,kind,lat,lon,status,why,fee,museumCard,ids,sources,verifiedOn',
    );
    expect(keys(data.places[1])).toBe(
      'id,name,district,kind,lat,lon,hook,priority,status,why,fee,museumCard,ids,badges,sources,verifiedOn',
    );
    expect(keys(data.places[0].ids)).toBe('osm,wikidata');
    expect(data.places[1].ids).toEqual({ osm: 'way/1', wikidata: 'Q2' });
    expect(keys(data.foods[0])).toBe(
      'id,name,category,registered,registrationType,description,registration,badges,sources,verifiedOn',
    );
    expect(keys(data.foods[0].registration)).toBe('no,date,group');
    expect(keys(data.venues[0])).toBe('id,name,district,address,lat,lon,status,foods,why,sources,verifiedOn');
    expect(keys(data.buys[0])).toBe('id,name,kind,description,registration,sources,verifiedOn');
  });

  it('var olan alan yerinde değişir', () => {
    const { errors, files } = applyRow({
      id: '38-ornek-muze',
      set: { kind: 'tarihi-alan', why: 'Yeni örnek not.' },
      addSource: false,
    });
    expect(errors).toEqual([]);
    const expected = kayseri();
    expected.updatedOn = '2026-12-24';
    expected.places[1].kind = 'tarihi-alan';
    expected.places[1].why = 'Yeni örnek not.';
    expect(files[0].text).toBe(toText(expected));
  });

  it('mekânın yaklaşık konumu boylamın hemen arkasındadır', () => {
    const { venues } = RECORD_ORDER;
    expect(venues[venues.indexOf('lon') + 1]).toBe('approx');
  });

  it('mekânın türü ve yolu, rolün arkasında ve kuruluş yılının önündedir', () => {
    const { venues } = RECORD_ORDER;
    expect(venues.slice(venues.indexOf('role'), venues.indexOf('founded') + 1)).toEqual(['role', 'kind', 'basis', 'founded']);
  });

  it('dört bölümün kaydı kimliğiyle, il plakasıyla bulunur; değişmeyen il dosyası dönmez', () => {
    const { errors, files } = apply(
      list([
        { id: '38-ornek-kale', set: { fee: 'ucretsiz' } },
        { id: '38-ornek-manti', set: { category: 'corba' } },
        { id: '38-ornek-lokanta', set: { status: 'kapandi' } },
        { id: '38-ornek-hali', set: { kind: 'hediyelik' } },
      ]),
    );
    expect(errors).toEqual([]);
    expect(files.map(({ name }) => name)).toEqual(['38-kayseri.json']);
    expect(written(applyRow({ province: 44, set: { bestMonths: [5] } })).bestMonths).toEqual([5]);
  });

  it('verifiedOn hiçbir kayıtta değişmez', () => {
    const data = written(
      apply(
        list([
          { id: '38-ornek-kale', set: { fee: 'ucretsiz' } },
          { id: '38-ornek-manti', set: { registration: REGISTRATION } },
        ]),
      ),
    );
    for (const record of [...data.places, ...data.foods, ...data.venues, ...data.buys]) {
      expect(record.verifiedOn).toBe('2026-12-01');
    }
  });
});

describe('rozet ve iç içe alan', () => {
  it('rozet eklenir, var olan durur; sıra kapalı listedeki sıradır', () => {
    const data = written(applyRow({ id: '38-ornek-pastirma', set: { badges: ['jeopark', 'ab-tescil'] } }));
    expect(data.foods[1].badges).toEqual(['ab-tescil', 'jeopark', 'turizm-koyu']);
  });

  it('iki liste aynı kayda farklı rozet yazabilir', () => {
    const row = (badge) => list([{ id: '38-ornek-manti', set: { badges: [badge] } }]);
    const data = written(apply(row('nuhun-ambari'), row('ab-tescil')));
    expect(data.foods[0].badges).toEqual(['ab-tescil', 'nuhun-ambari']);
  });

  it('künyenin listede olmayan alt alanı korunur ve ayrılık sayılmaz', () => {
    const row = (set) => ({ id: '38-ornek-pastirma', set, addSource: false });
    const { differences, files } = applyRow(row({ registration: { no: 8, date: '2001-02-03' } }));
    expect(differences).toEqual([
      { file: '38-kayseri.json', target: '38-ornek-pastirma', field: 'registration.no', list: 8, atlas: 7 },
    ]);
    expect(JSON.parse(files[0].text).foods[1].registration).toEqual({ ...kayseri().foods[1].registration, no: 8 });
    const same = row({ registration: { date: '2001-02-03', no: 7 }, badges: ['turizm-koyu'] });
    expect(applyRow(same)).toEqual(UNCHANGED);
  });
});

describe('kaynak adı', () => {
  const row = { id: '38-ornek-kale', set: { fee: 'ucretsiz' } };
  const sourcesOf = (patch, listPatch) => written(applyRow({ ...row, ...patch }, listPatch)).places[0].sources;
  const before = kayseri().places[0].sources;

  it('kayıtta yoksa sona bir kez eklenir, varsa yinelenmez', () => {
    expect(sourcesOf()).toEqual([...before, NEW_SOURCE]);
    expect(sourcesOf({}, { source: 'Wikidata' })).toEqual(before);
    const data = written(
      apply(list([row]), list([{ id: '38-ornek-kale', set: { status: 'gecici-kapali' } }])),
    );
    expect(data.places[0].sources).toEqual([...before, NEW_SOURCE]);
  });

  it('listenin birden çok kaynağı eklenir; satırın kaynakları listeninkinin yerine geçer', () => {
    const sources = { source: undefined, sources: [NEW_SOURCE, 'Habertürk'] };
    expect(sourcesOf({}, sources)).toEqual([...before, NEW_SOURCE, 'Habertürk']);
    expect(sourcesOf({ sources: ['Habertürk'] })).toEqual([...before, 'Habertürk']);
    expect(sourcesOf({ sources: ['Habertürk'] }, { source: undefined })).toEqual([...before, 'Habertürk']);
  });

  it('kaynaksız listede ve "addSource": false satırında kaynaklara dokunulmaz', () => {
    expect(sourcesOf({}, { source: undefined })).toEqual(before);
    expect(sourcesOf({ addSource: false })).toEqual(before);
  });

  it('kütükte olmayan ad hatadır', () => {
    expect(rowErrors(row, { source: 'Kütükte Olmayan' })).toBe(
      'liste-1.json, 1. satır (38-ornek-kale): "Kütükte Olmayan" kaynak kütüğünde yok',
    );
    expect(rowErrors({ ...row, sources: ['Kütükte Olmayan'] })).toContain('kaynak kütüğünde yok');
  });

  it('il satırında ve "addSource": false satırında kütüğe bakılmaz', () => {
    const patch = { source: 'Kütükte Olmayan' };
    const data = written(applyRow({ province: 38, set: { bestMonths: [5, 6] } }, patch));
    expect(data.sources).toBeUndefined();
    expect(sourcesOf({ addSource: false }, patch)).toEqual(before);
  });

  it('yalnızca kaynak adı eksikse o da ayrılıktır', () => {
    const { differences } = applyRow({ id: '38-ornek-muze', set: { fee: 'ucretli' } });
    expect(differences).toEqual([
      { file: '38-kayseri.json', target: '38-ornek-muze', field: 'sources', list: NEW_SOURCE, atlas: before },
    ]);
  });
});

describe('updatedOn', () => {
  const row = { id: '38-ornek-kale', set: { fee: 'ucretsiz' } };
  const updatedOn = (...lists) => written(apply(...lists)).updatedOn;

  it('değişen dosyada listenin okunduğu gün olur, geri gitmez', () => {
    expect(updatedOn(list([row]))).toBe('2026-12-24');
    expect(updatedOn(list([row], { readOn: '2026-12-20' }))).toBe('2026-12-21');
  });

  it('dosyayı değiştiren listelerin en yenisidir; değişiklik getirmeyen liste sayılmaz', () => {
    const second = { id: '38-ornek-manti', set: { category: 'corba' } };
    expect(updatedOn(list([row], { readOn: '2026-12-26' }), list([second]))).toBe('2026-12-26');
    const same = { id: '38-ornek-manti', set: { category: 'yemek' }, addSource: false };
    expect(updatedOn(list([row]), list([same], { readOn: '2026-12-26' }))).toBe('2026-12-24');
  });
});

describe('silme', () => {
  it('alan yalnızca satırda "remove" ile silinir', () => {
    const { errors, differences, files } = applyRow({
      id: '38-ornek-muze',
      set: { fee: 'ucretsiz' },
      remove: ['museumCard'],
      addSource: false,
    });
    expect(errors).toEqual([]);
    expect(differences.at(-1)).toEqual({
      file: '38-kayseri.json',
      target: '38-ornek-muze',
      field: 'museumCard',
      list: undefined,
      atlas: true,
    });
    const place = JSON.parse(files[0].text).places[1];
    expect(place.fee).toBe('ucretsiz');
    expect(place).not.toHaveProperty('museumCard');
  });

  it('"set" olmadan da silinir; alan zaten yoksa değişiklik yoktur', () => {
    const data = written(applyRow({ id: '38-ornek-pastirma', remove: ['badges'], addSource: false }));
    expect(data.foods[1]).not.toHaveProperty('badges');
    expect(applyRow({ id: '38-ornek-kale', remove: ['status'], addSource: false }).files).toEqual([]);
  });

  it('listeden çıkan satır atlastaki alanı silmez', () => {
    const first = apply(
      list([
        { id: '38-ornek-kale', set: { fee: 'ucretsiz' } },
        { id: '38-ornek-manti', set: { registration: REGISTRATION } },
      ]),
    );
    const atlas = [first.files[0], sampleAtlas()[1]];
    const shorter = asFiles([list([{ id: '38-ornek-kale', set: { fee: 'ucretsiz' } }])]);
    expect(applyLists(atlas, shorter)).toEqual(UNCHANGED);
  });

  it('kimlik alanı silinemez: aday boş alanı yeniden doldururdu', () => {
    expect(rowErrors({ id: '38-ornek-muze', remove: ['ids'] })).toBe(
      'liste-1.json, 1. satır (38-ornek-muze): ids listeyle silinmez; ' +
        `adayı data-raw/kimlik/osm-adaylari.json'da "kapali" ile işaretle, atlastaki alanı elle düzelt`,
    );
    expect(rowErrors({ province: 38, remove: ['ids'] })).toContain('(38): ids bu hedefe listeyle yazılamaz');
  });

  it('zorunlu alan silinemez', () => {
    expect(rowErrors({ id: '38-ornek-kale', remove: ['why'] })).toContain('(38-ornek-kale).why: metin olmalı');
  });
});

describe('ikinci çalıştırma', () => {
  it('hiçbir şey değiştirmez', () => {
    const lists = asFiles([
      list([
        { id: '38-ornek-manti', set: { registration: REGISTRATION, badges: ['ab-tescil'] } },
        { id: '38-ornek-muze', set: { fee: 'ucretsiz' }, remove: ['museumCard'] },
        { province: 44, set: { bestMonths: [5, 6, 9, 10], whenToGo: 'Örnek cümle.' } },
      ]),
      list([{ id: '38-ornek-manti', set: { category: 'corba' } }], { readOn: '2026-12-20' }),
    ]);
    const { errors, files } = applyLists(sampleAtlas(), lists);
    expect(errors).toEqual([]);
    expect(files).toHaveLength(2);
    expect(applyLists(files, lists)).toEqual(UNCHANGED);
  });

  it('rozetlerin kayıttaki sırası liste sırasından farklıysa dokunulmaz', () => {
    const data = kayseri();
    data.foods[1].badges = ['turizm-koyu', 'ab-tescil'];
    const lists = asFiles([list([{ id: '38-ornek-pastirma', set: { badges: ['ab-tescil'] }, addSource: false }])]);
    expect(applyLists([{ name: '38-kayseri.json', text: toText(data) }], lists).files).toEqual([]);
  });
});

describe('kimlik adayları', () => {
  const KALE = 'yer:38-ornek-kale';
  const MUZE = 'yer:38-ornek-muze';
  const applyIds = (...candidates) => applyLists(sampleAtlas(), [], candidates);

  it('adı uyan, ortak olmayan adayın kimlikleri boş alana yazılır; kaynak adı eklenmez, öteki baytlar aynıdır', () => {
    const { errors, warnings, files } = applyIds(
      candidate(KALE, { osm: 'relation/5', wikidata: 'Q5' }),
      candidate('mekan:38-ornek-lokanta', { osm: 'node/6' }),
    );
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    const expected = kayseri();
    const withIds = ({ sources, verifiedOn, ...rest }, ids) => ({ ...rest, ids, sources, verifiedOn });
    expected.places[0] = withIds(expected.places[0], { osm: 'relation/5', wikidata: 'Q5' });
    expected.venues[0] = withIds(expected.venues[0], { osm: 'node/6' });
    expect(files).toEqual([{ name: '38-kayseri.json', text: toText(expected) }]);
  });

  it.each([[{ nameMatches: false }], [{ shared: true }], [{ kapali: true }]])('%j satırı yazılmaz', (patch) => {
    expect(applyIds(candidate(KALE, { wikidata: 'Q5', ...patch }))).toEqual(UNCHANGED);
    // Atlasta olmayan kayıt ve ayrılan kimlik için de bir şey denmez.
    expect(applyIds(candidate('yer:38-olmayan', patch), candidate(MUZE, patch))).toEqual(UNCHANGED);
  });

  it('elle düzeltilmiş aday da yazılır', () => {
    expect(written(applyIds(candidate(KALE, { elle: true }))).places[0].ids).toEqual({ osm: 'way/10' });
  });

  it('kimliğin yalnızca boş alt alanı dolar', () => {
    const { warnings, ...result } = applyIds(candidate(MUZE, { osm: 'way/1', wikidata: 'Q2' }));
    expect(warnings).toEqual([]);
    expect(result.differences).toEqual([
      { file: '38-kayseri.json', target: '38-ornek-muze', field: 'ids.wikidata', list: 'Q2', atlas: undefined },
    ]);
    expect(written(result).places[1].ids).toEqual({ osm: 'way/1', wikidata: 'Q2' });
  });

  it('dolu alandan ayrılan aday uyarıdır: alan değişmez, ayrılık sayılmaz', () => {
    const warning = { file: '38-kayseri.json', target: '38-ornek-muze', field: 'ids.osm', list: 'way/9', atlas: 'way/1' };
    expect(applyIds(candidate(MUZE, { osm: 'way/9' }))).toEqual({ ...UNCHANGED, warnings: [warning] });
    // Öğe başkaysa aynı satırın Wikidata kimliği de o öğenindir; boş alana yazılmaz.
    expect(applyIds(candidate(MUZE, { osm: 'way/9', wikidata: 'Q2' }))).toEqual({ ...UNCHANGED, warnings: [warning] });
  });

  it('listenin yazdığı kimlik adaydan önce gelir', () => {
    const ids = asFiles([list([{ id: '38-ornek-kale', set: { ids: { osm: 'way/5' } }, addSource: false }])]);
    const { warnings, ...result } = applyLists(sampleAtlas(), ids, [candidate(KALE, { wikidata: 'Q5' })]);
    expect(written(result).places[0].ids).toEqual({ osm: 'way/5' });
    expect(warnings.map(({ field, list: value }) => [field, value])).toEqual([['ids.osm', 'way/10']]);
  });

  it('updatedOn, dosyayı değiştiren adayın çekim günü olur ama geri gitmez', () => {
    const updatedOn = (...candidates) => written(applyIds(...candidates)).updatedOn;
    expect(updatedOn(candidate(KALE))).toBe('2026-12-21');
    expect(updatedOn(candidate(KALE, { fetchedOn: '2026-12-23' }))).toBe('2026-12-23');
    // Değişiklik getirmeyen aday sayılmaz.
    expect(updatedOn(candidate(KALE), candidate(MUZE, { osm: 'way/1', fetchedOn: '2026-12-23' }))).toBe('2026-12-21');
  });

  it('bugünden ileri çekim günü hatadır; hiçbir dosya yazılmaz', () => {
    const applyOn = (today) => applyLists(sampleAtlas(), [], [candidate(KALE, { fetchedOn: '2026-12-24' })], today);
    expect(written(applyOn('2026-12-24')).places[0].ids).toEqual({ osm: 'way/10' });
    const { errors, files } = applyOn('2026-12-23');
    expect(errors).toEqual(['yer:38-ornek-kale kimlik adayının çekim günü bugünden ileri: 2026-12-24']);
    expect(files).toEqual([]);
  });

  it('atlasta olmayan kayıt ve bozuk kimlik hatadır; hiçbir dosya yazılmaz', () => {
    const missing = applyIds(candidate('yer:38-olmayan'), candidate('38-ornek-kale'), candidate(KALE));
    expect(missing.errors).toEqual([
      'yer:38-olmayan kimlik adayının kaydı atlasta yok; "npm run match:osm" ile adayları yenile',
      '38-ornek-kale kimlik adayının kaydı atlasta yok; "npm run match:osm" ile adayları yenile',
    ]);
    expect(missing.files).toEqual([]);
    const broken = applyIds(candidate(KALE, { osm: 'yol/1' }));
    expect(broken.errors.join()).toContain('(38-ornek-kale).ids.osm:');
    expect(broken.files).toEqual([]);
  });

  it('ikinci çalıştırma hiçbir şey değiştirmez', () => {
    const candidates = [candidate(KALE, { wikidata: 'Q5' }), candidate('yer:44-ornek-kopru', { osm: 'way/11' })];
    const { files } = applyIds(...candidates);
    expect(files).toHaveLength(2);
    expect(applyLists(files, [], candidates)).toEqual(UNCHANGED);
  });
});

describe('hedef ve değer hataları', () => {
  it.each([
    [{ id: '38-olmayan', set: { fee: 'ucretsiz' } }, 'liste-1.json, 1. satır (38-olmayan): atlasta yok'],
    [{ province: 82, set: { bestMonths: [5] } }, 'liste-1.json, 1. satır (82): atlasta yok'],
    [{ province: '38', set: { bestMonths: [5] } }, 'atlasta yok'],
    [{ id: 38, set: { bestMonths: [5] } }, 'atlasta yok'],
    [{ id: '38-ornek-kale', province: 38, set: { fee: 'ucretsiz' } }, '"id" ile "province"ten yalnızca biri yazılmalı'],
    [{ set: { fee: 'ucretsiz' } }, '"id" ile "province"ten yalnızca biri yazılmalı'],
  ])('%j', (row, message) => {
    expect(rowErrors(row)).toContain(message);
  });

  it('aynı alan iki kez geçerse hata verir: aynı listede, iki listede, yazılırken ve silinirken', () => {
    const row = { id: '38-ornek-kale', set: { fee: 'ucretsiz' } };
    expect(errorsOf(list([row, row]))).toBe(
      'liste-1.json, 2. satır (38-ornek-kale): fee birden fazla kez geçiyor (önce liste-1.json, 1. satır)',
    );
    expect(errorsOf(list([row]), list([row]))).toContain('liste-2.json, 1. satır (38-ornek-kale): fee birden fazla');
    expect(rowErrors({ ...row, remove: ['fee'] })).toContain('fee birden fazla kez geçiyor');
    const months = { province: 38, set: { bestMonths: [5] } };
    expect(errorsOf(list([months, months]))).toContain('(38): bestMonths birden fazla');
  });

  it('aynı alanlar farklı kayıtlarda, farklı alanlar aynı kayıtta serbesttir', () => {
    const row = (id, set) => ({ id, set });
    expect(
      errorsOf(
        list([row('38-ornek-kale', { fee: 'ucretsiz' }), row('44-ornek-kopru', { fee: 'ucretsiz' })]),
        list([row('38-ornek-kale', { kind: 'kule' })]),
      ),
    ).toBe('');
  });

  it('aynı rozet aynı kayda iki kez yazılırsa ya da hem yazılıp hem silinirse hata verir', () => {
    const row = { id: '38-ornek-manti', set: { badges: ['ab-tescil'] } };
    const message = 'badges (ab-tescil) birden fazla kez geçiyor';
    expect(errorsOf(list([row]), list([row]))).toContain(message);
    expect(rowErrors({ ...row, set: { badges: ['ab-tescil', 'ab-tescil'] } })).toContain(message);
    expect(rowErrors({ ...row, remove: ['badges'] })).toContain(message);
  });

  it.each([
    ['38-ornek-manti', 'fee', 'ucretsiz'],
    ['38-ornek-kale', 'category', 'yemek'],
    ['38-ornek-kale', 'registration', REGISTRATION],
    ['38-ornek-lokanta', 'kind', 'kale'],
    // Mekânın türü ve yolu il dosyasına elle yazılır.
    ['38-ornek-lokanta', 'kind', 'kebap'],
    ['38-ornek-lokanta', 'basis', 'secki'],
    // Şemada olan ama listeyle yazılmayan alanlar.
    ['38-ornek-kale', 'name', 'Yeni Ad'],
    ['38-ornek-kale', 'lat', 38],
    ['38-ornek-kale', 'verifiedOn', '2026-12-24'],
    ['38-ornek-kale', 'bestMonths', [5]],
  ])('%s kaydına %s yazılamaz', (id, field, value) => {
    const message = `(${id}): ${field} bu hedefe listeyle yazılamaz`;
    expect(rowErrors({ id, set: { [field]: value } })).toContain(message);
    expect(rowErrors({ id, remove: [field] })).toContain(message);
  });

  it('ile izin verilmeyen alan yazılamaz', () => {
    const message = '(38): tagline bu hedefe listeyle yazılamaz';
    expect(rowErrors({ province: 38, set: { tagline: 'Örnek.' } })).toContain(message);
  });

  it.each([
    ['38-ornek-kale', { fee: 'bedava' }, '(38-ornek-kale).fee: şunlardan biri olmalı'],
    ['38-ornek-kale', { fee: null }, 'fee: null olmamalı'],
    ['38-ornek-kale', { museumCard: true }, 'yalnızca fee "ucretli" iken yazılır'],
    ['38-ornek-muze', { fee: 'ucretsiz' }, 'yalnızca fee "ucretli" iken yazılır'],
    ['38-ornek-manti', { registration: { no: 113 } }, 'registration.date: YYYY-AA-GG biçiminde'],
    ['38-ornek-manti', { registration: { ...REGISTRATION, numara: 1 } }, 'registration.numara: tanınmayan alan'],
    ['38-ornek-manti', { registration: {} }, 'registration.no: pozitif tam sayı olmalı'],
    ['38-ornek-pastirma', { registration: 7 }, 'registration: nesne olmalı'],
    ['38-ornek-kale', { ids: { osm: 'yol/1' } }, 'ids.osm:'],
    ['38-ornek-manti', { badges: ['ab'] }, 'badges[0]: şunlardan biri olmalı'],
    ['38-ornek-manti', { badges: 'ab-tescil' }, 'badges: dizi olmalı'],
    ['38-ornek-pastirma', { badges: [] }, 'badges: boş dizi olmamalı'],
  ])('şemaya uymayan değer: %s %j', (id, set, message) => {
    expect(rowErrors({ id, set })).toContain(message);
    expect(rowErrors({ id, set })).toMatch(/^38-kayseri\.json, /);
  });

  it.each([[{ bestMonths: [6, 5] }], [{ whenToGo: 'a'.repeat(201) }], [{ badges: ['ab-tescil'] }]])(
    'ilde şemaya uymayan değer: %j',
    (set) => {
      expect(rowErrors({ province: 38, set })).toMatch(/^38-kayseri\.json, Dosya\./);
    },
  );
});

describe('liste biçimi', () => {
  const row = { id: '38-ornek-kale', set: { fee: 'ucretsiz' } };

  it.each([
    [{ surce: 'Wikidata' }, 'liste-1.json: tanınmayan anahtar "surce"'],
    [{ sources: ['Wikidata'] }, '"source" ile "sources" birlikte yazılmaz'],
    [{ source: '' }, 'kaynak adı boş olmayan bir metin olmalı'],
    [{ source: undefined, sources: [] }, '"sources" boş olmayan bir dizi olmalı'],
    [{ readOn: undefined }, '"readOn" YYYY-AA-GG biçiminde bir gün olmalı'],
    [{ readOn: '24.12.2026' }, '"readOn" YYYY-AA-GG biçiminde bir gün olmalı'],
    [{ readOn: '2026-02-30' }, '"readOn" YYYY-AA-GG biçiminde bir gün olmalı'],
    [{ note: 5 }, '"note" metin olmalı'],
    [{ rows: {} }, '"rows" dizi olmalı'],
  ])('liste: %j', (patch, message) => {
    expect(rowErrors(row, patch)).toContain(message);
  });

  it('bugünden ileri okuma günü hatadır; bugün geçerlidir', () => {
    const lists = asFiles([list([row])]);
    expect(applyLists(sampleAtlas(), lists, [], '2026-12-24').errors).toEqual([]);
    const { errors, files } = applyLists(sampleAtlas(), lists, [], '2026-12-23');
    expect(errors).toEqual(['liste-1.json: "readOn" bugünden ileri: 2026-12-24']);
    expect(files).toEqual([]);
  });

  it.each([
    [{ ...row, addsource: false }, 'tanınmayan anahtar "addsource"'],
    [{ ...row, addSource: 'hayır' }, '"addSource" true ya da false olmalı'],
    [{ ...row, sources: 'Wikidata' }, '"sources" boş olmayan bir dizi olmalı'],
    [{ ...row, sources: [''] }, 'kaynak adı boş olmayan bir metin olmalı'],
    [{ id: '38-ornek-kale' }, 'yazılacak ya da silinecek alan yok'],
    [{ id: '38-ornek-kale', set: {} }, 'yazılacak ya da silinecek alan yok'],
    [{ id: '38-ornek-kale', set: ['fee'] }, '"set" nesne olmalı'],
    [{ id: '38-ornek-kale', remove: 'fee' }, '"remove" alan adlarının dizisi olmalı'],
    ['38-ornek-kale', 'satır bir nesne olmalı'],
  ])('satır: %j', (badRow, message) => {
    expect(rowErrors(badRow)).toContain(`liste-1.json, 1. satır`);
    expect(rowErrors(badRow)).toContain(message);
  });

  it('kök nesne değilse ya da dosya JSON değilse adıyla hata verir', () => {
    expect(errorsOf([row])).toBe('liste-1.json: kök değer bir nesne olmalı');
    const broken = applyLists(sampleAtlas(), [{ name: 'fees.json', text: '{ "rows": [' }]);
    expect(broken.errors).toHaveLength(1);
    expect(broken.errors[0]).toMatch(/^fees\.json: JSON değil/);
  });

  it('bir satırın hatası ötekileri gizlemez, geçerli satırlar da yazılmaz', () => {
    const rows = [{ ...row, id: '38-olmayan' }, row, { ...row, set: { ad: 1 } }];
    const { errors, differences, files } = apply(list(rows));
    expect(errors).toHaveLength(2);
    expect(differences.map(({ field }) => field)).toEqual(['fee', 'sources']);
    expect(files).toEqual([]);
  });

  it('not ve kaynaksız liste geçerlidir', () => {
    expect(rowErrors(row, { source: undefined, note: 'Örnek listenin ne olduğu.' })).toBe('');
  });
});

describe('dosya biçimi', () => {
  it('başka biçimde yazılmış il dosyasını yeniden biçimlemez, hata verir', () => {
    const atlas = [{ name: '44-malatya.json', text: JSON.stringify(malatya()) }];
    const row = { id: '44-ornek-kopru', set: { fee: 'ucretsiz' } };
    const { errors, files } = applyLists(atlas, asFiles([list([row])]));
    expect(errors).toEqual(['44-malatya.json: dosya iki boşluk girintili JSON biçiminde değil']);
    expect(files).toEqual([]);
  });

  it('depodaki bütün il dosyaları yazılan biçimde ve alan sırasındadır', () => {
    const files = readAtlasTexts('src/data/atlas');
    expect(files).toHaveLength(81);
    for (const { name, text } of files) {
      const data = JSON.parse(text);
      expect(toText(data) === text, name).toBe(true);
      for (const [section, order] of Object.entries(RECORD_ORDER)) {
        for (const record of data[section] ?? []) {
          expect(Object.keys(record), record.id).toEqual(order.filter((field) => field in record));
        }
      }
    }
  });

  it('eklenen satırlar dışında metin aynı kalır', () => {
    const [before] = sampleAtlas();
    const row = { id: '38-ornek-kale', set: { fee: 'ucretsiz' }, addSource: false };
    const { files } = applyRow(row, { readOn: '2026-12-21' });
    expect(addedLines(before.text, files[0].text)).toEqual(['"fee": "ucretsiz",']);
  });
});
