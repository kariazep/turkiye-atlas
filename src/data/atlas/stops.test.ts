// Rotaya girebilen kayıtlar: gerçek atlas ve küçük bir örnek atlas üzerinde.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '.';
import type { Journal, JournalRecord } from '../../lib/journal/model';
import { locatedEntries } from './nearby';
import { stopIndex, stopsOf, wishedStops } from './stops';
import type { AtlasFile } from './types';

const [elazig, malatya] = [atlasByPlate[23], atlasByPlate[44]];
const [place] = elazig.places;
const venue = elazig.venues.find(({ lat }) => lat !== null) as AtlasFile['venues'][number];

// Elazığ'da iki yer (biri kapanmış) ve iki mekân (biri koordinatsız), Malatya'da bir yer ve bir mekân.
const source = {
  23: {
    ...elazig,
    places: [{ ...place, id: 'z', name: 'Zirve' }, { ...place, id: 'kapali', name: 'Kapalı', status: 'kapandi' as const }],
    venues: [{ ...venue, id: 'ada', name: 'Ada' }, { ...venue, id: 'yersiz', name: 'Yersiz', lat: null, lon: null }],
  },
  44: { ...malatya, places: [{ ...place, id: 'm', name: 'Müze' }], venues: [{ ...venue, id: 'm', name: 'Çarşı' }] },
};
const wishing = (...keys: string[]): Journal => ({
  schemaVersion: 4,
  entries: Object.fromEntries(keys.map((key): [string, JournalRecord] => [key, { wish: '2026-12-01' }])),
});

describe('durak olabilen kayıtlar', () => {
  it('gerçek atlasta kesin konumlu, kapanmamış kayıtlardır; anahtar yer ile mekânı ayırır', () => {
    expect(stopIndex(atlasByPlate).size).toBe(locatedEntries(atlasByPlate).length);
    expect(stopIndex(atlasByPlate).size).toBeGreaterThan(1000);
    expect(stopIndex(atlasByPlate)).toBe(stopIndex(atlasByPlate));
    expect([...stopIndex(source).keys()]).toEqual(['yer:z', 'mekan:ada', 'yer:m', 'mekan:m']);
  });

  it('duraklar verilen sırayla çözülür; olmayan, kapanmış, koordinatsız kayıt ve lezzet atlanır', () => {
    const keys = ['mekan:m', 'yer:yok', 'yer:kapali', 'mekan:yersiz', `lezzet:${elazig.foods[0].id}`, 'yer:z'];
    expect(stopsOf(keys, source).map(({ key, name, plate }) => [key, name, plate])).toEqual([
      ['mekan:m', 'Çarşı', 44],
      ['yer:z', 'Zirve', 23],
    ]);
  });
});

describe('istek listesinden eklenebilecekler', () => {
  it('il adına, içinde ada göre dizilir', () => {
    const { groups, hasUnlocated } = wishedStops(wishing('yer:m', 'yer:z', 'mekan:m', 'mekan:ada'), source);
    expect(groups.map(({ name, stops }) => [name, stops.map((stop) => stop.name)])).toEqual([
      ['Elazığ', ['Ada', 'Zirve']],
      ['Malatya', ['Çarşı', 'Müze']],
    ]);
    expect(hasUnlocated).toBe(false);
  });

  it('kapanmış kayıt listede yoktur; lezzet ya da koordinatsız mekân isteği bildirilir', () => {
    expect(wishedStops(wishing(), source)).toEqual({ groups: [], hasUnlocated: false });
    expect(wishedStops(wishing('yer:kapali'), source)).toEqual({ groups: [], hasUnlocated: false });
    expect(wishedStops(wishing('mekan:yersiz'), source)).toEqual({ groups: [], hasUnlocated: true });
    expect(wishedStops(wishing(`lezzet:${elazig.foods[0].id}`), source)).toEqual({ groups: [], hasUnlocated: true });
  });

  it('gidilmiş kayıt istek değildir', () => {
    const visited: Journal = { schemaVersion: 4, entries: { 'yer:z': { visits: [{ date: '2026-12-01' }] } } };
    expect(wishedStops(visited, source).groups).toEqual([]);
  });
});
