// Yakınımda, Ara ve Yol üstü: sonuç sayısının (ilk sayı dahil) ekran okuyucuya duyurulması, "Süzgeçleri sıfırla"dan ve aramayı temizledikten
// sonraki odak. Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır; ekran okuyucunun okuyuşu telefonda denenir.
import { act, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, page, type FakeNode } from './dom.testHelper';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { IDLE_STATE, createLocationController, type LocationController, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import type { LocationSource } from '../lib/location/source';
import { MapViewProvider, createMapViewStore } from '../lib/mapViewState';
import { suggestChain } from '../lib/corridor';
import { DEFAULT_ATLAS_FILTERS, type AtlasFilters } from '../lib/searchFilters';
import { SearchProvider, createSearchStore } from '../lib/searchState';
import { strings } from '../strings';
import { CorridorScreen } from './CorridorScreen';
import { NearbyScreen } from './NearbyScreen';
import { SearchScreen } from './SearchScreen';

let cleanup: (() => void)[] = [];

beforeEach(() => {
  // Yakınımda'daki günün kaydı tarihe bağlıdır.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
  page.activeElement = page.body;
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

const ELAZIG = { lat: 38.6748, lon: 39.2225 };
// Türkiye'den binlerce kilometre uzak: hiçbir yarıçapta kayıt yoktur.
const FAR = { lat: 0, lon: 0 };

function show(node: ReactNode) {
  cleanup.push(mount(<JournalProvider initialState={readyState(EMPTY_JOURNAL)}>{node}</JournalProvider>));
}

function showNearby(
  origin = ELAZIG,
  patch: Partial<LocationState> = {},
  // Konum hazır verilen testlerde kaynak hiç çağrılmaz.
  source = {} as LocationSource,
): LocationController {
  const controller = createLocationController({
    source,
    initialState: { ...IDLE_STATE, status: 'ready', position: { ...origin, accuracy: 12, at: 0 }, ...patch },
  });
  controller.init = () => Promise.resolve();
  show(
    <LocationProvider controller={controller}>
      <NearbyScreen />
    </LocationProvider>,
  );
  return controller;
}

function showSearch(query: string, filters: Partial<AtlasFilters>) {
  const store = createSearchStore({ query, filters: { ...DEFAULT_ATLAS_FILTERS, ...filters } });
  show(
    <SearchProvider store={store}>
      <SearchScreen />
    </SearchProvider>,
  );
  return store;
}

const all = (matches: (node: FakeNode) => boolean) => page.descendants().filter(matches);
const live = () => all((node) => node.attributes.get('aria-live') === 'polite');

// Düğme yazısıyla ya da (yazısı yoksa) aria-label'ıyla bulunur.
function tap(text: string) {
  const [target, ...others] = all(
    (node) => node.nodeName === 'BUTTON' && (node.attributes.get('aria-label') ?? node.textContent) === text,
  );
  expect(others, text).toEqual([]);
  return act(async () => {
    target.focus();
    target.dispatch('click');
  });
}

// Bölgenin yazısını taşıyan düğümü izler: her yazma sayılır, aynı metnin yeniden yazılması da.
function countWrites(region: FakeNode): () => number {
  const text = region.descendants().find((node) => node.nodeType === 3) as FakeNode;
  let value = text.nodeValue;
  let writes = 0;
  Object.defineProperty(text, 'nodeValue', {
    get: () => value,
    set: (next: string) => {
      value = next;
      writes += 1;
    },
  });
  return () => {
    // Düğüm yerinde kalmazsa sayaç hiçbir şey görmezdi.
    expect(region.contains(text)).toBe(true);
    return writes;
  };
}

describe('ilk sonuç sayısının duyurulması', () => {
  it('Yakınımda: bölge konumdan önce de belgededir ve boştur; konum gelince aynı bölge sayıyı yazar', async () => {
    const locate = vi.fn(() => Promise.resolve({ ...ELAZIG, accuracy: 12, at: 0 }));
    const controller = showNearby(ELAZIG, { status: 'prompt', position: null }, { check: () => Promise.resolve('granted'), locate });
    const [region, ...others] = live();
    expect(others).toEqual([]);
    expect(region.textContent).toBe('');
    await tap(strings.nearby.prompt.action);
    expect(locate).toHaveBeenCalledTimes(1);
    expect(live()).toHaveLength(1);
    expect(live()[0] === region).toBe(true);
    expect(region.textContent).toMatch(/^20 KM İÇİNDE [1-9]\d* KAYIT$/);
    // Aynı yerde yenilenen konum sayıyı değiştirmez.
    const writes = countWrites(region);
    await act(() => controller.refresh());
    expect(locate).toHaveBeenCalledTimes(2);
    expect(writes()).toBe(0);
  });

  it('Ara: bölge yazmadan önce de belgededir ve boştur; ilk sorguda aynı bölge sayıyı yazar', () => {
    const store = showSearch('', {});
    const [region, ...others] = live();
    expect(others).toEqual([]);
    expect(region.textContent).toBe('');
    act(() => store.setQuery('kofte'));
    expect(live()).toHaveLength(1);
    expect(live()[0] === region).toBe(true);
    expect(region.textContent).toMatch(/^[1-9]\d* SONUÇ$/);
    const writes = countWrites(region);
    act(() => store.setQuery('köfte'));
    expect(writes()).toBe(0);
  });

  it('Yol üstü: bölge iki il seçilmeden de belgededir ve boştur; güzergâh seçilince aynı bölge sayıyı yazar', () => {
    const store = createMapViewStore();
    show(
      <LocationProvider initialState={IDLE_STATE}>
        <MapViewProvider store={store}>
          <CorridorScreen />
        </MapViewProvider>
      </LocationProvider>,
    );
    const [region, ...others] = live();
    expect(others).toEqual([]);
    expect(region.textContent).toBe('');
    act(() => store.setCorridor({ from: 23, to: 6, chain: suggestChain(23, 6) }));
    expect(live()).toHaveLength(1);
    expect(live()[0] === region).toBe(true);
    expect(region.textContent).toMatch(/^[1-9]\d* KAYIT · YAKLAŞIK \d+ KM$/);
    const writes = countWrites(region);
    act(() => store.setCorridor({ view: 'list', rowLimit: 120 }));
    expect(writes()).toBe(0);
  });
});

describe('Yakınımda: sonuç sayısının duyurulması', () => {
  it('süzgeç ve yarıçap değişince aynı duyuru bölgesinin metni değişir', async () => {
    showNearby();
    const [region, ...others] = live();
    expect(others).toEqual([]);
    const first = region.textContent;
    expect(first).toMatch(/^20 KM İÇİNDE \d+ KAYIT$/);
    await tap('Mekânlar');
    const second = region.textContent;
    expect(second).toMatch(/^20 KM İÇİNDE \d+ KAYIT$/);
    expect(second).not.toBe(first);
    await tap('5 km');
    expect(region.textContent).toMatch(/^5 KM İÇİNDE \d+ KAYIT$/);
    expect(live()[0] === region).toBe(true);
  });

  it('sayı değişmediyse bölge yeniden yazılmaz', async () => {
    const controller = showNearby();
    const [region] = live();
    const writes = countWrites(region);
    const before = region.textContent;
    // Boş defterde her kayıt gidilmemiştir: süzgeç değişir, sayı aynı kalır.
    await tap('Gitmediklerim');
    expect(controller.getState().filters.status).toBe('unvisited');
    expect(region.textContent).toBe(before);
    expect(writes()).toBe(0);
    await tap('İstediklerim');
    expect(region.textContent).toBe('20 KM İÇİNDE 0 KAYIT');
    expect(writes()).toBe(1);
  });
});

describe('"Süzgeçleri sıfırla"dan sonra odak', () => {
  it('Yakınımda: sonuç sayısı satırındadır ve satır yeni sayıyı yazar', async () => {
    showNearby(ELAZIG, { filters: { kind: 'all', status: 'wished' } });
    await tap('Süzgeçleri sıfırla');
    expect(page.activeElement === live()[0]).toBe(true);
    expect(page.activeElement.textContent).toMatch(/^20 KM İÇİNDE [1-9]\d* KAYIT$/);
  });

  it('Yakınımda: sıfırlanınca liste yine boşsa da oradadır', async () => {
    showNearby(FAR, { filters: { kind: 'yer', status: 'all' } });
    await tap('Süzgeçleri sıfırla');
    expect(page.activeElement.textContent).toBe('20 KM İÇİNDE 0 KAYIT');
  });

  it('Ara: arama kutusundadır; sonuç gelse de, liste yine boş kalsa da, sorgu boş olsa da', async () => {
    const cases: [string, Partial<AtlasFilters>][] = [
      ['harput', { status: 'wished' }],
      ['qqqq', { kind: 'yer' }],
      ['', { status: 'wished' }],
    ];
    for (const [query, filters] of cases) {
      showSearch(query, filters);
      await tap('Süzgeçleri sıfırla');
      // Ekrandaki tek metin alanı arama kutusudur.
      expect(page.activeElement === page.querySelector('input'), query).toBe(true);
      cleanup.splice(0).forEach((run) => run());
    }
  });
});

describe('Ara: metin temizlendikten sonra odak', () => {
  it('arama kutusundadır; dokunulan düğme kaybolur', async () => {
    showSearch('harput', {});
    await tap(strings.search.clear);
    expect(all((node) => node.attributes.get('aria-label') === strings.search.clear)).toEqual([]);
    expect(page.activeElement === page.querySelector('input')).toBe(true);
  });
});
