import { describe, expect, it } from 'vitest';
import { projectPoint } from '../../src/data/provinceGeometry.ts';
import { createDistrictStatus, findNameCandidates, nameMatch } from './osm-name-match.ts';

const venue = (id, name, patch = {}) => ({ id, name, district: 'Konak', lat: null, lon: null, ...patch });
const element = (osm, name, tags = { amenity: 'restaurant' }, patch = {}) => ({ osm, name, lat: 38.4, lon: 27.1, tags, ...patch });
const atlas = (province, { places = [], foods = [], venues = [] }) => ({ province, places, foods, venues });
const pair = (province, { elements = [], ...records }) => ({
  atlas: atlas(province, records),
  extract: { nameQuery: 'skipped', elements },
});
// İlçe sınaması: enlemi 38,4 olan nokta ilçede, ötekiler dışında.
const status = (_plate, district, { lat }) => (district === 'Yok' ? 'bilinmiyor' : lat === 38.4 ? 'icinde' : 'disinda');
const find = (records, patch = {}) => {
  const pairs = [pair(35, records)];
  return findNameCandidates({ pairs, atlases: pairs.map((item) => item.atlas), rows: [], districtStatus: status, ...patch });
};
// Tek mekân, verilen öğelerle: adayları.
const candidatesOf = (record, elements, patch) => find({ venues: [record], elements }, patch).records[0]?.candidates ?? [];

describe('nameMatch', () => {
  it.each([
    ['Ayşa Boşnak Börekçisi', 'Ayşa Boşnak Börekçisi'],
    ['AYŞA BOŞNAK BÖREKÇİSİ', 'ayşa boşnak börekçisi'],
    ['İskender Kebapçısı', 'ISKENDER KEBAPCISI'],
    ['Ilıca Sofrası', 'İLİCA SOFRASİ'],
    ['Şişçi Yağız Ağa', 'sisci yagiz aga'],
    ["Cevat'ın Yeri", 'Cevat’ın Yeri'],
    // Türkçe harf ve kesme işareti birlikte.
    ["Cevat'ın Yeri", 'CEVATIN YERİ'],
    ['Hacı Ali, Kebap-Salonu!', 'Hacı Ali Kebap Salonu'],
  ])('birebir: "%s" ↔ "%s"', (a, b) => {
    expect(nameMatch(a, b)).toBe('birebir');
  });

  it('gevşek: en az iki sözcüklü kısa ad uzun adda bitişik ve aynı sırayla geçer (iki yönde)', () => {
    expect(nameMatch('Urla Meydan Lokantası', 'Meydan Lokantası')).toBe('gevsek');
    expect(nameMatch('Donerci Kenan', 'Bozyaka Dönerci Kenan')).toBe('gevsek');
  });

  it('tek sözcük: en az 4 karakterli tek sözcüklü öğe adı, çok sözcüklü kayıt adında tam sözcük olarak geçer', () => {
    expect(nameMatch('Gürkan Pide', 'Pide')).toBe('tek-sozcuk');
    expect(nameMatch('Ayşa Boşnak Börekçisi', 'AYŞA')).toBe('tek-sozcuk');
  });

  it.each([
    // 3 karakter ve tam sözcük.
    ['Tat Lokmacısı', 'Tat'],
    // Sözcüğün bir parçası.
    ['Öztat Lokmacısı', 'Tat'],
    ["Konyalı Durmuş'un Yeri", 'Yali'],
    ['Konyalı Durmuş', 'Konya'],
    // Yönlüdür: kayıt adı tek sözcükse eşleşmez.
    ['Pide', 'Gürkan Pide'],
    ['Konyalı', 'Yali'],
    // Gevşekte sözcük sınırı: ikinci sözcük yarım.
    ['Hacı Ali Ustam', 'Hacı Ali Usta'],
    // Sıra ve bitişiklik.
    ['Meydan Büyük Lokantası', 'Meydan Lokantası'],
    ['Lokantası Meydan', 'Meydan Lokantası'],
    ['Kale Lokantası', ''],
    ['', ''],
    ['–', '!'],
  ])('eşleşmez: "%s" ↔ "%s"', (a, b) => {
    expect(nameMatch(a, b)).toBeNull();
  });
});

describe('findNameCandidates', () => {
  const record = venue('35-a', 'Meydan Lokantası');

  it('tek birebir aday temizdir; elle bakma etiketleri taşınır', () => {
    const tags = { name: 'x', amenity: 'restaurant', cuisine: 'regional', 'addr:street': 'Gazi', 'addr:city': 'İzmir', phone: '1' };
    expect(candidatesOf(record, [element('node/1', 'Meydan Lokantası', tags)])).toEqual([
      {
        osm: 'node/1',
        name: 'Meydan Lokantası',
        lat: 38.4,
        lon: 27.1,
        match: 'birebir',
        districtStatus: 'icinde',
        street: 'bilinmiyor',
        reasons: [],
        temiz: true,
        tags: { 'addr:city': 'İzmir', 'addr:street': 'Gazi', amenity: 'restaurant', cuisine: 'regional' },
      },
    ]);
  });

  it.each(['alt_name', 'old_name', 'name:tr', 'name:en'])('"%s" etiketi de addır; ";" ile ayrılanlar ayrı addır', (tag) => {
    const [found] = candidatesOf(record, [element('node/1', 'Başka', { amenity: 'cafe', [tag]: 'Eski Ad;Meydan Lokantası' })]);
    expect(found).toMatchObject({ name: 'Başka', match: 'birebir', matchedName: 'Meydan Lokantası', temiz: true });
  });

  it('bir öğenin adlarından en güçlü eşleşme geçerlidir', () => {
    const tags = { amenity: 'cafe', alt_name: 'Meydan Lokantası' };
    const [found] = candidatesOf(record, [element('node/1', 'Urla Meydan Lokantası', tags)]);
    expect(found).toMatchObject({ match: 'birebir', reasons: [] });
  });

  it('gevşek aday kuşkuludur', () => {
    const [found] = candidatesOf(record, [element('node/1', 'Urla Meydan Lokantası')]);
    expect(found).toMatchObject({ match: 'gevsek', reasons: ['gevsek-ad'], temiz: false });
  });

  it('aynı adlı iki şube: ikisi de listelenir, hiçbiri temiz değildir', () => {
    const report = find({
      venues: [record],
      elements: [element('node/2', 'Meydan Lokantası', undefined, { lat: 39 }), element('node/1', 'Meydan Lokantası')],
    });
    expect(report.records[0].candidates).toMatchObject([
      { osm: 'node/1', districtStatus: 'icinde', reasons: ['birden-cok-aday'], temiz: false },
      { osm: 'node/2', districtStatus: 'disinda' },
    ]);
    expect(report.provinces).toEqual([{ plate: 35, unlocated: 1, matched: 1, clean: 0, nameQuery: 'skipped' }]);
  });

  it('yanlış ilçe ve çözülemeyen ilçe kuşkudur', () => {
    const [outside] = candidatesOf(record, [element('node/1', 'Meydan Lokantası', undefined, { lat: 39 })]);
    expect(outside).toMatchObject({ districtStatus: 'disinda', reasons: ['ilce-disinda'], temiz: false });
    const [unknown] = candidatesOf({ ...record, district: 'Yok' }, [element('node/1', 'Meydan Lokantası')]);
    expect(unknown).toMatchObject({ districtStatus: 'bilinmiyor', reasons: ['ilce-bilinmiyor'], temiz: false });
  });

  it('ilçesinin yakınındaki aday temiz olabilir', () => {
    const [found] = candidatesOf(record, [element('node/1', 'Meydan Lokantası')], { districtStatus: () => 'yakin' });
    expect(found).toMatchObject({ districtStatus: 'yakin', reasons: [], temiz: true });
  });

  it('öğe aday dosyasında başka bir anahtarda; kaydın kendi satırı sayılmaz', () => {
    const elements = [element('node/1', 'Meydan Lokantası')];
    const [used] = candidatesOf(record, elements, { rows: [{ key: 'yer:35-b', osm: 'node/1' }] });
    expect(used.reasons).toEqual(['baska-kayitta']);
    const [own] = candidatesOf(record, elements, { rows: [{ key: 'mekan:35-a', osm: 'node/1' }] });
    expect(own.reasons).toEqual([]);
  });

  it('yerde tür aranmaz; koordinatsız yer de aranır', () => {
    const report = find({
      places: [venue('35-y', 'Saat Kulesi')],
      elements: [element('way/1', 'Saat Kulesi', { historic: 'yes' })],
    });
    expect(report.records[0]).toMatchObject({ key: 'yer:35-y', type: 'yer', candidates: [{ reasons: [], temiz: true }] });
    expect(report.records[0]).not.toHaveProperty('address');
  });

  it('konumlu kayıt atlanır; adı boş öğe eşleşmez', () => {
    const report = find({
      venues: [venue('35-a', 'Meydan Lokantası', { lat: 38.4, lon: 27.1 }), venue('35-b', 'Kale Büfe')],
      elements: [element('node/1', 'Meydan Lokantası'), element('node/2', '')],
    });
    expect(report.records).toEqual([]);
    expect(report.provinces).toEqual([{ plate: 35, unlocated: 1, matched: 0, clean: 0, nameQuery: 'skipped' }]);
  });

  it('nedenler ve sıra belirlidir: plaka, tür, kimlik; adayda eşleşme türü, sonra öğe kimliği', () => {
    // Zayıf türlere küçük kimlik verilir: sıra kimlikten değil eşleşme türünden gelir.
    const elements = [
      element('node/0', 'Meydan'),
      element('node/1', 'Urla Meydan Lokantası', { tourism: 'hotel', 'addr:street': 'Gazi Sokak' }, { lat: 39 }),
      element('node/3', 'Meydan Lokantası'),
      element('node/2', 'Meydan Lokantası'),
    ];
    const records = {
      places: [venue('35-z', 'Meydan Lokantası'), venue('35-y', 'Meydan Lokantası')],
      venues: [venue('35-b', 'Meydan Lokantası'), venue('35-a', 'Meydan Lokantası', { address: 'Okul Sokak 1' })],
      elements,
    };
    const pairs = [pair(35, records), pair(6, { venues: [venue('6-a', 'Meydan Lokantası')], elements })];
    const run = (list) =>
      findNameCandidates({ pairs: list, atlases: [], rows: [{ key: 'yer:x', osm: 'node/1' }], districtStatus: status });
    const report = run(pairs);
    expect(report.records.map((item) => item.key)).toEqual(['mekan:6-a', 'yer:35-y', 'yer:35-z', 'mekan:35-a', 'mekan:35-b']);
    expect(report.provinces.map((item) => item.plate)).toEqual([6, 35]);
    const found = report.records[3];
    expect(found.address).toBe('Okul Sokak 1');
    expect(found.candidates.map((item) => item.osm)).toEqual(['node/2', 'node/3', 'node/1', 'node/0']);
    expect(found.candidates[2].reasons).toEqual([
      'gevsek-ad',
      'ilce-disinda',
      'adres-uymuyor',
      'birden-cok-aday',
      'baska-kayitta',
      'ortak-aday',
      'tur-uymuyor',
    ]);
    expect(found.candidates[3].reasons).toEqual(['tek-sozcuk', 'birden-cok-aday', 'ortak-aday']);
    expect(run(pairs.toReversed())).toEqual(report);
  });

  it.each([
    { lat: null, lon: 27.1 },
    { lat: 38.4, lon: null },
  ])('koordinatın biri boş olan kayıt da koordinatsızdır: %o', (point) => {
    const report = find({ venues: [venue('35-a', 'Meydan Lokantası', point)], elements: [element('node/1', 'Meydan Lokantası')] });
    expect(report.provinces[0]).toMatchObject({ unlocated: 1, matched: 1 });
  });

  it('"nameQuery" alanı olmayan çekim "bilinmiyor" yazılır', () => {
    const pairs = [{ atlas: atlas(35, {}), extract: { elements: [] } }];
    const report = findNameCandidates({ pairs, atlases: [], rows: [], districtStatus: status });
    expect(report.provinces[0].nameQuery).toBe('bilinmiyor');
  });

  it('"ortak-aday" seçilmeyen illeri de sayar; yalnız seçilen il raporlanır', () => {
    const elements = [element('node/1', 'Meydan Lokantası')];
    const pairs = [pair(35, { venues: [record], elements }), pair(6, { venues: [venue('6-a', 'Meydan Lokantası')], elements })];
    const input = { pairs, atlases: [], rows: [], districtStatus: status };
    const only = findNameCandidates({ ...input, plates: [35] });
    expect(only.provinces.map(({ plate }) => plate)).toEqual([35]);
    expect(only.records.map(({ key }) => key)).toEqual(['mekan:35-a']);
    expect(only.records[0].candidates[0].reasons).toEqual(['ortak-aday']);
    expect(only.records[0]).toEqual(findNameCandidates(input).records[1]);
  });
});

describe('findNameCandidates: sokak', () => {
  const found = (address, street) => {
    const tags = { amenity: 'restaurant', ...(street === undefined ? {} : { 'addr:street': street }) };
    const patch = address === undefined ? {} : { address };
    return candidatesOf(venue('35-a', 'Meydan Lokantası', patch), [element('node/1', 'Meydan Lokantası', tags)])[0];
  };

  it.each([
    ['Girne Blv. No:5, Bostanlı', 'Girne Bulvarı'],
    ['1437 Sokak No:2', '1437. Sokak'],
    ['Gazi Osman Paşa Cd. No:1', 'Gazi Osman Paşa Caddesi'],
    ['Kemeraltı, ANAFARTALAR CADDESİ', 'Anafartalar'],
  ])('uyuyor: adres "%s", etiket "%s"; temiz kalır', (address, street) => {
    expect(found(address, street)).toMatchObject({ street: 'uyuyor', reasons: [], temiz: true });
  });

  it.each([
    ['Kemeraltı, Anafartalar Caddesi No:228/Z-15, Abacıoğlu Hanı', '1437. Sokak'],
    ['1437. Sokak No:2', '143. Sokak'],
    ['Paşa Gazi Caddesi', 'Gazi Paşa Caddesi'],
    ['Gazipaşa Caddesi', 'Gazi Caddesi'],
  ])('uymuyor: adres "%s", etiket "%s"; "adres-uymuyor" temizi düşürür', (address, street) => {
    expect(found(address, street)).toMatchObject({ street: 'uymuyor', reasons: ['adres-uymuyor'], temiz: false });
  });

  it.each([
    // Boş kök.
    ['Gazi Sokak', 'Sokak', 'bilinmiyor'],
    // Sözcük sınırı: "143" "3" ile bitse de aynı sözcük değildir.
    ['143. Sokak', '3. Sokak', 'uymuyor'],
    // Kökün bütün sözcükleri tutmalı.
    ['Yeni Gazi Caddesi', 'Eski Gazi Caddesi', 'uymuyor'],
    // Kök iki aileyle de geçiyorsa biri yeter, sıradan bağımsız.
    ['Gazi Caddesi, Gazi Sokak', 'Gazi Sokak', 'uyuyor'],
    ['Gazi Sokak, Gazi Caddesi', 'Gazi Sokak', 'uyuyor'],
    ['Gazi Caddesi, Gazi Sokak', 'Gazi Caddesi', 'uyuyor'],
    ['Gazi Sokak, Gazi Caddesi', 'Gazi Caddesi', 'uyuyor'],
    // Etiketten yalnız son tür sözcüğü atılır.
    ['Okul Bulvarı', 'Okul Bulvarı Caddesi', 'uymuyor'],
    // Boş değer sonucu değiştirmez.
    ['Okul Sokak', 'Gazi Caddesi;', 'uymuyor'],
    ['3. Çevreyolu', 'Silifke Caddesi', 'uymuyor'],
    ['Samsun Yolu No:4', 'Samsun Yolu', 'uyuyor'],
  ])('adres "%s", etiket "%s": %s', (address, street, expected) => {
    expect(found(address, street).street).toBe(expected);
  });

  // Denetimin yanlış "uyuyor" örnekleri.
  it.each([
    ['Gazi Caddesi No:12', '12. Sokak'],
    ['Gazi Caddesi No:7/12', '12. Sokak'],
    ['Cumhuriyet Mahallesi, Gazi Caddesi No:1', 'Cumhuriyet Caddesi'],
  ])('kök tür sözcüğünden önce değilse uymuyor: adres "%s", etiket "%s"', (address, street) => {
    expect(found(address, street).street).toBe('uymuyor');
  });

  it('aile farklıysa bilinmiyor: "Gazi Paşa Caddesi" ↔ "Paşa Sokak"', () => {
    expect(found('Gazi Paşa Caddesi', 'Paşa Sokak').street).toBe('bilinmiyor');
  });

  it('aile farklıysa bilinmiyor ve temizi düşürmez: cadde adresi, bulvar etiketi', () => {
    expect(found('Adnan Menderes Caddesi No:4', 'Adnan Menderes Bulvarı')).toMatchObject({ street: 'bilinmiyor', temiz: true });
  });

  it('bilinen sınır: uzun adın son sözcükleri de tutar ("Gazi Paşa Caddesi" ↔ "Paşa Caddesi" uyuyor)', () => {
    expect(found('Gazi Paşa Caddesi', 'Paşa Caddesi').street).toBe('uyuyor');
  });

  it.each([
    ['Sokak', 'Sokak'],
    ['Sokağı', 'Sokak'],
    ['Sok.', 'Sokak'],
    ['Sk.', 'Sokak'],
    ['Cadde', 'Cadde'],
    ['Caddesi', 'Cadde'],
    ['Cad.', 'Cadde'],
    ['Cd.', 'Cadde'],
    ['Bulvar', 'Bulvar'],
    ['Bulvarı', 'Bulvar'],
    ['Bulv.', 'Bulvar'],
    ['Bul.', 'Bulvar'],
    ['Blv.', 'Bulvar'],
    ['Yol', 'Yol'],
    ['Yolu', 'Yol'],
    ['Karayolu', 'Yol'],
    ['Çevreyolu', 'Yol'],
  ])('tür sözcüğü "%s" adreste de etikette de "%s" ailesindendir', (word, family) => {
    expect(found(`Gazi ${word} No:1`, `Gazi ${family}`).street).toBe('uyuyor');
    expect(found(`Gazi ${family} No:1`, `Gazi ${word}`).street).toBe('uyuyor');
  });

  it.each([
    ['Akasya Sok. No:3', 'Akasya Sokak'],
    ['Gazi Bul. No:3', 'Gazi Bulvarı'],
    ['Gazi Bulv. No:3', 'Gazi Bulvarı'],
  ])('kısaltmalı adres "%s" ↔ "%s" uyuyor', (address, street) => {
    expect(found(address, street).street).toBe('uyuyor');
  });

  it.each(['Hacı İsa Mahallesi', 'Tire çarşısı'])('adres "%s" sokak saymıyorsa bilinmiyor', (address) => {
    for (const street of ['Gazi Caddesi', '12. Sokak', 'Anafartalar']) {
      expect(found(address, street).street, street).toBe('bilinmiyor');
    }
  });

  it('";" ile iki değer: biri adreste geçiyorsa uyuyor', () => {
    expect(found('Okul Sokak No:1', 'Gazi Caddesi;Okul Sokak').street).toBe('uyuyor');
  });

  it('";" ile iki değer: ikisi de geçmiyorsa ve adreste sokak varsa uymuyor', () => {
    expect(found('Okul Sokak No:1', 'Gazi Caddesi; Cumhuriyet Bulvarı').street).toBe('uymuyor');
  });

  it('";" ile iki değer: biri bilinmiyor (aile farklı), öteki uymuyor ise bilinmiyor', () => {
    expect(found('Okul Sokak No:1', 'Okul Caddesi;Gazi Caddesi').street).toBe('bilinmiyor');
  });

  it('türsüz etiket adresteki herhangi bir aileyle uyar', () => {
    expect(found('Anafartalar Caddesi No:228', 'Anafartalar').street).toBe('uyuyor');
  });

  it('türsüz etiketin kökü mahalle adıysa uymuyor', () => {
    expect(found('Anafartalar Mahallesi, Gazi Caddesi', 'Anafartalar').street).toBe('uymuyor');
  });

  it.each([
    ['etiket yok', 'Gazi Caddesi', undefined],
    ['adres yok', undefined, 'Gazi Caddesi'],
    // Aile aynı olmalı: farklı aile de "bilinmiyor" verdiği için boş kök denetimini sınamazdı.
    ['kök boş', 'Gazi Sokak', 'Sokak'],
  ])('bilinmiyor: %s', (_name, address, street) => {
    expect(found(address, street)).toMatchObject({ street: 'bilinmiyor', reasons: [], temiz: true });
  });
});

describe('findNameCandidates: tek sözcük', () => {
  const record = venue('35-a', 'Ayşa Boşnak Börekçisi');

  it.each([
    ['Meydan', 'Meydan Lokantası'],
    ['Meydan Lokantası', 'Meydan'],
  ])('öğe hem gevşek hem tek sözcük koşulunu sağlıyorsa türü gevşektir ("%s", alt_name "%s")', (name, alt) => {
    const elements = [element('node/1', name, { amenity: 'cafe', alt_name: alt })];
    const [found] = candidatesOf({ ...record, name: 'Urla Meydan Lokantası' }, elements);
    expect(found).toMatchObject({ match: 'gevsek', reasons: ['gevsek-ad'] });
  });

  it('ilçesindeki öğe listelenir ve temiz değildir', () => {
    expect(candidatesOf(record, [element('node/1', 'Ayşa')])).toMatchObject([
      { match: 'tek-sozcuk', reasons: ['tek-sozcuk'], temiz: false },
    ]);
  });

  it('başka addan da gelir ve "matchedName" yazılır', () => {
    const [found] = candidatesOf(record, [element('node/1', 'Başka', { amenity: 'cafe', alt_name: 'Ayşa' })]);
    expect(found).toMatchObject({ match: 'tek-sozcuk', matchedName: 'Ayşa' });
  });

  it('yakınındaki öğe de listelenir', () => {
    expect(candidatesOf(record, [element('node/1', 'Ayşa')], { districtStatus: () => 'yakin' })).toHaveLength(1);
  });

  it.each(['disinda', 'bilinmiyor'])('ilçe durumu "%s" olan öğe listelenmez, kayıt adayı olan sayılmaz', (value) => {
    const report = find({ venues: [record], elements: [element('node/1', 'Ayşa')] }, { districtStatus: () => value });
    expect(report.records).toEqual([]);
    expect(report.provinces[0].matched).toBe(0);
  });

  it('3 karakterli sözcük eşleşmez', () => {
    expect(candidatesOf({ ...record, name: 'Tat Lokmacısı' }, [element('node/1', 'Tat')])).toEqual([]);
  });

  it('kayıt adı tek sözcükse eşleşmez', () => {
    expect(candidatesOf({ ...record, name: 'Ayşa' }, [element('node/1', 'Ayşa Börek')])).toEqual([]);
  });

  it('mekânda türü uymayan öğe listelenmez', () => {
    expect(candidatesOf(record, [element('node/1', 'Ayşa', { amenity: 'place_of_worship' })])).toEqual([]);
  });

  it('yerde tür aranmaz', () => {
    const report = find({ places: [venue('35-y', 'Ayşa Çeşmesi')], elements: [element('node/1', 'Ayşa', { historic: 'yes' })] });
    expect(report.records[0].candidates).toMatchObject([{ match: 'tek-sozcuk', reasons: ['tek-sozcuk'] }]);
  });

  it('birebir adayı olan kayıtta tek sözcük adayı da varsa birebir aday "birden-cok-aday" alır', () => {
    const [exact, single] = candidatesOf(record, [element('node/1', 'Ayşa'), element('node/2', 'Ayşa Boşnak Börekçisi')]);
    expect(exact).toMatchObject({ osm: 'node/2', match: 'birebir', reasons: ['birden-cok-aday'], temiz: false });
    expect(single).toMatchObject({ osm: 'node/1', match: 'tek-sozcuk', reasons: ['tek-sozcuk', 'birden-cok-aday'] });
  });
});

describe('findNameCandidates: ortak-aday', () => {
  const two = [venue('35-a', 'Meydan Lokantası'), venue('35-b', 'Meydan Lokantası')];

  it('iki koordinatsız kaydın tek adayı aynı öğe: ikisi de ortak-aday, temiz değil, clean 0', () => {
    const report = find({ venues: two, elements: [element('node/1', 'Meydan Lokantası')] });
    expect(report.records.map((item) => item.candidates.map(({ reasons, temiz }) => ({ reasons, temiz })))).toEqual([
      [{ reasons: ['ortak-aday'], temiz: false }],
      [{ reasons: ['ortak-aday'], temiz: false }],
    ]);
    expect(report.provinces).toEqual([{ plate: 35, unlocated: 2, matched: 2, clean: 0, nameQuery: 'skipped' }]);
  });

  it('seçilen iki ilin kayıtları aynı öğeye aday: ikisinde de ortak-aday', () => {
    const elements = [element('node/1', 'Meydan Lokantası')];
    const pairs = [pair(35, { venues: [two[0]], elements }), pair(6, { venues: [venue('6-a', 'Meydan Lokantası')], elements })];
    const report = findNameCandidates({ pairs, atlases: [], rows: [], districtStatus: status });
    expect(report.records.map((item) => item.candidates[0].reasons)).toEqual([['ortak-aday'], ['ortak-aday']]);
  });

  it('öğe tek kayda aday: ortak-aday yok', () => {
    const report = find({ venues: [two[0]], elements: [element('node/1', 'Meydan Lokantası')] });
    expect(report.records[0].candidates[0]).toMatchObject({ reasons: [], temiz: true });
    expect(report.provinces[0].clean).toBe(1);
  });
});

describe('findNameCandidates: matchedName', () => {
  const record = venue('35-a', 'Meydan Lokantası');
  const first = (name, tags) => candidatesOf(record, [element('node/1', name, { amenity: 'cafe', ...tags })])[0];

  it('"alt_name" üzerinden birebir: alan dolu', () => {
    expect(first('Başka', { alt_name: 'MEYDAN LOKANTASI' })).toMatchObject({ match: 'birebir', matchedName: 'MEYDAN LOKANTASI' });
  });

  it('"name" ile eşleşince alan yok, etiket de eşleşse bile', () => {
    expect(first('Meydan Lokantası', { alt_name: 'Meydan Lokantası' })).not.toHaveProperty('matchedName');
  });

  it('";" ile ayrılmış "alt_name"in ikinci parçası kırpılmış yazılır', () => {
    expect(first('Başka', { alt_name: 'Eski Ad; Meydan Lokantası ' }).matchedName).toBe('Meydan Lokantası');
  });

  it('"name" gevşek, "alt_name" birebir: birebir ve alan dolu', () => {
    expect(first('Urla Meydan Lokantası', { alt_name: 'Meydan Lokantası' })).toMatchObject({
      match: 'birebir',
      matchedName: 'Meydan Lokantası',
    });
  });

  it('"name" ve "alt_name" eşit güçte gevşek: "name" önceliklidir, alan yok', () => {
    const found = first('Urla Meydan Lokantası', { alt_name: 'Eski Meydan Lokantası' });
    expect(found.match).toBe('gevsek');
    expect(found).not.toHaveProperty('matchedName');
  });

  it('eşit güçteki etiketlerde sıra: "alt_name" önce', () => {
    expect(first('Başka', { old_name: 'Meydan Lokantası', alt_name: 'meydan lokantası' }).matchedName).toBe('meydan lokantası');
  });
});

describe('findNameCandidates: baska-kayitta, atlas "ids.osm"', () => {
  const record = venue('35-a', 'Meydan Lokantası');
  const reasonsWith = (other) =>
    candidatesOf(record, [element('node/1', 'Meydan Lokantası')], { atlases: [other] })[0].reasons;
  const holder = [{ id: 'x', ids: { osm: 'node/1' } }];

  it('aynı ildeki başka kayıt', () => {
    expect(reasonsWith(atlas(35, { venues: holder }))).toEqual(['baska-kayitta']);
  });

  it('başka ildeki kayıt', () => {
    expect(reasonsWith(atlas(34, { places: holder }))).toEqual(['baska-kayitta']);
  });

  it('lezzet kaydı', () => {
    expect(reasonsWith(atlas(35, { foods: holder }))).toEqual(['baska-kayitta']);
  });

  it('alınacak kaydı', () => {
    expect(reasonsWith({ ...atlas(35, {}), buys: holder })).toEqual(['baska-kayitta']);
  });
});

describe('findNameCandidates: tur-uymuyor', () => {
  const FOOD = ['restaurant', 'cafe', 'fast_food', 'bar', 'pub', 'ice_cream', 'food_court', 'biergarten'];
  const reasonsFor = (role, tags) =>
    candidatesOf(venue('35-a', 'Meydan Lokantası', { role }), [element('node/1', 'Meydan Lokantası', tags)])[0].reasons;

  it.each(FOOD)('yeme içme mekânında "amenity=%s": neden yok', (amenity) => {
    expect(reasonsFor('yeme-icme', { amenity })).toEqual([]);
  });

  it('rolü yazmayan mekân yeme içme sayılır', () => {
    expect(reasonsFor(undefined, { amenity: 'restaurant' })).toEqual([]);
    expect(reasonsFor(undefined, { amenity: 'place_of_worship' })).toEqual(['tur-uymuyor']);
  });

  it.each([{ amenity: 'place_of_worship' }, { amenity: 'marketplace' }, { tourism: 'hotel' }])(
    'yeme içme mekânında %o: neden var',
    (tags) => {
      expect(reasonsFor('yeme-icme', tags)).toEqual(['tur-uymuyor']);
    },
  );

  it('yeme içme mekânında "shop=bakery": neden yok', () => {
    expect(reasonsFor('yeme-icme', { shop: 'bakery' })).toEqual([]);
  });

  it.each([{ amenity: 'restaurant' }, { amenity: 'marketplace' }])('"satis" rolünde %o: neden var', (tags) => {
    expect(reasonsFor('satis', tags)).toEqual(['tur-uymuyor']);
  });

  it('"satis" rolünde "shop=*": neden yok', () => {
    expect(reasonsFor('satis', { shop: 'gift' })).toEqual([]);
  });
});

describe('createDistrictStatus', () => {
  const projection = { minLon: 26, maxLat: 42, scale: 60, lonScale: 0.777 };
  // Enlem ve boylam kutusunu ilçe çizimine çevirir.
  const box = (name, [south, north], [west, east]) => {
    const corners = [[south, west], [south, east], [north, east], [north, west]];
    const points = corners.map(([lat, lon]) => projectPoint(projection, lat, lon).join(' '));
    return { name, d: `M${points.join('L')}Z`, lx: 0, ly: 0 };
  };
  const map = { plate: 35, districts: [box('Konak', [38, 39], [27, 28]), box('Urla', [38, 39], [29, 30])] };
  const locate = createDistrictStatus([map], [{ plate: 35, name: 'İzmir' }], projection);
  const at = (district, lat, lon, plate = 35) => locate(plate, district, { lat, lon });

  it('içinde, yakın (0,6 birim) ve dışında', () => {
    expect(at('Konak', 38.5, 27.5)).toBe('icinde');
    expect(at('Konak', 39.005, 27.5)).toBe('yakin');
    expect(at('Konak', 39.02, 27.5)).toBe('disinda');
    expect(at('Konak', 38.5, 29.5)).toBe('disinda');
  });

  it('birden çok ilçe sayan alanda birinde olmak yeter', () => {
    expect(at('Konak / Urla', 38.5, 29.5)).toBe('icinde');
    expect(at('Konak, Urla', 38.5, 28.5)).toBe('disinda');
  });

  it('alanın bir parçası çizimde yoksa sonuç çözülen parçaya göredir', () => {
    expect(at('Konak / Olmayan', 38.5, 27.5)).toBe('icinde');
    expect(at('Olmayan, Konak', 38.5, 29.5)).toBe('disinda');
  });

  it('çizimi bulunamayan ilçe ya da il bilinmiyor', () => {
    expect(at('Olmayan', 38.5, 27.5)).toBe('bilinmiyor');
    expect(at('Konak', 38.5, 27.5, 6)).toBe('bilinmiyor');
  });
});
