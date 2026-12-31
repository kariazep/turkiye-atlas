// Yol üstü'nün hesabı (saf işlevler): iki il arasında önerilen il zinciri, zinciri değiştirme, kayıtların güzergâha
// uzaklığı ve sırası. Güzergâh, zincirdeki il merkezlerini sırayla birleştiren çizgidir; gerçek yol değildir.
import { locatedEntries, type NearbyRecord } from '../data/atlas/nearby';
import type { PositionOptions } from '../data/atlas/position';
import type { AtlasSource } from '../data/atlas/types';
import { centerOf, neighborsOf } from '../data/provinceGraph';
import { KM_PER_DEGREE, distanceKm, type Coordinates } from './distance';
import { compareTr } from './turkish';

// Güzergâha yakınlık seçenekleri (km).
export const NEAR_OPTIONS = [10, 25, 50] as const;
export type NearKm = (typeof NEAR_OPTIONS)[number];
export const DEFAULT_NEAR_KM: NearKm = 25;

const centerDistance = (a: number, b: number) => distanceKm(centerOf(a), centerOf(b));

// Zincirdeki il merkezleri arasındaki uzaklıkların toplamı (km).
export function chainLengthKm(chain: readonly number[]): number {
  return chain.slice(1).reduce((sum, plate, index) => sum + centerDistance(chain[index], plate), 0);
}

// Komşuluk çizgesinde, il merkezleri arası uzaklığa göre en kısa yol (Dijkstra); eşitlikte küçük plaka.
function shortestChain(from: number, to: number): number[] {
  const reached = new Map([[from, { km: 0, previous: 0 }]]);
  const done = new Set<number>();
  for (;;) {
    let nearest = 0;
    for (const [plate, { km }] of reached) {
      const best = reached.get(nearest)?.km ?? Infinity;
      if (!done.has(plate) && (km < best || (km === best && plate < nearest))) {
        nearest = plate;
      }
    }
    if (nearest === 0) {
      throw new Error(`İller arasında yol yok: ${from}, ${to}`);
    }
    if (nearest === to) {
      break;
    }
    done.add(nearest);
    const base = reached.get(nearest)?.km ?? 0;
    for (const plate of neighborsOf(nearest)) {
      const km = base + centerDistance(nearest, plate);
      if (km < (reached.get(plate)?.km ?? Infinity)) {
        reached.set(plate, { km, previous: nearest });
      }
    }
  }
  const chain: number[] = [];
  for (let plate = to; plate !== 0; plate = reached.get(plate)?.previous ?? 0) {
    chain.unshift(plate);
  }
  return chain;
}

// Önerilen zincir. Hep küçük plakadan hesaplanır: ters yönün zinciri aynı illerin tersidir.
export function suggestChain(from: number, to: number): number[] {
  return from <= to ? shortestChain(from, to) : shortestChain(to, from).reverse();
}

// Aradaki ili çıkarır; uçlar çıkmaz.
export function removeFromChain(chain: readonly number[], plate: number): number[] {
  return chain.filter((item, index) => item !== plate || index === 0 || index === chain.length - 1);
}

// İli toplam uzunluğu en az artıran araya ekler (eşitlikte öndeki); zincirde olan il yeniden eklenmez.
export function addToChain(chain: readonly number[], plate: number): number[] {
  if (chain.includes(plate)) {
    return [...chain];
  }
  const growths = chain
    .slice(1)
    .map((next, index) => centerDistance(chain[index], plate) + centerDistance(plate, next) - centerDistance(chain[index], next));
  const place = growths.indexOf(Math.min(...growths)) + 1;
  return [...chain.slice(0, place), plate, ...chain.slice(place)];
}

interface LinePlace {
  // Noktanın çizgiye kuş uçuşu uzaklığı.
  readonly offKm: number;
  // Çizginin noktaya en yakın yerinin başlangıçtan çizgi boyunca uzaklığı.
  readonly alongKm: number;
}

// Noktanın kırık çizgiye göre yeri. Her parça kendi orta enleminde düzleme açılır; en yakın parça seçilir.
export function locateOnLine(line: readonly Coordinates[], point: Coordinates): LinePlace {
  let best: LinePlace = { offKm: Infinity, alongKm: 0 };
  let passedKm = 0;
  for (const [index, end] of line.slice(1).entries()) {
    const start = line[index];
    const kmPerLon = KM_PER_DEGREE * Math.cos((((start.lat + end.lat) / 2) * Math.PI) / 180);
    const [endX, endY] = [(end.lon - start.lon) * kmPerLon, (end.lat - start.lat) * KM_PER_DEGREE];
    const [x, y] = [(point.lon - start.lon) * kmPerLon, (point.lat - start.lat) * KM_PER_DEGREE];
    // İzdüşümün parça içindeki payı; parçanın dışına düşerse uç.
    const share = Math.min(1, Math.max(0, (x * endX + y * endY) / (endX ** 2 + endY ** 2)));
    const offKm = Math.hypot(x - share * endX, y - share * endY);
    const lengthKm = distanceKm(start, end);
    if (offKm < best.offKm) {
      best = { offKm, alongKm: passedKm + share * lengthKm };
    }
    passedKm += lengthKm;
  }
  return best;
}

export interface CorridorItem extends LinePlace {
  readonly entry: NearbyRecord;
}

// Güzergâha en çok nearKm uzaktaki konumlu yerler ve mekânlar; adaylar Yakınımda'nınkidir.
export function corridorRecords(chain: readonly number[], nearKm: number, source: AtlasSource, options?: PositionOptions): CorridorItem[] {
  const line = chain.map(centerOf);
  return locatedEntries(source, options)
    .map((located) => ({ entry: located.entry, ...locateOnLine(line, located) }))
    .filter(({ offKm }) => offKm <= nearKm);
}

export interface CorridorGroup {
  readonly plate: number;
  readonly items: readonly CorridorItem[];
}

// Yol sırası: kayıtlar güzergâhtaki yerine (eşitlikte ada) göre, iller ilk kaydının yerine göre.
export function groupByProvince(items: readonly CorridorItem[]): CorridorGroup[] {
  const sorted = [...items].sort((a, b) => a.alongKm - b.alongKm || compareTr(a.entry.record.name, b.entry.record.name));
  const plates = [...new Set(sorted.map(({ entry }) => entry.plate))];
  return plates.map((plate) => ({ plate, items: sorted.filter(({ entry }) => entry.plate === plate) }));
}
