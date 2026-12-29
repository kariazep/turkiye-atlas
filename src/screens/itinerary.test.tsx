// Rotam: ekran, durak seçimi sayfası, harita görünümü ve giriş yerleri. Gerçek react-dom istemcisi küçük DOM taklidiyle
// çalışır; ayar dosyası bellektedir. Bağlantının Google Haritalar'da açılışı telefonda denenir.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, page, type FakeNode } from './dom.testHelper';
import { atlasByPlate } from '../data/atlas';
import { stopIndex, stopsOf } from '../data/atlas/stops';
import { createDistrictReader, type DistrictReader } from '../data/districtMap';
import { provinces } from '../data/provinces';
import { CENTER, FROM_CENTER, FROM_FIRST, SAMPLE } from '../lib/itinerary.sample.testHelper';
import { createJournalController, readyState, type JournalController } from '../lib/journal/controller';
import type { JournalRecord } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { JournalViewProvider } from '../lib/journalViewState';
import { IDLE_STATE, createLocationController } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { recordPoints } from '../lib/map/items';
import { fitBox, frameFor, pointsBox, viewWidthKm, type Box } from '../lib/map/view';
import { MapViewProvider, createMapViewStore } from '../lib/mapViewState';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { closeOpenOverlay, isOverlayOpen } from '../lib/overlay';
import { PREFS_FILE, createPrefsController } from '../lib/prefs/controller';
import { PrefsProvider } from '../lib/prefs/react';
import { MAX_ROUTE_STOPS, type SavedRoute } from '../lib/prefs/savedRoute';
import { strings } from '../strings';
import { ItineraryScreen } from './ItineraryScreen';
import { JournalScreen } from './JournalScreen';
import { MapScreen } from './MapScreen';
import { RecordScreen } from './RecordScreen';

const files = vi.hoisted(() => ({ reader: undefined as DistrictReader | undefined }));
vi.mock('../data/districts', () => ({
  loadDistricts: (plate: number) => files.reader?.load(plate),
  peekDistricts: (plate: number) => files.reader?.peek(plate),
}));

// Atlas kayıtlarına bağlı beklentiler; içerik değişince yalnızca burası ve örnek rota güncellenir.
const ROWS = [
  ['1', 'Harput Kalesi', 'Kale · Merkez'],
  ['2', 'Buzluk Mağarası', 'Mağara · Merkez · 4,2 km sonra'],
  ['3', 'Keban Barajı', 'Baraj · Keban · 46,3 km sonra'],
  ['4', 'Hazar Gölü', 'Göl · Sivrice · 66,7 km sonra'],
  ['5', 'Palu Kalesi ve Eski Palu', 'Kale · Palu · 53,5 km sonra'],
  ['6', 'Golan Kaplıcaları', 'Kaplıca · Karakoçan · 32,9 km sonra'],
];
const LINK =
  'https://www.google.com/maps/dir/?api=1&destination=38.99365%2C39.88887&waypoints=38.70343%2C39.25764%7C38.73611%2C39.28276%7C38.80803%2C38.7567%7C38.48508%2C39.4043%7C38.70218%2C39.95351';
const LINK_FROM_FIRST =
  'https://www.google.com/maps/dir/?api=1&destination=38.99365%2C39.88887&waypoints=38.73611%2C39.28276%7C38.80803%2C38.7567%7C38.48508%2C39.4043%7C38.70218%2C39.95351&origin=38.70343%2C39.25764';
const FOOD = 'lezzet:23-harput-koftesi';
const MALATYA = [...stopIndex(atlasByPlate).values()].find(({ plate }) => plate === 44)?.key ?? '';

const text = strings.itinerary;
const { list: LIST, map: MAP } = strings.viewToggle;
const { zoomOut, showAll, selectedLabel, selectedListLabel } = strings.mapView;
const nameOfStop = (key: string) => stopIndex(atlasByPlate).get(key)?.name ?? key;
const up = (key: string) => text.moveUp(nameOfStop(key));
const down = (key: string) => text.moveDown(nameOfStop(key));

function Host() {
  const { route } = useNavigation();
  switch (route.name) {
    case 'itinerary':
      return <ItineraryScreen />;
    case 'journal':
      return <JournalScreen />;
    case 'map':
      return <MapScreen />;
    case 'record':
      return <RecordScreen province={provinces[route.plate - 1]} type={route.type} id={route.id} />;
    default:
      return <h1>{route.name}</h1>;
  }
}

let cleanup: (() => void)[] = [];
beforeEach(() => {
  files.reader = createDistrictReader({});
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12), toFake: ['Date'] });
  page.activeElement = page.body;
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

const wishes = (...keys: string[]): Record<string, JournalRecord> => Object.fromEntries(keys.map((key) => [key, { wish: '2026-12-01' }]));
const visit: JournalRecord = { visits: [{ date: '2026-12-01' }] };

interface World {
  route?: SavedRoute;
  entries?: Record<string, JournalRecord>;
  // Bellekte konum var.
  located?: boolean;
  hash?: string;
  // Ayar dosyası okunamıyor.
  brokenPrefs?: boolean;
}

async function start({ route, entries = wishes(...FROM_FIRST), located = false, hash = '#/rotam', brokenPrefs = false }: World = {}) {
  const adapter = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify({ schemaVersion: 1, introSeen: true, route }) });
  const prefs = createPrefsController(brokenPrefs ? { ...adapter, readText: () => Promise.reject(new Error('okunamadı')) } : adapter);
  await prefs.load();
  const journal: JournalController = createJournalController({
    storage: createJournalStorage(createMemoryAdapter()),
    initialState: readyState({ schemaVersion: 4, entries }),
  });
  const source = { check: vi.fn(() => Promise.resolve('granted' as const)), locate: vi.fn(() => Promise.resolve({ ...CENTER, accuracy: 12 })) };
  const location = createLocationController({
    source,
    initialState: located ? { ...IDLE_STATE, status: 'ready', position: { ...CENTER, accuracy: 12, at: Date.now() } } : IDLE_STATE,
  });
  // Açılıştaki izin yoklaması testte yapılmaz.
  location.init = () => Promise.resolve();
  const mapView = createMapViewStore();
  cleanup.push(
    mount(
      <JournalProvider controller={journal}>
        <PrefsProvider controller={prefs}>
          <LocationProvider controller={location}>
            <JournalViewProvider>
              <MapViewProvider store={mapView}>
                <NavigationProvider>
                  <Host />
                </NavigationProvider>
              </MapViewProvider>
            </JournalViewProvider>
          </LocationProvider>
        </PrefsProvider>
      </JournalProvider>,
      hash,
    ),
    journal.dispose,
    location.dispose,
  );
  const saved = () => (JSON.parse(adapter.files.get(PREFS_FILE) ?? '{}') as { route?: SavedRoute }).route;
  return { prefs, journal, source, mapView, saved, adapter };
}

const nameOf = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
const nodes = (tag: string, root: FakeNode = page) => root.descendants().filter((node) => node.nodeName === tag);
const named = (tag: string, name: string) => nodes(tag).find((node) => nameOf(node) === name);
const paragraphs = () => nodes('P').map((node) => node.textContent);
const buttonNames = () => nodes('BUTTON').map(nameOf);
const headings = () => nodes('H1').map((node) => node.textContent);
const focused = () => nameOf(page.activeElement);
const press = (node: FakeNode | undefined, what: string) =>
  act(async () => {
    expect(node, what).toBeDefined();
    node?.focus();
    node?.dispatch('click');
  });
// Ayrı bir dokunuş: öncekinin çift dokunuş koruması geçmiştir.
const tap = (name: string) => {
  later();
  return press(named('BUTTON', name), name);
};
const follow = (name: string) => press(nodes('A').find((node) => node.textContent === name), name);
const choose = (value: string) =>
  act(async () => {
    const select = nodes('SELECT')[0];
    Object.assign(select, { value });
    select.dispatch('change');
  });
const wait = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
// Açılışın çift dokunuş koruması geçene kadar.
const later = () => vi.setSystemTime(Date.now() + 1000);

// Satırın numarası, adı ve ek bilgisi.
const rowOf = (row: FakeNode) => {
  const [link] = nodes('A', row);
  const [number, body] = link.childNodes[0].childNodes;
  return [number.textContent, ...body.childNodes.map((node) => node.textContent)];
};
const stopList = () => named('OL', text.listLabel);
const rows = () => (stopList()?.childNodes ?? []).map(rowOf);
const order = () => rows().map(([, name]) => name);
const namesOf = (keys: readonly string[]) => keys.map(nameOfStop);
const links = () => nodes('A').filter((node) => node.attributes.get('href')?.startsWith('https://www.google.com/')).map((node) => [node.textContent, node.attributes.get('href')]);

const sheet = () => nodes('DIALOG')[0] as FakeNode;
const openSheet = async () => {
  await tap(text.addStops);
  later();
};
// Sayfadaki listeler: başlığı ve satırlarının düğme adları.
const sheetLists = () => nodes('UL', sheet()).map((list) => [nameOf(list), nodes('BUTTON', list).map(nameOf)] as const);
const sheetTexts = () => nodes('P', sheet()).map((node) => node.textContent);
const add = (key: string) => text.addLabel(nameOfStop(key));
const remove = (key: string) => text.removeLabel(nameOfStop(key));

describe('duraklar', () => {
  it('satırda numara, kayda bağlantı, tür, ilçe ve önceki duraktan uzaklık yazar; üst etiket durak sayısı ve toplamdır', async () => {
    await start({ route: { stops: FROM_FIRST } });
    expect(rows()).toEqual(ROWS);
    expect(paragraphs()[0]).toBe('6 DURAK · KUŞ UÇUŞU 204 KM');
    expect(paragraphs()).toContain(text.straightLine);
    await press(nodes('A', stopList())[1], 'Buzluk Mağarası');
    expect(headings()).toEqual(['Buzluk Mağarası']);
  });

  it('başka ile geçilen durakta ilçenin yanında il de yazar', async () => {
    await start({ route: { stops: [SAMPLE.harput, MALATYA, SAMPLE.hazar, SAMPLE.palu] } });
    const { record } = stopIndex(atlasByPlate).get(MALATYA)?.found ?? {};
    const metas = rows().map(([, , meta]) => meta.split(' · ')[1]);
    expect(metas).toEqual(['Merkez', `${record?.district}, Malatya`, 'Sivrice, Elazığ', 'Palu']);
  });

  it('tek durakta toplam uzaklık yazmaz, iki sıra düğmesi de pasiftir', async () => {
    await start({ route: { stops: [SAMPLE.harput] } });
    expect(paragraphs()[0]).toBe('1 DURAK');
    for (const name of [up(SAMPLE.harput), down(SAMPLE.harput)]) {
      expect(named('BUTTON', name)?.attributes.has('disabled'), name).toBe(true);
    }
  });

  it('gidilmiş durak satırda dolu daireyle ve okunuşta görünür', async () => {
    await start({ route: { stops: [SAMPLE.harput, SAMPLE.buzluk] }, entries: { ...wishes(SAMPLE.buzluk), [SAMPLE.harput]: visit } });
    expect(rows().map(([, , meta]) => meta)).toEqual(['Kale · Merkez · gittim', ROWS[1][2]]);
    const filled = (stopList()?.descendants() ?? []).filter((node) => /\bbg-accent text-on-accent\b/.test(node.attributes.get('class') ?? ''));
    expect(filled.map((node) => node.textContent)).toEqual(['1']);
  });

  it('atlasta kalmayan, kapanan ya da koordinatsız kayıt atlanır, sayıya girmez; dosyadan ancak rota işlemiyle düşer', async () => {
    const venue = Object.values(atlasByPlate).flatMap(({ venues }) => venues).find(({ lat }) => lat === null);
    const { saved, prefs } = await start({ route: { stops: ['yer:23-artik-yok', SAMPLE.buzluk, `mekan:${venue?.id}`, SAMPLE.harput], manual: true } });
    expect(order()).toEqual(namesOf([SAMPLE.buzluk, SAMPLE.harput]));
    expect(paragraphs()[0]).toMatch(/^2 DURAK · /);
    await act(() => prefs.setAppearance({ theme: 'dark' }));
    expect(saved()?.stops).toHaveLength(4);
    await tap(up(SAMPLE.harput));
    expect(saved()?.stops).toEqual([SAMPLE.harput, SAMPLE.buzluk]);
  });
});

describe('sırayı değiştirme', () => {
  it('taşımak sırayı değiştirir ve "elle" olarak saklar; odak aynı durağın aynı düğmesinde kalır', async () => {
    const { saved } = await start({ route: { stops: FROM_FIRST } });
    await tap(down(SAMPLE.buzluk));
    expect(order().slice(0, 4)).toEqual(namesOf([SAMPLE.harput, SAMPLE.keban, SAMPLE.buzluk, SAMPLE.hazar]));
    expect(focused()).toBe(down(SAMPLE.buzluk));
    expect(saved()).toMatchObject({ manual: true });
    await tap(up(SAMPLE.buzluk));
    expect(order()).toEqual(namesOf(FROM_FIRST));
    expect(focused()).toBe(up(SAMPLE.buzluk));
  });

  it('uçta düğme pasifleşir ve odak öteki düğmeye geçer', async () => {
    await start({ route: { stops: FROM_FIRST } });
    const states = (key: string) => [up(key), down(key)].map((name) => named('BUTTON', name)?.attributes.get('aria-disabled'));
    expect(states(SAMPLE.harput)).toEqual(['true', undefined]);
    expect(states(SAMPLE.keban)).toEqual([undefined, undefined]);
    expect(states(SAMPLE.golan)).toEqual([undefined, 'true']);
    await tap(up(SAMPLE.buzluk));
    expect(order()[0]).toBe(nameOfStop(SAMPLE.buzluk));
    expect(focused()).toBe(down(SAMPLE.buzluk));
    await tap(down(SAMPLE.palu));
    expect(order()[5]).toBe(nameOfStop(SAMPLE.palu));
    expect(focused()).toBe(up(SAMPLE.palu));
  });

  it('hızlı çift dokunuşta yalnızca ilk dokunuş işler: düğmenin yerine kayan öteki durak taşınmaz, klavye beklemez', async () => {
    await start({ route: { stops: FROM_FIRST } });
    const once = namesOf([SAMPLE.harput, SAMPLE.keban, SAMPLE.buzluk, SAMPLE.hazar]);
    await tap(up(SAMPLE.keban));
    expect(order().slice(0, 4)).toEqual(once);
    // Keban'ın düğmesinin yerinde artık Buzluk Mağarası'nınki vardır.
    const next = named('BUTTON', up(SAMPLE.buzluk));
    await press(next, 'yerine kayan düğme');
    expect(order().slice(0, 4)).toEqual(once);
    await act(async () => void next?.dispatch('click', true, 0));
    expect(order()).toEqual(namesOf(FROM_FIRST));
  });

  it('aynı durak arka arkaya iki basamak taşınır, beklemek gerekmez', async () => {
    await start({ route: { stops: FROM_FIRST } });
    await tap(up(SAMPLE.keban));
    await press(named('BUTTON', up(SAMPLE.keban)), 'aynı durak');
    expect(order().slice(0, 3)).toEqual(namesOf([SAMPLE.keban, SAMPLE.harput, SAMPLE.buzluk]));
    // Sıra başka bir işlemle değişince ayrıcalık biter.
    await tap(text.sort);
    const sorted = order();
    await press(named('BUTTON', down(SAMPLE.keban)), 'sıralamadan hemen sonra');
    expect(order()).toEqual(sorted);
  });

  it('"Yeniden sırala" en kısa sıraya döner ve elle işaretini kaldırır', async () => {
    const { saved } = await start({ route: { stops: [SAMPLE.harput, SAMPLE.golan, SAMPLE.keban, SAMPLE.palu, SAMPLE.hazar, SAMPLE.buzluk], manual: true } });
    await tap(text.sort);
    expect(order()).toEqual(namesOf(FROM_FIRST));
    expect(saved()).toEqual({ stops: FROM_FIRST });
  });

  it('başlangıç seçimi saklanır ve rotayı yeniden sıralar; elle değiştirilmiş sıraya dokunmaz', async () => {
    const { saved, source } = await start({ route: { stops: FROM_FIRST, start: 'first' }, located: true });
    expect(nodes('LABEL').map((node) => node.textContent)).toEqual(['Başlangıç']);
    expect(nodes('OPTION').map((node) => node.textContent)).toEqual(['Bulunduğum yer', 'İlk durak']);
    await choose('here');
    expect(order()).toEqual(namesOf(FROM_CENTER));
    expect(paragraphs()[0]).toBe('6 DURAK · KUŞ UÇUŞU 164 KM');
    expect(saved()).toEqual({ stops: FROM_CENTER });
    await tap(down(SAMPLE.keban));
    const manual = order();
    await choose('first');
    expect(order()).toEqual(manual);
    expect(saved()).toMatchObject({ start: 'first', manual: true });
    expect(source.locate).not.toHaveBeenCalled();
    expect(source.check).not.toHaveBeenCalled();
  });

  it('başlangıç "İlk durak" iken bellekteki konum sırayı etkilemez', async () => {
    const { saved } = await start({ route: { stops: [SAMPLE.harput, SAMPLE.golan, SAMPLE.keban, SAMPLE.palu, SAMPLE.hazar, SAMPLE.buzluk], start: 'first' }, located: true });
    await tap(text.sort);
    expect(saved()).toEqual({ stops: FROM_FIRST, start: 'first' });
  });

  it('bellekte konum yokken "Bulunduğum yer" ilk durağı yerinde tutar ve konum istemez', async () => {
    const { source } = await start({ route: { stops: [SAMPLE.harput, SAMPLE.golan, SAMPLE.keban, SAMPLE.palu, SAMPLE.hazar, SAMPLE.buzluk] } });
    await tap(text.sort);
    expect(order()).toEqual(namesOf(FROM_FIRST));
    expect(source.locate).not.toHaveBeenCalled();
    expect(source.check).not.toHaveBeenCalled();
  });
});

describe('Google Haritalar bağlantısı', () => {
  const many = [...stopIndex(atlasByPlate).keys()].slice(0, MAX_ROUTE_STOPS);

  it('bulunulan yerden: tek düğme, başlangıçsız; dış bağlantı olarak açılır', async () => {
    await start({ route: { stops: FROM_FIRST } });
    expect(links()).toEqual([["Google Haritalar'da aç", LINK]]);
    const link = nodes('A').find((node) => node.attributes.get('href') === LINK);
    expect([link?.attributes.get('target'), link?.attributes.get('rel')]).toEqual(['_blank', 'noopener noreferrer']);
  });

  it('ilk duraktan: ilk durak başlangıç olarak yazılır', async () => {
    await start({ route: { stops: FROM_FIRST, start: 'first' } });
    expect(links()).toEqual([["Google Haritalar'da aç", LINK_FROM_FIRST]]);
  });

  it('on duraktan uzun rotada bölüm başına bir düğme vardır; başlangıç yalnızca ilkindedir', async () => {
    for (const [count, names] of [
      [10, ["Google Haritalar'da aç"]],
      [11, ['1. bölüm: 1 ile 10. duraklar', '2. bölüm: 11. durak']],
      [23, ['1. bölüm: 1 ile 10. duraklar', '2. bölüm: 11 ile 20. duraklar', '3. bölüm: 21 ile 23. duraklar']],
    ] as const) {
      await start({ route: { stops: many.slice(0, count), start: 'first' } });
      expect(links().map(([name]) => name)).toEqual(names);
      expect(links().map(([, url]) => url?.includes('&origin='))).toEqual(names.map((_, index) => index === 0));
      cleanup.splice(0).forEach((run) => run());
    }
  });

  it('konum bellekteyken hiçbir bağlantıda, adreste ve ayar dosyasında konum geçmez', async () => {
    const { adapter } = await start({ route: { stops: FROM_FIRST }, located: true });
    for (const step of [() => tap(text.sort), () => choose('first'), () => tap(down(SAMPLE.harput))]) {
      await step();
      const coordinates = new Set(stopsOf(FROM_FIRST, atlasByPlate).flatMap(({ lat, lon }) => [lat, lon]));
      const written = (decodeURIComponent(links().join(' ')).match(/\d+\.\d+/g) ?? []).map(Number);
      expect(written.length).toBeGreaterThan(0);
      expect(written.every((value) => coordinates.has(value))).toBe(true);
      expect(window.location.hash).toBe('#/rotam');
      expect(adapter.files.get(PREFS_FILE)).not.toMatch(/\d\.\d|Harput|lat|lon/);
    }
  });
});

describe('durak seçimi sayfası', () => {
  it('başta rotadakiler sırasıyla, altında il başlıklarıyla istekler vardır; rotadaki istekte "Çıkar" yazar', async () => {
    await start({ route: { stops: [SAMPLE.keban, SAMPLE.harput], manual: true }, entries: wishes(SAMPLE.harput, SAMPLE.hazar, MALATYA) });
    await openSheet();
    expect(nodes('H2', sheet()).map((node) => node.textContent)).toEqual(['Durak seç']);
    expect(sheetTexts()).toEqual(['ROTADAKİLER', 'ELAZIĞ', 'MALATYA']);
    expect(sheetLists()).toEqual([
      ['Rotadakiler', [remove(SAMPLE.keban), remove(SAMPLE.harput)]],
      ['Elazığ', [remove(SAMPLE.harput), add(SAMPLE.hazar)]],
      ['Malatya', [add(MALATYA)]],
    ]);
    expect(nodes('BUTTON', sheet()).map((node) => node.textContent)).toEqual(['Çıkar', 'Çıkar', 'Çıkar', 'Ekle', 'Ekle', 'Kapat']);
    expect(nodes('BUTTON', sheet()).every((node) => !node.attributes.has('aria-pressed'))).toBe(true);
    expect(sheet().textContent).toContain('Göl · Sivrice');
  });

  it('ekleme anında uygulanır, rota yeniden sıralanır; odak aynı satırın düğmesinde kalır', async () => {
    const { saved } = await start({ route: undefined });
    await openSheet();
    for (const key of [SAMPLE.harput, SAMPLE.golan, SAMPLE.keban, SAMPLE.palu, SAMPLE.hazar, SAMPLE.buzluk]) {
      const button = named('BUTTON', add(key));
      await tap(add(key));
      expect(page.activeElement).toBe(button);
      expect(focused()).toBe(remove(key));
    }
    expect(saved()).toEqual({ stops: FROM_FIRST });
    expect(order()).toEqual(namesOf(FROM_FIRST));
    // İsteklerdeki "Çıkar" (listede ikinci; ilki rotadakilerdedir).
    const [, inWishes] = nodes('BUTTON', sheet()).filter((node) => nameOf(node) === remove(SAMPLE.keban));
    later();
    await press(inWishes, 'Keban');
    expect(saved()?.stops).toEqual(FROM_FIRST.filter((key) => key !== SAMPLE.keban));
    expect(page.activeElement).toBe(inWishes);
    expect(focused()).toBe(add(SAMPLE.keban));
  });

  it('konum bellekteyse ona göre sıralanır; elle değiştirilmiş rotada yeni durak sona gelir', async () => {
    const { saved } = await start({ route: { stops: FROM_FIRST.slice(1) }, located: true });
    await openSheet();
    await tap(add(SAMPLE.harput));
    expect(saved()).toEqual({ stops: FROM_CENTER });
    cleanup.splice(0).forEach((run) => run());

    const manual = [SAMPLE.golan, SAMPLE.harput, SAMPLE.palu];
    const second = await start({ route: { stops: manual, manual: true }, located: true });
    await openSheet();
    await tap(add(SAMPLE.buzluk));
    expect(second.saved()).toEqual({ stops: [...manual, SAMPLE.buzluk], manual: true });
  });

  it('rotadakilerden çıkarınca odak yerine gelen satıra, sonda öncekine, hiçbiri kalmayınca başlığa geçer', async () => {
    const { saved } = await start({ route: { stops: [SAMPLE.harput, SAMPLE.buzluk, SAMPLE.keban] }, entries: {} });
    await openSheet();
    await tap(remove(SAMPLE.buzluk));
    expect(focused()).toBe(remove(SAMPLE.keban));
    expect(saved()?.stops).toEqual([SAMPLE.harput, SAMPLE.keban]);
    await tap(remove(SAMPLE.keban));
    expect(focused()).toBe(remove(SAMPLE.harput));
    await tap(remove(SAMPLE.harput));
    expect(focused()).toBe('Durak seç');
    expect(saved()).toBeUndefined();
  });

  it('hızlı çift dokunuş tek durağı çıkarır ya da ekler; yerine kayan satır ikinci dokunuşu almaz, klavye beklemez', async () => {
    const { saved } = await start({ route: { stops: [SAMPLE.harput, SAMPLE.buzluk, SAMPLE.keban], manual: true }, entries: wishes(SAMPLE.hazar) });
    await openSheet();
    await tap(remove(SAMPLE.harput));
    const next = named('BUTTON', remove(SAMPLE.buzluk));
    await press(next, 'yerine kayan satır');
    expect(saved()?.stops).toEqual([SAMPLE.buzluk, SAMPLE.keban]);
    await act(async () => void next?.dispatch('click', true, 0));
    expect(saved()?.stops).toEqual([SAMPLE.keban]);
    // Rotadakiler bitince isteklerin ilk satırı da yukarı kayar.
    await tap(remove(SAMPLE.keban));
    await press(named('BUTTON', add(SAMPLE.hazar)), 'istek satırı');
    expect(saved()).toBeUndefined();
    await tap(add(SAMPLE.hazar));
    await press(nodes('BUTTON', sheet()).filter((node) => nameOf(node) === remove(SAMPLE.hazar))[1], 'aynı satır');
    expect(saved()?.stops).toEqual([SAMPLE.hazar]);
  });

  it('üstteki liste uzayınca dokunulan satır yerinde kalacak kadar kaydırılır', async () => {
    await start({ route: undefined });
    await openSheet();
    const button = named('BUTTON', add(SAMPLE.golan)) as FakeNode;
    // Yukarıya gelen her satır düğmeyi 60 piksel aşağı iter.
    button.getBoundingClientRect = () => ({ top: 300 + 60 * (sheetLists().find(([name]) => name === 'Rotadakiler')?.[1].length ?? 0) });
    await tap(add(SAMPLE.golan));
    expect(sheet().childNodes[0].scrollTop).toBe(60);
  });

  it('gidilen durak isteklerden düşer ama rotadakilerde ve rotada kalır', async () => {
    const { journal } = await start({ route: { stops: FROM_FIRST } });
    await act(async () => void journal.addVisit('yer', SAMPLE.keban.slice(4)));
    expect(order()).toEqual(namesOf(FROM_FIRST));
    await openSheet();
    const [inRoute, wished] = sheetLists();
    expect(inRoute[1]).toHaveLength(6);
    expect(wished[1]).not.toContain(remove(SAMPLE.keban));
    expect(wished[1]).toHaveLength(5);
  });

  it('lezzet ya da koordinatsız mekân isteği listede yoktur, notu çizilir; uygun istek yoksa ne yapılacağı yazar', async () => {
    await start({ route: undefined, entries: wishes(SAMPLE.harput, FOOD) });
    await openSheet();
    expect(sheetLists()).toEqual([['Elazığ', [add(SAMPLE.harput)]]]);
    expect(sheetTexts()).toContain('Lezzetler ve haritada yeri olmayan mekânlar rotaya eklenemez.');
    expect(sheetTexts()).not.toContain(text.noWishes);
    cleanup.splice(0).forEach((run) => run());

    await start({ route: undefined, entries: {} });
    await openSheet();
    expect(sheetTexts()).toEqual([
      "İstediklerinde haritada yeri olan kayıt yok. Bir yerin ya da mekânın dairesine dokunup “Gitmek istiyorum”u seç.",
    ]);
  });

  it('30 durak dolunca "Ekle" düğmeleri pasiftir ve not çizilir; bir durak çıkınca açılır', async () => {
    const keys = [...stopIndex(atlasByPlate).keys()];
    const full = keys.slice(0, MAX_ROUTE_STOPS);
    const other = keys[MAX_ROUTE_STOPS + 5];
    await start({ route: { stops: ['yer:23-artik-yok', ...full.slice(1)], manual: true }, entries: wishes(full[0], other) });
    await openSheet();
    const note = 'Rota en çok 30 durak alır.';
    expect(sheetTexts()).not.toContain(note);
    await tap(add(full[0]));
    expect(sheetTexts()).toContain(note);
    expect(named('BUTTON', add(other))?.attributes.has('disabled')).toBe(true);
    await tap(remove(full[1]));
    expect(sheetTexts()).not.toContain(note);
    expect(named('BUTTON', add(other))?.attributes.has('disabled')).toBe(false);
  });

  it('tek açık sayfa olarak kaydolur; "Kapat" ve Android geri tuşu kapatır, odak açan düğmeye döner', async () => {
    await start({ route: undefined });
    expect(isOverlayOpen()).toBe(false);
    for (const close of [() => tap(text.close), () => act(async () => void closeOpenOverlay())]) {
      later();
      await openSheet();
      expect(sheet().open).toBe(true);
      expect(isOverlayOpen()).toBe(true);
      expect(focused()).toBe('Durak seç');
      // Boş rotada açılan sayfada durak eklenince ekran değişir; düğme aynı düğmedir.
      const next = [SAMPLE.harput, SAMPLE.keban].find((key) => named('BUTTON', add(key))) as string;
      await tap(add(next));
      await close();
      await wait();
      expect(nodes('DIALOG')).toEqual([]);
      expect(isOverlayOpen()).toBe(false);
      expect(focused()).toBe(text.addStops);
      expect(headings()).toEqual(['Rotam']);
    }
  });
});

describe('gidilenleri çıkarma', () => {
  it('yalnızca rotada gidilmiş durak varken çizilir, hepsini çıkarır; odak ekleme düğmesine geçer', async () => {
    const { saved, journal } = await start({ route: { stops: FROM_FIRST }, entries: { 'yer:23-ulu-cami': visit, ...wishes(...FROM_FIRST) } });
    expect(buttonNames()).not.toContain(text.removeVisited);
    await act(async () => {
      void journal.addVisit('yer', SAMPLE.buzluk.slice(4));
      void journal.addVisit('yer', SAMPLE.palu.slice(4));
    });
    await tap(text.removeVisited);
    const left = [SAMPLE.harput, SAMPLE.keban, SAMPLE.hazar, SAMPLE.golan];
    expect(saved()?.stops).toEqual(left);
    expect(order()).toEqual(namesOf(left));
    expect(buttonNames()).not.toContain(text.removeVisited);
    expect(focused()).toBe(text.addStops);
  });
});

describe('bütün durakların gidilmiş olması', () => {
  it('“Gidilenleri çıkar” rotayı boşaltır; odak yine ekleme düğmesindedir', async () => {
    const { saved } = await start({ route: { stops: [SAMPLE.harput, SAMPLE.keban] }, entries: { [SAMPLE.harput]: visit, [SAMPLE.keban]: visit } });
    await tap(text.removeVisited);
    expect(saved()?.stops ?? []).toEqual([]);
    expect(paragraphs()).toContain(text.empty);
    expect(focused()).toBe(text.addStops);
  });
});

describe('boş rota ve açılış', () => {
  it('yalnızca kısa metin ve ekleme düğmesi vardır: araç satırı, bağlantı ve harita çizilmez', async () => {
    const { mapView } = await start({ route: undefined });
    act(() => mapView.setItineraryView('map'));
    const main = page.querySelector('main') as FakeNode;
    expect(nodes('P', main).map((node) => node.textContent)).toEqual(['Rotan boş. İstediklerinden durak ekle.']);
    expect(nodes('SELECT')).toEqual([]);
    expect(links()).toEqual([]);
    for (const name of [text.sort, LIST, MAP, text.removeVisited]) {
      expect(buttonNames(), name).not.toContain(name);
    }
    expect(buttonNames()).toContain('İstediklerimden durak ekle');
  });

  it('ayar dosyası okunamadıysa rota ekranda kurulur ama dosyaya yazılmaz', async () => {
    const { adapter } = await start({ route: { stops: FROM_FIRST }, brokenPrefs: true });
    const before = adapter.files.get(PREFS_FILE);
    await openSheet();
    await tap(add(SAMPLE.harput));
    expect(order()).toEqual(['Harput Kalesi']);
    expect(adapter.files.get(PREFS_FILE)).toBe(before);
  });
});

describe('harita görünümü', () => {
  const marks = () => buttonNames().filter((name) => /^\d+\. durak: |^\d+ durak, ilki /.test(name));
  const ground = () => nodes('SVG').find((node) => node.attributes.get('viewBox')?.startsWith('0 0 312') || node.attributes.get('viewbox')?.startsWith('0 0 312'));
  const dashed = () => page.descendants().filter((node) => node.nodeName === 'POLYLINE' || (node.attributes.get('class') ?? '').includes('stroke-dasharray'));

  it('numaralı iğneler sırayladır; 48 pikselden yakın iki durak "1+" olur; çizgi ve notu altındadır', async () => {
    await start({ route: { stops: FROM_FIRST } });
    await tap(MAP);
    expect(stopList()).toBeUndefined();
    expect(marks().sort()).toEqual([
      '2 durak, ilki 1. durak, yaklaş',
      '3. durak: Keban Barajı',
      '4. durak: Hazar Gölü',
      '5. durak: Palu Kalesi ve Eski Palu',
      '6. durak: Golan Kaplıcaları',
    ]);
    expect(named('BUTTON', '2 durak, ilki 1. durak, yaklaş')?.textContent).toBe('1+');
    expect(paragraphs()).toContain('6 KAYIT · 5 İŞARET');
    expect(paragraphs()).toContain('Kesikli çizgi durakları sırasıyla bağlar; yol değildir.');
    expect(ground()).toBeDefined();
    expect(dashed()).not.toHaveLength(0);
  });

  it('tek duraklı rotada çizgi ve notu yoktur', async () => {
    await start({ route: { stops: [SAMPLE.harput] } });
    await tap(MAP);
    expect(marks()).toEqual(['1. durak: Harput Kalesi']);
    expect(dashed()).toHaveLength(0);
    expect(paragraphs()).not.toContain(text.lineNote);
  });

  it('görünümü 121 km genişliktedir: ilçe çizimi varsa o, yoksa il çokgenleri çizilir', async () => {
    const box = pointsBox(recordPoints(stopsOf(FROM_FIRST, atlasByPlate).map(({ found }) => found))) as Box;
    expect(viewWidthKm(fitBox(box, frameFor(box)))).toBeCloseTo(121, 0);
    await start({ route: { stops: FROM_FIRST } });
    await tap(MAP);
    expect(paragraphs()).toContain(strings.map.source);
    cleanup.splice(0).forEach((run) => run());

    const d = 'M560 200L600 200L600 230Z';
    const drawing = { plate: 23, source: 'x', osmBase: 'x', outline: d, districts: [{ name: 'Örnek', d, lx: 580, ly: 210 }] };
    files.reader = createDistrictReader({ './districts/23.json': () => Promise.resolve(drawing) });
    await start({ route: { stops: FROM_FIRST } });
    await tap(MAP);
    expect(paragraphs()).toContain(strings.mapView.districtSource);
  });

  it('iğneye dokununca durak satırı seçili kayıt olarak görünür; oradan taşınınca seçim kapanır, odak görünüm düğmesine geçer', async () => {
    await start({ route: { stops: FROM_FIRST } });
    await tap(MAP);
    await tap('3. durak: Keban Barajı');
    expect(paragraphs()).toContain(selectedLabel);
    const list = named('UL', selectedListLabel) as FakeNode;
    expect(list.childNodes.map(rowOf)).toEqual([ROWS[2]]);
    await tap(up(SAMPLE.keban));
    expect(named('UL', selectedListLabel)).toBeUndefined();
    expect(marks()).toContain('2. durak: Keban Barajı');
    expect(focused()).toBe(MAP);
    // Satır kapanınca alttaki düğmeler yukarı kayar: çift dokunuşun ikincisi bağlantıyı ya da sayfayı açmaz.
    const link = nodes('A').find((node) => node.textContent === text.openInMaps);
    expect(link?.dispatch('click').defaultPrevented).toBe(true);
    await press(named('BUTTON', text.addStops), text.addStops);
    expect(sheet()).toBeUndefined();
    later();
    expect(link?.dispatch('click').defaultPrevented).toBe(false);
  });

  it('yaklaşma durak listesine bağlıdır: liste görünümünde değişip geri alınan sıra da onu boşaltır', async () => {
    await start({ route: { stops: FROM_FIRST } });
    await tap(MAP);
    await tap('2 durak, ilki 1. durak, yaklaş');
    expect(buttonNames()).toEqual(expect.arrayContaining([zoomOut, showAll]));
    await tap(LIST);
    await tap(MAP);
    expect(buttonNames()).toContain(zoomOut);
    await tap(LIST);
    await tap(down(SAMPLE.keban));
    await tap(up(SAMPLE.keban));
    await tap(MAP);
    expect(buttonNames()).not.toContain(zoomOut);
  });

  it('görünüm seçimi başka ekrana gidip dönünce korunur, dosyaya yazılmaz', async () => {
    const { mapView, adapter } = await start({ route: { stops: FROM_FIRST } });
    await tap(MAP);
    await follow(strings.nav.journal);
    expect(headings()).toEqual(['Defterim']);
    await act(async () => window.history.back());
    expect(marks()).toHaveLength(5);
    expect(mapView.getState().itineraryView).toBe('map');
    expect(JSON.parse(adapter.files.get(PREFS_FILE) ?? '')).toEqual({ schemaVersion: 1, introSeen: true, route: { stops: FROM_FIRST } });
  });
});

describe('giriş yerleri ve geri dönüş', () => {
  const current = () => nodes('NAV').flatMap((nav) => nodes('A', nav)).filter((node) => node.attributes.get('aria-current') === 'page').map((node) => node.textContent);
  const entry = () => nodes('A').find((node) => node.attributes.get('href') === '#/rotam');

  it('Harita sekmesinde iki düzeyde de satırı vardır; geri düğmesi Haritaya döner', async () => {
    const { mapView } = await start({ route: { stops: FROM_FIRST }, hash: '#/harita' });
    expect(entry()?.textContent).toBe('Rotam6 durak · kuş uçuşu 204 km');
    act(() => mapView.setMapProvince(23));
    expect(entry()?.textContent).toBe('Rotam6 durak · kuş uçuşu 204 km');
    await press(entry(), 'Rotam');
    expect(headings()).toEqual(['Rotam']);
    expect(current()).toEqual([strings.nav.map]);
    await tap(strings.nav.back);
    expect(headings()).toEqual([strings.map.title]);
  });

  it('Harita sekmesindeki listede önce Rotam, altında Yol üstü vardır', async () => {
    await start({ route: undefined, hash: '#/harita' });
    const lists = nodes('UL').map((list) => nodes('A', list).map((node) => node.attributes.get('href')));
    expect(lists).toContainEqual(['#/rotam', '#/yol-ustu']);
  });

  it('rota boşken Haritada "Boş", Defterimde yalnızca "Rotam" yazar', async () => {
    await start({ route: undefined, hash: '#/harita' });
    expect(entry()?.textContent).toBe('RotamBoş');
    await follow(strings.nav.journal);
    expect(entry()?.textContent).toBe('Rotam');
  });

  it('Defterimde İstediklerim listesinin başındadır; geri düğmesi Defterime döner', async () => {
    await start({ route: { stops: FROM_FIRST }, hash: '#/defterim' });
    expect(entry()?.textContent).toBe('Rotam (6 durak)');
    const main = (page.querySelector('main') as FakeNode).descendants();
    expect(main.indexOf(entry() as FakeNode)).toBeLessThan(main.indexOf(named('UL', strings.journal.lists.wished) as FakeNode));
    await press(entry(), 'Rotam');
    expect(headings()).toEqual(['Rotam']);
    await tap(strings.nav.back);
    expect(headings()).toEqual([strings.journal.title]);
  });

  it('istek listesi boşken ve Gittiklerim bölümünde bağlantı yoktur', async () => {
    await start({ route: { stops: FROM_FIRST }, entries: { [SAMPLE.harput]: visit }, hash: '#/defterim' });
    expect(entry()).toBeUndefined();
    await tap(strings.journal.lists.wished);
    expect(entry()).toBeUndefined();
    cleanup.splice(0).forEach((run) => run());
    await start({ route: { stops: FROM_FIRST }, entries: { [SAMPLE.harput]: visit, ...wishes(SAMPLE.keban) }, hash: '#/defterim' });
    expect(entry()).toBeUndefined();
    await tap(strings.journal.lists.wished);
    expect(entry()).toBeDefined();
  });

  it('adresle doğrudan açılınca geri düğmesi Harita sekmesine gider', async () => {
    await start({ route: { stops: FROM_FIRST } });
    await tap(strings.nav.back);
    expect(headings()).toEqual([strings.map.title]);
  });
});
