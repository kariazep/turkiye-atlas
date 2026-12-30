// Ara'nın arama kutusu ne zaman kendiliğinden odaklanır: yalnızca yazmadan önceki hâlde ve yeni girişte; geri ya da
// ileri ile gelinince değil. Uygulamanın kendisi, gerçek gezinmeyle ve gerçek tarayıcı gibi davranan geçmişle
// (dom.testHelper.ts) çizilir; klavyenin açılması telefonda denenir.
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, browserForward, enterAddress, mount, page } from './dom.testHelper';
import { App } from '../App';
import { recordsOfMonth } from '../lib/discover';
import { createMemoryAdapter } from '../lib/journal/storage';
import { NavigationProvider, useNavigation, type Navigation } from '../lib/navigation';
import { createPrefsController } from '../lib/prefs/controller';
import { JOURNAL_ROUTE, MAP_ROUTE, SEARCH_ROUTE, formatRoute } from '../lib/route';
import { atlasByPlate } from '../data/atlas/index.ts';
import { strings } from '../strings';

const ARA = '#/ara';
const DEFTERIM = '#/defterim';

let cleanup: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  // Temmuzda "Bu ay" bölümünde satır vardır.
  vi.setSystemTime(new Date(2026, 6, 22, 12));
  page.activeElement = page.body;
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));

async function open(hash: string) {
  const prefs = createPrefsController(createMemoryAdapter(), { schemaVersion: 1, introSeen: true });
  cleanup.push(mount(<App prefsController={prefs} />, hash));
  // Defter okunur.
  await settle();
}

const all = (tag: string, root: FakeNode = page) =>
  root.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const nameOf = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
const heading = () => page.querySelector('h1')?.textContent;
const boxFocused = () => page.activeElement === page.querySelector('input');
const address = () => window.location.hash;

// Adı verilen düğme ya da bağlantı; sayfa (dialog) açıkken yalnızca sayfadaki.
async function tap(name: string) {
  const root = page.querySelector('dialog') ?? page;
  const [target] = [...all('button', root), ...all('a', root)].filter((node) => nameOf(node) === name);
  expect(target, name).toBeDefined();
  await tapNode(target);
}
function tapNode(node: FakeNode) {
  return act(async () => {
    node.focus();
    node.dispatch('click');
  });
}
const monthRow = () =>
  all('li', all('ul').find((node) => node.attributes.get('aria-label') === strings.search.thisMonth))[0];
const type = (value: string) =>
  act(async () => void Object.assign(page.querySelector('input') as FakeNode, { value }).dispatch('input'));

function expectSearch(focused: boolean) {
  expect(heading()).toBe(strings.search.title);
  expect(boxFocused()).toBe(focused);
}

describe('yazmadan önceki Ara', () => {
  it('ilk açılışta ve büyüteçle her yeni girişte kutu odaktadır', async () => {
    await open(ARA);
    expectSearch(true);
    for (const hash of [DEFTERIM, '#/harita']) {
      await enterAddress(hash);
      await tap(strings.nav.search);
      expectSearch(true);
    }
    // Elle yazılan adres de yeni giriştir.
    await enterAddress(DEFTERIM);
    await enterAddress(ARA);
    expectSearch(true);
  });

  it('satır bağlantısıyla kayda gidip dönünce odaklanmaz', async () => {
    await open(ARA);
    await tapNode(monthRow().querySelector('a') as FakeNode);
    expect(heading()).toBe(recordsOfMonth(7, atlasByPlate)[0].record.name);
    await browserBack(ARA);
    expectSearch(false);
  });

  it('ekrandaki geri düğmesiyle dönünce de odaklanmaz; ileri gidip yeniden dönünce de', async () => {
    await open(ARA);
    await tapNode(monthRow().querySelector('a') as FakeNode);
    await tap(strings.nav.back);
    expectSearch(false);
    await browserForward();
    expect(heading()).toBe(recordsOfMonth(7, atlasByPlate)[0].record.name);
    await browserBack(ARA);
    expectSearch(false);
  });

  it('“Şansıma” ile kayda gidip dönünce odaklanmaz', async () => {
    await open(ARA);
    await tap(strings.discover.lucky);
    expect(address()).toMatch(/^#\/il\/\d+\/(yer|lezzet)\//);
    await browserBack(ARA);
    expectSearch(false);
  });

  it('“Bu ay” satırının dairesinden işaret sayfasını, oradan “Kaydı aç”ı açıp dönünce odaklanmaz', async () => {
    await open(ARA);
    const circle = () => tapNode(monthRow().querySelector('button') as FakeNode);
    // Çift dokunuş korumalarının süresi geçer.
    const later = () => vi.setSystemTime(Date.now() + 1000);
    // "Kaydı aç" gidilmiş kaydın sayfasındadır.
    await circle();
    later();
    await tap(strings.mark.word[recordsOfMonth(7, atlasByPlate)[0].type]);
    later();
    await tap(strings.mark.done);
    await settle();
    later();
    await circle();
    later();
    await tap(strings.mark.openRecord);
    await settle();
    expect(heading()).toBe(recordsOfMonth(7, atlasByPlate)[0].record.name);
    await browserBack(ARA);
    expectSearch(false);
  });

  it.each([
    ['Ayarlar', strings.nav.settings, '#/ayarlar'],
    ['alt gezinme', strings.nav.map, '#/harita'],
  ])('%s ile başka ekrana gidip dönünce odaklanmaz', async (_name, link, hash) => {
    await open(ARA);
    await tap(link);
    expect(address()).toBe(hash);
    await browserBack(ARA);
    expectSearch(false);
  });

  it('“Şansıma” ile açılan kayıttan büyüteçle yeniden girilince odaklanır; o girişe geri dönünce odaklanmaz', async () => {
    await open(ARA);
    await tap(strings.discover.lucky);
    await tap(strings.nav.search);
    expectSearch(true);
    await tap(strings.nav.settings);
    await browserBack(ARA);
    expectSearch(false);
  });
});

it.each([
  ['sorgu', () => type('harput')],
  ['süzgeç', () => tap(all('button').map(nameOf).find((name) => name.startsWith('Tümünü gör (')) ?? '')],
])('%s doluyken ne yeni girişte ne geri dönüşte kutu kendiliğinden odaklanır', async (_name, fill) => {
  await open(ARA);
  await fill();
  await tap(strings.nav.settings);
  await browserBack(ARA);
  expectSearch(false);
  await enterAddress(DEFTERIM);
  await tap(strings.nav.search);
  expectSearch(false);
});

describe('gezinme: ekrana geri ya da ileri ile mi gelindi', () => {
  let navigation: Navigation;
  // Her çizimde rota ve bilgi birlikte.
  let renders: [string, boolean][];
  function Probe() {
    const current = useNavigation();
    renders.push([formatRoute(current.route), current.restored]);
    return (
      <button type="button" onClick={() => (navigation = current)}>
        oku
      </button>
    );
  }
  const last = () => renders.at(-1);

  async function start(hash = ARA) {
    renders = [];
    cleanup.push(
      mount(
        <NavigationProvider>
          <Probe />
        </NavigationProvider>,
        hash,
      ),
    );
    await tap('oku');
  }
  const go = (run: () => void) => act(async () => run());

  it('ilk açılış, yeni gidiş, elle yazılan adres ve replace’te hayır; geri ve ileride evet', async () => {
    await start();
    expect(renders).toEqual([[ARA, false]]);
    await go(() => navigation.navigate(JOURNAL_ROUTE));
    expect(last()).toEqual([DEFTERIM, false]);
    await browserBack(ARA);
    expect(last()).toEqual([ARA, true]);
    await browserForward();
    expect(last()).toEqual([DEFTERIM, true]);
    await go(() => navigation.navigate(MAP_ROUTE, { replace: true }));
    expect(last()).toEqual(['#/harita', false]);
    await go(() => navigation.back());
    expect(last()).toEqual([ARA, true]);
    await enterAddress(DEFTERIM);
    expect(last()).toEqual([DEFTERIM, false]);
    await browserBack(ARA);
    // Açık ekrana yeniden gidiş giriş açmaz: bilgi olduğu gibi kalır.
    await go(() => navigation.navigate(SEARCH_ROUTE, { keepScroll: true }));
    expect(last()).toEqual([ARA, true]);
    // Rota değişmeden de (girişi değiştiren gidiş) bilgi yenilenir.
    await go(() => navigation.navigate(SEARCH_ROUTE, { replace: true, keepScroll: true }));
    expect(last()).toEqual([ARA, false]);
  });

  it('girişle aynı çizimde değişir', async () => {
    await start();
    await go(() => navigation.navigate(JOURNAL_ROUTE));
    await browserBack(ARA);
    await go(() => navigation.navigate(JOURNAL_ROUTE));
    expect(renders).toEqual([[ARA, false], [DEFTERIM, false], [ARA, true], [DEFTERIM, false]]);
  });

  it('geçmiş kısıtlıyken bellek yığınından dönüşte de evet; dönülecek giriş yokken üst ekrana geçişte hayır', async () => {
    const refuse = () => {
      throw new Error('kısıtlı');
    };
    vi.spyOn(window.history, 'pushState').mockImplementation(refuse);
    vi.spyOn(window.history, 'back').mockImplementation(refuse);
    await start();
    await go(() => navigation.navigate(JOURNAL_ROUTE));
    await go(() => navigation.back());
    expect(last()).toEqual([ARA, true]);
    await go(() => navigation.back());
    expect(last()?.[1]).toBe(false);
  });

  it('sağlayıcı yokken hayır', () => {
    renders = [];
    renderToStaticMarkup(<Probe />);
    expect(renders.map(([, restored]) => restored)).toEqual([false]);
  });
});
