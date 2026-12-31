// Yakınımda'nın harita görünümü. Çizim statik çıktıdan okunur; dokunma, odak, duyuru ve bellek gerçek react-dom
// istemcisiyle küçük DOM taklidinde denenir.
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserBack, mount, page, type FakeNode } from './dom.testHelper';
import { MarkSheetProvider } from '../components/MarkSheet';
import { arcKm, rowsWithinWithApprox } from '../data/atlas/atlasCount.testHelper';
import { atlasByPlate } from '../data/atlas/index.ts';
import { createDistrictReader, type DistrictReader } from '../data/districtMap';
import { filterNearby, locatedEntries, nearbyRecords, type NearbyFilters } from '../data/atlas/nearby';
import { WITH_APPROXIMATE } from '../data/atlas/position';
import { provinces } from '../data/provinces';
import { turkeyMap } from '../data/turkeyMap';
import { formatDistance } from '../lib/distance';
import { createJournalController, readyState, type JournalController } from '../lib/journal/controller';
import type { JournalRecord } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { IDLE_STATE, createLocationController, type LocationController, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { MapViewProvider, createMapViewStore, type MapViewStore } from '../lib/mapViewState';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { closeOpenOverlay } from '../lib/overlay';
import { strings } from '../strings';
import { descendants, parseMarkup, textOf, type Element } from './a11yRules.testHelper';
import { NearbyScreen } from './NearbyScreen';
import { ProvincesScreen } from './ProvincesScreen';
import { RecordScreen } from './RecordScreen';

const files = vi.hoisted(() => ({ reader: undefined as DistrictReader | undefined }));
vi.mock('../data/districts', () => ({
  loadDistricts: (plate: number) => files.reader?.load(plate),
  peekDistricts: (plate: number) => files.reader?.peek(plate),
}));

// Elazığ kayıtlarına bağlı beklentiler (il merkezi, 20 km'ye kadar yalnızca Elazığ'dır); içerik değişince burası güncellenir.
const ELAZIG = { lat: 38.6667, lon: 39.2167 };
const COUNTS: Readonly<Record<number, string>> = { 5: '13 KAYIT · 5 İŞARET', 20: '24 KAYIT · 5 İŞARET' };
const CLUSTER = '13 kayıt, yaklaş';
const ZOOMED = /^13 KAYIT · \d+ İŞARET$/;
// 20 km'de tabanda tek başına duran bir kayıt.
const PIN = { id: '23-buzluk-magarasi', label: 'Buzluk Mağarası, Mağara, gitmedim', name: 'Buzluk Mağarası' };
// Merkezin güneyi: 20 km içinde yine kayıt vardır ama PIN dışarıda kalır.
const SOUTH = { lat: 38.53, lon: 39.2 };

const { list: LIST, map: MAP, label: VIEW } = strings.viewToggle;
const { zoomOut, showAll, selectedLabel } = strings.mapView;
const AT = new Date(2026, 11, 23, 10, 52).getTime();
const located = (patch: Partial<LocationState> = {}, origin = ELAZIG): LocationState => ({
  ...IDLE_STATE,
  status: 'ready',
  position: { ...origin, accuracy: 12, at: AT },
  ...patch,
});

beforeEach(() => {
  files.reader = createDistrictReader({});
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
});

let cleanup: (() => void)[] = [];
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

const mapStore = () => {
  const store = createMapViewStore();
  store.setNearbyView('map');
  return store;
};

/* Statik çizim */

function draw(location: LocationState, { store = mapStore(), entries = {} }: { store?: MapViewStore; entries?: Record<string, JournalRecord> } = {}) {
  const markup = renderToStaticMarkup(
    <JournalProvider initialState={readyState({ schemaVersion: 4, entries })}>
      <LocationProvider initialState={location}>
        <MapViewProvider store={store}>
          <NearbyScreen />
        </MapViewProvider>
      </LocationProvider>
    </JournalProvider>,
  );
  return parseMarkup(markup.slice(markup.indexOf('<main'), markup.indexOf('</main>') + '</main>'.length));
}

const byTag = (root: Element, tag: string) => descendants(root).filter((item) => item.tag === tag);
const texts = (root: Element, tag = 'p') => byTag(root, tag).map(textOf);
const toggle = (root: Element) => {
  const group = descendants(root).find(({ attrs }) => attrs['aria-label'] === VIEW);
  return group && byTag(group, 'button').map((item) => [textOf(item), item.attrs['aria-pressed']]);
};
const nearbyList = (root: Element) => descendants(root).find(({ attrs }) => attrs['aria-label'] === strings.nearby.listLabel);
const mapSvg = (root: Element) => byTag(root, 'svg').find(({ attrs }) => attrs.viewbox === '0 0 312 281');
const positionDot = (root: Element) => descendants(root).find(({ attrs }) => attrs['data-map-position'] !== undefined);
const markLabels = (root: Element) =>
  byTag(root, 'button').map(({ attrs }) => attrs['aria-label'] ?? '').filter((label) => /, (gitmedim|istiyorum|gittim|yaklaş|listele)$/.test(label));

function ellipse(root: Element) {
  const { cx, cy, rx, ry } = byTag(root, 'ellipse')[0].attrs;
  return { cx: Number(cx), cy: Number(cy), rx: Number(rx), ry: Number(ry) };
}
// Bir pikselin konumdaki yatay uzunluğu: çizimin ölçeği (harita birimi başına piksel) ve birimin boylam karşılığı.
function kmPerPixel(root: Element): number {
  const transforms = byTag(mapSvg(root) as Element, 'g').map(({ attrs }) => /^matrix\(([\d.]+) /.exec(attrs.transform ?? '')?.[1]);
  const { lonScale, scale } = turkeyMap.projection;
  return arcKm(ELAZIG, { lat: ELAZIG.lat, lon: ELAZIG.lon + 1 / (lonScale * scale) }) / Number(transforms.find((value) => value !== undefined));
}
// Dairenin çerçevede kalan payı.
function visibleShare(root: Element): number {
  const { cx, cy, rx, ry } = ellipse(root);
  const steps = 720;
  let visible = 0;
  for (let step = 0; step < steps; step += 1) {
    const angle = (step / steps) * 2 * Math.PI;
    const [x, y] = [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)];
    visible += Number(x >= 0 && x <= 312 && y >= 0 && y <= 281);
  }
  return visible / steps;
}

describe('görünüm düğmesi', () => {
  it('konum yokken çizilmez; seçim harita kalmış olsa da ekran listedekiyle aynıdır', () => {
    for (const status of ['idle', 'prompt', 'locating', 'denied', 'off', 'error'] as const) {
      const root = draw({ ...IDLE_STATE, status });
      expect(toggle(root), status).toBeUndefined();
      expect(mapSvg(root), status).toBeUndefined();
      expect(root, status).toEqual(draw({ ...IDLE_STATE, status }, { store: createMapViewStore() }));
    }
  });

  it('konum varken açılışta "Liste" seçilidir ve liste çizilir', () => {
    const root = draw(located(), { store: createMapViewStore() });
    expect(toggle(root)).toEqual([[LIST, 'true'], [MAP, 'false']]);
    expect(nearbyList(root)?.children).toHaveLength(nearbyRecords(ELAZIG, 20, atlasByPlate, WITH_APPROXIMATE).length);
    expect(mapSvg(root)).toBeUndefined();
  });

  it('konum yenilenirken ve yenilenemeyince seçili görünümle kalır', () => {
    for (const [status, line] of [
      ['locating', strings.nearby.refreshing],
      ['error', strings.nearby.refreshFailed('10.52')],
      ['off', strings.nearby.refreshFailed('10.52')],
    ] as const) {
      const root = draw(located({ status }));
      expect(toggle(root), status).toEqual([[LIST, 'false'], [MAP, 'true']]);
      expect(texts(root), status).toContain(COUNTS[20]);
      expect(byTag(root, 'main').map(textOf).join(''), status).toContain(line);
    }
  });
});

describe('harita görünümü', () => {
  it('listenin yerine harita çizilir; günün kaydı, çipler, sayı satırı ve konum satırı yerinde kalır', () => {
    const [list, map] = [draw(located({ radiusKm: 5 }), { store: createMapViewStore() }), draw(located({ radiusKm: 5 }))];
    expect(nearbyList(map)).toBeUndefined();
    expect(texts(map)).toEqual(expect.arrayContaining(['5 KM İÇİNDE 13 KAYIT', COUNTS[5], strings.nearby.straightLine]));
    for (const label of [strings.discover.dailyListLabel, strings.nearby.radiusLabel, strings.search.kindLabel, strings.search.statusLabel]) {
      const part = (root: Element) => descendants(root).find(({ attrs }) => attrs['aria-label'] === label);
      expect(part(map), label).toBeDefined();
      expect(textOf(part(map) as Element), label).toBe(textOf(part(list) as Element));
    }
    expect(texts(map).some((text) => text.startsWith('Son konum: 10.52'))).toBe(true);
  });

  it('yaklaşık konumda uyarı satırı kalır, nokta aynı biçimde çizilir', () => {
    const coarse = draw(located({ position: { ...ELAZIG, accuracy: 1500, at: AT } }));
    expect(texts(coarse)).toContain(strings.nearby.coarse);
    expect(positionDot(coarse)?.attrs).toEqual(positionDot(draw(located()))?.attrs);
  });

  it.each([5, 20, 50, 100] as const)('%i km: kayıtlar listenin kayıtlarıdır; konum noktası çerçevededir', (radiusKm) => {
    const root = draw(located({ radiusKm }));
    // Öteki illerin de girdiği yarıçaplarda sayılar il dosyalarından ve çizilen işaretlerden gelir.
    const records = rowsWithinWithApprox(ELAZIG, radiusKm).length;
    const sizes = markLabels(root).map((label) => Number(/^(\d+) kayıt, /.exec(label)?.[1] ?? 1));
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBe(records);
    expect(texts(root)).toEqual(expect.arrayContaining([`${records} KAYIT · ${sizes.length} İŞARET`, `${radiusKm} KM İÇİNDE ${records} KAYIT`]));
    if (radiusKm <= 20) {
      expect(texts(root)).toContain(COUNTS[radiusKm]);
    }
    const [left, top] = ['left', 'top'].map((side) => Number(new RegExp(`${side}:([\\d.-]+)%`).exec(positionDot(root)?.attrs.style ?? '')?.[1]));
    for (const value of [left, top]) {
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThan(100);
    }
    // Dairenin yarıçapı seçili yarıçap, ortası konumdur. Pikselin uzunluğu haritanın çizildiği ölçekten bulunur.
    expect(Math.abs(ellipse(root).rx * kmPerPixel(root) - radiusKm) / radiusKm).toBeLessThan(0.01);
    expect((left / 100) * 312).toBeCloseTo(ellipse(root).cx);
    expect((top / 100) * 281).toBeCloseTo(ellipse(root).cy);
  });

  it('yarıçap dairesinin çerçeveye sığan kısmı görünür: 100 km\'de neredeyse tamamı, 20 km\'de hiçbiri', () => {
    expect(visibleShare(draw(located({ radiusKm: 100 })))).toBeGreaterThan(0.85);
    expect(visibleShare(draw(located({ radiusKm: 20 })))).toBe(0);
    expect(mapSvg(draw(located()))?.attrs.class).toContain('overflow-hidden');
  });

  it('tür ve durum çipleri haritayı da listeyi süzdüğü gibi süzer', () => {
    const entries = { [`yer:${PIN.id}`]: { visits: [{ date: '2026-12-01' }] }, 'yer:23-harput-kalesi': { wish: '2026-12-02' } };
    const journal = { schemaVersion: 4, entries } as const;
    const all = nearbyRecords(ELAZIG, 20, atlasByPlate, WITH_APPROXIMATE);
    for (const filters of [
      { kind: 'yer', status: 'all' },
      { kind: 'mekan', status: 'all' },
      { kind: 'all', status: 'unvisited' },
      { kind: 'all', status: 'wished' },
    ] satisfies NearbyFilters[]) {
      const expected = filterNearby(all, journal, filters).length;
      expect(expected).toBeGreaterThan(0);
      expect(expected).toBeLessThan(all.length);
      const root = draw(located({ filters }), { entries });
      expect(texts(root).filter((text) => text.startsWith(`${expected} KAYIT · `))).toHaveLength(1);
      expect(texts(root)).toContain(strings.nearby.countLabel(20, expected));
    }
    expect(markLabels(draw(located(), { entries }))).toContain(`${PIN.name}, Mağara, gittim`);
    const unvisited = markLabels(draw(located({ filters: { kind: 'all', status: 'unvisited' } }), { entries }));
    expect(unvisited.filter((label) => label.startsWith(PIN.name))).toEqual([]);
  });

  it('kayıt yokken ve süzgeç hepsini elediğinde bugünkü boş durum çizilir, düğme kalır', () => {
    const far = draw(located({ radiusKm: 100 }, { lat: 0, lon: 0 }));
    const filtered = draw(located({ filters: { kind: 'all', status: 'wished' } }));
    for (const [root, title] of [
      [far, strings.nearby.emptyTitle],
      [filtered, strings.nearby.emptyFiltered],
    ] as const) {
      expect(texts(root, 'h2')).toEqual([title]);
      expect(toggle(root)).toEqual([[LIST, 'false'], [MAP, 'true']]);
      expect(mapSvg(root)).toBeUndefined();
      expect(texts(root)).not.toContain(strings.mapView.empty);
    }
    expect(texts(far, 'a').some((text) => text.startsWith('En yakın kayıt: '))).toBe(true);
    expect(texts(filtered, 'button')).toContain(strings.search.resetFilters);
  });

  it('Türkiye dışında ve denizde hatasız çizilir', () => {
    // Karadeniz, Trabzon açıkları; Halep.
    for (const origin of [{ lat: 41.3, lon: 39.7 }, { lat: 36.2, lon: 37.15 }]) {
      expect(nearbyRecords(origin, 100, atlasByPlate, WITH_APPROXIMATE).length).toBeGreaterThan(0);
      const root = draw(located({ radiusKm: 100 }, origin));
      expect(mapSvg(root)).toBeDefined();
      expect(positionDot(root)).toBeDefined();
      expect(JSON.stringify(ellipse(root))).not.toContain('null');
    }
  });
});

describe('altlık', () => {
  const shape = (name: string) => ({ name, d: 'M560 200L600 200L600 230Z', lx: 580, ly: 205 });
  const file = (plate: number) => ({ plate, source: 'x', osmBase: 'x', outline: shape('').d, districts: [shape(`İlçe ${plate}`)] });
  const readFiles = async (plates: number[]) => {
    const load = vi.fn((plate: number) => Promise.resolve(file(plate)));
    files.reader = createDistrictReader(Object.fromEntries(plates.map((plate) => [`./districts/${plate}.json`, () => load(plate)])));
    await Promise.all(plates.map((plate) => files.reader?.load(plate)));
  };
  const areas = (root: Element) => descendants(mapSvg(root) as Element).filter(({ tag }) => tag === 'path').length;
  const { districtSource } = strings.mapView;
  const provinceSource = strings.map.source;
  const names = (root: Element) => byTag(mapSvg(root) as Element, 'text').map(textOf);

  it('dar görünümde kayıtların illerinin ilçe çizimidir, dosya yoksa il çokgenleri ve adları', async () => {
    for (const radiusKm of [5, 20, 50] as const) {
      const bare = draw(located({ radiusKm }));
      expect(texts(bare), String(radiusKm)).toContain(provinceSource);
      expect(names(bare).every((name) => provinces.some((province) => province.name === name))).toBe(true);
    }
    expect(names(draw(located({ radiusKm: 50 })))).toContain('Elazığ');
    await readFiles([23, 44]);
    const plates = (radiusKm: number) => new Set(nearbyRecords(ELAZIG, radiusKm, atlasByPlate, WITH_APPROXIMATE).map(({ entry }) => entry.plate));
    for (const radiusKm of [5, 20, 50] as const) {
      const root = draw(located({ radiusKm }));
      expect(texts(root)).toContain(districtSource);
      // Yalnızca kaydı görünen ve dosyası olan iller.
      expect(areas(root)).toBe([23, 44].filter((plate) => plates(radiusKm).has(plate)).length);
    }
  });

  it('geniş görünümde (100 km) ilçe dosyası olsa da il çokgenleri ve adlarıdır', async () => {
    await readFiles([23]);
    const root = draw(located({ radiusKm: 100 }));
    expect(texts(root)).toContain(provinceSource);
    expect(texts(root)).not.toContain(districtSource);
    expect(areas(root)).toBeGreaterThan(5);
    expect(names(root)).toContain('Elazığ');
  });
});

/* Dokunma, odak, duyuru, bellek */

const locate = vi.fn<() => Promise<{ lat: number; lon: number; accuracy: number }>>();
const check = vi.fn(() => Promise.resolve('granted' as const));
let journal: JournalController;

function CurrentScreen() {
  const { route } = useNavigation();
  if (route.name === 'record') {
    return <RecordScreen province={provinces[route.plate - 1]} type={route.type} id={route.id} />;
  }
  return route.name === 'nearby' ? <NearbyScreen /> : <ProvincesScreen />;
}

function start(state: LocationState = located(), store = createMapViewStore()): { controller: LocationController; store: MapViewStore } {
  locate.mockReset();
  locate.mockResolvedValue({ ...ELAZIG, accuracy: 12 });
  const controller = createLocationController({ source: { check, locate }, initialState: state });
  controller.init = () => Promise.resolve();
  journal = createJournalController({
    storage: createJournalStorage(createMemoryAdapter()),
    initialState: readyState({ schemaVersion: 4, entries: {} }),
  });
  cleanup.push(
    mount(
      <JournalProvider controller={journal}>
        <LocationProvider controller={controller}>
          <MapViewProvider store={store}>
            <NavigationProvider>
              <MarkSheetProvider>
                <CurrentScreen />
              </MarkSheetProvider>
            </NavigationProvider>
          </MapViewProvider>
        </LocationProvider>
      </JournalProvider>,
      '#/',
    ),
    journal.dispose,
    controller.dispose,
  );
  return { controller, store };
}

const nameOf = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
const nodes = (tag: string) => page.descendants().filter((node) => node.nodeName === tag);
const buttonNames = () => nodes('BUTTON').map(nameOf);
const paragraphs = () => nodes('P').map((node) => node.textContent);
const press = (node: FakeNode | undefined, what: string) =>
  act(async () => {
    expect(node, what).toBeDefined();
    node?.focus();
    node?.dispatch('click');
  });
const tap = (name: string) => press(nodes('BUTTON').find((node) => nameOf(node) === name), name);
const pressed = (name: string) => nodes('BUTTON').find((node) => nameOf(node) === name)?.attributes.get('aria-pressed');
const live = () => page.descendants().filter((node) => node.attributes.get('aria-live') === 'polite').map((node) => node.textContent);
const mapCount = () => paragraphs().filter((text) => /^\d+ KAYIT · \d+ İŞARET$/.test(text)).at(-1);
const selectedRow = () => nodes('UL').find((node) => nameOf(node) === strings.mapView.selectedListLabel);
const dotStyle = () => {
  const dot = page.descendants().find((node) => node.attributes.has('data-map-position'));
  return dot && { ...dot.style };
};

describe('dokunma ve duyuru', () => {
  it('düğmeler listeyle harita arasında geçer; odak dokunulan düğmede kalır', async () => {
    start();
    await tap(MAP);
    expect(mapCount()).toBe(COUNTS[20]);
    expect([pressed(LIST), pressed(MAP)]).toEqual(['false', 'true']);
    expect(nameOf(page.activeElement)).toBe(MAP);
    await tap(LIST);
    expect(mapCount()).toBeUndefined();
    expect(nodes('UL').map(nameOf)).toContain(strings.nearby.listLabel);
  });

  it('haritanın duyuru bölgesi yalnızca yaklaşınca konuşur; yarıçap ve çipi ekranın bölgesi duyurur', async () => {
    start();
    await tap(MAP);
    expect(live()).toEqual(['20 KM İÇİNDE 24 KAYIT', '']);
    await tap(CLUSTER);
    expect(live()[1]).toMatch(ZOOMED);
    expect(live()[0]).toBe('20 KM İÇİNDE 24 KAYIT');
    await tap('5 km');
    expect(live()).toEqual(['5 KM İÇİNDE 13 KAYIT', '']);
    await tap(strings.sections.gezilecek);
    expect(live()).toEqual([expect.stringMatching(/^5 KM İÇİNDE \d+ KAYIT$/), '']);
  });

  it('yarıçap ya da çip değişince yaklaşma ve seçim boşalır, taban yenilenir', async () => {
    start();
    await tap(MAP);
    for (const change of ['50 km', strings.nearby.statuses.unvisited]) {
      await tap('20 km');
      await tap(strings.search.allKinds);
      await tap(CLUSTER);
      expect(buttonNames()).toEqual(expect.arrayContaining([zoomOut, showAll]));
      const before = dotStyle();
      await tap(change);
      expect(buttonNames(), change).not.toContain(zoomOut);
      expect(dotStyle()).not.toEqual(before);
    }
  });

  it('liste görünümündeyken değişip geri alınan yarıçap da yaklaşmayı boşaltır', async () => {
    start();
    await tap(MAP);
    await tap(CLUSTER);
    await tap(LIST);
    await tap('5 km');
    await tap('20 km');
    await tap(MAP);
    expect(mapCount()).toBe(COUNTS[20]);
    expect(buttonNames()).not.toContain(zoomOut);
  });

  it('listeye geçip dönmek yaklaşmayı korur; "Tümünü göster" tabana döner, odak görünüm düğmesine geçer', async () => {
    start();
    await tap(MAP);
    await tap(CLUSTER);
    await tap(LIST);
    await tap(MAP);
    expect(mapCount()).toMatch(ZOOMED);
    await tap(showAll);
    expect(mapCount()).toBe(COUNTS[20]);
    expect(nameOf(page.activeElement)).toBe(MAP);
  });

  it('seçili kaydın satırı listenin satırıdır, uzaklıkla; satır kaydı açar, dönünce harita aynı durumdadır', async () => {
    start();
    const rowOf = (list: FakeNode | undefined) => list?.childNodes.find((row) => row.textContent.includes(PIN.name))?.textContent;
    const inList = rowOf(nodes('UL').find((node) => nameOf(node) === strings.nearby.listLabel));
    await tap(MAP);
    await tap(PIN.label);
    expect(paragraphs()).toContain(selectedLabel);
    expect(rowOf(selectedRow())).toBe(inList);
    const distance = nearbyRecords(ELAZIG, 20, atlasByPlate, WITH_APPROXIMATE).find(({ entry }) => entry.record.id === PIN.id)?.distanceKm ?? 0;
    expect(inList).toContain(`${formatDistance(distance)} · Elazığ · Gezilecek`);

    await press(selectedRow()?.querySelector('a') ?? undefined, PIN.name);
    expect(nodes('H1').map((node) => node.textContent)).toEqual([PIN.name]);
    await browserBack('#/');
    expect(mapCount()).toBe(COUNTS[20]);
    expect(pressed(PIN.label)).toBe('true');
    expect(rowOf(selectedRow())).toBe(inList);
  });
});

describe('konumun yenilenmesi', () => {
  it('nokta ve taban yenilenir, yaklaşma korunur; harita konumu kendisi istemez', async () => {
    const { controller } = start();
    await tap(MAP);
    const baseDot = dotStyle();
    await tap(CLUSTER);
    const zoomedCount = mapCount();
    expect(locate).not.toHaveBeenCalled();
    expect(check).not.toHaveBeenCalled();

    locate.mockResolvedValue({ lat: ELAZIG.lat + 0.01, lon: ELAZIG.lon, accuracy: 12 });
    await tap(strings.nearby.refresh);
    expect(locate).toHaveBeenCalledTimes(1);
    expect(controller.getState().position?.lat).toBe(ELAZIG.lat + 0.01);
    expect(mapCount()).toBe(zoomedCount);
    expect(buttonNames()).toContain(zoomOut);
    await tap(showAll);
    expect(buttonNames()).not.toContain(zoomOut);
    expect(dotStyle()).not.toEqual(baseDot);
  });

  it('uygulama öne gelince eskiyen konum yenilenir; yarıçaptan çıkan seçili kaydın yalnızca seçimi kalkar', async () => {
    const { controller } = start();
    await tap(MAP);
    await tap(PIN.label);
    // Aynı yerde yenilenince seçim durur.
    await act(() => controller.handleVisible());
    expect(locate).toHaveBeenCalledTimes(1);
    expect(pressed(PIN.label)).toBe('true');

    locate.mockResolvedValue({ ...SOUTH, accuracy: 12 });
    await tap(strings.nearby.refresh);
    expect(nearbyRecords(SOUTH, 20, atlasByPlate, WITH_APPROXIMATE).some(({ entry }) => entry.record.id === PIN.id)).toBe(false);
    expect(paragraphs()).not.toContain(selectedLabel);
    expect(mapCount()).toBeDefined();
    expect([pressed(LIST), pressed(MAP)]).toEqual(['false', 'true']);
  });
});

describe('konum kayınca işaretler', () => {
  // Haritadaki işaretler: çerçevede yeri olan düğmeler.
  const marks = () => nodes('BUTTON').filter((node) => 'left' in node.style);
  const isOpen = (node: FakeNode) => node.attributes.get('aria-pressed') === 'true' || node.attributes.get('aria-expanded') === 'true';

  it('odaktaki işaret kalkarsa odak görünüm düğmesine geçer; seçim satırı ancak işareti haritadayken durur', { timeout: 30_000 }, async () => {
    let [lost, dropped, kept] = [0, 0, 0];
    // 0,009 enlem derecesi yaklaşık 1 kilometredir.
    for (const [dLat, dLon] of [[0.009, 0], [-0.027, 0], [0, 0.035], [0, -0.035]]) {
      const pins = [PIN.name, ...nearbyRecords(ELAZIG, 20, atlasByPlate, WITH_APPROXIMATE).map(({ entry }) => entry.record.name)];
      for (const pin of new Set(pins)) {
        const { controller } = start();
        await tap(MAP);
        const mark = marks().find((node) => nameOf(node).startsWith(`${pin}, `));
        if (mark) {
          await press(mark, pin);
          // Taklit belge odak olayını göndermez.
          mark.dispatch('focusin');
          expect(isOpen(mark)).toBe(true);
          locate.mockResolvedValue({ lat: ELAZIG.lat + dLat, lon: ELAZIG.lon + dLon, accuracy: 12 });
          vi.advanceTimersByTime(60 * 60 * 1000);
          await act(() => controller.handleVisible());
          expect(controller.getState().position?.lat).toBe(ELAZIG.lat + dLat);
          expect(paragraphs().includes(selectedLabel)).toBe(marks().some(isOpen));
          if (marks().some(isOpen)) kept += 1;
          else dropped += 1;
          if (mark.isConnected) {
            expect(page.activeElement).toBe(mark);
          } else {
            lost += 1;
            expect(nameOf(page.activeElement)).toBe(MAP);
          }
        }
        cleanup.splice(0).forEach((run) => run());
      }
    }
    expect(lost).toBeGreaterThan(0);
    expect(dropped).toBeGreaterThan(0);
    expect(kept).toBeGreaterThan(0);
  });
});

describe('haritanın bütünüyle kalkması', () => {
  it('yenilenen konumda hiç kayıt kalmazsa haritadaki odak görünüm düğmesine geçer', async () => {
    const { controller } = start();
    await tap(MAP);
    const mark = nodes('BUTTON').find((node) => nameOf(node) === PIN.label);
    await press(mark, PIN.label);
    // Taklit belge odak olayını göndermez.
    mark?.dispatch('focusin');
    locate.mockResolvedValue({ lat: 0, lon: 0, accuracy: 12 });
    vi.advanceTimersByTime(60 * 60 * 1000);
    await act(() => controller.handleVisible());
    expect(mapCount()).toBeUndefined();
    expect(nodes('H2').map(nameOf)).toContain(strings.nearby.emptyTitle);
    expect(nameOf(page.activeElement)).toBe(MAP);
  });

  it('haritadaki son kayıt satırından “Gittim” diye işaretlenip süzgeçten düşerse sayfa kapanınca odak ana bölgededir', async () => {
    // Çevresinde 5 km içinde başka kayıt olmayan bir yer.
    const alone = locatedEntries(atlasByPlate, WITH_APPROXIMATE).find(({ entry, lat, lon }) => entry.type === 'yer' && nearbyRecords({ lat, lon }, 5, atlasByPlate, WITH_APPROXIMATE).length === 1);
    const { type, record } = (alone as NonNullable<typeof alone>).entry;
    start(located({ radiusKm: 5, filters: { kind: 'all', status: 'unvisited' } }, { lat: alone?.lat ?? 0, lon: alone?.lon ?? 0 }));
    await tap(MAP);
    await press(nodes('BUTTON').find((node) => nameOf(node).startsWith(`${record.name}, `)), record.name);
    await tap(strings.mark.markLabel(record.name));
    await act(async () => journal.addVisit(type, record.id));
    expect(nodes('H2').map(nameOf)).toContain(strings.nearby.emptyFiltered);
    await act(async () => {
      closeOpenOverlay();
      vi.advanceTimersByTime(1000);
    });
    expect(page.activeElement.nodeName).toBe('MAIN');
  });
});

describe('görünüm seçiminin ömrü', () => {
  it('başka sekmeye gidip dönünce korunur, yeni depoda "Liste"dir; konum ve defter değişmez', async () => {
    const { controller, store } = start();
    const [location, records] = [controller.getState(), journal.getState()];
    await tap(MAP);
    const goTo = (text: string) => press(nodes('A').find((node) => node.textContent === text), text);
    await goTo(strings.nav.provinces);
    expect(mapCount()).toBeUndefined();
    await goTo(strings.nav.nearby);
    expect(mapCount()).toBe(COUNTS[20]);
    expect(store.getState().nearbyView).toBe('map');
    expect(controller.getState()).toBe(location);
    expect(journal.getState()).toBe(records);
    cleanup.splice(0).forEach((run) => run());

    start();
    expect([pressed(LIST), pressed(MAP)]).toEqual(['true', 'false']);
  });
});
