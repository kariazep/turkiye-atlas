// Harita sekmesinde il seçimi: dokunma, odak, adres ve bellek. Gerçek react-dom istemcisi küçük DOM taklidiyle
// çalışır; parmakla dokunma telefonda denenir.
import { act, StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserBack, mount, page, type FakeNode } from './dom.testHelper';
import { atlasByPlate } from '../data/atlas';
import { ELAZIG_COUNT } from '../data/atlas/elazigCount.testHelper';
import type { AtlasFile } from '../data/atlas/types';
import { createJournalController, LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { neighborhoodOf } from '../lib/map/neighborhood';
import { MapViewProvider, createMapViewStore, type MapViewStore } from '../lib/mapViewState';
import { Link, NavigationProvider, useNavigation } from '../lib/navigation';
import { MAP_ROUTE } from '../lib/route';
import { strings } from '../strings';
import { MapScreen } from './MapScreen';

// Atlas kayıtlarına ve il komşuluklarına bağlı beklentiler; veri değişince yalnızca burası güncellenir.
const MARKED = '23-harput-kalesi';
const { places, foods, venues, located } = ELAZIG_COUNT;
const NUMBERS = `Gezilen 1/${places} · Tadılan 0/${foods} · Mekân 0/${venues} · haritada ${located} kayıt`;
const ELAZIG = ['Bingöl', 'Diyarbakır', 'Erzincan', 'Malatya', 'Tunceli'];
const YALOVA = ['Bursa', 'Kocaeli'];
const MALATYA = ['Adıyaman', 'Diyarbakır', 'Elazığ', 'Erzincan', 'Kahramanmaraş', 'Sivas'];
// Elazığ seçiliyken görünen ama komşusu olmayan il.
const VISIBLE_STRANGER = 49;

const { openProvinceMap, backToTurkey, prompt, neighbors: neighborsLabel } = strings.map;
const journal = readyState(addVisit(EMPTY_JOURNAL, 'yer', MARKED, '2026-10-01'));

function Host() {
  const { route } = useNavigation();
  return route.name === 'map' ? <MapScreen /> : <Link to={MAP_ROUTE}>{`ekran: ${route.name}`}</Link>;
}

let cleanup: (() => void)[] = [];
beforeEach(() => {
  page.activeElement = page.body;
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.restoreAllMocks();
});

function start(store: MapViewStore = createMapViewStore(), state: JournalState = journal) {
  const controller = createJournalController({ storage: createJournalStorage(createMemoryAdapter()), initialState: state });
  const unmount = mount(
    <StrictMode>
      <JournalProvider controller={controller}>
        <MapViewProvider store={store}>
          <NavigationProvider>
            <Host />
          </NavigationProvider>
        </MapViewProvider>
      </JournalProvider>
    </StrictMode>,
    '#/harita',
  );
  cleanup.push(unmount, controller.dispose);
  return store;
}

const all = (tag: string) => page.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const texts = (tag: string) => all(tag).map((node) => node.textContent);
const pathOf = (plate: number) => all('path').find((node) => node.attributes.get('data-plate') === String(plate)) as FakeNode;
const linkOf = (plate: number) => pathOf(plate).parentNode as FakeNode;
const plates = () => all('path').flatMap((node) => (node.attributes.has('data-plate') ? [Number(node.attributes.get('data-plate'))] : []));
const map = () => all('svg').find((node) => node.attributes.get('role') === 'group') as FakeNode;
const chips = () => {
  const group = page.descendants().find((node) => node.attributes.get('aria-label') === neighborsLabel);
  return (group?.childNodes ?? []).map((node) => node.textContent);
};
const control = (text: string) => {
  const found = [...all('a'), ...all('button')].filter((node) => node.textContent === text);
  expect(found, text).toHaveLength(1);
  return found[0];
};
const press = (node: FakeNode, fields: object = {}, detail = 1) =>
  act(async () => {
    node.focus();
    node.dispatch('click', true, detail, fields);
  });
const tapMap = (plate: number) => press(linkOf(plate));
const tap = (text: string) => press(control(text));
const address = () => (window as unknown as { location: { hash: string } }).location.hash;
const focused = () => `${page.activeElement.nodeName} ${page.activeElement.textContent}`;
const isTurkey = () => plates().length === 81 && all('h2').length === 0 && chips().length === 0;

describe('Türkiye düzeyi', () => {
  it('yönlendirme cümlesi yazar; seçili il satırı ve çip yoktur', () => {
    start();
    expect(isTurkey()).toBe(true);
    expect(texts('p')).toContain('Bir ile dokun, harita o ile yaklaşsın.');
    expect(page.textContent).not.toContain(openProvinceMap);
  });

  it('dokunmak ili seçer, sayfasını açmaz: adres değişmez, odak seçili ilin başlığına geçer', async () => {
    const store = start();
    await tapMap(23);
    expect(address()).toBe('#/harita');
    expect(store.getState().mapProvince).toBe(23);
    expect(focused()).toBe('H2 Elazığ');
    expect(texts('p')).not.toContain(prompt);
  });

  it('klavyeyle (Enter) girmek dokunmakla aynıdır; değiştirici tuşla dokunuş tarayıcıya bırakılır', async () => {
    const store = start();
    await press(linkOf(23), { ctrlKey: true });
    expect(store.getState().mapProvince).toBeNull();
    await press(linkOf(23), {}, 0);
    expect(store.getState().mapProvince).toBe(23);
    expect(focused()).toBe('H2 Elazığ');
  });
});

describe('il ve komşuları düzeyi', () => {
  it('görünüme giren iller bağlantı olarak çizilir; seçili il vurgulanır ve bağlantısı aria-current taşır', async () => {
    start();
    await tapMap(23);
    const { frame, provinces, outline, transform } = neighborhoodOf(23, 1);
    expect(map().attributes.get('viewbox')).toBe(`0 0 ${frame.width} ${frame.height}`);
    expect(plates()).toEqual(provinces.map(({ plate }) => plate));
    expect(plates()).toContain(VISIBLE_STRANGER);
    expect(linkOf(23).parentNode?.attributes.get('transform')).toBe(transform);
    for (const plate of plates()) {
      expect(linkOf(plate).attributes.get('href')).toBe(`#/il/${plate}`);
      expect(linkOf(plate).attributes.get('aria-current')).toBe(plate === 23 ? 'true' : undefined);
    }
    const inked = all('path').filter((node) => node.attributes.get('class')?.includes('stroke-ink'));
    expect(inked.map((node) => node.attributes.get('d'))).toEqual([outline]);
  });

  it('il adları bağlantıların dışında, gizli ve dokunulmayan katmandadır; boyalı ilin adı ve dolgusu vurgu rengindedir', async () => {
    start();
    await tapMap(23);
    expect(texts('text').sort()).toEqual([...ELAZIG, 'Elazığ'].sort());
    for (const node of all('text')) {
      const layer = node.parentNode as FakeNode;
      expect(layer.attributes.get('aria-hidden')).toBe('true');
      expect(layer.attributes.get('class')).toContain('pointer-events-none');
      expect(node.path().some((item) => item.nodeName === 'A')).toBe(false);
      const isPainted = node.textContent === 'Elazığ';
      expect(node.attributes.get('class')?.split(' ').includes('fill-on-accent')).toBe(isPainted);
      expect(node.attributes.get('class')?.split(' ').includes('fill-ink')).toBe(!isPainted);
    }
    for (const plate of plates()) {
      expect(pathOf(plate).attributes.get('class')).toContain(plate === 23 ? 'fill-accent' : 'fill-paper-alt');
    }
    expect(linkOf(23).attributes.get('aria-label')).toBe('Elazığ, işaretli');
  });

  it('seçili il satırı: ad, sayılar, iki düğme; altında komşular ada göre', async () => {
    start();
    await tapMap(23);
    expect(texts('h2')).toEqual(['Elazığ']);
    expect(texts('p')).toEqual(expect.arrayContaining([NUMBERS, 'KOMŞU İLLER', '1/81 İL', strings.map.summary(1), strings.map.source]));
    expect(control('İl haritasını aç').attributes.get('href')).toBe('#/il/23');
    expect(control("Türkiye'ye dön").nodeName).toBe('BUTTON');
    expect(chips()).toEqual(ELAZIG);
  });

  it('komşu çipine ve haritada komşuya dokunmak aynıdır: o il seçilir, komşuları ve odak yenilenir', async () => {
    const seen: string[] = [];
    for (const go of [() => tap('Malatya'), () => tapMap(44)]) {
      const store = start();
      await tapMap(23);
      await go();
      expect(store.getState().mapProvince).toBe(44);
      expect(address()).toBe('#/harita');
      expect(focused()).toBe('H2 Malatya');
      expect(chips()).toEqual(MALATYA);
      seen.push(page.textContent);
      cleanup.splice(0).forEach((run) => run());
      page.activeElement = page.body;
    }
    expect(seen[0]).toBe(seen[1]);
  });

  it('görünen ama komşu olmayan il de seçilebilir', async () => {
    const store = start();
    await tapMap(23);
    await tapMap(VISIBLE_STRANGER);
    expect(store.getState().mapProvince).toBe(VISIBLE_STRANGER);
  });

  it('küçük ile çipten gidilir: Kocaeli’nin çiplerinde Yalova, Yalova’nınkilerde Bursa ve Kocaeli vardır', async () => {
    start();
    await tapMap(41);
    expect(chips()).toContain('Yalova');
    await tap('Yalova');
    expect(focused()).toBe('H2 Yalova');
    expect(chips()).toEqual(YALOVA);
  });

  it("“Türkiye'ye dön” seçimi kaldırır, odağı ekran başlığına verir", async () => {
    const store = start();
    await tapMap(23);
    await tap(backToTurkey);
    expect(store.getState().mapProvince).toBeNull();
    expect(isTurkey()).toBe(true);
    expect(focused()).toBe('H1 Harita');
    expect(address()).toBe('#/harita');
  });
});

describe('il haritasını açma', () => {
  const openings = { düğmeyle: () => tap(openProvinceMap), 'seçili ile yeniden dokunarak': () => tapMap(23) };

  it.each(Object.entries(openings))('%s: il sayfası Gezilecek bölümünde açılır, bölümün görünümü Harita olur', async (_name, open) => {
    const store = start();
    await tapMap(23);
    expect(store.getState().sectionViews).toEqual({});
    await open();
    expect(address()).toBe('#/il/23');
    expect(store.getState().sectionViews).toEqual({ gezilecek: 'map' });
  });

  it.each(Object.entries(openings))('%s: Gezilecek’te kayıt yoksa sayfa açılır, görünüm seçimine dokunulmaz', async (_name, open) => {
    const elazig = atlasByPlate[23];
    // Kayıtları olmayan bölüm bugünkü veride yok; yalnızca bu testte boşaltılır.
    const lookup = await import('../data/atlas/lookup');
    vi.spyOn(lookup, 'getAtlas').mockReturnValue({ ...elazig, places: [] } satisfies AtlasFile);
    const store = start();
    await tapMap(23);
    await open();
    expect(address()).toBe('#/il/23');
    expect(store.getState().sectionViews).toEqual({});
  });
});

describe('bellek', () => {
  it('il sayfasına gidip dönünce aynı ilde açılır, odak kapılmaz; yeni depo Türkiye düzeyindedir', async () => {
    const store = start();
    await tapMap(23);
    await tap(openProvinceMap);
    expect(page.textContent).toContain('ekran: province');
    page.activeElement = page.body;
    await browserBack('#/harita');
    expect(texts('h2')).toEqual(['Elazığ']);
    // Harita odağı kapmaz: dönüşte odak dokunulan bağlantıdadır, aynı adresli haritadaki ilde değil.
    expect(page.activeElement).toBe(control('İl haritasını aç'));
    cleanup.splice(0).forEach((run) => run());

    start(store);
    expect(texts('h2')).toEqual(['Elazığ']);
    cleanup.splice(0).forEach((run) => run());
    start();
    expect(isTurkey()).toBe(true);
  });

  it('seçimler geçmişe giriş eklemez: geri tuşu yaklaşmayı değil ekranı geri alır', async () => {
    start();
    await act(async () => {});
    const { history } = window as unknown as { history: { pushState: () => void } };
    const push = vi.spyOn(history, 'pushState');
    await tapMap(23);
    await tap('Malatya');
    await tap(backToTurkey);
    expect(push).not.toHaveBeenCalled();
  });

  it('defter yüklenirken yalnızca başlık çizilir; yüklenince seçili il geri gelir', () => {
    const store = createMapViewStore();
    store.setMapProvince(23);
    // Yükleme bitmez: sağlayıcı hazır durumla yeniden kurulur.
    const loading = createJournalController({ storage: createJournalStorage(createMemoryAdapter()), initialState: LOADING_STATE });
    vi.spyOn(loading, 'load').mockReturnValue(new Promise(() => {}));
    const unmount = mount(
      <JournalProvider controller={loading}>
        <MapViewProvider store={store}>
          <MapScreen />
        </MapViewProvider>
      </JournalProvider>,
    );
    expect(texts('h1')).toEqual(['Harita']);
    expect([...all('h2'), ...all('path').filter((node) => node.attributes.has('data-plate'))]).toEqual([]);
    unmount();
    loading.dispose();
    start(store);
    expect(texts('h2')).toEqual(['Elazığ']);
  });

  it('iki düzeyde de alt gezinmede Harita etkindir', async () => {
    start();
    const current = () => all('a').filter((node) => node.attributes.get('aria-current') === 'page').map((node) => node.attributes.get('href'));
    expect(current()).toEqual(['#/harita']);
    await tapMap(23);
    expect(current()).toEqual(['#/harita']);
  });
});
