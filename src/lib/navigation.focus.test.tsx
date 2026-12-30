// Ekran değişince odağın yeri (navigation.tsx): ileri gidişte ana bölge, geri dönüşte çıkılan rotanın bağlantısı.
// Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır; ekran okuyucunun okuyuşu telefonda denenir.
import { act, useEffect, useLayoutEffect, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, browserForward, enterAddress, mount, page } from '../screens/dom.testHelper';
import { Link, NavigationProvider, useNavigation, type Navigation } from './navigation';
import {
  DEFAULT_SECTION,
  JOURNAL_ROUTE,
  LISTS_ROUTE,
  MAP_ROUTE,
  SETTINGS_ROUTE,
  formatRoute,
  type Route,
} from './route';

const START = formatRoute(JOURNAL_ROUTE);
const MAP = formatRoute(MAP_ROUTE);
const LISTS = formatRoute(LISTS_ROUTE);
const SETTINGS = formatRoute(SETTINGS_ROUTE);

let cleanup: (() => void)[] = [];
let navigation: Navigation;
// Ekranlardaki bağlantılar; testler arasında yerine yenisi konur.
let links: { main: [string, Route][]; outside: [string, Route][] };
let remove: (name: string) => void;
// Çizilirken odağı kendisi alan ekran.
let takesFocus: Route['name'] | undefined;
// Çizilirken başka ekrana yönlendiren ekran (silinmiş kendi yerin gibi).
let redirects: Route['name'] | undefined;

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  page.activeElement = page.body;
  takesFocus = undefined;
  redirects = undefined;
  vi.restoreAllMocks();
});

function Redirect() {
  const { navigate } = useNavigation();
  useLayoutEffect(() => navigate(SETTINGS_ROUTE, { replace: true }), [navigate]);
  return null;
}

// Her rotada aynı düzen: ana bölgenin dışındaki bağlantılar belgede önde, sonra ana bölge. "kalıcı" her ekranda durur.
function Host() {
  const current = useNavigation();
  const [removed, setRemoved] = useState<string[]>([]);
  useEffect(() => {
    navigation = current;
    remove = (name) => setRemoved((all) => [...all, name]);
  });
  const { name: screen } = current.route;
  const draw = ([name, to]: [string, Route]) =>
    removed.includes(name) ? null : (
      <Link key={name} to={to}>
        {name}
      </Link>
    );
  return (
    <>
      <nav>{links.outside.map(draw)}</nav>
      {/* Yönlendiren ekranın ana bölgesi, gerçek ekranlar gibi, yönlenilenle birlikte sökülür. */}
      <main key={screen === redirects ? screen : 'main'} tabIndex={-1}>
        {screen === redirects ? <Redirect /> : null}
        <button type="button">kalıcı</button>
        {screen === takesFocus ? <input autoFocus /> : null}
        <div key={screen}>
          <button type="button">{`${screen} düğmesi`}</button>
          {links.main.filter(([, to]) => to.name !== screen).map(draw)}
        </div>
      </main>
    </>
  );
}

function open(chosen: Partial<typeof links> = {}) {
  links = {
    main: [['harita', MAP_ROUTE], ['listeler', LISTS_ROUTE]],
    outside: [],
    ...chosen,
  };
  cleanup.push(
    mount(
      <NavigationProvider>
        <Host />
      </NavigationProvider>,
      START,
    ),
  );
}

const find = (tag: string, text: string) =>
  page.descendants().filter((node) => node.nodeName === tag && node.textContent === text);
const link = (name: string, index = 0) => find('A', name)[index];
const button = (name: string) => find('BUTTON', name)[0];
const main = () => page.querySelector('main') as FakeNode;
const box = () => page.querySelector('input') as FakeNode;
const focused = () => page.activeElement;
const tapNode = (node: FakeNode) =>
  act(async () => {
    node.focus();
    node.dispatch('click');
  });
const go = (run: () => void) => act(async () => run());

describe('ileri gidiş', () => {
  it('bağlantıya dokununca odak ana bölgededir', async () => {
    open();
    await tapNode(link('harita'));
    expect(focused()).toBe(main());
  });

  it('odaklı öğe ekranda kalsa da odak ana bölgeye geçer', async () => {
    open();
    await go(() => button('kalıcı').focus());
    await go(() => navigation.navigate(MAP_ROUTE));
    expect(focused()).toBe(main());
  });

  it('elle yazılan adreste odak ana bölgededir', async () => {
    open();
    await go(() => button('kalıcı').focus());
    await enterAddress(MAP);
    expect(focused()).toBe(main());
  });

  it('çizimde odağı kendisi alan ekranda odak o öğede kalır: bağlantıyla ve elle yazılan adresle', async () => {
    takesFocus = 'map';
    open();
    await tapNode(link('harita'));
    expect(focused()).toBe(box());
    await browserBack(START);
    await enterAddress(MAP);
    expect(focused()).toBe(box());
  });

  it('odağı kendisi alan ekrandaki öğe aynı kalırsa odak yine ana bölgeye geçer', async () => {
    takesFocus = 'province';
    open();
    await go(() => navigation.navigate({ name: 'province', plate: 6, section: DEFAULT_SECTION }));
    const first = box();
    expect(focused()).toBe(first);
    await go(() => navigation.navigate({ name: 'province', plate: 18, section: DEFAULT_SECTION }));
    expect(box()).toBe(first);
    expect(focused()).toBe(main());
  });

  it('ilk açılışta odağa dokunulmaz', () => {
    open();
    expect(focused()).toBe(page.body);
  });

  it('açık bir modal varken hata vermeden odak yerinde kalır', async () => {
    open();
    const dialog = page.body.appendChild(new FakeNode(1, 'dialog'));
    cleanup.push(() => void page.body.removeChild(dialog));
    dialog.setAttribute('open', '');
    await go(() => navigation.navigate(MAP_ROUTE));
    expect(focused()).toBe(page.body);
  });
});

describe('çizilirken yönlendiren ekran', () => {
  it.each([
    ['geri ile', () => browserBack(MAP)],
    ['elle yazılan adresle', () => enterAddress(MAP)],
  ])('%s gelince odak yönlenilen ekranın ana bölgesindedir', async (_name, arrive) => {
    open();
    await tapNode(link('harita'));
    await tapNode(link('listeler'));
    redirects = 'map';
    await arrive();
    expect(window.location.hash).toBe(SETTINGS);
    expect(focused()).toBe(main());
  });
});

describe('replace ve keepScroll', () => {
  it('keepScroll gezinmesinde odak yerinde kalır', async () => {
    open();
    await go(() => button('kalıcı').focus());
    await go(() => navigation.navigate(MAP_ROUTE, { replace: true, keepScroll: true }));
    expect(focused()).toBe(button('kalıcı'));
    // Odaklı öğe sökülse de dokunulmaz.
    await go(() => button('map düğmesi').focus());
    await go(() => navigation.navigate(LISTS_ROUTE, { replace: true, keepScroll: true }));
    expect(focused()).toBe(page.body);
  });

  it('replace ile odaklı öğe duruyorsa odak yerinde kalır', async () => {
    open();
    await go(() => button('kalıcı').focus());
    await go(() => navigation.navigate(MAP_ROUTE, { replace: true }));
    expect(focused()).toBe(button('kalıcı'));
  });

  it('replace ile odaklı öğe sökülürse odak ana bölgeye verilir', async () => {
    open();
    await go(() => button('journal düğmesi').focus());
    await go(() => navigation.navigate(MAP_ROUTE, { replace: true }));
    expect(focused()).toBe(main());
  });
});

describe('geri ve ileri', () => {
  it('geri dönünce odak çıkılan rotanın bağlantısındadır', async () => {
    open();
    await tapNode(link('listeler'));
    await browserBack(START);
    expect(focused()).toBe(link('listeler'));
    expect(focused().attributes.get('href')).toBe(LISTS);
  });

  it('replace ve keepScroll girişten çıkılan rotayı değiştirmez', async () => {
    open();
    await tapNode(link('listeler'));
    await go(() => navigation.navigate(MAP_ROUTE, { replace: true }));
    await go(() => navigation.navigate(SETTINGS_ROUTE, { replace: true, keepScroll: true }));
    await browserBack(START);
    expect(focused()).toBe(link('listeler'));
  });

  it.each([
    ['replace', { replace: true }],
    ['replace ve keepScroll', { replace: true, keepScroll: true }],
  ])('çıkılmış girişte %s: ileri, geri sonrasında odak yine ilk gidilen rotanın bağlantısındadır', async (_name, options) => {
    open();
    await tapNode(link('harita'));
    await browserBack(START);
    await go(() => navigation.navigate(SETTINGS_ROUTE, options));
    await browserForward();
    await browserBack(SETTINGS);
    expect(focused()).toBe(link('harita'));
  });

  it('kayıt yazmayan yeni gidiş (keepScroll) girişin eski kaydını siler', async () => {
    open();
    await tapNode(link('harita'));
    await browserBack(START);
    await go(() => navigation.navigate(SETTINGS_ROUTE, { keepScroll: true }));
    await browserBack(START);
    expect(link('harita')).toBeDefined();
    expect(focused()).toBe(main());
  });

  it('o bağlantı artık yoksa odak ana bölgededir', async () => {
    open();
    await tapNode(link('listeler'));
    await go(() => remove('listeler'));
    await browserBack(START);
    expect(focused()).toBe(main());
  });

  it('geri, sonra ileri: dönülen girişte bayat bağlantıya değil ana bölgeye odaklanılır', async () => {
    open();
    await tapNode(link('harita'));
    await tapNode(link('listeler'));
    await browserBack(MAP);
    expect(focused()).toBe(link('listeler'));
    await browserBack(START);
    await browserForward();
    expect(link('listeler')).toBeDefined();
    expect(focused()).toBe(main());
  });

  it('geri, ileri, yine geri: odak yine çıkılan rotanın bağlantısındadır', async () => {
    open();
    await tapNode(link('listeler'));
    await browserBack(START);
    await browserForward();
    await browserBack(START);
    expect(focused()).toBe(link('listeler'));
  });

  it('adres yazılarak ayrılınan girişin eski kaydı silinir', async () => {
    open();
    await tapNode(link('harita'));
    await browserBack(START);
    await enterAddress(SETTINGS);
    await browserBack(START);
    expect(link('harita')).toBeDefined();
    expect(focused()).toBe(main());
  });

  it('bağlantı hem ana bölgede hem dışındaysa, düğmeyle gidilmişse ana bölgedeki seçilir', async () => {
    open({ outside: [['alt harita', MAP_ROUTE]] });
    await go(() => navigation.navigate(MAP_ROUTE));
    await browserBack(START);
    expect(focused()).toBe(link('harita'));
  });

  it('ana bölgenin dışındaki bağlantıyla gidilmişse dönüşte odak yine ondadır', async () => {
    open({ outside: [['alt harita', MAP_ROUTE]] });
    await tapNode(link('alt harita'));
    await browserBack(START);
    expect(focused()).toBe(link('alt harita'));
  });

  it('bağlantı yalnızca ana bölgenin dışındaysa o seçilir', async () => {
    open({ main: [], outside: [['alt harita', MAP_ROUTE]] });
    await tapNode(link('alt harita'));
    await browserBack(START);
    expect(focused()).toBe(link('alt harita'));
  });

  it('aynı rotaya giden iki bağlantıdan ikincisiyle gidilmişse dönüşte odak ikincidedir', async () => {
    open({ main: [['harita', MAP_ROUTE], ['ikinci harita', MAP_ROUTE]] });
    await tapNode(link('ikinci harita'));
    await browserBack(START);
    expect(focused()).toBe(link('ikinci harita'));
  });

  it('dönüşte bağlantılar azaldıysa odak ilkindedir', async () => {
    open({ main: [['harita', MAP_ROUTE], ['ikinci harita', MAP_ROUTE]] });
    await tapNode(link('ikinci harita'));
    await go(() => remove('ikinci harita'));
    await browserBack(START);
    expect(focused()).toBe(link('harita'));
  });

  it('düğmeyle gidilmişse odak ilk bağlantıdadır', async () => {
    open({ main: [['harita', MAP_ROUTE], ['ikinci harita', MAP_ROUTE]] });
    await go(() => button('kalıcı').focus());
    await go(() => navigation.navigate(MAP_ROUTE));
    await browserBack(START);
    expect(focused()).toBe(link('harita'));
  });

  it('bulunan bağlantı odak alamıyorsa odak ana bölgededir', async () => {
    open();
    await tapNode(link('harita'));
    // Odak dönüşte sökülecek öğede olsun: ana bölgede kalmış olması sonucu gizlemesin.
    await go(() => button('map düğmesi').focus());
    // Taklitte odak alamayan bağlantı: dönüşte çizilecek olanın odaklanması boşa çıkar.
    const focus = FakeNode.prototype.focus;
    vi.spyOn(FakeNode.prototype, 'focus').mockImplementation(function (this: FakeNode) {
      if (this.nodeName !== 'A') {
        focus.call(this);
      }
    });
    await browserBack(START);
    expect(link('harita')).toBeDefined();
    expect(focused()).toBe(main());
  });

  it('bellek yığınıyla ayrılınan girişin kaydı da silinir', async () => {
    open();
    await tapNode(link('harita'));
    await tapNode(link('listeler'));
    await browserBack(MAP);
    // Tarayıcının geri çağrısı hata verir: uygulama yığından döner, tarayıcının geçmişi yerinde kalır.
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    await go(() => navigation.back());
    back.mockRestore();
    await browserForward();
    await browserBack(MAP);
    expect(link('listeler')).toBeDefined();
    expect(focused()).toBe(main());
  });

  it('geçmiş kullanılamıyorken de geri dönünce odak çıkılan rotanın bağlantısındadır', async () => {
    vi.spyOn(window.history, 'pushState').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const back = vi.spyOn(window.history, 'back');
    open();
    await tapNode(link('listeler'));
    expect(focused()).toBe(main());
    await go(() => navigation.back());
    expect(back).not.toHaveBeenCalled();
    expect(focused()).toBe(link('listeler'));
  });
});

describe('açık ekrana yeniden gidiş', () => {
  const TAB: [string, Route] = ['alt harita', MAP_ROUTE];
  const province = (plate: number): Route => ({ name: 'province', plate, section: DEFAULT_SECTION });

  it('açık sekmeye yeniden dokunmak giriş eklemez: tek geri önceki ekrana döner', async () => {
    open({ outside: [TAB] });
    await tapNode(link('alt harita'));
    const length = window.history.length;
    await tapNode(link('alt harita'));
    await tapNode(link('alt harita'));
    expect(window.history.length).toBe(length);
    await go(() => window.history.back());
    expect(window.location.hash).toBe(START);
    // İlk dokunuşun dönüş kaydı da durur.
    expect(focused()).toBe(link('alt harita'));
  });

  it('açık girişin dönüş kaydı silinmez: ileri ve geri sonrasında odak gidilen bağlantıdadır', async () => {
    open({ outside: [['alt defterim', JOURNAL_ROUTE]] });
    await tapNode(link('listeler'));
    await browserBack(START);
    await tapNode(link('alt defterim'));
    await browserForward();
    await browserBack(START);
    expect(focused()).toBe(link('listeler'));
  });

  it('kullanıcıyı gezinmiş saymaz', async () => {
    open({ outside: [['alt defterim', JOURNAL_ROUTE]] });
    await tapNode(link('alt defterim'));
    expect(navigation.peek().moved).toBe(false);
  });

  it('art arda üç kez navigate: geçmişe yazılmaz, giriş sayısı değişmez', async () => {
    open();
    await go(() => navigation.navigate(MAP_ROUTE));
    const length = window.history.length;
    const push = vi.spyOn(window.history, 'pushState');
    const replace = vi.spyOn(window.history, 'replaceState');
    for (let index = 0; index < 3; index += 1) {
      await go(() => navigation.navigate(MAP_ROUTE));
    }
    expect(window.history.length).toBe(length);
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it('sayfa başa döner, keepScroll ile dokunulmaz', async () => {
    open();
    const scroll = vi.spyOn(window, 'scrollTo');
    await go(() => navigation.navigate(JOURNAL_ROUTE, { keepScroll: true }));
    expect(scroll).not.toHaveBeenCalled();
    await go(() => navigation.navigate(JOURNAL_ROUTE));
    expect(scroll.mock.calls).toEqual([[0, 0]]);
  });

  it('odak dokunulan bağlantıda kalır', async () => {
    open({ outside: [TAB] });
    await tapNode(link('alt harita'));
    await tapNode(link('alt harita'));
    expect(focused()).toBe(link('alt harita'));
  });

  it('parametresi farklı aynı adlı ekran yeni giriş açar', async () => {
    open();
    await go(() => navigation.navigate(province(6)));
    const length = window.history.length;
    await go(() => navigation.navigate(province(18)));
    expect(window.history.length).toBe(length + 1);
    expect(window.location.hash).toBe(formatRoute(province(18)));
  });

  it('replace ile gidiş eskisi gibidir: giriş yerine yazılır, boşa düşen odak ana bölgeye verilir', async () => {
    open();
    const length = window.history.length;
    const replace = vi.spyOn(window.history, 'replaceState');
    const scroll = vi.spyOn(window, 'scrollTo');
    await go(() => navigation.navigate(JOURNAL_ROUTE, { replace: true }));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(window.history.length).toBe(length);
    expect(scroll.mock.calls).toEqual([[0, 0]]);
    expect(focused()).toBe(main());
  });

  it('geçmiş kullanılamıyorken de yığına kopya eklenmez', async () => {
    vi.spyOn(window.history, 'pushState').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    open();
    await go(() => navigation.navigate(MAP_ROUTE));
    await go(() => navigation.navigate(MAP_ROUTE));
    await go(() => navigation.back());
    expect(navigation.route).toEqual(JOURNAL_ROUTE);
  });
});
