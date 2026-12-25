// Arama: Türkçe harf katlama, kelime eşleşmesi, süzgeçler ve ada göre sıra (02-urun.md, ölçüt 11). Basamaklar ve
// sıralama seçenekleri searchCore.test.ts'te, süzgeç kuralları searchFilters.test.ts'tedir.
import { describe, expect, it } from 'vitest';
import { getAtlas } from '../data/atlas/lookup';
import { atlasByPlate } from '../data/atlas/index';
import type { AtlasFile } from '../data/atlas/types';
import { provinces } from '../data/provinces';
import { EMPTY_JOURNAL, addVisit, type Journal } from './journal/model';
import {
  foldTr,
  matchesName,
  provinceFilterOptions,
  queryWords,
  type AtlasSource,
  type RecordHit,
} from './search';
import { searchAtlas, searchProvinceNames } from './searchCore';
import { DEFAULT_ATLAS_FILTERS, isDefaultAtlasFilters, type AtlasFilters } from './searchFilters';
import { compareTr } from './turkish';

const atlas = getAtlas(23, atlasByPlate) as AtlasFile;
const TOTAL = atlas.places.length + atlas.foods.length + atlas.venues.length;
// Elazığ verisine bağlı beklentiler için yalnızca Elazığ dosyasından oluşan kaynak; atlasa il eklendikçe değişmez.
const ELAZIG_ONLY: AtlasSource = { 23: atlas };

const KALE = '23-harput-kalesi';
const KOFTE = '23-harput-koftesi';
const journal: Journal = addVisit(addVisit(EMPTY_JOURNAL, 'yer', KALE, '2026-10-01'), 'lezzet', KOFTE, '2026-10-05');

const filters = (patch: Partial<AtlasFilters>): AtlasFilters => ({ ...DEFAULT_ATLAS_FILTERS, ...patch });
// Bulunan kayıtların hepsi ve yalnızca adında geçenler, ada göre.
const searchRecords = (query: string, used: AtlasFilters, from: Journal, source: AtlasSource = atlasByPlate): RecordHit[] =>
  searchAtlas(query, used, from, 12, source).map(({ hit }) => hit);
const searchByName = (query: string, used: AtlasFilters, from: Journal, source: AtlasSource = atlasByPlate): RecordHit[] =>
  searchAtlas(query, used, from, 12, source)
    .filter(({ match }) => match?.tier === 1)
    .map(({ hit }) => hit);
const names = (hits: { record: { name: string } }[]) => hits.map((hit) => hit.record.name);

describe('foldTr', () => {
  it('i, İ, ı ve I aynı sayılır', () => {
    expect(foldTr('İSKENDER')).toBe('iskender');
    expect(foldTr('iskender')).toBe('iskender');
    expect(foldTr('ıskender')).toBe('iskender');
    expect(foldTr('Iskender')).toBe('iskender');
    expect(foldTr('ISKENDER')).toBe('iskender');
    expect(new Set(['İ', 'I', 'i', 'ı'].map(foldTr))).toEqual(new Set(['i']));
  });

  it('Elazığ: "elazig", "ELAZIĞ", "Elazig" aynı biçime iner', () => {
    for (const value of ['Elazığ', 'elazig', 'ELAZIĞ', 'Elazig', 'ELAZIG', 'elazığ']) {
      expect(foldTr(value), value).toBe('elazig');
    }
  });

  it('ç, ğ, ö, ş, ü ve şapkalı harfler düz harfe iner', () => {
    expect(foldTr('çğöşü ÇĞÖŞÜ')).toBe('cgosu cgosu');
    expect(foldTr('âîû ÂÎÛ')).toBe('aiu aiu');
    expect(foldTr('Köfte')).toBe('kofte');
    expect(foldTr('Tarihî alan')).toBe('tarihi alan');
  });

  it('birleşik aksan işaretleri atılır (NFD biçiminde yazılmış metin)', () => {
    expect(foldTr('Köfte')).toBe('kofte');
    expect(foldTr('i̇')).toBe('i');
  });

  it('boşluklar kırpılır ve teke iner; kesme işareti atılır', () => {
    expect(foldTr('  Harput   Kalesi \t')).toBe('harput kalesi');
    expect(foldTr("Amca'nın Yeri")).toBe('amcanin yeri');
    expect(foldTr('')).toBe('');
    expect(foldTr('   ')).toBe('');
  });
});

describe('queryWords ve matchesName', () => {
  it('sorgu kelimelere bölünür; boş sorgu kelime vermez', () => {
    expect(queryWords('  Harput   KÖFTE ')).toEqual(['harput', 'kofte']);
    expect(queryWords('')).toEqual([]);
    expect(queryWords('   ')).toEqual([]);
  });

  it('her kelime adın herhangi bir yerinde geçmeli; sıra önemsiz', () => {
    expect(matchesName('Harput Köftesi', queryWords('kofte'))).toBe(true);
    expect(matchesName('Harput Köftesi', queryWords('ftes'))).toBe(true);
    expect(matchesName('Harput Köftesi', queryWords('köfte harput'))).toBe(true);
    expect(matchesName('Harput Köftesi', queryWords('harput kale'))).toBe(false);
    expect(matchesName('Harput Köftesi', [])).toBe(true);
  });
});

describe('kayıt araması', () => {
  it('büyük ve küçük harf ile ı ve i farkı sonucu değiştirmez', () => {
    const base = names(searchByName('içli köfte', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL, ELAZIG_ONLY));
    expect(base).toEqual(['İçli Köfte']);
    for (const query of ['İÇLİ KÖFTE', 'icli kofte', 'ıclı kofte', 'ICLI KOFTE', 'İçli Köfte']) {
      expect(names(searchByName(query, DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL, ELAZIG_ONLY)), query).toEqual(base);
    }
  });

  it('"kofte" köfte geçen her adı bulur', () => {
    const found = names(searchByName('kofte', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL, ELAZIG_ONLY));
    const expected = [...atlas.places, ...atlas.foods, ...atlas.venues]
      .map((record) => record.name)
      .filter((name) => name.toLocaleLowerCase('tr-TR').includes('köfte'));
    expect(expected.length).toBeGreaterThanOrEqual(3);
    expect([...found].sort(compareTr)).toEqual([...expected].sort(compareTr));
    expect(found).toContain('Harput Köftesi');
  });

  it('"elazig", "ELAZIĞ", "Elazig" aynı kayıtları bulur', () => {
    const base = names(searchByName('Elazığ', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL));
    expect(base.length).toBeGreaterThan(5);
    for (const query of ['elazig', 'ELAZIĞ', 'Elazig']) {
      expect(names(searchByName(query, DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL)), query).toEqual(base);
    }
  });

  it('çok kelimeli sorguda bütün kelimeler geçmeli; kelimeler ayrı alanlarda da geçebilir', () => {
    expect(names(searchByName('harput kale', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL))).toEqual(['Harput Kalesi']);
    expect(names(searchByName('kalesi harput', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL))).toEqual(['Harput Kalesi']);
    // Hazar Gölü'nün adında "göl", ilçesinde "sivrice" geçer.
    expect(names(searchByName('sivrice göl', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL, ELAZIG_ONLY))).toEqual([]);
    expect(names(searchRecords('sivrice göl', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL, ELAZIG_ONLY))).toContain('Hazar Gölü');
    expect(searchRecords('harput olmayankelime', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL)).toEqual([]);
  });

  it('kayıtlar metniyle de aranır; adında geçmeyen kelime kaydı ad eşleşmesi saymaz', () => {
    const foldedNames = [...atlas.places, ...atlas.foods, ...atlas.venues].map((record) => foldTr(record.name));
    // Açıklamada geçen ama hiçbir adda geçmeyen bir kelime.
    const [place] = atlas.places;
    const word = queryWords(place.why).find(
      (item) => item.length > 5 && foldedNames.every((name) => !name.includes(item)),
    );
    expect(word).toBeDefined();
    expect(names(searchRecords(word ?? '', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL, ELAZIG_ONLY))).toContain(place.name);
    expect(searchByName(word ?? '', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL, ELAZIG_ONLY)).toEqual([]);
  });

  it('boş sorgu ve süzgeç yoksa bütün kayıtlar döner', () => {
    expect(searchRecords('', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL, ELAZIG_ONLY)).toHaveLength(TOTAL);
    expect(searchRecords('   ', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL, ELAZIG_ONLY)).toHaveLength(TOTAL);
  });

  it('tür süzgeci tek başına çalışır', () => {
    expect(searchRecords('', filters({ kind: 'yer' }), EMPTY_JOURNAL, ELAZIG_ONLY)).toHaveLength(atlas.places.length);
    expect(searchRecords('', filters({ kind: 'lezzet' }), EMPTY_JOURNAL, ELAZIG_ONLY)).toHaveLength(atlas.foods.length);
    expect(searchRecords('', filters({ kind: 'mekan' }), EMPTY_JOURNAL, ELAZIG_ONLY)).toHaveLength(atlas.venues.length);
    for (const hit of searchRecords('', filters({ kind: 'lezzet' }), EMPTY_JOURNAL, ELAZIG_ONLY)) {
      expect(hit.type).toBe('lezzet');
    }
  });

  it('durum süzgeci tek başına çalışır: Gittim işaretlileri, Gitmedim işaretsizleri verir', () => {
    const marked = searchRecords('', filters({ status: 'marked' }), journal, ELAZIG_ONLY);
    expect(marked.map((hit) => `${hit.type}:${hit.record.id}`).sort()).toEqual([`lezzet:${KOFTE}`, `yer:${KALE}`]);
    const unmarked = searchRecords('', filters({ status: 'unmarked' }), journal, ELAZIG_ONLY);
    expect(unmarked).toHaveLength(TOTAL - 2);
    expect(unmarked.some((hit) => hit.record.id === KALE || hit.record.id === KOFTE)).toBe(false);
    expect(searchRecords('', filters({ status: 'marked' }), EMPTY_JOURNAL, ELAZIG_ONLY)).toEqual([]);
  });

  it('istekli kayıt işaretsiz sayılır', () => {
    const wished: Journal = { ...EMPTY_JOURNAL, entries: { [`yer:${KALE}`]: { wish: '2026-12-01' } } };
    expect(searchRecords('', filters({ status: 'marked' }), wished, ELAZIG_ONLY)).toEqual([]);
    expect(searchRecords('', filters({ status: 'unmarked' }), wished, ELAZIG_ONLY)).toHaveLength(TOTAL);
  });

  it('il süzgeci tek başına çalışır; kaynakta içeriği olmayan il boş döner', () => {
    expect(searchRecords('', filters({ province: 23 }), EMPTY_JOURNAL)).toHaveLength(TOTAL);
    // İçeriksiz il, açık kaynakla (yalnızca Elazığ) denenir; gerçek atlasa il eklendikçe değişmez.
    expect(searchRecords('', filters({ province: 34 }), EMPTY_JOURNAL, ELAZIG_ONLY)).toEqual([]);
    expect(searchRecords('kofte', filters({ province: 6 }), EMPTY_JOURNAL, ELAZIG_ONLY)).toEqual([]);
  });

  it('süzgeçler ve sorgu birlikte çalışır', () => {
    expect(names(searchByName('harput', filters({ kind: 'lezzet' }), EMPTY_JOURNAL))).toEqual(['Harput Köftesi']);
    expect(names(searchByName('harput', filters({ kind: 'yer', status: 'marked' }), journal))).toEqual([
      'Harput Kalesi',
    ]);
    const harputUnmarkedPlaces = names(searchByName('harput', filters({ kind: 'yer', status: 'unmarked', province: 23 }), journal));
    expect(harputUnmarkedPlaces).toContain('Harput Ulu Camii');
    expect(harputUnmarkedPlaces).not.toContain('Harput Kalesi');
    expect(searchByName('kofte', filters({ kind: 'yer' }), EMPTY_JOURNAL, ELAZIG_ONLY)).toEqual([]);
    // Bütün atlasta da yalnızca yer gelir: adında bu sözcük geçen bir yer eklenebilir, lezzetler süzülür.
    expect(searchByName('kofte', filters({ kind: 'yer' }), EMPTY_JOURNAL).filter(({ type }) => type !== 'yer')).toEqual([]);
    expect(names(searchByName('kofte', filters({ status: 'marked' }), journal))).toEqual(['Harput Köftesi']);
  });

  it('durum: istiyorum yalnızca isteklileri; gitmedim isteklileri de içeren ziyaretsizleri verir', () => {
    const GOL = '23-hazar-golu';
    const wishing: Journal = { ...journal, entries: { ...journal.entries, [`yer:${GOL}`]: { wish: '2026-11-01' } } };
    const ids = (status: AtlasFilters['status']) =>
      searchRecords('', filters({ status }), wishing, ELAZIG_ONLY).map((hit) => hit.record.id);
    expect(ids('wished')).toEqual([GOL]);
    expect(ids('unmarked')).toHaveLength(TOTAL - 2);
    expect(ids('unmarked')).toContain(GOL);
    expect(ids('marked').sort()).toEqual([KALE, KOFTE].sort());
    expect(searchRecords('', filters({ status: 'wished', kind: 'lezzet' }), wishing, ELAZIG_ONLY)).toEqual([]);
    expect(searchProvinceNames('elazig', filters({ status: 'wished' }))).toEqual([]);
  });

  it('sonuçlar ada göre Türkçe alfabe sırasıyla dizilir', () => {
    const all = names(searchRecords('', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL));
    expect(all).toEqual([...all].sort(compareTr));
    // "Çedene" C'den sonra, "İçli" I'dan sonra gelir.
    const elazig = names(searchRecords('elazig', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL));
    expect(elazig).toEqual([...elazig].sort(compareTr));
  });

  it('verilen diziler ve nesneler değişmez', () => {
    const before = JSON.stringify(atlasByPlate);
    const journalBefore = JSON.stringify(journal);
    const used = filters({ kind: 'yer', status: 'unmarked' });
    const filtersBefore = JSON.stringify(used);
    const order = atlas.places.map((place) => place.id);
    searchRecords('harput', used, journal);
    searchRecords('', DEFAULT_ATLAS_FILTERS, journal);
    expect(JSON.stringify(atlasByPlate)).toBe(before);
    expect(JSON.stringify(journal)).toBe(journalBefore);
    expect(JSON.stringify(used)).toBe(filtersBefore);
    expect(atlas.places.map((place) => place.id)).toEqual(order);
  });
});

describe('il araması', () => {
  it('"elazig", "ELAZIĞ", "Elazig" Elazığ ilini bulur', () => {
    for (const query of ['elazig', 'ELAZIĞ', 'Elazig', 'elazığ']) {
      expect(searchProvinceNames(query, DEFAULT_ATLAS_FILTERS).map((p) => p.plate), query).toEqual([23]);
    }
  });

  // searchProvinceNames atlasa bakmaz, yalnızca il listesinde ada göre arar; bu beklentiler hangi ilin içeriği
  // olduğundan bağımsızdır.
  it('81 ilin tamamı aranır; il sonucu atlas içeriğine bağlı değildir', () => {
    expect(searchProvinceNames('istanbul', DEFAULT_ATLAS_FILTERS).map((p) => p.name)).toEqual(['İstanbul']);
    expect(searchProvinceNames('IGDIR', DEFAULT_ATLAS_FILTERS).map((p) => p.name)).toEqual(['Iğdır']);
    expect(searchProvinceNames('sanliurfa', DEFAULT_ATLAS_FILTERS).map((p) => p.name)).toEqual(['Şanlıurfa']);
    expect(searchProvinceNames('i', DEFAULT_ATLAS_FILTERS).length).toBeGreaterThan(40);
  });

  it('il sonuçları ada göre Türkçe sıralıdır', () => {
    const found = searchProvinceNames('a', DEFAULT_ATLAS_FILTERS).map((p) => p.name);
    expect(found).toEqual([...found].sort(compareTr));
    expect(found.indexOf('Çankırı')).toBeGreaterThan(found.indexOf('Bursa'));
  });

  it('yalnızca sorgu doluyken ve il dışında süzgeç yokken döner', () => {
    expect(searchProvinceNames('', DEFAULT_ATLAS_FILTERS)).toEqual([]);
    expect(searchProvinceNames('elazig', filters({ kind: 'yer' }))).toEqual([]);
    expect(searchProvinceNames('elazig', filters({ status: 'marked' }))).toEqual([]);
    expect(searchProvinceNames('elazig', filters({ status: 'unmarked' }))).toEqual([]);
    expect(searchProvinceNames('elazig', filters({ registration: 'registered' }))).toEqual([]);
    expect(searchProvinceNames('elazig', filters({ thisMonth: true }))).toEqual([]);
  });

  it('il süzgeci seçiliyse yalnızca o il döner', () => {
    expect(searchProvinceNames('elazig', filters({ province: 23 })).map((p) => p.plate)).toEqual([23]);
    expect(searchProvinceNames('istanbul', filters({ province: 23 }))).toEqual([]);
  });

  it('il listesi değişmez', () => {
    const before = provinces.map((p) => p.plate);
    searchProvinceNames('a', DEFAULT_ATLAS_FILTERS);
    expect(provinces.map((p) => p.plate)).toEqual(before);
  });
});

describe('süzgeç yardımcıları', () => {
  it('il süzgeci seçenekleri yalnızca atlas içeriği olan illerdir (şimdilik Elazığ)', () => {
    expect(provinceFilterOptions(atlasByPlate).map((p) => p.plate)).toEqual(Object.keys(atlasByPlate).map(Number).sort((a, b) => a - b));
    expect(provinceFilterOptions(atlasByPlate).map((p) => p.name)).toContain('Elazığ');
    expect(provinceFilterOptions({})).toEqual([]);
  });

  it('varsayılan süzgeç her şeyi "hepsi" tutar', () => {
    expect(DEFAULT_ATLAS_FILTERS).toEqual({
      province: 'all',
      district: 'all',
      kind: 'all',
      placeKind: 'all',
      foodCategory: 'all',
      status: 'all',
      registration: 'all',
      thisMonth: false,
      free: false,
      museumCard: false,
      kids: false,
      accessible: false,
    });
    expect(isDefaultAtlasFilters(DEFAULT_ATLAS_FILTERS)).toBe(true);
    expect(isDefaultAtlasFilters(filters({ kind: 'mekan' }))).toBe(false);
    expect(isDefaultAtlasFilters(filters({ province: 23 }))).toBe(false);
    expect(isDefaultAtlasFilters(filters({ status: 'unmarked' }))).toBe(false);
  });
});
