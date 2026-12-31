// Yaklaşık konumlu mekân (approx) ekranlarda: nerede "yeri yaklaşık" diye gösterilir, nerede konumsuz kalır. Kayıtlar
// uydurmadır: gerçek mekâna kesin koordinat yazılınca testler değişmesin.
import { act, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MapView, type MapEntry } from '../components/MapView';
import { atlasByPlate } from '../data/atlas/index.ts';
import { currentPlate, unlocatedVenueCount } from '../data/atlas/nearby';
import { WITH_APPROXIMATE, isApproximate } from '../data/atlas/position';
import { relatedRecords } from '../data/atlas/related';
import { stopsOf, wishedStops } from '../data/atlas/stops';
import type { AtlasFile, AtlasVenue, Place } from '../data/atlas/types';
import { provinces } from '../data/provinces';
import { formatDistance, distanceKm as between, type Coordinates } from '../lib/distance';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, type Journal, type JournalRecord } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { JournalViewProvider } from '../lib/journalViewState';
import { IDLE_STATE, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { recordPoints } from '../lib/map/items';
import { frameFor, pointsBox, type Box } from '../lib/map/view';
import { MapViewProvider, createMapViewStore, type MapViewStore } from '../lib/mapViewState';
import { arrangeRecords, sectionRecords } from '../lib/provinceSort';
import { ProvinceViewProvider, createProvinceViewStore } from '../lib/provinceViewState';
import { searchAtlas, sortResults } from '../lib/searchCore';
import { DEFAULT_ATLAS_FILTERS } from '../lib/searchFilters';
import { SearchProvider, createSearchStore } from '../lib/searchState';
import { strings } from '../strings';
import { descendants, fromFake, mapMarks, parseMarkup, textOf, type Element } from './a11yRules.testHelper';
import { CorridorScreen } from './CorridorScreen';
import { mount, page } from './dom.testHelper';
import { JournalScreen } from './JournalScreen';
import { MapScreen } from './MapScreen';
import { ItineraryMap } from './itinerary/ItineraryMap';
import { StopRow, type RouteStop } from './itinerary/StopRow';
import { NearbyScreen } from './NearbyScreen';
import { ProvinceMap } from './province/ProvinceMap';
import { ProvinceScreen } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';

vi.mock('../data/districts', () => ({ loadDistricts: () => Promise.resolve(null), peekDistricts: () => null }));

// Atlasın yerine iki örnek il: Malatya (karışık) ve Manisa (mekânlarında yalnız yaklaşık konumlu kayıt var).
vi.mock('../data/atlas/index.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../data/atlas/index.ts')>();
  const common = { sources: ['Kaynak A', 'Kaynak B'], verifiedOn: '2026-12-01' };
  const place = (id: string, name: string, lat: number, lon: number) => ({ ...common, id, name, district: 'Battalgazi', kind: 'tarihi-alan', lat, lon, why: 'Not.' });
  const venue = (id: string, name: string, at: [number, number] | null, approx?: [number, number]) => ({
    ...common,
    id,
    name,
    district: 'Battalgazi',
    address: '',
    kind: 'lokanta',
    lat: at?.[0] ?? null,
    lon: at?.[1] ?? null,
    ...(approx ? { approx: { lat: approx[0], lon: approx[1], radius: 100 } } : {}),
    foods: ['44-lezzet'],
    why: 'Not.',
  });
  const file = (province: number, places: unknown[], venues: unknown[], foods: unknown[]) => ({
    schemaVersion: 2,
    province,
    updatedOn: '2026-12-01',
    contentLevel: 1,
    places,
    foods,
    venues,
  });
  const food = { ...common, id: '44-lezzet', name: 'Örnek Lezzet', category: 'yemek', registered: false, registrationType: null, description: 'Not.' };
  const malatya = file(
    44,
    [place('44-hoyuk', 'Örnek Höyük', 38.38, 38.36)],
    [
      venue('44-cift-a', 'Örnek Çift A', null, [38.3, 37.6]),
      venue('44-cift-b', 'Örnek Çift B', null, [38.3, 37.6]),
      venue('44-tek', 'Örnek Tek', null, [38.5, 38.0]),
      venue('44-karisik-kesin', 'Örnek Karışık Kesin', [38.85, 38.0]),
      venue('44-karisik-yaklasik', 'Örnek Karışık Yaklaşık', null, [38.8501, 38.0001]),
      venue('44-kesin', 'Örnek Kesin', [38.2, 38.4]),
      venue('44-bilinmeyen', 'Örnek Bilinmeyen', null),
    ],
    [food],
  );
  const manisa = file(45, [place('45-yer', 'Örnek Manisa Yeri', 38.7, 27.5)], [venue('45-tek', 'Örnek Yalnız', null, [38.61, 27.43])], []);
  return { ...original, atlasByPlate: Object.freeze({ 44: malatya, 45: manisa }) };
});

const MALATYA = provinces[43];
const MANISA = provinces[44];
const atlas = atlasByPlate[44] as AtlasFile;
const venueOf = (id: string) => atlas.venues.find((item) => item.id === id) as AtlasVenue;
const single = venueOf('44-tek');
const SPOT: Coordinates = { lat: 38.5, lon: 38.0 };
// Tek yaklaşık mekânın 1,1 km kuzeyi.
const NEAR_SINGLE: Coordinates = { lat: 38.51, lon: 38.0 };
const TAG = strings.record.approximateTag;
const { pinLabel, clusterLabel, legendSpoken, approximateLegendSpoken, stopLegendSpoken, unlocated, states } = strings.mapView;
const kindName = strings.venueKinds.lokanta;
// Tek yaklaşık mekânın noktası, örnek kayıttan elle: beklenti uygulamanın konum işleviyle hesaplanmaz.
const SINGLE_APPROX: Coordinates = { lat: 38.5, lon: 38.0 };
const distanceFromSingle = (origin: Coordinates) => formatDistance(between(origin, SINGLE_APPROX));

const located = (origin: Coordinates, patch: Partial<LocationState> = {}): LocationState => ({
  ...IDLE_STATE,
  status: 'ready',
  position: { ...origin, accuracy: 12, at: 0 },
  ...patch,
});

interface World {
  entries?: Record<string, JournalRecord>;
  location?: LocationState;
  store?: MapViewStore;
}

const journalOf = (entries: Record<string, JournalRecord> = {}): Journal => ({ ...EMPTY_JOURNAL, entries });

function world(screen: ReactNode, { entries, location = IDLE_STATE, store = createMapViewStore() }: World = {}) {
  return (
    <JournalProvider initialState={readyState(journalOf(entries))}>
      <LocationProvider initialState={location}>
        <ProvinceViewProvider store={createProvinceViewStore()}>
          <MapViewProvider store={store}>
            <JournalViewProvider>
              <SearchProvider store={createSearchStore({ query: 'Örnek' })}>{screen}</SearchProvider>
            </JournalViewProvider>
          </MapViewProvider>
        </ProvinceViewProvider>
      </LocationProvider>
    </JournalProvider>
  );
}
const draw = (screen: ReactNode, options?: World) => parseMarkup(renderToStaticMarkup(world(screen, options)));

const byTag = (root: Element, tag: string) => descendants(root).filter((item) => item.tag === tag);
const texts = (root: Element, tag: string) => byTag(root, tag).map(textOf);
// Kaydın satırı: adıyla başlayan bağlantının metni.
const rowOf = (root: Element, name: string) => texts(root, 'a').find((text) => text.startsWith(name));
const markLabels = (root: Element) => mapMarks(root).map(({ attrs }) => attrs['aria-label']);
// İşaretin çerçevedeki yeri (yüzde).
const placeOf = (root: Element, label: string) => {
  const button = mapMarks(root).find(({ attrs }) => attrs['aria-label'] === label) as Element;
  expect(button, label).toBeDefined();
  const [, left, top] = /left:([-\d.]+)%;top:([-\d.]+)%/.exec(button.attrs.style) as RegExpExecArray;
  return [Number(left), Number(top)];
};
const expectInFrame = (root: Element, label: string) => {
  for (const at of placeOf(root, label)) {
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at).toBeLessThanOrEqual(100);
  }
};
// İşaretin halkası ve içindeki biçim.
const shapeOf = (root: Element, label: string) => {
  const button = mapMarks(root).find(({ attrs }) => attrs['aria-label'] === label) as Element;
  expect(button, label).toBeDefined();
  const [ring, shape] = byTag(button, 'span').map(({ attrs }) => attrs.class.split(' '));
  return { ring, shape };
};
const mapStore = (plate?: number) => {
  const store = createMapViewStore();
  store.setSectionView('mekanlar', 'map');
  store.setNearbyView('map');
  if (plate !== undefined) {
    store.setMapProvince(plate);
  }
  return store;
};

let cleanup: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 31, 12) });
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

describe('Yakınımda', () => {
  it('yaklaşık konumlu mekân listededir: uzaklığı yaklaşık noktadan ve "yaklaşık" diye yazar, etiketi vardır', () => {
    const root = draw(<NearbyScreen />, { location: located(NEAR_SINGLE, { radiusKm: 5 }) });
    const row = rowOf(root, single.name);
    expect(row).toContain(`yaklaşık ${distanceFromSingle(NEAR_SINGLE)}`);
    expect(row).toContain(TAG);
  });

  it('yarıçap dışında kalınca yoktur; boş yarıçapta "En yakın kayıt" olur ve uzaklığı "yaklaşık" yazar', () => {
    const origin = { lat: 38.5, lon: 38.12 };
    const root = draw(<NearbyScreen />, { location: located(origin, { radiusKm: 5 }) });
    expect(rowOf(root, single.name)).toBeUndefined();
    expect(texts(root, 'a')).toContain(strings.nearby.nearest(single.name, distanceFromSingle(origin), true));
    expect(strings.nearby.nearest('Harput Kalesi', '134 km', true)).toBe('En yakın kayıt: Harput Kalesi, yaklaşık 134 km');
  });

  it('kesin konumlu mekânın satırında "yaklaşık" da etiket de yoktur', () => {
    const root = draw(<NearbyScreen />, { location: located({ lat: 38.2, lon: 38.4 }, { radiusKm: 5 }) });
    const row = rowOf(root, 'Örnek Kesin');
    expect(row).toBeDefined();
    expect(row).not.toContain('yaklaşık');
  });

  it('"haritada yeri yok" sayısı yaklaşık konumluları saymaz', () => {
    expect(unlocatedVenueCount(44, atlasByPlate, WITH_APPROXIMATE)).toBe(1);
    const root = draw(<NearbyScreen />, { location: located(SPOT, { radiusKm: 5 }) });
    expect(texts(root, 'a')).toContain(strings.nearby.unlocatedVenues(MALATYA.name, 1));
  });

  it('haritada yarıçaptaki tek yaklaşık mekânın köşeli iğnesi çerçevenin içindedir', () => {
    // Tek yaklaşık mekânın 3,9 km kuzeyi: yarıçapta başka kayıt yoktur.
    const root = draw(<NearbyScreen />, { location: located({ lat: 38.535, lon: 38.0 }, { radiusKm: 5 }), store: mapStore() });
    const name = pinLabel(single.name, kindName, states.none, true);
    expect(markLabels(root)).toEqual([name]);
    expect(shapeOf(root, name).shape).toContain('rounded-pin');
    expectInFrame(root, name);
  });
});

describe('il haritası', () => {
  const venues = (options: World = {}) => draw(<ProvinceScreen province={MALATYA} section="mekanlar" />, { store: mapStore(), ...options });
  const label = (name: string, state: keyof typeof states, approximate: boolean) => pinLabel(name, kindName, states[state], approximate);

  it.each([
    ['none', {}],
    ['wished', { wish: '2026-12-01' }],
    ['visited', { visits: [{ date: '2026-12-01' }] }],
  ] as const)('%s: yaklaşık konumlunun iğnesi köşelidir, adı "yeri yaklaşık" der; kesin olanınki dairedir', (state, record) => {
    const entries: Record<string, JournalRecord> = state === 'none' ? {} : { 'mekan:44-tek': record as JournalRecord, 'mekan:44-kesin': record as JournalRecord };
    const root = venues({ entries });
    const approx = shapeOf(root, label(single.name, state, true));
    expect(approx.shape).toContain('rounded-pin');
    expect(approx.shape).not.toContain('rounded-full');
    expect(approx.ring).toContain('rounded-pin-ring');
    const exact = shapeOf(root, label('Örnek Kesin', state, false));
    expect(exact.shape).toContain('rounded-full');
    expect(exact.ring).toContain('rounded-full');
    expect(label(single.name, state, true)).toBe(`${single.name}, ${kindName}, ${states[state]}, yeri yaklaşık`);
  });

  it('küme dairedir; "Haritada yeri yok" yalnız konumu hiç olmayanı sayar', () => {
    const root = venues();
    const clusters = mapMarks(root).filter(({ attrs }) => /^\d+ kayıt, /.test(attrs['aria-label']));
    expect(clusters.map(({ attrs }) => attrs['aria-label'])).toEqual([clusterLabel(2, 'listele'), clusterLabel(2, 'listele')]);
    for (const { attrs } of clusters) {
      const { shape, ring } = shapeOf(root, attrs['aria-label']);
      expect([shape, ring].every((classes) => classes.includes('rounded-full'))).toBe(true);
    }
    expect(texts(root, 'button')).toContain(unlocated(1));
  });

  it('açıklama yaklaşık konumlu kayıt varken beş işareti sayar ve köşeli örneği çizer; yokken dört işarettir', () => {
    const samples = (root: Element) => byTag(root, 'span').filter(({ attrs }) => attrs.class?.split(' ').includes('rounded-map-sample'));
    const five = venues();
    expect(texts(five, 'p')).toContain(approximateLegendSpoken);
    expect(samples(five)).toHaveLength(1);
    const four = draw(<ProvinceScreen province={MALATYA} section="gezilecek" />, {
      store: (() => {
        const store = createMapViewStore();
        store.setSectionView('gezilecek', 'map');
        return store;
      })(),
    });
    expect(texts(four, 'p')).toContain(legendSpoken);
    expect(samples(four)).toHaveLength(0);
    expect(approximateLegendSpoken).toBe(
      'Boş daire gitmedim, köşesi noktalı daire istiyorum, dolu daire gittim, sayılı daire küme, köşeli işaret yeri yaklaşık.',
    );
  });

  it('numaralı (Rota) kipte köşeli iğne de köşeli örnek de çıkmaz', () => {
    const entries: MapEntry[] = [single, venueOf('44-kesin')].map((record) => ({ plate: 44, found: { type: 'mekan', record } }));
    const box = pointsBox(recordPoints(entries.map(({ found }) => found), WITH_APPROXIMATE)) as Box;
    const root = draw(
      <MapView mapId="x" contextKey="x" entries={entries} renderRow={() => null} baseBox={box} frame={frameFor(box)} ground={{ type: 'auto' }} baseButton={{ label: 'x' }} numbered />,
    );
    expect(texts(root, 'p')).toContain(stopLegendSpoken);
    expect(descendants(root).filter(({ attrs }) => /rounded-(pin|map-sample)/.test(attrs.class ?? ''))).toEqual([]);
  });

  it('bölümde yalnız yaklaşık konumlu mekân varsa da harita düğmesi ve tek köşeli iğne çıkar', () => {
    const root = draw(<ProvinceScreen province={MANISA} section="mekanlar" />, { store: mapStore() });
    expect(texts(root, 'button')).toContain(strings.viewToggle.map);
    expect(markLabels(root)).toEqual([pinLabel('Örnek Yalnız', kindName, states.none, true)]);
  });

  // İl haritası doğrudan çizilir: tek mekân, yaklaşık konumlu.
  const provinceMap = (record: AtlasVenue, district: string | null) => {
    const found = { type: 'mekan', record } as const;
    return draw(
      <ProvinceMap
        mapId="x"
        contextKey="x"
        plate={45}
        records={[found]}
        items={[{ found, distanceKm: null }]}
        district={district}
        onShowAll={() => {}}
        position={null}
        renderRow={() => null}
        returnFocusRef={{ current: null }}
      />,
    );
  };
  const lone = (atlasByPlate[45] as AtlasFile).venues[0];

  it('ilçe seçiliyken yalnız yaklaşık konumlu mekân varsa harita ilçeye iner, köşeli iğne ortadadır', () => {
    const root = provinceMap(lone, 'Battalgazi');
    const name = pinLabel(lone.name, kindName, states.none, true);
    expect(markLabels(root)).toEqual([name]);
    expect(shapeOf(root, name).shape).toContain('rounded-pin');
    // Çizim yoktur: ilçenin kutusu yalnız kayıttan gelir, iğne tam ortaya düşer. Kutu yoksa il kutusuna dönülürdü.
    for (const at of placeOf(root, name)) {
      expect(at).toBeCloseTo(50, 1);
    }
  });

  it('il sınırının dışına düşen yaklaşık nokta da çerçeveye sığar', () => {
    // Manisa'nın epey doğusunda uydurma bir nokta.
    const record = { ...lone, approx: { lat: 38.6, lon: 30.5, radius: 100 } };
    expectInFrame(provinceMap(record, null), pinLabel(record.name, kindName, states.none, true));
  });

  it('Harita sekmesindeki sayı il haritasındaki kayıt sayısıyla aynıdır', () => {
    const members = markLabels(venues()).reduce((sum, name) => sum + Number(/^(\d+) kayıt, /.exec(name)?.[1] ?? 1), 0);
    // Altı mekân ve bir yer.
    expect(members).toBe(6);
    const map = draw(<MapScreen />, { store: mapStore(44) });
    expect(textOf(map)).toContain(strings.map.locatedCount(members + atlas.places.length));
  });

  it.each([
    ['aynı noktadaki iki yaklaşık mekân', 'Örnek Çift A', ['Örnek Çift A', 'Örnek Çift B'], [true, true]],
    ['kesin ve yaklaşık karışık küme', 'Örnek Karışık Kesin', ['Örnek Karışık Kesin', 'Örnek Karışık Yaklaşık'], [false, true]],
  ] as const)('%s: küme listesinde yalnız yaklaşık olanın satırı etiketlidir', async (_name, first, names, tagged) => {
    cleanup.push(mount(world(<ProvinceScreen province={MALATYA} section="mekanlar" />, { store: mapStore() }), '#/il/44/mekanlar'));
    const marks = () => mapMarks(fromFake(page.body));
    const rows = () => page.descendants().filter((node) => node.nodeName === 'LI').map((node) => node.textContent);
    const clusters = page.descendants().filter((node) => node.attributes.get('aria-label') === clusterLabel(2, 'listele'));
    expect(marks().length).toBeGreaterThan(0);
    for (const cluster of clusters) {
      await act(async () => cluster.dispatch('click'));
      if (rows().some((text) => text.startsWith(first))) {
        break;
      }
    }
    names.forEach((name, index) => {
      const row = rows().find((text) => text.startsWith(name));
      expect(row, name).toBeDefined();
      expect(row?.includes(TAG), name).toBe(tagged[index]);
    });
  });

  it('il listesinin uzaklık sıralamasında sondadır; satırda etiket vardır, uzaklık yoktur', () => {
    const [group] = arrangeRecords(sectionRecords(atlas, 'mekanlar'), 'byDistance', SPOT);
    const ids = group.items.map(({ found }) => found.record.id);
    expect(ids.slice(0, 2)).toEqual(['44-karisik-kesin', '44-kesin']);
    expect(group.items.filter(({ found }) => isApproximate(found.record)).every(({ distanceKm }) => distanceKm === null)).toBe(true);
    const row = rowOf(draw(<ProvinceScreen province={MALATYA} section="mekanlar" />, { location: located(SPOT) }), single.name);
    expect(row).toContain(TAG);
    expect(row).not.toMatch(/\d (m|km)\b/);
  });
});

describe('Yol üstü', () => {
  it('yaklaşık konumlu mekân adaydır; satırında etiket ve "güzergâhtan yaklaşık" vardır', () => {
    const store = createMapViewStore();
    store.setCorridor({ from: 44, to: 45, chain: [44, 45], nearKm: 50 });
    const row = rowOf(draw(<CorridorScreen />, { store }), single.name);
    expect(row).toContain('güzergâhtan yaklaşık ');
    expect(row).toContain(TAG);
  });

  it('haritanın kutusu güzergâhtaki yaklaşık konumlu mekânı da kapsar', () => {
    // Malatya - Elazığ; istek süzgeciyle yalnız tek yaklaşık mekân listelenir. O, iki il merkezinin kutusunun batısındadır.
    const store = createMapViewStore();
    store.setCorridor({ from: 44, to: 23, chain: [44, 23], nearKm: 50, view: 'map', filters: { kind: 'all', status: 'wished' } });
    const root = draw(<CorridorScreen />, { store, entries: { 'mekan:44-tek': { wish: '2026-12-01' } } });
    const name = pinLabel(single.name, kindName, states.wished, true);
    expect(markLabels(root)).toEqual([name]);
    expectInFrame(root, name);
  });
});

describe('kayıt sayfası', () => {
  const record = (type: 'mekan' | 'lezzet', id: string, location: LocationState) => draw(<RecordScreen province={MALATYA} type={type} id={id} />, { location });

  it('uzaklık "yaklaşık" yazar ve açıklaması vardır; "Başka harita uygulamasında aç" çizilmez', () => {
    const root = record('mekan', single.id, located(NEAR_SINGLE));
    expect(texts(root, 'p')).toEqual(
      expect.arrayContaining([strings.record.distance(distanceFromSingle(NEAR_SINGLE), true), 'Yeri, adresindeki sokağa göre yaklaşık gösteriliyor.']),
    );
    expect(textOf(root)).not.toContain(strings.record.openInOtherMap);
    expect(strings.record.distance('2,3 km', true)).toBe('Kuş uçuşu yaklaşık 2,3 km');
  });

  it('kesin konumlu mekânda açıklama yoktur, "Başka harita uygulamasında aç" vardır', () => {
    const root = record('mekan', '44-kesin', located(SPOT));
    expect(textOf(root)).not.toContain(strings.record.approximateNote);
    expect(textOf(root)).not.toContain('Kuş uçuşu yaklaşık');
    expect(textOf(root)).toContain(strings.record.openInOtherMap);
  });

  it('lezzet sayfasında mekân konumsuzdur: uzaklık da etiket de yazmaz', () => {
    const row = rowOf(record('lezzet', '44-lezzet', located(NEAR_SINGLE)), single.name);
    expect(row).toBeDefined();
    expect(row).not.toContain(TAG);
    expect(row).not.toMatch(/\d (m|km)\b/);
  });
});

describe('değişmeyenler', () => {
  const key = `mekan:${single.id}`;

  // Uydurma durak: gerçekte yaklaşık konumlu kayıt durak listesine (stopIndex) hiç giremez.
  const stopFor = (id: string): RouteStop => ({
    key: `mekan:${id}`,
    name: venueOf(id).name,
    plate: 44,
    ...SINGLE_APPROX,
    found: { type: 'mekan', plate: 44, record: venueOf(id) },
    number: 1,
    isLast: true,
    legKm: null,
    entersProvince: false,
  });
  const routeMap = (stop: RouteStop) => draw(<ItineraryMap mapId="x" contextKey="x" stops={[stop]} renderRow={() => null} toggleRef={{ current: null }} />);

  it('rotaya eklenemez', () => {
    expect(stopsOf([key], atlasByPlate)).toEqual([]);
    expect(wishedStops(journalOf({ [key]: { wish: '2026-12-01' } }), atlasByPlate)).toEqual({ groups: [], hasUnlocated: true });
  });

  it('rota haritasının kutusu yalnız kesin noktadan kurulur: yaklaşık duraktan harita çizilmez', () => {
    expect(mapMarks(routeMap(stopFor('44-kesin')))).toHaveLength(1);
    expect(mapMarks(routeMap(stopFor(single.id)))).toEqual([]);
  });

  it('komşu aramaz ve komşu olarak çıkmaz', () => {
    expect(relatedRecords({ type: 'mekan', plate: 44, record: single }, atlasByPlate).neighbors).toEqual([]);
    const { neighbors } = relatedRecords({ type: 'mekan', plate: 44, record: venueOf('44-karisik-kesin') }, atlasByPlate);
    expect(neighbors.filter(({ entry }) => isApproximate(entry.record))).toEqual([]);
  });

  it('aramanın uzaklık sıralamasında konumsuzdur, sonda kalır', () => {
    const results = searchAtlas('Örnek', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL, 12, atlasByPlate);
    const sorted = sortResults(results, 'distance', SPOT).map(({ hit }) => hit.record.id);
    const lastExact = Math.max(...['44-hoyuk', '44-kesin', '44-karisik-kesin', '45-yer'].map((id) => sorted.indexOf(id)));
    expect(sorted.indexOf(single.id)).toBeGreaterThan(lastExact);
  });

  it('bulunulan il kesin noktayla saptanır', () => {
    // Manisa'nın yaklaşık konumlu mekânının üstünde; Manisa'nın yerleri boşaltılmıştır, il sınırı da bulunamaz. En yakın
    // kesin kayıt Malatya'daki yerdir; yaklaşık mekân sayılsaydı Manisa çıkardı.
    const place = { ...atlas.places[0], lat: 38.0, lon: 30.0 } satisfies Place;
    const source = { 44: { ...atlas, places: [place], venues: [] }, 45: { ...(atlasByPlate[45] as AtlasFile), places: [] } };
    expect(currentPlate({ lat: 38.61, lon: 27.43 }, source, () => null)).toBe(44);
  });

  it('etiket Ara ve Defterim satırlarına sızmaz', () => {
    const entries = { [key]: { wish: '2026-12-01', visits: [{ date: '2026-12-02' }] } };
    for (const root of [draw(<SearchScreen />), draw(<JournalScreen />, { entries })]) {
      expect(textOf(root)).toContain(single.name);
      expect(textOf(root)).not.toContain('yaklaşık');
    }
  });

  it('durak satırının işareti dairedir', () => {
    const root = draw(
      <ul>
        <StopRow stop={stopFor(single.id)} buttonRef={() => null} />
      </ul>,
    );
    const circle = byTag(root, 'span').find((item) => item.attrs.class?.split(' ').includes('min-h-pin')) as Element;
    expect(circle.attrs.class.split(' ')).toContain('rounded-full');
    expect(descendants(root).filter(({ attrs }) => /rounded-(pin|map-sample)/.test(attrs.class ?? ''))).toEqual([]);
  });
});
