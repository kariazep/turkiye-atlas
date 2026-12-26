// Kayıt sayfasının "YAKINDAKİ KAYITLAR" bölümü gerçek atlasla: ilçe bağlantısı Ara'yı açar, konum bölümü
// değiştirmez, komşular bir kez hesaplanır. Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, mount, page } from './dom.testHelper';
import { atlasByPlate } from '../data/atlas/index';
import * as related from '../data/atlas/related';
import { provinces } from '../data/provinces';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { IDLE_STATE, createLocationController, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { DEFAULT_ATLAS_FILTERS } from '../lib/searchFilters';
import { INITIAL_SEARCH_STATE, SearchProvider, createSearchStore } from '../lib/searchState';
import { fromFake, headingProblems, kindIconProblems, nameProblems, textProblems, touchProblems, widthProblems } from './a11yRules.testHelper';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';

vi.mock('../data/atlas/related', async (importOriginal) => {
  const original = await importOriginal<typeof related>();
  return { ...original, relatedRecords: vi.fn(original.relatedRecords) };
});

const ELAZIG = 23;
// Gerçek veriye bağlı beklentiler (içerik değişince burası güncellenir).
const REAL = {
  castle: '#/il/23/yer/23-harput-kalesi',
  link: 'Merkez ilçesinde 26 kayıt daha',
  results: '27 SONUÇ',
  neighbors: ['Meryem Ana Kilisesi', 'Kahve Fincanı Müzesi', 'Harput Ulu Camii', 'Sarahatun Camii', 'Şefik Gül Kültür Evi'],
  venue: 'Ensar Lokantası',
  otherDistrict: { place: 'Palu Kalesi ve Eski Palu', name: 'Palu', link: 'Palu ilçesinde 2 kayıt daha', results: '3 SONUÇ' },
  // İlçesi doğrulanmamış (parantezli) kayıt atlasta kalmadı; o biçimi related.test.ts sınar.
  withoutDistrict: ['Van Gölü', 'Munzur Vadisi Milli Parkı', 'Pülümür Vadisi'],
};
const LOCATED: LocationState = {
  ...IDLE_STATE,
  status: 'ready',
  position: { lat: 38.6748, lon: 39.2225, accuracy: 12, at: 0 },
};

let cleanup: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
  vi.mocked(related.relatedRecords).mockClear();
  page.activeElement = page.body;
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

function Current() {
  const { route } = useNavigation();
  if (route.name === 'record') {
    return <RecordScreen province={provinces[route.plate - 1]} type={route.type} id={route.id} />;
  }
  return route.name === 'search' ? <SearchScreen /> : <h1>{route.name}</h1>;
}

function open(hash = REAL.castle, location = IDLE_STATE) {
  // Ara'nın önceki durumu: bağlantı bunu değiştirir.
  const store = createSearchStore({
    query: 'köfte',
    filters: { ...DEFAULT_ATLAS_FILTERS, kind: 'mekan', status: 'marked' },
    sort: 'name',
    rowLimit: 180,
  });
  const source = { check: vi.fn(() => Promise.resolve('granted' as const)), locate: vi.fn(() => new Promise<never>(() => {})) };
  const position = createLocationController({ source, initialState: location });
  // Açılıştaki izin yoklaması testte yapılmaz.
  position.init = () => Promise.resolve();
  cleanup.push(
    mount(
      <JournalProvider initialState={readyState(EMPTY_JOURNAL)}>
        <LocationProvider controller={position}>
          <SearchProvider store={store}>
            <NavigationProvider>
              <Current />
            </NavigationProvider>
          </SearchProvider>
        </LocationProvider>
      </JournalProvider>,
      hash,
    ),
  );
  return { store, source };
}

const all = (tag: string, root: FakeNode = page) => root.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const section = () => all('section').find((node) => all('h2', node)[0]?.textContent === 'YAKINDAKİ KAYITLAR');
const districtLink = () => all('a').find((node) => / ilçesinde \d+ kayıt daha$/.test(node.textContent));
const rowNames = () =>
  all('li', section()).map((row) => all('span', row).find((node) => node.attributes.get('class')?.includes('font-serif'))?.textContent);

function hashOf(name: string): string {
  for (const file of Object.values(atlasByPlate)) {
    const place = file.places.find((record) => record.name === name);
    const venue = file.venues.find((record) => record.name === name);
    if (place ?? venue) {
      return `#/il/${file.province}/${place ? 'yer' : 'mekan'}/${(place ?? venue)?.id}`;
    }
  }
  throw new Error(name);
}

describe('ilçe bağlantısı', () => {
  it('Ara’yı yalnızca il ve ilçeyle açar; sonuç sayısı bir fazladır, kutu odaklanmaz, geri tuşu kayda döner', async () => {
    const pushed = vi.spyOn(window.history, 'pushState');
    cleanup.push(() => pushed.mockRestore());
    const { store } = open();
    const link = districtLink();
    expect(link?.textContent).toBe(REAL.link);
    await act(async () => void link?.dispatch('click'));

    expect(store.getState()).toEqual({
      ...INITIAL_SEARCH_STATE,
      filters: { ...DEFAULT_ATLAS_FILTERS, province: ELAZIG, district: 'Merkez' },
    });
    expect(pushed.mock.calls.map(([, , hash]) => hash)).toEqual(['#/ara']);
    expect(all('div').find((node) => node.attributes.get('aria-live') === 'polite')?.textContent).toBe(REAL.results);
    expect(page.activeElement).not.toBe(page.querySelector('input'));

    await browserBack(REAL.castle);
    expect(districtLink()?.textContent).toBe(REAL.link);
  });

  it.each(REAL.withoutDistrict)('%s: bağlantı yok', (name) => {
    open(hashOf(name));
    expect(page.querySelector('h1')?.textContent).toBe(name);
    expect(districtLink()).toBeUndefined();
  });
});

describe('komşular', () => {
  it('satırlar yakından uzağa', () => {
    open();
    expect(rowNames()).toEqual(REAL.neighbors);
  });

  it('konum bellekteyken ve değilken bölüm aynıdır; konum istenmez', () => {
    const { source } = open();
    const without = fromFake(section() as FakeNode);
    expect(page.textContent).not.toContain('Kuş uçuşu');
    cleanup.splice(0).forEach((run) => run());
    const located = open(REAL.castle, LOCATED);
    expect(page.textContent).toContain('Kuş uçuşu');
    expect(fromFake(section() as FakeNode)).toEqual(without);
    for (const { check, locate } of [source, located.source]) {
      expect(check).not.toHaveBeenCalled();
      expect(locate).not.toHaveBeenCalled();
    }
  });

  it('kayıt değişmedikçe bir kez hesaplanır', async () => {
    const { store } = open();
    expect(related.relatedRecords).toHaveBeenCalledTimes(1);
    // Bölümün bağlı olduğu durumlar değişir: Ara'nın durumu ve kaydın istek işareti.
    act(() => store.setQuery('harput'));
    const wish = all('button').find((node) => node.textContent === 'Gitmek istiyorum');
    await act(async () => void wish?.dispatch('click'));
    expect(page.textContent).toContain('İstekten çıkar');
    expect(related.relatedRecords).toHaveBeenCalledTimes(1);
  });
});

it.each([['yer', REAL.castle], ['mekân', hashOf(REAL.venue)]])('erişilebilirlik taramalarından geçer: %s', (_type, hash) => {
  open(hash);
  expect(section()).toBeDefined();
  expect(districtLink()).toBeDefined();
  const root = fromFake(page.body);
  for (const problems of [touchProblems, widthProblems, nameProblems, kindIconProblems, headingProblems, textProblems]) {
    expect(problems(root)).toEqual([]);
  }
});

it('“Merkez” olmayan ilçede bağlantı o ilçeyi açar', async () => {
  const { store } = open(hashOf(REAL.otherDistrict.place));
  const link = districtLink();
  expect(link?.textContent).toBe(REAL.otherDistrict.link);
  await act(async () => void link?.dispatch('click'));
  expect(store.getState().filters).toEqual({ ...DEFAULT_ATLAS_FILTERS, province: ELAZIG, district: REAL.otherDistrict.name });
  expect(all('div').find((node) => node.attributes.get('aria-live') === 'polite')?.textContent).toBe(REAL.otherDistrict.results);
});
