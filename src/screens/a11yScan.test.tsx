// Erişilebilirlik taramaları: bütün ekranlar, anlamlı durumlarıyla. Kurallar ve istisnalar a11yRules.testHelper.ts'te.
import { act, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { mount, page } from './dom.testHelper';
import { CelebrationSheet } from '../components/CelebrationSheet';
import { FilterSheet } from '../components/FilterSheet';
import { IntroProvider } from '../components/Intro';
import { lazyScreen } from '../components/lazyScreen';
import { DeleteVisit, MarkSheetProvider } from '../components/MarkSheet';
import type { SheetTarget } from '../components/markSheetLogic';
import { RecordRow } from '../components/RecordRow';
import { venueCount } from '../data/atlas/atlasCount.testHelper';
import { atlasByPlate } from '../data/atlas/index.ts';
import { atlasFor } from '../data/atlas/merged';
import { getAtlas, venuesForFood } from '../data/atlas/lookup';
import { stopIndex } from '../data/atlas/stops';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { summarizeJournal } from '../lib/backup/backup';
import { MARKS, markedJournal } from '../lib/book/book.testHelper';
import { suggestChain } from '../lib/corridor';
import { MAX_GPX_BYTES } from '../lib/import/gpx';
import { encode } from '../lib/import/gpx.testHelper';
import type { ImportPoint } from '../lib/import/points';
import { defaultSelection } from '../lib/import/selection';
import { ImportProvider, createImportStore, type ImportState } from '../lib/importState';
import { LOADING_STATE, createJournalController, readyState, type JournalNotice, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, serializeJournal, type Journal, type Visit } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL, SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL, journalWith, visitsOf } from '../lib/journal/sampleJournal.testHelper';
import { createJournalStorage, createMemoryAdapter, type JournalStorage } from '../lib/journal/storage';
import type { MonthId } from '../lib/journal/tripCalendar';
import { JournalViewProvider, createJournalViewStore } from '../lib/journalViewState';
import { IDLE_STATE, createLocationController, type LocationState } from '../lib/location/controller';
import { LocationSourceError } from '../lib/location/source';
import { FROM_FIRST } from '../lib/itinerary.sample.testHelper';
import { LocationProvider } from '../lib/location/react';
import { emptyZoom } from '../lib/map/zoom';
import { MapViewProvider, createMapViewStore, type CorridorChoices } from '../lib/mapViewState';
import { closeOpenOverlay } from '../lib/overlay';
import { NEW_PLACE, OwnDraftProvider, createOwnDraftStore } from '../lib/ownDrafts';
import { EMPTY_OWN_FORM, type OwnFormValues } from '../lib/ownForm';
import { DEFAULT_APPEARANCE, EMPTY_PREFS, TEXT_SIZES, type Prefs } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import { ProvinceViewProvider, createProvinceViewStore } from '../lib/provinceViewState';
import type { ProvinceSort } from '../lib/provinceSort';
import { answerQuestion, type QuizGame } from '../lib/quizGame';
import { SAMPLE_ROUND, finishedGame, gameAtKind, optionFor, playedGame } from '../lib/quizGame.testHelper';
import { QuizProvider, createQuizStore, type QuizScope } from '../lib/quizState';
import { SECTIONS, type BookRoute, type CardRoute, type RecordType, type Route, type Section } from '../lib/route';
import {
  DEFAULT_ATLAS_FILTERS,
  PRACTICAL_FILTERS,
  REGISTRATION_OPTIONS,
  filterScope,
  type AtlasFilters,
  type FilterScope,
} from '../lib/searchFilters';
import { ROW_STEP, SearchProvider, createSearchStore, type SearchState } from '../lib/searchState';
import { NO_WIDGET } from '../lib/widget/plugin';
import type { WidgetApi, WidgetStatus } from '../lib/widget/types';
import { strings } from '../strings';
import {
  TEXT_EXCEPTIONS,
  TOUCH_CLASSES,
  TOUCH_EXCEPTIONS,
  ancestor,
  descendants,
  fromFake,
  headingProblems,
  kindIconProblems,
  kindIcons,
  mapMarks,
  markDistanceProblems,
  nameProblems,
  navProblems,
  parseMarkup,
  textOf,
  textProblems,
  touchProblems,
  widthProblems,
  type Element,
} from './a11yRules.testHelper';
import { BookHeading } from './book/BookHeading';
import { BookScreen } from './BookScreen';
import { CardTitle } from './card/CardTitle';
import type { DrawCard } from './card/useCardImage';
import { CardScreen } from './CardScreen';
import { CopiesScreen } from './CopiesScreen';
import { CorridorScreen, EmptyCorridor } from './CorridorScreen';
import { ExportTitle } from './export/ExportTitle';
import { ExportScreen } from './ExportScreen';
import { FaqScreen } from './FaqScreen';
import { HelpScreen } from './HelpScreen';
import { ImportTitle } from './import/ImportTitle';
import { ImportScreen } from './ImportScreen';
import { StopSheet } from './itinerary/StopSheet';
import { ItineraryScreen } from './ItineraryScreen';
import { JournalScreen } from './JournalScreen';
import { ListScreen } from './ListScreen';
import { ListsScreen } from './ListsScreen';
import { MapScreen } from './MapScreen';
import { NearbyScreen } from './NearbyScreen';
import { OwnPlaceScreen } from './OwnPlaceScreen';
import { PassportScreen } from './PassportScreen';
import { ProvincePassportScreen } from './ProvincePassportScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { ProvincesScreen } from './ProvincesScreen';
import { ListRankingScreen, RankingScreen } from './RankingScreen';
import { QuizScreen } from './QuizScreen';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';
import { SettingsScreen } from './SettingsScreen';
import { RestoreConfirmPanel } from './settings/RestoreConfirmPanel';
import { SourcesScreen } from './SourcesScreen';
import { StatsScreen } from './StatsScreen';
import { TripRouteScreen } from './TripRouteScreen';
import { TripScreen } from './TripScreen';
import { TripsScreen } from './TripsScreen';
import { WhatsNewScreen } from './WhatsNewScreen';
import { YearScreen } from './YearScreen';

// Haritalar yedek çizimle taranır: ilçe dosyası eşzamansız yüklenir, çizimi de ekran okuyucudan gizlidir.
vi.mock('../data/districts', () => ({ loadDistricts: () => Promise.resolve(null), peekDistricts: () => null }));
// Battalgazi'nin (Malatya) mekânlarının konumu burada hep boştur: il haritasının boş durumu taranır.
vi.mock('../data/atlas/index.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../data/atlas/index.ts')>();
  const file = original.atlasByPlate[44];
  const venues = file.venues.map((venue) => (venue.district === 'Battalgazi' ? { ...venue, lat: null, lon: null } : venue));
  return { ...original, atlasByPlate: Object.freeze({ ...original.atlasByPlate, 44: { ...file, venues } }) };
});

// Paylaşma menüsü sahtedir: dosya verildi, verilemedi ya da menü açık.
const share = vi.hoisted(() => ({ menu: () => Promise.resolve<unknown>({}), close: () => {} }));
vi.mock('../lib/share/shareFile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/share/shareFile')>()),
  platformShareDeps: () => ({
    native: true,
    now: () => 1,
    loadShare: async () => ({ share: () => share.menu() }),
    loadCacheFiles: async () => ({ list: async () => [], write: async (path: string) => path, removeFolder: async () => {}, removeFile: async () => {} }),
    download: () => {},
  }),
}));

// Widget eklentisi ve özet yazıcısı sahtedir; eklenti yokken Ayarlar tarayıcıdaki gibi çizilir.
const widget = vi.hoisted(() => ({ api: null as WidgetApi | null, write: () => Promise.resolve() }));
vi.mock('../lib/widget/plugin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/widget/plugin')>()),
  platformWidgetApi: () => widget.api,
}));
vi.mock('../lib/widget/loadWriter', () => ({ loadWidgetWriter: async () => ({ write: () => widget.write(), clear: async () => {} }) }));

const menuFails = () => Promise.reject(new Error('Unsupported url'));
const menuStaysOpen = () => new Promise<unknown>((resolve) => (share.close = () => resolve({})));
// Paylaşmanın kilidi uygulama genelidir: açık kalan menü, sonraki ekran çizilmeden kapanır.
async function closeMenu() {
  share.close();
  await act(async () => {});
}

// Günün kaydı ve "Bu ay" tarihe bağlıdır; ekranlar dosya yüklenirken, "Bu ay"da kaydı olan bir ayda çizilir.
const freezeDate = () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 6, 15, 12));
};
freezeDate();
afterAll(() => {
  vi.useRealTimers();
});

const elazig = provinces[22] as Province;
const adana = provinces[0] as Province;
const atlas = getAtlas(23, atlasByPlate) as AtlasFile;
const PLACE = '23-harput-kalesi';
const FOOD = '23-harput-koftesi';
const SHOP = '23-elazig-kapali-carsi';
const [VENUE] = venuesForFood(atlas, FOOD);

const full: Journal = {
  schemaVersion: 4,
  entries: {
    [`yer:${PLACE}`]: {
      visits: [
        { date: '2026-08-14', rating: 4, with: 'Ailemle', note: 'Gün batımında güzel.' },
        { date: '2026-10-01' },
      ],
      again: true,
    },
    [`lezzet:${FOOD}`]: { visits: [{ date: '2026-10-05', rating: 5, where: { venue: VENUE.id } }] },
    [`mekan:${VENUE.id}`]: { visits: [{ date: '2026-10-05' }] },
    'lezzet:23-patila': { visits: [{ date: '2026-10-06', where: { text: 'Evde' } }] },
    'lezzet:23-elazig-orcigi': { wish: '2026-10-07' },
    'yer:23-hazar-golu': { wish: '2026-10-07' },
  },
};
const withJournal = readyState(full);
const emptyJournal = readyState(EMPTY_JOURNAL);
// Bütün ziyaretlerinin tarihi bilinmeyen defter.
const undatedJournal = readyState({
  schemaVersion: 4,
  entries: {
    [`yer:${PLACE}`]: { visits: [{ rating: 4, with: 'Ailemle' }, {}] },
    [`lezzet:${FOOD}`]: { visits: [{ where: { venue: VENUE.id } }] },
    [`mekan:${VENUE.id}`]: { visits: [{}] },
  },
});

const located = (patch: Partial<LocationState> = {}, lat = 38.6748, lon = 39.2225): LocationState => ({
  ...IDLE_STATE,
  status: 'ready',
  position: { lat, lon, accuracy: 12, at: new Date(2026, 11, 22, 10, 52).getTime() },
  ...patch,
});

interface World {
  journal?: JournalState;
  prefs?: Prefs;
  location?: LocationState;
  search?: Partial<Omit<SearchState, 'filters'>> & { filters?: Partial<AtlasFilters> };
  // İl sayfasında Elazığ'ın Gezilecek ve Lezzetler listelerindeki seçim.
  province?: { sort?: ProvinceSort; district?: string };
  // Harita sekmesinde seçili il.
  mapProvince?: number;
  view?: 'visited' | 'wished';
  // Yakınımda'da harita seçili.
  nearbyMap?: boolean;
  // Rotam'da harita seçili; numaralı bir iğnenin satırı açık.
  itineraryMap?: boolean;
  corridor?: Partial<CorridorChoices>;
  sheet?: SheetTarget;
}

function draw(node: ReactNode, { journal = withJournal, prefs, location = IDLE_STATE, search = {}, province = {}, mapProvince, view, nearbyMap = false, itineraryMap = false, corridor = {}, sheet }: World = {}) {
  const viewStore = createJournalViewStore();
  if (view) {
    viewStore.setSection(view);
  }
  const mapView = createMapViewStore();
  mapView.setNearbyView(nearbyMap ? 'map' : 'list');
  mapView.setItineraryView(itineraryMap ? 'map' : 'list');
  if (itineraryMap) {
    mapView.setZoom('rotam', { ...emptyZoom(FROM_FIRST.join(' ')), selection: { type: 'record', key: FROM_FIRST[3] } });
  }
  mapView.setMapProvince(mapProvince ?? null);
  mapView.setCorridor(corridor);
  const provinceView = createProvinceViewStore();
  for (const section of ['gezilecek', 'lezzetler'] as const) {
    if (province.sort) {
      provinceView.setSort(section, province.sort);
    }
    provinceView.setDistrict(elazig.plate, section, province.district ?? null);
  }
  const store = createSearchStore({ ...search, filters: { ...DEFAULT_ATLAS_FILTERS, ...search.filters } });
  return parseMarkup(
    renderToStaticMarkup(
      <JournalProvider initialState={journal}>
        <PrefsProvider initialPrefs={prefs}>
          <LocationProvider initialState={location}>
            <SearchProvider store={store}>
              <JournalViewProvider store={viewStore}>
                <ProvinceViewProvider store={provinceView}>
                  <MapViewProvider store={mapView}>
                    <MarkSheetProvider initialTarget={sheet}>{node}</MarkSheetProvider>
                  </MapViewProvider>
                </ProvinceViewProvider>
              </JournalViewProvider>
            </SearchProvider>
          </LocationProvider>
        </PrefsProvider>
      </JournalProvider>,
    ),
  );
}

type Case = [state: string, root: Element];

// İl sayfasının haritası: gerçek istemciyle, verilen adlardaki düğmelere sırayla dokunulmuş hâliyle.
function openProvinceMap(plate: number, section: Section, taps: readonly (string | RegExp)[] = [], district: string | null = null): Element {
  const provinceView = createProvinceViewStore();
  provinceView.setDistrict(plate, section, district);
  const mapView = createMapViewStore();
  mapView.setSectionView(section, 'map');
  const unmount = mount(
    <JournalProvider initialState={withJournal}>
      <LocationProvider initialState={located()}>
        <ProvinceViewProvider store={provinceView}>
          <MapViewProvider store={mapView}>
            <ProvinceScreen province={provinces[plate - 1]} section={section} />
          </MapViewProvider>
        </ProvinceViewProvider>
      </LocationProvider>
    </JournalProvider>,
  );
  for (const name of taps) {
    const target = page
      .descendants()
      .find((node) => node.nodeName === 'BUTTON' && (node.attributes.get('aria-label') ?? node.textContent).match(name) !== null);
    if (!target) {
      throw new Error(`Haritada düğme yok: ${String(name)}`);
    }
    act(() => void target.dispatch('click'));
  }
  const root = fromFake(page.body);
  unmount();
  return root;
}

// Kılavuzun içindekileri: gerçek istemciyle, düğmesine dokunulmuş hâliyle.
function openContents(): Element {
  const unmount = mount(<HelpScreen />);
  const toggle = page.descendants().find((node) => node.attributes.get('aria-expanded') === 'false');
  if (!toggle) {
    throw new Error('Kılavuzda içindekiler düğmesi yok');
  }
  act(() => void toggle.dispatch('click'));
  if (toggle.attributes.get('aria-expanded') !== 'true') {
    throw new Error('İçindekiler açılmadı');
  }
  const root = fromFake(page.body);
  unmount();
  return root;
}

// İl haritasının taranan durumları.
const ZOOM_IN = /^16 kayıt, yaklaş$/;
const PROVINCE_MAPS: Case[] = [
  ['taban', openProvinceMap(23, 'gezilecek')],
  ['yaklaşmış', openProvinceMap(23, 'gezilecek', [ZOOM_IN])],
  ['tek iğne seçili', openProvinceMap(23, 'gezilecek', [ZOOM_IN, /, gitmedim$/])],
  ['küme listesi açık', openProvinceMap(23, 'gezilecek', [ZOOM_IN, /^14 kayıt, yaklaş$/, /^11 kayıt, yaklaş$/, /^8 kayıt, yaklaş$/, /^2 kayıt, listele$/])],
  ['ilçe seçili', openProvinceMap(23, 'gezilecek', [], 'Merkez')],
  ['Haritada yeri yok açık', openProvinceMap(47, 'mekanlar', [/^Haritada yeri yok/])],
  ['boş', openProvinceMap(44, 'mekanlar', [], 'Battalgazi')],
];

// Rotam: rota ayar dosyasından gelir. Harita, bir iğnesi seçiliyken taranır.
const rotam = (stops: readonly string[], world?: World) =>
  draw(<ItineraryScreen />, { prefs: { ...EMPTY_PREFS, ...(stops.length > 0 ? { route: { stops } } : {}) }, ...world });
const ROTAM: Case[] = [
  ['boş', rotam([])],
  ['altı durak, biri gidilmiş', rotam(FROM_FIRST)],
  ['on bir durak', rotam([...stopIndex(atlasByPlate).keys()].slice(0, 11), { journal: emptyJournal })],
  ['harita', rotam(FROM_FIRST, { itineraryMap: true })],
];
const ownRoute = () => [`yer:${LOCATED}`, ...FROM_FIRST];
// Durak seçimi sayfası ekranın üstünde çizilir; istek listesinde konumlu bir yer ve bir lezzet vardır.
const stopSheet = (keys: readonly string[], world?: World) =>
  draw(
    <>
      <ItineraryScreen />
      <StopSheet stops={[...stopIndex(atlasByPlate).values()].filter(({ key }) => keys.includes(key))} onAdd={() => {}} onRemove={() => {}} onClosing={() => {}} onClosed={() => {}} />
    </>,
    { prefs: EMPTY_PREFS, ...world },
  );
const STOP_SHEETS: Case[] = [
  ['rota boş', stopSheet([])],
  ['altı durak', stopSheet(FROM_FIRST)],
  ['rota dolu', stopSheet([...stopIndex(atlasByPlate).keys()].slice(0, 30))],
  ['istek yok', stopSheet([], { journal: emptyJournal })],
];

const record = (type: RecordType, id: string, world?: World) => draw(<RecordScreen province={elazig} type={type} id={id} />, world);

// Yol üstü: Elazığ – Ankara, Sivas çıkarılmış.
const CORRIDOR = { from: 23, to: 6, chain: suggestChain(23, 6).filter((plate) => plate !== 58) };

// Örnek defter ve Pasaport'un ortak durumları.
const sampleJournal = readyState(SAMPLE_JOURNAL);
const UNREAD: [state: string, journal: JournalState][] = [
  ['yükleniyor', LOADING_STATE],
  ['okunamayan defter', readyState(EMPTY_JOURNAL, 'load-failed')],
];
const passportOf = (plate: number, journal = sampleJournal) =>
  draw(<ProvincePassportScreen province={provinces[plate - 1]} />, { journal });
const LARGEST: Prefs = { ...EMPTY_PREFS, appearance: { ...DEFAULT_APPEARANCE, textSize: 'largest' } };
const LARGE: Prefs = { ...EMPTY_PREFS, appearance: { ...DEFAULT_APPEARANCE, textSize: 'large' } };
// İl sayfasındaki damga satırının dört hâli, örnek defterle.
const STAMP_LINES: [state: string, plate: number, text: string][] = [
  ['yer ve lezzet kaldı', 6, strings.province.stampLeft(2, 2)],
  ['yalnızca yer kaldı', 61, strings.province.stampLeft(1, 0)],
  ['damgalı', 53, strings.province.stamped('14.07.2026')],
  ['tarihsiz damgalı', 23, strings.province.stamped(undefined)],
];

// Yıl özeti örnek defterin gününde açılır; bir kaydın puanı, 2026 ve 2027'nin hedefi vardır.
const [RATED] = Object.keys(SAMPLE_JOURNAL.entries).filter((key) => SAMPLE_JOURNAL.entries[key].visits?.[0].date?.startsWith('2026'));
const yearJournal = readyState({
  ...SAMPLE_JOURNAL,
  goals: { 2026: { provinces: 8, places: 50, foods: 30 }, 2027: { provinces: 10 } },
  entries: { ...SAMPLE_JOURNAL.entries, [RATED]: { visits: [{ date: '2026-04-22', rating: 5 }] } },
});
const sampleNow = () => new Date(2026, 11, 23, 12);
const yearScreen = (year: number) => <YearScreen year={year} today={sampleNow} />;
// Defterim, örnek defterin gününde: iki kayıt "bugün geçmişte"dir; ikinci defterde beş.
const sampleScreen = <JournalScreen today={sampleNow} />;
const pastDays = readyState(journalWith(visitsOf(27, 'yer', Array<string>(5).fill('2025-12-23'))));
const yearOf = (year: number, journal = sampleJournal) => draw(yearScreen(year), { journal });

// Kitap: yazdırma ekranının açılması sahtedir; düğmeye dokunulmuş hâli ve kodu yüklenen ekran gerçek istemciyledir.
const YEAR_BOOK: BookRoute = { name: 'bookYear', year: 2026 };
const TRIP_BOOK: BookRoute = { name: 'bookTrip', id: SAMPLE_TRIP_IDS.karadeniz };
const MARKED_TRIP: BookRoute = { name: 'bookTrip', id: MARKS.tripId };
const markedBook = readyState(markedJournal());
// Kendi yerlerinden oluşan iki kitap: g1 notlu, g2 anahtarsızdır. g3'te aralığın dışından, başka yılın günü vardır.
const OWN_BOOKS = readyState(
  journalWith(
    { 'yer:kmja3kc01': [{ date: '2026-05-01', note: 'Not' }, '2025-06-01'], [`yer:${PLACE}`]: [{ date: '2020-05-01', trip: 'g3' }] },
    {
      own: { 'yer:kmja3kc01': { name: 'Dedemin bağı', province: 23 } },
      trips: {
        g1: { name: 'Bahar', start: '2026-05-01', end: '2026-05-02' },
        g2: { name: 'Yaz', start: '2025-06-01', end: '2025-06-02' },
        g3: { name: 'Eski yol', start: '2026-07-10', end: '2026-07-14' },
      },
    },
  ),
);
const tripBookOf = (id: string, prefs: Prefs = EMPTY_PREFS) => draw(bookScreen({ name: 'bookTrip', id }), { journal: OWN_BOOKS, prefs });
const bookScreen = (route: BookRoute, print?: () => Promise<void>) => <BookScreen route={route} today={sampleNow} print={print} />;
const bookOf = (route: BookRoute, journal = readyState(SAMPLE_TRIP_JOURNAL)) => draw(bookScreen(route), { journal });
async function printedBook(print: () => Promise<void>): Promise<Element> {
  const unmount = mount(<JournalProvider initialState={sampleJournal}>{bookScreen(YEAR_BOOK, print)}</JournalProvider>);
  await act(async () => void page.descendants().find((node) => node.textContent === strings.book.print && node.nodeName === 'BUTTON')?.dispatch('click'));
  const root = fromFake(page.body);
  unmount();
  return root;
}
// Üç anahtarın öteki durumu: notlar kapalı, “kiminle” ve atlasın anlatımı açık.
function switchedBook(route: BookRoute): Element {
  const unmount = mount(<JournalProvider initialState={markedBook}>{bookScreen(route)}</JournalProvider>);
  page
    .descendants()
    .filter((node) => node.attributes.get('role') === 'switch')
    .forEach((node) => act(() => void node.dispatch('click')));
  const root = fromFake(page.body);
  unmount();
  return root;
}
async function loadingBook(load: () => Promise<typeof BookScreen>, route = YEAR_BOOK): Promise<Element> {
  const Lazy = lazyScreen(load, { title: (props) => <BookHeading route={props.route} />, failed: strings.book.loadFailed });
  const unmount = mount(<JournalProvider initialState={readyState(SAMPLE_TRIP_JOURNAL)}><Lazy route={route} /></JournalProvider>);
  await act(async () => {});
  const root = fromFake(page.body);
  unmount();
  return root;
}
const never = () => new Promise<never>(() => {});
const BOOK_ACTIONS: Case[] = [
  ['yazdırma ekranı açıldı', await printedBook(async () => {})],
  ['yazdırma ekranı açılamadı', await printedBook(() => Promise.reject(new Error('yok')))],
  ['yazdırma ekranı açılıyor', await printedBook(never)],
  ['ekranın kodu yükleniyor', await loadingBook(never)],
  ['ekranın kodu yüklenemedi', await loadingBook(() => Promise.reject(new Error('yok')))],
];

// Paylaşım kartı: ilk çizimde kart hazırlanmaktadır; çizilmiş ve çizilememiş hâlleri gerçek istemciyle, sahte çiziciyledir.
const cardScreen = (route: CardRoute, draw?: DrawCard) => <CardScreen route={route} today={sampleNow} draw={draw} />;
const cardOf = (route: CardRoute, journal = readyState(SAMPLE_TRIP_JOURNAL)) => draw(cardScreen(route), { journal });
async function drawnCard(node: ReactNode, journal = readyState(SAMPLE_TRIP_JOURNAL)): Promise<Element> {
  const unmount = mount(<JournalProvider initialState={journal}>{node}</JournalProvider>);
  await act(async () => {});
  const root = fromFake(page.body);
  unmount();
  return root;
}
const PNG: DrawCard = async () => new Uint8Array([137, 80, 78, 71]);
const NO_CANVAS: DrawCard = () => Promise.reject(new Error('yok'));
// Çizilmiş kartta “Paylaş”a dokunulmuş hâli.
async function sharedCard(menu: () => Promise<unknown>): Promise<Element> {
  share.menu = menu;
  const unmount = mount(<JournalProvider initialState={readyState(SAMPLE_TRIP_JOURNAL)}>{cardScreen({ name: 'cardMap' }, PNG)}</JournalProvider>);
  await act(async () => {});
  await act(async () => void page.descendants().find((node) => node.nodeName === 'BUTTON' && node.textContent === strings.card.share)?.dispatch('click'));
  const root = fromFake(page.body);
  await closeMenu();
  unmount();
  return root;
}
const loadingCard = (load: () => Promise<typeof CardScreen>) => {
  const Lazy = lazyScreen(load, { title: () => <CardTitle />, failed: strings.card.failed });
  return drawnCard(<Lazy route={{ name: 'cardMap' }} />);
};
// Üç kartta da olabilen hâller.
async function troubledCards(route: CardRoute): Promise<Case[]> {
  return [
    ['çizilemedi', await drawnCard(cardScreen(route, NO_CANVAS))],
    ['önceki kopyadan açılan defter', await drawnCard(cardScreen(route, PNG), readyState(SAMPLE_TRIP_JOURNAL, 'from-previous'))],
    ['kaydetme kapalı', await drawnCard(cardScreen(route, PNG), readyState(SAMPLE_TRIP_JOURNAL, 'migration-blocked'))],
  ];
}
const CARDS: Case[] = [
  ['dolu', await drawnCard(cardScreen({ name: 'cardMap' }, PNG))],
  ...(await troubledCards({ name: 'cardMap' })),
  ['görsel verildi', await sharedCard(() => Promise.resolve({}))],
  ['görsel verilemedi', await sharedCard(menuFails)],
  ['menü açık', await sharedCard(menuStaysOpen)],
  ['ekranın kodu yükleniyor', await loadingCard(never)],
  ['ekranın kodu yüklenemedi', await loadingCard(() => Promise.reject(new Error('yok')))],
];
const YEAR_CARD: CardRoute = { name: 'cardYear', year: 2026 };
const TRIP_CARD: CardRoute = { name: 'cardTrip', id: SAMPLE_TRIP_IDS.karadeniz };
const YEAR_CARDS: Case[] = [['dolu', await drawnCard(cardScreen(YEAR_CARD, PNG))], ...(await troubledCards(YEAR_CARD))];
const TRIP_CARDS: Case[] = [['dolu', await drawnCard(cardScreen(TRIP_CARD, PNG))], ...(await troubledCards(TRIP_CARD))];

// Yarışma: verilen turla; tur yoksa giriş.
const quizScreen = (game: QuizGame | null, world?: World, scope: QuizScope = 'all') =>
  draw(
    <QuizProvider store={createQuizStore({ game, scope })}>
      <QuizScreen />
    </QuizProvider>,
    world,
  );
const QUIZ_KINDS = (['lezzet', 'yer', 'il'] as const).map((kind) => ({ kind, game: gameAtKind(kind) }));
const answeredQuiz = (game: QuizGame, correct: boolean) => answerQuestion(game, game.index, optionFor(game.round, game.index, correct), undefined);
const lastQuestion = playedGame(Array<boolean>(SAMPLE_ROUND.questions.length - 1).fill(true));

// Ekranın bir düğmesinden açılan sayfa (damga eşiği, hedef): gerçek istemciyle.
function openSheet(node: ReactNode, journal: JournalState): Element {
  const unmount = mount(<JournalProvider initialState={journal}>{node}</JournalProvider>);
  const opener = page.descendants().find((node) => node.attributes.get('aria-haspopup') === 'dialog');
  act(() => void opener?.dispatch('click'));
  const root = fromFake(page.body);
  unmount();
  return root;
}

// Listeler: örnek defterin üstünde üç liste; ilki üç türden kayıt ve atlasta olmayan bir öğe taşır, sonuncusu boştur.
const LIST = 'lmja3k9z0';
const EMPTY_LIST = 'lmja3k9z2';
const listsJournal = (patch: Partial<Journal> = {}, notice?: JournalNotice) =>
  readyState(
    {
      ...full,
      lists: {
        [LIST]: { name: 'Çocuklarla', color: 'teal', items: [`yer:${PLACE}`, `lezzet:${FOOD}`, `mekan:${VENUE.id}`, 'yer:6-anitkabir', 'yer:23-yok'] },
        lmja3k9z1: { name: 'x'.repeat(40), color: 'mustard', items: [`yer:${PLACE}`] },
        [EMPTY_LIST]: { name: 'Bayramda gidilecek', color: 'purple' },
      },
      ...patch,
    },
    notice,
  );
// Gezi ve listeleri olan defter: Defterim'in bütün kutuları doludur.
const collected = (notice?: JournalNotice) => readyState({ ...SAMPLE_TRIP_JOURNAL, lists: listsJournal().journal.lists }, notice);
const manyLists = Object.fromEntries(Array.from({ length: 50 }, (_, index) => [`lmja3k${100 + index}`, { name: `Liste ${index}`, color: 'navy' as const }]));
const listOf = (id: string, journal = listsJournal()) => draw(<ListScreen id={id} />, { journal });

// Liste ve gezi sayfaları: gerçek istemciyle, düğmelere sırayla dokunulmuş hâliyle ("close" olayı zamanlayıcıyla gelir);
// name verilirse formdaki ada yazılır, sonra geri tuşuna basılabilir.
function openListSheet(node: ReactNode, taps: readonly string[], { journal = listsJournal(), name, dates = [], back = false }: { journal?: JournalState; name?: string; dates?: readonly string[]; back?: boolean } = {}): Element {
  vi.useFakeTimers();
  const unmount = mount(<JournalProvider initialState={journal}>{node}</JournalProvider>);
  for (const label of taps) {
    const nodes = (page.querySelector('dialog') ?? page).descendants();
    const target = nodes.find((item) => item.nodeName === 'BUTTON' && [item.textContent, item.attributes.get('aria-label')].includes(label));
    if (!target) {
      throw new Error(`Düğme yok: ${label}`);
    }
    act(() => void target.dispatch('click', true, 0));
    act(() => void vi.runOnlyPendingTimers());
  }
  if (name !== undefined) {
    const input = page.querySelector('input');
    Object.assign(input ?? {}, { value: name });
    act(() => void input?.dispatch('input'));
  }
  // Tarih alanları sırayla: başlangıç, bitiş.
  dates.forEach((date, index) => {
    const input = page.descendants().filter((node) => node.nodeName === 'INPUT')[index + 1];
    Object.assign(input, { value: date });
    act(() => void input.dispatch('input'));
  });
  if (back) {
    act(() => void closeOpenOverlay());
  }
  const root = fromFake(page.body);
  unmount();
  freezeDate();
  return root;
}
// Kendi yerin formu: gerçek istemciyle; form taslağıyla açılır, konum sahte kaynaktan istenir, sonra düğmelere dokunulur.
const OWN_ID = 'kmja3kb12';
const ownJournal = readyState({
  ...full,
  own: { [`yer:${OWN_ID}`]: { name: 'Dedemin bağı', province: 23, district: 'Sivrice', kind: 'doga', note: 'Anahtar komşuda.' } },
  entries: { ...full.entries, [`yer:${OWN_ID}`]: { visits: [{ date: '2026-10-05' }, {}] } },
});
const TARGET = { type: 'yer', id: OWN_ID } as const;
// Bütün ekranlarda görünsün diye üç kendi yer: konumlu, istekli ve bölünemeyen adlı; konumsuz ve ilçesiz; hiçbir atlas
// kaydına gidilmemiş ilde.
const [LOCATED, UNLOCATED, ALONE] = ['kmja3kc01', 'kmja3kc02', 'kmja3kc03'];
const mixedState = (patch: Partial<Journal> = {}, notice?: JournalNotice) =>
  readyState(
    {
      ...listsJournal().journal,
      own: {
        [`yer:${LOCATED}`]: { name: 'x'.repeat(80), province: 23, district: 'Elâzığ Merkez', kind: 'kale', lat: 38.7, lon: 39.25, note: 'y'.repeat(500) },
        [`mekan:${UNLOCATED}`]: { name: 'Köşedeki fırın', province: 23 },
        [`yer:${ALONE}`]: { name: 'Sahildeki bank', province: 42 },
      },
      entries: {
        ...full.entries,
        [`yer:${LOCATED}`]: { wish: '2026-10-07' },
        [`mekan:${UNLOCATED}`]: { visits: [{ date: '2025-07-15' }, {}] },
        [`yer:${ALONE}`]: { visits: [{ date: '2026-10-06', rating: 5 }] },
      },
      ...patch,
    },
    notice,
  );
const mixed = mixedState();
const konya = provinces[41] as Province;
// Atlasın ve kendi yerlerinden gidilmiş her yer ve mekân kapandı denmiş; hepsi bir gezidedir, rotada kendi yerin de var.
const CLOSED_TRIP = 'gmja3k2x6';
const CLOSED = [`yer:${PLACE}`, `mekan:${VENUE.id}`, `yer:${LOCATED}`, `mekan:${UNLOCATED}`, `yer:${ALONE}`];
const closedState = (notice?: JournalNotice, patch: Partial<Journal> = {}) =>
  mixedState(
    {
      closed: CLOSED,
      trips: { [CLOSED_TRIP]: { name: 'Ekim', start: '2026-10-01', end: '2026-10-07', route: { stops: [`yer:${LOCATED}`, `yer:${PLACE}`, 'yer:23-hazar-golu'] } } },
      ...patch,
    },
    notice,
  );
const closedMarks = closedState();
const ownTrips = closedState(undefined, { closed: undefined });
// Dışa aktarma: notu, “kiminle”si, isteği, listesi, gezisi ve konumlu kendi yeri olan defterle. Menü düğmeye basılınca açılır;
// anahtarların öteki durumu, sonuçlar ve ekranın kodunun yüklenmesi gerçek istemciyledir.
const EXPORT_PREFS: Prefs = { ...EMPTY_PREFS, route: { stops: ownRoute() } };
const exportOf = (set?: string, world?: World) => draw(<ExportScreen set={set} />, { journal: ownTrips, prefs: EXPORT_PREFS, ...world });
const { tableSection, pointsSection } = strings.exports;
async function openExport(node: ReactNode, taps: readonly string[] = [], menu = () => Promise.resolve<unknown>({})): Promise<Element> {
  share.menu = menu;
  const unmount = mount(
    <JournalProvider initialState={ownTrips}>
      <PrefsProvider initialPrefs={EXPORT_PREFS}>{node}</PrefsProvider>
    </JournalProvider>,
  );
  await act(async () => {});
  for (const label of taps) {
    await act(async () => void page.descendants().find((item) => item.nodeName === 'BUTTON' && item.textContent.startsWith(label))?.dispatch('click'));
  }
  const root = fromFake(page.body);
  await closeMenu();
  unmount();
  return root;
}
// Dosya seçilmiş hâli; content verilmezse okuma bitmez.
async function openedFile(content?: string, size = 10): Promise<Element> {
  const unmount = mount(
    <JournalProvider initialState={ownTrips}>
      <PrefsProvider initialPrefs={EXPORT_PREFS}>
        <ExportScreen />
      </PrefsProvider>
    </JournalProvider>,
  );
  await act(async () => {
    const input = page.querySelector('input');
    const buffer = content === undefined ? never() : Promise.resolve(encode(content).buffer);
    Object.assign(input ?? {}, { files: [{ name: 'kaydettiklerim.gpx', size, arrayBuffer: () => buffer }] });
    input?.dispatch('change');
  });
  const root = fromFake(page.body);
  unmount();
  return root;
}
const lazyExport = (load: () => Promise<typeof ExportScreen>) => {
  const Lazy = lazyScreen(load, { title: () => <ExportTitle />, failed: strings.share.failed });
  return <Lazy />;
};
const EXPORT_ACTIONS: Case[] = [
  ['anahtarların öteki durumu', await openExport(<ExportScreen set="rotam" />, [tableSection.notes, tableSection.companions, pointsSection.own])],
  ['tablo verildi', await openExport(<ExportScreen />, [tableSection.share])],
  ['noktalar verilemedi', await openExport(<ExportScreen />, [pointsSection.share], menuFails)],
  ['dosya okunuyor', await openedFile()],
  ['GPX olmayan dosya', await openedFile('<kml/>')],
  ['bozuk dosya', await openedFile('<gpx>')],
  ['noktasız dosya', await openedFile('<gpx/>')],
  ['yalnızca izli dosya', await openedFile('<gpx><trk/></gpx>')],
  ['çok noktalı dosya', await openedFile(`<gpx>${'<wpt lat="1" lon="1"/>'.repeat(2001)}</gpx>`)],
  ['çok büyük dosya', await openedFile('<gpx/>', MAX_GPX_BYTES + 1)],
  ['menü açık', await openExport(<ExportScreen />, [pointsSection.share], menuStaysOpen)],
  ['ekranın kodu yükleniyor', await openExport(lazyExport(never))],
  ['ekranın kodu yüklenemedi', await openExport(lazyExport(() => Promise.reject(new Error('yok'))))],
];
// İçe alma: her türden satır; adı bölünemeyen nokta da vardır. İl ve ilçe burada elle yazılır.
const importPoint = (name: string, part: Partial<ImportPoint> = {}): ImportPoint => ({ name, lat: 38.6, lon: 39.6, province: 23, district: 'Sivrice', similar: null, ...part });
const IMPORT_POINTS = [
  importPoint('Tepe çay bahçesi'),
  importPoint('x'.repeat(80), { province: 3, district: 'Afyonkarahisar Merkez' }),
  importPoint('Harput Kalesi', { similar: { by: 'name', key: `yer:${PLACE}`, name: 'Harput Kalesi', isOwn: false } }),
  importPoint('Dedemin bağı', { similar: { by: 'name', key: `yer:${LOCATED}`, name: 'Dedemin bağı', isOwn: true } }),
  importPoint('Kale dibi', { similar: { by: 'near', key: `yer:${LOCATED}`, name: 'x'.repeat(80), isOwn: true, distanceKm: 0.12 } }),
  importPoint('Meis', { province: 7, district: null }),
  importPoint('Batum Bulvarı', { province: null, district: null }),
];
const MANY_POINTS = Array.from({ length: 130 }, (_, index) => importPoint(`Nokta ${index}`));
interface ImportWorld {
  journal?: JournalState;
  prefs?: Prefs;
  points?: readonly ImportPoint[];
  name?: string;
}
// change: seçili gelenlerin üstüne uygulanan durum.
const importScreen = (change: Partial<ImportState> = {}, { journal = ownTrips, points = IMPORT_POINTS, name = 'kaydettiklerim.gpx' }: ImportWorld = {}) => {
  const store = createImportStore();
  store.open({ name, points, source: atlasFor(journal.journal) }, defaultSelection(points));
  store.change(change);
  return (
    <ImportProvider store={store}>
      <ImportScreen />
    </ImportProvider>
  );
};
const importOf = (change?: Partial<ImportState>, world: ImportWorld = {}) =>
  draw(importScreen(change, world), { journal: world.journal ?? ownTrips, prefs: world.prefs ?? EMPTY_PREFS });
const ADDED = ['kmja3kd01', 'kmja3kd02'].map((id, index) => ({ key: `yer:${id}`, info: { name: `Eklenen ${index}`, province: 23 }, index }));
const addedState = (patch: Partial<Journal> = {}) =>
  readyState({ ...EMPTY_JOURNAL, own: Object.fromEntries(ADDED.map(({ key, info }) => [key, info])), ...patch });
const ownsOf = (count: number) =>
  readyState({ ...EMPTY_JOURNAL, own: Object.fromEntries(Array.from({ length: count }, (_, index) => [`yer:kmja3k${1000 + index}`, { name: `Eski ${index}`, province: 6 }])) });
const lazyImport = (load: () => Promise<typeof ImportScreen>) => {
  const Lazy = lazyScreen(load, { title: () => <ImportTitle />, failed: strings.share.failed });
  return <Lazy />;
};
// Dışa aktarma ekranında son eklemenin sonucuna dönüş.
const exportAfterImport = (journal: JournalState, prefs = EMPTY_PREFS) => {
  const store = createImportStore();
  store.open({ name: 'kaydettiklerim.gpx', points: IMPORT_POINTS, source: atlasFor(journal.journal) }, new Set());
  store.change({ added: ADDED });
  return draw(
    <ImportProvider store={store}>
      <ExportScreen />
    </ImportProvider>,
    { journal, prefs },
  );
};
const EXPORT_AFTER_IMPORT: Case[] = [
  ['içe alınanlarla', exportAfterImport(addedState())],
  ['içe alınanlarla, en büyük yazı', exportAfterImport(addedState(), LARGEST)],
  ['içe alınanlarla, silinecek yer kalmadı', exportAfterImport(addedState({ closed: ADDED.map(({ key }) => key) }))],
];
const IMPORTS: Case[] = [
  ['liste', importOf()],
  ['liste, en büyük yazı', importOf(undefined, { prefs: LARGEST })],
  ['liste, uzun dosya adı', importOf(undefined, { name: `${'x'.repeat(200)}.gpx` })],
  ['mekân, hepsi seçili', importOf({ type: 'mekan', selected: new Set([0, 1, 2, 3, 4, 5]) })],
  ['tek nokta', importOf(undefined, { points: IMPORT_POINTS.slice(0, 1) })],
  ['hiçbiri eklenemez', importOf(undefined, { points: IMPORT_POINTS.slice(-1) })],
  ['önceki kopyadan açılan defter', importOf(undefined, { journal: closedState('from-previous') })],
  ['seçim yok', importOf({ selected: new Set() })],
  ['uzun liste', importOf(undefined, { points: MANY_POINTS })],
  ['yeri kalmayan seçim', importOf(undefined, { journal: ownsOf(490), points: MANY_POINTS })],
  ['dolu defter', importOf(undefined, { journal: ownsOf(500) })],
  ['sonuç', importOf({ added: ADDED }, { journal: addedState() })],
  ['sonuç, en büyük yazı', importOf({ added: ADDED }, { journal: addedState(), prefs: LARGEST })],
  ['sonuç, silinecek yer kalmadı', importOf({ added: ADDED }, { journal: addedState({ closed: ADDED.map(({ key }) => key) }) })],
  ['geri alındı', importOf({ undone: { removed: 9, kept: 0 } })],
  ['geri alındı, kalanlarla', importOf({ undone: { removed: 7, kept: 2 } })],
  ['dosyasız', draw(<ImportScreen />, { journal: ownTrips })],
  ['kaydetme kapalı', draw(<ImportScreen />, { journal: closedState('migration-blocked') })],
  ...UNREAD.map(([state, journal]): Case => [state, draw(<ImportScreen />, { journal })]),
  ['ekranın kodu yükleniyor', await openExport(lazyImport(never))],
  ['ekranın kodu yüklenemedi', await openExport(lazyImport(() => Promise.reject(new Error('yok'))))],
];
interface OwnFormWorld {
  target?: { type: 'yer'; id: string };
  journal?: JournalState;
  draft?: Partial<OwnFormValues>;
  status?: LocationState['status'];
  // Verilmezse konum isteği sonuçlanmaz.
  rejects?: 'denied' | 'off' | 'timeout';
  taps?: readonly string[];
}
async function ownForm({ target, journal = ownJournal, draft, status = 'idle', rejects, taps = [] }: OwnFormWorld = {}): Promise<Element> {
  vi.useFakeTimers();
  const store = createOwnDraftStore();
  if (draft) {
    store.edit(NEW_PLACE, EMPTY_OWN_FORM, draft);
  }
  const controller = createLocationController({
    source: {
      check: () => new Promise(() => {}),
      locate: () => (rejects ? Promise.reject(new LocationSourceError(rejects)) : new Promise(() => {})),
    },
    initialState: { ...IDLE_STATE, status },
  });
  const unmount = mount(
    <JournalProvider initialState={journal}>
      <LocationProvider controller={controller}>
        <OwnDraftProvider store={store}>
          <OwnPlaceScreen target={target} />
        </OwnDraftProvider>
      </LocationProvider>
    </JournalProvider>,
  );
  for (const label of taps) {
    const button = page.descendants().find((item) => item.nodeName === 'BUTTON' && item.textContent === label);
    if (!button) {
      throw new Error(`Düğme yok: ${label}`);
    }
    await act(async () => {
      button.dispatch('click', true, 0);
      await vi.advanceTimersByTimeAsync(400);
    });
  }
  const root = fromFake(page.body);
  unmount();
  controller.dispose();
  freezeDate();
  return root;
}
const ownScreen = (journal: JournalState, target?: { type: 'yer' | 'mekan'; id: string }) => draw(<OwnPlaceScreen target={target} />, { journal });
const { ownPlace: ownText } = strings;
const WARNED = {
  name: 'harput kalesi',
  province: 23,
  district: 'x'.repeat(40),
  note: 'x'.repeat(500),
  coordinates: '38.35000, 38.31000',
  accuracy: 1850,
};
const OWN_FORMS: Case[] = [
  ['boş', await ownForm()],
  ['dolu ve uyarılı', await ownForm({ draft: WARNED })],
  ['mekân, okunamayan koordinat', await ownForm({ draft: { type: 'mekan', name: 'Fırın', coordinates: 'https://maps.app.goo.gl/x' } })],
  ['adı eksik', await ownForm({ draft: { type: 'mekan', note: 'Not' } })],
  ['konum izni sorulmamış', await ownForm({ status: 'prompt' })],
  ['konum beklerken', await ownForm({ status: 'prompt', taps: [ownText.point.locate] })],
  ['konum izni kapalı', await ownForm({ rejects: 'denied', taps: [ownText.point.locate] })],
  ['telefonun konumu kapalı', await ownForm({ rejects: 'off', taps: [ownText.point.locate] })],
  ['konum alınamadı', await ownForm({ rejects: 'timeout', taps: [ownText.point.locate] })],
  ['vazgeçme sorusu', await ownForm({ draft: WARNED, taps: [strings.formSheet.cancel] })],
];
const OWN_EDITS: Case[] = [
  ['dolu', await ownForm({ target: TARGET })],
  ['silme onayı', await ownForm({ target: TARGET, taps: [ownText.delete] })],
  ['konumu silinen', await ownForm({ target: { type: 'yer', id: LOCATED }, journal: mixed, taps: [ownText.point.remove] })],
];
const largestForm = (target?: { type: 'yer'; id: string }) => draw(<OwnPlaceScreen target={target} />, { journal: mixed, prefs: LARGEST });
const recordScreen = <RecordScreen province={elazig} type="yer" id={PLACE} />;
const { lists: listText } = strings;
const LIST_SHEETS: Case[] = [
  ['yeni liste', openListSheet(<ListsScreen />, [listText.create])],
  ['yeni liste, ad kullanılmış', openListSheet(<ListsScreen />, [listText.create], { name: 'çocuklarla' })],
  ['düzenleme', openListSheet(<ListScreen id={LIST} />, [listText.edit])],
  ['silme onayı', openListSheet(<ListScreen id={LIST} />, [listText.edit, listText.form.delete])],
  ['seçim sayfası', openListSheet(recordScreen, [listText.editLists])],
  ['seçim sayfası, liste yok', openListSheet(recordScreen, [listText.addToList], { journal: withJournal })],
  [
    'seçim sayfası, dolu liste ve sınır',
    openListSheet(recordScreen, [listText.addToList], {
      journal: listsJournal({
        lists: { ...manyLists, lmja3k100: { name: 'Dolu', color: 'navy', items: Array.from({ length: 500 }, (_, index) => `yer:${index}`) } },
      }),
    }),
  ],
  ['kayıt sayfasından yeni liste', openListSheet(recordScreen, [listText.editLists, listText.create])],
  ['yeni liste, değişmiş ve sorulu', openListSheet(<ListsScreen />, [listText.create], { name: 'Yeni ad', back: true })],
  [
    'silme onayı, sıralaması olan liste',
    openListSheet(<ListScreen id={LIST} />, [listText.edit, listText.form.delete], { journal: listsJournal({ rankings: { [`liste:${LIST}`]: [`yer:${PLACE}`] } }) }),
  ],
];

// Geziler: örnek defterin üç gezisi; ekrandaki bütün bölümler ve adı bölünemeyen, tarihsiz bir gezi eklenince.
const LONG_TRIP = 'gmja3k2x9';
const tripsJournal = (patch: Partial<Journal> = {}, notice?: JournalNotice) => readyState({ ...SAMPLE_TRIP_JOURNAL, ...patch }, notice);
const [UNDATED_KEY] = Object.entries(SAMPLE_JOURNAL.entries).find(([, { visits = [] }]) => visits.length > 0 && visits[0].date === undefined) ?? [''];
const allTrips = tripsJournal({
  trips: { ...SAMPLE_TRIP_JOURNAL.trips, [LONG_TRIP]: { name: 'x'.repeat(60) }, gmja3k2x8: { name: 'Sivas', start: '2030-05-01', end: '2030-05-03' } },
  entries: { ...SAMPLE_JOURNAL.entries, [UNDATED_KEY]: { visits: [{ trip: LONG_TRIP }] } },
});
// Aynı günü paylaşan iki gezi: ziyaretlerden biri tarihe göre birine, öteki elle ötekine bağlıdır.
const SHARED_DAY = '2026-07-14';
const crossedTrips = readyState(
  journalWith(
    { [`yer:${PLACE}`]: [SHARED_DAY], [`lezzet:${FOOD}`]: [{ date: SHARED_DAY, trip: SAMPLE_TRIP_IDS.kapadokya }] },
    { trips: { [SAMPLE_TRIP_IDS.karadeniz]: { name: 'Karadeniz 2026', start: '2026-07-12', end: '2026-07-16' }, [SAMPLE_TRIP_IDS.kapadokya]: { name: 'x'.repeat(60), start: '2026-07-10', end: SHARED_DAY } } },
  ),
);
const manyTrips = tripsJournal({ trips: Object.fromEntries(Array.from({ length: 200 }, (_, index) => [`gmja3k${100 + index}`, { name: `Gezi ${index}` }])) });
const tripOf = (id: string, journal = allTrips) => draw(<TripScreen id={id} />, { journal });
const { trips: tripText } = strings;
// Takvim: ay verilmezse bugününki. Güne dokunulmuş hâli gerçek istemciyledir.
const calendarScreen = (month: MonthId | null = null) => {
  const store = createJournalViewStore();
  store.setTrips({ mode: 'calendar', month });
  return (
    <JournalViewProvider store={store}>
      <TripsScreen />
    </JournalViewProvider>
  );
};
const JULY_2026 = { year: 2026, month: 7 };
const tripScreen = <TripScreen id={SAMPLE_TRIP_IDS.karadeniz} />;
// Gezi sayfasının bütün parçaları: not, aralık dışı gün, dört illi gün, puan, tarihsizler ve 60'tan uzun bir gün.
const RICH_TRIP = 'gmja3k2x7';
const richTrip = readyState(
  journalWith(
    {
      ...Object.fromEntries([1, 6, 8, 23].flatMap((plate) => Object.entries(visitsOf(plate, 'yer', Array<string>(20).fill('2026-08-02'))))),
      [`yer:${PLACE}`]: [{ date: '2026-08-02', rating: 5 }, { date: '2026-08-02' }, { trip: RICH_TRIP, note: 'Çocukken '.repeat(40) }, {}],
      [`lezzet:${FOOD}`]: [{ date: '2026-08-02' }, {}, {}],
      [`mekan:${VENUE.id}`]: [{ date: '2026-08-09', trip: RICH_TRIP }],
    },
    { trips: { [RICH_TRIP]: { name: 'Uzun yol', start: '2026-08-01', end: '2026-08-05', note: 'x'.repeat(300) } } },
  ),
);
const richScreen = <TripScreen id={RICH_TRIP} />;
const LINK_SHEETS: Case[] = [
  ['bağlı ve bağlanabilir', openListSheet(richScreen, [tripText.undatedTitle], { journal: richTrip })],
  ['bağlı yok', openListSheet(tripScreen, [tripText.undatedTitle], { journal: allTrips })],
  [
    'bağlanacak kalmadı',
    openListSheet(richScreen, [tripText.undatedTitle], {
      journal: readyState(journalWith({ [`yer:${PLACE}`]: [{ trip: RICH_TRIP }] }, { trips: { [RICH_TRIP]: { name: 'Eskiden' } } })),
    }),
  ],
];
const TRIP_SHEETS: Case[] = [
  ['yeni gezi', openListSheet(<TripsScreen />, [tripText.create], { journal: allTrips })],
  ['günlerden yeni gezi, adsız', openListSheet(<TripsScreen />, ['05.09.2026, Malatya, 3 kayıt: gezi yap'], { journal: allTrips })],
  ['düzenleme', openListSheet(tripScreen, [tripText.edit], { journal: allTrips })],
  ['düzenleme, değişmiş ve sorulu', openListSheet(tripScreen, [tripText.edit], { journal: allTrips, name: 'Yeni ad', back: true })],
  [
    'yeni gezi, tarihler uygunsuz',
    openListSheet(<TripsScreen />, ['01.01.2025 – 31.12.2026, Elazığ, 1 kayıt: gezi yap'], {
      journal: readyState(journalWith({ [`yer:${PLACE}`]: Array.from({ length: 730 }, (_, index) => new Date(Date.UTC(2025, 0, 1 + index)).toISOString().slice(0, 10)) })),
      name: 'Uzun gezi',
    }),
  ],
  ['silme onayı', openListSheet(tripScreen, [tripText.edit, tripText.form.delete], { journal: allTrips })],
  ['yeni gezi, çakışan', openListSheet(<TripsScreen />, [tripText.create], { journal: crossedTrips, name: 'Yayla', dates: ['2026-07-13', '2026-07-15'] })],
  ['yeni gezi, bitiş önce', openListSheet(<TripsScreen />, [tripText.create], { journal: crossedTrips, name: 'Yayla', dates: ['2026-07-13', '2026-07-01'] })],
  ['yeni gezi, tek tarih', openListSheet(<TripsScreen />, [tripText.create], { journal: crossedTrips, name: 'Yayla', dates: ['2026-07-13', ''] })],
];

// Sıralama: örnek defterin kaleleri, biri dışında puansız; ilk on birinin sırası yazılı.
const CASTLES = Object.values(atlasByPlate)
  .flatMap(({ places }) => places.filter(({ kind }) => kind === 'kale').map(({ id }) => `yer:${id}`))
  .slice(0, 12);
const rankingJournal = (ranked: number, visited = 12, patch: Partial<Journal> = {}, notice?: JournalNotice) =>
  readyState(
    {
      ...listsJournal().journal,
      rankings: { ...(ranked > 0 && { 'yer:kale': CASTLES.slice(0, ranked) }), [`liste:${LIST}`]: [`yer:${PLACE}`] },
      entries: {
        [`lezzet:${FOOD}`]: full.entries[`lezzet:${FOOD}`],
        ...Object.fromEntries([`yer:${PLACE}`, ...CASTLES].slice(0, visited + 1).map((key, index) => [key, { visits: [index === 1 ? { rating: 5 as const, date: '2026-05-01' } : {}] }])),
      },
      ...patch,
    },
    notice,
  );
const CASTLE_RANKING = <RankingScreen kind={{ kind: 'yer', sub: 'kale' }} />;
const rankingOf = (journal: JournalState, prefs?: Prefs) => draw(CASTLE_RANKING, { journal, prefs });
const { ranking: rankingText } = strings;
// Biri atlasın, ikisi kendi eklediğin üç kale; aynı kayıtlar bir listededir. Listenin gidilmiş kayıtları tek türdendir.
const OWN_CASTLES = [`yer:${LOCATED}`, `yer:${ALONE}`];
const RANKED_LIST = 'lmja3k9z1';
const ownRanking = (ranked: number, notice?: JournalNotice) => {
  const keys = [CASTLES[0], ...OWN_CASTLES];
  const order = keys.slice(0, ranked);
  return mixedState(
    {
      own: { [OWN_CASTLES[0]]: { name: 'x'.repeat(80), province: 23, kind: 'kale' }, [OWN_CASTLES[1]]: { name: 'Köyün kalesi', province: 42, kind: 'kale' } },
      entries: Object.fromEntries(keys.map((key) => [key, { visits: [{}] }])),
      lists: { ...listsJournal().journal.lists, [RANKED_LIST]: { name: 'x'.repeat(40), color: 'mustard', items: keys } },
      ...(ranked > 0 && { rankings: { 'yer:kale': order, [`liste:${RANKED_LIST}`]: order } }),
    },
    notice,
  );
};
const listRankingOf = (journal: JournalState, prefs?: Prefs) => draw(<ListRankingScreen id={RANKED_LIST} />, { journal, prefs });
const firstCastle = getAtlas(Number(CASTLES[0].split(/[:-]/)[1]), atlasByPlate)?.places.find(({ id }) => `yer:${id}` === CASTLES[0])?.name ?? '';
const RANKING_SHEETS: Case[] = [
  ['tür ve listeler', openListSheet(<ListsScreen />, [rankingText.create], { journal: rankingJournal(0) })],
  ['sıralanacak tür yok', openListSheet(<ListsScreen />, [rankingText.create], { journal: emptyJournal })],
];

// Gezinin rotası ve Rotam'dan geziye taşıma: dolu rotalı bir gezi seçilemez.
const FULL_TRIP = 'gmja3k2x7';
const routedTrips = (notice?: JournalNotice) =>
  tripsJournal(
    {
      trips: {
        ...allTrips.journal.trips,
        [SAMPLE_TRIP_IDS.karadeniz]: { name: 'Karadeniz 2026', start: '2026-07-12', end: '2026-07-16', route: { stops: FROM_FIRST } },
        [FULL_TRIP]: { name: 'Uzun yol', route: { stops: [...stopIndex(atlasByPlate).keys()].slice(0, 30) } },
      },
      entries: { ...SAMPLE_JOURNAL.entries, [FROM_FIRST[1]]: { visits: [{ date: '2026-07-01' }] } },
    },
    notice,
  );
const tripRouteOf = (id: string, journal = routedTrips(), itineraryMap = false) => draw(<TripRouteScreen id={id} />, { journal, itineraryMap });
const { tripRoute: moveText } = strings;
const rotamScreen = (
  <PrefsProvider initialPrefs={{ ...EMPTY_PREFS, route: { stops: FROM_FIRST } }}>
    <ItineraryScreen />
  </PrefsProvider>
);
const MOVE_SHEETS: Case[] = [
  ['geziler, biri dolu', openListSheet(rotamScreen, [moveText.move], { journal: routedTrips() })],
  ['gezi yok', openListSheet(rotamScreen, [moveText.move], { journal: emptyJournal })],
  ['200 gezi', openListSheet(rotamScreen, [moveText.move], { journal: manyTrips })],
  ['yeni gezi', openListSheet(rotamScreen, [moveText.move, tripText.create], { journal: routedTrips() })],
];

// Ayarlar'ın telefondaki hâlleri: “ANA EKRAN” bölümü; press verilirse düğmesine dokunulmuş hâli.
interface HomeScreenWorld {
  status?: () => Promise<WidgetStatus>;
  journal?: JournalState;
  prefs?: Prefs;
  press?: () => Promise<void>;
}
const canAdd = async () => ({ count: 0, canPin: true });
async function phoneSettings({ status = canAdd, journal = withJournal, prefs = EMPTY_PREFS, press }: HomeScreenWorld): Promise<Element> {
  widget.api = { status, refresh: async () => {}, pin: async () => {} };
  widget.write = press ?? widget.write;
  // Yüklenirken taranan defterin dosyası hiç gelmez.
  const controller = journal.status === 'loading' ? createJournalController({ storage: { ...createJournalStorage(createMemoryAdapter()), load: never } }) : undefined;
  const unmount = mount(
    <JournalProvider controller={controller} initialState={journal}>
      <PrefsProvider initialPrefs={prefs}>
        <SettingsScreen />
      </PrefsProvider>
    </JournalProvider>,
  );
  await act(async () => {});
  if (press) {
    await act(async () => void page.descendants().find((item) => item.nodeName === 'BUTTON' && item.textContent === strings.settings.homeScreen.add)?.dispatch('click'));
  }
  const root = fromFake(page.body);
  unmount();
  widget.api = null;
  return root;
}
const HOME_SCREENS: Case[] = [
  ['telefonda, durum sorulmadı', await phoneSettings({ status: never })],
  ['telefonda, eklenebilir', await phoneSettings({})],
  ['telefonda, elle eklenir', await phoneSettings({ status: async () => NO_WIDGET })],
  ['telefonda, widget var', await phoneSettings({ status: async () => ({ count: 1, canPin: true }) })],
  ['telefonda, widget var, elle eklenir, en büyük yazı', await phoneSettings({ status: async () => ({ count: 1, canPin: false }), prefs: LARGEST })],
  ['telefonda, hazırlanıyor', await phoneSettings({ press: never })],
  ['telefonda, soru açıldı, en büyük yazı', await phoneSettings({ press: async () => {}, prefs: LARGEST })],
  ['telefonda, hazırlanamadı', await phoneSettings({ press: () => Promise.reject(new Error('yer yok')) })],
  ['telefonda, okunamayan defter', await phoneSettings({ journal: readyState(EMPTY_JOURNAL, 'load-failed') })],
  ['telefonda, okunamayan defter, elle eklenir', await phoneSettings({ status: async () => NO_WIDGET, journal: readyState(EMPTY_JOURNAL, 'load-failed') })],
  ['telefonda, defter yükleniyor', await phoneSettings({ journal: LOADING_STATE })],
];

// Eski kopyalar: dolu (okunan ve okunamayan satır), boş, yükleniyor, liste okunamadı, onaylar ve durum satırlı hâller.
async function copiesScreen(
  files: Record<string, string>,
  { override = {}, taps = [], prefs = EMPTY_PREFS }: { override?: Partial<JournalStorage>; taps?: readonly string[]; prefs?: Prefs } = {},
): Promise<Element> {
  const storage = createJournalStorage(createMemoryAdapter(files));
  const controller = createJournalController({ storage: { ...storage, ...override }, initialState: withJournal });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <PrefsProvider initialPrefs={prefs}>
        <CopiesScreen />
      </PrefsProvider>
    </JournalProvider>,
  );
  // Satırlar sırayla okunur.
  const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));
  await settle();
  // Silme onayı, çift dokunuş koruması geçince dokunulur.
  const clock = vi.spyOn(Date, 'now');
  let now = 0;
  for (const name of taps) {
    clock.mockReturnValue((now += 1000));
    const button = page.descendants().find((item) => item.nodeName === 'BUTTON' && item.textContent === name && !item.attributes.has('disabled'));
    await act(async () => void button?.dispatch('click'));
    await settle();
  }
  clock.mockRestore();
  const root = fromFake(page.body);
  unmount();
  controller.dispose();
  return root;
}
const COPY_FILES = {
  'onceki-kayit-1797240000000.json': serializeJournal(full),
  'defter.bozuk-1797230000000.json': serializeJournal(full),
  'defter.s3-1797220000000.json': '{yarım',
};
const failed = () => Promise.reject(new Error('olmadı'));
const COPY_SCREENS: Case[] = [
  ['dolu', await copiesScreen(COPY_FILES)],
  ['dolu, en büyük yazı', await copiesScreen(COPY_FILES, { prefs: LARGEST })],
  ['boş', await copiesScreen({})],
  ['yükleniyor', await copiesScreen({}, { override: { listCopies: never } })],
  ['liste okunamadı', await copiesScreen({}, { override: { listCopies: failed } })],
  ['satırlar okunuyor', await copiesScreen(COPY_FILES, { override: { readCopy: never } })],
  ['satır okunamadı', await copiesScreen(COPY_FILES, { override: { readCopy: failed } })],
  ['geri yükleme onayı', await copiesScreen(COPY_FILES, { taps: [strings.settings.restore] })],
  ['geri yüklendi', await copiesScreen(COPY_FILES, { taps: [strings.settings.restore, strings.copies.panel.confirm] })],
  ['silme onayı', await copiesScreen(COPY_FILES, { taps: [strings.copies.delete] })],
  ['silindi', await copiesScreen(COPY_FILES, { taps: [strings.copies.delete, strings.copies.delete] })],
  ['silinemedi', await copiesScreen(COPY_FILES, { override: { removeCopy: failed }, taps: [strings.copies.delete, strings.copies.delete] })],
];

// Kenara ayrılan dosyanın Defterim'deki ipucu: kopya listesi eşzamansız okunur, gerçek istemciyle çizilir.
async function setAsideJournal(prefs: Prefs): Promise<Element> {
  const controller = createJournalController({ storage: createJournalStorage(createMemoryAdapter(COPY_FILES)), initialState: emptyJournal });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <PrefsProvider initialPrefs={prefs}>
        <JournalScreen />
      </PrefsProvider>
    </JournalProvider>,
  );
  await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));
  const root = fromFake(page.body);
  unmount();
  controller.dispose();
  return root;
}
const SET_ASIDE_HINTS: Case[] = [
  ['ayrılan dosya ipucu', await setAsideJournal(EMPTY_PREFS)],
  ['ayrılan dosya ipucu, en büyük yazı', await setAsideJournal(LARGEST)],
];
const LOSS_NOTICES = ['corrupt-set-aside', 'load-failed', 'migration-blocked'] as const;

// Rota adıyla: yeni bir rota eklenip taranmazsa derleme hata verir.
const SCREENS: Record<Route['name'], Case[]> = {
  nearby: [
    ['konum bekleniyor', draw(<NearbyScreen />)],
    ...(['prompt', 'denied', 'off', 'error', 'locating'] as const).map((status): Case => [
      `konum yok (${status})`,
      draw(<NearbyScreen />, { location: { ...IDLE_STATE, status } }),
    ]),
    ['konum var', draw(<NearbyScreen />, { location: located() })],
    ['harita', draw(<NearbyScreen />, { location: located(), nearbyMap: true })],
    ['konum yenilenemedi', draw(<NearbyScreen />, { location: located({ status: 'error' }) })],
    ['süzgeçli', draw(<NearbyScreen />, { location: located({ filters: { kind: 'mekan', status: 'unvisited' } }) })],
    ['süzgeçle boş', draw(<NearbyScreen />, { journal: emptyJournal, location: located({ filters: { kind: 'all', status: 'wished' } }) })],
    ['yarıçapta kayıt yok', draw(<NearbyScreen />, { location: located({}, 0, 0) })],
    ['kendi yerinle', draw(<NearbyScreen />, { journal: mixed, location: located() })],
    ...LOSS_NOTICES.map((notice): Case => [`uyarı (${notice})`, draw(<NearbyScreen />, { journal: readyState(EMPTY_JOURNAL, notice) })]),
    [
      'uyarı, konum var, en büyük yazı',
      draw(<NearbyScreen />, { journal: readyState(EMPTY_JOURNAL, 'corrupt-set-aside'), location: located(), prefs: LARGEST }),
    ],
  ],
  provinces: [['liste', draw(<ProvincesScreen />)]],
  map: [
    ['dolu defter', draw(<MapScreen />)],
    ['boş defter', draw(<MapScreen />, { journal: emptyJournal })],
    ['yükleniyor', draw(<MapScreen />, { journal: LOADING_STATE })],
    ['il ve komşuları', draw(<MapScreen />, { mapProvince: 23 })],
    ['il ve komşuları, boş defter', draw(<MapScreen />, { journal: emptyJournal, mapProvince: 77 })],
  ],
  itinerary: [
    ...ROTAM,
    ['kendi yerin durakta', rotam(ownRoute(), { journal: mixed })],
    ['okunamayan defter', rotam(ownRoute(), { journal: readyState(EMPTY_JOURNAL, 'load-failed') })],
    ['okunamayan defter, harita', rotam(FROM_FIRST, { journal: readyState(EMPTY_JOURNAL, 'load-failed'), itineraryMap: true })],
    ['okunamayan defter, bilinen durak yok', rotam([`yer:${LOCATED}`], { journal: readyState(EMPTY_JOURNAL, 'load-failed') })],
  ],
  corridor: [
    ['seçimsiz', draw(<CorridorScreen />)],
    ['sonuçlu', draw(<CorridorScreen />, { corridor: CORRIDOR })],
    ['süzgeçle sonuçsuz', draw(<CorridorScreen />, { journal: emptyJournal, corridor: { ...CORRIDOR, filters: { kind: 'all', status: 'wished' } } })],
    ['harita', draw(<CorridorScreen />, { corridor: { ...CORRIDOR, view: 'map' } })],
    ['kendi yerinle', draw(<CorridorScreen />, { journal: mixed, corridor: CORRIDOR })],
  ],
  journal: [
    ['Gittiklerim', draw(<JournalScreen />)],
    ['İstediklerim', draw(<JournalScreen />, { view: 'wished' })],
    ['yalnızca tarihsiz ziyaretler', draw(<JournalScreen />, { journal: undatedJournal })],
    ['boş defter', draw(<JournalScreen />, { journal: emptyJournal })],
    ['boş istek listesi', draw(<JournalScreen />, { journal: emptyJournal, view: 'wished' })],
    ['yükleniyor', draw(<JournalScreen />, { journal: LOADING_STATE })],
    ['okunamayan defter', draw(<JournalScreen />, { journal: readyState(EMPTY_JOURNAL, 'load-failed') })],
    ['ayrılan dosya uyarısı', draw(<JournalScreen />, { journal: readyState(EMPTY_JOURNAL, 'corrupt-set-aside') })],
    ...SET_ASIDE_HINTS,
    [
      'gecikmiş yedek',
      draw(<JournalScreen />, { prefs: { schemaVersion: 1, backup: { on: '2026-01-01', fingerprint: '1a2b3c4d' } } }),
    ],
    [
      'hiç yedek yok, 10 kayıt',
      draw(<JournalScreen />, {
        prefs: EMPTY_PREFS,
        journal: readyState(journalWith(visitsOf(34, 'yer', Array<string>(10).fill('2026-01-01')))),
      }),
    ],
    ['kaydetme hatası', draw(<JournalScreen />, { journal: { ...withJournal, saveState: 'error' } })],
    [
      'geri al çubuğu',
      draw(<JournalScreen />, { journal: { ...withJournal, undoable: { journal: EMPTY_JOURNAL, label: 'wish-added', at: Date.now() } } }),
    ],
    ['bugün geçmişte', draw(sampleScreen, { journal: sampleJournal })],
    [
      'bugün geçmişte, en büyük yazı',
      draw(sampleScreen, { journal: sampleJournal, prefs: LARGEST }),
    ],
    ['bugün geçmişte, fazlası', draw(sampleScreen, { journal: pastDays })],
    ['kendi yerinle', draw(<JournalScreen />, { journal: mixed })],
    ['kendi yerinle, İstediklerim', draw(<JournalScreen />, { journal: mixed, view: 'wished' })],
    ['kapandı notlarıyla', draw(<JournalScreen />, { journal: closedMarks })],
    ['kapandı notlarıyla, İstediklerim', draw(<JournalScreen />, { journal: closedMarks, view: 'wished' })],
    ['gezili ve listeli', draw(sampleScreen, { journal: collected() })],
    ['gezili ve listeli, büyük yazı', draw(sampleScreen, { journal: collected(), prefs: LARGE })],
    ['gezili ve listeli, en büyük yazı', draw(sampleScreen, { journal: collected(), prefs: LARGEST })],
    ['kaydetme kapalı', draw(sampleScreen, { journal: collected('migration-blocked') })],
  ],
  passport: [
    ['dolu', draw(<PassportScreen />, { journal: sampleJournal })],
    [
      'en büyük yazı',
      draw(<PassportScreen />, { journal: sampleJournal, prefs: LARGEST }),
    ],
    ['yalnızca tarihsiz ziyaretler', draw(<PassportScreen />, { journal: undatedJournal })],
    ['boş defter', draw(<PassportScreen />, { journal: emptyJournal })],
    ...UNREAD.map(([state, journal]): Case => [state, draw(<PassportScreen />, { journal })]),
    ['eşik sayfası', openSheet(<PassportScreen />, sampleJournal)],
  ],
  passportProvince: [
    ['damgalı', passportOf(27)],
    ['tarihsiz damgalı', passportOf(23)],
    ['yalnızca tarihsiz ziyaretler', passportOf(23, undatedJournal)],
    ['başlanmış', passportOf(6)],
    ['kaydı olmayan', passportOf(42)],
    ['yalnızca kendi yerin', passportOf(42, mixed)],
    ['kapandı notuyla', passportOf(23, closedMarks)],
    ...UNREAD.map(([state, journal]): Case => [state, passportOf(27, journal)]),
  ],
  stats: [
    ['dolu', draw(<StatsScreen />, { journal: sampleJournal })],
    ['yalnızca tarihsiz ziyaretler', draw(<StatsScreen />, { journal: undatedJournal })],
    ['boş defter', draw(<StatsScreen />, { journal: emptyJournal })],
    ...UNREAD.map(([state, journal]): Case => [state, draw(<StatsScreen />, { journal })]),
  ],
  year: [
    ['bu yıl, hedefli', yearOf(2026, yearJournal)],
    ['bu yıl, hedefsiz', yearOf(2026)],
    ['bu yıl, en büyük yazı', draw(yearScreen(2026), { journal: yearJournal, prefs: LARGEST })],
    ['bu yıl, yalnızca tarihsiz ziyaretler', yearOf(2026, undatedJournal)],
    ['bu yıl, boş', yearOf(2026, emptyJournal)],
    ['geçmiş yıl', yearOf(2025)],
    ['gelecek yıl', yearOf(2027, yearJournal)],
    ['kendi yerinle', yearOf(2026, mixed)],
    ['kapandı notlarıyla', yearOf(2026, closedMarks)],
    ...UNREAD.map(([state, journal]): Case => [state, yearOf(2026, journal)]),
    ['hedef sayfası', openSheet(yearScreen(2026), yearJournal)],
    ['hedef sayfası, hedefsiz', openSheet(yearScreen(2026), emptyJournal)],
  ],
  bookYear: [
    ['dolu', bookOf(YEAR_BOOK, sampleJournal)],
    ['dolu, en büyük yazı', draw(bookScreen(YEAR_BOOK), { journal: sampleJournal, prefs: LARGEST })],
    ['gezili ve notlu', bookOf(YEAR_BOOK, markedBook)],
    ['gezili ve notlu, en büyük yazı', draw(bookScreen(YEAR_BOOK), { journal: markedBook, prefs: LARGEST })],
    ['anahtarların öteki durumu', switchedBook(YEAR_BOOK)],
    ['bu yıl, boş', bookOf(YEAR_BOOK, emptyJournal)],
    ['geçmiş yıl, boş', bookOf({ name: 'bookYear', year: 1999 })],
    ['kendi yerinle', bookOf(YEAR_BOOK, mixed)],
    ['önceki kopyadan açılan defter', bookOf(YEAR_BOOK, readyState(SAMPLE_JOURNAL, 'from-previous'))],
    ['kaydetme kapalı', bookOf(YEAR_BOOK, readyState(SAMPLE_JOURNAL, 'migration-blocked'))],
    ...UNREAD.map(([state, journal]): Case => [state, bookOf(YEAR_BOOK, journal)]),
    ...BOOK_ACTIONS,
  ],
  bookTrip: [
    ['dolu', bookOf(TRIP_BOOK)],
    ['notlu', bookOf(MARKED_TRIP, markedBook)],
    ['notlu, en büyük yazı', draw(bookScreen(MARKED_TRIP), { journal: markedBook, prefs: LARGEST })],
    ['anahtarların öteki durumu', switchedBook(MARKED_TRIP)],
    ['yalnızca kendi yerin, notlu', tripBookOf('g1')],
    ['yalnızca kendi yerin, anahtarsız', tripBookOf('g2')],
    ['aralığın dışından gün', tripBookOf('g3')],
    ['aralığın dışından gün, en büyük yazı', tripBookOf('g3', LARGEST)],
    ['uzun adlı, tarihsiz, en büyük yazı', draw(bookScreen({ name: 'bookTrip', id: LONG_TRIP }), { journal: allTrips, prefs: LARGEST })],
    ['kayıtsız', bookOf({ name: 'bookTrip', id: SAMPLE_TRIP_IDS.nemrut })],
    ['bulunamadı', bookOf({ name: 'bookTrip', id: 'gyoktur00' })],
    ['önceki kopyadan açılan defter', bookOf(TRIP_BOOK, readyState(SAMPLE_TRIP_JOURNAL, 'from-previous'))],
    ['kaydetme kapalı', bookOf(TRIP_BOOK, readyState(SAMPLE_TRIP_JOURNAL, 'migration-blocked'))],
    ...UNREAD.map(([state, journal]): Case => [state, bookOf(TRIP_BOOK, journal)]),
    ['ekranın kodu yükleniyor', await loadingBook(never, TRIP_BOOK)],
    ['ekranın kodu yüklenemedi', await loadingBook(() => Promise.reject(new Error('yok')), TRIP_BOOK)],
  ],
  cardMap: [
    ...CARDS,
    ['hazırlanıyor', cardOf({ name: 'cardMap' })],
    ['hazırlanıyor, en büyük yazı', draw(cardScreen({ name: 'cardMap' }), { journal: sampleJournal, prefs: LARGEST })],
    ['boş', cardOf({ name: 'cardMap' }, emptyJournal)],
    ...UNREAD.map(([state, journal]): Case => [state, cardOf({ name: 'cardMap' }, journal)]),
  ],
  cardYear: [
    ...YEAR_CARDS,
    ['hazırlanıyor, en büyük yazı', draw(cardScreen({ name: 'cardYear', year: 2025 }), { journal: sampleJournal, prefs: LARGEST })],
    ['bu yıl, boş', cardOf({ name: 'cardYear', year: 2026 }, undatedJournal)],
    ['geçmiş yıl, boş', cardOf({ name: 'cardYear', year: 1999 })],
    ['kendi yerinle', cardOf({ name: 'cardYear', year: 2026 }, mixed)],
    ...UNREAD.map(([state, journal]): Case => [state, cardOf(YEAR_CARD, journal)]),
  ],
  cardTrip: [
    ...TRIP_CARDS,
    ['uzun adlı, en büyük yazı', draw(cardScreen({ name: 'cardTrip', id: LONG_TRIP }), { journal: allTrips, prefs: LARGEST })],
    ['kayıtsız', cardOf({ name: 'cardTrip', id: SAMPLE_TRIP_IDS.nemrut })],
    ['bulunamadı', cardOf({ name: 'cardTrip', id: 'gyoktur00' })],
    ...UNREAD.map(([state, journal]): Case => [state, cardOf(TRIP_CARD, journal)]),
  ],
  trips: [
    ['dolu', draw(<TripsScreen />, { journal: allTrips })],
    ['en büyük yazı', draw(<TripsScreen />, { journal: allTrips, prefs: LARGEST })],
    ['boş', draw(<TripsScreen />, { journal: emptyJournal })],
    ['yalnızca tarihsiz ziyaretler', draw(<TripsScreen />, { journal: undatedJournal })],
    ['200 gezi', draw(<TripsScreen />, { journal: manyTrips })],
    ['kaydetme kapalı', draw(<TripsScreen />, { journal: tripsJournal({}, 'migration-blocked') })],
    ['takvim, boş ay', draw(calendarScreen(), { journal: emptyJournal })],
    ['takvim, dolu ay', draw(calendarScreen(JULY_2026), { journal: allTrips })],
    ['takvim, en büyük yazı', draw(calendarScreen(JULY_2026), { journal: allTrips, prefs: LARGEST })],
    ['takvim, kendi yerinle ve kapandı notuyla', openListSheet(calendarScreen({ year: 2026, month: 10 }), ['6 Ekim 2026, 2 kayıt, Ekim'], { journal: closedMarks })],
    ['takvim, ilk ay', draw(calendarScreen({ year: 1900, month: 1 }), { journal: allTrips })],
    ['takvim, seçili gün', openListSheet(calendarScreen(JULY_2026), ['14 Temmuz 2026, 8 kayıt, Karadeniz 2026'], { journal: allTrips })],
    ['takvim, seçili boş gün', openListSheet(calendarScreen(JULY_2026), ['15 Temmuz 2026, kayıt yok, Karadeniz 2026'], { journal: allTrips })],
    [
      'takvim, iki gezinin ortak günü',
      openListSheet(calendarScreen(JULY_2026), [`14 Temmuz 2026, 2 kayıt, ${'x'.repeat(60)}, Karadeniz 2026`], { journal: crossedTrips }),
    ],
    ['takvim, kaydetme kapalı', draw(calendarScreen(JULY_2026), { journal: tripsJournal({}, 'migration-blocked') })],
    ...UNREAD.map(([state, journal]): Case => [state, draw(<TripsScreen />, { journal })]),
    ...UNREAD.map(([state, journal]): Case => [`takvim, ${state}`, draw(calendarScreen(JULY_2026), { journal })]),
  ],
  trip: [
    ['tarihli', tripOf(SAMPLE_TRIP_IDS.karadeniz)],
    ['tarihsiz, uzun adlı', tripOf(LONG_TRIP)],
    ['bütün parçaları', tripOf(RICH_TRIP, richTrip)],
    ['en büyük yazı', draw(richScreen, { journal: richTrip, prefs: LARGEST })],
    ['kayıtsız', tripOf('gmja3k2x8')],
    ['kendi yerinle ve kapandı notlarıyla', tripOf(CLOSED_TRIP, closedMarks)],
    ['rotalı', tripOf(SAMPLE_TRIP_IDS.nemrut)],
    ['bulunamadı', tripOf('gyoktur00')],
    ['kaydetme kapalı', tripOf(SAMPLE_TRIP_IDS.karadeniz, tripsJournal({}, 'migration-blocked'))],
    ...UNREAD.map(([state, journal]): Case => [state, tripOf(SAMPLE_TRIP_IDS.karadeniz, journal)]),
  ],
  tripRoute: [
    ['altı durak, biri gidilmiş', tripRouteOf(SAMPLE_TRIP_IDS.karadeniz)],
    ['harita', tripRouteOf(SAMPLE_TRIP_IDS.karadeniz, routedTrips(), true)],
    ['30 durak', tripRouteOf(FULL_TRIP)],
    ['en büyük yazı', draw(<TripRouteScreen id={SAMPLE_TRIP_IDS.karadeniz} />, { journal: routedTrips(), prefs: LARGEST })],
    ['boş, uzun adlı', tripRouteOf(LONG_TRIP)],
    ['kendi yerin durakta', tripRouteOf(CLOSED_TRIP, ownTrips)],
    ['bulunamadı', tripRouteOf('gyoktur00')],
    ['kaydetme kapalı', tripRouteOf(SAMPLE_TRIP_IDS.karadeniz, routedTrips('migration-blocked'))],
    ...UNREAD.map(([state, journal]): Case => [state, tripRouteOf(SAMPLE_TRIP_IDS.karadeniz, journal)]),
  ],
  lists: [
    ['dolu', draw(<ListsScreen />, { journal: listsJournal() })],
    ['en büyük yazı', draw(<ListsScreen />, { journal: listsJournal(), prefs: LARGEST })],
    ['kendi listen yok', draw(<ListsScreen />, { journal: emptyJournal })],
    ['sıralamalarla', draw(<ListsScreen />, { journal: rankingJournal(4) })],
    ['50 liste', draw(<ListsScreen />, { journal: listsJournal({ lists: manyLists }) })],
    ['kaydetme kapalı', draw(<ListsScreen />, { journal: listsJournal({}, 'migration-blocked') })],
    ...UNREAD.map(([state, journal]): Case => [state, draw(<ListsScreen />, { journal })]),
  ],
  list: [
    ['dolu', listOf(LIST)],
    ['uzun adlı, tek türlü', listOf('lmja3k9z1')],
    ['en büyük yazı', draw(<ListScreen id={LIST} />, { journal: listsJournal(), prefs: LARGEST })],
    ['tür seçili', openListSheet(<ListScreen id={LIST} />, [strings.sections.lezzetler])],
    ['boş', listOf(EMPTY_LIST)],
    ['Tekrar giderim', listOf('tekrar')],
    ['boş Tekrar giderim', listOf('tekrar', emptyJournal)],
    ['bulunamadı', listOf('lyoktur00')],
    ['Kendi yerlerin', listOf('kendi-yerlerin', mixed)],
    ['Kendi yerlerin, kapandı notlarıyla', listOf('kendi-yerlerin', closedMarks)],
    ['boş Kendi yerlerin', listOf('kendi-yerlerin', emptyJournal)],
    ['Kendi yerlerin, kaydetme kapalı', listOf('kendi-yerlerin', mixedState({}, 'migration-blocked'))],
    ...UNREAD.map(([state, journal]): Case => [`Kendi yerlerin, ${state}`, listOf('kendi-yerlerin', journal)]),
    ['kaydetme kapalı', listOf(LIST, listsJournal({}, 'migration-blocked'))],
    ...UNREAD.map(([state, journal]): Case => [state, listOf(LIST, journal)]),
    ...UNREAD.map(([state, journal]): Case => [`Tekrar giderim, ${state}`, listOf('tekrar', journal)]),
  ],
  ownNew: [
    ...OWN_FORMS,
    ['en büyük yazı', largestForm()],
    ['sınır', ownScreen(readyState({ ...EMPTY_JOURNAL, own: Object.fromEntries(Array.from({ length: 500 }, (_, index) => [`yer:kmja3k${100 + index}`, { name: 'Yer', province: 1 }])) }))],
    ['kaydetme kapalı', ownScreen(readyState(full, 'migration-blocked'))],
    ...UNREAD.map(([state, journal]): Case => [state, ownScreen(journal)]),
  ],
  ownEdit: [
    ...OWN_EDITS,
    ['konumlu, en büyük yazı', largestForm({ type: 'yer', id: LOCATED })],
    ['bulunamadı', ownScreen(ownJournal, { type: 'mekan', id: OWN_ID })],
    ...UNREAD.map(([state, journal]): Case => [state, ownScreen(journal, TARGET)]),
  ],
  ranking: [
    ['soru', rankingOf(rankingJournal(0))],
    ['soru, en büyük yazı', rankingOf(rankingJournal(0), LARGEST)],
    ['yarım', rankingOf(rankingJournal(11))],
    ['yarım, en büyük yazı', rankingOf(rankingJournal(11), LARGEST)],
    ['bütün sıra', openListSheet(CASTLE_RANKING, [rankingText.showAll], { journal: rankingJournal(11) })],
    ['yeri yeniden sorulan', openListSheet(CASTLE_RANKING, [rankingText.askAgainSpoken(firstCastle)], { journal: rankingJournal(4, 4) })],
    ['kendi yerinle, soru', rankingOf(ownRanking(0))],
    ['kendi yerinle, sonuç', rankingOf(ownRanking(3))],
    ['tamam', rankingOf(rankingJournal(0, 4, { rankings: { 'yer:kale': [...CASTLES.slice(0, 4), `yer:${PLACE}`] } }))],
    ['silme onayı', openListSheet(CASTLE_RANKING, [rankingText.delete], { journal: rankingJournal(4, 4) })],
    ['tek aday', rankingOf(rankingJournal(0, 0))],
    ['boş', rankingOf(emptyJournal)],
    ['kaydetme kapalı', rankingOf(rankingJournal(3, 4, {}, 'migration-blocked'))],
    ...UNREAD.map(([state, journal]): Case => [state, rankingOf(journal)]),
  ],
  listRanking: [
    ['karışık, sırası var', draw(<ListRankingScreen id={LIST} />, { journal: rankingJournal(0) })],
    ['soru', listRankingOf(ownRanking(0))],
    ['yarım, en büyük yazı', listRankingOf(ownRanking(2), LARGEST)],
    ['silme onayı', openListSheet(<ListRankingScreen id={RANKED_LIST} />, [rankingText.delete], { journal: ownRanking(3) })],
    ['tek aday', listRankingOf(rankingJournal(0))],
    ['kaydetme kapalı', listRankingOf(ownRanking(2, 'migration-blocked'))],
    ['bulunamadı', draw(<ListRankingScreen id="lyoktur00" />, { journal: listsJournal() })],
    ...UNREAD.map(([state, journal]): Case => [state, draw(<ListRankingScreen id={LIST} />, { journal })]),
  ],
  quiz: [
    ['giriş, gidilen il az', quizScreen(null, { journal: emptyJournal })],
    ['giriş, en iyi sonuçla', quizScreen(null, { journal: sampleJournal, prefs: { ...EMPTY_PREFS, quizBest: 8 } })],
    ...QUIZ_KINDS.flatMap(({ kind, game }): Case[] => [
      [`soru, ${kind}`, quizScreen(game)],
      [`yanıt, ${kind}, yanlış`, quizScreen(answeredQuiz(game, false))],
      [`yanıt, ${kind}, doğru`, quizScreen(answeredQuiz(game, true))],
    ]),
    ['bitiş', quizScreen(finishedGame(7), { prefs: { ...EMPTY_PREFS, quizBest: 8 } })],
    ['giriş, Gittiğim iller seçili', quizScreen(null, { journal: sampleJournal }, 'visited')],
    ['giriş, en büyük yazı', quizScreen(null, { journal: emptyJournal, prefs: { ...LARGEST, quizBest: 10 } })],
    ['giriş, kaydetme kapalı', quizScreen(null, { journal: collected('migration-blocked') })],
    ...QUIZ_KINDS.flatMap(({ kind, game }): Case[] => [
      [`en büyük yazı, soru, ${kind}`, quizScreen(game, { prefs: LARGEST })],
      [`en büyük yazı, yanıt, ${kind}`, quizScreen(answeredQuiz(game, false), { prefs: LARGEST })],
    ]),
    ['son sorunun yanıtı', quizScreen(answeredQuiz(lastQuestion, true))],
    ['bitiş, yeni en iyi', quizScreen(finishedGame(10, 7), { journal: sampleJournal, prefs: { ...EMPTY_PREFS, quizBest: 10 } })],
    ['bitiş, sıfır doğru, en büyük yazı', quizScreen(finishedGame(0), { prefs: { ...LARGEST, quizBest: 0 } })],
    ...UNREAD.map(([state, journal]): Case => [state, quizScreen(null, { journal })]),
  ],
  search: [
    ['yönlendirme', draw(<SearchScreen />)],
    ['il ve kayıt sonuçları', draw(<SearchScreen />, { search: { query: 'elazığ' } })],
    ['süzgeçli', draw(<SearchScreen />, { search: { filters: { province: 23, kind: 'mekan' } } })],
    ['sonuç yok', draw(<SearchScreen />, { search: { query: 'qqqq' } })],
    ['sonuç yok, uzun sorgu ve en büyük yazı', draw(<SearchScreen />, { journal: mixed, prefs: LARGEST, search: { query: 'q'.repeat(120) } })],
    ['sonuç yok, kaydetme kapalı', draw(<SearchScreen />, { journal: readyState(full, 'migration-blocked'), search: { query: 'qqqq' } })],
    ['sonuç yok, okunamayan defter', draw(<SearchScreen />, { journal: readyState(EMPTY_JOURNAL, 'load-failed'), search: { query: 'qqqq' } })],
    ['süzgeçle sonuç yok', draw(<SearchScreen />, { search: { query: 'qqqq', filters: { kind: 'yer' } } })],
    [
      'yazmadan önce, son aramalarla',
      draw(<SearchScreen />, { prefs: { ...EMPTY_PREFS, recentSearches: ['bal', 'harput kalesi', 'x'.repeat(60)] } }),
    ],
    [
      'seçili süzgeçler',
      draw(<SearchScreen />, {
        search: {
          filters: { province: 23, district: 'Merkez', kind: 'yer', placeKind: 'kale', status: 'marked', thisMonth: true, free: true },
        },
      }),
    ],
    ['liste seçili, adı bölünemiyor', draw(<SearchScreen />, { journal: listsJournal(), search: { filters: { list: 'lmja3k9z1' } } })],
    [
      'il ve aynı adlı liste seçili',
      draw(<SearchScreen />, {
        journal: listsJournal({ lists: { [LIST]: { name: 'Elazığ', color: 'teal', items: [`yer:${PLACE}`] } } }),
        search: { filters: { province: 23, list: LIST } },
      }),
    ],
    ['sonuç grupları', draw(<SearchScreen />, { search: { query: 'palu', filters: { province: 23 } } })],
    ['metninde geçenler', draw(<SearchScreen />, { search: { query: 'köfte', filters: { province: 23 } } })],
    ['kapandı notu sonuçta', draw(<SearchScreen />, { journal: closedMarks, search: { query: 'harput' } })],
    ['kendi yerin sonuçta', draw(<SearchScreen />, { journal: mixed, location: located(), search: { query: 'fırın', sort: 'distance' } })],
    ['daha göster', draw(<SearchScreen />, { location: located(), search: { sort: 'distance', filters: { kind: 'yer' } } })],
  ],
  settings: [
    ['ayarlar okunmadı', draw(<SettingsScreen />, { journal: LOADING_STATE })],
    ['ayarlar okundu', draw(<SettingsScreen />, { prefs: EMPTY_PREFS })],
    [
      'koyu, en büyük, yüksek kontrast',
      draw(<SettingsScreen />, {
        prefs: { schemaVersion: 1, appearance: { theme: 'dark', textSize: 'largest', contrast: 'high', motion: 'normal' }, introSeen: true },
      }),
    ],
    ['hareket azaltılmış', draw(<SettingsScreen />, { prefs: { schemaVersion: 1, appearance: { ...DEFAULT_APPEARANCE, motion: 'reduced' } } })],
    ...HOME_SCREENS,
  ],
  export: [
    ['dolu', exportOf()],
    ['dolu, en büyük yazı', exportOf(undefined, { prefs: { ...LARGEST, route: EXPORT_PREFS.route } })],
    ['rota kümesi', exportOf('rotam')],
    ['rota kümesi, kapandı notlarıyla', exportOf('rotam', { journal: closedMarks })],
    ['girecek nokta yok', exportOf('liste-kendi-yerlerin')],
    ['yalnızca istek', exportOf(undefined, { journal: readyState({ ...EMPTY_JOURNAL, entries: { [`yer:${PLACE}`]: { wish: '2026-10-07' } } }), prefs: EMPTY_PREFS })],
    ['boş', exportOf(undefined, { journal: emptyJournal, prefs: EMPTY_PREFS })],
    ['önceki kopyadan açılan defter', exportOf(undefined, { journal: closedState('from-previous') })],
    ['kaydetme kapalı', exportOf(undefined, { journal: closedState('migration-blocked') })],
    ...UNREAD.map(([state, journal]): Case => [state, exportOf(undefined, { journal })]),
    ...EXPORT_ACTIONS,
    ...EXPORT_AFTER_IMPORT,
  ],
  import: IMPORTS,
  copies: COPY_SCREENS,
  sources: [['liste', draw(<SourcesScreen />)]],
  whatsnew: [['liste', draw(<WhatsNewScreen />)]],
  help: [
    ['kılavuz', draw(<HelpScreen />)],
    ['içindekiler açık', openContents()],
  ],
  faq: [['sorular', draw(<FaqScreen />)]],
  province: [
    ...SECTIONS.map((section): Case => [`Elazığ ${section}`, draw(<ProvinceScreen province={elazig} section={section} />)]),
    ['Elazığ, konum var', draw(<ProvinceScreen province={elazig} section="mekanlar" />, { location: located() })],
    ['Elazığ, ilçeye göre', draw(<ProvinceScreen province={elazig} section="gezilecek" />, { province: { sort: 'byDistrict' } })],
    [
      'Elazığ, ilçe seçili ve önerilen önce',
      draw(<ProvinceScreen province={elazig} section="gezilecek" />, { province: { sort: 'byPriority', district: 'Merkez' } }),
    ],
    ['Elazığ lezzetler, türe göre', draw(<ProvinceScreen province={elazig} section="lezzetler" />, { province: { sort: 'byKind' } })],
    ['Adana, boş defter', draw(<ProvinceScreen province={adana} section="lezzetler" />, { journal: emptyJournal })],
    ...STAMP_LINES.map(([state, plate]): Case => [
      `damga satırı, ${state}`,
      draw(<ProvinceScreen province={provinces[plate - 1]} section="gezilecek" />, { journal: sampleJournal }),
    ]),
    ['damga satırı, yalnızca tarihsiz ziyaretler', draw(<ProvinceScreen province={elazig} section="mekanlar" />, { journal: undatedJournal })],
    ...PROVINCE_MAPS.map(([state, root]): Case => [`harita, ${state}`, root]),
    ['kendi yerinle', draw(<ProvinceScreen province={elazig} section="gezilecek" />, { journal: mixed, location: located() })],
    ['kendi yerinle, ilçeye göre', draw(<ProvinceScreen province={elazig} section="mekanlar" />, { journal: mixed })],
    ['yalnızca kendi yerine gidilmiş il', draw(<ProvinceScreen province={konya} section="gezilecek" />, { journal: mixed })],
  ],
  record: [
    ['yer, gidilmiş', record('yer', PLACE, { location: located() })],
    ['yer, tarihsiz ziyaretli', record('yer', PLACE, { journal: undatedJournal })],
    ['mekân, tarihsiz ziyaretli', record('mekan', VENUE.id, { journal: undatedJournal })],
    ['yer, işaretsiz', record('yer', PLACE, { journal: emptyJournal })],
    ['yer, istekte', record('yer', '23-hazar-golu')],
    ['lezzet, mekânlı', record('lezzet', FOOD)],
    ['lezzet, tescilli', record('lezzet', '23-elazig-geven-bali')],
    ['mekân, yeme içme', record('mekan', VENUE.id)],
    ['mekân, satış', record('mekan', SHOP)],
    ['kendi yerin', record('yer', OWN_ID, { journal: ownJournal })],
    ['kendi yerin, konumlu', record('yer', LOCATED, { journal: mixed, location: located() })],
    ['kendi yerin, konumlu, en büyük yazı', record('yer', LOCATED, { journal: mixed, location: located(), prefs: LARGEST })],
    ['kapandı denmiş, konumsuz kendi mekânın', record('mekan', UNLOCATED, { journal: closedMarks })],
    ['kendi yerin, konumsuz mekân', record('mekan', UNLOCATED, { journal: mixed, location: located() })],
    ['kendi yerin, kaydetme kapalı', record('yer', LOCATED, { journal: mixedState({}, 'migration-blocked') })],
    ['kendi yerin, yükleniyor', record('yer', OWN_ID, { journal: LOADING_STATE })],
    ['listeleriyle', record('yer', PLACE, { journal: listsJournal() })],
    ['kapandı denmiş', record('yer', PLACE, { journal: closedMarks, location: located() })],
    ['kapandı denmiş, en büyük yazı', record('mekan', VENUE.id, { journal: closedMarks, prefs: LARGEST })],
    ['kapandı denmiş, kaydetme kapalı', record('yer', PLACE, { journal: closedState('migration-blocked') })],
    ['kapandı denmiş kendi yerin', record('yer', LOCATED, { journal: closedMarks })],
    ['kapandı notu dolu', record('yer', PLACE, { journal: closedState(undefined, { closed: Array.from({ length: 500 }, (_, index) => `yer:x${index}`) }) })],
    ['lezzet, mekânları kapanmış', record('lezzet', FOOD, { journal: closedState(undefined, { closed: venuesForFood(atlas, FOOD).map(({ id }) => `mekan:${id}`) }) })],
    ['listeleriyle, kaydetme kapalı', record('yer', PLACE, { journal: listsJournal({}, 'migration-blocked') })],
    ['bulunamadı', record('yer', 'yok')],
  ],
};

const formOf = (type: RecordType, id: string, isNew: boolean, markVenue = false): SheetTarget => ({
  type,
  id,
  form: { index: 0, isNew, markVenue },
});

// Ziyaretin tarihi iki gezinin birine düşer; üçüncü gezi elle seçilebilir.
const tripForm = (visit: Visit, trips: Journal['trips'] = { ...SAMPLE_TRIP_JOURNAL.trips, [LONG_TRIP]: { name: 'x'.repeat(60) } }) =>
  draw(<JournalScreen />, { journal: readyState(journalWith({ [`yer:${PLACE}`]: [visit] }, { trips })), sheet: formOf('yer', PLACE, false) });

// İşaret sayfası açıldığı ekranla birlikte çizilir.
const SHEETS: Case[] = [
  ['işaretsiz kayıt', draw(<JournalScreen />, { journal: emptyJournal, sheet: { type: 'yer', id: PLACE } })],
  ['istekteki kayıt', draw(<JournalScreen />, { sheet: { type: 'yer', id: '23-hazar-golu' } })],
  ['gidilmiş kayıt', draw(<JournalScreen />, { sheet: { type: 'yer', id: PLACE } })],
  ['yeni ziyaret formu', draw(<JournalScreen />, { sheet: formOf('yer', PLACE, true) })],
  ['tarihsiz kayıt', draw(<JournalScreen />, { journal: undatedJournal, sheet: { type: 'yer', id: PLACE } })],
  ['kendi yerin', draw(<JournalScreen />, { journal: mixed, sheet: { type: 'yer', id: LOCATED } })],
  ['kendi yerin, form', draw(<JournalScreen />, { journal: mixed, sheet: { type: 'mekan', id: UNLOCATED, form: { index: 0, isNew: true } } })],
  ['tarihsiz ziyaretin formu', draw(<JournalScreen />, { journal: undatedJournal, sheet: formOf('yer', PLACE, false) })],
  [
    'lezzet formu, mekân kutusuyla',
    draw(<JournalScreen />, {
      journal: readyState({ schemaVersion: 4, entries: { [`lezzet:${FOOD}`]: full.entries[`lezzet:${FOOD}`] } }),
      sheet: formOf('lezzet', FOOD, false, true),
    }),
  ],
  ['GEZİ alanı, tarihe göre', tripForm({ date: '2026-07-14' })],
  ['GEZİ alanı, elle', tripForm({ trip: LONG_TRIP })],
  ['GEZİ alanı, Hiçbiri', tripForm({ date: '2026-07-14', trip: 'none' })],
];

// Kutlama açıldığı ekranla birlikte çizilir; adı en uzun il.
const celebration = (date: string | undefined) =>
  draw(
    <>
      <JournalScreen />
      <CelebrationSheet
        celebration={{ plate: 46, date, places: 5, foods: 3, stamps: 81 }}
        now={() => 0}
        onClosing={() => {}}
        onClosed={() => {}}
      />
    </>,
  );
const CELEBRATIONS: Case[] = [
  ['tarihli damga', celebration('2026-12-22')],
  ['tarihsiz damga', celebration(undefined)],
];

// Süzgeçler sayfası: gerçek istemciyle, Ara'daki düğmesinden açılır (gerçek verinin kapsamı).
function openFilterSheet(filters: Partial<AtlasFilters>, journal = emptyJournal): Element {
  const unmount = mount(
    <JournalProvider initialState={journal}>
      <SearchProvider store={createSearchStore({ filters: { ...DEFAULT_ATLAS_FILTERS, ...filters } })}>
        <SearchScreen />
      </SearchProvider>
    </JournalProvider>,
  );
  const opener = page.descendants().find((node) => node.attributes.get('aria-haspopup') === 'dialog');
  act(() => void opener?.dispatch('click'));
  const root = fromFake(page.body);
  unmount();
  return root;
}

// Bugünkü veride karşılığı olmayan çipler de görünür: örnek kapsam, sayfanın kendisi Ara'nın üstünde çizilir.
const REAL_SCOPE = filterScope(23, 7, atlasByPlate);
const SAMPLE_COUNTS = { thisMonth: 1, free: 1, museumCard: 1, kids: 1, accessible: 1 };
const WIDE_SCOPE: FilterScope = {
  ...REAL_SCOPE,
  visible: {
    ...REAL_SCOPE.visible,
    all: { ...REAL_SCOPE.visible.all, registrations: REGISTRATION_OPTIONS, practical: PRACTICAL_FILTERS, practicalCounts: SAMPLE_COUNTS },
    yer: { ...REAL_SCOPE.visible.yer, practical: PRACTICAL_FILTERS, practicalCounts: SAMPLE_COUNTS },
    lezzet: { ...REAL_SCOPE.visible.lezzet, registrations: REGISTRATION_OPTIONS },
  },
};
const allOn = { thisMonth: true, free: true, museumCard: true, kids: true, accessible: true };
const wideSheet = (filters: Partial<AtlasFilters>, total: number) =>
  draw(
    <>
      <SearchScreen />
      <FilterSheet
        filters={{ ...DEFAULT_ATLAS_FILTERS, province: 23, ...filters }}
        scope={WIDE_SCOPE}
        total={total}
        actions={createSearchStore()}
        onClosing={() => {}}
        onClosed={() => {}}
      />
    </>,
  );
const FILTER_SHEETS: Case[] = [
  ['ilk açılış', openFilterSheet({})],
  ['yer, ilçe seçili', openFilterSheet({ province: 23, district: 'Merkez', kind: 'yer', placeKind: 'kale' })],
  ['lezzet', openFilterSheet({ province: 23, kind: 'lezzet' })],
  ['liste seçili', openFilterSheet({ list: 'lmja3k9z1' }, listsJournal())],
  ['bütün çipler, hepsi', wideSheet({ district: 'Merkez', ...allOn }, 0)],
  ['bütün çipler, yer', wideSheet({ kind: 'yer', placeKind: 'kale', ...allOn }, 128)],
  ['bütün çipler, lezzet', wideSheet({ kind: 'lezzet', foodCategory: 'yemek', registration: 'geleneksel' }, 128)],
];

// Tanıtım: gerçek istemciyle, üç adım. Saat her okunuşta ilerler; çift dokunuş koruması beklenmez.
function introSteps(): Case[] {
  let clock = 0;
  const now = () => (clock += 1000);
  const unmount = mount(
    <JournalProvider initialState={emptyJournal}>
      <PrefsProvider initialPrefs={EMPTY_PREFS}>
        <IntroProvider now={now}>
          <JournalScreen />
        </IntroProvider>
      </PrefsProvider>
    </JournalProvider>,
  );
  const steps = strings.intro.steps.map(({ title }): Case => {
    const root = fromFake(page.body);
    const next = page.querySelector('dialog')?.descendants().filter((node) => node.nodeName === 'BUTTON').at(-1);
    if (next?.textContent === strings.intro.next) {
      act(() => void next.dispatch('click'));
    }
    return [title, root];
  });
  unmount();
  return steps;
}
const INTRO = introSteps();

// Ekranın yalnızca bir dokunuştan sonra gelen ya da bugünkü veride karşılığı olmayan parçaları; başlık düzeni taranmaz.
const noop = () => {};
const PARTS: Case[] = [
  [
    'geri yükleme onayı',
    draw(
      <RestoreConfirmPanel
        backup={summarizeJournal(full)}
        sourceVersion={1}
        currentCount={3}
        replacesGoals
        replacesSections
        replacesOwn
        working={false}
        onConfirm={noop}
        onCancel={noop}
      />,
    ),
  ],
  ['ziyaret silme onayı', draw(<DeleteVisit isArmed={() => true} now={() => 0} onDelete={noop} initialConfirming />)],
  ['Yol üstü, kayıtsız güzergâh', draw(<EmptyCorridor onWiden={noop} />)],
  [
    'kapanan kaydın satırı',
    draw(
      <ul>
        <RecordRow
          to={{ name: 'record', plate: 23, type: 'yer', id: PLACE }}
          name="Ad"
          meta="Kale"
          tags={[{ text: strings.record.statuses['gecici-kapali'], tone: 'accent' }]}
          markable
        />
      </ul>,
    ),
  ],
];

// Defteri okuyan her ekran dört defterle: örnek, kendi yerli, bütün ziyaretleri tarihsiz ve boş. Kendi yerli defterde
// gezi, liste, sıralama ve kapandı notu da vardır; tarihsiz defter onun tarihi, puanı ve notu olmayan hâlidir.
const ownFull = closedState(undefined, { rankings: { 'yer:kale': [`yer:${PLACE}`, `yer:${LOCATED}`] }, goals: { 2026: { provinces: 8 } } }).journal;
const undatedFull: Journal = {
  ...ownFull,
  goals: undefined,
  trips: { [CLOSED_TRIP]: { name: 'Eskiden', route: ownFull.trips?.[CLOSED_TRIP].route } },
  entries: Object.fromEntries(
    Object.entries({ ...ownFull.entries, [`yer:${LOCATED}`]: { visits: [{}] } }).flatMap(([key, { visits }]) =>
      visits ? [[key, { visits: visits.map((_, index): Visit => (index === 0 ? { trip: CLOSED_TRIP } : {})) }]] : [],
    ),
  ),
};
const FOUR_JOURNALS: [name: string, journal: Journal][] = [
  ['örnek', { ...collected().journal, lists: { [LIST]: { name: 'Gidilenler', color: 'teal', items: Object.keys(SAMPLE_JOURNAL.entries).slice(0, 20) } } }],
  ['kendi yerli', ownFull],
  ['yalnızca tarihsiz', undatedFull],
  ['boş', EMPTY_JOURNAL],
];
type Drawn = [route: Route['name'], state: string, node: ReactNode, world?: World];
const drawnWith = (journal: Journal): Drawn[] => {
  // Olmayan gezi, liste ve yer "bulunamadı" sayfasını çizer.
  const [trip = 'gyoktur00'] = Object.keys(journal.trips ?? {});
  const [list = 'lyoktur00'] = Object.keys(journal.lists ?? {});
  const quizOf = (game: QuizGame | null) => (
    <QuizProvider store={createQuizStore({ game })}>
      <QuizScreen />
    </QuizProvider>
  );
  return [
    ['nearby', 'liste', <NearbyScreen />],
    ['nearby', 'harita', <NearbyScreen />, { nearbyMap: true }],
    ['provinces', 'iller', <ProvincesScreen />],
    ['map', 'Türkiye', <MapScreen />],
    ['itinerary', 'rota', <ItineraryScreen />],
    ['corridor', 'güzergâh', <CorridorScreen />, { corridor: CORRIDOR }],
    ['journal', 'Gittiklerim', sampleScreen],
    ['journal', 'İstediklerim', sampleScreen, { view: 'wished' }],
    ['journal', 'yeni ziyaret formu', sampleScreen, { sheet: { type: 'yer', id: PLACE, form: { index: 0, isNew: true } } }],
    ['passport', 'pasaport', <PassportScreen />],
    ['passportProvince', 'Elazığ', <ProvincePassportScreen province={elazig} />],
    ['stats', 'sayılar', <StatsScreen />],
    ['year', '2026', yearScreen(2026)],
    ['bookYear', '2026', bookScreen(YEAR_BOOK)],
    ['bookTrip', 'gezi', bookScreen({ name: 'bookTrip', id: trip })],
    ['cardMap', 'Haritam', cardScreen({ name: 'cardMap' })],
    ['cardYear', '2026', cardScreen({ name: 'cardYear', year: 2026 })],
    ['cardTrip', 'gezi', cardScreen({ name: 'cardTrip', id: trip })],
    ['export', 'ilk küme', <ExportScreen />],
    ['export', 'Kendi yerlerin', <ExportScreen set="liste-kendi-yerlerin" />],
    ['import', 'liste', importScreen({}, { journal: readyState(journal) })],
    ['import', 'sonuç', importScreen({ added: Object.entries(journal.own ?? {}).map(([key, info], index) => ({ key, info, index })) }, { journal: readyState(journal) })],
    ['trips', 'çizelge', <TripsScreen />],
    ['trips', 'takvim', calendarScreen({ year: 2026, month: 10 })],
    ['trip', 'gezi', <TripScreen id={trip} />],
    ['tripRoute', 'rota', <TripRouteScreen id={trip} />],
    ['lists', 'listeler', <ListsScreen />],
    ['list', 'liste', <ListScreen id={list} />],
    ['list', 'Tekrar giderim', <ListScreen id="tekrar" />],
    ['list', 'Kendi yerlerin', <ListScreen id="kendi-yerlerin" />],
    ['ownNew', 'yeni yer', <OwnPlaceScreen />],
    ['ownEdit', 'konumlu', <OwnPlaceScreen target={{ type: 'yer', id: LOCATED }} />],
    ['ownEdit', 'konumsuz', <OwnPlaceScreen target={{ type: 'mekan', id: UNLOCATED }} />],
    ['ranking', 'kaleler', CASTLE_RANKING],
    ['listRanking', 'liste', <ListRankingScreen id={list} />],
    ['quiz', 'giriş', quizOf(null)],
    ['quiz', 'soru', quizOf(gameAtKind('yer'))],
    ['quiz', 'bitiş', quizOf(finishedGame(7))],
    ['search', 'sonuç', <SearchScreen />, { search: { query: 'kale' } }],
    ['search', 'sonuç yok', <SearchScreen />, { search: { query: 'qqqq' } }],
    ['province', 'gezilecek', <ProvinceScreen province={elazig} section="gezilecek" />],
    ['province', 'mekanlar', <ProvinceScreen province={elazig} section="mekanlar" />],
    ['record', 'yer', <RecordScreen province={elazig} type="yer" id={PLACE} />],
    ['record', 'lezzet', <RecordScreen province={elazig} type="lezzet" id={FOOD} />],
    ['record', 'kendi yerin', <RecordScreen province={elazig} type="yer" id={LOCATED} />],
    ['record', 'konumsuz kendi mekânın', <RecordScreen province={elazig} type="mekan" id={UNLOCATED} />],
  ];
};
const WITH_FOUR: [route: Route['name'], ...Case][] = FOUR_JOURNALS.flatMap(([name, journal]) =>
  drawnWith(journal).map(([route, state, node, world]): [Route['name'], ...Case] => [
    route,
    `${name}, ${route}, ${state}`,
    draw(node, { journal: readyState(journal), prefs: { ...EMPTY_PREFS, route: { stops: ownRoute() }, quizBest: 8 }, location: located(), ...world }),
  ]),
);

const named = (group: string, cases: Case[]): Case[] => cases.map(([state, root]) => [`${group}: ${state}`, root]);
const FULL: Case[] = [
  ...Object.entries(SCREENS).flatMap(([name, cases]) => named(name, cases)),
  ...named('işaret sayfası', SHEETS),
  ...named('kutlama', CELEBRATIONS),
  ...named('Süzgeçler sayfası', FILTER_SHEETS),
  ...named('durak seçimi sayfası', STOP_SHEETS),
  ...named('liste sayfaları', LIST_SHEETS),
  ...named('gezi formu', TRIP_SHEETS),
  ...named('sıralama kapsamı', RANKING_SHEETS),
  ...named('tarihsiz ziyaret sayfası', LINK_SHEETS),
  ...named('geziye taşı', MOVE_SHEETS),
  ...named('tanıtım', INTRO),
  ...named('dört defter', WITH_FOUR.map(([, ...item]) => item)),
];
const ALL: Case[] = [...FULL, ...named('parça', PARTS)];

// Bir durumun gerçekten beklenen ekranı çizdiğinin kanıtı.
const rootOf = (name: string) => ALL.find(([state]) => state === name)?.[1] as Element;
const texts = (name: string, tag: string) => descendants(rootOf(name)).filter((item) => item.tag === tag).map(textOf);

describe('taranan ekranlar', () => {
  it('durumlar beklenen içeriği çizer: görünüm çipleri, yardım bağlantıları, tanıtım düğmeleri ve formlar taramadadır', () => {
    const { appearance, help } = strings.settings;
    const chips = [appearance.themes, appearance.textSizes, appearance.contrasts, appearance.motions].flatMap((names) => Object.values(names));
    for (const state of ['settings: ayarlar okunmadı', 'settings: ayarlar okundu']) {
      expect(texts(state, 'button')).toEqual(expect.arrayContaining([...chips, help.introButton]));
      expect(texts(state, 'a')).toEqual(expect.arrayContaining([help.guideLink, help.faqLink]));
    }
    const lastButtons = INTRO.map(([title]) => texts(`tanıtım: ${title}`, 'button').slice(-2));
    const { skip, next, start } = strings.intro;
    expect(lastButtons).toEqual([[skip, next], [skip, next], [skip, start]]);
    expect(INTRO.map(([title]) => texts(`tanıtım: ${title}`, 'h2').at(-1))).toEqual(strings.intro.steps.map(({ title }) => title));
    expect(texts('işaret sayfası: lezzet formu, mekân kutusuyla', 'label')).toContain(strings.mark.markVenueToo);
    expect(texts('işaret sayfası: yeni ziyaret formu', 'textarea')).toHaveLength(1);
    for (const [state, pressed] of [['yeni ziyaret formu', 'false'], ['tarihsiz ziyaretin formu', 'true']]) {
      const chip = descendants(rootOf(`işaret sayfası: ${state}`)).find((item) => textOf(item) === strings.mark.noDate);
      expect(chip?.attrs['aria-pressed'], state).toBe(pressed);
    }
    for (const state of ['journal: yalnızca tarihsiz ziyaretler', 'record: yer, tarihsiz ziyaretli', 'işaret sayfası: tarihsiz kayıt']) {
      expect(textOf(rootOf(state)), state).toContain(strings.mark.unknownDate);
    }
    for (const [state] of SCREENS.nearby) {
      expect(texts(`nearby: ${state}`, 'p'), state).toContain(strings.discover.dailyLabel);
    }
    expect(texts('nearby: süzgeçle boş', 'button')).toContain(strings.search.resetFilters);
    expect(texts('nearby: harita', 'p')).toEqual(expect.arrayContaining([expect.stringMatching(/^\d+ KAYIT · \d+ İŞARET$/)]));
    expect(texts('search: süzgeçle sonuç yok', 'button')).toContain(strings.search.resetFilters);
    expect(texts('journal: ayrılan dosya ipucu', 'p')).toContain(strings.journal.setAsideHint);
    expect(texts('journal: ayrılan dosya ipucu', 'a')).toContain(strings.copies.title);
    expect(texts('journal: ayrılan dosya uyarısı', 'a')).toContain(strings.copies.title);
    expect(texts('nearby: uyarı (corrupt-set-aside)', 'a')).toContain(strings.copies.title);
    for (const notice of ['corrupt-set-aside', 'load-failed', 'migration-blocked'] as const) {
      expect(texts(`nearby: uyarı (${notice})`, 'p'), notice).toContain(strings.journal.notices[notice]);
    }
    expect(texts('journal: kaydetme hatası', 'button')).toContain(strings.journal.retrySave);
    expect(texts('journal: geri al çubuğu', 'button')).toContain(strings.undo.action);
    expect(texts('journal: gecikmiş yedek', 'a')).toContain(strings.settings.backup);
    expect(texts('journal: hiç yedek yok, 10 kayıt', 'a')).toContain(strings.settings.backup);
    expect(texts('journal: hiç yedek yok, 10 kayıt', 'p')).toContain(strings.settings.lastBackup.neverMany(10));
    expect(texts('nearby: süzgeçle boş', 'p')).toContain('20 KM İÇİNDE 0 KAYIT');
    const missing = SCREENS.record.filter(([state]) => texts(`record: ${state}`, 'h1')[0] === strings.record.notFoundTitle);
    expect(missing.map(([state]) => state)).toEqual(['bulunamadı']);
  });

  it('Ayarlar’ın “ANA EKRAN” bölümü telefondaki bütün hâlleriyle taramadadır; tarayıcıda yoktur', () => {
    const { homeScreen: text } = strings.settings;
    const known: string[] = Object.values(text);
    const shown = (state: string) => descendants(rootOf(`settings: ${state}`)).filter(({ children }) => children.length === 1 && typeof children[0] === 'string').map(textOf).filter((line) => known.includes(line));
    const start = [text.label, text.intro];
    expect(HOME_SCREENS.map(([state]) => shown(state))).toEqual([
      start,
      [...start, text.add],
      [...start, text.manual],
      [...start, text.added, text.add],
      [...start, text.added, text.manual],
      [...start, text.add, text.working],
      [...start, text.add, text.asked],
      [...start, text.add, text.failed],
      [...start, text.add],
      [...start, text.manual],
      start,
    ]);
    const unreadable = HOME_SCREENS.map(([state]) => state).filter((state) => texts(`settings: ${state}`, 'p').includes(strings.journal.notices['load-failed']));
    expect(unreadable).toEqual(['telefonda, okunamayan defter', 'telefonda, okunamayan defter, elle eklenir']);
    expect(shown('ayarlar okundu')).toEqual([]);
  });

  it('“Yeni sürüme bak” Ayarlar’ın her hâlinde taramadadır; tarayıcıda açılacağını söyleyen cümle bağlantının açıklamasıdır', () => {
    const { link, hint } = strings.settings.newVersion;
    for (const [state, root] of SCREENS.settings) {
      const described = descendants(root).filter((item) => item.tag === 'a' && textOf(item) === link).map(({ attrs }) => attrs['aria-describedby']);
      expect(described.map((id) => descendants(root).filter(({ attrs }) => attrs.id === id).map(textOf)), state).toEqual([[hint]]);
    }
  });

  it('gezi sayfasının bölümleri, tarihsiz ziyaretleri bağlama ve formdaki GEZİ alanı taramadadır', () => {
    const page = 'trip: bütün parçaları';
    expect(texts(page, 'h2')).toEqual(['2. GÜN · 02.08.2026 · ADANA, ANKARA, ARTVİN ve 1 il daha', '09.08.2026 · ELAZIĞ', tripText.unknownDayLabel, strings.share.sectionLabel]);
    expect(texts(page, 'button')).toEqual(expect.arrayContaining([expect.stringMatching(/^\d+ kayıt daha göster$/), tripText.undatedTitle]));
    expect(texts('trip: kayıtsız', 'p')).toContain(tripText.noVisits);
    expect(texts('trip: kaydetme kapalı', 'button')).not.toContain(tripText.undatedTitle);
    const lists = LINK_SHEETS.map(([state]) => texts(`tarihsiz ziyaret sayfası: ${state}`, 'button').filter((name) => name === tripText.link || name === tripText.unlink));
    expect(lists.map((names) => new Set(names).size)).toEqual([2, 1, 1]);
    expect(texts('tarihsiz ziyaret sayfası: bağlanacak kalmadı', 'p')).toContain(tripText.noneToLink);
    expect(texts('işaret sayfası: GEZİ alanı, elle', 'label')).toContain(strings.mark.tripLabel);
  });

  it('kutlama: damga, başlık ve iki düğme; Ayarlar’da “Azalt” seçili durum taramadadır', () => {
    const { celebration: text, settings } = strings;
    for (const [state] of CELEBRATIONS) {
      const sheet = descendants(rootOf(`kutlama: ${state}`)).find(({ tag }) => tag === 'dialog') as Element;
      const inside = (wanted: string) => descendants(sheet).filter(({ tag }) => tag === wanted);
      expect(inside('h2').map(textOf)).toEqual([text.title('Kahramanmaraş')]);
      expect(inside('button').map(textOf)).toEqual([text.openPassport, text.close]);
      expect(inside('svg').map(({ attrs }) => attrs['aria-hidden'])).toEqual(['true']);
      // Alt yaydaki tarih yalnızca tarihli damgada vardır.
      expect(inside('text').some((letter) => /\d/.test(textOf(letter))), state).toBe(state === 'tarihli damga');
    }
    const pressed = descendants(rootOf('settings: hareket azaltılmış')).filter(({ attrs }) => attrs['aria-pressed'] === 'true');
    expect(pressed.map(textOf)).toContain(settings.appearance.motions.reduced);
  });

  it('Ara: yazmadan önceki bölümler, seçili süzgeçler, sonuç grupları ve “daha göster” taramadadır', () => {
    const { search, discover, sortLabel } = strings;
    const idle = 'search: yazmadan önce, son aramalarla';
    expect(texts(idle, 'p')).toEqual(expect.arrayContaining(['SON ARAMALAR', 'BU AY · TEMMUZ', discover.luckyHint]));
    expect(texts(idle, 'button')).toEqual(
      expect.arrayContaining([search.clearRecent, 'bal', expect.stringMatching(/^Tümünü gör \(\d+\)$/), discover.lucky]),
    );
    for (const [state] of SCREENS.search) {
      expect(texts(`search: ${state}`, 'label'), state).toContain(sortLabel);
      expect(texts(`search: ${state}`, 'button').some((text) => text.startsWith(search.filtersLabel)), state).toBe(true);
    }
    const chosen = descendants(rootOf('search: seçili süzgeçler')).filter(({ attrs }) => /süzgecini kaldır$/.test(attrs['aria-label'] ?? ''));
    expect(chosen.map(textOf)).toEqual(['Elazığ', 'Merkez', 'Gezilecek', 'Kale', 'Gittim', 'Bu ay', 'Ücretsiz']);
    expect(texts('search: sonuç grupları', 'p')).toEqual(expect.arrayContaining(['ADINDA GEÇENLER', 'İLÇESİ TUTANLAR']));
    expect(texts('search: sonuç grupları', 'span')).toContain('İlçe: Palu');
    expect(texts('search: metninde geçenler', 'p')).toContain('METNİNDE GEÇENLER');
    expect(texts('search: daha göster', 'button')).toContain('60 kayıt daha göster');
    expect(texts('search: daha göster', 'li')).toHaveLength(ROW_STEP);
  });

  it('Ara’nın sonuçsuz hâlleri taramadadır: ekleme bağlantısı yalnızca kaydedilebilirken vardır', () => {
    const { search } = strings;
    const states = ['sonuç yok', 'süzgeçle sonuç yok', 'sonuç yok, uzun sorgu ve en büyük yazı', 'sonuç yok, kaydetme kapalı', 'sonuç yok, okunamayan defter'];
    for (const state of states) {
      expect(texts(`search: ${state}`, 'p'), state).toContain(search.countLabel(0));
      expect(textOf(rootOf(`search: ${state}`)), state).toContain(search.emptyTitle);
    }
    expect(states.map((state) => texts(`search: ${state}`, 'a').includes(ownText.addFromSearch))).toEqual([true, true, true, false, false]);
  });

  it('il sayfasının seçim satırı ve başlıklı listesi, kayıt sayfasında yakındaki kayıtlar ve ilçe bağlantısı taramadadır', () => {
    const { districts, sortLabel, record: text } = strings;
    expect(texts('province: Elazığ, ilçeye göre', 'label')).toEqual([districts.label, sortLabel]);
    const headings = (state: string) => descendants(rootOf(`province: ${state}`)).filter(({ tag }) => tag === 'h2').map(textOf).join(' ');
    expect(headings('Elazığ, ilçeye göre')).toMatch(/PALU · 0\/\d+Palu: \d+ kayıt, 0 işaretli/);
    expect(headings('Elazığ, ilçe seçili ve önerilen önce')).toContain('MUTLAKA');
    expect(headings('Elazığ lezzetler, türe göre')).toContain('TATLI');
    for (const state of ['record: yer, gidilmiş', 'record: mekân, yeme içme']) {
      expect(texts(state, 'h2'), state).toContain(text.nearbyLabel);
      expect(texts(state, 'a').some((link) => / ilçesinde \d+ kayıt daha$/.test(link)), state).toBe(true);
      const lists = descendants(rootOf(state)).filter(({ attrs }) => attrs['aria-label'] === strings.nearby.listLabel);
      expect(lists.map((list) => list.children.length > 0), state).toEqual([true]);
    }
    // Üçüncü harita bağlantısı yer ve konumlu mekânda vardır, lezzette yoktur.
    const others = (state: string) => descendants(rootOf(`record: ${state}`)).filter(({ attrs }) => attrs.href?.startsWith('geo:'));
    expect(others('yer, gidilmiş').map(({ attrs }) => attrs['aria-label'])).toEqual([strings.record.openInOtherMapLabel('Harput Kalesi')]);
    expect([others('mekân, yeme içme').length, others('lezzet, mekânlı').length]).toEqual([1, 0]);
  });

  it('il haritası: yaklaşma, seçili kayıt, küme listesi, konumsuz kayıtlar ve boş durum taramadadır', () => {
    const { mapView } = strings;
    const rowsOf = (state: string) => texts(`province: harita, ${state}`, 'li').length;
    const buttonsOf = (state: string) => texts(`province: harita, ${state}`, 'button');
    expect(buttonsOf('taban')).toEqual(expect.arrayContaining([strings.viewToggle.list, strings.viewToggle.map]));
    expect(buttonsOf('taban')).not.toContain(mapView.zoomOut);
    expect(buttonsOf('yaklaşmış')).toEqual(expect.arrayContaining([mapView.zoomOut, mapView.wholeProvince]));
    expect(texts('province: harita, tek iğne seçili', 'p')).toContain(mapView.selectedLabel);
    expect(texts('province: harita, küme listesi açık', 'p')).toContain(mapView.hereLabel(2));
    expect(buttonsOf('ilçe seçili')).toContain(mapView.wholeProvince);
    expect(['tek iğne seçili', 'küme listesi açık', 'Haritada yeri yok açık'].map(rowsOf)).toEqual([1, 2, venueCount(47).unlocated]);
    expect(texts('province: harita, boş', 'p')).toContain(mapView.empty);
    for (const [state, root] of PROVINCE_MAPS) {
      expect(mapMarks(root).length > 0, state).toBe(state !== 'boş');
    }
  });

  it('Harita sekmesinin il ve komşuları düzeyi taramadadır: seçili il, düğmeleri ve komşu çipleri', () => {
    const { openProvinceMap, backToTurkey } = strings.map;
    expect(texts('map: il ve komşuları', 'h2')).toEqual(['Elazığ']);
    expect(texts('map: il ve komşuları', 'a')).toContain(openProvinceMap);
    expect(texts('map: il ve komşuları', 'button')).toEqual([backToTurkey, 'Bingöl', 'Diyarbakır', 'Erzincan', 'Malatya', 'Tunceli']);
    expect(texts('map: il ve komşuları, boş defter', 'button')).toEqual([backToTurkey, 'Bursa', 'Kocaeli']);
    expect(texts('map: dolu defter', 'h2')).toEqual([]);
  });

  it('Rotam: sıra düğmeleri, bölüm bağlantıları, seçili durak ve durak seçimi sayfasının notları taramadadır', () => {
    const { itinerary, mapView } = strings;
    expect(texts('itinerary: boş', 'p')).toEqual([itinerary.empty]);
    expect(texts('itinerary: altı durak, biri gidilmiş', 'button')).toEqual(expect.arrayContaining([itinerary.sort, itinerary.removeVisited]));
    expect(texts('itinerary: on bir durak', 'a')).toEqual(expect.arrayContaining([itinerary.linkPart(1, 1, 10), itinerary.linkPart(2, 11, 11)]));
    expect(texts('itinerary: harita', 'p')).toEqual(expect.arrayContaining([mapView.selectedLabel, itinerary.lineNote]));
    expect(mapMarks(rootOf('itinerary: harita'))).toHaveLength(5);
    expect(texts('durak seçimi sayfası: rota dolu', 'p')).toEqual(expect.arrayContaining([itinerary.full(30), itinerary.unlocated]));
    expect(texts('durak seçimi sayfası: istek yok', 'p')).toContain(itinerary.noWishes);
    expect(texts('durak seçimi sayfası: altı durak', 'li').length).toBeGreaterThan(6);
  });

  it('Yol üstü: zincir, "Öneriye dön", uzun liste, sonuçsuz durumlar ve harita taramadadır', () => {
    const { corridor, search } = strings;
    expect(texts('corridor: seçimsiz', 'p')).toContain(corridor.prompt);
    expect(texts('corridor: sonuçlu', 'button')).toEqual(expect.arrayContaining(['Malatya', corridor.backToSuggestion, expect.stringMatching(/^\d+ kayıt daha göster$/)]));
    expect(texts('corridor: süzgeçle sonuçsuz', 'button')).toContain(search.resetFilters);
    expect(texts('parça: Yol üstü, kayıtsız güzergâh', 'button')).toEqual([corridor.widen]);
    expect(mapMarks(rootOf('corridor: harita')).length).toBeGreaterThan(1);
    expect(texts('map: dolu defter', 'a').some((text) => text.startsWith(corridor.title))).toBe(true);
  });

  it('Defterim’in kutuları ve “BUGÜN GEÇMİŞTE” taramadadır', () => {
    const { journal, search } = strings;
    const boxes = (state: string) =>
      descendants(rootOf(`journal: ${state}`)).filter(({ attrs }) => /^#\/(pasaport|istatistik|ozet\/\d+|geziler|listeler|yarisma)$/.test(attrs.href ?? '')).map(({ attrs }) => attrs['aria-label']);
    const states = ['gezili ve listeli', 'gezili ve listeli, büyük yazı', 'gezili ve listeli, en büyük yazı', 'kaydetme kapalı', 'bugün geçmişte', 'boş defter', 'yalnızca tarihsiz ziyaretler', 'yükleniyor', 'okunamayan defter'];
    expect(states.map((state) => boxes(state).length)).toEqual([6, 6, 6, 6, 6, 6, 6, 0, 0]);
    // Kutuların tarandığı yazı boyları: olağan, büyük, en büyük.
    expect(TEXT_SIZES).toHaveLength(3);
    expect(boxes('gezili ve listeli').slice(-3)).toEqual(['Geziler, 3 gezi', 'Listelerim, 3 liste', 'Yarışma, 10 soru']);
    expect(boxes('boş defter').slice(-3)).toEqual(['Geziler, Boş', 'Listelerim, Boş', 'Yarışma, 10 soru']);
    for (const state of ['bugün geçmişte', 'bugün geçmişte, en büyük yazı', 'bugün geçmişte, fazlası']) {
      expect(texts(`journal: ${state}`, 'h2'), state).toEqual([journal.onThisDayLabel]);
    }
    expect(texts('journal: bugün geçmişte, fazlası', 'button')).toContain(search.showMore(2));
    expect(texts('journal: Gittiklerim', 'h2')).toEqual([]);
  });

  it('Pasaport, eşik sayfası ve ilin pasaport sayfası taramadadır', () => {
    const { passport } = strings;
    const cells = (state: string) =>
      descendants(rootOf(`passport: ${state}`)).filter(({ attrs }) => attrs.href?.startsWith('#/pasaport/')).length;
    expect(['dolu', 'en büyük yazı', 'boş defter', 'yükleniyor', 'okunamayan defter'].map(cells)).toEqual([81, 81, 81, 0, 0]);
    expect(texts('passport: eşik sayfası', 'button').filter(Boolean)).toEqual([passport.changeThreshold, '3', '5', '10', '1', '3', '5', passport.sheet.close]);
    expect(texts('passport: yalnızca tarihsiz ziyaretler', 'p')).toContain(passport.countLabel(0, 81));
    const headings = (state: string) => texts(`passportProvince: ${state}`, 'h2');
    expect(headings('damgalı')).toEqual([passport.neededLabel, passport.firstVisitLabel, passport.recordsLabel(13)]);
    expect(headings('kaydı olmayan')).toEqual([passport.neededLabel]);
    expect(['tarihsiz damgalı', 'yalnızca tarihsiz ziyaretler'].map((state) => headings(state).length)).toEqual([3, 3]);
    expect(texts('passportProvince: yalnızca tarihsiz ziyaretler', 'p')).toContain(strings.mark.unknownDate);
    expect(['yükleniyor', 'okunamayan defter'].flatMap(headings)).toEqual([]);
    const notice = strings.journal.notices['load-failed'];
    for (const name of ['passport', 'passportProvince', 'stats', 'year', 'journal', 'trips', 'trip', 'tripRoute', 'lists', 'list', 'ownNew', 'ownEdit', 'ranking', 'listRanking', 'quiz']) {
      expect(texts(`${name}: okunamayan defter`, 'p'), name).toContain(notice);
      expect(texts(`${name}: yükleniyor`, 'p'), name).not.toContain(notice);
    }
  });

  it('il sayfasındaki damga satırının dört hâli taramadadır', () => {
    const lines = (state: string) =>
      descendants(rootOf(`province: damga satırı, ${state}`)).filter(({ attrs }) => attrs.href?.startsWith('#/pasaport/')).map(textOf);
    expect(STAMP_LINES.map(([state]) => lines(state))).toEqual(STAMP_LINES.map(([, , text]) => [text]));
    expect(new Set(STAMP_LINES.map(([, , text]) => text)).size).toBe(4);
    expect(lines('yalnızca tarihsiz ziyaretler')).toEqual([strings.province.stampLeft(4, 2)]);
  });

  it('yıl özeti ve hedef sayfası taramadadır', () => {
    const { yearSummary: text, goal } = strings;
    expect(texts('year: bu yıl, hedefli', 'h2')).toEqual([
      goal.label,
      text.stampsLabel(2026, true),
      text.firstLabel,
      text.lastLabel,
      text.topRatedLabel,
      text.monthsLabel,
      strings.share.sectionLabel,
    ]);
    expect(texts('year: bu yıl, hedefsiz', 'button')).toContain(goal.set);
    expect(texts('year: bu yıl, boş', 'p')).toContain(text.emptyThisYear);
    expect(texts('year: geçmiş yıl', 'h2')[0]).toBe(text.stampsLabel(2025, false));
    expect(texts('year: gelecek yıl', 'h2')).toEqual([goal.label]);
    expect(texts('year: yükleniyor', 'h2')).toEqual([]);
    expect(texts('year: bu yıl, yalnızca tarihsiz ziyaretler', 'p')).toContain(text.emptyThisYear);
    expect(texts('year: bu yıl, en büyük yazı', 'h2')).toEqual(texts('year: bu yıl, hedefli', 'h2'));
    const sheets = ['hedef sayfası', 'hedef sayfası, hedefsiz'].map((state) =>
      descendants(descendants(rootOf(`year: ${state}`)).find(({ tag }) => tag === 'dialog') as Element),
    );
    expect(sheets.map((items) => items.filter(({ tag }) => tag === 'button').length)).toEqual([7, 7]);
    // "Yok"ta azaltma düğmesi pasiftir.
    const passive = (items: Element[]) => items.filter(({ attrs }) => attrs['aria-disabled'] === 'true').length;
    expect(sheets.map(passive)).toEqual([0, 3]);
  });

  it('geziler: çizelge, gezi sayfası ve formun durumları taramadadır', () => {
    const { trips: text } = strings;
    expect(texts('trips: dolu', 'h2')).toEqual([text.plannedLabel, '2027', '2026', '2025', text.undatedLabel]);
    expect(texts('trips: boş', 'p')).toContain(text.empty);
    expect(texts('trips: yalnızca tarihsiz ziyaretler', 'p')).toContain(text.empty);
    expect(texts('trips: 200 gezi', 'p')).toContain(text.limit(200));
    expect(texts('trips: 200 gezi', 'button')).toContain(text.showMore(ROW_STEP));
    expect(texts('trips: kaydetme kapalı', 'button')).not.toContain(text.create);
    const { calendar } = text;
    const daysOf = (state: string) =>
      descendants(rootOf(`trips: takvim, ${state}`)).filter(({ tag, attrs }) => tag === 'button' && /^\d+ /.test(attrs['aria-label'] ?? '')).length;
    expect(['boş ay', 'dolu ay', 'en büyük yazı', 'ilk ay', 'seçili gün', 'seçili boş gün'].map(daysOf)).toEqual(Array(6).fill(31));
    expect(['iki gezinin ortak günü', 'kaydetme kapalı', 'yükleniyor', 'okunamayan defter'].map(daysOf)).toEqual([31, 31, 0, 0]);
    expect(texts('trips: takvim, iki gezinin ortak günü', 'h2').at(-1)).toBe(`14 TEMMUZ · ${'X'.repeat(60)}, KARADENİZ 2026`);
    expect(texts('trips: takvim, dolu ay', 'p')).toEqual(expect.arrayContaining([calendar.legend, calendar.undated(16)]));
    expect(texts('trips: takvim, seçili gün', 'h2')).toEqual(['Temmuz 2026', '14 TEMMUZ · KARADENİZ 2026']);
    expect(texts('trips: takvim, seçili gün', 'li')).toHaveLength(8);
    expect(texts('trips: takvim, seçili boş gün', 'p')).toContain(calendar.emptyDay);
    expect(texts('trip: tarihli', 'p')).toContain('12 – 16.07.2026');
    expect(texts('trip: tarihsiz, uzun adlı', 'p')).toContain(text.noDates);
    expect(texts('trip: bulunamadı', 'a')).toContain(text.openTrips);
    const has = (state: string, wanted: string) => expect(texts(`gezi formu: ${state}`, 'p'), state).toContain(wanted);
    expect(texts('gezi formu: yeni gezi', 'p')).not.toContain(text.form.nameMissing);
    has('günlerden yeni gezi, adsız', text.form.nameMissing);
    has('düzenleme', text.form.visits(18));
    has('düzenleme, değişmiş ve sorulu', strings.formSheet.discardQuestion);
    has('yeni gezi, tarihler uygunsuz', text.form.datesProblems['too-long']);
    has('silme onayı', text.form.deleteWarning);
    has('yeni gezi, çakışan', text.form.overlap('Karadeniz 2026', 3, ['Yayla']));
    has('yeni gezi, bitiş önce', text.form.datesProblems.reversed);
    has('yeni gezi, tek tarih', text.form.datesProblems.incomplete);
    expect(texts('trip: rotalı', 'a')).toContain(strings.tripRoute.open(5));
  });

  it('kendi yerin formu ve sayfası: uyarılar, konumun hâlleri, vazgeçme sorusu, silme onayı ve bulunamama taramadadır', () => {
    const { nearby, formSheet, mark } = strings;
    const { point } = ownText;
    const paragraphs = (state: string) => texts(`ownNew: ${state}`, 'p');
    expect(paragraphs('dolu ve uyarılı')).toEqual(
      expect.arrayContaining([
        ownText.resumed,
        ownText.sameName,
        point.located(WARNED.coordinates, WARNED.accuracy),
        point.coarse(WARNED.accuracy),
        point.otherProvince('Malatya'),
      ]),
    );
    expect(paragraphs('mekân, okunamayan koordinat')).toEqual(expect.arrayContaining([point.errors.link, ownText.provinceMissing]));
    expect(paragraphs('adı eksik')).toContain(ownText.nameMissing.mekan);
    expect(texts('ownEdit: konumu silinen', 'p')).toContain(point.removed);
    expect(paragraphs('konum izni sorulmamış')).toContain(point.permission);
    expect(paragraphs('konum beklerken')).toEqual(expect.arrayContaining([point.permission, nearby.locating]));
    expect(paragraphs('konum izni kapalı')).toContain(point.denied);
    expect(paragraphs('telefonun konumu kapalı')).toContain(nearby.off.body);
    expect(paragraphs('konum alınamadı')).toContain(nearby.error.body);
    expect(paragraphs('vazgeçme sorusu')).toContain(formSheet.discardQuestion);
    expect(paragraphs('sınır')).toContain(ownText.limit(500));
    expect(texts('ownEdit: silme onayı', 'p')).toContain(ownText.deleteQuestion('Dedemin bağı', 2));
    expect(texts('ownEdit: bulunamadı', 'a')).toContain(ownText.openJournal);
    for (const [state, root] of [...SCREENS.ownNew, ...SCREENS.ownEdit]) {
      expect(textOf(root), state).not.toMatch(/[Kk]aydedilmez/);
    }
    for (const [state] of OWN_FORMS) {
      expect(paragraphs(state), state).toContain(point.storage);
    }
    expect(texts('record: kendi yerin', 'h2')).toEqual([mark.sectionLabel, strings.lists.sectionLabel, strings.record.nearbyLabel]);
    expect(texts('record: kendi yerin, konumlu', 'h2')).toEqual([mark.sectionLabel, strings.record.mapsHeading, strings.lists.sectionLabel, strings.record.nearbyLabel]);
    expect(texts('record: kendi yerin, konumlu', 'a')).toEqual(expect.arrayContaining([ownText.edit, strings.record.openInMaps, strings.record.directions]));
    expect(texts('record: kendi yerin, konumsuz mekân', 'a')).not.toContain(strings.record.openInMaps);
    expect(texts('record: kendi yerin, kaydetme kapalı', 'a')).not.toContain(ownText.edit);
    // Her listede kendi yerin yazıyla da ayrılır.
    for (const state of ['nearby', 'corridor', 'journal', 'year', 'province', 'itinerary'].map((name) => `${name}: kendi yerin${name === 'itinerary' ? ' durakta' : 'le'}`)) {
      expect(texts(state, 'span').some((line) => line.startsWith(`${ownText.tag} · `)), state).toBe(true);
    }
    expect(texts('province: yalnızca kendi yerine gidilmiş il', 'a')).toContain(ownText.add);
    expect(texts('search: kendi yerin sonuçta', 'a')).toContain(ownText.addFromSearch);
    expect(texts('list: boş Kendi yerlerin', 'p')).toContain(strings.lists.ownPlacesEmpty);
    expect(texts('list: Kendi yerlerin, kaydetme kapalı', 'a')).not.toContain(ownText.add);
    expect(texts('itinerary: okunamayan defter', 'button').filter((name) => !['', strings.viewToggle.list, strings.viewToggle.map].includes(name))).toEqual([strings.journal.retryLoad]);
    expect(texts('record: kendi yerin, yükleniyor', 'h1')).toEqual([ownText.unnamed]);
  });

  it('kapandı notu: kayıt sayfasının iki hâli, sınırı ve etiketli satırlar taramadadır', () => {
    const { tag, hint, mark, unmark, limit } = strings.record.closedNote;
    expect(texts('record: yer, gidilmiş', 'button')).toContain(mark);
    for (const state of ['kapandı denmiş', 'kapandı denmiş, en büyük yazı', 'kapandı denmiş kendi yerin', 'kapandı denmiş, konumsuz kendi mekânın']) {
      expect(texts(`record: ${state}`, 'button'), state).toContain(unmark);
      expect(texts(`record: ${state}`, 'span'), state).toContain(tag);
      expect(texts(`record: ${state}`, 'p'), state).toContain(hint);
    }
    expect(texts('record: kapandı denmiş, kaydetme kapalı', 'span')).toContain(tag);
    expect(texts('record: kapandı denmiş, kaydetme kapalı', 'button')).not.toContain(unmark);
    expect(texts('record: kapandı notu dolu', 'p')).toContain(limit(500));
    expect(texts('record: lezzet, mekânları kapanmış', 'p')).toContain(strings.record.allVenuesClosed);
    const TAGGED = [
      'journal: kapandı notlarıyla',
      'journal: kapandı notlarıyla, İstediklerim',
      'passportProvince: kapandı notuyla',
      'year: kapandı notlarıyla',
      'trips: takvim, kendi yerinle ve kapandı notuyla',
      'trip: kendi yerinle ve kapandı notlarıyla',
      'list: Kendi yerlerin, kapandı notlarıyla',
      'search: kapandı notu sonuçta',
    ];
    for (const state of TAGGED) {
      expect(texts(state, 'span'), state).toContain(tag);
    }
    for (const state of ['trips: takvim, kendi yerinle ve kapandı notuyla', 'trip: kendi yerinle ve kapandı notlarıyla', 'tripRoute: kendi yerin durakta']) {
      expect(texts(state, 'span').some((line) => line.startsWith(`${ownText.tag} · `)), state).toBe(true);
    }
  });

  it('gezinin rotası ve geziye taşıma: dolu, boş, haritalı, kaydetmesi kapalı ve seçilemeyen gezi taramadadır', () => {
    const { itinerary, tripRoute: text, trips } = strings;
    expect(texts('trip: tarihli', 'a')).toContain(text.create);
    expect(texts('tripRoute: altı durak, biri gidilmiş', 'button')).toEqual(expect.arrayContaining([itinerary.sort, itinerary.addStops, itinerary.removeVisited]));
    expect(texts('tripRoute: 30 durak', 'a')).toContain(itinerary.linkPart(3, 21, 30));
    expect(texts('tripRoute: boş, uzun adlı', 'p')).toEqual([text.empty]);
    expect(texts('tripRoute: bulunamadı', 'p')).toEqual([trips.notFound]);
    expect(mapMarks(rootOf('tripRoute: harita'))).toHaveLength(5);
    expect(texts('tripRoute: kaydetme kapalı', 'button')).not.toContain(itinerary.sort);
    expect(texts('itinerary: altı durak, biri gidilmiş', 'button')).toContain(text.move);
    expect(texts('geziye taşı: geziler, biri dolu', 'p').filter((line) => line === text.tooMany(30))).toHaveLength(1);
    expect(texts('geziye taşı: gezi yok', 'button')).toContain(trips.create);
    expect(texts('geziye taşı: 200 gezi', 'p')).toContain(trips.limit(200));
    expect(texts('geziye taşı: yeni gezi', 'h2')).toEqual([trips.create]);
  });

  it('listeler: Listelerim, liste sayfası, form ve seçim sayfasının durumları taramadadır', () => {
    const { lists: text, mark } = strings;
    expect(texts('lists: dolu', 'a').filter((row) => /kayıt|Boş/.test(row))).toEqual([
      'Çocuklarla4 kayıt · 2 il',
      `${'x'.repeat(40)}1 kayıt · Elazığ`,
      'Bayramda gidilecekBoş',
      'Tekrar giderim1 kayıt · “Evet” dediklerin',
      'Kendi yerlerinBoş',
    ]);
    expect(texts('lists: kendi listen yok', 'p')).toContain(text.empty);
    expect(texts('lists: 50 liste', 'p')).toContain(text.limit(50));
    expect(texts('lists: kaydetme kapalı', 'button')).not.toContain(text.create);
    expect(texts('list: dolu', 'h2')).toEqual(['ANKARA', 'ELAZIĞ']);
    expect(texts('list: boş', 'p')).toContain(text.ownEmpty);
    expect(texts('list: boş Tekrar giderim', 'p')).toContain(text.againEmpty);
    expect(texts('list: bulunamadı', 'a')).toContain(text.openLists);
    expect(texts('record: listeleriyle', 'h2')).toEqual(expect.arrayContaining([mark.sectionLabel, text.sectionLabel]));
    const sheets = LIST_SHEETS.map(([, root]) => {
      const sheet = descendants(root).find(({ tag }) => tag === 'dialog') as Element;
      return descendants(sheet).filter(({ tag }) => tag === 'h2').map(textOf).join();
    });
    const { create, sheetTitle, form } = text;
    expect(sheets).toEqual([create, create, form.editTitle, form.editTitle, sheetTitle, sheetTitle, sheetTitle, create, create, form.editTitle]);
    expect(texts('liste sayfaları: yeni liste, değişmiş ve sorulu', 'p')).toContain(strings.formSheet.discardQuestion);
    expect(texts('liste sayfaları: silme onayı, sıralaması olan liste', 'p')).toContain(form.deleteRankedWarning);
    expect(texts('list: tür seçili', 'h2')).toEqual(['ELAZIĞ']);
    expect(texts('record: listeleriyle, kaydetme kapalı', 'button')).not.toContain(text.editLists);
    const chips = descendants(rootOf('search: il ve aynı adlı liste seçili')).filter(({ attrs }) => /süzgecini kaldır$/.test(attrs['aria-label'] ?? ''));
    expect(chips.map(({ attrs }) => attrs['aria-label'])).toEqual(['Elazığ süzgecini kaldır', 'Elazığ listesinin süzgecini kaldır']);
    expect(texts('liste sayfaları: yeni liste, ad kullanılmış', 'p')).toContain(form.nameTaken);
    expect(texts('liste sayfaları: silme onayı', 'p')).toContain(form.deleteWarning);
    expect(texts('liste sayfaları: seçim sayfası, dolu liste ve sınır', 'p')).toEqual(expect.arrayContaining([text.full(500), text.limit(50)]));
  });

  it('eski kopyalar: dolu liste ve iki onay taramadadır', () => {
    expect(texts('copies: dolu', 'h2')).toHaveLength(3);
    expect(texts('copies: geri yükleme onayı', 'h3')).toEqual([strings.copies.panel.confirmTitle]);
    expect(texts('copies: silme onayı', 'p')).toContain(strings.copies.deleteWarning);
    expect(texts('copies: satırlar okunuyor', 'p')).toContain(strings.copies.reading);
    expect(texts('copies: satır okunamadı', 'p')).toContain(strings.copies.unreadable);
    expect(texts('copies: geri yüklendi', 'p').some((line) => line.startsWith('Kopyadaki '))).toBe(true);
    expect(texts('copies: silindi', 'p')).toContain(strings.copies.deleted);
    expect(texts('copies: silinemedi', 'p')).toContain(strings.copies.deleteFailed);
  });

  it('defteri okuyan bütün ekranlar dört defterle de taranır; dolu defterlerde içerikleri gelir', () => {
    const fixed: Route['name'][] = ['settings', 'copies', 'sources', 'whatsnew', 'help', 'faq'];
    const wanted = Object.keys(SCREENS).filter((name) => !(fixed as string[]).includes(name));
    for (const [name] of FOUR_JOURNALS) {
      const drawn = WITH_FOUR.filter(([, state]) => state.startsWith(`${name}, `));
      expect([...new Set(drawn.map(([route]) => route))].sort(), name).toEqual([...wanted].sort());
    }
    const at = (state: string) => textOf(rootOf(`dört defter: ${state}`));
    const { trips, lists, record, mark } = strings;
    for (const name of ['örnek', 'kendi yerli', 'yalnızca tarihsiz']) {
      expect(at(`${name}, trip, gezi`), name).not.toContain(trips.notFound);
      expect(at(`${name}, list, liste`), name).not.toContain(lists.notFound);
    }
    for (const name of ['kendi yerli', 'yalnızca tarihsiz']) {
      expect(at(`${name}, record, kendi yerin`), name).not.toContain(record.notFoundTitle);
      expect(at(`${name}, record, kendi yerin`), name).toContain(record.closedNote.tag);
      expect(at(`${name}, ranking, kaleler`), name).toContain('1.Harput Kalesi');
    }
    const undated = Object.values(undatedFull.entries).flatMap(({ visits = [] }) => visits);
    expect(undated.length).toBeGreaterThan(6);
    expect(undated.every((visit) => visit.date === undefined)).toBe(true);
    for (const state of ['journal, Gittiklerim', 'record, yer', 'ranking, kaleler']) {
      expect(at(`yalnızca tarihsiz, ${state}`), state).toContain(mark.unknownDate);
    }
    expect(at('yalnızca tarihsiz, trip, gezi')).toContain(trips.unknownDayLabel);
    expect(at('boş, trips, çizelge')).toContain(trips.empty);
  });

  it('kitap: kapak, sayfalar, anahtarların iki durumu, boş hâller, yazdırmanın sonucu ve ekranın yüklenmesi taramadadır', () => {
    const { book: text, journal, trips, yearSummary } = strings;
    const shown = (state: string) => texts(`bookYear: ${state}`, 'p');
    expect(texts('bookYear: dolu', 'button')).toContain(text.print);
    expect(texts('bookYear: dolu', 'dt')).toHaveLength(6);
    expect(texts('bookYear: dolu', 'li')).toHaveLength(64);
    expect(texts('bookYear: gezili ve notlu', 'h2')).toEqual(['Doğu turu']);
    expect(shown('gezili ve notlu')).toEqual(expect.arrayContaining([MARKS.tripNote, MARKS.visitNote]));
    expect(shown('anahtarların öteki durumu')).toContain(MARKS.companion);
    const checked = (state: string) => descendants(rootOf(state)).filter(({ attrs }) => attrs.role === 'switch').map(({ attrs }) => attrs['aria-checked']);
    for (const [name, full] of [['bookYear', 'gezili ve notlu'], ['bookTrip', 'notlu']]) {
      expect(checked(`${name}: ${full}`), name).toEqual(['true', 'false', 'false']);
      expect(checked(`${name}: anahtarların öteki durumu`), name).toEqual(['false', 'true', 'true']);
      expect(checked(`${name}: dolu`), name).toEqual(['false']);
    }
    // Kendi yerlerinden oluşan kitabın anlatım anahtarı, notu da yoksa hiçbir anahtarı yoktur.
    expect([checked('bookTrip: yalnızca kendi yerin, notlu'), checked('bookTrip: yalnızca kendi yerin, anahtarsız')]).toEqual([['true'], []]);
    expect(texts('bookTrip: yalnızca kendi yerin, anahtarsız', 'button')).toContain(text.print);
    for (const state of ['aralığın dışından gün', 'aralığın dışından gün, en büyük yazı']) {
      expect(textOf(rootOf(`bookTrip: ${state}`)), state).toContain('1 Mayıs 2020 · Elazığ');
    }
    expect(texts('bookTrip: ekranın kodu yüklenemedi', 'p')).toEqual([text.label, '12 – 16 TEMMUZ 2026', text.loadFailed]);
    expect(texts('bookTrip: dolu', 'h2')).toHaveLength(3);
    // Kapağın haritası ve damgaları birer resimdir.
    const pictures = descendants(rootOf('bookTrip: dolu')).filter(({ attrs }) => attrs.role === 'img').map(({ attrs }) => attrs['aria-label']);
    expect(pictures).toEqual([text.tripMapSpoken('Karadeniz 2026', 3), expect.stringMatching(/^Damgalar: /)]);
    expect(texts('bookTrip: uzun adlı, tarihsiz, en büyük yazı', 'h2')).toEqual([trips.unknownDayLabel]);
    expect(texts('bookTrip: kayıtsız', 'p')).toContain(trips.noVisits);
    expect(texts('bookTrip: bulunamadı', 'p')).toContain(trips.notFound);
    expect(texts('bookTrip: okunamayan defter', 'p')).toEqual([text.label, journal.notices['load-failed'], '']);
    expect(texts('bookTrip: ekranın kodu yükleniyor', 'h1')).toEqual(['Karadeniz 2026']);
    expect(shown('bu yıl, boş')).toContain(yearSummary.emptyThisYear);
    expect(shown('geçmiş yıl, boş')).toContain(yearSummary.emptyPastYear);
    expect(shown('önceki kopyadan açılan defter')).toContain(journal.notices['from-previous']);
    expect(shown('okunamayan defter')).toEqual([text.label, journal.notices['load-failed'], '']);
    expect(shown('yazdırma ekranı açıldı')).toContain(text.opened);
    expect(shown('yazdırma ekranı açılamadı')).toContain(text.failed);
    expect(descendants(rootOf('bookYear: yazdırma ekranı açılıyor')).filter(({ attrs }) => attrs['aria-disabled'] === 'true')).toHaveLength(1);
    expect(shown('ekranın kodu yükleniyor')).toEqual([text.label]);
    expect(shown('ekranın kodu yüklenemedi')).toEqual([text.label, text.loadFailed]);
  });

  it('paylaşım kartı: görsel, hazırlanma, hata, boş hâller ve ekranın yüklenmesi taramadadır', () => {
    const { card: text, journal, trips, yearSummary } = strings;
    const shown = (state: string) => texts(state, 'p');
    for (const card of ['cardMap', 'cardYear', 'cardTrip']) {
      for (const state of ['dolu', 'önceki kopyadan açılan defter', 'kaydetme kapalı'].map((name) => `${card}: ${name}`)) {
        const [image] = descendants(rootOf(state)).filter(({ tag }) => tag === 'img');
        expect(image.attrs.alt, state).toMatch(/ kartı: \d+ .+, \d+ (?:damga|lezzet)\.$/);
        expect(texts(state, 'button'), state).toContain(text.share);
      }
      expect(shown(`${card}: çizilemedi`)).toEqual([text.failed]);
      expect(texts(`${card}: çizilemedi`, 'button')).toContain(text.retry);
      expect(shown(`${card}: önceki kopyadan açılan defter`)).toContain(journal.notices['from-previous']);
      expect(shown(`${card}: kaydetme kapalı`)).toContain(journal.notices['migration-blocked']);
    }
    expect(shown('cardMap: görsel verildi')).toContain(strings.share.shared);
    expect(shown('cardMap: görsel verilemedi')).toContain(strings.share.menuFailed);
    expect(descendants(rootOf('cardMap: menü açık')).filter(({ attrs }) => attrs['aria-disabled'] === 'true').map(textOf)).toEqual([text.share]);
    expect(texts('cardYear: dolu', 'label')).toEqual([text.yearLabel]);
    expect(texts('cardTrip: dolu', 'label')).toEqual([text.tripLabel]);
    expect(shown('cardMap: hazırlanıyor')).toContain(text.drawing);
    expect(shown('cardMap: boş')).toEqual([strings.share.empty]);
    expect(shown('cardMap: okunamayan defter')).toEqual([journal.notices['load-failed'], '']);
    expect(shown('cardMap: ekranın kodu yükleniyor')).toEqual([]);
    expect(shown('cardMap: ekranın kodu yüklenemedi')).toEqual([text.failed]);
    expect(shown('cardYear: bu yıl, boş')).toEqual([yearSummary.emptyThisYear]);
    expect(shown('cardYear: geçmiş yıl, boş')).toEqual([yearSummary.emptyPastYear]);
    expect(shown('cardTrip: kayıtsız')).toEqual([trips.noVisits]);
    expect(shown('cardTrip: bulunamadı')).toEqual([trips.notFound]);
  });

  it('paylaşma ve dışa aktarma girişleri, kaydı olan ekranlarda taramadadır; kaydı olmayanda yoktur', () => {
    const { card, book, exports: text } = strings;
    const entries: string[] = [card.fromMap, card.fromSection, text.pointsSection.share, book.fromSection, text.title];
    const shown = (state: string) => texts(state, 'a').filter((name) => entries.includes(name));
    expect(shown('map: dolu defter')).toEqual([card.fromMap]);
    expect(shown('year: bu yıl, hedefsiz')).toEqual([card.fromSection, text.pointsSection.share, book.fromSection]);
    expect(shown('trip: tarihli')).toEqual([card.fromSection, text.pointsSection.share, book.fromSection]);
    for (const state of ['itinerary: kendi yerin durakta', 'tripRoute: altı durak, biri gidilmiş', 'list: dolu', 'list: Kendi yerlerin']) {
      expect(shown(state), state).toEqual([text.pointsSection.share]);
    }
    expect(shown('settings: ayarlar okundu')).toEqual([text.title]);
    for (const state of ['map: boş defter', 'map: il ve komşuları', 'year: bu yıl, boş', 'trip: kayıtsız', 'tripRoute: boş, uzun adlı', 'list: boş', 'itinerary: okunamayan defter']) {
      expect(shown(state), state).toEqual([]);
    }
  });

  it('dışa aktarma: iki bölüm, anahtarların iki durumu, uyarı, boş hâller, sonuçlar ve ekranın yüklenmesi taramadadır', () => {
    const { exports: text, share: shareText, journal, settings, importPlaces } = strings;
    const at = (state: string) => `export: ${state}`;
    const checked = (state: string) => descendants(rootOf(at(state))).filter(({ attrs }) => attrs.role === 'switch').map(({ attrs }) => attrs['aria-checked']);
    const off = (state: string) => descendants(rootOf(at(state))).filter(({ attrs }) => attrs.disabled !== undefined || attrs['aria-disabled'] === 'true').map(textOf);
    expect(texts(at('dolu'), 'h2')).toEqual([tableSection.label, pointsSection.label, importPlaces.section.label]);
    expect(texts(at('dolu'), 'label')).toEqual([pointsSection.setLabel]);
    expect(texts(at('dolu'), 'option')).toEqual(expect.arrayContaining(['Gittiklerim', 'Ekim: rota', 'Çocuklarla']));
    expect(texts(at('dolu'), 'p')).toContain(tableSection.namedText);
    for (const state of ['rota kümesi', 'anahtarların öteki durumu']) {
      expect(texts(at(state), 'p'), state).toContain(pointsSection.ownWarning);
    }
    expect([checked('rota kümesi'), checked('anahtarların öteki durumu')]).toEqual([['true', 'false', 'false'], ['false', 'true', 'true']]);
    expect(textOf(rootOf(at('rota kümesi, kapandı notlarıyla')))).toContain(text.points.skipped.closed(2));
    expect(off('girecek nokta yok')).toEqual([pointsSection.share]);
    expect(off('menü açık')).toEqual([tableSection.share, pointsSection.share]);
    expect(texts(at('boş'), 'p').filter((line) => line === shareText.empty)).toHaveLength(2);
    expect(texts(at('önceki kopyadan açılan defter'), 'p')).toContain(journal.notices['from-previous']);
    const title = settings.title.toUpperCase();
    expect(texts(at('okunamayan defter'), 'p')).toEqual([title, journal.notices['load-failed'], '']);
    expect([texts(at('yükleniyor'), 'p'), texts(at('ekranın kodu yükleniyor'), 'p')]).toEqual([[title], [title]]);
    expect(texts(at('ekranın kodu yüklenemedi'), 'p')).toEqual([title, shareText.failed]);
    expect(texts(at('tablo verildi'), 'p')).toContain(shareText.shared);
    expect(texts(at('noktalar verilemedi'), 'p')).toContain(shareText.menuFailed);
    // İçe almanın bölümü: okunurken, hatada ve kaydetme kapalıyken.
    const { section, errors } = importPlaces;
    expect([texts(at('dosya okunuyor'), 'p').at(-1), off('dosya okunuyor')]).toEqual([section.reading, [section.choose]]);
    for (const [state, error] of [
      ['GPX olmayan dosya', 'not-gpx'],
      ['bozuk dosya', 'malformed'],
      ['noktasız dosya', 'no-points'],
      ['yalnızca izli dosya', 'tracks-only'],
      ['çok noktalı dosya', 'too-many-points'],
      ['çok büyük dosya', 'too-large'],
    ] as const) {
      expect(texts(at(state), 'p').at(-1), state).toBe(errors[error]);
    }
    expect([texts(at('boş'), 'button').includes(section.choose), texts(at('kaydetme kapalı'), 'button').includes(section.choose)]).toEqual([true, false]);
    expect(texts(at('kaydetme kapalı'), 'p').at(-1)).toBe(section.blocked);
    const results = ['içe alınanlarla', 'içe alınanlarla, en büyük yazı', 'içe alınanlarla, silinecek yer kalmadı', 'dolu'].map((state) => texts(at(state), 'a').includes(importPlaces.showAdded(2)));
    expect(results).toEqual([true, true, false, false]);
  });

  it('içe alma: her türden satır, seçim, sınır, sonuç, geri alma ve boş hâller taramadadır', () => {
    const { importPlaces: text, exports: exported, share: shareText, journal, ownPlace } = strings;
    const at = (state: string) => `import: ${state}`;
    const boxesOf = (state: string) => descendants(rootOf(at(state))).filter(({ attrs }) => attrs.role === 'checkbox');
    const checked = (state: string) => boxesOf(state).filter(({ attrs }) => attrs['aria-checked'] === 'true').length;
    const buttons = (state: string) => texts(at(state), 'button');
    const shown = (state: string) => texts(at(state), 'p');
    expect([boxesOf('liste').length, checked('liste'), checked('mekân, hepsi seçili'), checked('seçim yok')]).toEqual([7, 2, 6, 0]);
    expect(shown('liste')[0]).toBe('KAYDETTİKLERİM.GPX · 7 NOKTA');
    for (const note of [text.inAtlas, text.inOwn, text.near('120 m', 'x'.repeat(80)), text.atBorder, text.outside]) {
      expect(textOf(rootOf(at('liste'))), note).toContain(note);
    }
    expect([buttons('liste').includes(text.add(2)), buttons('seçim yok').includes(text.add(0))]).toEqual([true, true]);
    expect([buttons('tek nokta').includes(text.add(1)), shown('tek nokta')[0]]).toEqual([true, 'KAYDETTİKLERİM.GPX · 1 NOKTA']);
    expect([boxesOf('hiçbiri eklenemez').map(({ attrs }) => attrs.disabled !== undefined), buttons('hiçbiri eklenemez').includes(text.add(0))]).toEqual([[true], true]);
    expect(boxesOf('önceki kopyadan açılan defter')).toHaveLength(7);
    expect(buttons('uzun liste')).toContain(text.showMore(60));
    expect([shown('yeri kalmayan seçim').includes(text.limit(500, 10)), checked('yeri kalmayan seçim')]).toEqual([true, 10]);
    expect(boxesOf('yeri kalmayan seçim').filter(({ attrs }) => attrs['aria-disabled'] === 'true')).toHaveLength(50);
    expect([shown('dolu defter').includes(ownPlace.limit(500)), checked('dolu defter')]).toEqual([true, 0]);
    expect([texts(at('sonuç'), 'h2'), buttons('sonuç').includes(text.undo(2))]).toEqual([[text.added(2)], true]);
    expect(buttons('sonuç, silinecek yer kalmadı').some((label) => label.includes('geri al'))).toBe(false);
    expect(shown('geri alındı')).toContain(text.undone(9, 0));
    expect(shown('geri alındı, kalanlarla')).toContain(text.undone(7, 2));
    expect([shown('dosyasız'), texts(at('dosyasız'), 'a').includes(exported.title)]).toEqual([[text.noFile], true]);
    expect(shown('kaydetme kapalı')).toEqual([journal.notices['migration-blocked']]);
    expect([shown('okunamayan defter'), shown('yükleniyor'), shown('ekranın kodu yükleniyor')]).toEqual([[journal.notices['load-failed'], ''], [], []]);
    expect(shown('ekranın kodu yüklenemedi')).toEqual([shareText.failed]);
  });

  it('sıralama: soru, sonuç, silme onayı, engeller ve kapsam seçimi taramadadır', () => {
    const { ranking: text, lists } = strings;
    const names = (state: string) => texts(`ranking: ${state}`, 'button').filter(Boolean);
    expect(texts('ranking: soru', 'h1')).toEqual([text.question]);
    expect(names('soru').slice(-2)).toEqual([text.equal, text.later]);
    expect(texts('ranking: yarım', 'button')).toEqual(expect.arrayContaining([text.showAll, text.resume, text.delete, text.askAgain]));
    expect(texts('ranking: yarım', 'p')).toContain(text.waiting(2));
    expect(names('tamam')).toEqual([...Array.from({ length: 5 }, () => text.askAgain), text.delete]);
    expect(textOf(rootOf('ranking: tamam'))).not.toContain('sırada değil');
    expect(texts('ranking: silme onayı', 'p')).toContain(text.deleteWarning);
    for (const state of ['tek aday', 'boş']) {
      expect(texts(`ranking: ${state}`, 'p'), state).toContain(text.obstacles.few);
      expect(names(state), state).toEqual([]);
    }
    expect(names('kaydetme kapalı')).toEqual([]);
    expect(texts('ranking: yarım, en büyük yazı', 'li')).toHaveLength(10);
    expect(texts('ranking: bütün sıra', 'h2')).toEqual([text.currentLabel]);
    expect(texts('ranking: bütün sıra', 'li')).toHaveLength(11);
    expect(texts('ranking: yeri yeniden sorulan', 'h1')).toEqual([text.question]);
    for (const state of ['ranking: kendi yerinle, soru', 'listRanking: soru']) {
      expect(texts(state, 'h1'), state).toEqual([text.question]);
      expect(texts(state, 'span').some((line) => line.startsWith(`${ownText.tag} · `)), state).toBe(true);
    }
    expect(texts('ranking: kendi yerinle, sonuç', 'li')).toHaveLength(3);
    expect(texts('listRanking: yarım, en büyük yazı', 'p')).toContain(text.waiting(1));
    expect(texts('listRanking: silme onayı', 'p')).toContain(text.deleteWarning);
    expect(texts('listRanking: tek aday', 'p')).toContain(text.obstacles.few);
    expect(texts('listRanking: kaydetme kapalı', 'li')).toHaveLength(2);
    expect(texts('listRanking: kaydetme kapalı', 'button').filter(Boolean)).toEqual([]);
    expect(texts('listRanking: karışık, sırası var', 'p')).toContain(text.obstacles.mixed);
    expect(texts('listRanking: bulunamadı', 'p')).toContain(lists.notFound);
    expect(texts('lists: sıralamalarla', 'a')).toContain("Kaleler13 kaydın 4'ü sıralı");
    expect(texts('sıralama kapsamı: tür ve listeler', 'button').some((name) => name.startsWith('Kaleler'))).toBe(true);
    expect(texts('sıralama kapsamı: tür ve listeler', 'p')).toEqual(expect.arrayContaining(Object.values(text.obstacles)));
    expect(texts('list: dolu', 'p')).toContain(text.obstacles.mixed);
  });

  it('liste karesinin yanında her yerde bir ad yazar; kare ekran okuyucudan gizlidir', () => {
    const swatches = ALL.flatMap(([, root]) => descendants(root)).filter(
      ({ attrs }) => /\bbg-list-/.test(attrs.class ?? '') || (attrs.class ?? '').includes('border border-ink-muted'),
    );
    const isSwatch = ({ attrs }: Element) => /\bsize-4\.5\b/.test(attrs.class ?? '');
    expect(swatches.filter(isSwatch).length).toBeGreaterThan(60);
    for (const swatch of swatches.filter(isSwatch)) {
      expect(swatch.attrs['aria-hidden']).toBe('true');
      const owner = ancestor(swatch, ({ tag }) => ['a', 'button', 'label', 'h1'].includes(tag));
      expect(owner && textOf(owner).trim()).toBeTruthy();
    }
  });

  it('Yarışma: giriş, üç türden soru, yanıtlar ve bitiş taramadadır', () => {
    const { quiz } = strings;
    expect(texts('quiz: giriş, gidilen il az', 'p')).toContain(quiz.visitedLocked);
    expect(texts('quiz: giriş, en iyi sonuçla', 'p')).toContain(quiz.best(8));
    for (const { kind } of QUIZ_KINDS) {
      expect(texts(`quiz: soru, ${kind}`, 'h1')[0], kind).toContain(quiz.questions[kind]);
      expect(texts(`quiz: soru, ${kind}`, 'button').includes(quiz.skip), kind).toBe(kind === 'il');
      const labels = (state: string) => texts(`quiz: yanıt, ${kind}, ${state}`, 'button').filter((label) => /doğrusu bu$|senin yanıtın$/.test(label)).length;
      expect([labels('yanlış'), labels('doğru')], kind).toEqual([2, 1]);
      expect(texts(`quiz: yanıt, ${kind}, yanlış`, 'button').at(-1), kind).toMatch(/^(Sonraki soru|Sonucu gör)$/);
    }
    expect(texts('quiz: bitiş', 'h1')).toEqual(['7/10']);
    expect(texts('quiz: bitiş', 'li')).toHaveLength(10);
    expect(texts('quiz: okunamayan defter', 'p')).toEqual([strings.journal.notices['load-failed'], '']);
    const chosen = descendants(rootOf('quiz: giriş, Gittiğim iller seçili')).filter(({ attrs }) => attrs['aria-pressed'] === 'true');
    expect(chosen.map(textOf)).toEqual([quiz.scopes.visited]);
    expect(texts('quiz: giriş, en büyük yazı', 'p')).toEqual(expect.arrayContaining([quiz.visitedLocked, quiz.best(10)]));
    expect(texts('quiz: giriş, kaydetme kapalı', 'button')).toContain(quiz.start);
    expect(texts('quiz: son sorunun yanıtı', 'button')).toContain(quiz.finish);
    expect(texts('quiz: bitiş, yeni en iyi', 'p')).toContain(quiz.newBest);
    expect(texts('quiz: bitiş, sıfır doğru, en büyük yazı', 'h1')).toEqual(['0/10']);
  });

  it('İstatistik’in bölümleri ikinci düzey başlıktır', () => {
    const { stats } = strings;
    const headings = (state: string) => texts(`stats: ${state}`, 'h2');
    const all = [stats.yearsLabel, stats.regionsLabel, stats.placeKindsLabel, stats.foodCategoriesLabel, stats.topProvincesLabel];
    expect(headings('dolu')).toEqual(all);
    expect(headings('yalnızca tarihsiz ziyaretler')).toEqual(all);
    expect(['boş defter', 'yükleniyor', 'okunamayan defter'].flatMap(headings)).toEqual([]);
    expect(texts('stats: boş defter', 'p')).toEqual([stats.empty]);
  });

  it('Süzgeçler sayfasının durumları birlikte bütün grupları ve bütün çipleri gösterir', () => {
    const labels = new Set<string>();
    const chips = new Set<string>();
    for (const [state] of FILTER_SHEETS) {
      for (const item of descendants(sheetOf(state))) {
        if (item.tag === 'p') {
          labels.add(textOf(item));
        } else if (item.attrs['aria-pressed'] !== undefined) {
          chips.add(textOf(item));
        }
      }
    }
    const { search, sections, placeKinds, foodCategories } = strings;
    expect([...labels]).toEqual(
      expect.arrayContaining([
        ...['İL VE İLÇE', 'TÜR', 'YER TÜRÜ', 'LEZZET TÜRÜ', 'DURUM', 'TESCİL', 'MEVSİM VE PRATİK BİLGİ'],
        search.districtNote,
      ]),
    );
    expect([...chips]).toEqual(
      expect.arrayContaining([
        ...[sections.gezilecek, sections.lezzetler, sections.mekanlar, placeKinds.kale, foodCategories.yemek],
        ...['Gittim', 'Gitmedim', 'İstiyorum', 'Coğrafi işaretli', 'Menşe adı', 'Mahreç işareti', 'Geleneksel ürün adı'],
        'Tescilsiz',
        ...['Bu ay', 'Ücretsiz', 'Müzekart geçer', 'Çocukla', 'Erişilebilir'].map((name) => `${name} · 1 kayıt`),
      ]),
    );
    const lastButtons = ['bütün çipler, hepsi', 'bütün çipler, yer'].map((state) => {
      const buttons = descendants(sheetOf(state)).filter(({ tag }) => tag === 'button');
      return buttons.slice(-2).map(textOf);
    });
    expect(lastButtons).toEqual([[search.reset, search.emptyTitle], [search.reset, search.showResults(128)]]);
  });
});

// Süzgeçler sayfasının yalnızca kendisi.
const sheetOf = (state: string) =>
  descendants(rootOf(`Süzgeçler sayfası: ${state}`)).find(({ tag }) => tag === 'dialog') as Element;

// Taramada karşılığı bulunan istisnalar; karşılığı kalmayan listede durmasın.
function usedExceptions(scan: (root: Element, used: Set<string>) => string[], cases = ALL): string[] {
  const used = new Set<string>();
  cases.forEach(([, root]) => scan(root, used));
  return [...used].sort();
}

// Haritalar, Rotam, durak seçimi ve Yol üstü.
const MAP_CASES = ALL.filter(([state]) => /harita|^map: |^itinerary: |^tripRoute: |^corridor: |^durak seçimi|Yol üstü/.test(state));

describe('dokunma hedefi', () => {
  it.each(ALL)('%s: her düğme, bağlantı ve form alanı en az 48 piksellik hedef sınıfı taşır', (_state, root) => {
    expect(touchProblems(root)).toEqual([]);
  });

  it.each(ALL)('%s: kısa yazılı düğme ve bağlantı en az 48 piksel genişliktedir', (_state, root) => {
    expect(widthProblems(root)).toEqual([]);
  });

  it.each(ALL)('%s: haritadaki iki işaretin merkezi 48 pikselden yakın değildir', (_state, root) => {
    expect(markDistanceProblems(root)).toEqual([]);
  });

  it('en çok beş istisna vardır; her birinin nedeni yazılıdır ve ekranda karşılığı vardır', () => {
    expect(TOUCH_EXCEPTIONS.length).toBeLessThanOrEqual(5);
    for (const { name, reason } of TOUCH_EXCEPTIONS) {
      expect(reason.length, name).toBeGreaterThan(20);
    }
    expect(usedExceptions(touchProblems)).toEqual(TOUCH_EXCEPTIONS.map(({ name }) => name).sort());
  });

  it('harita ve güzergâh parçalarında tek istisna Harita sekmesindeki illerdir; işaretlerin istisnası yoktur', () => {
    expect(MAP_CASES.length).toBeGreaterThan(20);
    expect(usedExceptions(touchProblems, MAP_CASES)).toEqual(['Haritadaki il']);
    const marks = MAP_CASES.flatMap(([, root]) => mapMarks(root));
    expect(marks.length).toBeGreaterThan(30);
    expect(marks.filter((mark) => [...TOUCH_EXCEPTIONS, ...TEXT_EXCEPTIONS].some(({ matches }) => matches(mark)))).toEqual([]);
  });
});

// Boş kalan değerin ekrana ya da okunuşa düşmüş izi.
const MISSING_VALUE = /undefined|\bNaN\b|\bnull\b|Invalid Date/;

describe('adlar ve başlıklar', () => {
  it.each(ALL)('%s: adsız düğme, bağlantı, form alanı ve ne gizli ne adlı çizim yok', (_state, root) => {
    expect(nameProblems(root)).toEqual([]);
  });

  it.each(ALL)('%s: tür adı yazıda geçmiyorsa simge türün adını taşır', (_state, root) => {
    expect(kindIconProblems(root)).toEqual([]);
  });

  it('Yakınımda, Ara, Defterim ve mekân satırlarında simge adlıdır', () => {
    for (const state of ['nearby: konum var', 'search: il ve kayıt sonuçları', 'journal: Gittiklerim', 'province: Elazığ mekanlar']) {
      const icons = kindIcons(rootOf(state));
      expect(icons.length, state).toBeGreaterThan(0);
      for (const { icon, kind } of icons) {
        expect(icon.attrs['aria-label'], state).toBe(kind);
      }
    }
  });

  it.each(FILTER_SHEETS)('Süzgeçler sayfası, %s: h2 ile başlar; her çip adlı bir gruptadır, simgesi gizlidir, türü yazıdadır', (state) => {
    const items = descendants(sheetOf(state));
    expect(items.find(({ tag }) => /^h\d$/.test(tag))?.tag).toBe('h2');
    const groups = items.filter(({ attrs }) => attrs.role === 'group');
    expect(groups.length).toBeGreaterThanOrEqual(2);
    expect(new Set(groups.map(({ attrs }) => attrs['aria-label']?.trim() || 'adsız')).size).toBe(groups.length);
    expect(groups.map(({ attrs }) => attrs['aria-label']?.trim() || 'adsız')).not.toContain('adsız');
    const chips = items.filter(({ attrs }) => attrs['aria-pressed'] !== undefined);
    expect(chips.every((chip) => chip.parent !== null && groups.includes(chip.parent))).toBe(true);
    const icons = chips.flatMap(kindIcons);
    // Simge yalnızca yer ve lezzet türü çiplerindedir.
    expect(icons.length > 0).toBe(/yer|lezzet/.test(state));
    for (const { icon, kind } of icons) {
      expect(icon.attrs['aria-hidden']).toBe('true');
      expect(textOf(icon.parent as Element)).toBe(kind);
    }
  });

  it.each(ALL)('%s: hiçbir yazıda ve okunuşta eksik değerin izi yok', (_state, root) => {
    const shown = [root, ...descendants(root)].flatMap(({ attrs, children }) => [...Object.values(attrs), ...children.filter((child) => typeof child === 'string')]);
    expect(shown.filter((text) => MISSING_VALUE.test(text))).toEqual([]);
  });

  it.each(FULL)('%s: tek h1 vardır, başlık düzeyi atlanmaz', (_state, root) => {
    expect(headingProblems(root)).toEqual([]);
  });
});

describe('yazı boyu', () => {
  it.each(ALL)('%s: yazı taşıyan öğede sabit yükseklik ve satır kırmama yok', (_state, root) => {
    expect(textProblems(root)).toEqual([]);
  });

  it.each(FULL)('%s: alt gezinme etiketleri ölçeklenmeyen yazı boyunu kullanır', (_state, root) => {
    expect(navProblems(root)).toEqual([]);
  });

  it('istisnaların nedeni yazılıdır ve ekranda karşılığı vardır', () => {
    for (const { name, reason } of TEXT_EXCEPTIONS) {
      expect(reason.length, name).toBeGreaterThan(20);
    }
    expect(usedExceptions(textProblems)).toEqual(TEXT_EXCEPTIONS.map(({ name }) => name).sort());
  });

  it('harita ve güzergâh parçaları yeni istisna istemez: liste satırları, bölüm sekmeleri ve alttan açılan sayfa', () => {
    expect(usedExceptions(textProblems, MAP_CASES)).toEqual([
      'Alttan açılan sayfa',
      'Liste satırının etiketleri',
      'İl sayfasının bölüm sekmeleri',
    ]);
  });
});

describe('taramaların kendisi eksikleri yakalar', () => {
  const scan = (scanner: (root: Element) => string[], markup: string) => scanner(parseMarkup(markup));

  it('hedef sınıfı olmayan öğe; ön ekli ya da içteki öğedeki sınıf sayılmaz', () => {
    for (const name of TOUCH_CLASSES) {
      expect(scan(touchProblems, `<button class="flex ${name}">Aç</button>`)).toEqual([]);
    }
    const bad = [
      '<button class="flex h-8">Aç</button>',
      '<a href="#/"><span class="min-h-touch">Aç</span></a>',
      '<input type="text" class="w-full"/>',
      '<textarea class="p-3"></textarea>',
      '<select class="min-h-touch-minimum"></select>',
      '<label class="flex"><input type="checkbox" class="size-5"/>Kutu</label>',
      '<input type="file" class=""/>',
    ];
    for (const markup of bad) {
      expect(scan(touchProblems, markup), markup).toHaveLength(1);
    }
  });

  it('genişliği yalnızca kısa yazısından gelen düğme ve bağlantı', () => {
    for (const markup of ['<button class="min-h-touch">Yenile</button>', '<a href="#/" class="min-h-touch-min min-w-0"><span>DHA</span></a>']) {
      expect(scan(widthProblems, markup), markup).toHaveLength(1);
    }
    const good = [
      '<button class="min-h-touch min-w-touch-min">Yenile</button>',
      '<button class="min-h-touch px-3.5">5 km</button>',
      '<button class="min-h-touch">Yeniden dene</button>',
    ];
    for (const markup of good) {
      expect(scan(widthProblems, markup), markup).toEqual([]);
    }
  });

  it('birbirine yakın iki harita işareti', () => {
    const map = (left: number) =>
      `<div style="aspect-ratio:312 / 250"><button style="left:50%;top:50%">A</button><button style="left:${left}%;top:50%">B</button></div>`;
    expect(scan(markDistanceProblems, map(65.3))).toHaveLength(1);
    expect(scan(markDistanceProblems, map(65.4))).toEqual([]);
    // 30 piksel uzaklık, çapraz da.
    expect(scan(markDistanceProblems, map(50 + (30 / 312) * 100))).toHaveLength(1);
    expect(scan(markDistanceProblems, map(50).replace('left:50%;top:50%">B', 'left:56.8%;top:58.5%">B'))).toHaveLength(1);
  });

  it('adsız ve hedef sınıfı olmayan harita işareti', () => {
    const mark = (attrs: string) => `<div style="aspect-ratio:312 / 250"><button style="left:50%;top:50%" ${attrs}><span><svg aria-hidden="true"></svg></span></button></div>`;
    const good = mark('class="absolute min-h-touch-min min-w-touch-min" aria-label="14 kayıt, yaklaş"');
    expect(mapMarks(parseMarkup(good))).toHaveLength(1);
    expect([scan(nameProblems, good), scan(touchProblems, good)]).toEqual([[], []]);
    expect(scan(nameProblems, mark('class="min-h-touch-min min-w-touch-min"'))).toHaveLength(1);
    expect(scan(touchProblems, mark('class="absolute size-pin" aria-label="14 kayıt, yaklaş"'))).toHaveLength(1);
  });

  it('adsız öğe ve çizim', () => {
    const bad = [
      '<button><svg aria-hidden="true"></svg></button>',
      '<a href="#/"><span aria-hidden="true">Aç</span></a>',
      '<button aria-labelledby="yok"></button>',
      '<button aria-label=" ">Aç</button>',
      '<input type="search" placeholder="Ara"/>',
      '<svg></svg>',
      '<svg aria-label="Kale"></svg>',
      '<svg role="img"></svg>',
      '<img src="blob:a"/>',
      '<img src="blob:a" alt=" "/>',
      '<svg role="img" aria-label="Harita"><a href="#/" aria-label="Adana"></a></svg>',
    ];
    for (const markup of bad) {
      expect(scan(nameProblems, markup), markup).toHaveLength(1);
    }
    const good = [
      '<a href="#/"><svg role="img" aria-label="Kale"></svg></a>',
      '<h2 id="b">Başlık</h2><button aria-labelledby="b"></button>',
      '<label for="a">Not</label><textarea id="a"></textarea>',
      '<label><input type="checkbox"/>Kutu</label>',
      '<div aria-hidden="true"><svg></svg></div>',
      '<img src="blob:a" alt="Haritam kartı"/>',
    ];
    for (const markup of good) {
      expect(scan(nameProblems, markup), markup).toEqual([]);
    }
  });

  it('gizli tür simgesinin türü yazıda yoksa', () => {
    const icon = (attrs: string) => `<svg ${attrs}><path d="${kindIconPath()}"></path></svg>`;
    expect(scan(kindIconProblems, `<a href="#/">${icon('aria-hidden="true"')}<span>Kale · Merkez</span></a>`)).toEqual([]);
    expect(scan(kindIconProblems, `<a href="#/">${icon('aria-hidden="true"')}<span>Merkez</span></a>`)).toHaveLength(1);
    expect(scan(kindIconProblems, `<a href="#/">${icon('role="img" aria-label="Cami"')}<span>Kale</span></a>`)).toHaveLength(1);
  });

  it('eksik, fazla ya da atlanmış başlık', () => {
    const bad = ['<p>Yazı</p>', '<h1>A</h1><h1>B</h1>', '<h2>A</h2><h1>B</h1>', '<h1>A</h1><h3>B</h3>', '<h1>A</h1><dialog><h3>B</h3></dialog>', '<h1>A</h1><dialog><h1>B</h1></dialog>'];
    for (const markup of bad) {
      expect(scan(headingProblems, markup), markup).not.toEqual([]);
    }
    expect(scan(headingProblems, '<h1>A</h1><h2>B</h2><h3>C</h3><h2>D</h2><dialog><h2>E</h2></dialog>')).toEqual([]);
  });

  it('yazıyı kesen ya da taşıran sınıf', () => {
    const bad = ['h-8', 'h-[30px]', 'h-touch', 'max-h-10', 'size-touch', 'supports-[height:1dvh]:max-h-[85dvh]', 'whitespace-nowrap', 'truncate'];
    for (const name of bad) {
      expect(scan(textProblems, `<p class="${name}">Yazı</p>`), name).toHaveLength(1);
    }
    expect(scan(textProblems, '<p style="color:red;height:20px">Yazı</p>')).toHaveLength(1);
    expect(scan(textProblems, '<p class="min-h-touch h-auto">Yazı</p><i class="h-1"></i>')).toEqual([]);
  });
});

function kindIconPath(): string {
  const [{ icon }] = kindIcons(record('yer', PLACE));
  return descendants(icon)[0].attrs.d;
}
