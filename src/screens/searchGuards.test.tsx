// Ara'nın kolay bozulup fark edilmeyecek birkaç kuralı: sonuç gruplarının sırası, Süzgeçler kapanırken çift dokunuş
// koruması, seçili ilin görünümü, ay değişince görünmez olan süzgeç ve deponun ayı telefonun tarihinden okuması.
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mount, page, type FakeNode } from './dom.testHelper';
import { CHIP_WRAP } from '../components/Chip';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { DEFAULT_ATLAS_FILTERS, type AtlasFilters } from '../lib/searchFilters';
import { SearchProvider, createSearchStore } from '../lib/searchState';
import { strings } from '../strings';
import { SearchScreen } from './SearchScreen';

// Malatya burada içerik düzeyi 1 olan, değişmeyen örnek ildir: atlasa içerik eklenmesi testleri kırmaz.
vi.mock('../data/atlas/index.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../data/atlas/index.ts')>();
  const { MALATYA_SAMPLE } = await import('../data/atlas/sampleProvinces.testHelper');
  return { ...original, atlasByPlate: Object.freeze({ ...original.atlasByPlate, 44: MALATYA_SAMPLE }) };
});

const ELAZIG = 23;
const MALATYA = 44;
// Gerçek veriye bağlı beklentiler (içerik değişince burası güncellenir).
const REAL = {
  // Dört basamakta da kaydı olan, hepsi ilk 60 satıra sığan sorgu.
  everyTier: 'gelibolu',
  // Elazığ'da bu ayda gidilecek kaydın olduğu ve olmadığı ay (0'dan sayılır).
  monthWithRecords: 6,
  monthWithout: 3,
};

let cleanup: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
  page.activeElement = page.body;
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

function Current() {
  const { route } = useNavigation();
  return route.name === 'search' ? <SearchScreen /> : <h1>{route.name}</h1>;
}

function open(query: string, filters: Partial<AtlasFilters> = {}) {
  const store = createSearchStore({ query, filters: { ...DEFAULT_ATLAS_FILTERS, ...filters } });
  cleanup.push(
    mount(
      <JournalProvider initialState={readyState(EMPTY_JOURNAL)}>
        <SearchProvider store={store}>
          <NavigationProvider>
            <Current />
          </NavigationProvider>
        </SearchProvider>
      </JournalProvider>,
      '#/ara',
    ),
  );
  return store;
}

const all = (tag: string, root: FakeNode = page) =>
  root.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const sheet = () => page.querySelector('dialog');
const heading = () => page.querySelector('h1')?.textContent;
const listNames = () => all('ul').map((node) => node.attributes.get('aria-label'));
const later = () => vi.setSystemTime(Date.now() + 1000);
// Dokunuş (detail 1).
const tap = (node: FakeNode) =>
  act(async () => {
    node.focus();
    node.dispatch('click');
  });
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));
const filtersButton = () => all('button').find((node) => node.textContent.startsWith(strings.search.filtersLabel)) as FakeNode;

it('sonuç gruplarının sırası: adında, ilçesi, metninde, kaynağı', () => {
  open(REAL.everyTier);
  const labels = all('p')
    .filter((node) => node.attributes.get('class')?.includes('tracking-label'))
    .map((node) => node.textContent);
  expect(labels.slice(1)).toEqual(['ADINDA GEÇENLER', 'İLÇESİ TUTANLAR', 'METNİNDE GEÇENLER', 'KAYNAĞI TUTANLAR']);
  expect(listNames()).toEqual(['Adında geçenler', 'İlçesi tutanlar', 'Metninde geçenler', 'Kaynağı tutanlar']);
});

it('Süzgeçler kapanınca çift dokunuşun ikincisi arkadaki satırı ve düğmeyi açmaz; süre geçince açar', async () => {
  open('harput');
  const link = () => all('ul')[0].querySelector('a') as FakeNode;
  await tap(filtersButton());
  later();
  // Alttaki "N sonucu göster".
  await tap(all('button', sheet() as FakeNode).at(-1) as FakeNode);
  await settle();
  expect(sheet()).toBeNull();
  await tap(link());
  expect(heading()).toBe(strings.search.title);
  await tap(filtersButton());
  expect(sheet()).toBeNull();
  later();
  await tap(link());
  expect(heading()).toBe('record');
});

it('Süzgeçler’de il seçiliyken il listesi vurgu rengindedir, “Tüm iller”de değildir', async () => {
  const store = open('');
  await tap(filtersButton());
  const look = () => {
    const id = all('label', sheet() as FakeNode).find((node) => node.textContent === strings.search.provinceLabel)?.attributes.get('for');
    const select = all('select', sheet() as FakeNode).find((node) => node.attributes.get('id') === id);
    return (select?.attributes.get('class') ?? '').split(' ').filter((name) => /^(border|text)-(accent|ink)$/.test(name));
  };
  expect(look()).toEqual(['border-ink', 'text-ink']);
  act(() => store.setProvince(ELAZIG));
  expect(look()).toEqual(['border-accent', 'text-accent']);
});

it('görünmez olan “Bu ay” il sonucunu gizlemez', () => {
  // Örnek Malatya'da bu ay hiçbir kayıt yok: ay dönüp eşleşme kalmadığında da durum budur.
  open('malatya', { province: MALATYA, thisMonth: true });
  expect(listNames()[0]).toBe(strings.search.provincesListLabel);
});

it('depo “Bu ay” için ayı telefonun o günkü tarihinden okur', () => {
  const chosenIn = (month: number) => {
    vi.setSystemTime(new Date(2026, month, 15, 12));
    const store = createSearchStore();
    store.setProvince(ELAZIG);
    store.setPractical('thisMonth', true);
    return store.getState().filters.thisMonth;
  };
  expect(chosenIn(REAL.monthWithRecords)).toBe(true);
  // O ay kaydı olmayan ilde süzgeç görünmez, seçilemez.
  expect(chosenIn(REAL.monthWithout)).toBe(false);
});

it('iki satıra geçebilen seçili süzgeç çipi sarılır ve dikey boşluk taşır', () => {
  expect(CHIP_WRAP.split(' ')).toEqual(expect.arrayContaining(['max-w-full', 'py-1.5', 'wrap-anywhere']));
  open('', { province: ELAZIG });
  const chip = all('button').find((node) => node.attributes.get('aria-label') === strings.search.removeFilter('Elazığ'));
  expect(chip?.attributes.get('class')?.split(' ')).toEqual(expect.arrayContaining(CHIP_WRAP.split(' ')));
});
