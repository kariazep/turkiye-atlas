// Kapandı notu: işlemin kuralları, dosyadaki yeri; notun önerilerden çıkardıkları ve değiştirmediği sayılar.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { getAtlas, openVenuesForFood } from '../../data/atlas/lookup';
import { atlasFor } from '../../data/atlas/merged';
import { nearbyRecords } from '../../data/atlas/nearby';
import { relatedRecords } from '../../data/atlas/related';
import { stopsOf, wishedStops } from '../../data/atlas/stops';
import type { AtlasFile, AtlasSource } from '../../data/atlas/types';
import { corridorRecords } from '../corridor';
import { orderStops } from '../itinerary';
import { EMPTY_ROUTE, addStop, moveStop, type RouteContext } from '../prefs/savedRoute';
import { searchAtlas } from '../searchCore';
import { DEFAULT_ATLAS_FILTERS } from '../searchFilters';
import { journalCounters, provinceProgress, recordIndex, visitedProvincePlates, wishEntries } from './derived';
import { listRecords, summarizeList } from './lists';
import { EMPTY_JOURNAL, MAX_CLOSED, addVisit, parseJournalFile, serializeJournal, setClosed, setListItem, setWish, type Journal } from './model';
import { rankingOf } from './rankedScopes';
import { SAMPLE_JOURNAL, deepFreeze } from './sampleJournal.testHelper';
import { stampSummary } from './stamps';
import { journalStats } from './stats';
import { tripTimeline } from './trips';
import { yearSummaries } from './years';

const TODAY = '2026-12-23';
const [CASTLE, LAKE, VENUE, OWN] = ['yer:23-harput-kalesi', 'yer:23-hazar-golu', 'mekan:23-elazig-kapali-carsi', 'yer:kmja3kb12'];
const LIST = 'lmja3k9z0';
const elazig = atlasByPlate[23];
const castle = elazig.places.find(({ id }) => `yer:${id}` === CASTLE) as AtlasFile['places'][number];
// Kalenin, komşuları arasında göründüğü bir yer.
const NEXT_DOOR = elazig.places.find((record) =>
  relatedRecords({ type: 'yer', plate: 23, record }, atlasByPlate).neighbors.some(({ entry }) => entry.record === castle),
) as AtlasFile['places'][number];
const reread = (journal: Journal) => parseJournalFile(serializeJournal(journal)).journal;

const base: Journal = deepFreeze({
  ...SAMPLE_JOURNAL,
  own: { [OWN]: { name: 'Dedemin bağı', province: 23, lat: castle.lat, lon: castle.lon } },
  lists: { [LIST]: { name: 'Kaleler', color: 'navy' as const, items: [CASTLE, OWN] } },
});

describe('notu koymak ve kaldırmak', () => {
  it('yalnızca listeyi değiştirir: ziyaret, puan ve liste aynı nesnelerdir; son not kalkınca alan silinir', () => {
    const one = setClosed(base, CASTLE, true);
    const three = [VENUE, OWN].reduce((journal, key) => setClosed(journal, key, true), one);
    expect(three.closed).toEqual([VENUE, CASTLE, OWN]);
    expect({ ...three, closed: undefined }).toEqual({ ...base, closed: undefined });
    for (const field of ['entries', 'lists', 'own'] as const) {
      expect(three[field], field).toBe(base[field]);
    }
    expect(reread(three)).toEqual(three);
    const none = [VENUE, CASTLE, OWN].reduce((journal, key) => setClosed(journal, key, false), three);
    expect(Object.hasOwn(none, 'closed')).toBe(false);
    expect(none).toStrictEqual(base);
    expect(reread(none)).toStrictEqual(base);
  });

  it('değişiklik yokken, lezzette, bilinmeyen kendi yerinde ve dolu listede defter aynen döner', () => {
    const one = setClosed(base, CASTLE, true);
    expect(setClosed(one, CASTLE, true)).toBe(one);
    expect(setClosed(base, CASTLE, false)).toBe(base);
    for (const key of ['lezzet:23-harput-koftesi', 'alinir:23-bakir', 'yer:', 'kale', 'yer:kmja3kb99']) {
      expect(setClosed(base, key, true), key).toBe(base);
    }
    const full: Journal = { ...EMPTY_JOURNAL, closed: Array.from({ length: MAX_CLOSED }, (_, index) => `yer:x${1000 + index}`) };
    expect(setClosed(full, CASTLE, true)).toBe(full);
    expect(setClosed(full, 'yer:x1000', false).closed).toHaveLength(MAX_CLOSED - 1);
  });
});

describe('önerilmez', () => {
  // Kapandı denince kaybolan, işaret kalkınca geri gelen anahtarlar.
  const near = (source: AtlasSource) => nearbyRecords(castle, 25, source).map(({ entry: { type, record } }) => `${type}:${record.id}`);
  const views: Record<string, (journal: Journal, source: AtlasSource) => string[]> = {
    'Yakınımda': (_, source) => near(source),
    'Yol üstü': (_, source) => corridorRecords([23, 44], 25, source).map(({ entry: { type, record } }) => `${type}:${record.id}`),
    'komşu kayıtlar': (_, source) => {
      return relatedRecords({ type: 'yer', plate: 23, record: NEXT_DOOR }, source).neighbors.map(({ entry: { type, record } }) => `${type}:${record.id}`);
    },
    'durak adayları': (journal, source) => wishedStops(journal, source).groups.flatMap(({ stops }) => stops.map(({ key }) => key)),
    'rotanın durakları': (_, source) => stopsOf([LAKE, CASTLE, OWN], source).map(({ key }) => key),
  };
  const wishing = [CASTLE, OWN, LAKE].reduce(
    (journal, key) => setWish(journal, 'yer', key.slice(4), true, TODAY),
    { ...EMPTY_JOURNAL, own: base.own } as Journal,
  );

  it.each(Object.keys(views))('%s: işaretliyken yoktur, kalkınca bugünkü sırasıyla döner', (name) => {
    const read = (journal: Journal) => views[name](journal, atlasFor(journal));
    const before = read(wishing);
    expect(before).toEqual(expect.arrayContaining([CASTLE]));
    const closed = setClosed(wishing, CASTLE, true);
    expect(read(closed)).not.toContain(CASTLE);
    expect(read(closed)).toEqual(expect.arrayContaining(before.filter((key) => key !== CASTLE)));
    expect(read(setClosed(closed, CASTLE, false))).toEqual(before);
  });

  it('kendi yerin de', () => {
    const closed = setClosed(wishing, OWN, true);
    expect(near(atlasFor(wishing))).toContain(OWN);
    expect(near(atlasFor(closed))).not.toContain(OWN);
  });

  it('mekân “nerede yenir”de', () => {
    const venue = elazig.venues.find(({ foods, id }) => foods.length > 0 && `mekan:${id}` !== VENUE) as AtlasFile['venues'][number];
    const open = (journal: Journal) => openVenuesForFood(getAtlas(23, atlasFor(journal)) ?? elazig, venue.foods[0]).map(({ id }) => id);
    const closed = setClosed(base, `mekan:${venue.id}`, true);
    expect(open(base)).toContain(venue.id);
    expect(open(closed)).toEqual(open(base).filter((id) => id !== venue.id));
  });

  it('rotadaki durak: işlem yapılmadan işaret kalkarsa yerine döner; başka bir rota işlemi onu düşürür', () => {
    const route = { stops: [LAKE, CASTLE, OWN], manual: true } as const;
    const contextOf = (journal: Journal): RouteContext => {
      const source = atlasFor(journal);
      return {
        valid: new Map(stopsOf([...recordIndex(source).keys()], source).map((stop) => [stop.key, stop])),
        sort: (keys) => orderStops(stopsOf(keys, source), null).map(({ key }) => key),
      };
    };
    const closed = setClosed(base, CASTLE, true);
    expect(stopsOf(route.stops, atlasFor(closed)).map(({ key }) => key)).toEqual([LAKE, OWN]);
    expect(stopsOf(route.stops, atlasFor(setClosed(closed, CASTLE, false))).map(({ key }) => key)).toEqual(route.stops);
    expect(moveStop(route, OWN, -1, contextOf(closed)).stops).toEqual([OWN, LAKE]);
    expect(addStop(EMPTY_ROUTE, CASTLE, contextOf(closed)).stops).toEqual([]);
  });
});

describe('durur', () => {
  const marked = setClosed(setClosed(addVisit(setListItem(base, LIST, VENUE, true), 'yer', OWN.slice(4), TODAY), CASTLE, true), OWN, true);
  const plain: Journal = { ...marked, closed: undefined };

  it('Ara’da, listede, isteklerde ve sıralamada kayıt sayısı değişmez; kayıt kapandı durumundadır', () => {
    const reads: ((journal: Journal) => unknown)[] = [
      (journal) => searchAtlas('', DEFAULT_ATLAS_FILTERS, journal, 12, atlasFor(journal)).map(({ hit }) => hit.record.id),
      (journal) => summarizeList(journal, listRecords(journal, LIST, atlasFor(journal)) ?? []),
      (journal) => wishEntries(journal, atlasFor(journal)).map(({ key }) => key),
      (journal) => rankingOf(journal, 'yer:kale', atlasFor(journal)).candidates.map(({ key }) => key),
    ];
    for (const read of reads) {
      expect(read(marked)).toEqual(read(plain));
    }
    expect(recordIndex(atlasFor(marked)).get(CASTLE)?.record).toEqual({ ...castle, status: 'kapandi', userClosed: true });
    expect(recordIndex(atlasFor(marked)).get(OWN)?.record).toMatchObject({ own: true, status: 'kapandi', userClosed: true });
  });

  it('sayaçlar, boyanan iller, yıllar, geziler, istatistik, damga ve ilerleme değişmez', () => {
    const reads: ((journal: Journal) => unknown)[] = [
      (journal) => journalCounters(journal, atlasFor(journal)),
      (journal) => [...visitedProvincePlates(journal, atlasFor(journal))],
      (journal) => yearSummaries(journal, atlasFor(journal), atlasByPlate).map(({ year, places, foods, venues, stamps }) => [year, places, foods, venues, stamps]),
      (journal) => tripTimeline(journal, TODAY, atlasFor(journal)),
      (journal) => journalStats(journal, atlasFor(journal), atlasByPlate),
      (journal) => stampSummary(journal, atlasByPlate),
      (journal) => Object.values(atlasByPlate).map((file) => provinceProgress(journal, file)),
    ];
    for (const read of reads) {
      expect(read(marked)).toEqual(read(plain));
    }
  });
});
