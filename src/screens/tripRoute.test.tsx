// Gezinin rotası ve Rotam'dan geziye taşıma: Rotam'la aynı sonuçlar, hangi dosyaya yazıldığı, taşımanın sırası, sayfadan
// sayfaya geçiş, geri tuşu ve odak. Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır; dosyalar bellektedir.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, enterAddress, mount, page } from './dom.testHelper';
import { MarkSheetProvider } from '../components/MarkSheet';
import { atlasByPlate } from '../data/atlas/index.ts';
import { stopIndex, stopsOf } from '../data/atlas/stops';
import { backupText, parseBackup } from '../lib/backup/backup';
import { CENTER, FROM_FIRST, SAMPLE } from '../lib/itinerary.sample.testHelper';
import { LOADING_STATE, createJournalController, readyState, type JournalNotice, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, MAX_TRIPS, type Journal, type JournalRecord, type Trip, type TripRoute } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter, type FileAdapter } from '../lib/journal/storage';
import { JournalViewProvider } from '../lib/journalViewState';
import { IDLE_STATE, createLocationController } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { MapViewProvider } from '../lib/mapViewState';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { closeOpenOverlay } from '../lib/overlay';
import { NEW_PREFS_FILE, PREFS_FILE, createPrefsController } from '../lib/prefs/controller';
import { PrefsProvider } from '../lib/prefs/react';
import type { SavedRoute } from '../lib/prefs/savedRoute';
import { strings } from '../strings';
import { ItineraryScreen } from './ItineraryScreen';
import { TripRouteScreen } from './TripRouteScreen';
import { TripScreen } from './TripScreen';
import { TripsScreen } from './TripsScreen';

const { itinerary: text, tripRoute: moveText, trips: tripText } = strings;
const TODAY = '2026-12-23';
const [PLANNED, PAST, UNDATED] = ['gmja3k2x3', 'gmja3k2x1', 'gmja3k2x2'];
const ROTAM = '#/rotam';
const TRIP_ROUTE = `#/gezi/${PLANNED}/rota`;
const GONE = 'yer:23-artik-yok';
const { harput, buzluk, keban, hazar, palu, golan } = SAMPLE;
const ALL_STOPS = [...stopIndex(atlasByPlate).keys()];
const SAVE = 'Kaydet';

let cleanup: (() => void)[] = [];

function Current() {
  const { route } = useNavigation();
  switch (route.name) {
    case 'itinerary':
      return <ItineraryScreen />;
    case 'trip':
      return <TripScreen key={route.id} id={route.id} />;
    case 'tripRoute':
      return <TripRouteScreen key={route.id} id={route.id} />;
    case 'trips':
      return <TripsScreen />;
    default:
      return <h1>{route.name}</h1>;
  }
}

interface World {
  // Rotam (ayar dosyası).
  rotam?: SavedRoute;
  trips?: Record<string, Trip>;
  entries?: Record<string, JournalRecord>;
  notice?: JournalNotice;
  state?: JournalState;
  located?: boolean;
}

async function start(hash: string, { rotam, trips = {}, entries = {}, notice, state, located = false }: World = {}) {
  // Defter ve ayarlar telefonda aynı klasördedir; yazılan dosyalar sırasıyla.
  const writes: string[] = [];
  const memory = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify({ schemaVersion: 1, introSeen: true, route: rotam }) });
  const disk = { full: false, busy: Promise.resolve() };
  const adapter: FileAdapter = {
    ...memory,
    writeText: async (name, content) => {
      if (disk.full && name !== NEW_PREFS_FILE) {
        throw new Error('disk dolu');
      }
      await (name === NEW_PREFS_FILE ? undefined : disk.busy);
      await memory.writeText(name, content);
      writes.push(name === NEW_PREFS_FILE ? 'ayarlar' : 'defter');
    },
  };
  const prefs = createPrefsController(adapter);
  await prefs.load();
  const journal = createJournalController({
    storage: createJournalStorage(adapter),
    initialState: state ?? readyState({ ...EMPTY_JOURNAL, ...(Object.keys(trips).length > 0 ? { trips } : {}), entries }, notice),
  });
  let changes = 0;
  let last = journal.getState().journal;
  journal.subscribe(() => {
    const { journal: next } = journal.getState();
    changes += next === last ? 0 : 1;
    last = next;
  });
  const source = { check: vi.fn(() => Promise.resolve('granted' as const)), locate: vi.fn(() => Promise.resolve({ ...CENTER, accuracy: 12 })) };
  const location = createLocationController({
    source,
    initialState: located ? { ...IDLE_STATE, status: 'ready', position: { ...CENTER, accuracy: 12, at: Date.now() } } : IDLE_STATE,
  });
  // Açılıştaki izin yoklaması testte yapılmaz.
  location.init = () => Promise.resolve();
  cleanup.push(
    mount(
      <JournalProvider controller={journal}>
        <PrefsProvider controller={prefs}>
          <LocationProvider controller={location}>
            <JournalViewProvider>
              <MapViewProvider>
                <NavigationProvider>
                  <MarkSheetProvider>
                    <Current />
                  </MarkSheetProvider>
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
  const fileOf = (name: string) => memory.files.get(name) ?? '';
  const current = () => journal.getState().journal;
  return {
    source,
    writes,
    disk,
    journal: current,
    changes: () => changes,
    trip: (id = PLANNED) => current().trips?.[id],
    rotam: () => (JSON.parse(fileOf(PREFS_FILE)) as { route?: SavedRoute }).route,
    prefsFile: () => fileOf(PREFS_FILE),
    // Dosyadaki defter; hiç yazılmadıysa undefined.
    journalFile: () => (fileOf(CURRENT_FILE) ? (JSON.parse(fileOf(CURRENT_FILE)) as Journal) : undefined),
  };
}

beforeEach(() => {
  const [year, month, day] = TODAY.split('-').map(Number);
  vi.useFakeTimers({ now: new Date(year, month - 1, day, 12) });
  page.activeElement = page.body;
});
const stop = () => {
  cleanup.forEach((run) => run());
  cleanup = [];
};
afterEach(() => {
  stop();
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
// Çift dokunuş korumaları biter, "close" olayı gelir, sıradaki yazmalar tamamlanır.
const settle = async () => {
  await wait(0);
  await wait(400);
};
const dialogs = () => page.descendants().filter(({ nodeName }) => nodeName === 'DIALOG');
const dialog = () => dialogs()[0] as FakeNode | undefined;
const dialogTitle = () => dialog()?.querySelector('h2')?.textContent;
const all = (tag: string) => (dialog() ?? page).descendants().filter((node) => node.nodeName === tag.toUpperCase());
const texts = (tag: string) => all(tag).map((node) => node.textContent);
const shown = () => page.querySelector('main')?.textContent ?? '';
const hash = () => window.location.hash;
const spoken = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
const focused = () => spoken(page.activeElement);
const target = (name: string) => all('button').concat(all('a')).find((node) => node.textContent === name || spoken(node) === name);
async function tap(name: string) {
  const found = target(name);
  expect(found, name).toBeDefined();
  await act(async () => {
    found?.focus();
    found?.dispatch('click');
  });
  await settle();
}
const row = (name: string) => all('li').find((node) => node.textContent.startsWith(name));
async function choose(name: string) {
  await act(async () => void row(name)?.querySelector('button')?.dispatch('click'));
  await settle();
}
async function chooseStart(value: string) {
  await act(async () => {
    const [select] = all('select');
    Object.assign(select, { value });
    select.dispatch('change');
  });
  await settle();
}
async function typeName(value: string) {
  await act(async () => {
    const [input] = all('input');
    Object.assign(input, { value });
    input.dispatch('input');
  });
}
// Android geri tuşu.
async function back() {
  await act(async () => void expect(closeOpenOverlay()).toBe(true));
  await settle();
}

const nameOf = (key: string) => stopIndex(atlasByPlate).get(key)?.name ?? key;
const order = () =>
  (page.descendants().find((node) => node.nodeName === 'OL' && spoken(node) === text.listLabel)?.childNodes ?? []).map((item) => item.querySelector('a')?.childNodes[0].childNodes[1].childNodes[0].textContent);
const links = () => all('a').flatMap((node) => node.attributes.get('href') ?? []).filter((href) => href.startsWith('https://www.google.com/'));
const wishes = (...keys: string[]) => Object.fromEntries(keys.map((key): [string, JournalRecord] => [key, { wish: '2026-12-01' }]));
const visited: JournalRecord = { visits: [{ date: '2026-12-01' }] };
const trip = (route?: TripRoute): Trip => ({ name: 'Nemrut hafta sonu', start: '2027-04-10', end: '2027-04-11', ...(route && { route }) });

describe('gezinin rotası', () => {
  it('gezi sayfasından açılır: rota varken durak sayısı, yokken “Rota kur”; geri düğmesi geziye döner', async () => {
    const { trip: saved } = await start(`#/gezi/${PLANNED}`, { trips: { [PLANNED]: trip({ stops: [harput, GONE, keban] }) }, entries: wishes(buzluk) });
    const link = target('Rotayı aç · 2 durak');
    expect([link?.nodeName, link?.attributes.get('href'), link?.attributes.get('class')?.includes('min-h-touch')]).toEqual(['A', TRIP_ROUTE, true]);
    await tap('Rotayı aç · 2 durak');
    expect([hash(), texts('h1'), order()]).toEqual([TRIP_ROUTE, ['Nemrut hafta sonu'], [nameOf(harput), nameOf(keban)]]);
    expect(texts('p')[0]).toMatch(/^2 DURAK · KUŞ UÇUŞU [\d,]+ KM$/);
    const active = all('nav').flatMap((nav) => nav.descendants()).filter(({ attributes }) => attributes.get('aria-current') === 'page');
    expect(active.map(({ textContent }) => textContent)).toEqual([strings.nav.journal]);
    await tap(text.addStops);
    await tap(text.removeLabel(nameOf(harput)));
    await tap(text.removeLabel(nameOf(keban)));
    await tap(text.close);
    // Son durak çıkınca yalnızca rota silinir.
    expect(saved()).toStrictEqual(trip());
    expect(shown()).toContain('Bu gezinin rotası boş. İstediklerinden durak ekle.');
    expect(target(text.sort)).toBeUndefined();
    await tap(strings.nav.back);
    expect(hash()).toBe(`#/gezi/${PLANNED}`);
    await tap('Rota kur');
    expect(hash()).toBe(TRIP_ROUTE);
  });

  // Aynı duraklarla iki ekranda aynı adımlar; her adımdan sonra görünen ve saklanan.
  const STEPS: [string, () => Promise<unknown>][] = [
    ['ekle', async () => { await tap(text.addStops); await tap(text.addLabel(nameOf(palu))); await tap(text.close); }],
    ['yukarı', () => tap(text.moveUp(nameOf(hazar)))],
    ['aşağı', () => tap(text.moveDown(nameOf(harput)))],
    ['elle sıralıya ekle', async () => { await tap(text.addStops); await tap(text.addLabel(nameOf(golan))); await tap(text.close); }],
    ['başlangıç', () => chooseStart('first')],
    ['yeniden sırala', () => tap(text.sort)],
    ['çıkar', async () => { await tap(text.addStops); await tap(text.removeLabel(nameOf(buzluk))); await tap(text.close); }],
    ['başlangıç geri', () => chooseStart('here')],
    ['gidilenleri çıkar', () => tap(text.removeVisited)],
  ];

  it.each([false, true])('bütün işlemler Rotam’daki sonuçların aynısını verir; Rotam yalnızca ayarlara, gezi yalnızca deftere yazar (konum bellekte: %s)', async (located) => {
    const route: SavedRoute = { stops: [harput, GONE, buzluk, keban, hazar] };
    const entries = { ...wishes(palu, golan), [keban]: visited };
    async function run(hash: string) {
      const world = await start(hash, { rotam: route, trips: { [PLANNED]: trip(route) }, entries, located });
      const [prefsBefore, journalBefore] = [world.prefsFile(), world.journal()];
      const seen: unknown[] = [];
      for (const [name, step] of STEPS) {
        await step();
        const saved = hash === ROTAM ? world.rotam() : world.trip()?.route;
        seen.push([name, saved, order(), texts('p')[0], links(), focused()]);
      }
      if (hash === ROTAM) {
        expect([world.journal(), world.journalFile()]).toEqual([journalBefore, undefined]);
        expect(new Set(world.writes)).toEqual(new Set(['ayarlar']));
      } else {
        expect(world.prefsFile()).toBe(prefsBefore);
        expect(world.journalFile()?.trips?.[PLANNED].route).toEqual(world.trip()?.route);
        expect(new Set(world.writes)).toEqual(new Set(['defter']));
      }
      expect([world.source.check.mock.calls, world.source.locate.mock.calls]).toEqual([[], []]);
      stop();
      return seen;
    }
    const inRotam = await run(ROTAM);
    expect(inRotam).toHaveLength(STEPS.length);
    expect(new Set(inRotam.map((item) => JSON.stringify((item as unknown[])[1]))).size).toBeGreaterThan(6);
    expect(await run(TRIP_ROUTE)).toEqual(inRotam);
  });

  it('rota yedekle gider ve geri gelir; başlangıç ve elle sıra korunur', async () => {
    const { journal } = await start(TRIP_ROUTE, { trips: { [PLANNED]: trip({ stops: FROM_FIRST }) } });
    await chooseStart('first');
    await tap(text.moveDown(nameOf(buzluk)));
    const route = { stops: [harput, keban, buzluk, hazar, palu, golan], start: 'first', manual: true };
    const parsed = parseBackup(backupText(journal()), TODAY);
    expect(parsed.ok && parsed.journal.trips?.[PLANNED].route).toEqual(route);
  });

  it('Google Haritalar bağlantısı ve kaydedilen defter bulunulan yeri taşımaz', async () => {
    const { source, journalFile } = await start(TRIP_ROUTE, { trips: { [PLANNED]: trip({ stops: FROM_FIRST }) }, located: true });
    const coordinates = new Set(stopsOf(FROM_FIRST, atlasByPlate).flatMap(({ lat, lon }) => [lat, lon]));
    for (const step of [() => tap(text.sort), () => chooseStart('first'), () => tap(text.moveDown(nameOf(harput)))]) {
      await step();
      const written = (decodeURIComponent(links().join(' ')).match(/\d+\.\d+/g) ?? []).map(Number);
      expect(written).toHaveLength(2 * FROM_FIRST.length);
      expect(written.every((value) => coordinates.has(value))).toBe(true);
      expect(hash()).toBe(TRIP_ROUTE);
      expect(JSON.stringify(journalFile())).not.toMatch(/\d\.\d|lat|lon/);
    }
    expect(source.locate).not.toHaveBeenCalled();
    expect(source.check).not.toHaveBeenCalled();
  });

  it('olmayan gezinin adresinde bulunamadığı yazar, Geziler’e bağlanır', async () => {
    for (const id of ['gyoktur00', 'constructor', '__proto__']) {
      await start(`#/gezi/${id}/rota`, { trips: { [PLANNED]: trip() } });
      expect(shown(), id).toBe("GeziBu gezi bulunamadı.Geziler'i aç");
      expect(target("Geziler'i aç")?.attributes.get('href')).toBe('#/geziler');
      stop();
    }
  });

  it('defter yüklenirken yalnızca başlık, okunamadıysa bildirim', async () => {
    await start(TRIP_ROUTE, { state: LOADING_STATE });
    expect(shown()).toBe('Gezi');
    stop();
    await start(TRIP_ROUTE, { notice: 'load-failed' });
    expect(shown()).toBe(`Gezi${strings.journal.notices['load-failed']}${strings.journal.retryLoad}`);
  });

  it('kaydetme kapalıyken rota okunur ve haritada açılır, değiştiren düğme yoktur', async () => {
    const trips = { [PLANNED]: trip({ stops: FROM_FIRST }), [PAST]: { name: 'Karadeniz' } };
    await start(TRIP_ROUTE, { trips, entries: { [harput]: visited }, notice: 'migration-blocked' });
    expect(order()).toEqual(FROM_FIRST.map(nameOf));
    expect(links()).toHaveLength(1);
    const main = page.querySelector('main') as FakeNode;
    const buttons = () => main.descendants().filter(({ nodeName }) => /^(BUTTON|SELECT)$/.test(nodeName)).map(spoken);
    expect(buttons().filter((name) => name !== strings.nav.back)).toEqual([strings.viewToggle.list, strings.viewToggle.map]);
    const notice = strings.journal.notices['migration-blocked'];
    expect(shown()).toContain(notice);
    // Boş rota olmayan düğmeye yönlendirmez.
    await enterAddress(`#/gezi/${PAST}/rota`);
    expect(texts('p')).toEqual([notice, 'Bu gezinin rotası boş.']);
    // Kurulamayacağı için bağlantısı da yoktur.
    await enterAddress(`#/gezi/${PAST}`);
    expect(target(moveText.create)).toBeUndefined();
    await enterAddress(`#/gezi/${PLANNED}`);
    expect(target(moveText.open(6))).toBeDefined();
  });
});

describe('geziye taşıma', () => {
  const rotam: SavedRoute = { stops: [keban, harput, golan], start: 'first', manual: true };

  it('sayfada geziler durak sayılarıyla, planlananlar önce; ardından “Yeni gezi” vardır', async () => {
    const trips = {
      [PAST]: { name: 'Karadeniz 2026', start: '2026-07-12', end: '2026-07-16', route: { stops: [harput] } },
      [UNDATED]: { name: 'Bir gün' },
      [PLANNED]: trip(),
    };
    const { changes } = await start(ROTAM, { rotam, trips });
    await tap('Geziye taşı');
    expect([dialogTitle(), focused()]).toEqual(['Geziye taşı', 'Geziye taşı']);
    expect(texts('li')).toEqual(['Nemrut hafta sonu10 – 11.04.2027 · rota yok', 'Bir günrota yok', 'Karadeniz 202612 – 16.07.2026 · rotada 1 durak']);
    expect(texts('button').slice(-2)).toEqual(['Yeni gezi', 'Kapat']);
    await back();
    expect([dialog(), changes(), focused(), hash()]).toEqual([undefined, 0, 'Geziye taşı', ROTAM]);
  });

  it('rotası boş geziye durakları, sırası, başlangıcı ve elle işareti aynen geçer; Rotam boşalır ve gezinin rotası açılır', async () => {
    const world = await start(ROTAM, { rotam: { ...rotam, stops: [keban, GONE, harput, golan] }, trips: { [PLANNED]: trip() } });
    await tap(moveText.move);
    await choose('Nemrut');
    expect(world.trip()).toStrictEqual(trip(rotam as TripRoute));
    expect(world.journalFile()?.trips?.[PLANNED].route).toEqual(rotam);
    expect(world.rotam()).toBeUndefined();
    expect(world.changes()).toBe(1);
    // Önce defter, sonra ayar dosyası.
    expect(world.writes.at(-1)).toBe('ayarlar');
    expect(world.writes.filter((name) => name === 'ayarlar')).toHaveLength(1);
    expect([hash(), order()]).toEqual([TRIP_ROUTE, [keban, harput, golan].map(nameOf)]);
    await browserBack(ROTAM);
    expect(shown()).toContain(text.empty);
    expect(target(moveText.move)).toBeUndefined();
  });

  it.each<[string, TripRoute, TripRoute]>([
    ['elle sıralı hedefte yeniler Rotam’daki sırayla sona gelir', { stops: [palu, harput], manual: true }, { stops: [palu, harput, keban, golan], manual: true }],
    ['öteki hedefte rota yeniden dizilir', { stops: [harput, buzluk, hazar, palu] }, { stops: FROM_FIRST }],
    ['hedefin başlangıcı değişmez', { stops: [harput, GONE, buzluk, hazar, palu], start: 'first' }, { stops: FROM_FIRST, start: 'first' }],
  ])('rotası dolu geziye: %s, ortak durak yinelenmez', async (_name, route, expected) => {
    const world = await start(ROTAM, { rotam, trips: { [PLANNED]: trip(route) } });
    await tap(moveText.move);
    await choose('Nemrut');
    expect(world.trip()?.route).toStrictEqual(expected);
    expect(world.rotam()).toBeUndefined();
  });

  it('30 durağı aşacak gezi seçilemez, nedeni yazar; ortak duraklar ve atlasta kalmayanlar sayılmaz', async () => {
    const rest = ALL_STOPS.filter((key) => !rotam.stops.includes(key));
    const trips = {
      [PLANNED]: trip({ stops: rest.slice(0, 28) }),
      [UNDATED]: { name: 'Sığan', route: { stops: [harput, GONE, ...rest.slice(0, 27)], manual: true } as const },
    };
    const world = await start(ROTAM, { rotam, trips });
    await tap(moveText.move);
    const button = row('Nemrut')?.querySelector('button');
    expect(button?.attributes.has('disabled')).toBe(true);
    const note = all('p').find(({ attributes }) => attributes.get('id') === button?.attributes.get('aria-describedby'));
    expect(note?.textContent).toBe('30 duraktan fazla olur.');
    expect(texts('p')).toEqual(['30 duraktan fazla olur.']);
    await choose('Sığan');
    expect(world.trip(UNDATED)?.route).toStrictEqual({ stops: [harput, ...rest.slice(0, 27), keban, golan], manual: true });
    expect(world.trip()).toEqual(trips[PLANNED]);
  });

  it('“Yeni gezi”: sayfa kapanıp form açılır; geri tuşu ve “Vazgeç” taşıma sayfasına döner, Rotam aynen durur, odak kaybolmaz', async () => {
    const world = await start(ROTAM, { rotam });
    const before = world.prefsFile();
    await tap(moveText.move);
    for (const leave of [back, () => tap('Vazgeç')]) {
      await tap(tripText.create);
      expect([dialogs().length, dialogTitle(), focused()]).toEqual([1, 'Yeni gezi', 'Yeni gezi']);
      await leave();
      expect([dialogs().length, dialogTitle(), focused()]).toEqual([1, 'Geziye taşı', 'Geziye taşı']);
    }
    await tap(moveText.close);
    expect([dialogs().length, focused(), hash()]).toEqual([0, 'Geziye taşı', ROTAM]);
    expect(page.activeElement.nodeName).toBe('BUTTON');
    expect([world.changes(), world.prefsFile(), order()]).toEqual([0, before, rotam.stops.map(nameOf)]);
  });

  it('“Yeni gezi” kaydedilince gezi duraklarıyla tek değişiklikte yazılır ve rotası açılır; çift dokunuş açılan ekrana düşmez', async () => {
    const world = await start(ROTAM, { rotam });
    await tap(moveText.move);
    await tap(tripText.create);
    await typeName('Elazığ');
    const save = target(SAVE);
    await act(async () => {
      save?.dispatch('click');
      save?.dispatch('click');
    });
    await wait(0);
    expect(world.changes()).toBe(1);
    const [[id, saved]] = Object.entries(world.journal().trips ?? {});
    expect(saved).toStrictEqual({ name: 'Elazığ', route: rotam });
    expect([hash(), texts('h1'), world.rotam()]).toEqual([`#/gezi/${id}/rota`, ['Elazığ'], undefined]);
    await act(async () => void target(strings.nav.map)?.dispatch('click'));
    expect(texts('h1')).toEqual(['Elazığ']);
    expect(world.writes.indexOf('ayarlar')).toBe(world.writes.length - 1);
  });

  it('defter yazılamazsa ayar dosyası değişmez, duraklar Rotam’da kalır; yer açılınca yeniden taşınır ve yinelenmez', async () => {
    const world = await start(ROTAM, { rotam, trips: { [PLANNED]: trip() } });
    const before = world.prefsFile();
    world.disk.full = true;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await tap(moveText.move);
      await choose('Nemrut');
      expect([world.writes, world.prefsFile(), world.journalFile()]).toEqual([[], before, undefined]);
      expect([hash(), order(), focused()]).toEqual([ROTAM, rotam.stops.map(nameOf), 'Geziye taşı']);
      expect(all('div').some(({ attributes, textContent }) => attributes.get('role') === 'alert' && textContent.startsWith(strings.journal.saveFailed))).toBe(true);
    }
    // Defter bellekte durakları zaten taşır; yine de önce dosyaya yazıldığı görülür.
    world.disk.full = false;
    await tap(moveText.move);
    await choose('Nemrut');
    expect(world.journalFile()?.trips?.[PLANNED].route).toEqual(rotam);
    expect([world.rotam(), hash(), world.changes()]).toEqual([undefined, TRIP_ROUTE, 1]);
  });

  it('defter yazılırken duraklar hâlâ Rotam’dadır; o sırada başka ekrana geçildiyse taşıma biter ama ekran değişmez', async () => {
    const world = await start(ROTAM, { rotam, trips: { [PLANNED]: trip() } });
    let release = () => {};
    world.disk.busy = new Promise((resolve) => {
      release = resolve;
    });
    await tap(moveText.move);
    await choose('Nemrut');
    expect([world.rotam(), world.writes, hash(), order()]).toEqual([rotam, [], ROTAM, rotam.stops.map(nameOf)]);
    await enterAddress('#/geziler');
    await act(async () => release());
    await settle();
    expect(world.journalFile()?.trips?.[PLANNED].route).toEqual(rotam);
    expect([world.rotam(), hash()]).toEqual([undefined, '#/geziler']);
  });

  it('“Yeni gezi” yazılamazsa da duraklar Rotam’dadır', async () => {
    const world = await start(ROTAM, { rotam });
    world.disk.full = true;
    await tap(moveText.move);
    await tap(tripText.create);
    await typeName('Elazığ');
    await tap(SAVE);
    expect([world.rotam(), hash(), dialog(), focused()]).toEqual([rotam, ROTAM, undefined, 'Geziye taşı']);
  });

  it('durak yokken, defter okunamadıysa ve kaydetme kapalıysa “Geziye taşı” yoktur; Rotam çizilir', async () => {
    for (const notice of ['load-failed', 'migration-blocked'] as const) {
      await start(ROTAM, { rotam, notice });
      expect(order(), notice).toHaveLength(3);
      expect(target(moveText.move), notice).toBeUndefined();
      stop();
    }
    for (const stops of [[], [GONE]]) {
      await start(ROTAM, { rotam: { stops } });
      expect(target(text.addStops)).toBeDefined();
      expect(target(moveText.move)).toBeUndefined();
      stop();
    }
  });

  it('200 gezide “Yeni gezi” yerine sınır yazar', async () => {
    const trips = Object.fromEntries(Array.from({ length: MAX_TRIPS }, (_, index) => [`gtest${100 + index}`, { name: `Gezi ${index}` }]));
    await start(ROTAM, { rotam, trips });
    await tap(moveText.move);
    expect(all('li')).toHaveLength(MAX_TRIPS);
    expect(target(tripText.create)).toBeUndefined();
    expect(texts('p')).toEqual(['En çok 200 gezi eklenebilir.']);
  });
});
