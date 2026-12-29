// Yakınımda, Ara ve Yol üstü: sonuç sayısının (ilk sayı dahil) ekran okuyucuya duyurulması, "Süzgeçleri sıfırla"dan ve aramayı temizledikten
// sonraki odak. Geziler, Rotam, Listelerim, kendi yerin, kapandı notu, sıralama ve yarışma: dokunuştan sonra odağın yeri. Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır; ekran okuyucunun okuyuşu telefonda denenir.
import { act, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, page, type FakeNode } from './dom.testHelper';
import { atlasByPlate } from '../data/atlas/index.ts';
import { provinces } from '../data/provinces';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL, journalWith } from '../lib/journal/sampleJournal.testHelper';
import { JournalViewProvider } from '../lib/journalViewState';
import { FROM_FIRST } from '../lib/itinerary.sample.testHelper';
import { IDLE_STATE, createLocationController, type LocationController, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import type { LocationSource } from '../lib/location/source';
import { MapViewProvider, createMapViewStore } from '../lib/mapViewState';
import { suggestChain } from '../lib/corridor';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { OwnDraftProvider } from '../lib/ownDrafts';
import { EMPTY_PREFS } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import { QUIZ_LENGTH } from '../lib/quiz';
import type { QuizGame } from '../lib/quizGame';
import { SAMPLE_ROUND, gameAtKind, optionFor, playedGame, sampleRandom } from '../lib/quizGame.testHelper';
import { QuizProvider, createQuizStore } from '../lib/quizState';
import { DEFAULT_ATLAS_FILTERS, type AtlasFilters } from '../lib/searchFilters';
import { ROW_STEP, SearchProvider, createSearchStore } from '../lib/searchState';
import { strings } from '../strings';
import { MarkSheetProvider } from '../components/MarkSheet';
import { CorridorScreen } from './CorridorScreen';
import { ItineraryScreen } from './ItineraryScreen';
import { ListScreen } from './ListScreen';
import { ListsScreen } from './ListsScreen';
import { NearbyScreen } from './NearbyScreen';
import { OwnPlaceScreen } from './OwnPlaceScreen';
import { QuizScreen } from './QuizScreen';
import { RankingScreen } from './RankingScreen';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';
import { TripScreen } from './TripScreen';
import { TripsScreen } from './TripsScreen';

let cleanup: (() => void)[] = [];

beforeEach(() => {
  // Yakınımda'daki günün kaydı tarihe bağlıdır.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
  page.activeElement = page.body;
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

const ELAZIG = { lat: 38.6748, lon: 39.2225 };
// Türkiye'den binlerce kilometre uzak: hiçbir yarıçapta kayıt yoktur.
const FAR = { lat: 0, lon: 0 };

function show(node: ReactNode) {
  cleanup.push(mount(<JournalProvider initialState={readyState(EMPTY_JOURNAL)}>{node}</JournalProvider>));
}

function showNearby(
  origin = ELAZIG,
  patch: Partial<LocationState> = {},
  // Konum hazır verilen testlerde kaynak hiç çağrılmaz.
  source = {} as LocationSource,
): LocationController {
  const controller = createLocationController({
    source,
    initialState: { ...IDLE_STATE, status: 'ready', position: { ...origin, accuracy: 12, at: 0 }, ...patch },
  });
  controller.init = () => Promise.resolve();
  show(
    <LocationProvider controller={controller}>
      <NearbyScreen />
    </LocationProvider>,
  );
  return controller;
}

function showSearch(query: string, filters: Partial<AtlasFilters>) {
  const store = createSearchStore({ query, filters: { ...DEFAULT_ATLAS_FILTERS, ...filters } });
  show(
    <SearchProvider store={store}>
      <SearchScreen />
    </SearchProvider>,
  );
  return store;
}

const all = (matches: (node: FakeNode) => boolean) => page.descendants().filter(matches);
const live = () => all((node) => node.attributes.get('aria-live') === 'polite');

// Düğme yazısıyla ya da (yazısı yoksa) aria-label'ıyla bulunur.
function tap(text: string) {
  const [target, ...others] = all(
    (node) => node.nodeName === 'BUTTON' && (node.attributes.get('aria-label') ?? node.textContent) === text,
  );
  expect(others, text).toEqual([]);
  return act(async () => {
    target.focus();
    target.dispatch('click');
  });
}

// Bölgenin yazısını taşıyan düğümü izler: her yazma sayılır, aynı metnin yeniden yazılması da.
function countWrites(region: FakeNode): () => number {
  const text = region.descendants().find((node) => node.nodeType === 3) as FakeNode;
  let value = text.nodeValue;
  let writes = 0;
  Object.defineProperty(text, 'nodeValue', {
    get: () => value,
    set: (next: string) => {
      value = next;
      writes += 1;
    },
  });
  return () => {
    // Düğüm yerinde kalmazsa sayaç hiçbir şey görmezdi.
    expect(region.contains(text)).toBe(true);
    return writes;
  };
}

describe('ilk sonuç sayısının duyurulması', () => {
  it('Yakınımda: bölge konumdan önce de belgededir ve boştur; konum gelince aynı bölge sayıyı yazar', async () => {
    const locate = vi.fn(() => Promise.resolve({ ...ELAZIG, accuracy: 12, at: 0 }));
    const controller = showNearby(ELAZIG, { status: 'prompt', position: null }, { check: () => Promise.resolve('granted'), locate });
    const [region, ...others] = live();
    expect(others).toEqual([]);
    expect(region.textContent).toBe('');
    await tap(strings.nearby.prompt.action);
    expect(locate).toHaveBeenCalledTimes(1);
    expect(live()).toHaveLength(1);
    expect(live()[0] === region).toBe(true);
    expect(region.textContent).toMatch(/^20 KM İÇİNDE [1-9]\d* KAYIT$/);
    // Aynı yerde yenilenen konum sayıyı değiştirmez.
    const writes = countWrites(region);
    await act(() => controller.refresh());
    expect(locate).toHaveBeenCalledTimes(2);
    expect(writes()).toBe(0);
  });

  it('Ara: bölge yazmadan önce de belgededir ve boştur; ilk sorguda aynı bölge sayıyı yazar', () => {
    const store = showSearch('', {});
    const [region, ...others] = live();
    expect(others).toEqual([]);
    expect(region.textContent).toBe('');
    act(() => store.setQuery('kofte'));
    expect(live()).toHaveLength(1);
    expect(live()[0] === region).toBe(true);
    expect(region.textContent).toMatch(/^[1-9]\d* SONUÇ$/);
    const writes = countWrites(region);
    act(() => store.setQuery('köfte'));
    expect(writes()).toBe(0);
  });

  it('Yol üstü: bölge iki il seçilmeden de belgededir ve boştur; güzergâh seçilince aynı bölge sayıyı yazar', () => {
    const store = createMapViewStore();
    show(
      <LocationProvider initialState={IDLE_STATE}>
        <MapViewProvider store={store}>
          <CorridorScreen />
        </MapViewProvider>
      </LocationProvider>,
    );
    const [region, ...others] = live();
    expect(others).toEqual([]);
    expect(region.textContent).toBe('');
    act(() => store.setCorridor({ from: 23, to: 6, chain: suggestChain(23, 6) }));
    expect(live()).toHaveLength(1);
    expect(live()[0] === region).toBe(true);
    expect(region.textContent).toMatch(/^[1-9]\d* KAYIT · YAKLAŞIK \d+ KM$/);
    const writes = countWrites(region);
    act(() => store.setCorridor({ view: 'list', rowLimit: 120 }));
    expect(writes()).toBe(0);
  });
});

describe('Yakınımda: sonuç sayısının duyurulması', () => {
  it('süzgeç ve yarıçap değişince aynı duyuru bölgesinin metni değişir', async () => {
    showNearby();
    const [region, ...others] = live();
    expect(others).toEqual([]);
    const first = region.textContent;
    expect(first).toMatch(/^20 KM İÇİNDE \d+ KAYIT$/);
    await tap('Mekânlar');
    const second = region.textContent;
    expect(second).toMatch(/^20 KM İÇİNDE \d+ KAYIT$/);
    expect(second).not.toBe(first);
    await tap('5 km');
    expect(region.textContent).toMatch(/^5 KM İÇİNDE \d+ KAYIT$/);
    expect(live()[0] === region).toBe(true);
  });

  it('sayı değişmediyse bölge yeniden yazılmaz', async () => {
    const controller = showNearby();
    const [region] = live();
    const writes = countWrites(region);
    const before = region.textContent;
    // Boş defterde her kayıt gidilmemiştir: süzgeç değişir, sayı aynı kalır.
    await tap('Gitmediklerim');
    expect(controller.getState().filters.status).toBe('unvisited');
    expect(region.textContent).toBe(before);
    expect(writes()).toBe(0);
    await tap('İstediklerim');
    expect(region.textContent).toBe('20 KM İÇİNDE 0 KAYIT');
    expect(writes()).toBe(1);
  });
});

describe('"Süzgeçleri sıfırla"dan sonra odak', () => {
  it('Yakınımda: sonuç sayısı satırındadır ve satır yeni sayıyı yazar', async () => {
    showNearby(ELAZIG, { filters: { kind: 'all', status: 'wished' } });
    await tap('Süzgeçleri sıfırla');
    expect(page.activeElement === live()[0]).toBe(true);
    expect(page.activeElement.textContent).toMatch(/^20 KM İÇİNDE [1-9]\d* KAYIT$/);
  });

  it('Yakınımda: sıfırlanınca liste yine boşsa da oradadır', async () => {
    showNearby(FAR, { filters: { kind: 'yer', status: 'all' } });
    await tap('Süzgeçleri sıfırla');
    expect(page.activeElement.textContent).toBe('20 KM İÇİNDE 0 KAYIT');
  });

  it('Ara: arama kutusundadır; sonuç gelse de, liste yine boş kalsa da, sorgu boş olsa da', async () => {
    const cases: [string, Partial<AtlasFilters>][] = [
      ['harput', { status: 'wished' }],
      ['qqqq', { kind: 'yer' }],
      ['', { status: 'wished' }],
    ];
    for (const [query, filters] of cases) {
      showSearch(query, filters);
      await tap('Süzgeçleri sıfırla');
      // Ekrandaki tek metin alanı arama kutusudur.
      expect(page.activeElement === page.querySelector('input'), query).toBe(true);
      cleanup.splice(0).forEach((run) => run());
    }
  });
});

describe('Ara: metin temizlendikten sonra odak', () => {
  it('arama kutusundadır; dokunulan düğme kaybolur', async () => {
    showSearch('harput', {});
    await tap(strings.search.clear);
    expect(all((node) => node.attributes.get('aria-label') === strings.search.clear)).toEqual([]);
    expect(page.activeElement === page.querySelector('input')).toBe(true);
  });
});

describe('dokunuştan sonra odağın yeri', () => {
  const TRIP = `#/gezi/${SAMPLE_TRIP_IDS.karadeniz}`;
  const LIST_ID = 'lmja3k9z0';
  const LIST = `#/liste/${LIST_ID}`;
  const { trips, tripRoute, lists, formSheet } = strings;
  const JOURNAL: Journal = { ...SAMPLE_TRIP_JOURNAL, lists: { [LIST_ID]: { name: 'Çocuklarla', color: 'teal' } } };
  // İki günde bir ziyaret: her biri ayrı satırdır.
  const LONG = journalWith({
    'yer:23-harput-kalesi': Array.from({ length: ROW_STEP + 5 }, (_, index) => new Date(Date.UTC(2026, 0, 1 + 2 * index)).toISOString().slice(0, 10)),
  });

  const random = sampleRandom();

  function Current() {
    const { route } = useNavigation();
    switch (route.name) {
      case 'trip':
        return <TripScreen key={route.id} id={route.id} />;
      case 'lists':
        return <ListsScreen />;
      case 'list':
        return <ListScreen key={route.id} id={route.id} />;
      case 'itinerary':
        return <ItineraryScreen />;
      case 'ranking':
        return <RankingScreen kind={route} />;
      case 'ownEdit':
        return <OwnPlaceScreen target={{ type: route.type, id: route.id }} />;
      case 'record':
        return <RecordScreen province={provinces[route.plate - 1]} type={route.type} id={route.id} />;
      case 'quiz':
        return <QuizScreen random={random} />;
      default:
        return <TripsScreen />;
    }
  }
  const open = (hash: string, journal: Journal, game: QuizGame | null = null) =>
    cleanup.push(
      mount(
        <JournalProvider initialState={readyState(journal)}>
          <PrefsProvider initialPrefs={{ ...EMPTY_PREFS, route: { stops: FROM_FIRST } }}>
            <JournalViewProvider>
              <NavigationProvider>
                <MarkSheetProvider>
                  <OwnDraftProvider>
                    <QuizProvider store={createQuizStore({ game })}>
                      <Current />
                    </QuizProvider>
                  </OwnDraftProvider>
                </MarkSheetProvider>
              </NavigationProvider>
            </JournalViewProvider>
          </PrefsProvider>
        </JournalProvider>,
        hash,
      ),
    );
  // Aynı adlı düğmelerden sonuncusu: silme onayının düğmeleri formunkilerden öncedir.
  async function press(name: string) {
    const inside = (page.querySelector('dialog') ?? page).descendants();
    const button = inside.filter((node) => node.nodeName === 'BUTTON' && (node.attributes.get('aria-label') ?? node.textContent) === name).at(-1);
    expect(button, name).toBeDefined();
    await act(async () => {
      button?.focus();
      button?.dispatch('click');
    });
    // "close" olayı gelir, çift dokunuş korumaları biter.
    await act(async () => void vi.advanceTimersByTime(0));
    await act(async () => void vi.advanceTimersByTime(400));
  }
  const focused = () => {
    const { activeElement: node } = page;
    // Ana bölgenin okunuşu bütün ekrandır: yalnızca adı yazılır.
    const named = node !== page.body && node.nodeName !== 'MAIN';
    return `${node.nodeName} ${named ? (node.attributes.get('aria-label') ?? node.textContent) : ''}`.trim();
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
  });

  it.each<[event: string, hash: string, taps: string[], target: string, journal?: Journal]>([
    ['gezi formu açılınca', '#/geziler', [trips.create], `H2 ${trips.create}`],
    ['gezi formu kapanınca', '#/geziler', [trips.create, formSheet.cancel], `BUTTON ${trips.create}`],
    ['geziyi silme onayı açılınca', TRIP, [trips.edit, trips.form.delete], `BUTTON ${formSheet.cancel}`],
    // Yeni ekran, öteki ekran geçişleri gibi başından okunur.
    ['gezi silinince', TRIP, [trips.edit, trips.form.delete, trips.form.delete], 'MAIN'],
    ['“daha göster”den sonra', '#/geziler', [trips.showMore(5)], 'BUTTON 09.01.2026, Elazığ, 1 kayıt: gezi yap', LONG],
    ['görünüm değişince', '#/geziler', [trips.calendar.calendar], `BUTTON ${trips.calendar.calendar}`],
    ['ay değişince', '#/geziler', [trips.calendar.calendar, trips.calendar.previousMonth], `BUTTON ${trips.calendar.previousMonth}`],
    ['seçili gün açıkken ay değişince', '#/geziler', [trips.calendar.calendar, '1 Aralık 2026, kayıt yok', trips.calendar.nextMonth], `BUTTON ${trips.calendar.nextMonth}`],
    ['bağlama sayfası açılınca', TRIP, [trips.undatedTitle], `H2 ${trips.undatedTitle}`],
    ['bağlama sayfası kapanınca', TRIP, [trips.undatedTitle, trips.close], `BUTTON ${trips.undatedTitle}`],
    ['taşıma sayfası açılınca', '#/rotam', [tripRoute.move], `H2 ${tripRoute.move}`],
    ['taşıma sayfası kapanınca', '#/rotam', [tripRoute.move, tripRoute.close], `BUTTON ${tripRoute.move}`],
    ['taşıma sayfasından yeni gezi formuna geçince', '#/rotam', [tripRoute.move, trips.create], `H2 ${trips.create}`],
    ['o formdan vazgeçilince', '#/rotam', [tripRoute.move, trips.create, formSheet.cancel], `H2 ${tripRoute.move}`],
    ['liste formu kapanınca', '#/listeler', [lists.create, formSheet.cancel], `BUTTON ${lists.create}`],
    ['listeyi silme onayı açılınca', LIST, [lists.edit, lists.form.delete], `BUTTON ${formSheet.cancel}`],
    ['liste silinince', LIST, [lists.edit, lists.form.delete, lists.form.delete], 'MAIN'],
  ])('%s', async (_event, hash, taps, target, journal = JOURNAL) => {
    open(hash, journal);
    for (const name of taps) {
      await press(name);
    }
    expect(focused()).toBe(target);
  });

  // Kendi yerin, kapandı notu, sıralama ve yarışma.
  const { ownPlace, ranking, quiz, record } = strings;
  const OWN = 'yer:kmja3kb12';
  const CASTLES = Object.values(atlasByPlate)
    .flatMap(({ province, places }) => places.filter(({ kind }) => kind === 'kale').map(({ id, name }) => ({ id, name, province: provinces[province - 1].name })))
    .slice(0, 12);
  const RANKING = '#/siralama/yer/kale';
  // On iki kale gidilmiş, ilk on birinin sırası yazılı; bir kendi yerin var.
  const NEW: Journal = {
    ...journalWith(Object.fromEntries(CASTLES.map(({ id }) => [`yer:${id}`, [undefined]]))),
    own: { [OWN]: { name: 'Dedemin bağı', province: 23, lat: 38.44512, lon: 39.3124 } },
    rankings: { 'yer:kale': CASTLES.slice(0, 11).map(({ id }) => `yer:${id}`) },
  };
  const UNRANKED: Journal = { ...NEW, rankings: undefined };
  // Puansız kayıtlar ada göre sorulur: ilk sorunun seçeneklerinden birinin okunuşu.
  const [asked] = [...CASTLES].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const askedOption = ranking.recordSpoken(asked.name, asked.province, undefined, strings.mark.unknownDate);
  const EDIT = `#/yerim/yer/${OWN.slice(4)}`;
  const provinceOf = (index: number, correct: boolean) => provinces[optionFor(SAMPLE_ROUND, index, correct) - 1].name;
  const HARPUT = '#/il/23/yer/23-harput-kalesi';
  const [firstQuestion] = SAMPLE_ROUND.questions;
  const questionHeading = firstQuestion.type === 'il' ? quiz.questions.il : `${quiz.questions[firstQuestion.type]} ${firstQuestion.record.name}`;

  it.each<[event: string, hash: string, taps: string[], target: string, journal?: Journal, game?: QuizGame]>([
    ['sıralamada iki kayıttan biri seçilince', RANKING, [askedOption], `H1 ${ranking.question}`, UNRANKED],
    ['sıralamada “Eşit” denince', RANKING, [ranking.equal], `H1 ${ranking.question}`, UNRANKED],
    ['sıralama bırakılınca', RANKING, [ranking.resume, ranking.later], 'H1 Kaleler'],
    ['sıralama sürdürülünce', RANKING, [ranking.resume], `H1 ${ranking.question}`],
    ['“Yerini yeniden sor”dan sonra', RANKING, [ranking.askAgainSpoken(CASTLES[2].name)], `H1 ${ranking.question}`],
    ['sıralamayı silme onayı açılınca', RANKING, [ranking.delete], `BUTTON ${formSheet.cancel}`],
    ['sıralamayı silmekten vazgeçilince', RANKING, [ranking.delete, formSheet.cancel], `BUTTON ${ranking.delete}`],
    ['sıralama silinince', RANKING, [ranking.delete, ranking.delete], 'MAIN'],
    ['kapandı işareti konunca', HARPUT, [record.closedNote.mark], `BUTTON ${record.closedNote.unmark}`],
    ['kapandı işareti kalkınca', HARPUT, [record.closedNote.mark, record.closedNote.unmark], `BUTTON ${record.closedNote.mark}`],
    ['kendi yerini silme onayı açılınca', EDIT, [ownPlace.delete], `BUTTON ${formSheet.cancel}`],
    ['kendi yerini silmekten vazgeçilince', EDIT, [ownPlace.delete, formSheet.cancel], `BUTTON ${ownPlace.delete}`],
    ['konum silinince', EDIT, [ownPlace.point.remove], `BUTTON ${ownPlace.point.locate}`],
    ['konum silinip formdan vazgeçilince', EDIT, [ownPlace.point.remove, formSheet.cancel], `P ${formSheet.discardQuestion}`],
    ['forma dönülünce', EDIT, [ownPlace.point.remove, formSheet.cancel, formSheet.backToForm], `BUTTON ${formSheet.cancel}`],
    ['form kapanınca', EDIT, [formSheet.cancel], 'MAIN'],
    ['yarışma başlayınca', '#/yarisma', [quiz.start], `H1 ${questionHeading}`],
    ['soru yanıtlanınca', '#/yarisma', [provinceOf(0, false)], `BUTTON ${quiz.next}`, NEW, playedGame([])],
    ['tur bitince', '#/yarisma', [provinceOf(QUIZ_LENGTH - 1, true), quiz.finish], `H1 ${quiz.score(QUIZ_LENGTH)}`, NEW, playedGame(Array<boolean>(QUIZ_LENGTH - 1).fill(true))],
  ])('%s', async (_event, hash, taps, target, journal = NEW, game) => {
    open(hash, journal, game);
    // Ekran açılırkenki çift dokunuş koruması biter.
    await act(async () => void vi.advanceTimersByTime(400));
    for (const name of taps) {
      await press(name);
    }
    expect(focused()).toBe(target);
  });

  it('yarışmada sonraki soruya ve “Bu soruyu geç”ten sonra odak yeni sorunun başlığındadır', async () => {
    open('#/yarisma', NEW, gameAtKind('il'));
    const heading = () => all((node) => node.nodeName === 'H1')[0];
    const before = heading().textContent;
    await press(quiz.skip);
    expect(heading().textContent).not.toBe(before);
    expect(page.activeElement === heading()).toBe(true);
    // Yeni sorunun ilk seçeneği.
    const names = provinces.map(({ name }) => name);
    await press(all((node) => node.nodeName === 'BUTTON' && names.includes(node.textContent))[0].textContent);
    const answered = heading().textContent;
    const forward = all((node) => node.nodeName === 'BUTTON' && (node.textContent === quiz.next || node.textContent === quiz.finish))[0].textContent;
    await press(forward);
    expect(heading().textContent).not.toBe(answered);
    expect(page.activeElement === heading()).toBe(true);
  });
});
