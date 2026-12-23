// Gezi hesabı testleri için rastgele defterler: birkaç kayıtta çok ziyaret, çakışan geziler, elle bağlar, tarihsiz ve
// ileri tarihli ziyaretler, silinmiş gezi bağı, atlastan düşmüş ve “Ne alınır” kayıtları.
import { atlasByPlate } from '../../data/atlas/index.ts';
import { dateOfDay, dayNumber } from './dates';
import { NO_TRIP, RATINGS, type Journal, type Trip, type Visit } from './model';
import { journalWith, recordKeys } from './sampleJournal.testHelper';

export const UNKNOWN_TRIP = 'gsilinmis1';

// Tohumlu rastgele sayı üreteci (mulberry32): her çalıştırmada aynı defterler.
export function randomOf(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KEYS = [6, 23, 61].flatMap((plate) => (['yer', 'lezzet', 'mekan'] as const).flatMap((type) => recordKeys(plate, type).slice(0, 2)));
const UNCOUNTED = [`alinir:${atlasByPlate[23].buys?.[0].id ?? ''}`, 'yer:23-kaldirilan-yer'];
// Yıl sınırını ve 29 Şubat 2028'i içine alan dar pencereler: günler sık çakışır.
const WINDOWS = ['2027-12-20', '2028-02-20', '2026-07-01'].map(dayNumber);

export function randomRange(random: () => number): { start: string; end: string } {
  const first = WINDOWS[Math.floor(random() * WINDOWS.length)] + Math.floor(random() * 16);
  return { start: dateOfDay(first), end: dateOfDay(first + Math.floor(random() * 8)) };
}

export function randomTripJournal(random: () => number): Journal {
  const int = (limit: number) => Math.floor(random() * limit);
  const pick = <T,>(items: readonly T[]): T => items[int(items.length)];
  // Bugün oluşturulan kimliklerden küçük: gerçekte de eski gezilerin kimliği küçüktür.
  const ids = Array.from({ length: int(6) }, (_, index) => `gaaaa0${(index * 5) % 7}`);
  const trips = ids.map((id): [string, Trip] => [id, { name: pick(['A', 'B', 'C']), ...(random() < 0.8 && randomRange(random)) }]);
  const visit = (): Visit => ({
    ...(random() < 0.85 && { date: dateOfDay(pick(WINDOWS) + int(20)) }),
    ...(random() < 0.5 && { rating: pick(RATINGS) }),
    ...(random() < 0.35 && { trip: pick([...ids, NO_TRIP, UNKNOWN_TRIP]) }),
  });
  const keys = [...KEYS, ...UNCOUNTED].filter(() => random() < 0.6);
  return journalWith(
    Object.fromEntries(keys.map((key) => [key, Array.from({ length: 1 + int(4) }, visit)])),
    ids.length > 0 ? { trips: Object.fromEntries(trips) } : {},
  );
}

export const isCounted = (key: string): boolean => !UNCOUNTED.includes(key);

// Kuralın yavaş ve ayrı yazılmış hâli: aday geziler ikişer ikişer karşılaştırılır.
export function slowTripOf({ trips = {} }: Pick<Journal, 'trips'>, { date, trip }: Visit): string | undefined {
  if (trip === NO_TRIP) {
    return undefined;
  }
  if (trip !== undefined && trip in trips) {
    return trip;
  }
  const covering = Object.keys(trips).filter((id) => {
    const { start = '', end = '' } = trips[id];
    return date !== undefined && start !== '' && date >= start && date <= end;
  });
  const beats = (a: string, b: string) => {
    const [x, y] = [trips[a], trips[b]];
    const [xs, ys, xe, ye] = [x.start ?? '', y.start ?? '', x.end ?? '', y.end ?? ''];
    if (xs !== ys) {
      return xs > ys;
    }
    return xe !== ye ? xe < ye : a < b;
  };
  return covering.find((id) => covering.every((other) => other === id || beats(id, other)));
}
