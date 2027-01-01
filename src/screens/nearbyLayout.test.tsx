// Yakınımda'nın düzeni (D1-12): konum varken tek satır çip sırası, önce sonuçlar, altında konum satırı, mesafe notu ve
// günün kaydı; yenileme başarısızsa konum satırı sonuçların üstünde de durur; seçili durum çipi görünür alana gelir; konum
// yokken günün kaydı üstte. Gerçek react-dom istemcisiyle küçük DOM taklidinde denenir.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, mount, page, returnFromBackground } from './dom.testHelper';
import { KindStatusChips } from '../components/KindStatusChips';
import { MarkSheetActionsContext } from '../components/markSheetContext';
import { atlasByPlate } from '../data/atlas/index.ts';
import { unlocatedVenueCount } from '../data/atlas/nearby';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { IDLE_STATE, createLocationController, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import type { Fix } from '../lib/location/source';
import { MapViewProvider, createMapViewStore } from '../lib/mapViewState';
import { formatClockTr } from '../lib/turkish';
import { strings } from '../strings';
import { NearbyScreen } from './NearbyScreen';

const { nearby, search, discover, viewToggle } = strings;
const CENTER = { lat: 38.6748, lon: 39.2225 };
const AT = new Date(2026, 11, 22, 10, 52).getTime();
const UNLOCATED = nearby.unlocatedVenues('Elazığ', unlocatedVenueCount(23, atlasByPlate));
const LAST_FIX = nearby.lastFix(formatClockTr(AT));

const located = (overrides: Partial<LocationState> = {}, accuracy = 12, origin = CENTER): LocationState => ({
  ...IDLE_STATE,
  status: 'ready',
  position: { ...origin, accuracy, at: AT },
  ...overrides,
});

const locate = vi.fn<() => Promise<Fix>>();
let unmount: (() => void) | undefined;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
  // Yanıt vermeyen istek: "yenileniyor" görünümünde kalır.
  locate.mockReturnValue(new Promise<Fix>(() => {}));
});

afterEach(() => {
  unmount?.();
  unmount = undefined;
  vi.clearAllMocks();
  vi.useRealTimers();
});

function show(initialState: LocationState, view: 'list' | 'map' = 'list') {
  const location = createLocationController({
    source: { check: () => Promise.resolve('granted'), locate },
    initialState,
  });
  location.init = () => Promise.resolve();
  const mapView = createMapViewStore();
  mapView.setNearbyView(view);
  unmount = mount(
    <JournalProvider initialState={readyState(EMPTY_JOURNAL)}>
      <LocationProvider controller={location}>
        <MapViewProvider store={mapView}>
          <MarkSheetActionsContext.Provider value={{ openRecord: vi.fn(), openNewVisit: vi.fn(), openVisit: vi.fn() }}>
            <NearbyScreen />
          </MarkSheetActionsContext.Provider>
        </MapViewProvider>
      </LocationProvider>
    </JournalProvider>,
  );
  return location;
}

const nodes = () => page.descendants();
const byLabel = (label: string) => nodes().find((node) => node.attributes.get('aria-label') === label);
const byText = (tag: string, text: string) =>
  nodes().find((node) => node.nodeName === tag.toUpperCase() && node.textContent === text);
const classes = (node: FakeNode) => (node.attributes.get('class') ?? '').split(' ');
const press = (node: FakeNode | undefined) =>
  act(async () => {
    expect(node).toBeDefined();
    node?.dispatch('click');
  });

// Verilen öğeler belgede bu sırayla, her biri bir kez.
function expectOrder(parts: Record<string, FakeNode | undefined>) {
  const all = nodes();
  const found = Object.entries(parts).map(([name, node]) => ({ name, at: node ? all.indexOf(node) : -1 }));
  expect(found.filter(({ at }) => at < 0).map(({ name }) => name)).toEqual([]);
  expect([...found].sort((a, b) => a.at - b.at).map(({ name }) => name)).toEqual(Object.keys(parts));
}

const toggle = () => byLabel(viewToggle.label);
const lastFixLine = () => byText('span', LAST_FIX);
const note = () => byText('p', nearby.straightLine);
const daily = () => byLabel(discover.dailyListLabel);
const unlocated = () => byText('a', UNLOCATED);

describe('tür ve durum çipleri tek satırda', () => {
  const groups = () => [byLabel(search.kindLabel), byLabel(search.statusLabel)] as FakeNode[];

  it('iki etiketli grup aynı yana kaydırılan kaptadır, aralarında ayraç; gruplar küçülmez', () => {
    show(located());
    const [kind, status] = groups();
    expect([kind, status].map((node) => node.attributes.get('role'))).toEqual(['group', 'group']);
    const row = kind.parentNode as FakeNode;
    expect(status.parentNode).toBe(row);
    // Satır yatay (flex-col ve flex-wrap yok), taşan kısım kaydırılır; küçülmeyen gruplar çipleri alt satıra geçirmez.
    expect(classes(row)).toEqual(expect.arrayContaining(['flex', 'overflow-x-auto', '*:shrink-0']));
    expect(classes(row)).not.toContain('flex-col');
    expect(classes(row)).not.toContain('flex-wrap');
    const [first, divider, last, ...rest] = row.childNodes;
    expect([first, last, rest]).toEqual([kind, status, []]);
    expect(divider.attributes.get('aria-hidden')).toBe('true');
    // Odak çerçevesi kesilmesin (dikey dolgu, yüksekliği değiştirmeden); çiplerin yeri kaba göre ölçülür.
    expect(classes(row)).toEqual(expect.arrayContaining(['relative', 'py-1', '-my-1', 'px-margin', 'scroll-px-margin']));
    expect(classes(divider)).toEqual(expect.arrayContaining(['w-px', 'self-stretch', 'bg-divider']));
    // Yarıçap ayrı satırdadır.
    expect(byLabel(nearby.radiusLabel)?.parentNode).not.toBe(row);
  });

  it('altı çipin hepsi vardır ve çalışır', async () => {
    const location = show(located());
    const [kind, status] = groups();
    expect(kind.childNodes.map((node) => node.textContent)).toEqual(['Hepsi', 'Gezilecek', 'Mekânlar']);
    expect(status.childNodes.map((node) => node.textContent)).toEqual(['Hepsi', 'Gitmediklerim', 'İstediklerim']);
    for (const [index, value] of (['yer', 'mekan', 'all'] as const).entries()) {
      const chip = kind.childNodes[(index + 1) % 3];
      await press(chip);
      expect(location.getState().filters.kind).toBe(value);
      expect(chip.attributes.get('aria-pressed')).toBe('true');
    }
    for (const [index, value] of (['unvisited', 'wished', 'all'] as const).entries()) {
      const chip = status.childNodes[(index + 1) % 3];
      await press(chip);
      expect(location.getState().filters.status).toBe(value);
      expect(chip.attributes.get('aria-pressed')).toBe('true');
    }
  });
});

describe('konum varken sıra', () => {
  it('görünüm düğmesi, sonuçlar, haritada yeri olmayanlar, konum satırı, mesafe notu, günün kaydı', () => {
    show(located({}, 1500));
    expectOrder({
      radius: byLabel(nearby.radiusLabel),
      kind: byLabel(search.kindLabel),
      status: byLabel(search.statusLabel),
      toggle: toggle(),
      results: byLabel(nearby.listLabel),
      unlocated: unlocated(),
      lastFix: lastFixLine(),
      coarse: byText('p', nearby.coarse),
      note: note(),
      daily: daily(),
    });
    // Sonuçlardan önce konum satırından ya da günün kaydından hiçbir şey yoktur.
    const all = nodes();
    const before = all.slice(0, all.indexOf(byLabel(nearby.listLabel) as FakeNode)).map((node) => node.textContent);
    for (const text of [LAST_FIX, nearby.refresh, nearby.coarse, discover.dailyLabel]) {
      expect(before, text).not.toContain(text);
    }
  });

  it('yarıçapta kayıt yokken de konum satırı ve günün kaydı altta', () => {
    show(located({}, 12, { lat: 0, lon: 0 }));
    expectOrder({
      toggle: toggle(),
      empty: byText('h2', nearby.emptyTitle),
      lastFix: lastFixLine(),
      note: note(),
      daily: daily(),
    });
  });

  it('süzgeçle sonuç yokken de konum satırı ve günün kaydı altta', () => {
    show(located({ filters: { kind: 'all', status: 'wished' } }));
    expectOrder({
      toggle: toggle(),
      empty: byText('h2', nearby.emptyFiltered),
      unlocated: unlocated(),
      lastFix: lastFixLine(),
      note: note(),
      daily: daily(),
    });
  });

  it('harita görünümünde de konum satırı ve günün kaydı altta', () => {
    show(located(), 'map');
    expect(byLabel(nearby.listLabel)).toBeUndefined();
    expectOrder({
      toggle: toggle(),
      map: nodes().find((node) => node.attributes.has('data-map-position')),
      unlocated: unlocated(),
      lastFix: lastFixLine(),
      note: note(),
      daily: daily(),
    });
  });

  it('yaklaşık konum uyarısı mesafe notuyla aynı alt bölümdedir', () => {
    show(located({}, 1500));
    const footer = note()?.parentNode as FakeNode;
    expect(footer.nodeName).toBe('FOOTER');
    expect(footer.descendants()).toContain(byText('p', nearby.coarse));
    expect(footer.descendants()).toContain(lastFixLine());
  });
});

const FIX: Fix = { ...CENTER, accuracy: 12 };
const FAILED = nearby.refreshFailed(formatClockTr(AT));

// Sıradaki konum isteği; testin kendisi sonuçlandırır.
function nextFix() {
  let resolve!: (fix: Fix) => void;
  let reject!: (error: Error) => void;
  locate.mockReturnValueOnce(
    new Promise<Fix>((done, failed) => {
      resolve = done;
      reject = failed;
    }),
  );
  return {
    succeed: () => act(async () => resolve(FIX)),
    fail: () => act(async () => reject(new Error('yok'))),
  };
}

const buttons = (text: string) => nodes().filter((node) => node.nodeName === 'BUTTON' && node.textContent === text);
const results = () => byLabel(nearby.listLabel) as FakeNode;
// Bir konum satırının metni, sonuçların üstünde ve altında kaçar kez, hangisi durum olarak.
function lines(text: RegExp, anchor: FakeNode = results()) {
  const all = nodes();
  const found = all.filter((node) => (node.nodeName === 'P' || node.nodeName === 'SPAN') && text.test(node.textContent));
  // Düğmeli satırda metin <span> içindedir; satırın <p> öğesi de aynı metni taşır, bir kez sayılır.
  const own = found.filter((node) => !found.includes(node.parentNode as FakeNode));
  const side = (above: boolean) =>
    own
      .filter((node) => all.indexOf(node) < all.indexOf(anchor) === above)
      .map((node) => ((node.nodeName === 'P' ? node : node.parentNode)?.attributes.get('role') === 'status' ? 'status' : 'düz'));
  return { above: side(true), below: side(false) };
}
const fixLines = (anchor?: FakeNode) => lines(/^Son konum: /, anchor);
const failedLines = (anchor?: FakeNode) => lines(/^Konum yenilenemedi/, anchor);
const refreshingLines = (anchor?: FakeNode) => lines(/^Konum yenileniyor/, anchor);
const NONE = { above: [], below: [] };
// "Konum yenileniyor…" metnini taşıyan durum bölgeleri (geri al çubuğunun bölgesi sayılmaz).
const statusCount = () =>
  nodes().filter((node) => node.attributes.get('role') === 'status' && node.textContent === nearby.refreshing).length;

describe('konum satırı: olağan hâlde yalnız altta', () => {
  it('ready: "Son konum" yalnız altta, mesafe notuyla aynı bölümde', () => {
    show(located());
    expect(fixLines()).toEqual({ above: [], below: ['düz'] });
    expect(failedLines()).toEqual(NONE);
    expect(note()?.parentNode?.descendants()).toContain(lastFixLine());
  });

  it('ready → locating: yalnız altta ve durum olarak; üst blok çıkmaz', async () => {
    show(located());
    const request = nextFix();
    await press(byText('button', nearby.refresh));
    expect(refreshingLines()).toEqual({ above: [], below: ['status'] });
    expect(statusCount()).toBe(1);
    await request.succeed();
    expect(refreshingLines()).toEqual(NONE);
    expect(failedLines()).toEqual(NONE);
    expect(fixLines().above).toEqual([]);
  });

  it('ilk çizim "locating" ise üst blok yok', () => {
    show(located({ status: 'locating' }));
    expect(refreshingLines()).toEqual({ above: [], below: ['status'] });
  });

  it('alttaki "Yenile" başarısız olursa alttaki satır yerinde kalıp başarısızlığı gösterir', async () => {
    show(located());
    const request = nextFix();
    await press(byText('button', nearby.refresh));
    const footer = note()?.parentNode as FakeNode;
    await request.fail();
    expect(failedLines()).toEqual({ above: ['düz'], below: ['düz'] });
    expect(footer.descendants().map((node) => node.textContent)).toEqual(expect.arrayContaining([nearby.retry]));
  });

  it('uygulamaya dönüşte yenileme başarısızsa satır sonuçların üstünde de çıkar', async () => {
    show(located());
    const request = nextFix();
    await returnFromBackground(() => {});
    expect(locate).toHaveBeenCalledTimes(1);
    expect(refreshingLines()).toEqual({ above: [], below: ['status'] });
    await request.fail();
    expect(failedLines()).toEqual({ above: ['düz'], below: ['düz'] });
  });
});

describe('konum satırı: yenileme başarısızken üstte de', () => {
  it.each(['error', 'off'] as const)('%s: üstte ve altta birer kez; uyarı yalnız altta', (status) => {
    show(located({ status }, 1500));
    expect(failedLines()).toEqual({ above: ['düz'], below: ['düz'] });
    expect(fixLines()).toEqual(NONE);
    expectOrder({
      toggle: toggle(),
      line: byText('span', FAILED),
      retry: byText('button', nearby.retry),
      results: results(),
      coarse: byText('p', nearby.coarse),
      note: note(),
      daily: daily(),
    });
    expect(nodes().filter((node) => node.nodeName === 'P' && node.textContent === nearby.coarse)).toHaveLength(1);
    expect(note()?.parentNode?.descendants()).toContain(byText('p', nearby.coarse));
  });

  it.each([
    ['error', 'üstteki', 0],
    ['error', 'alttaki', 1],
    ['off', 'üstteki', 0],
    ['off', 'alttaki', 1],
  ] as const)('%s: %s "Yeniden dene" konumu yeniden ister', async (status, _place, index) => {
    show(located({ status }));
    expect(buttons(nearby.retry)).toHaveLength(2);
    await press(buttons(nearby.retry)[index]);
    expect(locate).toHaveBeenCalledTimes(1);
  });

  it('off: konum açılıp dönülünce, konum tazeyse satır üstten kalkar ve alttaki olağan hâline döner', async () => {
    vi.setSystemTime(AT + 30_000);
    show(located({ status: 'off', errorKind: 'off' }));
    expect(failedLines()).toEqual({ above: ['düz'], below: ['düz'] });
    await returnFromBackground(() => {});
    expect(failedLines()).toEqual(NONE);
    expect(fixLines()).toEqual({ above: [], below: ['düz'] });
    expect(buttons(nearby.refresh)).toHaveLength(1);
    expect(buttons(nearby.retry)).toHaveLength(0);
    expect(locate).not.toHaveBeenCalled();
  });

  it('error: taze konumla dönüşte satır üstte ve altta kalır', async () => {
    vi.setSystemTime(AT + 30_000);
    show(located({ status: 'error', errorKind: 'timeout' }));
    await returnFromBackground(() => {});
    expect(failedLines()).toEqual({ above: ['düz'], below: ['düz'] });
    expect(locate).not.toHaveBeenCalled();
  });

  it('başarısız → locating: üst blok durur; iki "Konum yenileniyor…"dan yalnız üstteki durumdur', async () => {
    show(located({ status: 'error' }));
    nextFix();
    await press(buttons(nearby.retry)[0]);
    expect(refreshingLines()).toEqual({ above: ['status'], below: ['düz'] });
    expect(statusCount()).toBe(1);
  });

  it('başarılı yenilemede üst blok kalkar; sonraki olağan denemede çıkmaz, başarısız olunca yine durur', async () => {
    show(located({ status: 'error' }));
    const first = nextFix();
    await press(buttons(nearby.retry)[0]);
    await first.succeed();
    expect(failedLines()).toEqual(NONE);
    expect(refreshingLines()).toEqual(NONE);
    expect(fixLines().above).toEqual([]);
    const second = nextFix();
    await press(byText('button', nearby.refresh));
    expect(refreshingLines()).toEqual({ above: [], below: ['status'] });
    await second.fail();
    expect(failedLines()).toEqual({ above: ['düz'], below: ['düz'] });
    nextFix();
    await press(buttons(nearby.retry)[1]);
    expect(refreshingLines()).toEqual({ above: ['status'], below: ['düz'] });
  });

  it.each([
    ['harita görünümü', {}, 'map', () => nodes().find((node) => node.attributes.has('data-map-position'))],
    ['yarıçapta kayıt yok', { lat: 0, lon: 0 }, 'list', () => byText('h2', nearby.emptyTitle)],
    ['süzgeçle sonuç yok', {}, 'list', () => byText('h2', nearby.emptyFiltered)],
  ] as const)('%s: başarısızken üstte ve altta, yenilenirken de', async (name, origin, view, body) => {
    const filters = name === 'süzgeçle sonuç yok' ? ({ kind: 'all', status: 'wished' } as const) : IDLE_STATE.filters;
    show(located({ status: 'error', filters }, 12, { ...CENTER, ...origin }), view);
    expect(failedLines(body())).toEqual({ above: ['düz'], below: ['düz'] });
    nextFix();
    await press(buttons(nearby.retry)[1]);
    expect(refreshingLines(body())).toEqual({ above: ['status'], below: ['düz'] });
  });
});

describe('seçili durum çipi tek satırda görünür alana gelir', () => {
  // Yerleşim yoktur: çiplerin yeri ve kabın genişliği testten verilir.
  const LEFT: Record<string, number> = { Gitmediklerim: 430, İstediklerim: 560 };
  const WIDTH: Record<string, number> = { Gitmediklerim: 125, İstediklerim: 115 };
  const FAKES = ['offsetLeft', 'offsetWidth', 'clientWidth', 'scrollLeft'] as const;

  // "Hepsi" iki grupta da vardır; durum grubununki sıranın ilerisindedir, 360 genişlikte yarım görünür.
  const isStatusAll = (node: FakeNode) =>
    node.textContent === 'Hepsi' && node.parentNode?.attributes.get('aria-label') === search.statusLabel;

  beforeEach(() => {
    Object.defineProperties(FakeNode.prototype, {
      // İlk grup kabın kenar boşluğunda (24) başlar.
      offsetLeft: { configurable: true, get(this: FakeNode) { return isStatusAll(this) ? 321 : (LEFT[this.textContent] ?? 24); } },
      offsetWidth: { configurable: true, get(this: FakeNode) { return isStatusAll(this) ? 69 : (WIDTH[this.textContent] ?? 0); } },
      clientWidth: { configurable: true, value: 360 },
      scrollLeft: { configurable: true, writable: true, value: 0 },
    });
  });

  afterEach(() => {
    for (const name of FAKES) {
      delete (FakeNode.prototype as unknown as Record<string, unknown>)[name];
    }
  });

  const row = () => byLabel(search.statusLabel)?.parentNode as FakeNode & { scrollLeft: number };
  const statusChip = (text: string) => byLabel(search.statusLabel)?.childNodes.find((node) => node.textContent === text);
  const withStatus = (status: 'all' | 'unvisited' | 'wished') => located({ filters: { kind: 'all', status } });

  it.each([
    // 560 + 115 + 24 - 360 ve 430 + 125 + 24 - 360.
    ['wished', 339],
    ['unvisited', 219],
    ['all', 0],
  ] as const)('ilk çizim, durum %s: yatay kaydırma %i', (status, expected) => {
    const scrolled = vi.spyOn(FakeNode.prototype, 'scrollIntoView');
    show(withStatus(status));
    expect(row().scrollLeft).toBe(expected);
    // Dikey kaydırma yapılmaz.
    expect(scrolled).not.toHaveBeenCalled();
    scrolled.mockRestore();
  });

  it('süzgeç değişince gerektiği kadar kayar; çip zaten görünürse kıpırdamaz', async () => {
    show(withStatus('all'));
    await press(statusChip('İstediklerim'));
    expect(row().scrollLeft).toBe(339);
    await press(statusChip('Gitmediklerim'));
    expect(row().scrollLeft).toBe(339);
    await press(statusChip('Hepsi'));
    // "Hepsi" seçilince sıra yerinde kalır.
    expect(row().scrollLeft).toBe(339);
    // Çipin solunda kalacak kadar kaydırılmış sıra geri gelir: 430 - 24.
    row().scrollLeft = 500;
    await press(statusChip('Gitmediklerim'));
    expect(row().scrollLeft).toBe(406);
  });

  it('seçili durumun çipi sırada yoksa hata vermez, sıra kaymaz', () => {
    unmount = mount(
      <KindStatusChips
        filters={{ kind: 'all', status: 'wished' }}
        kinds={['all']}
        statuses={['all', 'unvisited']}
        onKind={vi.fn()}
        onStatus={vi.fn()}
        singleRow
      />,
    );
    expect(row().scrollLeft).toBe(0);
  });
});

describe('konum yokken günün kaydı üstte, durum bloğu altında', () => {
  it.each([
    ['prompt', 'h2', nearby.prompt.title],
    ['denied', 'h2', nearby.denied.title],
    ['off', 'h2', nearby.off.title],
    ['error', 'h2', nearby.error.title],
    ['locating', 'p', nearby.locating],
  ] as const)('%s', (status, tag, text) => {
    show({ ...IDLE_STATE, status });
    expectOrder({ title: byText('h1', nearby.title), daily: daily(), state: byText(tag, text) });
    expect(toggle()).toBeUndefined();
    expect(note()).toBeUndefined();
  });

  it('açılış yoklaması: yalnızca günün kaydı', () => {
    show(IDLE_STATE);
    expectOrder({ title: byText('h1', nearby.title), daily: daily() });
    expect(toggle()).toBeUndefined();
    expect(note()).toBeUndefined();
  });
});
