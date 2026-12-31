// Yol üstü ekranı: seçimler, zincir, yakınlık, çipler, liste, harita, bellek ve geri dönüş. Gerçek react-dom
// istemcisiyle küçük DOM taklidinde denenir.
import { StrictMode, act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserBack, mount, page, type FakeNode } from './dom.testHelper';
import { App } from '../App';
import { MarkSheetProvider } from '../components/MarkSheet';
import { rowsAlongWithApprox } from '../data/atlas/atlasCount.testHelper';
import type * as Nearby from '../data/atlas/nearby';
import { centerOf } from '../data/provinceGraph';
import { provinces } from '../data/provinces';
import { suggestChain } from '../lib/corridor';
import { createJournalController, readyState, type JournalController } from '../lib/journal/controller';
import type { JournalRecord } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { IDLE_STATE, createLocationController, type LocationController } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { MapViewProvider, createMapViewStore, type CorridorChoices, type MapViewStore } from '../lib/mapViewState';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { closeOpenOverlay } from '../lib/overlay';
import { ROW_STEP } from '../lib/searchState';
import { compareTr, toUpperTr } from '../lib/turkish';
import { strings } from '../strings';
import { fromFake, mapMarks } from './a11yRules.testHelper';
import { CorridorScreen } from './CorridorScreen';
import { MapScreen } from './MapScreen';
import { RecordScreen } from './RecordScreen';

vi.mock('../data/districts', () => ({ loadDistricts: () => Promise.resolve(null), peekDistricts: () => null }));

// Bugünkü veride kayıtsız güzergâh yok: aday kayıtlar gerektiğinde tek kayda indirilir.
const candidates = vi.hoisted(() => ({ only: null as string | null }));
vi.mock('../data/atlas/nearby', async (importActual) => {
  const actual = await importActual<typeof Nearby>();
  return {
    ...actual,
    locatedEntries: (...args: Parameters<typeof Nearby.locatedEntries>) => actual.locatedEntries(...args).filter(({ entry }) => candidates.only === null || entry.record.id === candidates.only),
  };
});

const { corridor: text, search, nearby, mapView, viewToggle, map: mapText } = strings;
const plateOf = (name: string) => provinces.find((province) => province.name === name)?.plate ?? 0;
const SUGGESTED = ['Elazığ', 'Malatya', 'Sivas', 'Yozgat', 'Kırıkkale', 'Ankara'];
const WEST = ['İstanbul', 'Kocaeli', 'Sakarya', 'Bilecik', 'Kütahya', 'Afyonkarahisar', 'Isparta', 'Antalya'];

// Beklenen kayıtlar il dosyalarından, güzergâh hesabından bağımsız bulunur: atlasa kayıt eklenince beklenti de değişir.
const [EAST_NEAR, EAST_ROWS, EAST_FAR] = [10, 25, 50].map((nearKm) => rowsAlongWithApprox(SUGGESTED.map(plateOf), nearKm));
const WEST_ROWS = rowsAlongWithApprox(WEST.map(plateOf), 50);
const COUNT = {
  default: `${EAST_ROWS.length} KAYIT · YAKLAŞIK 636 KM`,
  near: `${EAST_NEAR.length} KAYIT · YAKLAŞIK 636 KM`,
  far: `${EAST_FAR.length} KAYIT · YAKLAŞIK 636 KM`,
};
const WEST_FAR = `${WEST_ROWS.length} KAYIT · YAKLAŞIK 579 KM`;
// Yol sırasındaki iller; başlıklarında kayıt sayıları.
const EAST_NAMES = [...new Set(EAST_ROWS.map(({ plate }) => provinces[plate - 1].name))];
const HEADINGS = EAST_NAMES.map((name) => `${toUpperTr(name)} · ${EAST_ROWS.filter(({ plate }) => plate === plateOf(name)).length}`);
// Değişmeyen örnek kayıt.
const ROW = { id: '44-arslantepe-hoyugu', name: 'Arslantepe Höyüğü', meta: '81. km · güzergâhtan 1,4 km · Tarihî alan ve yapı' };
// Elazığ – Ankara güzergâhına 25 ile 50 km arasında uzak bir kayıt.
const FAR_RECORD = '23-hazarbaba-kayak-merkezi';

let journal: JournalController;
let location: LocationController;
const locate = vi.fn();
const check = vi.fn();
let cleanup: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12), toFake: ['Date'] });
  candidates.only = null;
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function Host() {
  const { route } = useNavigation();
  if (route.name === 'record') {
    return <RecordScreen province={provinces[route.plate - 1]} type={route.type} id={route.id} />;
  }
  return route.name === 'corridor' ? <CorridorScreen /> : <MapScreen />;
}

interface World {
  hash?: string;
  store?: MapViewStore;
  choices?: Partial<CorridorChoices>;
  position?: { lat: number; lon: number } | null;
  entries?: Record<string, JournalRecord>;
}

function start({ hash = '#/yol-ustu', store = createMapViewStore(), choices, position = null, entries = {} }: World = {}): MapViewStore {
  if (choices) {
    store.setCorridor(choices);
  }
  journal = createJournalController({
    storage: createJournalStorage(createMemoryAdapter()),
    initialState: readyState({ schemaVersion: 4, entries }),
  });
  location = createLocationController({
    source: { check, locate },
    initialState: position ? { ...IDLE_STATE, status: 'ready', position: { ...position, accuracy: 12, at: 0 } } : IDLE_STATE,
  });
  location.init = () => Promise.resolve();
  cleanup.push(
    mount(
      <StrictMode>
        <JournalProvider controller={journal}>
          <LocationProvider controller={location}>
            <MapViewProvider store={store}>
              <NavigationProvider>
                <MarkSheetProvider>
                  <Host />
                </MarkSheetProvider>
              </NavigationProvider>
            </MapViewProvider>
          </LocationProvider>
        </JournalProvider>
      </StrictMode>,
      hash,
    ),
    journal.dispose,
    location.dispose,
  );
  return store;
}
const stop = () => cleanup.splice(0).forEach((run) => run());

const ends = (from: string, to: string): Partial<CorridorChoices> => ({
  from: plateOf(from),
  to: plateOf(to),
  chain: suggestChain(plateOf(from), plateOf(to)),
});
const EAST = ends('Elazığ', 'Ankara');

const all = (tag: string) => page.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const texts = (tag: string) => all(tag).map((node) => node.textContent);
const nameOf = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
const named = (tag: string, name: string) => all(tag).find((node) => nameOf(node) === name);
const press = (node: FakeNode | undefined, what: string) =>
  act(async () => {
    expect(node, what).toBeDefined();
    node?.focus();
    node?.dispatch('click');
  });
// Ayrı bir dokunuş: öncekinin çift dokunuş koruması geçmiştir.
const tap = (name: string) => {
  vi.setSystemTime(Date.now() + 1000);
  return press(named('button', name), name);
};
const chip = (group: string, name: string) =>
  press(page.descendants().find((node) => nameOf(node) === group)?.childNodes.find((node) => node.textContent === name), name);

function picker(label: string): FakeNode {
  const id = all('label').find((node) => node.textContent === label)?.attributes.get('for');
  return all('select').find((node) => node.attributes.get('id') === id) as FakeNode;
}
const optionsOf = (label: string) => picker(label).options.map((node) => node.textContent);
const chosen = (label: string) =>
  picker(label).options.filter((node) => (node as FakeNode & { selected: boolean }).selected).map((node) => node.textContent).join();
const choose = (label: string, option: string) =>
  act(async () => {
    const select = picker(label) as FakeNode & { value?: string };
    const target = select.options.find((node) => node.textContent === option) as FakeNode & { value: string };
    expect(target, option).toBeDefined();
    select.value = target.value;
    select.dispatch('change');
  });

const live = () => page.descendants().filter((node) => node.attributes.get('aria-live') === 'polite').map((node) => node.textContent);
const chainNames = () => named('ol', text.chainLabel)?.childNodes.map((node) => node.textContent);
const headings = () => texts('h2');
const rows = () => all('li').filter((node) => node.childNodes[0].nodeName === 'A');
const lists = () => all('ul').map(nameOf);
const focused = () => nameOf(page.activeElement);
const svgLines = () => all('polyline').map((node) => node.attributes.get('points') ?? '');
const hasButton = (name: string) => named('button', name) !== undefined;
// Haritadaki işaretlerin üye sayıları: kümede adındaki sayı, tek kayıtta 1.
const markSizes = () => mapMarks(fromFake(page.body)).map(({ attrs }) => Number(/^(\d+) kayıt/.exec(attrs['aria-label'])?.[1] ?? 1));
// Haritanın sayı satırı, çizilen işaretlerden.
const mapCount = () => `${markSizes().reduce((sum, size) => sum + size, 0)} KAYIT · ${markSizes().length} İŞARET`;
// En kalabalık kümenin düğmesi.
const biggestCluster = () => `${Math.max(...markSizes())} kayıt, yaklaş`;
// Bütün satırlar çizilene kadar “daha göster”.
async function showAllRows(total: number) {
  for (let shown = ROW_STEP; shown < total; shown += ROW_STEP) {
    await tap(search.showMore(Math.min(ROW_STEP, total - shown)));
  }
}

describe('çip grupları', () => {
  it('tür ve durum alt alta iki satırdadır: yana kaydırılan kap ve ayraç yoktur', () => {
    start({ choices: EAST });
    const [kind, status] = [search.kindLabel, search.statusLabel].map((label) =>
      page.descendants().find((node) => node.attributes.get('aria-label') === label),
    ) as FakeNode[];
    const box = kind.parentNode as FakeNode;
    expect(status.parentNode).toBe(box);
    expect(box.attributes.get('class')).toBe('flex flex-col gap-3 px-margin pb-4');
    expect(box.childNodes).toEqual([kind, status]);
  });
});

describe('Nereden ve Nereye', () => {
  it('seçimsiz: 81 il ada göre, "İl seç" önce; kısa metin yazar, sonuç bölgesi boştur', () => {
    start();
    const names = provinces.map(({ name }) => name).sort(compareTr);
    expect(names).toHaveLength(81);
    for (const label of [text.from, text.to]) {
      expect(optionsOf(label)).toEqual([text.choose, ...names]);
      expect(chosen(label)).toBe(text.choose);
    }
    expect(texts('p')).toContain('Nereden nereye gittiğini seç; yol boyunca atlastaki kayıtları göstereyim.');
    expect(texts('h1')).toEqual(['Yol üstü']);
    expect(live()).toEqual(['']);
    expect(texts('p')).not.toContain(text.note);
    expect(all('ol')).toEqual([]);
  });

  it('iki il seçilince önerilen zincir ve kayıtlar gelir; bir listede seçilen il ötekinde yoktur', async () => {
    start();
    await choose(text.from, 'Elazığ');
    expect(live()).toEqual(['']);
    expect(optionsOf(text.to)).not.toContain('Elazığ');
    await choose(text.to, 'Ankara');
    expect(optionsOf(text.from)).not.toContain('Ankara');
    expect(chainNames()).toEqual(SUGGESTED);
    expect(live()).toEqual([COUNT.default]);
    await choose(text.to, text.choose);
    expect(live()).toEqual(['']);
    expect(texts('p')).toContain(text.prompt);
    expect(chosen(text.from)).toBe('Elazığ');
  });

  it('bellekte konum varsa bulunulan ille başlar, konum istemez; Türkiye dışında ve denizde boştur', async () => {
    start({ position: centerOf(plateOf('Elazığ')) });
    expect(chosen(text.from)).toBe('Elazığ');
    expect(optionsOf(text.to)).not.toContain('Elazığ');
    await choose(text.to, 'Ankara');
    expect(live()).toEqual([COUNT.default]);
    expect(locate).not.toHaveBeenCalled();
    expect(check).not.toHaveBeenCalled();
    // Seçim yapıldıktan sonra "İl seç"e dönülürse boş kalır.
    await choose(text.from, text.choose);
    expect(chosen(text.from)).toBe(text.choose);
    for (const position of [{ lat: 48.8, lon: 2.3 }, { lat: 42.5, lon: 34 }]) {
      stop();
      start({ position });
      expect(chosen(text.from)).toBe(text.choose);
    }
  });

  it('komşu iki ilde zincir iki ildir, aradan çıkarılacak il yoktur', () => {
    start({ choices: ends('Elazığ', 'Malatya') });
    expect(chainNames()).toEqual(['Elazığ', 'Malatya']);
    expect(all('button').filter((node) => /güzergâhtan çıkar$/.test(nameOf(node)))).toEqual([]);
  });
});

describe('zincir satırı', () => {
  it('aradaki iller düğme, uçlar düz yazıdır', () => {
    start({ choices: EAST });
    const tags = named('ol', text.chainLabel)?.childNodes.map((node) => `${node.childNodes[0].nodeName} ${nameOf(node.childNodes[0])}`);
    expect(tags).toEqual([
      'SPAN Elazığ',
      ...SUGGESTED.slice(1, -1).map((name) => `BUTTON ${name}: güzergâhtan çıkar`),
      'SPAN Ankara',
    ]);
    expect(hasButton('Öneriye dön')).toBe(false);
  });

  it('il çıkarınca odak bir sonraki öğeye geçer; "Öneriye dön" öneriyi geri getirir ve kaybolur', async () => {
    start({ choices: EAST });
    await tap(text.removeProvince('Yozgat'));
    expect(focused()).toBe('Kırıkkale: güzergâhtan çıkar');
    await tap(text.removeProvince('Kırıkkale'));
    expect(focused()).toBe('Ankara');
    expect(chainNames()).toEqual(['Elazığ', 'Malatya', 'Sivas', 'Ankara']);
    expect(live()).not.toEqual([COUNT.default]);
    await tap('Öneriye dön');
    expect(chainNames()).toEqual(SUGGESTED);
    expect(live()).toEqual([COUNT.default]);
    expect(hasButton('Öneriye dön')).toBe(false);
    expect(focused()).toBe('Elazığ');
  });

  it('hızlı çift dokunuş tek il çıkarır: yerine kayan çip ve "Öneriye dön" ikinci dokunuşu almaz, klavye beklemez', async () => {
    start({ choices: EAST });
    const once = SUGGESTED.filter((name) => name !== 'Malatya');
    await tap(text.removeProvince('Malatya'));
    const next = named('button', text.removeProvince('Sivas'));
    await press(next, 'yerine kayan çip');
    await press(named('button', 'Öneriye dön'), 'Öneriye dön');
    expect(chainNames()).toEqual(once);
    await act(async () => void next?.dispatch('click', true, 0));
    expect(chainNames()).toEqual(once.filter((name) => name !== 'Sivas'));
  });

  it('"İl ekle" zincirde olmayan illeri sunar; il en az uzatan yere girer, liste başa döner', async () => {
    start({ choices: EAST });
    expect(optionsOf(text.addProvince)).toHaveLength(1 + 81 - SUGGESTED.length);
    expect(optionsOf(text.addProvince).filter((name) => SUGGESTED.includes(name))).toEqual([]);
    await choose(text.addProvince, 'Kayseri');
    expect(chainNames()).toEqual(['Elazığ', 'Malatya', 'Sivas', 'Kayseri', 'Yozgat', 'Kırıkkale', 'Ankara']);
    expect(hasButton('Öneriye dön')).toBe(true);
    expect(chosen(text.addProvince)).toBe(text.choose);
    expect(optionsOf(text.addProvince)).not.toContain('Kayseri');
    // Eklenen il geri çıkarılınca zincir yine öneridir.
    await tap(text.removeProvince('Kayseri'));
    expect(hasButton('Öneriye dön')).toBe(false);
  });

  it('uçlardan biri değişince zincir yeniden önerilir', async () => {
    start({ choices: EAST });
    await tap(text.removeProvince('Sivas'));
    await choose(text.to, 'Yozgat');
    expect(chainNames()).toEqual(SUGGESTED.slice(0, 4));
    await tap(text.removeProvince('Sivas'));
    await choose(text.from, 'Malatya');
    expect(chainNames()).toEqual(SUGGESTED.slice(1, 4));
  });
});

describe('yakınlık ve çipler', () => {
  it('yakınlık 25 km ile açılır; değişince sayı ve bölge yenilenir', async () => {
    start({ choices: EAST });
    expect(optionsOf('Güzergâha yakınlık')).toEqual(['10 km', '25 km', '50 km']);
    expect(chosen(text.nearLabel)).toBe('25 km');
    await choose(text.nearLabel, '10 km');
    expect(live()).toEqual([COUNT.near]);
    await choose(text.nearLabel, '50 km');
    expect(live()).toEqual([COUNT.far]);
  });

  it('çipler süzülmüş sayıyı değiştirir, Yakınımda\'nın seçimine dokunmaz', async () => {
    start({ choices: EAST, entries: { [`yer:${ROW.id}`]: { wish: '2026-12-01' } } });
    const countOf = () => Number(live()[0].split(' ')[0]);
    const before = location.getState().filters;
    await chip(search.kindLabel, strings.sections.mekanlar);
    const venues = countOf();
    await chip(search.kindLabel, strings.sections.gezilecek);
    expect(venues + countOf()).toBe(EAST_ROWS.length);
    expect(venues).toBe(EAST_ROWS.filter(({ key }) => key.startsWith('mekan:')).length);
    expect(venues).toBeGreaterThan(0);
    await chip(search.statusLabel, nearby.statuses.wished);
    expect(countOf()).toBe(1);
    expect(headings()).toEqual(['MALATYA · 1']);
    expect(location.getState().filters).toBe(before);
  });

  it('çipler hepsini eleyince Yakınımda\'daki metin ve düğme gelir; düğme süzgeci sıfırlar, odak sayıya geçer', async () => {
    start({ choices: EAST });
    await chip(search.statusLabel, nearby.statuses.wished);
    expect(headings()).toEqual([nearby.emptyFiltered]);
    expect(live()).toEqual(['0 KAYIT · YAKLAŞIK 636 KM']);
    await tap(search.resetFilters);
    expect(live()).toEqual([COUNT.default]);
    expect(focused()).toBe(COUNT.default);
  });

  it('güzergâhta kayıt yoksa yakınlığı büyütme düğmesi gelir; 50 km\'de düğme yoktur', async () => {
    candidates.only = FAR_RECORD;
    start({ choices: { ...EAST, filters: { kind: 'all', status: 'unvisited' } } });
    expect(headings()).toEqual(['Bu güzergâhta seçtiğin yakınlıkta kayıt yok.']);
    await tap('Yakınlığı 50 km yap');
    expect(live()).toEqual(['1 KAYIT · YAKLAŞIK 636 KM']);
    expect(focused()).toBe('1 KAYIT · YAKLAŞIK 636 KM');
    stop();
    candidates.only = 'yok';
    start({ choices: { ...EAST, nearKm: 50, view: 'map' } });
    expect(headings()).toEqual([text.empty]);
    expect(hasButton(text.widen)).toBe(false);
    expect(texts('p')).toContain(text.note);
  });
});

describe('liste', () => {
  it('il başlıkları yol sırasındadır; her il adlandırılmış kendi listesidir', async () => {
    start({ choices: EAST });
    // İlk 60 satırdan sonra başlayan iller, satırlarıyla birlikte gelir.
    const first = headings();
    expect(first).toEqual(HEADINGS.slice(0, first.length));
    expect(first.length).toBeLessThan(HEADINGS.length);
    await showAllRows(EAST_ROWS.length);
    expect(headings()).toEqual(HEADINGS);
    expect(lists()).toEqual(EAST_NAMES.map((name) => `Yol üstü, ${name}`));
    expect(texts('p')).toContain('Güzergâh, il merkezlerini birleştiren çizgidir; gerçek yol değildir.');
  });

  it('satırda ad, durum dairesi ve "km · uzaklık · tür" vardır; km grubun içinde artar', () => {
    start({ choices: EAST });
    const row = rows().find((node) => node.textContent.includes(ROW.name));
    expect(row?.textContent).toContain(ROW.meta);
    // Uzun ek bilgi kesilmez, alt satıra geçer.
    const meta = row?.descendants().find((node) => node.nodeName === 'SPAN' && node.textContent === ROW.meta);
    expect(meta?.attributes.get('class')).not.toContain('truncate');
    expect(row?.descendants().some((node) => node.nodeName === 'BUTTON' && nameOf(node).startsWith(ROW.name))).toBe(true);
    expect(row?.querySelector('svg')).not.toBeNull();
    const malatya = named('ul', text.groupListLabel('Malatya'));
    // Ad rakamla bitebilir: yer, adın değil ek bilginin başındadır.
    const metaOf = (item: FakeNode) => item.descendants().find((node) => node.nodeName === 'SPAN' && /^\d+\. km · /.test(node.textContent));
    const places = malatya?.childNodes.map((node) => Number.parseInt(metaOf(node)?.textContent ?? '', 10)) ?? [];
    expect(places).toHaveLength(EAST_ROWS.filter(({ plate }) => plate === plateOf('Malatya')).length);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it("60'ar çizilir: düğme kalanı doğru yazar, odak ilk yeni satırdadır, bitince düğme kaybolur; seçim değişince başa döner", async () => {
    start({ choices: { ...ends('İstanbul', 'Antalya'), nearKm: 50 } });
    expect(live()).toEqual([WEST_FAR]);
    const total = WEST_ROWS.length;
    expect(total).toBeGreaterThan(3 * ROW_STEP);
    for (let shown = 60; shown < total; shown += 60) {
      expect(rows()).toHaveLength(shown);
      await tap(`${Math.min(60, total - shown)} kayıt daha göster`);
      expect(page.activeElement).toBe(rows()[shown].childNodes[0]);
    }
    expect(rows()).toHaveLength(total);
    expect(texts('button').filter((name) => name.endsWith('daha göster'))).toEqual([]);
    await choose(text.nearLabel, '25 km');
    expect(rows()).toHaveLength(60);
  });

  it('satır kaydı açar; dönünce seçimler, açılmış satırlar ve kaydırma yeri korunur', async () => {
    const rowLimit = ROW_STEP * Math.ceil(EAST_ROWS.length / ROW_STEP);
    expect(rowLimit).toBeGreaterThan(ROW_STEP);
    const store = start({ choices: { ...EAST, rowLimit } });
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    Object.assign(window, { scrollY: 1234 });
    const before = store.getState().corridor;
    const link = rows().find((node) => node.textContent.includes(ROW.name))?.childNodes[0];
    await press(link, ROW.name);
    Object.assign(window, { scrollY: 0 });
    expect(texts('h1')).toEqual([ROW.name]);
    await browserBack('#/yol-ustu');
    expect(live()).toEqual([COUNT.default]);
    expect(rows()).toHaveLength(EAST_ROWS.length);
    expect(scrollTo).toHaveBeenLastCalledWith(0, 1234);
    expect(store.getState().corridor).toBe(before);
  });
});

describe('harita görünümü', () => {
  const openMap = (choices = EAST) => start({ choices: { ...choices, view: 'map' } });

  it('listenin bütün kayıtları, kesikli güzergâh çizgisi, zincirdeki illerin adları ve not', () => {
    openMap();
    expect(mapCount()).toMatch(new RegExp(`^${EAST_ROWS.length} KAYIT · `));
    expect(texts('p')).toEqual(expect.arrayContaining([mapCount(), mapText.source, text.note]));
    expect(live()[0]).toBe(COUNT.default);
    const points = svgLines()[0].split(' ').map((point) => point.split(',').map(Number));
    expect(svgLines()).toHaveLength(1);
    expect(points).toHaveLength(SUGGESTED.length);
    // Taban görünüm bütün il merkezlerini payıyla içine alır.
    const height = Number(/0 0 312 (\d+)/.exec(all('polyline')[0].parentNode?.attributes.get('viewbox') ?? '')?.[1]);
    expect(points.every(([x, y]) => x >= 21.9 && x <= 290.1 && y >= 21.9 && y <= height - 21.9)).toBe(true);
    expect(texts('text')).toEqual(expect.arrayContaining(SUGGESTED));
    expect(rows()).toEqual([]);
  });

  it('uzun güzergâhta adlar için yer daralınca iki ucun adı önce yazılır', () => {
    openMap(ends('İzmir', 'Van'));
    expect(texts('text')).toEqual(expect.arrayContaining(['İzmir', 'Van', 'Ankara', 'Sivas']));
  });

  it("60'lık sınır haritaya uygulanmaz", () => {
    openMap({ ...ends('İstanbul', 'Antalya'), nearKm: 50 });
    expect(markSizes().reduce((sum, size) => sum + size, 0)).toBe(WEST_ROWS.length);
  });

  it('seçili işaretin satırı listenin satırıdır', async () => {
    openMap();
    const findPin = () => all('button').find((node) => /, gitmedim$/.test(nameOf(node)));
    await tap(biggestCluster());
    // Tek başına duran işaret çıkana kadar yaklaşır.
    for (let step = 0; step < 10 && !findPin(); step += 1) {
      await tap(biggestCluster());
    }
    const pin = findPin() as FakeNode;
    const name = nameOf(pin).split(',')[0];
    await press(pin, name);
    const selected = named('ul', mapView.selectedListLabel)?.childNodes[0].textContent;
    expect(selected).toMatch(/\d+\. km · güzergâhtan /);
    await tap(viewToggle.list);
    await showAllRows(EAST_ROWS.length);
    expect(rows().map((node) => node.textContent)).toContain(selected);
  });

  it('zincir, yakınlık ve çip değişince yaklaşma boşalır; listeye geçip değiştirip geri alınca da', async () => {
    openMap();
    for (const change of [
      () => tap(text.removeProvince('Sivas')),
      () => choose(text.nearLabel, '50 km'),
      () => chip(search.kindLabel, strings.sections.gezilecek),
    ]) {
      await tap(all('button').map(nameOf).find((name) => /kayıt, yaklaş$/.test(name)) ?? '');
      expect(hasButton(mapView.zoomOut)).toBe(true);
      await change();
      expect(hasButton(mapView.zoomOut)).toBe(false);
    }
    await tap(all('button').map(nameOf).find((name) => /kayıt, yaklaş$/.test(name)) ?? '');
    await tap(viewToggle.list);
    await choose(text.nearLabel, '10 km');
    await choose(text.nearLabel, '50 km');
    await tap(viewToggle.map);
    expect(hasButton(mapView.zoomOut)).toBe(false);
    // Uç kaldırılıp yeniden seçilince de eskisi dirilmez.
    await tap(all('button').map(nameOf).find((name) => /kayıt, yaklaş$/.test(name)) ?? '');
    await choose(text.to, text.choose);
    await choose(text.to, 'Ankara');
    expect(hasButton(mapView.zoomOut)).toBe(false);
  });

  it('yaklaşmayı haritanın bölgesi, süzgeci ekranın bölgesi duyurur; aynı değişiklik iki kez okunmaz', async () => {
    openMap();
    const regions = () => page.descendants().filter((node) => node.attributes.get('aria-live') === 'polite');
    const before = regions();
    expect(live()).toEqual([COUNT.default, '']);
    const members = Math.max(...markSizes());
    await tap(biggestCluster());
    expect(live()).toEqual([COUNT.default, mapCount()]);
    expect(mapCount()).toMatch(new RegExp(`^${members} KAYIT · `));
    await choose(text.nearLabel, '10 km');
    expect(live()).toEqual([COUNT.near, '']);
    await chip(search.kindLabel, strings.sections.mekanlar);
    expect(live()).toEqual([expect.not.stringMatching(COUNT.near), '']);
    expect(regions().every((node, index) => node === before[index])).toBe(true);
  });

  it('haritadaki son kayıt satırından “Gittim” diye işaretlenip süzgeçten düşerse sayfa kapanınca odak ana bölgededir', async () => {
    candidates.only = ROW.id;
    openMap({ ...EAST, filters: { kind: 'all', status: 'unvisited' } });
    await press(all('button').find((node) => nameOf(node).startsWith(`${ROW.name}, `)), ROW.name);
    await tap(strings.mark.markLabel(ROW.name));
    await act(async () => journal.addVisit('yer', ROW.id));
    expect(headings()).toContain(nearby.emptyFiltered);
    await act(async () => void closeOpenOverlay());
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(page.activeElement.nodeName).toBe('MAIN');
  });

  it('"Tümünü göster" tabana döner, odak görünüm düğmesine geçer', async () => {
    openMap();
    const before = mapCount();
    await tap(biggestCluster());
    expect(texts('p')).not.toContain(before);
    await tap(mapView.showAll);
    expect(texts('p')).toContain(before);
    expect(focused()).toBe(viewToggle.map);
  });
});

describe('giriş, geri dönüş ve bellek', () => {
  const entryRow = () => all('a').find((node) => node.textContent.startsWith(text.title));
  const current = () => all('a').filter((node) => node.attributes.get('aria-current') === 'page').map((node) => node.textContent);

  it('Harita sekmesindeki satır iki düzeyde de vardır ve ekranı açar; Harita etkin kalır', async () => {
    const store = start({ hash: '#/harita' });
    expect(entryRow()?.textContent).toBe('Yol üstüİki il arasında, yol boyunca kayıtlar');
    act(() => store.setMapProvince(23));
    expect(entryRow()?.attributes.get('href')).toBe('#/yol-ustu');
    await press(entryRow(), text.title);
    expect(texts('h1')).toEqual(['Yol üstü']);
    expect(current()).toEqual([strings.nav.map]);
  });

  it('geri düğmesi geldiği ekrana döner; önceki ekran yoksa Harita\'ya. Seçimler korunur, yeni depoda boştur', async () => {
    const store = start({ hash: '#/harita' });
    await press(entryRow(), text.title);
    await choose(text.from, 'Elazığ');
    await choose(text.to, 'Ankara');
    await tap(text.removeProvince('Sivas'));
    await choose(text.nearLabel, '50 km');
    await chip(search.kindLabel, strings.sections.gezilecek);
    await tap(viewToggle.map);
    const [choices, records, position] = [store.getState().corridor, journal.getState(), location.getState()];
    await tap(strings.nav.back);
    expect(texts('h1')).toEqual([mapText.title]);
    await press(entryRow(), text.title);
    expect(store.getState().corridor).toBe(choices);
    expect(chainNames()).toEqual(SUGGESTED.filter((name) => name !== 'Sivas'));
    expect(chosen(text.nearLabel)).toBe('50 km');
    expect(named('button', viewToggle.map)?.attributes.get('aria-pressed')).toBe('true');
    expect((window as unknown as { location: { hash: string } }).location.hash).toBe('#/yol-ustu');
    expect([journal.getState(), location.getState()]).toEqual([records, position]);
    stop();

    start();
    expect(chosen(text.from)).toBe(text.choose);
    await tap(strings.nav.back);
    expect(texts('h1')).toEqual([mapText.title]);
  });

  it('uygulama kabuğu adresi tanır', () => {
    cleanup.push(mount(<App />, '#/yol-ustu'));
    expect(texts('h1')).toEqual(['Yol üstü']);
  });
});
