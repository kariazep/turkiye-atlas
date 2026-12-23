// İl komşulukları ve il merkezleri: scripts/build-province-graph.mjs, harita çokgenlerinden ve Wikidata ham verisinden
// hazırlar. Betikler de içe aktarabilsin diye JSON'un "type" özniteliği yazılıdır (bkz. provinces.ts).
import type { Coordinates } from '../lib/distance.ts';
import rawCenters from './province-centers.json' with { type: 'json' };
import rawNeighbors from './province-neighbors.json' with { type: 'json' };
import { PROVINCE_COUNT } from './provinces.ts';

// Plaka anahtarlı nesneyi Map'e çevirir; 81 plakanın hepsi ve yalnızca onlar bulunmalı.
function parseByPlate<T>(data: unknown, parseValue: (value: unknown, plate: number) => T): ReadonlyMap<number, T> {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('İl verisi plaka anahtarlı bir nesne olmalı');
  }
  const entries = Object.entries(data).map(([key, value]): [number, T] => {
    const plate = Number(key);
    if (!isPlate(plate)) {
      throw new Error(`Geçersiz plaka: ${key}`);
    }
    return [plate, parseValue(value, plate)];
  });
  if (entries.length !== PROVINCE_COUNT) {
    throw new Error(`İl sayısı ${PROVINCE_COUNT} olmalı, ${entries.length} bulundu`);
  }
  return new Map(entries);
}

function isPlate(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= PROVINCE_COUNT;
}

// Komşular artan sırada ve karşılıklı olmalı; komşusuz il olamaz.
export function parseNeighbors(data: unknown): ReadonlyMap<number, readonly number[]> {
  const result = parseByPlate(data, (value, plate): readonly number[] => {
    const valid =
      Array.isArray(value) &&
      value.length > 0 &&
      value.every((item, index) => isPlate(item) && item !== plate && (index === 0 || item > value[index - 1]));
    if (!valid) {
      throw new Error(`Komşu listesi geçersiz: ${plate}`);
    }
    return Object.freeze([...value]);
  });
  for (const [plate, list] of result) {
    for (const other of list) {
      if (!result.get(other)?.includes(plate)) {
        throw new Error(`Komşuluk tek yönlü: ${plate} ile ${other}`);
      }
    }
  }
  return result;
}

export function parseCenters(data: unknown): ReadonlyMap<number, Coordinates> {
  return parseByPlate(data, (value, plate): Coordinates => {
    const [lat, lon, ...rest] = Array.isArray(value) ? (value as unknown[]) : [];
    const valid = typeof lat === 'number' && Math.abs(lat) <= 90 && typeof lon === 'number' && Math.abs(lon) <= 180 && rest.length === 0;
    if (!valid) {
      throw new Error(`İl merkezi geçersiz: ${plate}`);
    }
    return Object.freeze({ lat, lon });
  });
}

const neighbors = parseNeighbors(rawNeighbors);
const centers = parseCenters(rawCenters);

// İlin komşuları, plaka sırasıyla.
export function neighborsOf(plate: number): readonly number[] {
  return neighbors.get(plate) ?? [];
}

// İlin merkez yerleşiminin koordinatı.
export function centerOf(plate: number): Coordinates {
  const center = centers.get(plate);
  if (!center) {
    throw new Error(`İl merkezi yok: ${plate}`);
  }
  return center;
}
