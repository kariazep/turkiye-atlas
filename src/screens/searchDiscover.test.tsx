// Ara'nın yazmadan önceki hâlinde "BU AY" bölümü ve "Şansıma" düğmesi: Elazığ'ın gerçek verisiyle, küçük DOM taklidinde.
import { act, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, enterAddress, mount, page } from './dom.testHelper';
import { MarkSheetProvider } from '../components/MarkSheet';
import { RecordRow } from '../components/RecordRow';
import { discoverCandidates, randomUnvisited, recordsOfMonth, type DiscoverRecord } from '../lib/discover';
import { LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit, setWish, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { formatRoute, type Route } from '../lib/route';
import { DEFAULT_ATLAS_FILTERS } from '../lib/searchFilters';
import { SearchProvider, createSearchStore } from '../lib/searchState';
import { strings } from '../strings';
import { fromFake, nameProblems, textProblems, touchProblems, widthProblems } from './a11yRules.testHelper';
import { Lucky } from './search/Discover';
import { atlasByPlate } from '../data/atlas/index.ts';
import { SearchScreen } from './SearchScreen';

// Atlasta yalnızca Elazığ dosyası kalır: öteki illere ay yazılınca bölümün kayıtları değişmez.
vi.mock('../data/atlas/index.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../data/atlas/index.ts')>();
  return { ...original, atlasByPlate: Object.freeze({ 23: original.atlasByPlate[23] }) };
});

const ARA = '#/ara';
const APRIL = 3;
const JULY = 6;
const DECEMBER = 11;
// Elazığ'ın verisine bağlı beklentiler (içeriği değişince burası güncellenir).
const REAL = {
  july: ['Buzluk Mağarası', 'Hazar Gölü', 'Elazığ Vişnesi'],
  julyMetas: ['Gezilecek · Elazığ', 'Gezilecek · Elazığ', 'Lezzetler · Elazığ'],
  julyCount: 6,
  december: ['Hazarbaba Kayak Merkezi'],
};
const HINT = 'Gitmediğin rastgele bir kaydı açar.';

const visit = (journal: Journal, { type, record }: DiscoverRecord) => addVisit(journal, type, record.id, '2026-10-01');
const routeOf = ({ type, plate, record }: DiscoverRecord): Route => ({ name: 'record', plate, type, id: record.id });
const hashOf = (record: DiscoverRecord) => formatRoute(routeOf(record));
const [JULY_FIRST] = recordsOfMonth(JULY + 1, atlasByPlate);

let cleanup: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  page.activeElement = page.body;
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function Current({ children }: { children: ReactNode }) {
  const { route } = useNavigation();
  if (route.name === 'search') {
    return children;
  }
  return (
    <>
      <h1>{formatRoute(route)}</h1>
      {/* Başka bir ekrandaki satır: işaret sayfası oradan da açılır. */}
      {route.name === 'journal' ? (
        <ul aria-label="Defter">
          <RecordRow to={routeOf(JULY_FIRST)} name={JULY_FIRST.record.name} meta="Ek" markable />
        </ul>
      ) : null}
    </>
  );
}

function open(month = DECEMBER, journal: Journal | JournalState = EMPTY_JOURNAL, node: ReactNode = <SearchScreen />) {
  vi.setSystemTime(new Date(2026, month, 22, 12));
  const store = createSearchStore();
  const state = 'status' in journal ? journal : readyState(journal);
  const unmount = mount(
    <JournalProvider initialState={state}>
      <SearchProvider store={store}>
        <NavigationProvider>
          <MarkSheetProvider>
            <Current>{node}</Current>
          </MarkSheetProvider>
        </NavigationProvider>
      </SearchProvider>
    </JournalProvider>,
    ARA,
  );
  cleanup.push(unmount);
  return store;
}

const all = (tag: string, root: FakeNode = page) =>
  root.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const nameOf = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
const buttons = (name: string) => all('button').filter((node) => nameOf(node) === name);
const lucky = () => buttons('Şansıma')[0];
// Ara'da ekranın başlığı, öteki rotalarda rotanın adresi.
const heading = () => page.querySelector('h1')?.textContent;
const input = () => page.querySelector('input') as FakeNode;
const labels = () =>
  all('p')
    .filter((node) => node.attributes.get('class')?.includes('tracking-label'))
    .map((node) => node.textContent);
const list = (label: string) => all('ul').find((node) => node.attributes.get('aria-label') === label) as FakeNode;
const line = (row: FakeNode, start: string) =>
  all('span', row).find((node) => node.attributes.get('class')?.startsWith(start))?.textContent;
const rows = (label = 'Bu ay') => all('li', list(label));
const names = (label?: string) => rows(label).map((row) => line(row, 'font-serif'));

function tap(node: FakeNode) {
  return act(async () => {
    node.focus();
    node.dispatch('click');
  });
}
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));

describe('Ara, yazmadan önce: “Bu ay”', () => {
  it('temmuzda ay adıyla etiket, ilk üç kayıt ve sayısıyla “Tümünü gör”', () => {
    open(JULY);
    expect(labels()).toEqual(['BU AY · TEMMUZ']);
    expect(names()).toEqual(REAL.july);
    expect(buttons(`Tümünü gör (${REAL.julyCount})`)).toHaveLength(1);
  });

  it('aralıkta tek satır vardır, “Tümünü gör” yoktur', () => {
    open(DECEMBER);
    expect(labels()).toEqual(['BU AY · ARALIK']);
    expect(names()).toEqual(REAL.december);
    expect(page.textContent).not.toContain('Tümünü gör');
  });

  it('bu ay kaydı yoksa bölüm çizilmez; “Şansıma” kalır', () => {
    open(APRIL);
    expect(page.textContent).not.toContain('BU AY');
    expect(all('ul')).toEqual([]);
    expect(lucky()).toBeDefined();
  });

  it('sırası: yönlendirme, “Bu ay”, “Şansıma”, açıklaması', () => {
    open(JULY);
    const text = page.textContent;
    const at = [strings.search.hint, 'BU AY', 'Tümünü gör', 'Şansıma', HINT].map((part) => text.indexOf(part));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it('satırlar sonuç listesindeki Ara satırının aynısıdır: adlı simge, ek bilgi, daire; etiket ve ek satır yok', async () => {
    const [first] = recordsOfMonth(JULY + 1, atlasByPlate);
    open(JULY, visit(visit(EMPTY_JOURNAL, first), first));
    expect(rows().map((row) => line(row, 'font-sans text-meta'))).toEqual([`${REAL.julyMetas[0]} · 2 kez`, ...REAL.julyMetas.slice(1)]);
    // Aynı kaydın iki listedeki çizimi, öğe öğe.
    const drawn = (node: FakeNode): unknown => [node.nodeName, node.nodeValue, [...node.attributes], node.childNodes.map(drawn)];
    const before = new Map(rows().map((row) => [line(row, 'font-serif'), drawn(row)]));
    for (const row of rows()) {
      expect(all('svg', row)[0].attributes.get('aria-label')).toBeTruthy();
      expect(all('button', row)).toHaveLength(1);
      expect(line(row, 'mt-0.5 truncate')).toBeUndefined();
    }
    await tap(buttons(`Tümünü gör (${REAL.julyCount})`)[0]);
    const after = new Map(rows('Kayıt sonuçları').map((row) => [line(row, 'font-serif'), drawn(row)]));
    for (const [name, row] of before) {
      expect(after.get(name), name).toEqual(row);
    }
  });

  it('“Tümünü gör” “Bu ay” süzgecini açar: sonuç listesi gelir, odak “Süzgeçler” düğmesindedir', async () => {
    const store = open(JULY);
    await tap(buttons(`Tümünü gör (${REAL.julyCount})`)[0]);
    expect(store.getState().filters).toEqual({ ...DEFAULT_ATLAS_FILTERS, thisMonth: true });
    expect(page.textContent).not.toContain('BU AY');
    expect(lucky()).toBeUndefined();
    expect(page.textContent).not.toContain(strings.search.hint);
    expect(labels()).toEqual([`${REAL.julyCount} SONUÇ`]);
    expect(rows('Kayıt sonuçları')).toHaveLength(REAL.julyCount);
    expect(buttons('Bu ay süzgecini kaldır')).toHaveLength(1);
    expect(page.activeElement).toBe(buttons('Süzgeçler (1)')[0]);
  });

  it('bir satırdan kayda gidip dönünce arama kutusu kendiliğinden odaklanmaz', async () => {
    open(JULY);
    expect(page.activeElement).toBe(input());
    await tap(rows()[0].querySelector('a') as FakeNode);
    expect(heading()).toBe(hashOf(recordsOfMonth(JULY + 1, atlasByPlate)[0]));
    await browserBack(ARA);
    expect(names()).toEqual(REAL.july);
    // Odak kutuda değil, gidilen satırın bağlantısında.
    expect(page.activeElement).toBe(rows()[0].querySelector('a'));
  });
});

describe('işaret sayfasındaki “Kaydı aç”', () => {
  // Satırın dairesinden kaydın sayfasına.
  async function openFromSheet(label: string) {
    await tap(all('button', rows(label)[0])[0]);
    // Çift dokunuş korumasının süresi geçer.
    vi.setSystemTime(Date.now() + 1000);
    await tap(buttons(strings.mark.openRecord)[0]);
    await settle();
    expect(page.querySelector('dialog')).toBeNull();
    expect(heading()).toBe(hashOf(JULY_FIRST));
  }

  it('Ara’dan kayda gidip dönünce arama kutusu kendiliğinden odaklanmaz; sonraki yeni girişte odaklanır', async () => {
    open(JULY, visit(EMPTY_JOURNAL, JULY_FIRST));
    expect(page.activeElement).toBe(input());
    await openFromSheet('Bu ay');
    await browserBack(ARA);
    expect(names()).toEqual(REAL.july);
    expect(page.activeElement).toBe(rows()[0].querySelector('a'));
    await browserBack('#/harita');
    await enterAddress(ARA);
    expect(page.activeElement).toBe(input());
  });

  it('başka bir ekrandan kayda gidilmişse Ara’ya girince kutu odaklanır', async () => {
    open(JULY, visit(EMPTY_JOURNAL, JULY_FIRST));
    await browserBack('#/defterim');
    await openFromSheet('Defter');
    await browserBack(ARA);
    expect(page.activeElement).toBe(input());
  });
});

describe('Ara, yazmadan önce: “Şansıma”', () => {
  it.each([0, 0.42, 0.999999])('rastgele sayı %d: seçilen gidilmemiş kaydın sayfası açılır', async (random) => {
    const [first, second] = discoverCandidates(atlasByPlate);
    // İlk aday gidilmiş, ikincisi istek listesinde: 0 ikinciyi verir.
    const journal = setWish(visit(EMPTY_JOURNAL, first), second.type, second.record.id, true, '2026-12-01');
    open(DECEMBER, journal, <Lucky random={() => random} />);
    await tap(lucky());
    const chosen = randomUnvisited(journal, random, atlasByPlate) as DiscoverRecord;
    expect(heading()).toBe(hashOf(chosen));
    if (random === 0) {
      expect(chosen).toBe(second);
    }
  });

  it('rastgele sayı çizimde değil, dokununca bir kez üretilir', async () => {
    const random = vi.fn(() => 0.5);
    open(DECEMBER, EMPTY_JOURNAL, <Lucky random={random} />);
    expect(random).not.toHaveBeenCalled();
    await tap(lucky());
    expect(random).toHaveBeenCalledTimes(1);
  });

  it('defter okunmadan düğme pasiftir; okununca açılır', async () => {
    open(DECEMBER, LOADING_STATE);
    expect(lucky().attributes.has('disabled')).toBe(true);
    expect(page.textContent).toContain(HINT);
    await settle();
    expect(lucky().attributes.has('disabled')).toBe(false);
  });

  it('hepsi gidilmişse düğme ve açıklaması çizilmez; son aday kalınca yine vardır', () => {
    const [last, ...rest] = discoverCandidates(atlasByPlate);
    const almost = rest.reduce(visit, EMPTY_JOURNAL);
    open(DECEMBER, almost);
    expect(lucky()).toBeDefined();
    cleanup.splice(0).forEach((run) => run());
    open(DECEMBER, visit(almost, last));
    expect(lucky()).toBeUndefined();
    expect(page.textContent).not.toContain(HINT);
  }, 30_000);

  it('geçmişe giriş ekler; geri dönünce Ara gelir ve arama kutusu kendiliğinden odaklanmaz', async () => {
    const push = vi.spyOn(window.history, 'pushState');
    vi.spyOn(Math, 'random').mockReturnValue(0);
    open(DECEMBER);
    await tap(lucky());
    const [first] = discoverCandidates(atlasByPlate);
    expect(heading()).toBe(hashOf(first));
    expect(push.mock.calls.map(([, , hash]) => hash)).toEqual([hashOf(first)]);
    await browserBack(ARA);
    expect(heading()).toBe('Ara');
    expect(lucky()).toBeDefined();
    // Kayda bağlantıyla değil düğmeyle gidildi: dönüşte odak ana bölgede.
    expect(page.activeElement).toBe(page.querySelector('main'));
  });
});

describe('Ara, yazmadan önce: erişilebilirlik', () => {
  it('satırlar ve düğmeler 48\'lik hedef taşır; yazıda sabit yükseklik ve satır kırmama yok; hepsinin adı var', () => {
    open(JULY);
    const root = fromFake(page.body);
    expect([touchProblems(root), textProblems(root), widthProblems(root), nameProblems(root)]).toEqual([[], [], [], []]);
    for (const button of [lucky(), buttons(`Tümünü gör (${REAL.julyCount})`)[0]]) {
      const classes = button.attributes.get('class') ?? '';
      expect(classes).toMatch(/\bmin-h-touch\b/);
      expect(classes).not.toMatch(/(^| )h-|whitespace-nowrap|truncate/);
    }
  });
});
