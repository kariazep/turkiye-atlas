// Kayıt sayfasının bağları: en yakın komşular ve aynı ilçedeki öteki kayıtların sayısı.
import { describe, expect, it } from 'vitest';
import { distanceKm, formatDistance } from '../../lib/distance';
import { EMPTY_JOURNAL } from '../../lib/journal/model';
import { searchAtlas } from '../../lib/searchCore';
import { DEFAULT_ATLAS_FILTERS } from '../../lib/searchFilters';
import { findDistrict, parseDistrictMap } from '../districtMap';
import { provinces } from '../provinces';
import { atlasByPlate } from './index';
import type { NearbyItem, NearbyRecord } from './nearby';
import { NEIGHBOR_LIMIT, NEIGHBOR_RADIUS_KM, relatedRecords } from './related';
import type { AtlasFile, AtlasPlace, AtlasVenue } from './types';

// Gerçek veriye bağlı beklentiler (içerik değişince burası güncellenir).
const REAL = {
  castle: 'Harput Kalesi',
  neighbors: [
    ['Meryem Ana Kilisesi', '90 m'],
    ['Kahve Fincanı Müzesi', '280 m'],
    ['Harput Ulu Camii', '360 m'],
    ['Sarahatun Camii', '420 m'],
    ['Şefik Gül Kültür Evi', '430 m'],
  ],
  inDistrict: { places: 14, venues: 13 },
};

const BASE = { sources: ['test'], verifiedOn: '2026-12-13' };
// Ekvator: "25 km kuzey" kayan noktada da tam 25 çıkar, sınırın kendisi denenebilir.
const LAT = 0;
const LON = 39;

function place(id: string, km: number, patch: Partial<AtlasPlace> = {}): AtlasPlace {
  return { ...BASE, id, name: id, district: 'Merkez', kind: 'diger', lat: north(km), lon: LON, why: 'Not', ...patch };
}

function venue(id: string, km: number | null, patch: Partial<AtlasVenue> = {}): AtlasVenue {
  const point = km === null ? { lat: null, lon: null } : { lat: north(km), lon: LON };
  return { ...BASE, id, name: id, district: 'Merkez', address: 'Adres', foods: [], why: 'Not', ...point, ...patch };
}

// Başlangıçtan bu kadar km kuzeydeki enlem.
function north(km: number): number {
  return LAT + km / distanceKm({ lat: LAT, lon: LON }, { lat: LAT + 1, lon: LON });
}

function atlas(province: number, places: AtlasPlace[], venues: AtlasVenue[] = []): AtlasFile {
  return { schemaVersion: 2, province, updatedOn: '2026-12-13', contentLevel: 1, places, foods: [], venues };
}

const origin = place('kayit', 0);
const entry: NearbyRecord = { type: 'yer', plate: 23, record: origin };
const idsOf = (items: readonly NearbyItem[]) => items.map((item) => item.entry.record.id);

function realRecords(): NearbyRecord[] {
  return Object.values(atlasByPlate).flatMap((file) => [
    ...file.places.map((record): NearbyRecord => ({ type: 'yer', plate: file.province, record })),
    ...file.venues.map((record): NearbyRecord => ({ type: 'mekan', plate: file.province, record })),
  ]);
}

describe('komşular (örnek veri)', () => {
  it('sınır 25 km, en çok 5 kayıt', () => {
    expect([NEIGHBOR_RADIUS_KM, NEIGHBOR_LIMIT]).toEqual([25, 5]);
  });

  it('25 km dahildir, ötesi girmez', () => {
    const edge = place('sinirda', 25);
    expect(distanceKm(origin, edge)).toBe(25);
    const source = { 23: atlas(23, [origin, edge, place('otesinde', 25.01)]) };
    expect(idsOf(relatedRecords(entry, source).neighbors)).toEqual(['sinirda']);
  });

  it('yakından uzağa ilk 5; kaydın kendisi girmez, aynı noktadaki başka kayıt girer', () => {
    const others = [6, 5, 4, 3, 2].map((km) => place(`yer-${km}`, km));
    const source = { 23: atlas(23, [...others, origin], [venue('ayni-nokta', 0)]) };
    const { neighbors } = relatedRecords(entry, source);
    expect(idsOf(neighbors)).toEqual(['ayni-nokta', 'yer-2', 'yer-3', 'yer-4', 'yer-5']);
  });

  it('kapanan ve koordinatsız kayıt girmez; geçici kapalı ve başka ildeki kayıt girer', () => {
    const source = {
      23: atlas(
        23,
        [origin, place('kapali-yer', 1, { status: 'kapandi' }), place('gecici', 3, { status: 'gecici-kapali' })],
        [venue('koordinatsiz', null), venue('kapali-mekan', 1, { status: 'kapandi' })],
      ),
      44: atlas(44, [place('komsu-il', 2)]),
    };
    const { neighbors } = relatedRecords(entry, source);
    expect(idsOf(neighbors)).toEqual(['komsu-il', 'gecici']);
    expect(neighbors[0].entry.plate).toBe(44);
  });

  it('koordinatsız mekânın komşusu yoktur, ilçe sayısı vardır', () => {
    const lost = venue('koordinatsiz', null);
    const related = relatedRecords({ type: 'mekan', plate: 23, record: lost }, { 23: atlas(23, [origin], [lost]) });
    expect(related).toEqual({ neighbors: [], districtCount: 1 });
  });
});

describe('aynı ilçedeki öteki kayıtlar (örnek veri)', () => {
  it('yerler ve mekânlar sayılır; kapanan ve koordinatsız olan da, kaydın kendisi ve başka ilçe sayılmaz', () => {
    const source = {
      23: atlas(
        23,
        [origin, place('uzak', 90), place('kapali', 1, { status: 'kapandi' }), place('palu', 2, { district: 'Palu' })],
        [venue('koordinatsiz', null)],
      ),
    };
    expect(relatedRecords(entry, source).districtCount).toBe(3);
  });

  it('başka ildeki aynı adlı ilçe sayılmaz', () => {
    const source = { 23: atlas(23, [origin]), 44: atlas(44, [place('a', 1), place('b', 2)]) };
    expect(relatedRecords(entry, source).districtCount).toBe(0);
  });

  it.each(['Tuşba, Edremit', 'Merkez / Ovacık', 'Şehir merkezi (doğrulanmadı)'])('tek ilçe adı olmayan değerde sayı 0: %s', (district) => {
    const record = place('kayit', 0, { district });
    const source = { 23: atlas(23, [record, place('oteki', 1, { district })]) };
    const related = relatedRecords({ type: 'yer', plate: 23, record }, source);
    expect(related.districtCount).toBe(0);
    expect(idsOf(related.neighbors)).toEqual(['oteki']);
  });
});

it('girdiler değişmez', () => {
  const source = { 23: atlas(23, [place('b', 2), origin, place('a', 1)], [venue('m', 3)]) };
  const before = structuredClone(source);
  relatedRecords(entry, source);
  expect(source).toEqual(before);
  expect(entry).toEqual({ type: 'yer', plate: 23, record: before[23].places[1] });
});

describe('gerçek veri', () => {
  const records = realRecords();
  const castle = records.find(({ record }) => record.name === REAL.castle) as NearbyRecord;
  // İlin ilçe çizimlerinde karşılığı olan değer tek ilçe adıdır.
  const drawings = Object.values(import.meta.glob<{ plate: number }>('../districts/*.json', { eager: true, import: 'default' }));
  const districtMaps = new Map(drawings.map((data) => [data.plate, parseDistrictMap(data, data.plate)]));
  const isOneDistrict = (plate: number, district: string) => {
    const map = districtMaps.get(plate);
    return map !== undefined && findDistrict(map, district, provinces[plate - 1].name) !== null;
  };

  it('Harput Kalesi: beş komşu, yakından uzağa; kendisi yok', () => {
    const { neighbors } = relatedRecords(castle, atlasByPlate);
    expect(neighbors.map((item) => [item.entry.record.name, formatDistance(item.distanceKm)])).toEqual(REAL.neighbors);
    const distances = neighbors.map((item) => item.distanceKm);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
  });

  it('Harput Kalesi: ilçe sayısı yerler ve mekânlar, eksi kendisi', () => {
    const file = atlasByPlate[castle.plate];
    const inDistrict = (items: readonly { district: string }[]) =>
      items.filter(({ district }) => district === castle.record.district).length;
    expect({ places: inDistrict(file.places), venues: inDistrict(file.venues) }).toEqual(REAL.inDistrict);
    expect(relatedRecords(castle, atlasByPlate).districtCount).toBe(REAL.inDistrict.places + REAL.inDistrict.venues - 1);
  });

  it('her kayıtta sayı, Ara’nın il ve ilçe süzgeciyle gösterdiğinden bir eksiktir; tek ilçe adı olmayan kayıtta 0', { timeout: 30_000 }, () => {
    expect(districtMaps.size).toBe(provinces.length);
    const shown = new Map<string, number>();
    for (const item of records) {
      const { plate, record } = item;
      const { district = '' } = record;
      if (!isOneDistrict(plate, district)) {
        expect(relatedRecords(item, atlasByPlate).districtCount, record.name).toBe(0);
        continue;
      }
      const key = `${plate}:${district}`;
      const count =
        shown.get(key) ??
        searchAtlas('', { ...DEFAULT_ATLAS_FILTERS, province: plate, district }, EMPTY_JOURNAL, 12, atlasByPlate).length;
      shown.set(key, count);
      expect(relatedRecords(item, atlasByPlate).districtCount + 1, record.name).toBe(count);
    }
    expect(new Set(records.map(({ plate }) => plate)).size).toBe(provinces.length);
  });
});
