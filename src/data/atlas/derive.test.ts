import { describe, expect, it } from 'vitest';
import { getSourceRegistry } from '../sources';
import { foodLayer, formatMonths, isCentenarian, isStale, shelfLifeMonths, sourceLinks } from './derive';
import { atlasByPlate } from './index';
import type { AtlasFile, AtlasFood, AtlasVenue } from './types';

// Uydurma, test amaçlı kayıtlar; gerçek içerik değildir.
const food: AtlasFood = {
  id: '23-ornek',
  name: 'Örnek',
  category: 'yemek',
  registered: false,
  registrationType: null,
  description: 'Örnek.',
  sources: ['Kaynak A', 'Kaynak B'],
  verifiedOn: '2026-12-01',
};

function venue(patch: Partial<AtlasVenue>): AtlasVenue {
  return {
    id: '23-mekan',
    name: 'Mekân',
    district: 'Merkez',
    address: '',
    lat: null,
    lon: null,
    foods: [food.id],
    why: 'Örnek.',
    sources: ['Kaynak A', 'Kaynak B'],
    verifiedOn: '2026-12-01',
    ...patch,
  };
}

function atlas(venues: AtlasVenue[]): AtlasFile {
  return { schemaVersion: 2, province: 23, updatedOn: '2026-12-12', contentLevel: 1, places: [], foods: [food], venues };
}

const buy = { whereToBuy: [{ name: 'Çarşı', kind: 'carsi-pazar' as const }] };

describe('foodLayer', () => {
  it('yeme-içme mekânı varsa venue; rol yazılmamışsa yeme-içme sayılır', () => {
    expect(foodLayer(atlas([venue({})]), food)).toBe('venue');
    expect(foodLayer(atlas([venue({ role: 'yeme-icme' })]), food)).toBe('venue');
    expect(foodLayer(atlas([venue({ role: 'satis' }), venue({})]), { ...food, ...buy, howToFind: 'Pazarda.' })).toBe('venue');
  });

  it('yalnızca satış mekânı ya da whereToBuy varsa buy', () => {
    expect(foodLayer(atlas([venue({ role: 'satis' })]), food)).toBe('buy');
    expect(foodLayer(atlas([]), { ...food, ...buy, howToFind: 'Pazarda.' })).toBe('buy');
  });

  it('yalnızca howToFind varsa find', () => {
    expect(foodLayer(atlas([]), { ...food, howToFind: 'Pazarda.' })).toBe('find');
  });

  it('hiçbiri yoksa ya da mekân başka lezzete bağlıysa none', () => {
    expect(foodLayer(atlas([]), food)).toBe('none');
    expect(foodLayer(atlas([venue({ foods: ['23-baska'] })]), food)).toBe('none');
  });
});

describe('shelfLifeMonths', () => {
  it('mekân 6; müze ve ücretli yer 12; öteki kayıtlar 24 ay', () => {
    expect(shelfLifeMonths('mekan', {})).toBe(6);
    expect(shelfLifeMonths('yer', { kind: 'muze' })).toBe(12);
    expect(shelfLifeMonths('yer', { kind: 'muze', fee: 'ucretsiz' })).toBe(12);
    expect(shelfLifeMonths('yer', { kind: 'kale', fee: 'ucretli' })).toBe(12);
    expect(shelfLifeMonths('yer', { kind: 'kale', fee: 'ucretsiz' })).toBe(24);
    expect(shelfLifeMonths('yer', { kind: 'kale' })).toBe(24);
    expect(shelfLifeMonths('lezzet', {})).toBe(24);
    expect(shelfLifeMonths('alinir', { kind: 'el-sanati' })).toBe(24);
  });
});

describe('isStale', () => {
  it.each([
    ['2026-06-22', 6, '2026-12-22', false],
    ['2026-06-21', 6, '2026-12-22', true],
    // Ayda olmayan gün ayın son gününe çekilir.
    ['2026-08-31', 6, '2027-02-28', false],
    ['2026-08-31', 6, '2027-03-01', true],
    ['2027-08-31', 6, '2028-02-29', false],
    // Telefonun tarihi geride.
    ['2026-12-22', 6, '2020-01-01', false],
    ['2024-12-22', 24, '2026-12-22', false],
    ['2024-12-21', 24, '2026-12-22', true],
  ])('%s + %i ay, bugün %s: %s', (verifiedOn, months, today, expected) => {
    expect(isStale(verifiedOn, months, today)).toBe(expected);
  });
});

describe('isCentenarian', () => {
  it('yıl farkı 100 ve üstüyse', () => {
    expect(isCentenarian(1927, '2026-12-22')).toBe(false);
    expect(isCentenarian(1926, '2026-12-22')).toBe(true);
  });
});

describe('formatMonths', () => {
  it.each([
    [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'Her mevsim'],
    [[4, 5, 6, 7, 8, 9, 10], 'Nis–Eki'],
    [[1, 2, 12], 'Ara–Şub'],
    [[1, 2, 3, 11, 12], 'Kas–Mar'],
    [[4, 5, 6, 9, 10], 'Nis–Haz, Eyl–Eki'],
    [[7], 'Tem'],
    [[1, 12], 'Ara–Oca'],
    [[1, 6, 12], 'Haz, Ara–Oca'],
    [[1, 2, 3], 'Oca–Mar'],
    [[5, 8, 11], 'May, Ağu, Kas'],
  ])('%j → %s', (months, expected) => {
    expect(formatMonths(months)).toBe(expected);
  });
});

describe('sourceLinks', () => {
  const registry = new Map<string, { url?: string }>([
    ['Wikidata', { url: 'https://www.wikidata.org/' }],
    ['OpenStreetMap', { url: 'https://www.openstreetmap.org/' }],
    ['Belediye', { url: 'https://ornek.bel.tr/' }],
    ['Yerel bilgi', {}],
  ]);

  it('kimlik varsa Wikidata ve OpenStreetMap kaydın sayfasına gider; sıra korunur', () => {
    const record = {
      sources: ['OpenStreetMap', 'Belediye', 'Wikidata'],
      ids: { wikidata: 'Q924948', osm: 'way/1368099774' },
    };
    expect(sourceLinks(record, registry)).toEqual([
      { name: 'OpenStreetMap', url: 'https://www.openstreetmap.org/way/1368099774' },
      { name: 'Belediye', url: 'https://ornek.bel.tr/' },
      { name: 'Wikidata', url: 'https://www.wikidata.org/wiki/Q924948' },
    ]);
  });

  it('kimlik yoksa kütükteki adrese gider', () => {
    expect(sourceLinks({ sources: ['Wikidata'] }, registry)).toEqual([{ name: 'Wikidata', url: 'https://www.wikidata.org/' }]);
    expect(sourceLinks({ sources: ['OpenStreetMap'], ids: { wikidata: 'Q1' } }, registry)).toEqual([
      { name: 'OpenStreetMap', url: 'https://www.openstreetmap.org/' },
    ]);
  });

  it('atlasın kimlikli kayıtlarında: kaynaklarında adı geçen kayıt kendi sayfasına gider, geçmeyende bağlantı yoktur', () => {
    const registered = getSourceRegistry();
    const records = Object.values(atlasByPlate).flatMap((file) => [
      ...(file?.places ?? []),
      ...(file?.foods ?? []),
      ...(file?.venues ?? []),
      ...(file?.buys ?? []),
    ]);
    const sites = [
      { name: 'OpenStreetMap', id: 'osm', pages: 'https://www.openstreetmap.org/' },
      { name: 'Wikidata', id: 'wikidata', pages: 'https://www.wikidata.org/wiki/' },
    ] as const;
    for (const { name, id, pages } of sites) {
      const linked = { named: 0, unnamed: 0 };
      for (const record of records) {
        const value = record.ids?.[id];
        if (value === undefined) continue;
        const named = record.sources.includes(name);
        linked[named ? 'named' : 'unnamed'] += 1;
        const urls = sourceLinks(record, registered).flatMap(({ url }) => (url?.startsWith(pages) ? [url] : []));
        expect(urls, record.id).toEqual(named ? [`${pages}${value}`] : []);
      }
      expect(linked.named).toBeGreaterThan(0);
      expect(linked.unnamed).toBeGreaterThan(0);
    }
  });

  it('kütükte adresi olmayan ya da kütükte bulunmayan adın bağlantısı yoktur', () => {
    expect(sourceLinks({ sources: ['Yerel bilgi', 'Bilinmeyen'] }, registry)).toEqual([
      { name: 'Yerel bilgi', url: null },
      { name: 'Bilinmeyen', url: null },
    ]);
  });
});
