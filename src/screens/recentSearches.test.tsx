// Ara'daki son aramalar: ne zaman kaydedildikleri, bölümün çizimi ve odak. Gerçek react-dom istemcisi küçük bir DOM
// taklidiyle, ayar dosyası bellekte çalışır; gerçek klavye telefonda denenir.
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, mount, page } from './dom.testHelper';
import { CHIP_WRAP } from '../components/Chip';
import { MarkSheetProvider } from '../components/MarkSheet';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createMemoryAdapter } from '../lib/journal/storage';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { PREFS_FILE, createPrefsController } from '../lib/prefs/controller';
import { PrefsProvider } from '../lib/prefs/react';
import { DEFAULT_ATLAS_FILTERS } from '../lib/searchFilters';
import { SearchProvider, createSearchStore, type SearchState } from '../lib/searchState';
import {
  classesOf,
  descendants,
  fromFake,
  headingProblems,
  nameProblems,
  textOf,
  textProblems,
  touchProblems,
  widthProblems,
} from './a11yRules.testHelper';
import { SearchScreen } from './SearchScreen';

const ARA = '#/ara';
const BACKUP = { on: '2026-12-01', fingerprint: '0a1b2c3d' };
const LONG = 'x'.repeat(60);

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

// gate: ayar dosyasının okunması bu söz tutulana kadar bekler.
async function open(recent: string[], state: Partial<SearchState> = {}, gate: Promise<void> = Promise.resolve()) {
  const file = { schemaVersion: 1, backup: BACKUP, ...(recent.length > 0 ? { recentSearches: recent } : {}) };
  const memory = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify(file) });
  const writeText = vi.fn(memory.writeText);
  const prefs = createPrefsController({ ...memory, writeText, readText: (name) => gate.then(() => memory.readText(name)) });
  const store = createSearchStore(state);
  const unmount = mount(
    <JournalProvider initialState={readyState(EMPTY_JOURNAL)}>
      <PrefsProvider controller={prefs}>
        <SearchProvider store={store}>
          <NavigationProvider>
            <MarkSheetProvider>
              <Current />
            </MarkSheetProvider>
          </NavigationProvider>
        </SearchProvider>
      </PrefsProvider>
    </JournalProvider>,
    ARA,
  );
  cleanup.push(unmount);
  await act(async () => {});
  return { store, writeText, saved: () => JSON.parse(memory.files.get(PREFS_FILE) ?? '') };
}

const all = (tag: string, root: FakeNode = page) =>
  root.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const input = () => page.querySelector('input') as FakeNode;
const group = () => page.descendants().find((node) => node.attributes.get('aria-label') === 'Son aramalar');
const searches = () => (group() ? all('button', group()).map((node) => node.textContent) : null);
const named = (name: string) =>
  all('button').find((node) => (node.attributes.get('aria-label') ?? node.textContent) === name) as FakeNode;
const listLinks = (label: string) =>
  all('a', all('ul').find((node) => node.attributes.get('aria-label') === label) as FakeNode);

const tap = (node: FakeNode) =>
  act(async () => {
    node.focus();
    node.dispatch('click');
  });
const type = (value: string) => act(async () => void Object.assign(input(), { value }).dispatch('input'));
const press = (key: string) => act(async () => void input().dispatch('keydown', true, 0, { key }));

it('bölüm yönlendirmenin altındadır: etiket, “Temizle” ve en yenisi başta aramalar', async () => {
  await open(['palu', 'köfte', 'harput']);
  expect(searches()).toEqual(['palu', 'köfte', 'harput']);
  const order = page.descendants().filter((node) => node.childNodes[0]?.nodeValue).map((node) => node.textContent);
  const start = order.findIndex((text) => text.startsWith('Ad, ilçe, kayıt metni'));
  expect(order.slice(start + 1, start + 6)).toEqual(['SON ARAMALAR', 'Temizle', 'palu', 'köfte', 'harput']);
});

it('kayıt yokken, ayarlar okunmadan ve sorgu ya da süzgeç varken bölüm yoktur', async () => {
  await open([]);
  expect(searches()).toBeNull();
  expect(page.textContent).not.toContain('SON ARAMALAR');
  cleanup.splice(0).forEach((run) => run());

  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await open(['palu'], {}, gate);
  expect(searches()).toBeNull();
  await act(async () => release());
  expect(searches()).toEqual(['palu']);
  await type('har');
  expect(searches()).toBeNull();
  cleanup.splice(0).forEach((run) => run());

  await open(['palu'], { filters: { ...DEFAULT_ATLAS_FILTERS, kind: 'yer' } });
  expect(searches()).toBeNull();
});

it('aramaya dokununca kutuya yazılır, sonuçlar gelir, odak kutudadır; dosya yazılmaz', async () => {
  const { store, writeText } = await open(['palu', 'harput']);
  await tap(named('harput'));
  expect(store.getState().query).toBe('harput');
  expect(listLinks('Adında geçenler').length).toBeGreaterThan(0);
  expect(searches()).toBeNull();
  expect(page.activeElement).toBe(input());
  expect(writeText).not.toHaveBeenCalled();
});

it('“Temizle” bölümü kaldırır, dosyada alan bırakmaz, ötekilere dokunmaz; odak kutudadır', async () => {
  const { saved } = await open(['palu', 'harput']);
  await tap(named('Temizle'));
  expect(searches()).toBeNull();
  expect(page.textContent).not.toContain('SON ARAMALAR');
  expect(page.activeElement).toBe(input());
  expect(saved()).toStrictEqual({ schemaVersion: 1, backup: BACKUP });
});

it.each([
  ['kayıt', 'Adında geçenler', 'record'],
  ['il', 'İl sonuçları', 'province'],
])('%s satırının bağlantısına dokununca sorgu bir kez eklenir; dönünce bölümün başındadır', async (_name, list, screen) => {
  const { store, writeText, saved } = await open(['palu']);
  await type(' elazığ ');
  await tap(listLinks(list)[0]);
  expect(page.querySelector('h1')?.textContent).toBe(screen);
  expect(saved().recentSearches).toEqual(['elazığ', 'palu']);
  expect(writeText).toHaveBeenCalledTimes(1);
  await act(async () => store.setQuery(''));
  await browserBack(ARA);
  expect(searches()).toEqual(['elazığ', 'palu']);
});

it('klavyenin arama tuşu sorguyu bir kez ekler; ekran, adres ve sorgu değişmez, öteki tuşlar eklemez', async () => {
  const { store, writeText, saved } = await open([]);
  const pushState = vi.spyOn(window.history, 'pushState');
  const replaceState = vi.spyOn(window.history, 'replaceState');
  cleanup.push(() => [pushState, replaceState].forEach((spy) => spy.mockRestore()));
  expect(input().attributes.get('enterkeyhint')).toBe('search');
  // Formda olmayan kutuda Enter gönderim yapmaz.
  expect(input().path().some((node) => node.nodeName === 'FORM')).toBe(false);
  await type('köfte');
  await press('e');
  expect(writeText).not.toHaveBeenCalled();
  await press('Enter');
  expect(saved().recentSearches).toEqual(['köfte']);
  expect(writeText).toHaveBeenCalledTimes(1);
  expect(store.getState().query).toBe('köfte');
  expect(window.location.hash).toBe(ARA);
  expect(pushState).not.toHaveBeenCalled();
  expect(replaceState).not.toHaveBeenCalled();
  await type('k');
  await press('Enter');
  expect(writeText).toHaveBeenCalledTimes(1);
});

it('yazmak, süzmek, sıralamak, “daha göster”, satırdaki daire ve geri çıkmak dosyaya hiç yazmaz', async () => {
  const { store, writeText } = await open([]);
  for (const text of ['e', 'el', 'ela']) {
    await type(text);
  }
  await act(async () => store.setKind('yer'));
  await act(async () => store.setSort('name'));
  await type('a');
  const rows = listLinks('Kayıt sonuçları').length;
  await tap(named('60 kayıt daha göster'));
  expect(listLinks('Kayıt sonuçları').length).toBe(rows + 60);
  const mark = all('button', all('li')[0])[0];
  await tap(mark);
  expect(page.querySelector('dialog')?.open).toBe(true);
  await browserBack('#/defterim');
  expect(page.querySelector('h1')?.textContent).toBe('journal');
  expect(writeText).not.toHaveBeenCalled();
});

it('sorgu boşken süzgeçle bulunan sonucu açmak dosyaya yazmaz', async () => {
  const { writeText } = await open([], { filters: { ...DEFAULT_ATLAS_FILTERS, kind: 'yer' } });
  await tap(listLinks('Kayıt sonuçları')[0]);
  expect(page.querySelector('h1')?.textContent).toBe('record');
  expect(writeText).not.toHaveBeenCalled();
});

it('düğmeler hedef sınıflıdır; uzun arama kesilmez, sarılır; erişilebilirlik taramalarından geçer', async () => {
  await open([LONG, 'palu']);
  const root = fromFake(page.body);
  expect(touchProblems(root)).toEqual([]);
  expect(widthProblems(root)).toEqual([]);
  expect(nameProblems(root)).toEqual([]);
  expect(headingProblems(root)).toEqual([]);
  expect(textProblems(root)).toEqual([]);
  const long = descendants(root).find((item) => item.tag === 'button' && textOf(item) === LONG)!;
  expect(classesOf(long)).toEqual(expect.arrayContaining(['min-h-touch-min', ...CHIP_WRAP.split(' ')]));
  expect(classesOf(long).filter((name) => /^(truncate|line-clamp|whitespace-nowrap|h-)/.test(name))).toEqual([]);
  expect(classesOf(long.parent!)).toContain('flex-wrap');
});
