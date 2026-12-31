// Kabul ölçütü 8 (02-urun.md): seçilen yarıçaptaki kayıtlar il sınırına bakılmadan listelenir.
import { describe, expect, it } from 'vitest';
import { distanceKm } from '../../lib/distance';
import type { Journal } from '../../lib/journal/model';
import { RADIUS_OPTIONS } from '../../lib/location/controller';
import { atlasByPlate } from './index';
import { currentPlate, filterNearby, locatedEntries, nearbyRecords, nearestRecord, recordsByDistance, unlocatedVenueCount, type NearbyFilters } from './nearby';
import type { AtlasFile, AtlasFood, AtlasPlace, AtlasVenue } from './types';

const BASE = { sources: ['test'], verifiedOn: '2026-12-13' };

function place(id: string, name: string, lat: number, lon: number): AtlasPlace {
  return { ...BASE, id, name, district: 'Merkez', kind: 'diger', lat, lon, why: `${name} gerekçesi` };
}

function venue(id: string, name: string, lat: number | null, lon: number | null): AtlasVenue {
  return { ...BASE, id, name, district: 'Merkez', address: 'Adres', lat, lon, foods: [], why: `${name} gerekçesi` };
}

const food: AtlasFood = {
  ...BASE,
  id: 'x-lezzet',
  name: 'Lezzet',
  category: 'yemek',
  registered: false,
  registrationType: null,
  description: 'Açıklama',
};

function atlas(province: number, places: AtlasPlace[], venues: AtlasVenue[]): AtlasFile {
  return { schemaVersion: 2, province, updatedOn: '2026-12-13', contentLevel: 1, places, foods: [food], venues };
}

// İki komşu il; sınır, başlangıç noktasının hemen doğusunda.
// 0,01 enlem derecesi ≈ 1,11 km.
const ORIGIN = { lat: 39.0, lon: 39.0 };
const fakeSource: Record<number, AtlasFile> = {
  23: atlas(
    23,
    [place('a-1km', 'Bir', 39.009, 39.0), place('a-30km', 'Otuz', 39.27, 39.0)],
    [venue('a-mekan-3km', 'Mekân Üç', 39.027, 39.0), venue('a-mekan-koordinatsiz', 'Koordinatsız', null, null)],
  ),
  24: atlas(
    24,
    [place('b-2km', 'İki', 38.982, 39.0), place('b-80km', 'Seksen', 38.28, 39.0)],
    [venue('b-mekan-15km', 'Mekân On Beş', 39.135, 39.0)],
  ),
};

describe('yaklaşık konumlu mekân', () => {
  it('konumsuz sayılır: konumlu kayıtlara girmez', () => {
    const approx = { ...venue('a-yaklasik', 'Yaklaşık', null, null), approx: { lat: 39.0, lon: 39.0, radius: 100 } };
    expect(locatedEntries({ 23: atlas(23, [], [approx]) })).toEqual([]);
  });
});

describe('Yakınımda derlemesi (sahte iki il)', () => {
  it('yarıçap içindeki kayıtlar il fark etmeden, yakından uzağa listelenir', () => {
    const items = nearbyRecords(ORIGIN, 20, fakeSource);
    expect(items.map((item) => item.entry.record.id)).toEqual(['a-1km', 'b-2km', 'a-mekan-3km', 'b-mekan-15km']);
    expect(items.map((item) => item.entry.plate)).toEqual([23, 24, 23, 24]);
    expect(items.map((item) => item.entry.type)).toEqual(['yer', 'yer', 'mekan', 'mekan']);
  });

  it('yarıçap dışındakiler, koordinatsız mekânlar ve lezzetler listelenmez', () => {
    const ids = nearbyRecords(ORIGIN, 20, fakeSource).map((item) => item.entry.record.id);
    expect(ids).not.toContain('a-30km');
    expect(ids).not.toContain('b-80km');
    expect(ids).not.toContain('a-mekan-koordinatsiz');
    expect(ids).not.toContain('x-lezzet');
    expect(recordsByDistance(ORIGIN, fakeSource).map((item) => item.entry.record.id)).toEqual([
      'a-1km',
      'b-2km',
      'a-mekan-3km',
      'b-mekan-15km',
      'a-30km',
      'b-80km',
    ]);
  });

  it('mesafeler doğru ve artan; sınırdaki kayıt dahil', () => {
    const items = nearbyRecords(ORIGIN, 100, fakeSource);
    expect(items).toHaveLength(6);
    for (const item of items) {
      const record = item.entry.record;
      expect(item.distanceKm).toBeCloseTo(distanceKm(ORIGIN, { lat: record.lat ?? 0, lon: record.lon ?? 0 }), 10);
      expect(item.distanceKm).toBeLessThanOrEqual(100);
    }
    for (let i = 1; i < items.length; i += 1) {
      expect(items[i].distanceKm).toBeGreaterThanOrEqual(items[i - 1].distanceKm);
    }
    const edge = items[3].distanceKm;
    expect(nearbyRecords(ORIGIN, edge, fakeSource)).toHaveLength(4);
  });

  it('en yakın kayıt yarıçaptan bağımsızdır; kayıt yoksa undefined', () => {
    const far = { lat: 41.0, lon: 39.0 };
    expect(nearbyRecords(far, 100, fakeSource)).toEqual([]);
    expect(nearestRecord(far, fakeSource)?.entry.record.id).toBe('a-30km');
    expect(nearestRecord(far, {})).toBeUndefined();
  });

  it('kaynağa dokunmaz', () => {
    const before = JSON.stringify(fakeSource);
    nearbyRecords(ORIGIN, 50, fakeSource);
    expect(JSON.stringify(fakeSource)).toBe(before);
  });
});

describe('Yakınımda süzgeci', () => {
  const items = nearbyRecords(ORIGIN, 20, fakeSource);
  const journal: Journal = {
    schemaVersion: 4,
    entries: {
      'yer:a-1km': { visits: [{ date: '2026-01-01' }] },
      'yer:b-2km': { wish: '2026-01-01' },
      'mekan:a-mekan-3km': { wish: '2026-01-01' },
      // Aynı kimlik başka türde: süzgeci etkilemez.
      'yer:b-mekan-15km': { visits: [{ date: '2026-01-01' }] },
    },
  };
  const cases: [NearbyFilters['kind'], NearbyFilters['status'], string[]][] = [
    ['all', 'all', ['a-1km', 'b-2km', 'a-mekan-3km', 'b-mekan-15km']],
    ['all', 'unvisited', ['b-2km', 'a-mekan-3km', 'b-mekan-15km']],
    ['all', 'wished', ['b-2km', 'a-mekan-3km']],
    ['yer', 'all', ['a-1km', 'b-2km']],
    ['yer', 'unvisited', ['b-2km']],
    ['yer', 'wished', ['b-2km']],
    ['mekan', 'all', ['a-mekan-3km', 'b-mekan-15km']],
    ['mekan', 'unvisited', ['a-mekan-3km', 'b-mekan-15km']],
    ['mekan', 'wished', ['a-mekan-3km']],
  ];
  it.each(cases)('tür %s, durum %s', (kind, status, expected) => {
    const before = [...items];
    expect(filterNearby(items, journal, { kind, status }).map((item) => item.entry.record.id)).toEqual(expected);
    expect(items).toEqual(before);
  });
});

describe('Yakınımda derlemesi (gerçek Elazığ verisi)', () => {
  const CENTER = { lat: 38.6748, lon: 39.2225 };
  const elazig = atlasByPlate[23];

  // Elazığ verisine bağlı beklentiler için yalnızca Elazığ dosyasından oluşan kaynak; atlasa il eklendikçe değişmez.
  const ELAZIG_ONLY: Record<number, AtlasFile> = { 23: elazig };

  it('varsayılan kaynak gerçek atlastır', () => {
    expect(recordsByDistance(CENTER, atlasByPlate)).toEqual(recordsByDistance(CENTER, atlasByPlate));
    // Beklenen sayı atlastaki bütün illerden türetilir: her ilin kapanmamış yerleri ve koordinatlı mekânları.
    const isOpen = ({ status }: { status?: string }) => status !== 'kapandi';
    const located = Object.values(atlasByPlate).reduce(
      (sum, file) => sum + file.places.filter(isOpen).length + file.venues.filter((v) => isOpen(v) && v.lat !== null && v.lon !== null).length,
      0,
    );
    expect(recordsByDistance(CENTER, atlasByPlate).length).toBe(located);
    expect(Object.keys(atlasByPlate).map(Number)).toContain(23);
    expect(recordsByDistance(CENTER, ELAZIG_ONLY).length).toBe(
      elazig.places.filter(isOpen).length + elazig.venues.filter((v) => isOpen(v) && v.lat !== null && v.lon !== null).length,
    );
  });

  it('5, 20, 50, 100 km için sayılar artar ve her liste bir sonrakinin başıdır', () => {
    const lists = RADIUS_OPTIONS.map((radius) => nearbyRecords(CENTER, radius, ELAZIG_ONLY));
    const counts = lists.map((list) => list.length);
    for (let i = 1; i < counts.length; i += 1) {
      expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1]);
      expect(lists[i].slice(0, counts[i - 1])).toEqual(lists[i - 1]);
    }
    // Merkezde kayıt var; 100 km merkezdekilerden daha fazlasını kapsar.
    expect(counts[0]).toBeGreaterThan(0);
    expect(counts[3]).toBeGreaterThan(counts[0]);
    RADIUS_OPTIONS.forEach((radius, index) => {
      for (const item of lists[index]) {
        expect(item.distanceKm).toBeLessThanOrEqual(radius);
        expect(item.entry.plate).toBe(23);
      }
    });
  });
});

describe('haritada yeri olmayan mekânlar', () => {
  const source: Record<number, AtlasFile> = {
    23: atlas(
      23,
      [place('yer', 'Yer', 39.0, 39.0)],
      [
        venue('iki-yok', 'İkisi yok', null, null),
        venue('lat-yok', 'Enlem yok', null, 39.0),
        venue('lon-yok', 'Boylam yok', 39.0, null),
        { ...venue('kapali', 'Kapanmış', null, null), status: 'kapandi' },
        { ...venue('gecici', 'Geçici kapalı', null, null), status: 'gecici-kapali' },
        venue('konumlu', 'Konumlu', 39.0, 39.0),
      ],
    ),
    24: atlas(24, [], [venue('b-konumlu', 'Konumlu', 38.0, 39.0)]),
  };

  it('koordinatı eksik ve kapanmamış mekânlar sayılır', () => {
    expect(unlocatedVenueCount(23, source)).toBe(4);
    expect(unlocatedVenueCount(24, source)).toBe(0);
    expect(unlocatedVenueCount(25, source)).toBe(0);
  });

  it('bulunulan il provinceAt\'ten; o null ise en yakın kayıttan; kayıt da yoksa null', () => {
    expect(currentPlate({ lat: 39.0, lon: 39.0 }, source, () => 44)).toBe(44);
    expect(currentPlate({ lat: 38.0, lon: 39.0 }, source, () => null)).toBe(24);
    expect(currentPlate({ lat: 39.0, lon: 39.0 }, source, () => null)).toBe(23);
    expect(currentPlate({ lat: 39.0, lon: 39.0 }, {}, () => null)).toBeNull();
  });
});
