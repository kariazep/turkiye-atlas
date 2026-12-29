// Harita bileşeninin dokunma, odak, duyuru ve bellek davranışı: gerçek react-dom istemcisi küçük DOM taklidiyle çalışır.
import { act, useLayoutEffect, useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, page, type FakeNode } from '../screens/dom.testHelper';
import { atlasByPlate } from '../data/atlas';
import { venueCount } from '../data/atlas/atlasCount.testHelper';
import type { AtlasRecordRef } from '../data/atlas/lookup';
import { createDistrictReader, type DistrictReader } from '../data/districtMap';
import { createJournalController, readyState, type JournalController } from '../lib/journal/controller';
import { isVisited } from '../lib/journal/model';
import { JournalProvider, useJournal } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { provinceBaseBox } from '../lib/map/items';
import { frameFor, type Box } from '../lib/map/view';
import { MapViewProvider, createMapViewStore, type MapViewStore } from '../lib/mapViewState';
import { NavigationProvider } from '../lib/navigation';
import { closeOpenOverlay } from '../lib/overlay';
import { strings } from '../strings';
import { MapView, type MapEntry } from './MapView';
import { MarkSheetProvider } from './MarkSheet';
import { RecordRow } from './RecordRow';

const files = vi.hoisted(() => ({ reader: undefined as DistrictReader | undefined }));
vi.mock('../data/districts', () => ({
  loadDistricts: (plate: number) => files.reader?.load(plate),
  peekDistricts: (plate: number) => files.reader?.peek(plate),
}));

// Atlas kayıtlarına bağlı beklentiler (Elazığ, Gezilecek); içerik değişince yalnızca burası güncellenir.
const BASE = '27 KAYIT · 5 İŞARET';
const FIRST = '16 KAYIT · 3 İŞARET';
const SECOND = '14 KAYIT · 4 İŞARET';
const CENTER = '16 kayıt, yaklaş';
const INNER = '14 kayıt, yaklaş';
// Listelenen küme dördüncü düzeydedir: INNER'dan sonra bu iki kümeye de yaklaşılır (ikinci düzeydekiler listelenmez).
const DEEPEST = ['11 kayıt, yaklaş', '8 kayıt, yaklaş'];
const LISTED = '8 KAYIT · 6 İŞARET';
const HERE = '2 kayıt, listele';
const PIN = 'Golan Kaplıcaları, Kaplıca, gitmedim';
const PIN_NAME = 'Golan Kaplıcaları';
const PIN_ID = '23-golan-kaplicalari';

const { zoomOut, wholeProvince, selectedLabel, hereLabel } = strings.mapView;
const places = atlasByPlate[23].places;
const venues = atlasByPlate[47].venues;
const box = provinceBaseBox(23, []);
const frame = frameFor(box);

interface View {
  contextKey: string;
  unvisitedOnly: boolean;
  always: boolean;
  baseBox: Box;
  records: AtlasRecordRef[];
  mapId: string;
  onPress?: () => void;
}
const START: View = {
  contextKey: 'a',
  unvisitedOnly: false,
  always: false,
  baseBox: box,
  records: places.map((record) => ({ type: 'yer', record })),
  mapId: 'il/23/gezilecek',
};
let change: (patch: Partial<View>) => void;

function Host({ initial }: { initial: View }) {
  const [view, setView] = useState(initial);
  const { journal } = useJournal();
  const toggleRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    change = (patch) => act(() => setView((old) => ({ ...old, ...patch })));
  }, []);
  const shown = view.records.filter(({ type, record }) => !view.unvisitedOnly || !isVisited(journal, type, record.id));
  return (
    <main tabIndex={-1}>
      <button ref={toggleRef}>Görünüm</button>
      <MapView
        mapId={view.mapId}
        contextKey={view.contextKey}
        entries={shown.map((found): MapEntry => ({ plate: 23, found }))}
        renderRow={({ plate, found: { type, record } }) => (
          <RecordRow to={{ name: 'record', plate, type, id: record.id }} name={record.name} meta="" markable />
        )}
        baseBox={view.baseBox}
        frame={frame}
        ground={{ type: 'province', plate: 23 }}
        baseButton={{ label: wholeProvince, always: view.always, onPress: view.onPress }}
        returnFocusRef={toggleRef}
      />
    </main>
  );
}

let cleanup: (() => void)[] = [];
let controller: JournalController;

function start(patch: Partial<View> = {}, store: MapViewStore = createMapViewStore()) {
  controller = createJournalController({
    storage: createJournalStorage(createMemoryAdapter()),
    initialState: readyState({ schemaVersion: 4, entries: {} }),
  });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <MapViewProvider store={store}>
        <NavigationProvider>
          <MarkSheetProvider>
            <Host initial={{ ...START, ...patch }} />
          </MarkSheetProvider>
        </NavigationProvider>
      </MapViewProvider>
    </JournalProvider>,
  );
  cleanup.push(unmount, controller.dispose);
  return { store, unmount: () => cleanup.splice(cleanup.indexOf(unmount), 1).forEach((run) => run()) };
}

beforeEach(() => {
  files.reader = createDistrictReader({});
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

const nameOf = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
const buttons = () => page.descendants().filter((node) => node.nodeName === 'BUTTON');
const names = () => buttons().map(nameOf);
function button(name: string): FakeNode {
  const found = buttons().filter((node) => nameOf(node) === name);
  expect(found.length, name).toBeGreaterThan(0);
  return found[0];
}
const tap = (name: string) =>
  act(async () => {
    const node = button(name);
    node.focus();
    node.dispatch('click');
  });
const live = () => page.descendants().find((node) => node.attributes.get('aria-live') === 'polite')?.textContent;
const text = () => page.body.textContent;
const rows = () => page.descendants().filter((node) => node.nodeName === 'LI');
const focused = () => nameOf(page.activeElement);

describe('yaklaşma', () => {
  it('kümeye dokununca harita yaklaşır, sayı duyurulur, odak “Uzaklaş”a geçer; “Uzaklaş” geri döner', async () => {
    start();
    expect(live()).toBe('');
    expect(names()).not.toContain(zoomOut);
    expect(names()).not.toContain(wholeProvince);

    await tap(CENTER);
    expect(text()).toContain(FIRST);
    expect(live()).toBe(FIRST);
    expect(names()).toEqual(expect.arrayContaining([zoomOut, wholeProvince]));
    expect(focused()).toBe(zoomOut);

    await tap(INNER);
    expect(live()).toBe(SECOND);
    expect(focused()).toBe(zoomOut);

    await tap(zoomOut);
    expect(live()).toBe(FIRST);
    expect(focused()).toBe(zoomOut);

    await tap(zoomOut);
    expect(live()).toBe(BASE);
    expect(names()).not.toContain(zoomOut);
    expect(names()).not.toContain(wholeProvince);
    expect(focused()).toBe('Görünüm');
  });

  it('taban düğmesi bütün düzeyleri kapatır ve çağıranın işini yapar; istenmişse tabanda da kalır', async () => {
    const onPress = vi.fn();
    start({ onPress });
    await tap(CENTER);
    await tap(INNER);
    await tap(wholeProvince);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(live()).toBe(BASE);
    expect(focused()).toBe('Görünüm');

    change({ always: true });
    await tap(CENTER);
    await tap(wholeProvince);
    expect(names()).toContain(wholeProvince);
    expect(focused()).toBe(wholeProvince);
    await tap(CENTER);
    await tap(zoomOut);
    expect(names()).toContain(wholeProvince);
    expect(focused()).toBe('Görünüm');
  });
});

describe('seçim', () => {
  it('iğneye dokununca satırı altta çıkar, odak iğnede kalır; yeniden dokununca kalkar', async () => {
    start();
    await tap(PIN);
    expect(button(PIN).attributes.get('aria-pressed')).toBe('true');
    expect(text()).toContain(selectedLabel);
    expect(rows()).toHaveLength(1);
    const link = rows()[0].querySelector('a');
    expect(link?.attributes.get('href')).toBe(`#/il/23/yer/${PIN_ID}`);
    expect(focused()).toBe(PIN);
    expect(live()).toBe('');
    await tap(PIN);
    expect(button(PIN).attributes.get('aria-pressed')).toBe('false');
    expect(rows()).toEqual([]);
    expect(text()).not.toContain(selectedLabel);
  });

  it('yaklaşma değişince seçim kalkar', async () => {
    start();
    await tap(PIN);
    await tap(CENTER);
    expect(rows()).toEqual([]);
    await tap(zoomOut);
    expect(rows()).toEqual([]);
  });

  it('dar küme yaklaşmaz, kayıtlarını ada göre listeler; başka işaret, yeniden dokunuş ve “Uzaklaş” listeyi kapatır', async () => {
    start();
    await tap(CENTER);
    await tap(INNER);
    for (const name of DEEPEST) {
      await tap(name);
    }
    await tap(HERE);
    expect(text()).toContain(LISTED);
    expect(text()).toContain(hereLabel(2));
    expect(button(HERE).attributes.get('aria-expanded')).toBe('true');
    expect(focused()).toBe(HERE);
    const listed = rows().map((row) => row.querySelector('a')?.textContent ?? '');
    expect(listed).toHaveLength(2);
    expect(listed).toEqual([...listed].sort((a, b) => a.localeCompare(b, 'tr')));

    await tap(HERE);
    expect(button(HERE).attributes.get('aria-expanded')).toBe('false');
    expect(rows()).toEqual([]);
    expect(focused()).toBe(HERE);

    await tap(HERE);
    const pin = names().find((name) => name.endsWith('gitmedim')) as string;
    await tap(pin);
    expect(text()).toContain(selectedLabel);
    expect(text()).not.toContain(hereLabel(2));
    await tap(HERE);
    await tap(zoomOut);
    expect(rows()).toEqual([]);
  });

  it('defterde işaretlenince iğne yeniden çizilir', async () => {
    start();
    await act(async () => controller.addVisit('yer', PIN_ID));
    expect(names()).toContain(`${PIN_NAME}, Kaplıca, gittim`);
  });

  it('satırdan işaretlenen kayıt süzgeçten düşerse seçim kalkar, yaklaşma durur, odak ana bölgeye geçer', async () => {
    start({ unvisitedOnly: true });
    await tap(CENTER);
    const pin = names().find((name) => name.endsWith('gitmedim')) as string;
    await tap(pin);
    const [name] = pin.split(', ');
    await tap(strings.mark.markLabel(name));
    const id = places.find((place) => place.name === name)?.id as string;
    await act(async () => controller.addVisit('yer', id));
    expect(rows()).toEqual([]);
    expect(names()).toContain(zoomOut);
    expect(text()).toMatch(/15 KAYIT · \d İŞARET/);
    await act(async () => {
      closeOpenOverlay();
      vi.advanceTimersByTime(1000);
    });
    expect(page.activeElement.nodeName).toBe('MAIN');
  });
});

describe('konumsuz kayıtlar', () => {
  it('düğme satırları açar ve kapatır', async () => {
    start({ records: venues.map((record) => ({ type: 'mekan', record })) });
    const { unlocated } = venueCount(47);
    expect(unlocated).toBeGreaterThan(0);
    const label = strings.mapView.unlocated(unlocated);
    await tap(label);
    expect(button(label).attributes.get('aria-expanded')).toBe('true');
    expect(rows()).toHaveLength(unlocated);
    await tap(label);
    expect(rows()).toEqual([]);
  });
});

describe('yaklaşmanın ömrü', () => {
  it('bağlam değişince yığın, seçim ve duyuru boşalır; eski bağlam geri gelince dirilmez', async () => {
    start();
    await tap(CENTER);
    change({ contextKey: 'b' });
    expect(text()).toContain(BASE);
    expect(live()).toBe('');
    change({ contextKey: 'a' });
    expect(text()).toContain(BASE);
    expect(live()).toBe('');
  });

  it('bağlam aynıyken kayıtlar ya da taban kutu değişirse yaklaşma korunur', async () => {
    start();
    await tap(CENTER);
    change({ baseBox: { ...box, minX: box.minX - 20 }, records: START.records.filter(({ record }) => record.id !== PIN_ID) });
    expect(text()).toContain(FIRST);
    expect(live()).toBe(FIRST);
  });

  it('ekran yeniden kurulunca yaklaşma ve seçim depodan gelir; yeni depo boştur, haritalar birbirinden ayrıdır', async () => {
    const { store, unmount } = start();
    await tap(CENTER);
    const pin = names().find((name) => name.endsWith('gitmedim')) as string;
    await tap(pin);
    unmount();

    const again = start({}, store);
    expect(text()).toContain(FIRST);
    expect(button(pin).attributes.get('aria-pressed')).toBe('true');
    expect(live()).toBe('');
    again.unmount();

    start({ mapId: 'il/23/mekanlar' }, store).unmount();
    start();
    expect(text()).toContain(BASE);
  });
});

describe('ilçe çizimi', () => {
  it('yüklenince boş çerçevenin yerine işaretler, sayı ve ölçek gelir; o ana dek satırları boştur', async () => {
    const shape = { name: 'Palu', d: 'M560 200L600 200L600 230Z', lx: 580, ly: 205 };
    const sample = { plate: 23, source: 'x', osmBase: 'x', outline: shape.d, districts: [shape] };
    let finish = () => {};
    const file = new Promise((resolve) => (finish = () => resolve(sample)));
    files.reader = createDistrictReader({ './districts/23.json': () => file });
    start();
    const scale = () => page.descendants().find((node) => node.attributes.has('data-map-scale'))?.textContent;
    expect(names()).not.toContain(CENTER);
    expect(text()).not.toMatch(/\d+ KAYIT · \d+ İŞARET/);
    expect(scale()).toBe('\u00a0');
    await act(async () => finish());
    expect(names()).toContain(CENTER);
    expect(text()).toMatch(/\d+ KAYIT · \d+ İŞARET/);
    expect(scale()).toMatch(/km/);
    expect(text()).toContain(strings.mapView.districtSource);
  });
});
