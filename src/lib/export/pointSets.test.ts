// Harita noktalarının kümeleri ve kovaları: hangi kayıt hangi kümede, dosyaya giren ve girmeyenler, özet cümleleri.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { atlasFor } from '../../data/atlas/merged';
import { stopsOf } from '../../data/atlas/stops';
import { visitedRecords, wishEntries } from '../journal/derived';
import { AGAIN_LIST, OWN_PLACES_LIST, listRecords } from '../journal/lists';
import { EMPTY_JOURNAL, NO_TRIP, type Journal, type OwnPlace, type RecordList, type Trip, type Visit } from '../journal/model';
import {
  SAMPLE_JOURNAL,
  SAMPLE_TRIP_IDS,
  SAMPLE_TRIP_JOURNAL,
  deepFreeze,
  journalWith,
  recordKeys,
} from '../journal/sampleJournal.testHelper';
import { randomOf, slowTripOf } from '../journal/tripJournals.testHelper';
import { ITINERARY_SET, VISITED_SET, WISHED_SET, listSetId, tripRouteSetId, tripSetId, yearSetId } from './setIds';
import { SKIP_REASONS, chooseSet, pointSets, pointsSummary, selectPoints, type PointSet } from './pointSets';

const [KALE, CAMI, CAMI_2] = recordKeys(23, 'yer');
const [SUMELA] = recordKeys(61, 'yer');
const [FOOD, FOOD_2] = recordKeys(23, 'lezzet');
const BUY = `alinir:${atlasByPlate[23].buys?.[0].id ?? ''}`;
const DROPPED = 'yer:23-atlastan-dusen';
const OWN = 'yer:kmja3kb12';
const OWN_VENUE = 'mekan:kmja3kb13';
const OWN_UNLOCATED = 'yer:kmja3kb14';
const OWN_PLACES: Readonly<Record<string, OwnPlace>> = {
  [OWN]: { name: 'Dedemin bağı', province: 23, district: 'Palu', lat: 38.12345, lon: 39.54321, note: 'Anahtar komşuda' },
  [OWN_VENUE]: { name: 'Teyzemin fırını', province: 61, lat: 40.1, lon: 39.2 },
  [OWN_UNLOCATED]: { name: 'Yeri belirsiz', province: 23 },
};
// Atlasın konumu yazılmamış, durumu açık bir mekânı.
const UNLOCATED = Object.values(atlasByPlate).flatMap(({ venues }) => venues.filter(({ lat, status }) => lat === null && status === undefined).map(({ id }) => `mekan:${id}`))[0];
const [TRIP, TRIP_2] = ['gmja3k2x1', 'gmja3k2x2'];
const [LIST, LIST_2] = ['lmja3k9z0', 'lmja3k9z1'];

const idsOf = (journal: Journal, stops: readonly string[] = []) => pointSets(journal, stops).map(({ id }) => id);
const setOf = (journal: Journal, id: string, stops: readonly string[] = []): PointSet => {
  const found = pointSets(journal, stops).find((set) => set.id === id);
  if (!found) {
    throw new Error(`Küme yok: ${id}`);
  }
  return found;
};
const select = (journal: Journal, id: string, { stops = [], own = false }: { stops?: readonly string[]; own?: boolean } = {}) =>
  selectPoints(setOf(journal, id, stops), atlasFor(journal), own);
const summary = (...args: Parameters<typeof select>) => pointsSummary(select(...args));
const namesOf = (keys: readonly string[], journal: Journal) => stopsOf(keys, atlasFor(journal)).map(({ name }) => name);

describe('kümeler', () => {
  const full = deepFreeze(
    journalWith(
      { [KALE]: ['2026-07-12'], [CAMI]: ['2025-05-03', undefined], [FOOD]: ['2026-07-13'] },
      {
        trips: {
          [TRIP]: { name: 'Karadeniz 2026', start: '2026-07-12', end: '2026-07-16', route: { stops: [SUMELA, KALE] } },
          [TRIP_2]: { name: 'Bahar', start: '2025-05-01', end: '2025-05-04' },
          gmja3k2x3: { name: 'Planlanan', start: '2027-04-10', end: '2027-04-11', route: { stops: [CAMI] } },
          gmja3k2x4: { name: 'Boş', start: '2024-04-10', end: '2024-04-11' },
        },
        lists: {
          [LIST_2]: { name: 'Kebaplarım', color: 'navy', items: [FOOD] },
          [LIST]: { name: 'Çocuklarla', color: 'teal', items: [CAMI, KALE] },
          lmja3k9z2: { name: 'Boş liste', color: 'teal' },
        },
        own: OWN_PLACES,
      },
    ),
  );
  const journal: Journal = {
    ...full,
    entries: { ...full.entries, [SUMELA]: { wish: '2026-10-01' }, [CAMI_2]: { again: true, visits: [{}] } },
  };

  it('tasarımdaki sıradadır; kaydı olmayan gezi, rota ve liste kümesi yoktur', () => {
    expect(pointSets(journal, [KALE]).map(({ id, name }) => [id, name])).toEqual([
      ['gittiklerim', 'Gittiklerim'],
      ['istediklerim', 'İstediklerim'],
      ['rotam', 'Rotam'],
      ['yil-2026', "2026'da gittiklerim"],
      ['yil-2025', "2025'te gittiklerim"],
      [`gezi-${TRIP}`, 'Karadeniz 2026: gidilenler'],
      [`gezi-${TRIP_2}`, 'Bahar: gidilenler'],
      ['rota-gmja3k2x3', 'Planlanan: rota'],
      [`rota-${TRIP}`, 'Karadeniz 2026: rota'],
      [`liste-${LIST}`, 'Çocuklarla'],
      [`liste-${LIST_2}`, 'Kebaplarım'],
      ['liste-tekrar', 'Tekrar giderim'],
      ['liste-kendi-yerlerin', 'Kendi yerlerin'],
    ]);
  });

  it('kimlikleri girişlerin kullandığı işlevlerinkidir', () => {
    expect([VISITED_SET, WISHED_SET, ITINERARY_SET]).toEqual(['gittiklerim', 'istediklerim', 'rotam']);
    expect([yearSetId(2026), tripSetId(TRIP), tripRouteSetId(TRIP), listSetId(AGAIN_LIST)]).toEqual([
      'yil-2026',
      `gezi-${TRIP}`,
      `rota-${TRIP}`,
      'liste-tekrar',
    ]);
  });

  it('anahtarları defterin, listenin ve rotanın kendi sırasındadır', () => {
    expect(setOf(journal, 'gittiklerim').keys).toEqual([KALE, CAMI, FOOD, CAMI_2]);
    expect(setOf(journal, 'istediklerim').keys).toEqual([SUMELA]);
    expect(setOf(journal, 'rotam', [SUMELA, KALE]).keys).toEqual([SUMELA, KALE]);
    expect(setOf(journal, 'yil-2025').keys).toEqual([CAMI]);
    expect(setOf(journal, `gezi-${TRIP}`).keys).toEqual([KALE, FOOD]);
    expect(setOf(journal, `rota-${TRIP}`).keys).toEqual([SUMELA, KALE]);
    expect(setOf(journal, `liste-${LIST}`).keys).toEqual([CAMI, KALE]);
    expect(setOf(journal, 'liste-tekrar').keys).toEqual([CAMI_2]);
    expect(setOf(journal, 'liste-kendi-yerlerin').keys).toEqual(Object.keys(OWN_PLACES));
  });

  it('yalnızca Rotam ve gezi rotaları rotadır', () => {
    expect(pointSets(journal, [KALE]).filter(({ route }) => route).map(({ id }) => id)).toEqual(['rotam', 'rota-gmja3k2x3', `rota-${TRIP}`]);
  });

  it('dosya adının parçaları: kendi adı, rotada sabit eki, adı boş kalırsa yerine yazılacak', () => {
    const file = (id: string) => setOf(journal, id, [KALE]).file;
    expect(file('gittiklerim')).toEqual({ base: 'Gittiklerim', fallback: 'gittiklerim' });
    expect(file('istediklerim')).toEqual({ base: 'İstediklerim', fallback: 'istediklerim' });
    expect(file('rotam')).toEqual({ base: 'Rotam', fallback: 'rotam' });
    expect(file('yil-2026')).toEqual({ base: '2026', fallback: '2026' });
    expect(file(`gezi-${TRIP}`)).toEqual({ base: 'Karadeniz 2026', fallback: 'gezi' });
    expect(file(`rota-${TRIP}`)).toEqual({ base: 'Karadeniz 2026', suffix: 'rota', fallback: 'gezi' });
    expect(file(`liste-${LIST}`)).toEqual({ base: 'Çocuklarla', fallback: 'liste' });
    expect(file('liste-tekrar')).toEqual({ base: 'Tekrar giderim', fallback: 'liste' });
  });

  it('ziyaretin yılı ve gezisi her ziyaretinden okunur; elle bağ ve “gezi dışında” sözü geçerlidir', () => {
    const visits: Visit[] = [{ date: '2026-07-12', trip: NO_TRIP }, { date: '2024-01-01', trip: TRIP_2 }, {}];
    const linked = journalWith({ [KALE]: visits, [CAMI]: ['2026-07-13', '2026-07-14'] }, { trips: full.trips });
    expect(setOf(linked, `gezi-${TRIP}`).keys).toEqual([CAMI]);
    expect(setOf(linked, `gezi-${TRIP_2}`).keys).toEqual([KALE]);
    expect(setOf(linked, 'yil-2026').keys).toEqual([KALE, CAMI]);
    expect(setOf(linked, 'yil-2024').keys).toEqual([KALE]);
  });

  it('özeti açılmayan yılın kümesi yoktur, kaydı Gittiklerim’dedir', () => {
    expect(idsOf(journalWith({ [KALE]: ['1850-01-01'] }))).toEqual(['gittiklerim']);
  });

  it('“ne alınır” kaydı hiçbir kümede yoktur; tek kaydı o olan küme de yoktur', () => {
    const buys: Journal = {
      ...EMPTY_JOURNAL,
      trips: { [TRIP]: { name: 'Bahar', start: '2026-07-12', end: '2026-07-16' } },
      entries: { [BUY]: { again: true, visits: [{ date: '2026-07-12' }] }, 'alinir:23-istenen': { wish: '2026-01-01' } },
    };
    expect(BUY.length).toBeGreaterThan('alinir:'.length);
    expect(pointSets(buys, [])).toEqual([]);
    const both = { ...buys, entries: { ...buys.entries, [KALE]: { again: true, visits: [{ date: '2026-07-12' }] } } };
    expect(idsOf(both)).toEqual(['gittiklerim', 'yil-2026', `gezi-${TRIP}`, 'liste-tekrar']);
    expect(pointSets(both, []).flatMap(({ keys }) => keys)).toEqual([KALE, KALE, KALE, KALE]);
  });

  it('boş defterde küme yoktur; defter ve rota değişmez', () => {
    expect(pointSets(EMPTY_JOURNAL, [])).toEqual([]);
    const frozen = deepFreeze(structuredClone(journal));
    const stops = Object.freeze([KALE]);
    for (const set of pointSets(frozen, stops)) {
      selectPoints(set, atlasFor(frozen), true);
    }
    expect(frozen).toEqual(journal);
  });
});

describe('adresteki küme', () => {
  const wished: Journal = { ...EMPTY_JOURNAL, entries: { [KALE]: { wish: '2026-10-01' } } };
  const listed: Journal = { ...EMPTY_JOURNAL, lists: { [LIST]: { name: 'Çocuklarla', color: 'teal', items: [KALE] } } };
  const chosen = (journal: Journal, id?: string, stops: readonly string[] = []) => chooseSet(pointSets(journal, stops), id)?.id;

  it('verilmezse listedeki ilk kümedir', () => {
    expect(chosen(SAMPLE_JOURNAL)).toBe('gittiklerim');
    expect(chosen(wished)).toBe('istediklerim');
    expect(chosen(EMPTY_JOURNAL, undefined, [KALE])).toBe('rotam');
    expect(chosen(listed)).toBe(`liste-${LIST}`);
    expect(chosen(EMPTY_JOURNAL)).toBeUndefined();
  });

  it('bilinen küme açılır; hazır listeler de', () => {
    const journal: Journal = { ...journalWith({ [KALE]: ['2026-07-12'] }), own: OWN_PLACES };
    const again = { ...journal, entries: { [KALE]: { ...journal.entries[KALE], again: true } } };
    expect(chosen(again, listSetId(AGAIN_LIST))).toBe('liste-tekrar');
    expect(chosen(again, listSetId(OWN_PLACES_LIST))).toBe('liste-kendi-yerlerin');
    expect(chosen(again, 'yil-2026')).toBe('yil-2026');
  });

  it.each(['', 'yok', 'yil-1999', 'yil-', `gezi-${TRIP}`, `rota-${TRIP}`, 'liste-lsilinmis1', 'liste-constructor', 'rotam', '__proto__'])(
    'silinmiş, bilinmeyen ya da boş kalan küme varsayılanla açılır: %s',
    (id) => {
      expect(chosen(SAMPLE_JOURNAL, id)).toBe('gittiklerim');
    },
  );
});

describe('kovalar', () => {
  it('örnek defterde 69 nokta vardır, 44 lezzet girmez', () => {
    const selection = select(SAMPLE_JOURNAL, 'gittiklerim');
    expect(selection.points).toHaveLength(69);
    expect(selection.skipped).toEqual({ dropped: 0, closed: 0, foods: 44, unlocated: 0, own: 0 });
    expect(pointsSummary(selection)).toBe('69 nokta. Konumu olmayan 44 lezzet girmez.');
    expect(summary(SAMPLE_TRIP_JOURNAL, tripSetId(SAMPLE_TRIP_IDS.karadeniz))).toBe('11 nokta. Konumu olmayan 7 lezzet girmez.');
    expect(summary(SAMPLE_TRIP_JOURNAL, tripRouteSetId(SAMPLE_TRIP_IDS.nemrut))).toBe('5 nokta.');
  });

  const journal: Journal = {
    ...journalWith(Object.fromEntries([KALE, CAMI, FOOD, FOOD_2, DROPPED, UNLOCATED, OWN, OWN_VENUE, OWN_UNLOCATED].map((key) => [key, ['2026-07-12']]))),
    own: OWN_PLACES,
    closed: [CAMI, OWN_VENUE],
  };
  const STOPS = [OWN_VENUE, KALE, DROPPED, CAMI, UNLOCATED, OWN, OWN_UNLOCATED, SUMELA];

  it('her kayıt tek kovadadır; kapandı denen kayıt rota dışındaki kümede yazılır', () => {
    const selection = select(journal, 'gittiklerim');
    expect(selection.points.map(({ name }) => name)).toEqual(namesOf([KALE, CAMI], { ...journal, closed: undefined }));
    expect(selection.skipped).toEqual({ dropped: 1, closed: 0, foods: 2, unlocated: 2, own: 2 });
    expect(pointsSummary(selection)).toBe(
      '2 nokta. Atlastan çıkmış 1 kayıt girmez. Konumu olmayan 2 lezzet girmez. Kesin konumu olmayan 2 kayıt girmez. Kendi eklediğin 2 yer girmez.',
    );
  });

  it('rotada kapandı denen durak girmez ve özet bunu söyler; kapandı denmiş kendi yerin noktası da sayılmaz', () => {
    const selection = select(journal, 'rotam', { stops: STOPS });
    expect(selection.points.map(({ name }) => name)).toEqual(namesOf([KALE, SUMELA], journal));
    expect(selection.skipped).toEqual({ dropped: 1, closed: 2, foods: 0, unlocated: 2, own: 1 });
    expect(selection.ownPoints).toBe(1);
    expect(pointsSummary(selection)).toBe(
      '2 nokta. Atlastan çıkmış 1 kayıt girmez. Kapandı dediğin 2 durak girmez. Kesin konumu olmayan 2 kayıt girmez. Kendi eklediğin 1 yer girmez.',
    );
  });

  it('anahtar açıkken konumlu kendi yerleri de yazılır, kümenin sırası bozulmaz', () => {
    const selection = select(journal, 'rotam', { stops: STOPS, own: true });
    expect(selection.points.map(({ name, own }) => [name, own])).toEqual([
      [namesOf([KALE], journal)[0], false],
      ['Dedemin bağı', true],
      [namesOf([SUMELA], journal)[0], false],
    ]);
    expect(selection.skipped.own).toBe(0);
    expect(selection.ownPoints).toBe(1);
    expect(select(journal, 'gittiklerim', { own: true }).ownPoints).toBe(2);
  });

  it('nokta yalnızca dosyaya yazılacak bilgileri taşır: kendi yerin notu, türü ve anahtarı yoktur', () => {
    const [point] = select(journal, listSetId(OWN_PLACES_LIST), { own: true }).points;
    expect(point).toStrictEqual({ type: 'yer', name: 'Dedemin bağı', plate: 23, district: 'Palu', lat: 38.12345, lon: 39.54321, own: true });
    const [atlasPoint] = select(journal, 'gittiklerim').points;
    expect(Object.keys(atlasPoint).sort()).toEqual(['district', 'lat', 'lon', 'name', 'own', 'plate', 'type']);
  });

  it('kapalı anahtarda kendi yerinin hiçbir bilgisi seçimde yoktur', () => {
    for (const set of pointSets(journal, STOPS)) {
      const text = JSON.stringify(selectPoints(set, atlasFor(journal), false));
      for (const trace of ['Dedemin', 'Teyzemin', 'belirsiz', '38.12345', '39.54321', '40.1,', 'Anahtar']) {
        expect(text, set.id).not.toContain(trace);
      }
    }
  });

  it('nokta yokken ilk cümle bunu söyler, ötekiler durur', () => {
    expect(summary(journalWith({ [FOOD]: [undefined] }), 'gittiklerim')).toBe('Girecek nokta yok. Konumu olmayan 1 lezzet girmez.');
    expect(summary(journalWith({ [DROPPED]: [undefined] }), 'gittiklerim')).toBe('Girecek nokta yok. Atlastan çıkmış 1 kayıt girmez.');
    expect(summary({ ...EMPTY_JOURNAL, own: { [OWN]: OWN_PLACES[OWN] } }, listSetId(OWN_PLACES_LIST))).toBe(
      'Girecek nokta yok. Kendi eklediğin 1 yer girmez.',
    );
    expect(summary({ ...EMPTY_JOURNAL, closed: [KALE] }, 'rotam', { stops: [KALE] })).toBe('Girecek nokta yok. Kapandı dediğin 1 durak girmez.');
  });
});

describe('rastgele defterlerde', () => {
  // Kural burada atlas dosyalarından ve defterin kendi alanlarından, birleşik dizini kullanmadan yeniden yazılır.
  const atlasRecords = new Map<string, boolean>(
    Object.values(atlasByPlate).flatMap(({ places, foods, venues }) => [
      ...places.map((record) => [`yer:${record.id}`, record.lat !== null] as const),
      ...foods.map((record) => [`lezzet:${record.id}`, false] as const),
      ...venues.map((record) => [`mekan:${record.id}`, record.lat !== null] as const),
    ]),
  );
  // Atlasta kapandı yazılı yer ve mekânlar: rotada, defterde kapandı denenle aynı kovadadır.
  const atlasClosed = new Set<string>(
    Object.values(atlasByPlate).flatMap(({ places, venues }) => [
      ...places.filter(({ status }) => status === 'kapandi').map(({ id }) => `yer:${id}`),
      ...venues.filter(({ status }) => status === 'kapandi').map(({ id }) => `mekan:${id}`),
    ]),
  );
  const POOL = [
    ...[23, 61, 2].flatMap((plate) => (['yer', 'lezzet', 'mekan'] as const).flatMap((type) => recordKeys(plate, type).slice(0, 4))),
    ...Object.keys(OWN_PLACES),
    'mekan:kmja3kb15',
    UNLOCATED,
    DROPPED,
    'mekan:61-kapanan',
    'lezzet:23-dusen-lezzet',
    // Silinmiş kendi yeri.
    'yer:ksilinmis1',
    BUY,
  ];
  const isStop = (key: string) => key.startsWith('yer:') || key.startsWith('mekan:');

  function randomJournal(random: () => number): { journal: Journal; stops: string[] } {
    const int = (limit: number) => Math.floor(random() * limit);
    const some = (keys: readonly string[], share: number) =>
      keys
        .filter(() => random() < share)
        .map((key) => ({ key, order: random() }))
        .sort((a, b) => a.order - b.order)
        .map(({ key }) => key);
    const day = () => `202${5 + int(3)}-07-${String(10 + int(10))}`;
    const tripIds = [TRIP, TRIP_2, 'gmja3k2x3'].slice(0, int(4));
    const visit = (): Visit => ({
      ...(random() < 0.8 && { date: day() }),
      ...(random() < 0.3 && { trip: [NO_TRIP, TRIP, TRIP_2, 'gsilinmis1'][int(4)] }),
    });
    const entries = Object.fromEntries(
      some(POOL, 0.6).map((key) => [
        key,
        random() < 0.3
          ? { wish: day() }
          : { ...(random() < 0.4 && { again: random() < 0.7 }), visits: Array.from({ length: 1 + int(3) }, visit) },
      ]),
    );
    const trips = tripIds.map((id): [string, Trip] => {
      const first = 10 + int(6);
      const stops = some(POOL.filter(isStop), 0.4);
      return [
        id,
        {
          name: `Gezi ${id}`,
          ...(random() < 0.8 && { start: `2026-07-${first}`, end: `2026-07-${first + 3}` }),
          ...(stops.length > 0 && { route: { stops } }),
        },
      ];
    });
    const lists = [LIST, LIST_2].slice(0, int(3)).map((id): [string, RecordList] => {
      const items = some(POOL.filter((key) => key !== BUY), 0.4);
      return [id, { name: `Liste ${id}`, color: 'teal', ...(items.length > 0 && { items }) }];
    });
    const own = Object.entries({
      ...OWN_PLACES,
      'mekan:kmja3kb15': { name: 'Dördüncü', province: 2, lat: 37.5, lon: 38.5 },
    }).filter(() => random() < 0.7);
    const closed = some(POOL.filter(isStop), 0.3).sort();
    return {
      journal: {
        ...EMPTY_JOURNAL,
        ...(trips.length > 0 && { trips: Object.fromEntries(trips) }),
        ...(lists.length > 0 && { lists: Object.fromEntries(lists) }),
        ...(own.length > 0 && { own: Object.fromEntries(own) }),
        ...(closed.length > 0 && { closed }),
        entries,
      },
      stops: some(POOL.filter(isStop), 0.3),
    };
  }

  // Kümenin beklenen anahtarları, kimliğinden.
  function expectedKeys(journal: Journal, stops: readonly string[], id: string): string[] {
    const visitedWhere = (test: (visit: Visit) => boolean) =>
      Object.keys(journal.entries).filter((key) => journal.entries[key].visits?.some(test));
    const rest = id.slice(id.indexOf('-') + 1);
    const keys = id.startsWith('yil-')
      ? visitedWhere(({ date }) => date?.startsWith(rest) ?? false)
      : id.startsWith('gezi-')
        ? visitedWhere((visit) => slowTripOf(journal, visit) === rest)
        : id.startsWith('rota-')
          ? (journal.trips?.[rest].route?.stops ?? [])
          : id === 'liste-tekrar'
            ? Object.keys(journal.entries).filter((key) => journal.entries[key].again)
            : id === 'liste-kendi-yerlerin'
              ? Object.keys(journal.own ?? {})
              : id.startsWith('liste-')
                ? (journal.lists?.[rest].items ?? [])
                : id === 'rotam'
                  ? stops
                  : id === 'istediklerim'
                    ? Object.keys(journal.entries).filter((key) => journal.entries[key].wish)
                    : visitedWhere(() => true);
    return keys.filter((key) => !key.startsWith('alinir:'));
  }

  function bucketOf(journal: Journal, key: string, route: boolean): (typeof SKIP_REASONS)[number] | 'point' {
    const own = journal.own?.[key];
    const located = own ? own.lat !== undefined : atlasRecords.get(key);
    if (located === undefined) {
      return 'dropped';
    }
    if (route && (journal.closed?.includes(key) || atlasClosed.has(key))) {
      return 'closed';
    }
    if (key.startsWith('lezzet:')) {
      return 'foods';
    }
    if (!located) {
      return 'unlocated';
    }
    return own ? 'own' : 'point';
  }

  it('altı kovanın toplamı kümenin kayıt sayısıdır, dağılım ve sıra ayrı yazılmış kuralla aynıdır', () => {
    const random = randomOf(17);
    const seen = new Set<string>();
    for (let round = 0; round < 300; round += 1) {
      const { journal, stops } = randomJournal(random);
      const source = atlasFor(journal);
      const sets = pointSets(journal, stops);
      const candidates = [
        'gittiklerim', 'istediklerim', 'rotam', 'yil-2027', 'yil-2026', 'yil-2025',
        ...Object.keys(journal.trips ?? {}).flatMap((id) => [`gezi-${id}`, `rota-${id}`]),
        ...Object.keys(journal.lists ?? {}).map((id) => `liste-${id}`), 'liste-tekrar', 'liste-kendi-yerlerin',
      ];
      expect(sets.map(({ id }) => id).sort()).toEqual(candidates.filter((id) => expectedKeys(journal, stops, id).length > 0).sort());
      for (const set of sets) {
        const keys = expectedKeys(journal, stops, set.id);
        expect(set.keys, set.id).toEqual(keys);
        const buckets = keys.map((key) => bucketOf(journal, key, set.route));
        const count = (bucket: string) => buckets.filter((item) => item === bucket).length;
        for (const withOwn of [false, true]) {
          const { points, skipped, ownPoints } = selectPoints(set, source, withOwn);
          expect(points.length + SKIP_REASONS.reduce((sum, reason) => sum + skipped[reason], 0)).toBe(keys.length);
          expect(skipped).toEqual({
            dropped: count('dropped'),
            closed: count('closed'),
            foods: count('foods'),
            unlocated: count('unlocated'),
            own: withOwn ? 0 : count('own'),
          });
          expect(ownPoints).toBe(count('own'));
          expect(points.filter(({ own }) => own)).toHaveLength(withOwn ? count('own') : 0);
        }
        buckets.forEach((bucket) => seen.add(`${bucket}${set.route ? ' rota' : ''}`));
      }
    }
    // Her kova hem rotada hem öteki kümelerde denendi (rotada lezzet, ötekilerde kapandı olmaz).
    expect([...seen].sort()).toEqual([
      'closed rota', 'dropped', 'dropped rota', 'foods', 'own', 'own rota', 'point', 'point rota', 'unlocated', 'unlocated rota',
    ]);
  });

  it('noktalar, ekranların kullandığı işlevlerin verdiği kayıtlarla aynıdır', () => {
    const random = randomOf(23);
    for (let round = 0; round < 100; round += 1) {
      const { journal, stops } = randomJournal(random);
      const source = atlasFor(journal);
      const located = (found: readonly { type: string; record: { name: string; lat?: number | null } }[]) =>
        found.filter(({ type, record }) => type !== 'lezzet' && record.lat !== null).map(({ record }) => record.name);
      for (const set of pointSets(journal, stops)) {
        const names = selectPoints(set, source, true).points.map(({ name }) => name);
        if (set.route) {
          // Rotanın sırası ekrandaki durak sırasıdır.
          expect(names, set.id).toEqual(stopsOf(set.keys, source).map(({ name }) => name));
        } else if (set.id === 'gittiklerim') {
          expect(names).toEqual(located(visitedRecords(journal, source)));
        } else if (set.id === 'istediklerim') {
          expect([...names].sort()).toEqual(located(wishEntries(journal, source)).sort());
        } else if (set.id.startsWith('liste-')) {
          expect(names, set.id).toEqual(located(listRecords(journal, set.id.slice('liste-'.length), source) ?? []));
        }
      }
    }
  });
});

describe('yaklaşık konumlu mekân', () => {
  it('konumsuz sayılır: dosyaya girmez', () => {
    const [venue] = atlasByPlate[23].venues;
    const approx = { ...venue, status: undefined, lat: null, lon: null, approx: { lat: 38.68, lon: 39.22, radius: 100 } };
    const source = { 23: { ...atlasByPlate[23], venues: [approx] } };
    const set: PointSet = { id: 'x', name: 'x', file: { base: 'x', fallback: 'x' }, route: false, keys: [`mekan:${venue.id}`] };
    const { points, skipped } = selectPoints(set, source, false);
    expect(points).toEqual([]);
    expect(skipped.unlocated).toBe(1);
  });
});
