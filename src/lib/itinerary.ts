// Rotanın hesabı (saf işlevler): durakların kuş uçuşu en kısa sırası, aralarındaki uzaklıklar ve Google Haritalar
// bağlantısının bölümleri. Yol açıktır: dönüş hesaba katılmaz.
import { distanceKm, type Coordinates } from './distance.ts';
import { MAX_STOPS_PER_LINK } from './maps.ts';

export interface RoutePoint extends Coordinates {
  readonly key: string;
}

// Bu kadar durağa kadar bütün sıralar arasından en kısası bulunur; daha uzun rotada yaklaşık kural kullanılır.
export const EXACT_STOPS = 12;

// Yuvarlama hatası iki eşit yoldan birini daha kısa göstermesin (km).
const EPSILON = 1e-9;

// Durakları kısa bir sıraya dizer. origin: başlangıç noktası; null ise ilk durak yerinde kalır. Sonuç yalnızca durak
// kümesine (ve sabit ilk durağa) bağlıdır, veriliş sırasına değil: önce anahtara göre dizilir, eşit uzunlukta anahtarı
// önce gelen seçilir.
export function orderStops<T extends RoutePoint>(stops: readonly T[], origin: Coordinates | null): T[] {
  if (stops.length < 2) {
    return [...stops];
  }
  const fixed = origin === null ? stops.slice(0, 1) : [];
  const from = origin ?? fixed[0];
  const free = stops.slice(fixed.length).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const entry = free.map((stop) => distanceKm(from, stop));
  const between = free.map((a) => free.map((b) => distanceKm(a, b)));
  const order = stops.length <= EXACT_STOPS ? shortestOrder(entry, between) : improvedOrder(entry, between);
  return [...fixed, ...order.map((index) => free[index])];
}

// Kesin hesap: rest[küme][i], i'den çıkıp kümedeki bütün duraklara uğrayan en kısa yolun uzunluğudur.
function shortestOrder(entry: readonly number[], between: readonly (readonly number[])[]): number[] {
  const count = entry.length;
  const all = 2 ** count - 1;
  const rest = Array.from({ length: all + 1 }, () => new Float64Array(count));
  for (let set = 1; set <= all; set += 1) {
    for (let from = 0; from < count; from += 1) {
      let best = Infinity;
      for (let next = 0; next < count; next += 1) {
        if (set & (1 << next)) {
          best = Math.min(best, between[from][next] + rest[set ^ (1 << next)][next]);
        }
      }
      rest[set][from] = best;
    }
  }
  const order: number[] = [];
  let left = all;
  let steps = entry;
  while (left !== 0) {
    const lengths = steps.map((step, next) => (left & (1 << next) ? step + rest[left ^ (1 << next)][next] : Infinity));
    const shortest = Math.min(...lengths);
    const next = lengths.findIndex((length) => length <= shortest + EPSILON);
    order.push(next);
    left ^= 1 << next;
    steps = between[next];
  }
  return order;
}

// Yaklaşık kural: her adımda en yakın durağa gidilir, sonra iki kenarı değiştirmek yolu kısalttıkça aradaki parça ters
// çevrilir.
function improvedOrder(entry: readonly number[], between: readonly (readonly number[])[]): number[] {
  const order: number[] = [];
  let steps = entry;
  while (order.length < entry.length) {
    const open = steps.map((step, next) => (order.includes(next) ? Infinity : step));
    const next = open.indexOf(Math.min(...open));
    order.push(next);
    steps = between[next];
  }
  const step = (from: number, to: number) => (from === -1 ? entry[order[to]] : between[order[from]][order[to]]);
  let improved = true;
  while (improved) {
    improved = false;
    for (let first = 0; first < order.length - 1; first += 1) {
      for (let last = first + 1; last < order.length; last += 1) {
        const isEnd = last === order.length - 1;
        const now = step(first - 1, first) + (isEnd ? 0 : step(last, last + 1));
        const swapped = step(first - 1, last) + (isEnd ? 0 : step(first, last + 1));
        if (swapped < now - EPSILON) {
          order.splice(first, last - first + 1, ...order.slice(first, last + 1).reverse());
          improved = true;
        }
      }
    }
  }
  return order;
}

// Her durağın bir öncekine uzaklığı (km); ilk durakta null.
export function legsOf(stops: readonly Coordinates[]): (number | null)[] {
  return stops.map((stop, index) => (index === 0 ? null : distanceKm(stops[index - 1], stop)));
}

// Duraklar arası uzaklıkların toplamı; bulunulan yerden ilk durağa olan uzaklık sayılmaz.
export function totalKm(stops: readonly Coordinates[]): number {
  return legsOf(stops).reduce((sum: number, leg) => sum + (leg ?? 0), 0);
}

export interface LinkPart<T> {
  // Bölümün ilk ve son durağının numarası (1'den).
  readonly from: number;
  readonly to: number;
  readonly stops: readonly T[];
}

// Bir bağlantının taşıyabildiği kadar durakla sırayla bölümler.
export function linkParts<T>(stops: readonly T[], maxStops = MAX_STOPS_PER_LINK): LinkPart<T>[] {
  return Array.from({ length: Math.ceil(stops.length / maxStops) }, (_, index) => {
    const part = stops.slice(index * maxStops, (index + 1) * maxStops);
    return { from: index * maxStops + 1, to: index * maxStops + part.length, stops: part };
  });
}
