// Defterim'in iki bölümü, sayaçları ve tür çipleri; öteki listelerde ziyaret sayısı ve ilin istek sayısı.
// Ortamda DOM yok: ekran durağan çizilir; düğmelerin işleyicileri JSX üretilirken yakalanıp doğrudan çağrılır.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chipClass } from '../components/Chip';
import { FilterSheet } from '../components/FilterSheet';
import { MarkSheetActionsContext, type MarkSheetActions } from '../components/markSheetContext';
import { startVisit } from '../components/markSheetLogic';
import { ViewToggle } from '../components/ViewToggle';
import { atlasByPlate } from '../data/atlas/index.ts';
import { getAtlas } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { createJournalController, readyState, type JournalController } from '../lib/journal/controller';
import type { JournalRecord } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import {
  INITIAL_JOURNAL_VIEW,
  JournalViewProvider,
  createJournalViewStore,
  type JournalViewStore,
} from '../lib/journalViewState';
import { IDLE_STATE, RADIUS_OPTIONS, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { type StatusFilter } from '../lib/search';
import { DEFAULT_ATLAS_FILTERS, filterScope } from '../lib/searchFilters';
import { SearchProvider, createSearchStore } from '../lib/searchState';
import { JournalScreen } from './JournalScreen';
import { MapScreen } from './MapScreen';
import { NearbyScreen } from './NearbyScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { SearchScreen } from './SearchScreen';

type Props = Record<string, unknown>;
const jsx = vi.hoisted(() => ({ elements: [] as { type: string; props: Record<string, unknown> }[] }));

vi.mock('react/jsx-dev-runtime', async (importOriginal) => {
  const original = await importOriginal<typeof import('react/jsx-dev-runtime')>();
  const jsxDEV: typeof original.jsxDEV = (type, props, ...rest) => {
    if (typeof type === 'string') {
      jsx.elements.push({ type, props: props as Record<string, unknown> });
    }
    return original.jsxDEV(type, props, ...rest);
  };
  return { ...original, jsxDEV };
});

const NOW = new Date(2026, 11, 22, 15, 30);
const elazig = provinces[22] as Province;
const atlas = getAtlas(23, atlasByPlate) as AtlasFile;
const [PLACE, PLACE_2, PLACE_3] = atlas.places;
const [FOOD, FOOD_2] = atlas.foods;
const [VENUE] = atlas.venues;

type Entries = Record<string, JournalRecord>;
const controllers: JournalController[] = [];

function open(entries: Entries = {}): JournalController {
  const controller = createJournalController({
    storage: createJournalStorage(createMemoryAdapter(), () => NOW),
    now: () => NOW,
    initialState: readyState({ schemaVersion: 4, entries }),
  });
  controllers.push(controller);
  return controller;
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});

afterEach(() => {
  for (const controller of controllers.splice(0)) {
    controller.dispose();
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function esc(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}

const openRecord = vi.fn<MarkSheetActions['openRecord']>();

function render(node: ReactNode, controller: JournalController, view: JournalViewStore = createJournalViewStore()): string {
  jsx.elements.length = 0;
  return renderToStaticMarkup(
    <JournalProvider controller={controller}>
      <JournalViewProvider store={view}>
        <MarkSheetActionsContext.Provider value={{ openRecord, openNewVisit: vi.fn(), openVisit: vi.fn() }}>
          {node}
        </MarkSheetActionsContext.Provider>
      </JournalViewProvider>
    </JournalProvider>,
  );
}

const journalScreen = (controller: JournalController, view?: JournalViewStore) => render(<JournalScreen />, controller, view);

function click(match: (props: Props) => boolean) {
  const found = jsx.elements.filter((item) => item.type === 'button' && match(item.props));
  expect(found).toHaveLength(1);
  (found[0].props.onClick as () => void)();
}

const clickText = (text: string) => click((props) => props.children === text);

// Seçili çipin yazısı.
function selected(markup: string, group: string): string[] {
  const body = new RegExp(`<div role="group" aria-label="${group}"[^>]*>([\\s\\S]*?)</div>`).exec(markup)?.[1] ?? '';
  return [...body.matchAll(/<button [^>]*aria-pressed="true"[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);
}

// Ek bilgi satırı; her listede alt satıra geçer.
const META = /<span class="font-sans text-meta text-ink-muted wrap-anywhere">([^<]*)</;

interface Row {
  name: string;
  meta: string;
  text: string | undefined;
}

function rows(markup: string, label: string): Row[] | null {
  const body = new RegExp(`<ul aria-label="${label}"[^>]*>([\\s\\S]*?)</ul>`).exec(markup)?.[1];
  if (body === undefined) {
    return null;
  }
  return body.split('</li>').slice(0, -1).map((item) => ({
    name: /<span class="font-serif[^"]*">([^<]*)</.exec(item)?.[1] ?? '',
    meta: META.exec(item)?.[1] ?? '',
    text: /<span class="line-clamp-2[^"]*">([^<]*)</.exec(item)?.[1],
  }));
}

const visitedRows = (markup: string) => rows(markup, 'İşaretlediklerin');
const wishedRows = (markup: string) => rows(markup, 'İstediklerim');
const names = (list: Row[] | null) => list?.map((row) => row.name);

function counters(markup: string): [string, string][] {
  return [...markup.matchAll(/<dt [^>]*>([^<]*)<\/dt><dd [^>]*>(\d+)<\/dd>/g)].map((m) => [m[1], m[2]]);
}

// İki gidilen (biri iki kez, puanlı), iki istekli; ayrıca atlasta bulunmayan ve "Ne alınır" anahtarlı kayıtlar.
const MIXED: Entries = {
  [`yer:${PLACE.id}`]: {
    visits: [
      { date: '2026-08-14', note: 'yeni not' },
      { date: '2025-05-03', rating: 4, note: 'eski not' },
    ],
  },
  [`lezzet:${FOOD.id}`]: { visits: [{ date: '2026-10-05' }] },
  [`yer:${PLACE_2.id}`]: { wish: '2026-12-01' },
  [`mekan:${VENUE.id}`]: { wish: '2026-12-20' },
  'yer:23-kaldirilan-yer': { visits: [{ date: '2026-12-21' }] },
  'lezzet:23-kaldirilan-lezzet': { wish: '2026-12-21' },
  'alinir:23-bir-sey': { visits: [{ date: '2026-12-21' }] },
  'alinir:23-baska-sey': { wish: '2026-12-21' },
};

describe('üst etiket ve sayaçlar', () => {
  it('işaret ve istek sayısı; beş sayaç; “Ne alınır” ve atlasta bulunmayan kayıtlar hiçbir yere girmez', () => {
    const view = createJournalViewStore();
    const markup = journalScreen(open(MIXED), view);
    expect(markup).toContain('>2 İŞARET · 2 İSTEK</p>');
    expect(counters(markup)).toEqual([
      ['Yer', '1'],
      ['Lezzet', '1'],
      ['Mekân', '0'],
      ['İl', '1'],
      ['İstek', '2'],
    ]);
    // Sütun sayısı sabit değildir: büyütülmüş yazıda sayaç adları sözcük içinden bölünmek yerine alt satıra geçer.
    const grid = /<dl [^>]*class="([^"]*)"/.exec(markup)?.[1].split(' ') ?? [];
    expect(grid).toEqual(expect.arrayContaining(['grid', 'grid-cols-counters', 'gap-1', 'text-meta']));
    expect(grid.filter((name) => /^grid-cols-\d/.test(name))).toEqual([]);
    expect(visitedRows(markup)).toHaveLength(2);
    view.setSection('wished');
    expect(wishedRows(journalScreen(open(MIXED), view))).toHaveLength(2);
  });

  it('sayaçlar tür çipiyle değişmez', () => {
    const view = createJournalViewStore();
    const before = counters(journalScreen(open(MIXED), view));
    view.setKind('mekan');
    expect(counters(journalScreen(open(MIXED), view))).toEqual(before);
  });
});

describe('bölüm seçici', () => {
  const wishOnly: Entries = { [`yer:${PLACE.id}`]: { wish: '2026-12-01' } };

  it('açılışta “Gittiklerim”; gidilen yok ve istek varsa “İstediklerim”', () => {
    expect(selected(journalScreen(open(MIXED)), 'Bölüm')).toEqual(['Gittiklerim']);
    expect(selected(journalScreen(open()), 'Bölüm')).toEqual(['Gittiklerim']);
    const markup = journalScreen(open(wishOnly));
    expect(selected(markup, 'Bölüm')).toEqual(['İstediklerim']);
    expect(names(wishedRows(markup))).toEqual([esc(PLACE.name)]);
  });

  it('yalnızca atlasta bulunmayan bir kayıt gidilmişse yine “İstediklerim” açılır', () => {
    const entries = { ...wishOnly, 'yer:23-kaldirilan-yer': { visits: [{ date: '2026-12-21' }] } };
    expect(selected(journalScreen(open(entries)), 'Bölüm')).toEqual(['İstediklerim']);
  });

  it('dokunulan bölüm ve tür başka ekrana gidip dönünce korunur; defter değişse de seçim kalır', () => {
    const controller = open(MIXED);
    const view = createJournalViewStore();
    journalScreen(controller, view);
    clickText('İstediklerim');
    journalScreen(controller, view);
    clickText('Mekânlar');
    const before = journalScreen(controller, view);
    render(<ProvinceScreen province={elazig} section="gezilecek" />, controller, view);
    const after = journalScreen(controller, view);
    expect(after).toBe(before);
    expect(selected(after, 'Bölüm')).toEqual(['İstediklerim']);
    expect(selected(after, 'Tür')).toEqual(['Mekânlar']);
    // Gidilen yokken de kullanıcının seçtiği "Gittiklerim" açık kalır.
    clickText('Gittiklerim');
    expect(selected(journalScreen(open(wishOnly), view), 'Bölüm')).toEqual(['Gittiklerim']);
  });

  it('seçim tarayıcı deposuna yazılmaz; yeni açılışta sıfırdan başlar', () => {
    const storage = { setItem: vi.fn(), getItem: vi.fn() };
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('sessionStorage', storage);
    const view = createJournalViewStore();
    journalScreen(open(MIXED), view);
    clickText('İstediklerim');
    expect(view.getState()).toEqual({ section: 'wished', kind: 'all', listKind: null, trips: { mode: 'timeline', month: null, rowLimit: 60 }, tripRows: {} });
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(createJournalViewStore().getState()).toEqual(INITIAL_JOURNAL_VIEW);
    expect(INITIAL_JOURNAL_VIEW).toEqual({ section: null, kind: 'all', listKind: null, trips: { mode: 'timeline', month: null, rowLimit: 60 }, tripRows: {} });
  });

  it('depo yalnızca değişiklikte haber verir', () => {
    const view = createJournalViewStore();
    const listener = vi.fn();
    const unsubscribe = view.subscribe(listener);
    view.setSection('visited');
    view.setSection('visited');
    view.setKind('all');
    view.setKind('yer');
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    view.setKind('all');
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('ek bilgi satırı', () => {
  const metaClasses = (markup: string) =>
    [...markup.matchAll(/<span class="([^"]*text-meta text-ink-muted[^"]*)">[^<]* · [^<]*</g)].map((m) => m[1].split(' '));

  it("Defterim'in iki bölümünde kesilmez, alt satıra geçer", () => {
    for (const section of ['visited', 'wished'] as const) {
      const view = createJournalViewStore();
      view.setSection(section);
      const classes = metaClasses(journalScreen(open(MIXED), view));
      expect(classes).toHaveLength(2);
      for (const names of classes) {
        expect(names).not.toContain('truncate');
      }
    }
  });

  it('il sayfası, Yakınımda ve Ara satırlarında da kesilmez', () => {
    const controller = open({ [`mekan:${VENUE.id}`]: { visits: [{ date: '2026-08-14' }, { date: '2026-08-15' }] } });
    const location: LocationState = {
      ...IDLE_STATE,
      status: 'ready',
      position: { lat: PLACE.lat, lon: PLACE.lon, accuracy: 12, at: NOW.getTime() },
    };
    const screens = [
      <ProvinceScreen province={elazig} section="mekanlar" />,
      <LocationProvider initialState={location}>
        <NearbyScreen />
      </LocationProvider>,
      <SearchProvider store={createSearchStore({ query: 'harput', filters: DEFAULT_ATLAS_FILTERS })}>
        <SearchScreen />
      </SearchProvider>,
    ];
    for (const screen of screens) {
      const classes = metaClasses(render(screen, controller));
      expect(classes.length).toBeGreaterThan(0);
      for (const names of classes) {
        expect(names).not.toContain('truncate');
        expect(names).toContain('wrap-anywhere');
      }
    }
  });
});

describe('Gittiklerim', () => {
  it('en yeni ziyarete göre sıralanır; ek bilgide tarih, varsa ziyaret sayısı ve puan; metin en yeni ziyaretin notu', () => {
    const list = visitedRows(
      journalScreen(open({ ...MIXED, [`yer:${PLACE_3.id}`]: { visits: [{ date: '2026-09-01', rating: 5 }] } })),
    );
    expect(list).toEqual([
      { name: esc(FOOD.name), meta: 'Elazığ · Lezzetler · 05.10.2026', text: undefined },
      { name: esc(PLACE_3.name), meta: 'Elazığ · Gezilecek · 01.09.2026 · 5/5', text: undefined },
      { name: esc(PLACE.name), meta: 'Elazığ · Gezilecek · 14.08.2026 · 2 kez · 4/5', text: 'yeni not' },
    ]);
  });
});

describe('İstediklerim', () => {
  const wished = () => {
    const view = createJournalViewStore();
    view.setSection('wished');
    return view;
  };

  it('yeniden eskiye sıralanır; ek bilgide eklendiği gün; satırda işaret sayfasını açan istek dairesi', () => {
    const markup = journalScreen(open(MIXED), wished());
    expect(wishedRows(markup)).toEqual([
      { name: esc(VENUE.name), meta: 'Elazığ · Mekânlar · eklendi 20.12.2026', text: undefined },
      { name: esc(PLACE_2.name), meta: 'Elazığ · Gezilecek · eklendi 01.12.2026', text: undefined },
    ]);
    expect(visitedRows(markup)).toBeNull();
    openRecord.mockClear();
    click((props) => props['aria-label'] === `${PLACE_2.name}: İstediklerinde, seçenekleri aç`);
    expect(openRecord.mock.calls).toEqual([['yer', PLACE_2.id]]);
  });

  it('“Gittim” denince kayıt Gittiklerim\'e geçer', () => {
    const controller = open(MIXED);
    const view = wished();
    startVisit(controller, 'yer', PLACE_2.id);
    const markup = journalScreen(controller, view);
    expect(names(wishedRows(markup))).toEqual([esc(VENUE.name)]);
    expect(markup).toContain('>3 İŞARET · 1 İSTEK</p>');
    view.setSection('visited');
    expect(visitedRows(journalScreen(controller, view))?.[0]).toMatchObject({
      name: esc(PLACE_2.name),
      meta: 'Elazığ · Gezilecek · 22.12.2026',
    });
  });

  it('istek hiç yokken kendi boş durumu; tür çipi seçiliyken de', () => {
    const view = wished();
    for (const kind of ['all', 'yer'] as const) {
      view.setKind(kind);
      const markup = journalScreen(open(), view);
      expect(markup).toContain('>İstediklerin boş</h2>');
      expect(markup).toContain('>Gitmek ya da tatmak istediğin kaydın dairesine dokunup listene ekle.</p>');
      expect(markup).not.toContain('Bu türde kayıt yok');
      expect(markup).not.toContain('Defterin boş');
    }
  });
});

describe('tür çipleri', () => {
  const entries: Entries = {
    [`yer:${PLACE.id}`]: { visits: [{ date: '2026-08-14' }] },
    [`lezzet:${FOOD.id}`]: { visits: [{ date: '2026-08-13' }] },
    [`yer:${PLACE_2.id}`]: { wish: '2026-12-02' },
    [`lezzet:${FOOD_2.id}`]: { wish: '2026-12-01' },
  };

  it('iki listeyi de süzer; türde kayıt yoksa kısa metin', () => {
    const controller = open(entries);
    const view = createJournalViewStore();
    const markup = journalScreen(controller, view);
    expect(selected(markup, 'Tür')).toEqual(['Hepsi']);
    expect(names(visitedRows(markup))).toEqual([esc(PLACE.name), esc(FOOD.name)]);
    clickText('Lezzetler');
    expect(names(visitedRows(journalScreen(controller, view)))).toEqual([esc(FOOD.name)]);
    clickText('İstediklerim');
    expect(names(wishedRows(journalScreen(controller, view)))).toEqual([esc(FOOD_2.name)]);
    clickText('Gezilecek');
    expect(names(wishedRows(journalScreen(controller, view)))).toEqual([esc(PLACE_2.name)]);
    clickText('Mekânlar');
    for (const section of ['visited', 'wished'] as const) {
      view.setSection(section);
      const empty = journalScreen(controller, view);
      expect(empty).toContain('>Bu türde kayıt yok</p>');
      expect(visitedRows(empty) ?? wishedRows(empty)).toBeNull();
      expect(empty).not.toContain('İstediklerin boş');
      expect(empty).not.toContain('Defterin boş');
    }
  });

  it('gidilen hiç yokken tür seçiliyken de bugünkü boş defter metni', () => {
    const view = createJournalViewStore();
    view.setKind('lezzet');
    const markup = journalScreen(open(), view);
    expect(markup).toContain('>Defterin boş</h2>');
    expect(markup).not.toContain('Bu türde kayıt yok');
  });
});

describe('ortak çip görünümü', () => {
  it('Defterim, Yakınımda ve Süzgeçler sayfasının çipleri aynı sınıfları kullanır', () => {
    const controller = open(MIXED);
    const located = { ...IDLE_STATE, status: 'ready' as const, position: { lat: 38.6748, lon: 39.2225, accuracy: 10, at: 0 } };
    const noop = () => {};
    const scope = filterScope('all', 12, atlasByPlate);
    const cases: [ReactNode, number, ('paper' | 'paper-alt')?][] = [
      [<JournalScreen />, 6],
      [
        <FilterSheet
          filters={DEFAULT_ATLAS_FILTERS}
          scope={scope}
          total={1}
          actions={createSearchStore()}
          onClosing={noop}
          onClosed={noop}
        />,
        // Tür (4), durum (4), tescil ("Hepsi" ve görünenler), mevsim ve pratik bilgi (görünenler); sayfa ikinci zemindedir.
        4 + 4 + 1 + scope.visible.all.registrations.length + scope.visible.all.practical.length,
        'paper-alt',
      ],
      [
        <LocationProvider initialState={located}>
          <NearbyScreen />
        </LocationProvider>,
        // Yarıçap, tür (3) ve durum (3); görünüm düğmesi çip değildir, aşağıda ayrılır.
        RADIUS_OPTIONS.length + 6,
      ],
    ];
    const toggle = renderToStaticMarkup(<ViewToggle value="list" onChange={noop} />);
    expect(toggle.match(/<button /g)).toHaveLength(2);
    expect(render(cases[2][0], controller).split(toggle)).toHaveLength(2);
    for (const [node, count, surface] of cases) {
      const tags = [...render(node, controller).replace(toggle, '').matchAll(/<button [^>]*aria-pressed="(true|false)"[^>]*>/g)];
      expect(tags).toHaveLength(count);
      for (const [tag, pressed] of tags) {
        expect(tag).toContain(`class="${chipClass(pressed === 'true', surface)}"`);
      }
    }
    expect(chipClass(false)).toBe(
      'flex min-h-touch-min items-center rounded-full border px-3.5 font-sans text-body font-medium border-ink text-ink active:bg-paper-alt',
    );
    expect(chipClass(true)).toBe(
      'flex min-h-touch-min items-center rounded-full border px-3.5 font-sans text-body font-medium border-accent bg-accent text-on-accent',
    );
  });
});

describe('öteki listelerde ziyaret sayısı', () => {
  const twice = { visits: [{ date: '2026-08-14' }, { date: '2026-08-15' }] };
  const once = { visits: [{ date: '2026-08-14' }] };
  const metaOf = (list: Row[] | null, name: string) => list?.find((row) => row.name === esc(name))?.meta;

  it('il sayfasının üç bölümünde birden çok ziyaret ek bilginin sonuna yazılır; tek ziyarette yazılmaz', () => {
    const sections = [
      ['gezilecek', 'Gezilecek', 'yer', atlas.places],
      ['lezzetler', 'Lezzetler', 'lezzet', atlas.foods],
      ['mekanlar', 'Mekânlar', 'mekan', atlas.venues],
    ] as const;
    for (const [section, label, type, [first, second, third]] of sections) {
      const entries = {
        [`${type}:${first.id}`]: twice,
        [`${type}:${second.id}`]: once,
        [`${type}:${third.id}`]: { wish: '2026-12-01' },
      };
      const node = <ProvinceScreen province={elazig} section={section} />;
      const plain = rows(render(node, open()), label);
      const marked = rows(render(node, open(entries)), label);
      expect(metaOf(marked, first.name)).toBe(`${metaOf(plain, first.name)} · 2 kez`);
      expect(marked?.filter((row) => row.meta.includes(' kez'))).toHaveLength(1);
    }
  });

  it("Yakınımda ve Ara'da da", () => {
    const entries = { [`yer:${PLACE.id}`]: twice, [`yer:${PLACE_2.id}`]: once };
    const position = { lat: PLACE.lat ?? 0, lon: PLACE.lon ?? 0, accuracy: 10, at: 0 };
    const nearby = render(
      <LocationProvider initialState={{ ...IDLE_STATE, status: 'ready', position }}>
        <NearbyScreen />
      </LocationProvider>,
      open(entries),
    );
    expect(metaOf(rows(nearby, 'Yakındaki kayıtlar'), PLACE.name)).toMatch(/ · Elazığ · Gezilecek · 2 kez$/);
    expect(nearby.match(/ kez</g)).toHaveLength(1);
    const search = render(searchNode('marked'), open(entries));
    expect(metaOf(rows(search, 'Kayıt sonuçları'), PLACE.name)).toBe('Gezilecek · Elazığ · 2 kez');
    expect(metaOf(rows(search, 'Kayıt sonuçları'), PLACE_2.name)).toBe('Gezilecek · Elazığ');
  });
});

describe('istek sayısı öteki ekranlarda', () => {
  const progressLine = (markup: string) => /<p [^>]*>(Gezilen [^<]*)<\/p>/.exec(markup)?.[1];

  it('il ilerleme satırı istek yokken bugünkü metindir; varken sonuna istek sayısı eklenir', () => {
    const node = <ProvinceScreen province={elazig} section="gezilecek" />;
    const totals = [atlas.places.length, atlas.foods.length, atlas.venues.length];
    const base = `Gezilen 0/${totals[0]} · Tadılan 0/${totals[1]} · Mekân 0/${totals[2]}`;
    expect(progressLine(render(node, open()))).toBe(base);
    const wishes = Object.fromEntries(
      [`yer:${PLACE.id}`, `yer:${PLACE_2.id}`, `lezzet:${FOOD.id}`, `mekan:${VENUE.id}`, 'alinir:23-bir-sey'].map((key) => [
        key,
        { wish: '2026-12-01' },
      ]),
    );
    const markup = render(node, open(wishes));
    expect(progressLine(markup)).toBe(`${base} · İstek 4`);
    // İstek ilerlemeye katılmaz.
    expect(markup).toContain('aria-valuenow="0"');
  });

  it('istek haritada ili boyamaz: harita boş defterdekiyle aynıdır', () => {
    const wishes = { [`yer:${PLACE.id}`]: { wish: '2026-12-01' } };
    expect(render(<MapScreen />, open(wishes))).toBe(render(<MapScreen />, open()));
  });

  it('Ara: “İstiyorum” yalnızca isteklileri, “Gitmedim” istekliler dahil ziyaretsizleri verir', () => {
    const controller = open(MIXED);
    const found = (status: StatusFilter) => names(rows(render(searchNode(status, 23), controller), 'Kayıt sonuçları')) ?? [];
    const wishedNames = [VENUE.name, PLACE_2.name].map(esc);
    expect([...found('wished')].sort()).toEqual([...wishedNames].sort());
    expect(found('unmarked')).toEqual(expect.arrayContaining(wishedNames));
    expect(found('all')).toHaveLength(atlas.places.length + atlas.foods.length + atlas.venues.length);
    expect(found('unmarked')).toHaveLength(found('all').length - 2);
    expect(found('unmarked')).not.toContain(esc(PLACE.name));
  });
});

// Satır sınırı yüksektir: ilin bütün sonuçları çizilir, sayıları karşılaştırılabilir.
function searchNode(status: StatusFilter, province: 'all' | number = 'all'): ReactNode {
  return (
    <SearchProvider store={createSearchStore({ query: '', filters: { ...DEFAULT_ATLAS_FILTERS, province, status }, rowLimit: 500 })}>
      <SearchScreen />
    </SearchProvider>
  );
}
