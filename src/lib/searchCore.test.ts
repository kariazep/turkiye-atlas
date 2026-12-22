// Ara'nın çekirdeği: dört basamaklı eşleşme, ek satır bilgisi, il sonuçları, sıralama ve saflık.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index';
import type { AtlasFile, AtlasFood, AtlasPlace, AtlasVenue } from '../data/atlas/types';
import { provinces } from '../data/provinces';
import { distanceKm } from './distance';
import { MATCH_WINDOW, MAX_EXCERPT_LENGTH, originalIndex } from './excerpt';
import { EMPTY_JOURNAL, addVisit } from './journal/model';
import { allHits, compareHits, foldTr, matchesName, queryWords, type AtlasSource } from './search';
import {
  SEARCH_SORTS,
  availableSorts,
  effectiveSort,
  searchAtlas,
  searchProvinceNames,
  sortResults,
  type SearchResult,
  type SortContext,
} from './searchCore';
import { DEFAULT_ATLAS_FILTERS, PRACTICAL_FILTERS, filterScope, type AtlasFilters } from './searchFilters';
import { compareTr } from './turkish';

const ELAZIG = 23;
const MALATYA = 44;
const MONTH = 12;
// Gerçek veriye bağlı beklentiler (içerik değişince burası güncellenir).
const REAL = {
  kofteNames: ['Harput Köftesi', 'İçli Köfte', 'Ekmek Arası Salçalı Köfte'],
  kofteTexts: ['Balakgazi Tesisleri', "Amca'nın Yeri", 'Elazığ Mutfağı', 'Koçoğlu Restoran'],
  sivriceGolDistrict: 'Hazar Gölü',
  sivriceGolText: 'Hazarbaba Kayak Merkezi',
  paluNames: ['Palu Kalesi ve Eski Palu', 'Tarihi Palu Köprüsü', 'Palu Tava'],
  paluDistrict: 'Surp Lusavoriç Kilisesi',
};

const base = { sources: ['Örnek Kaynak'], verifiedOn: '2026-12-22' };
const place = (id: string, patch: Partial<AtlasPlace> = {}): AtlasPlace => ({
  ...base,
  id,
  name: id,
  district: 'Merkez',
  kind: 'kale',
  lat: 38,
  lon: 39,
  why: 'Neden',
  ...patch,
});
const food = (id: string, patch: Partial<AtlasFood> = {}): AtlasFood => ({
  ...base,
  id,
  name: id,
  category: 'yemek',
  registered: false,
  registrationType: null,
  description: 'Tarif',
  ...patch,
});
const venue = (id: string, patch: Partial<AtlasVenue> = {}): AtlasVenue => ({
  ...base,
  id,
  name: id,
  district: 'Merkez',
  address: 'Adres',
  lat: null,
  lon: null,
  foods: [],
  why: 'Neden',
  ...patch,
});
const file = (province: number, parts: Partial<AtlasFile>): AtlasFile => ({
  schemaVersion: 2,
  province,
  updatedOn: '2026-12-22',
  contentLevel: 1,
  places: [],
  foods: [],
  venues: [],
  ...parts,
});

const filters = (patch: Partial<AtlasFilters>): AtlasFilters => ({ ...DEFAULT_ATLAS_FILTERS, ...patch });
const inElazig = filters({ province: ELAZIG });
const search = (query: string, used: AtlasFilters = DEFAULT_ATLAS_FILTERS, source: AtlasSource = atlasByPlate) =>
  searchAtlas(query, used, EMPTY_JOURNAL, MONTH, source);
const names = (results: readonly SearchResult[]) => results.map(({ hit }) => hit.record.name);
const namesInTier = (results: readonly SearchResult[], tier: number) =>
  names(results.filter(({ match }) => match?.tier === tier));
const sorted = (values: readonly string[]) => [...values].sort(compareTr);

describe('searchAtlas: basamaklar', () => {
  it('bugün ada göre bulunan her kayıt birinci basamaktadır', () => {
    for (const query of ['kofte', 'harput', 'elazig', 'cami', 'ulu cami']) {
      const words = queryWords(query);
      const byName = allHits(atlasByPlate)
        .filter((hit) => matchesName(hit.record.name, words))
        .map((hit) => `${hit.type}:${hit.record.id}`);
      const first = search(query)
        .filter(({ match }) => match?.tier === 1)
        .map(({ hit }) => `${hit.type}:${hit.record.id}`);
      expect(byName.length, query).toBeGreaterThan(0);
      expect([...first].sort(), query).toEqual([...byName].sort());
    }
  });

  it('boş sorguda ve süzgeçsiz bütün kayıtlar ada göre döner; ek satır bilgisi yoktur', () => {
    const everything = allHits(atlasByPlate).sort(compareHits);
    const order = everything.map(({ record }) => record.name);
    expect(order).toEqual([...order].sort(compareTr));
    for (const query of ['', '   ']) {
      const found = search(query);
      expect(found.map(({ hit }) => hit)).toEqual(everything);
      expect(found.every(({ match }) => match === null)).toBe(true);
      expect(sortResults(found, 'relevance', null).map(({ hit }) => hit)).toEqual(everything);
    }
  });

  it('Elazığ’da köfte: üç kayıt adda, dört kayıt yalnızca metinde; adında geçenler önce gelir', () => {
    const found = search('köfte', inElazig);
    expect(sorted(namesInTier(found, 1))).toEqual(sorted(REAL.kofteNames));
    expect(sorted(namesInTier(found, 3))).toEqual(sorted(REAL.kofteTexts));
    expect(found).toHaveLength(REAL.kofteNames.length + REAL.kofteTexts.length);
    expect(names(sortResults(found, 'relevance', null))).toEqual([...sorted(REAL.kofteNames), ...sorted(REAL.kofteTexts)]);
  });

  it('çok sözcükte her sözcük geçmeli; basamak en zayıf sözcüğünkidir', () => {
    const found = search('sivrice göl', inElazig);
    expect(namesInTier(found, 2)).toContain(REAL.sivriceGolDistrict);
    expect(namesInTier(found, 3)).toContain(REAL.sivriceGolText);
    expect(search('sivrice olmayansozcuk', inElazig)).toEqual([]);
    const palu = search('palu', inElazig);
    expect(sorted(namesInTier(palu, 1))).toEqual(sorted(REAL.paluNames));
    expect(palu.find(({ hit }) => hit.record.name === REAL.paluDistrict)?.match).toEqual({ tier: 2, district: 'Palu' });
  });

  it('bir ve iki harfli sözcük metinde ve kaynakta aranmaz', () => {
    const found = search('et');
    expect(found.length).toBeGreaterThan(0);
    for (const { hit, match } of found) {
      expect([1, 2]).toContain(match?.tier);
      const searched = [hit.record.name, hit.type === 'lezzet' ? '' : hit.record.district].map(foldTr);
      expect(searched.some((value) => value.includes('et')), hit.record.name).toBe(true);
    }
    const sample = {
      23: file(23, { places: [place('Kale', { why: 'xq xqz', sources: ['yj yjk'] }), place('xq Tepe')] }),
    };
    expect(names(search('xq', undefined, sample))).toEqual(['xq Tepe']);
    expect(search('yj', undefined, sample)).toEqual([]);
    expect(names(search('xqz', undefined, sample))).toEqual(['Kale']);
    expect(names(search('yjk', undefined, sample))).toEqual(['Kale']);
    // Uzun sözcük metinde bulunsa da kısa sözcük yalnızca adda ve ilçede aranır.
    expect(search('xqz yj', undefined, sample)).toEqual([]);
    expect(search('xqz ka', undefined, sample)[0].match?.tier).toBe(3);
  });

  it('ntv yalnızca kaynakta geçer; adda da geçen kayıt birinci basamaktadır', () => {
    const found = search('ntv');
    expect(found.length).toBeGreaterThan(0);
    for (const { match } of found) {
      expect(match?.tier).toBe(4);
      expect(match?.tier === 4 && foldTr(match.source)).toContain('ntv');
    }
    const sample = { 23: file(23, { places: [place('NTV Kulesi', { sources: ['NTV'] })] }) };
    expect(search('ntv', undefined, sample)[0].match).toEqual({ tier: 1 });
  });

  it('süzgeçler aramayla birlikte uygulanır', () => {
    expect(sorted(names(search('köfte', filters({ province: ELAZIG, kind: 'lezzet' }))))).toEqual(sorted(REAL.kofteNames));
    expect(names(search('', filters({ province: ELAZIG, district: 'Palu' })))).toContain(REAL.paluDistrict);
  });
});

describe('searchAtlas: ek satır bilgisi', () => {
  it('birinci basamakta yalnızca basamak vardır', () => {
    expect(search('harput kalesi', inElazig)[0].match).toEqual({ tier: 1 });
  });

  it('ilçe kayıtta yazıldığı gibi, kaynak eşleşen ilk ad olarak döner', () => {
    const sample = {
      23: file(23, {
        places: [place('Kale', { district: 'Merkez / Ovacık', sources: ['Birinci', 'Valilik Ağı', 'Valilik Sitesi'] })],
      }),
    };
    expect(search('ovacik', undefined, sample)[0].match).toEqual({ tier: 2, district: 'Merkez / Ovacık' });
    expect(search('valilik', undefined, sample)[0].match).toEqual({ tier: 4, source: 'Valilik Ağı' });
    expect(search('ovacik valilik sitesi', undefined, sample)[0].match).toEqual({ tier: 4, source: 'Valilik Ağı' });
  });

  it('parça, metin alanlarının tasarımdaki sırasıyla ilk eşleşenden alınır', () => {
    const excerptOf = (source: AtlasSource) => {
      const match = search('zencefil', undefined, source)[0]?.match;
      return match?.tier === 3 ? match.excerpt : undefined;
    };
    const foodFields = [
      'hook',
      'description',
      'ingredients',
      'origin',
      'whenEaten',
      'howEaten',
      'variants',
      'howToFind',
    ] as const;
    foodFields.forEach((_, first) => {
      const patch = Object.fromEntries(
        foodFields.slice(first).map((field) => {
          const text = `Zencefil ${field}`;
          return [field, field === 'ingredients' ? ['un', text] : text];
        }),
      );
      const expected = foodFields[first] === 'ingredients' ? 'un, Zencefil ingredients' : `Zencefil ${foodFields[first]}`;
      expect(excerptOf({ 23: file(23, { foods: [food('a', patch)] }) })).toBe(expected);
    });
    const text = { hook: 'Zencefil hook', why: 'Zencefil why', address: 'Zencefil address' };
    expect(excerptOf({ 23: file(23, { places: [place('a', { hook: text.hook, why: text.why })] }) })).toBe(text.hook);
    expect(excerptOf({ 23: file(23, { places: [place('a', { why: text.why })] }) })).toBe(text.why);
    expect(excerptOf({ 23: file(23, { venues: [venue('a', text)] }) })).toBe(text.hook);
    expect(excerptOf({ 23: file(23, { venues: [venue('a', { why: text.why, address: text.address })] }) })).toBe(text.why);
    expect(excerptOf({ 23: file(23, { venues: [venue('a', { address: text.address })] }) })).toBe(text.address);
  });

  it('çok sözcükte parça, basamağı belirleyen ilk sözcükten alınır', () => {
    const sample = {
      23: file(23, { places: [place('Kale', { district: 'Sivrice', hook: 'Sivrice yolu', why: 'Göl ve orman' })] }),
    };
    expect(search('sivrice orman gol', undefined, sample)[0].match).toEqual({ tier: 3, excerpt: 'Göl ve orman' });
    const long = `${'Uzun bir giriş cümlesi burada sürer. '.repeat(2)}Orman var. ${'Sonra başka şeyler anlatılır. '.repeat(3)}Göl.`;
    const [found] = search('orman gol', undefined, { 23: file(23, { places: [place('Kale', { why: long })] }) });
    expect(found.match?.tier === 3 && found.match.excerpt).toContain('Orman');
  });

  it('gerçek veride her parça sınırlara uyar ve kaydın kendi metnindendir', () => {
    for (const word of ['köfte', 'selçuklu', 'ile', 'nın', 'dükkan', 'tarihi']) {
      const folded = foldTr(word);
      const found = search(word).filter(({ match }) => match?.tier === 3);
      expect(found.length, word).toBeGreaterThan(0);
      for (const { hit, match } of found) {
        const excerpt = match?.tier === 3 ? match.excerpt : '';
        expect(excerpt.length, excerpt).toBeLessThanOrEqual(MAX_EXCERPT_LENGTH);
        const body = excerpt.replace(/^…|…$/g, '');
        const start = foldTr(excerpt).indexOf(folded);
        expect(start, excerpt).toBeGreaterThanOrEqual(0);
        expect(originalIndex(excerpt, start), excerpt).toBeLessThan(MATCH_WINDOW);
        const own = Object.values(hit.record).flatMap((value) => (Array.isArray(value) ? value.join(', ') : value));
        expect(own.some((value) => typeof value === 'string' && value.includes(body)), excerpt).toBe(true);
      }
    }
  });
});

describe('searchProvinceNames', () => {
  it('sorgu doluyken ve il dışındaki süzgeçler varsayılanken adıyla bulur', () => {
    expect(searchProvinceNames('elazig', DEFAULT_ATLAS_FILTERS).map(({ plate }) => plate)).toEqual([ELAZIG]);
    expect(searchProvinceNames('', DEFAULT_ATLAS_FILTERS)).toEqual([]);
    const found = searchProvinceNames('a', DEFAULT_ATLAS_FILTERS).map(({ name }) => name);
    expect(found).toEqual(sorted(found));
  });

  it('il dışındaki herhangi bir süzgeç etkinken dönmez', () => {
    const patches: Partial<AtlasFilters>[] = [
      { district: 'Merkez' },
      { kind: 'yer' },
      { placeKind: 'gol' },
      { foodCategory: 'bal' },
      { status: 'wished' },
      { registration: 'registered' },
      ...PRACTICAL_FILTERS.map((filter) => ({ [filter]: true })),
    ];
    for (const patch of patches) {
      expect(searchProvinceNames('elazığ', filters({ ...patch, province: ELAZIG })), JSON.stringify(patch)).toEqual([]);
    }
  });

  it('il süzgeci seçiliyse yalnızca o il döner', () => {
    expect(searchProvinceNames('elazig', inElazig).map(({ plate }) => plate)).toEqual([ELAZIG]);
    expect(searchProvinceNames('malatya', inElazig)).toEqual([]);
  });
});

describe('sıralama', () => {
  const origin = { lat: 38, lon: 39 };
  const SAMPLE: AtlasSource = {
    23: file(23, {
      places: [
        place('Çınar Uzak', { lat: 40, lon: 41, priority: 'meraklisina', why: 'taş' }),
        place('Zirve Yakın', { priority: 'mutlaka', district: 'Taşlı' }),
      ],
      foods: [food('Bal Taşı', { priority: 'vakit-varsa' }), food('Ada Lezzeti', { origin: 'taş' })],
      venues: [venue('Can Yeri', { why: 'taş' }), venue('Dere Yeri', { lat: 38.1, lon: 39, why: 'taş' })],
    }),
    1: file(1, { places: [place('Taş Köprü', { lat: 37, lon: 35 })] }),
    6: file(6, { places: [place('Eski Taş', { lat: 39.9, lon: 32.8 })] }),
  };
  const found = search('tas', undefined, SAMPLE);
  const order = (sort: (typeof SEARCH_SORTS)[number]) => names(sortResults(found, sort, origin));

  it('ilgiye göre: basamak, sonra ad', () => {
    expect(order('relevance')).toEqual([
      'Bal Taşı',
      'Eski Taş',
      'Taş Köprü',
      'Zirve Yakın',
      'Ada Lezzeti',
      'Can Yeri',
      'Çınar Uzak',
      'Dere Yeri',
    ]);
  });

  it('ada göre: Türkçe sıra, basamağa bakmaz', () => {
    expect(order('name')).toEqual([
      'Ada Lezzeti',
      'Bal Taşı',
      'Can Yeri',
      'Çınar Uzak',
      'Dere Yeri',
      'Eski Taş',
      'Taş Köprü',
      'Zirve Yakın',
    ]);
  });

  it('yakından uzağa: koordinatsız kayıtlar sonda ve ada göre', () => {
    expect(order('distance')).toEqual([
      'Zirve Yakın',
      'Dere Yeri',
      'Çınar Uzak',
      'Taş Köprü',
      'Eski Taş',
      'Ada Lezzeti',
      'Bal Taşı',
      'Can Yeri',
    ]);
    const real = sortResults(search('', inElazig), 'distance', origin);
    const distances = real.map(({ hit }) =>
      hit.type === 'lezzet' || hit.record.lat === null || hit.record.lon === null
        ? Infinity
        : distanceKm(origin, { lat: hit.record.lat, lon: hit.record.lon }),
    );
    expect(distances.every((value, index) => index === 0 || distances[index - 1] <= value)).toBe(true);
    const tail = names(real.filter((_, index) => distances[index] === Infinity));
    expect(tail).toEqual(sorted(tail));
  });

  it('ile göre: il adının Türkçe sırası, il içinde ad', () => {
    expect(order('province')).toEqual([
      'Taş Köprü',
      'Eski Taş',
      'Ada Lezzeti',
      'Bal Taşı',
      'Can Yeri',
      'Çınar Uzak',
      'Dere Yeri',
      'Zirve Yakın',
    ]);
    const nameOf = new Map(provinces.map(({ plate, name }) => [plate, name]));
    const seen = [...new Set(sortResults(search(''), 'province', null).map(({ hit }) => nameOf.get(hit.plate) ?? ''))];
    expect(seen).toEqual(sorted(seen));
  });

  it('önerilen önce: önceliği yazılmamışlar sonda', () => {
    expect(order('priority')).toEqual([
      'Zirve Yakın',
      'Bal Taşı',
      'Çınar Uzak',
      'Ada Lezzeti',
      'Can Yeri',
      'Dere Yeri',
      'Eski Taş',
      'Taş Köprü',
    ]);
  });

  it('verilen dizi değişmez', () => {
    const before = [...found];
    for (const sort of SEARCH_SORTS) {
      expect(sortResults(found, sort, origin)).not.toBe(found);
    }
    expect(found).toEqual(before);
  });

  it('sunulan seçenekler konuma, ile ve öncelik verisine bağlıdır', () => {
    const context = (province: SortContext['province'], hasLocation: boolean): SortContext => ({
      hasLocation,
      province,
      hasPriority: filterScope(province, MONTH).hasPriority,
    });
    expect(availableSorts(context('all', false))).toEqual(['relevance', 'name', 'province']);
    expect(availableSorts(context('all', true))).toEqual(['relevance', 'name', 'distance', 'province']);
    expect(availableSorts(context(ELAZIG, false))).toEqual(['relevance', 'name', 'priority']);
    expect(availableSorts(context(ELAZIG, true))).toEqual(['relevance', 'name', 'distance', 'priority']);
    expect(availableSorts(context(MALATYA, false))).toEqual(['relevance', 'name']);
  });

  it('koşulunu yitiren seçim ilgiye göre sıralar, koşul geri gelince yine geçerlidir', () => {
    const withLocation: SortContext = { hasLocation: true, province: 'all', hasPriority: true };
    expect(effectiveSort('distance', withLocation)).toBe('distance');
    expect(effectiveSort('distance', { ...withLocation, hasLocation: false })).toBe('relevance');
    expect(effectiveSort('province', { ...withLocation, province: ELAZIG })).toBe('relevance');
    expect(effectiveSort('priority', withLocation)).toBe('relevance');
    expect(effectiveSort('priority', { ...withLocation, province: ELAZIG })).toBe('priority');
    expect(effectiveSort('name', withLocation)).toBe('name');
  });
});

describe('saflık', () => {
  it('atlas, defter ve süzgeçler değişmez', () => {
    const journal = addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01');
    const used = filters({ province: ELAZIG, status: 'unmarked', thisMonth: true });
    const before = JSON.stringify([atlasByPlate, journal, used]);
    sortResults(searchAtlas('harput', used, journal, MONTH), 'distance', { lat: 38, lon: 39 });
    searchAtlas('ile', DEFAULT_ATLAS_FILTERS, journal, MONTH);
    searchProvinceNames('a', used);
    expect(JSON.stringify([atlasByPlate, journal, used])).toBe(before);
  });

  it('dizin aynı atlas için bir kez kurulur', () => {
    let reads = 0;
    const atlas = file(23, {});
    Object.defineProperty(atlas, 'places', {
      get: () => {
        reads += 1;
        return [place('Kale')];
      },
    });
    const source = { 23: atlas };
    expect(names(search('kale', undefined, source))).toEqual(['Kale']);
    const afterFirst = reads;
    search('merkez', undefined, source);
    search('', undefined, source);
    expect(reads).toBe(afterFirst);
    expect(afterFirst).toBeGreaterThan(0);
  });

  it('çekirdek ağ, dosya, depo, ekran ve konum katmanına dokunmaz; tarihi ve rastgele sayıyı kendisi okumaz', () => {
    const modules = import.meta.glob<string>(['./searchCore.ts', './searchFilters.ts', './excerpt.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    expect(Object.keys(modules)).toHaveLength(3);
    const allowed = /^(\.\.\/data\/(atlas\/(index|types)\.ts|provinces)|\.\/(distance|excerpt|journal\/model|search|searchFilters|turkish))$/;
    for (const [path, code] of Object.entries(modules)) {
      for (const [, specifier] of code.matchAll(/from '([^']+)'/g)) {
        expect(specifier, path).toMatch(allowed);
      }
      expect(code, path).not.toMatch(/\bDate\b|todayIso|Math\.random|\bfetch\b|XMLHttpRequest|WebSocket|Storage\b|indexedDB/);
    }
  });
});
