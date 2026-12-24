// Uydurma örnek defter: hiçbir gerçek geziyi göstermez, yalnızca testler kullanır. Gerçek atlasın kimlikleriyle kurulur:
// satırlar sırayla işlenir, her satır ilin dosyasındaki sırayla daha önce alınmamış ilk kayıtları alır ve her kayda o
// tarihle tek ziyaret yazar. Puan yoktur. Atlas içeriği değişince beklenen sayılar ve adlar yalnızca burada güncellenir.
import { atlasByPlate } from '../../data/atlas/index.ts';
import type { PlaceKind } from '../../data/atlas/types';
import { strings } from '../../strings';
import type { RecordType } from '../route';
import { EMPTY_JOURNAL, type Journal, type JournalRecord, type Visit } from './model';

// Plaka, tarih (undefined: bilinmiyor), yer, lezzet ve mekân sayısı.
const ROWS: readonly [plate: number, date: string | undefined, places: number, foods: number, venues: number][] = [
  [23, undefined, 6, 5, 1],
  [44, undefined, 2, 2, 0],
  [23, '2025-05-03', 1, 1, 1],
  [62, '2025-07-19', 3, 1, 0],
  [12, '2025-07-20', 2, 1, 0],
  [21, '2025-10-28', 5, 2, 0],
  [21, '2025-10-29', 1, 2, 0],
  [47, '2025-10-30', 4, 2, 0],
  [63, '2025-10-31', 3, 2, 0],
  [23, '2025-12-23', 1, 1, 0],
  [58, '2026-04-22', 3, 2, 0],
  [38, '2026-04-23', 5, 3, 0],
  [50, '2026-04-24', 6, 3, 0],
  [6, '2026-04-26', 3, 1, 0],
  [61, '2026-07-12', 4, 3, 0],
  [53, '2026-07-14', 5, 3, 0],
  [8, '2026-07-16', 2, 1, 0],
  [44, '2026-09-05', 2, 1, 0],
  [23, '2026-08-14', 1, 2, 1],
  [27, '2026-11-14', 5, 4, 1],
  [27, '2026-11-15', 1, 2, 0],
];

function buildSample(): Journal {
  const entries: Record<string, JournalRecord> = {};
  for (const [plate, date, places, foods, venues] of ROWS) {
    const atlas = atlasByPlate[plate];
    for (const [type, records, wanted] of [
      ['yer', atlas.places, places],
      ['lezzet', atlas.foods, foods],
      ['mekan', atlas.venues, venues],
    ] as const) {
      const free = records.map(({ id }) => `${type}:${id}`).filter((key) => !Object.hasOwn(entries, key));
      if (free.length < wanted) {
        throw new Error(`Örnek defter kurulamadı: ${plate}, ${type}`);
      }
      for (const key of free.slice(0, wanted)) {
        entries[key] = { visits: [date === undefined ? {} : { date }] };
      }
    }
  }
  return { ...EMPTY_JOURNAL, entries };
}

export const SAMPLE_JOURNAL: Journal = buildSample();
export const SAMPLE_TODAY = '2026-12-23';

// Örnek defterde gidilen yerlerin türleri ve atlastaki sayıları: sayıya göre çoktan aza; eşitlikte atlasta az olan, sonra
// ada göre. Yerin türü atlasta düzeltilince beklenti de değişir.
export const SAMPLE_PLACE_KINDS: readonly { readonly kind: PlaceKind; readonly count: number; readonly total: number }[] = (() => {
  const places = Object.values(atlasByPlate).flatMap((file) => file.places);
  const visited = places.filter(({ id }) => Object.hasOwn(SAMPLE_JOURNAL.entries, `yer:${id}`));
  const countOf = (records: typeof places, wanted: PlaceKind) => records.filter(({ kind }) => kind === wanted).length;
  return [...new Set(visited.map(({ kind }) => kind))]
    .map((kind) => ({ kind, count: countOf(visited, kind), total: countOf(places, kind) }))
    .sort((a, b) => b.count - a.count || a.total - b.total || strings.placeKinds[a.kind].localeCompare(strings.placeKinds[b.kind], 'tr'));
})();

// Beklenen damgalar (5 yer, 3 lezzet), tarih sırasıyla; tarihi bilinmeyen başta.
export const SAMPLE_STAMPS: readonly [plate: number, date: string | undefined][] = [
  [23, undefined],
  [21, '2025-10-29'],
  [38, '2026-04-23'],
  [50, '2026-04-24'],
  [53, '2026-07-14'],
  [27, '2026-11-14'],
];

// Beklenen kayıt adları.
export const SAMPLE_NAMES = {
  firstOf2026: 'Divriği Cam Seyir Terası',
  lastOf2026: 'Gaziantep Alinazik (Alenazik)',
  onThisDay: ['Elazığ Sırın Yemeği', 'Meryem Ana Kilisesi'],
} as const;

// Aynı deftere üç gezi: ikisi gidilmiş, biri planlanan (rotası var, ziyareti yok). SAMPLE_JOURNAL gezisiz kalır.
export const SAMPLE_TRIP_IDS = { karadeniz: 'gmja3k2x1', kapadokya: 'gmja3k2x2', nemrut: 'gmja3k2x3' } as const;
export const SAMPLE_TRIP_JOURNAL: Journal = {
  ...SAMPLE_JOURNAL,
  trips: {
    [SAMPLE_TRIP_IDS.karadeniz]: { name: 'Karadeniz 2026', start: '2026-07-12', end: '2026-07-16' },
    [SAMPLE_TRIP_IDS.kapadokya]: { name: 'Kapadokya', start: '2026-04-22', end: '2026-04-26' },
    [SAMPLE_TRIP_IDS.nemrut]: {
      name: 'Nemrut hafta sonu',
      start: '2027-04-10',
      end: '2027-04-11',
      route: { stops: atlasByPlate[2].places.slice(0, 5).map(({ id }) => `yer:${id}`) },
    },
  },
};

// Kısa defter kurucu: kayıt anahtarı → ziyaretleri (eklenme sırasıyla). Metin tarihtir; undefined tarihsiz ziyarettir.
export function journalWith(entries: Readonly<Record<string, readonly (string | undefined | Visit)[]>>, root: Partial<Journal> = {}): Journal {
  const records = Object.entries(entries).map(([key, visits]) => [
    key,
    { visits: visits.map((visit): Visit => (typeof visit === 'string' ? { date: visit } : (visit ?? {}))) },
  ]);
  return { ...EMPTY_JOURNAL, ...root, entries: Object.fromEntries(records) };
}

// İlin dosyasındaki kayıtların anahtarları, dosya sırasıyla.
export function recordKeys(plate: number, type: RecordType): string[] {
  const { places, foods, venues } = atlasByPlate[plate];
  return { yer: places, lezzet: foods, mekan: venues }[type].map(({ id }) => `${type}:${id}`);
}

// İlin ilk kayıtları, verilen tarihlerle birer kez gidilmiş.
export function visitsOf(plate: number, type: RecordType, dates: readonly (string | undefined)[]): Record<string, (string | undefined)[]> {
  return Object.fromEntries(recordKeys(plate, type).slice(0, dates.length).map((key, index) => [key, [dates[index]]]));
}

// Atlastaki bütün yer, lezzet ve mekânlar, her biri verilen ziyaretlerle.
export function fullJournal(visitsFor: (index: number) => readonly (string | undefined | Visit)[], root: Partial<Journal> = {}): Journal {
  const keys = Object.keys(atlasByPlate).flatMap((plate) =>
    (['yer', 'lezzet', 'mekan'] as const).flatMap((type) => recordKeys(Number(plate), type)),
  );
  return journalWith(Object.fromEntries(keys.map((key, index) => [key, visitsFor(index)])), root);
}

// Aynı defter, kayıtları başka sırada.
export function shuffled(journal: Journal): Journal {
  const entries = Object.entries(journal.entries).map((entry, index) => ({ entry, order: (index * 7919) % 104729 }));
  return { ...journal, entries: Object.fromEntries(entries.sort((a, b) => b.order - a.order).map(({ entry }) => entry)) };
}

export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}
