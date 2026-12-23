// Ara'da "Liste" süzgeci: Süzgeçler sayfası, seçili süzgeç çipi, listenin silinmesi, uygulama kapanınca unutulma.
// Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, page, type FakeNode } from './dom.testHelper';
import { createJournalController, readyState, type JournalController } from '../lib/journal/controller';
import { EMPTY_JOURNAL, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { recordKeys } from '../lib/journal/sampleJournal.testHelper';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { EMPTY_PREFS } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import { SearchProvider } from '../lib/searchState';
import { strings } from '../strings';
import { fromFake, nameProblems, textProblems, touchProblems, widthProblems } from './a11yRules.testHelper';
import { SearchScreen } from './SearchScreen';

const [A, B, C] = ['lmja3k9z0', 'lmja3k9z1', 'lmja3k9z2'];
const PLACES = recordKeys(23, 'yer').slice(0, 2);
const JOURNAL: Journal = {
  ...EMPTY_JOURNAL,
  lists: {
    [A]: { name: 'Çocuklarla', color: 'teal', items: [...PLACES, recordKeys(23, 'lezzet')[0]] },
    [B]: { name: 'Kebaplarım', color: 'navy', items: [recordKeys(44, 'lezzet')[0]] },
    [C]: { name: 'Bayramda gidilecek', color: 'purple' },
  },
};

let cleanup: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 12) });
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

// Depo App'teki gibi sağlayıcıda kurulur ve defteri oradan okur.
function open(journal: Journal = JOURNAL): { controller: JournalController; files: Map<string, string>; close: () => void } {
  const adapter = createMemoryAdapter();
  const controller = createJournalController({ storage: createJournalStorage(adapter), initialState: readyState(journal) });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <PrefsProvider initialPrefs={EMPTY_PREFS}>
        <SearchProvider>
          <NavigationProvider>
            <Current />
          </NavigationProvider>
        </SearchProvider>
      </PrefsProvider>
    </JournalProvider>,
    '#/ara',
  );
  let closed = false;
  const close = () => {
    if (!closed) {
      closed = true;
      unmount();
      controller.dispose();
    }
  };
  cleanup.push(close);
  return { controller, files: adapter.files, close };
}

const all = (tag: string, root: FakeNode = page) => root.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const sheet = () => page.querySelector('dialog');
const nameOf = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
async function tap(name: string) {
  const found = all('button', sheet() ?? page).filter((node) => nameOf(node) === name);
  expect(found, name).toHaveLength(1);
  await act(async () => {
    found[0].focus();
    found[0].dispatch('click');
  });
  // Çift dokunuş korumaları biter, "close" olayı gelir.
  await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));
  vi.setSystemTime(Date.now() + 1000);
}
function picker(label: string): FakeNode | undefined {
  const id = all('label', sheet() ?? page).find((node) => node.textContent === label)?.attributes.get('for');
  return all('select', sheet() ?? page).find((node) => node.attributes.get('id') === id);
}
const optionsOf = (label: string) => picker(label)?.options.map((node) => node.textContent);
const chosen = (label: string) =>
  picker(label)?.options.filter((node) => (node as FakeNode & { selected: boolean }).selected).map((node) => node.textContent);
function choose(label: string, text: string) {
  const select = picker(label) as FakeNode & { value?: string };
  const option = select.options.find((node) => node.textContent === text) as FakeNode & { value: string };
  expect(option, text).toBeDefined();
  return act(async () => {
    select.value = option.value;
    select.dispatch('change');
  });
}
const countLine = () => page.descendants().find((node) => node.attributes.get('aria-live') === 'polite')?.textContent;
const chips = () => all('button').map(nameOf).filter((name) => name.endsWith('süzgecini kaldır'));
const rowCount = () => all('li').length;

describe('Süzgeçler sayfasında “Liste”', () => {
  it('kaydı olan kendi listelerini oluşturulma sırasıyla sunar; hazır liste yoktur, seçilince vurgu rengindedir', async () => {
    open();
    await tap('Süzgeçler');
    expect(optionsOf('Liste')).toEqual(['Hepsi', 'Çocuklarla', 'Kebaplarım']);
    expect(chosen('Liste')).toEqual(['Hepsi']);
    expect(picker('Liste')?.attributes.get('class')).toContain('border-ink');
    await choose('Liste', 'Çocuklarla');
    expect(chosen('Liste')).toEqual(['Çocuklarla']);
    expect(picker('Liste')?.attributes.get('class')).toContain('border-accent');
    const root = fromFake(page.body);
    expect([touchProblems(root), widthProblems(root), nameProblems(root), textProblems(root)]).toEqual([[], [], [], []]);
    await tap('3 sonucu göster');
    expect([chips(), countLine(), rowCount()]).toEqual([['Çocuklarla listesinin süzgecini kaldır'], '3 SONUÇ', 3]);
    expect(all('button').map(nameOf)).toContain('Süzgeçler (1)');
  });

  it.each([
    ['listesi olmayan', EMPTY_JOURNAL],
    ['listeleri boş', { ...JOURNAL, lists: { [C]: { name: 'Bayramda gidilecek', color: 'purple' } } } satisfies Journal],
  ])('%s defterde çizilmez', async (_, journal) => {
    open(journal);
    await tap('Süzgeçler');
    expect(picker('Liste')).toBeUndefined();
    expect(sheet()?.textContent).not.toContain('Liste');
  });

  it('seçili ilde ve türde kaydı olan listeler görünür; kaydı kalmayan seçim “Hepsi”ne döner ve sayı doğrudur', async () => {
    open();
    await tap('Süzgeçler');
    await choose('Liste', 'Çocuklarla');
    await tap('Lezzetler');
    expect([optionsOf('Liste'), chosen('Liste')]).toEqual([['Hepsi', 'Çocuklarla', 'Kebaplarım'], ['Çocuklarla']]);
    await choose('İl', 'Malatya');
    expect([optionsOf('Liste'), chosen('Liste')]).toEqual([['Hepsi', 'Kebaplarım'], ['Hepsi']]);
    const foods = recordKeys(44, 'lezzet').length;
    expect(sheet()?.textContent).toContain(`${foods} sonucu göster`);
    await tap('Mekânlar');
    expect(picker('Liste')).toBeUndefined();
  });

  it('“Sıfırla” listeyi de sıfırlar', async () => {
    open();
    await tap('Süzgeçler');
    await choose('Liste', 'Kebaplarım');
    await tap('Sıfırla');
    expect(chosen('Liste')).toEqual(['Hepsi']);
  });
});

describe('seçili liste', () => {
  async function pickList() {
    await tap('Süzgeçler');
    await choose('Liste', 'Çocuklarla');
    await tap('3 sonucu göster');
  }

  it('çipine dokununca kalkar, odak “Süzgeçler”dedir', async () => {
    open();
    await pickList();
    await tap('Çocuklarla listesinin süzgecini kaldır');
    expect([chips(), countLine(), page.activeElement.textContent]).toEqual([[], '', 'Süzgeçler']);
  });

  it('adı bir ilin adıyla aynı olan listenin çipi, o il de seçiliyken okunuşta ayrılır', async () => {
    const { controller } = open();
    await act(async () => void controller.updateList(A, { name: 'Elazığ', color: 'teal' }));
    await tap('Süzgeçler');
    await choose('İl', 'Elazığ');
    await choose('Liste', 'Elazığ');
    expect(chips()).toEqual(['Elazığ süzgecini kaldır', 'Elazığ listesinin süzgecini kaldır']);
  });

  it('adı değişince çip yeni adı yazar; listeden çıkan kayıt sonuçlardan da çıkar', async () => {
    const { controller } = open();
    await pickList();
    await act(async () => void controller.updateList(A, { name: 'Torunlarla', color: 'teal' }));
    expect(chips()).toEqual(['Torunlarla listesinin süzgecini kaldır']);
    await act(async () => void controller.setListItem(A, PLACES[0], false));
    expect([countLine(), rowCount()]).toEqual(['2 SONUÇ', 2]);
  });

  it('silinince süzgeç kalkar; sayı öteki süzgeçlerin sayısıdır', async () => {
    const { controller } = open();
    await tap('Süzgeçler');
    await choose('İl', 'Elazığ');
    await tap('Gezilecek');
    await choose('Liste', 'Çocuklarla');
    await tap('2 sonucu göster');
    expect(chips()).toEqual([...['Elazığ', 'Gezilecek'].map(strings.search.removeFilter), strings.search.removeListFilter('Çocuklarla')]);
    await act(async () => void controller.deleteList(A));
    expect(chips()).toEqual(['Elazığ', 'Gezilecek'].map(strings.search.removeFilter));
    expect(countLine()).toBe(`${recordKeys(23, 'yer').length} SONUÇ`);
  });

  it('uygulama kapanıp açılınca unutulur; defterin dosyasına yazılmaz', async () => {
    const { files, close } = open();
    await pickList();
    expect([...files.keys()]).toEqual([]);
    close();
    open();
    expect([chips(), countLine()]).toEqual([[], '']);
  });
});
