// Rotaya girebilen kayıtlar (saf işlevler): Yakınımda'nınkiler, yani konumu olan ve kapanmamış yerler ile mekânlar.
import { wishEntries } from '../../lib/journal/derived';
import { entryKey, type Journal } from '../../lib/journal/model';
import { compareTr } from '../../lib/turkish.ts';
import { provinces } from '../provinces.ts';
import { atlasByPlate } from './index.ts';
import { locatedEntries, type NearbyRecord } from './nearby.ts';
import type { AtlasFile } from './types.ts';

type AtlasSource = Readonly<Record<number, AtlasFile>>;

export interface Stop {
  // Defterdeki kayıt anahtarı.
  readonly key: string;
  readonly name: string;
  readonly plate: number;
  readonly lat: number;
  readonly lon: number;
  readonly found: NearbyRecord;
}

// Atlas kaynağı başına bir kez kurulur.
const cache = new WeakMap<AtlasSource, ReadonlyMap<string, Stop>>();

export function stopIndex(source: AtlasSource = atlasByPlate): ReadonlyMap<string, Stop> {
  const cached = cache.get(source);
  if (cached) {
    return cached;
  }
  const index = new Map(
    locatedEntries(source).map(({ name, lat, lon, entry }) => {
      const key = entryKey(entry.type, entry.record.id);
      return [key, { key, name, plate: entry.plate, lat, lon, found: entry }];
    }),
  );
  cache.set(source, index);
  return index;
}

// Rotanın durakları, sırasıyla; atlasta karşılığı kalmayan anahtar atlanır.
export function stopsOf(keys: readonly string[], source: AtlasSource = atlasByPlate): Stop[] {
  const index = stopIndex(source);
  return keys.flatMap((key) => index.get(key) ?? []);
}

export interface WishedStops {
  // İl adına göre; içinde kayıt adına göre.
  readonly groups: readonly { readonly name: string; readonly plate: number; readonly stops: readonly Stop[] }[];
  // İstekler arasında haritada yeri olmayan (lezzet ya da koordinatsız mekân) var.
  readonly hasUnlocated: boolean;
}

// İstek listesinden rotaya eklenebilecekler.
export function wishedStops(journal: Journal, source: AtlasSource = atlasByPlate): WishedStops {
  const wishes = wishEntries(journal, source);
  const stops = stopsOf(wishes.map(({ key }) => key), source).sort((a, b) => compareTr(a.name, b.name) || (a.key < b.key ? -1 : 1));
  const groups = provinces
    .map(({ name, plate }) => ({ name, plate, stops: stops.filter((stop) => stop.plate === plate) }))
    .filter((group) => group.stops.length > 0)
    .sort((a, b) => compareTr(a.name, b.name));
  return { groups, hasUnlocated: wishes.some(({ type, record }) => type === 'lezzet' || (type === 'mekan' && record.lat === null)) };
}
