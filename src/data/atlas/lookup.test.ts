import { describe, expect, it } from 'vitest';
import { compareTr } from '../../lib/turkish';
import elazig from './23-elazig.json';
import { ELAZIG_COUNT } from './elazigCount.testHelper';
import { atlasByPlate } from './index.ts';
import { countRecords, findRecord, foodsForVenue, getAtlas, sortByName, venuesForFood } from './lookup';
import type { AtlasFile, AtlasFood, AtlasVenue } from './types';

// Uydurma, test amaçlı küçük dosya; gerçek içerik değildir.
function food(id: string, name: string): AtlasFood {
  return {
    id,
    name,
    category: 'yemek',
    registered: false,
    registrationType: null,
    description: 'Örnek açıklama.',
    sources: ['Kaynak A'],
    verifiedOn: '2026-12-01',
  };
}

function venue(id: string, name: string, foods: string[]): AtlasVenue {
  return {
    id,
    name,
    district: 'Merkez',
    address: 'Örnek adres',
    lat: null,
    lon: null,
    foods,
    why: 'Örnek gerekçe.',
    sources: ['Kaynak A'],
    verifiedOn: '2026-12-01',
  };
}

function fixture(): AtlasFile {
  return {
    schemaVersion: 2,
    province: 99,
    updatedOn: '2026-12-01',
    contentLevel: 1,
    places: [],
    foods: [food('f-sut', 'Şütlaç'), food('f-cor', 'Çorba'), food('f-ana', 'Ayran')],
    venues: [
      venue('v-z', 'Zeytin Evi', ['f-cor', 'f-yok', 'f-ana']),
      venue('v-c', 'Çınar', ['f-ana']),
      venue('v-i', 'İnci', []),
    ],
  };
}

const realAtlas = elazig as AtlasFile;

describe('getAtlas', () => {
  it('içeriği olan ili bulur, kaynakta olmayan plakada undefined döner', () => {
    expect(getAtlas(23, atlasByPlate)?.province).toBe(23);
    expect(getAtlas(0, atlasByPlate)).toBeUndefined();
    expect(getAtlas(99, { 99: fixture() })?.province).toBe(99);
    // Kaynakta olmayan plaka açık kaynakla denenir; gerçek atlasa il eklendikçe değişmez.
    expect(getAtlas(34, { 23: realAtlas })).toBeUndefined();
    expect(getAtlas(23, { 99: fixture() })).toBeUndefined();
  });
});

describe('findRecord', () => {
  it('türe ve kimliğe göre bulur', () => {
    const atlas = fixture();
    expect(findRecord(atlas, 'lezzet', 'f-cor')?.record.name).toBe('Çorba');
    expect(findRecord(atlas, 'mekan', 'v-c')?.type).toBe('mekan');
    expect(findRecord(atlas, 'yer', 'f-cor')).toBeUndefined();
    expect(findRecord(atlas, 'lezzet', 'v-c')).toBeUndefined();
    expect(findRecord(atlas, 'mekan', 'yok')).toBeUndefined();
  });
});

describe('eşleşme', () => {
  it('lezzetten mekâna: o lezzeti içeren mekânlar, ada göre sıralı', () => {
    const atlas = fixture();
    expect(venuesForFood(atlas, 'f-ana').map((v) => v.id)).toEqual(['v-c', 'v-z']);
    expect(venuesForFood(atlas, 'f-cor').map((v) => v.id)).toEqual(['v-z']);
    expect(venuesForFood(atlas, 'f-sut')).toEqual([]);
  });

  it('mekândan lezzete: kayıttaki sırayla, bilinmeyen kimlik atlanır', () => {
    const atlas = fixture();
    expect(foodsForVenue(atlas, atlas.venues[0]).map((f) => f.id)).toEqual(['f-cor', 'f-ana']);
    expect(foodsForVenue(atlas, atlas.venues[2])).toEqual([]);
  });

  it('gerçek Elazığ dosyasında iki yön birbiriyle tutarlıdır', () => {
    for (const v of realAtlas.venues) {
      const foods = foodsForVenue(realAtlas, v);
      expect(foods.map((f) => f.id)).toEqual(v.foods);
      for (const f of foods) {
        expect(venuesForFood(realAtlas, f.id).map((x) => x.id)).toContain(v.id);
      }
    }
    for (const f of realAtlas.foods) {
      const expected = realAtlas.venues.filter((v) => v.foods.includes(f.id)).map((v) => v.id);
      expect(
        venuesForFood(realAtlas, f.id)
          .map((v) => v.id)
          .sort(),
      ).toEqual([...expected].sort());
    }
  });
});

describe('sortByName', () => {
  it('Türkçe sıralar ve kaynak diziyi değiştirmez', () => {
    const atlas = fixture();
    const before = atlas.foods.map((f) => f.id);
    expect(sortByName(atlas.foods).map((f) => f.name)).toEqual(['Ayran', 'Çorba', 'Şütlaç']);
    expect(atlas.foods.map((f) => f.id)).toEqual(before);

    const venuesBefore = atlas.venues.map((v) => v.id);
    venuesForFood(atlas, 'f-ana');
    expect(atlas.venues.map((v) => v.id)).toEqual(venuesBefore);
  });

  it('gerçek dosyada sıralı ve eksiksizdir', () => {
    const sorted = sortByName(realAtlas.places);
    expect(sorted).toHaveLength(realAtlas.places.length);
    for (let i = 1; i < sorted.length; i += 1) {
      expect(compareTr(sorted[i - 1].name, sorted[i].name)).toBeLessThanOrEqual(0);
    }
  });
});

describe('countRecords', () => {
  it('sayar', () => {
    expect(countRecords(fixture())).toEqual({ places: 0, foods: 3, venues: 3, total: 6 });
    const { places, foods, venues, total } = ELAZIG_COUNT;
    expect(countRecords(realAtlas)).toEqual({ places, foods, venues, total });
  });
});
