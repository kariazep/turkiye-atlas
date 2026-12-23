// Gezi ve liste işlemleri (saf işlevler): kimlik, gezi, rota, liste ve ziyaretin elle gezi bağı.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index';
import {
  EMPTY_JOURNAL,
  MAX_LISTS,
  MAX_LIST_ITEMS,
  MAX_TRIPS,
  MAX_TRIP_STOPS,
  NO_TRIP,
  createList,
  createTrip,
  deleteList,
  deleteTrip,
  getEntry,
  linkVenueVisit,
  newId,
  parseJournalFile,
  removeVisit,
  serializeJournal,
  setListItem,
  setTripRoute,
  tripByDate,
  updateList,
  updateTrip,
  updateVisit,
  type Journal,
  type ListColor,
  type Trip,
  type TripInput,
  type TripRoute,
  type Visit,
} from './model';

const TODAY = '2026-12-23';
const [A, B, C] = ['gmja3k2x1', 'gmja3k2x2', 'gmja3k2x3'];
const [L, M] = ['lmja3k9z0', 'lmja3k9z1'];

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value;
}

// Dondurulmuş defter: girdiyi değiştiren işlev hata fırlatır.
const journalOf = (parts: Omit<Journal, 'schemaVersion' | 'entries'> & { entries?: Journal['entries'] }): Journal =>
  deepFreeze({ schemaVersion: 4, entries: {}, ...parts });

// İşlem sonucu her zaman katı okuyucudan geçer; geçmese saklama katmanı sonraki bütün kayıtları reddederdi.
function valid(journal: Journal): Journal {
  expect(parseJournalFile(serializeJournal(journal)).journal).toStrictEqual(journal);
  return journal;
}

const july: Trip = { name: 'Karadeniz', start: '2026-07-12', end: '2026-07-16' };

describe('kimlik', () => {
  it('ön ek ile anın 36’lık yazımıdır; aynı milisaniyede ikinci kez istenince farklıdır', () => {
    const now = Date.UTC(2026, 11, 23, 14, 0);
    const first = newId(EMPTY_JOURNAL, 'g', now);
    expect(first).toBe(`g${now.toString(36)}`);
    const one = createTrip(EMPTY_JOURNAL, first, { name: 'A' });
    const second = newId(one, 'g', now);
    expect(second).toBe(`g${(now + 1).toString(36)}`);
    expect(Object.keys(valid(createTrip(one, second, { name: 'B' })).trips ?? {})).toEqual([first, second]);
    expect(newId(one, 'l', now)).toBe(`l${now.toString(36)}`);
  });

  it('kendi yerinin kimliği yer ve mekân anahtarlarının ikisinde de aranır', () => {
    const now = Date.UTC(2026, 11, 23);
    const id = `k${now.toString(36)}`;
    for (const type of ['yer', 'mekan']) {
      expect(newId(journalOf({ own: { [`${type}:${id}`]: { name: 'A', province: 1 } } }), 'k', now)).toBe(`k${(now + 1).toString(36)}`);
    }
  });

  it('saat bozuk olsa da okuyucunun kalıbına uyar', () => {
    for (const now of [0, -5, 1000, Date.UTC(2000, 0, 1), Date.UTC(2100, 11, 31), Date.UTC(2026, 0, 1) + 0.5]) {
      expect(Object.keys(valid(createTrip(EMPTY_JOURNAL, newId(EMPTY_JOURNAL, 'g', now), { name: 'A' })).trips ?? {}), String(now)).toHaveLength(1);
      expect(Object.keys(valid(createList(EMPTY_JOURNAL, newId(EMPTY_JOURNAL, 'l', now), { name: 'A', color: 'navy' })).lists ?? {})).toHaveLength(1);
      expect(newId(EMPTY_JOURNAL, 'k', now)).toMatch(/^k[0-9a-z]{6,12}$/);
    }
  });

  it('hiçbir atlas kimliği üretilen kimliklerin kalıbına uymaz', () => {
    const atlas = Object.values(atlasByPlate);
    expect(atlas).toHaveLength(81);
    const ids = atlas.flatMap(({ places, foods, venues, buys = [] }) => [...places, ...foods, ...venues, ...buys].map(({ id }) => id));
    expect(ids.length).toBeGreaterThan(2000);
    expect(ids.filter((id) => /^[glk][0-9a-z]{6,12}$/.test(id))).toEqual([]);
  });
});

describe('gezi', () => {
  it('ad, tarihler, not ve duraklarla tek değişiklikte açılır; yalnızca adla da açılır', () => {
    const input: TripInput = { ...july, name: '  Karadeniz 2026 ', note: 'Yağmurluk al.\n', route: { stops: ['yer:a', 'mekan:b'], start: 'first', manual: true } };
    expect(valid(createTrip(EMPTY_JOURNAL, A, input)).trips).toStrictEqual({
      [A]: { ...july, name: 'Karadeniz 2026', note: 'Yağmurluk al.', route: { stops: ['yer:a', 'mekan:b'], start: 'first', manual: true } },
    });
    const bare = createTrip(EMPTY_JOURNAL, A, { name: 'A', start: undefined, end: undefined, note: ' ', route: { stops: [] } });
    expect(valid(bare).trips).toStrictEqual({ [A]: { name: 'A' } });
  });

  it('uzun ad ve not sınırda kesilir', () => {
    const trip = valid(createTrip(EMPTY_JOURNAL, A, { name: 'a'.repeat(70), note: 'n'.repeat(600) })).trips?.[A];
    expect([trip?.name.length, trip?.note?.length]).toEqual([60, 500]);
  });

  const bad: [string, TripInput][] = [
    ['ad boş', { name: '  ' }],
    ['yalnızca başlangıç', { name: 'A', start: '2026-07-12' }],
    ['yalnızca bitiş', { name: 'A', end: '2026-07-12' }],
    ['boş tarih', { name: 'A', start: '', end: '' }],
    ['bitiş önce', { name: 'A', start: '2026-07-12', end: '2026-07-11' }],
    ['367 gün', { name: 'A', start: '2026-01-01', end: '2027-01-02' }],
  ];
  const badRoutes: [string, TripRoute][] = [
    ['31 durak', { stops: Array.from({ length: MAX_TRIP_STOPS + 1 }, (_, index) => `yer:${index}`) }],
    ['yinelenen durak', { stops: ['yer:a', 'yer:a'] }],
    ['lezzet durağı', { stops: ['lezzet:a'] }],
  ];

  it('geçersiz girdi, dolu ya da bozuk kimlik ve 200 gezi sınırı: defter aynen döner', () => {
    const journal = journalOf({ trips: { [A]: july } });
    for (const [name, input] of [...bad, ...badRoutes.map(([name, route]): [string, TripInput] => [name, { name: 'A', route }])]) {
      expect(createTrip(journal, B, input), name).toBe(journal);
    }
    for (const id of [A, 'constructor', L, 'g1', '']) {
      expect(createTrip(journal, id, { name: 'A' }), id).toBe(journal);
    }
    const trips = Object.fromEntries(Array.from({ length: MAX_TRIPS }, (_, index) => [`g${String(index).padStart(6, '0')}`, { name: 'A' }]));
    const full = journalOf({ trips });
    expect(createTrip(full, B, { name: 'A' })).toBe(full);
  });

  it('güncelleme adı, tarihleri ve notu tümüyle yazar; rota ve ziyaretlerin bağı durur', () => {
    const route: TripRoute = { stops: ['yer:a'], manual: true };
    const journal = journalOf({
      trips: { [A]: { ...july, note: 'n', route }, [B]: { name: 'B' } },
      entries: { 'yer:a': { visits: [{ date: '2026-07-13', trip: A }, { trip: A }, { date: '2026-07-13', trip: NO_TRIP }] } },
    });
    const next = valid(updateTrip(journal, A, { name: 'Yeni' }));
    expect(next.trips).toStrictEqual({ [A]: { name: 'Yeni', route }, [B]: { name: 'B' } });
    expect(next.entries).toBe(journal.entries);
    expect(updateTrip(journal, A, { ...july, note: 'n ' })).toBe(journal);
    expect(updateTrip(journal, C, { name: 'Yeni' })).toBe(journal);
    expect(updateTrip(journal, 'constructor', { name: 'Yeni' })).toBe(journal);
    for (const [name, input] of bad) {
      expect(updateTrip(journal, A, input), name).toBe(journal);
    }
  });

  it('rota yazılır, değişir, null ya da son durağı çıkmış rotayla silinir; gezinin öteki alanları durur', () => {
    const journal = journalOf({ trips: { [A]: { ...july, note: 'n' } } });
    const routed = valid(setTripRoute(journal, A, { stops: ['yer:a', 'mekan:b'], start: 'first' }));
    expect(routed.trips?.[A]).toStrictEqual({ ...july, note: 'n', route: { stops: ['yer:a', 'mekan:b'], start: 'first' } });
    for (const none of [null, { stops: [] }, { stops: [], start: 'first' as const, manual: true as const }]) {
      expect(valid(setTripRoute(routed, A, none)).trips).toStrictEqual({ [A]: { ...july, note: 'n' } });
    }
    expect(setTripRoute(journal, A, null)).toBe(journal);
    expect(setTripRoute(routed, A, { stops: ['yer:a', 'mekan:b'], start: 'first' })).toBe(routed);
    expect(setTripRoute(routed, B, { stops: ['yer:a'] })).toBe(routed);
    for (const [name, route] of badRoutes) {
      expect(setTripRoute(routed, A, route), name).toBe(routed);
    }
  });

  it('silme geziyi ve onu gösteren bağları siler; ziyaret, puan, not, "none" işaretleri ve öteki geziler durur', () => {
    const journal = journalOf({
      trips: { [A]: { ...july, route: { stops: ['yer:a'] } }, [B]: { name: 'B' } },
      entries: {
        'lezzet:x': { again: true, visits: [{ date: '2026-07-13', rating: 5, with: 'Ailemle', where: { text: 'Evde' }, note: 'n', trip: A }, { trip: B }] },
        'yer:a': { visits: [{ trip: A }, { date: '2026-07-13', trip: NO_TRIP }] },
        'yer:b': { visits: [{ date: '2026-07-14' }] },
        'yer:c': { wish: '2026-01-01' },
      },
    });
    const next = valid(deleteTrip(journal, A));
    expect(next.trips).toStrictEqual({ [B]: { name: 'B' } });
    expect(next.entries).toStrictEqual({
      'lezzet:x': { again: true, visits: [{ date: '2026-07-13', rating: 5, with: 'Ailemle', where: { text: 'Evde' }, note: 'n' }, { trip: B }] },
      'yer:a': { visits: [{}, { date: '2026-07-13', trip: NO_TRIP }] },
      'yer:b': { visits: [{ date: '2026-07-14' }] },
      'yer:c': { wish: '2026-01-01' },
    });
    // Bağı olmayan kayıt aynı nesnedir.
    expect(next.entries['yer:b']).toBe(journal.entries['yer:b']);
    expect(deleteTrip(journal, C)).toBe(journal);
    // Son gezi: alan kalmaz.
    expect(Object.hasOwn(valid(deleteTrip(next, B)), 'trips')).toBe(false);
  });
});

describe('tarihe göre gelen gezi', () => {
  const find = (trips: Journal['trips'], date: string) => tripByDate(journalOf({ trips }), date);

  it('iki uç dahildir; aralık dışında ve gezi yokken undefined', () => {
    expect(['2026-07-11', '2026-07-12', '2026-07-14', '2026-07-16', '2026-07-17'].map((date) => find({ [A]: july }, date))).toEqual([
      undefined,
      A,
      A,
      A,
      undefined,
    ]);
    expect(tripByDate(EMPTY_JOURNAL, '2026-07-12')).toBeUndefined();
    expect(find({ [A]: { name: 'tarihsiz' } }, '2026-07-12')).toBeUndefined();
  });

  it('çakışmada en geç başlayan; eşitse en erken biten; o da eşitse kimliği küçük olan, dosya sırasından bağımsız', () => {
    const later = { name: 'B', start: '2026-07-13', end: '2026-07-20' };
    const shorter = { name: 'C', start: '2026-07-13', end: '2026-07-15' };
    expect([find({ [A]: later, [B]: july }, '2026-07-14'), find({ [B]: july, [A]: later }, '2026-07-14')]).toEqual([A, A]);
    expect([find({ [A]: later, [B]: shorter }, '2026-07-14'), find({ [B]: shorter, [A]: later }, '2026-07-14')]).toEqual([B, B]);
    expect([find({ [A]: july, [B]: july }, '2026-07-14'), find({ [B]: july, [A]: july }, '2026-07-14')]).toEqual([A, A]);
  });
});

describe('ziyaretin elle bağı', () => {
  const journal = journalOf({
    trips: { [A]: july, [B]: { name: 'Eski' } },
    entries: { 'yer:a': { visits: [{ date: '2026-07-13', rating: 4 }, { date: '2026-01-01' }, {}] } },
  });
  const patch = (from: Journal, index: number, change: Parameters<typeof updateVisit>[4]) => updateVisit(from, 'yer', 'a', index, change, TODAY);
  const visitAt = (from: Journal, index: number) => getEntry(from, 'yer', 'a')?.visits?.[index];

  it('gezi, "none" ve null; öteki alanlar durur', () => {
    const tied = valid(patch(journal, 0, { trip: B }));
    expect(visitAt(tied, 0)).toStrictEqual({ date: '2026-07-13', rating: 4, trip: B });
    expect(visitAt(valid(patch(tied, 0, { trip: NO_TRIP })), 0)).toStrictEqual({ date: '2026-07-13', rating: 4, trip: 'none' });
    expect(visitAt(valid(patch(tied, 0, { trip: null })), 0)).toStrictEqual({ date: '2026-07-13', rating: 4 });
    expect(patch(tied, 0, { trip: B })).toBe(tied);
    expect(patch(journal, 0, { trip: null })).toBe(journal);
    // Aralığın dışındaki ve tarihsiz ziyaret de bağlanır.
    expect(visitAt(patch(journal, 1, { trip: A }), 1)).toStrictEqual({ date: '2026-01-01', trip: A });
    expect(visitAt(patch(journal, 2, { trip: A }), 2)).toStrictEqual({ trip: A });
  });

  it('seçilen gezi tarihe göre de geliyorsa alan yazılmaz, varsa silinir; aynı değişikliğin tarihi sayılır', () => {
    expect(patch(journal, 0, { trip: A })).toBe(journal);
    const out = patch(journal, 0, { trip: NO_TRIP });
    expect(visitAt(patch(out, 0, { trip: A }), 0)).toStrictEqual({ date: '2026-07-13', rating: 4 });
    expect(visitAt(patch(journal, 1, { date: '2026-07-14', trip: A }), 1)).toStrictEqual({ date: '2026-07-14' });
    expect(visitAt(patch(journal, 0, { date: null, trip: A }), 0)).toStrictEqual({ rating: 4, trip: A });
  });

  it('olmayan gezi bütün değişikliği düşürür', () => {
    for (const trip of [C, '', 'constructor', L]) {
      expect(patch(journal, 0, { trip, rating: 5 }), trip).toBe(journal);
    }
  });

  it('tarih değişikliği ve gezinin düzenlenmesi bağa dokunmaz, bağ tarihe göre gelen geziye dönüşse bile', () => {
    const tied = patch(journal, 1, { trip: A });
    expect(visitAt(patch(tied, 1, { date: '2026-07-14' }), 1)).toStrictEqual({ date: '2026-07-14', trip: A });
    expect(visitAt(patch(tied, 1, { date: null }), 1)).toStrictEqual({ trip: A });
    expect(updateTrip(tied, A, { name: 'Kış', start: '2026-01-01', end: '2026-01-03' }).entries).toBe(tied.entries);
    // Silinmiş geziyi gösteren bağ da öteki alanlar değişirken korunur.
    const dangling = journalOf({ entries: { 'yer:a': { visits: [{ trip: C }] } } });
    expect(visitAt(valid(patch(dangling, 0, { rating: 5 })), 0)).toStrictEqual({ rating: 5, trip: C });
  });

  it('mekâna eklenen ziyaret lezzetin bağını taşır: gezi, "none" ya da hiçbiri; silinmiş gezi taşınmaz', () => {
    const cases: [trip: string | undefined, expected: Visit][] = [
      [B, { date: '2026-07-13', trip: B }],
      [NO_TRIP, { date: '2026-07-13', trip: 'none' }],
      [undefined, { date: '2026-07-13' }],
      [C, { date: '2026-07-13' }],
    ];
    for (const [trip, expected] of cases) {
      expect(getEntry(valid(linkVenueVisit(journal, 'm', '2026-07-13', trip)), 'mekan', 'm'), String(trip)).toStrictEqual({ visits: [expected] });
    }
    expect(getEntry(linkVenueVisit(journal, 'm', undefined, B), 'mekan', 'm')).toStrictEqual({ visits: [{ trip: B }] });
    // Mekânın o günkü ziyareti zaten varsa bağı değişmez.
    const visited = linkVenueVisit(journal, 'm', '2026-07-13');
    expect(linkVenueVisit(visited, 'm', '2026-07-13', B)).toBe(visited);
  });
});

describe('liste', () => {
  it('ad ve renkle, istenirse ilk öğeleriyle açılır; ad kırpılır ve sınırda kesilir', () => {
    expect(valid(createList(EMPTY_JOURNAL, L, { name: ' Çocuklarla ', color: 'teal' })).lists).toStrictEqual({ [L]: { name: 'Çocuklarla', color: 'teal' } });
    const items = ['yer:a', 'lezzet:b', 'mekan:c'];
    expect(valid(createList(EMPTY_JOURNAL, L, { name: 'a'.repeat(50), color: 'navy', items })).lists).toStrictEqual({
      [L]: { name: 'a'.repeat(40), color: 'navy', items },
    });
    expect(valid(createList(EMPTY_JOURNAL, L, { name: 'A', color: 'navy', items: [] })).lists).toStrictEqual({ [L]: { name: 'A', color: 'navy' } });
  });

  it('geçersiz girdi, dolu ya da bozuk kimlik ve 50 liste sınırı: defter aynen döner', () => {
    const journal = journalOf({ lists: { [L]: { name: 'A', color: 'navy' } } });
    const tooMany = Array.from({ length: MAX_LIST_ITEMS + 1 }, (_, index) => `yer:${index}`);
    for (const input of [{ name: ' ' }, { color: 'red' as ListColor }, { items: ['alinir:a'] }, { items: ['yer:a', 'yer:a'] }, { items: tooMany }]) {
      expect(createList(journal, M, { name: 'B', color: 'navy', ...input }), JSON.stringify(input).slice(0, 40)).toBe(journal);
    }
    for (const id of [L, A, 'constructor', 'l1']) {
      expect(createList(journal, id, { name: 'B', color: 'navy' }), id).toBe(journal);
    }
    const lists = Object.fromEntries(Array.from({ length: MAX_LISTS }, (_, index) => [`l${String(index).padStart(6, '0')}`, { name: 'A', color: 'navy' as const }]));
    const full = journalOf({ lists });
    expect(createList(full, M, { name: 'B', color: 'navy' })).toBe(full);
  });

  it('güncelleme adı ve rengi yazar, öğeler durur', () => {
    const journal = journalOf({ lists: { [L]: { name: 'A', color: 'navy', items: ['yer:a'] }, [M]: { name: 'B', color: 'pine' } } });
    expect(valid(updateList(journal, L, { name: 'Yeni', color: 'brown' })).lists).toStrictEqual({
      [L]: { name: 'Yeni', color: 'brown', items: ['yer:a'] },
      [M]: { name: 'B', color: 'pine' },
    });
    expect(updateList(journal, L, { name: 'A ', color: 'navy' })).toBe(journal);
    expect(updateList(journal, L, { name: '', color: 'navy' })).toBe(journal);
    expect(updateList(journal, L, { name: 'A', color: 'red' as ListColor })).toBe(journal);
    expect(updateList(journal, 'lyok00000', { name: 'Yeni', color: 'navy' })).toBe(journal);
  });

  it('öğe sona eklenir, çıkarılınca ötekilerin sırası durur, son öğe çıkınca alan kalmaz; kayıtlara dokunmaz', () => {
    const journal = journalOf({ lists: { [L]: { name: 'A', color: 'navy' } }, entries: { 'yer:a': { wish: '2026-01-01' } } });
    const three = ['yer:a', 'lezzet:b', 'mekan:c'].reduce((from, key) => valid(setListItem(from, L, key, true)), journal);
    expect(three.lists?.[L].items).toEqual(['yer:a', 'lezzet:b', 'mekan:c']);
    expect(three.entries).toBe(journal.entries);
    const two = valid(setListItem(three, L, 'lezzet:b', false));
    expect(two.lists?.[L].items).toEqual(['yer:a', 'mekan:c']);
    const none = valid(setListItem(valid(setListItem(two, L, 'yer:a', false)), L, 'mekan:c', false));
    expect(none.lists).toStrictEqual({ [L]: { name: 'A', color: 'navy' } });
    expect(setListItem(three, L, 'yer:a', true)).toBe(three);
    expect(setListItem(two, L, 'lezzet:b', false)).toBe(two);
    expect(setListItem(three, M, 'yer:z', true)).toBe(three);
    for (const key of ['alinir:a', 'yer:', 'x', '']) {
      expect(setListItem(three, L, key, true), key).toBe(three);
    }
  });

  it('dolu listeye eklenmez ama ondan çıkarılır', () => {
    const items = Array.from({ length: MAX_LIST_ITEMS }, (_, index) => `yer:${index}`);
    const journal = journalOf({ lists: { [L]: { name: 'A', color: 'navy', items } } });
    expect(setListItem(journal, L, 'yer:yeni', true)).toBe(journal);
    expect(setListItem(journal, L, 'yer:0', false).lists?.[L].items).toHaveLength(MAX_LIST_ITEMS - 1);
  });

  it('silme listeyi ve onun sıralamasını siler; öteki listeler, sıralamalar ve kayıtlar durur', () => {
    const journal = journalOf({
      lists: { [L]: { name: 'A', color: 'navy', items: ['yer:a'] }, [M]: { name: 'B', color: 'pine' } },
      rankings: { [`liste:${L}`]: ['yer:a'], 'yer:kale': ['yer:a'] },
      entries: { 'yer:a': { visits: [{}] } },
    });
    const next = valid(deleteList(journal, L));
    expect(next).toStrictEqual({ schemaVersion: 4, lists: { [M]: { name: 'B', color: 'pine' } }, rankings: { 'yer:kale': ['yer:a'] }, entries: journal.entries });
    expect(next.entries).toBe(journal.entries);
    expect(deleteList(next, M).rankings).toBe(next.rankings);
    expect(deleteList(next, L)).toBe(next);
    // Son liste ve son sıralama: iki alan da kalmaz.
    const last = journalOf({ lists: { [L]: { name: 'A', color: 'navy' } }, rankings: { [`liste:${L}`]: ['yer:a'] } });
    expect(valid(deleteList(last, L))).toStrictEqual({ ...EMPTY_JOURNAL });
  });
});

describe('rastgele işlem dizisi', () => {
  it('her adımın sonucu katı okuyucudan geçer ve hiçbir ziyaret kaybolmaz', () => {
    let seed = 16;
    const int = (limit: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % limit;
    };
    const pick = <T,>(items: readonly T[]): T => items[int(items.length)];
    const day = () => `2026-07-${String(10 + int(15))}`;
    let journal = journalOf({ entries: { 'yer:a': { visits: [{ date: '2026-07-13', rating: 4 }, {}, { date: '2026-07-20' }] }, 'lezzet:b': { visits: [{ note: 'n' }] } } });
    const stripped = (from: Journal) => JSON.stringify(from.entries, (key, value) => (key === 'trip' ? undefined : value));
    const before = stripped(journal);
    const tripIds = [A, B, C];
    const listIds = [L, M];
    const steps: ((from: Journal) => Journal)[] = [
      (from) => createTrip(from, pick(tripIds), { name: 'A', ...pick([{}, { start: day(), end: day() }]), route: pick([undefined, { stops: ['yer:a'] }]) }),
      (from) => updateTrip(from, pick(tripIds), { name: pick(['A', 'B']), start: '2026-07-10', end: day() }),
      (from) => setTripRoute(from, pick(tripIds), pick([null, { stops: ['yer:a', 'mekan:b'] }])),
      (from) => deleteTrip(from, pick(tripIds)),
      (from) => updateVisit(from, 'yer', 'a', int(3), { trip: pick([null, NO_TRIP, ...tripIds]) }, TODAY),
      (from) => updateVisit(from, 'lezzet', 'b', 0, { trip: pick([null, NO_TRIP, ...tripIds]) }, TODAY),
      (from) => createList(from, pick(listIds), { name: 'A', color: 'navy', items: pick([undefined, ['yer:a']]) }),
      (from) => setListItem(from, pick(listIds), pick(['yer:a', 'lezzet:b']), pick([true, false])),
      (from) => deleteList(from, pick(listIds)),
    ];
    let changed = 0;
    for (let round = 0; round < 2000; round += 1) {
      const next = pick(steps)(journal);
      if (next !== journal) {
        changed += 1;
        const text = serializeJournal(next);
        if (serializeJournal(parseJournalFile(text).journal) !== text || stripped(next) !== before) {
          expect.fail(`Adım ${round}: ${text}`);
        }
        journal = next;
      }
    }
    expect(changed).toBeGreaterThan(500);
  });

  it('son ziyareti silinen kayıt gezi bağıyla birlikte gider', () => {
    const journal = journalOf({ trips: { [A]: july }, entries: { 'yer:a': { visits: [{ trip: A }] } } });
    expect(valid(removeVisit(journal, 'yer', 'a', 0))).toStrictEqual({ schemaVersion: 4, trips: { [A]: july }, entries: {} });
  });
});
