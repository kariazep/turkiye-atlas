// Mühür basışı ve il tamamlanınca açılan kutlama: ne zaman çıkar, işaret sayfası ve geri al çubuğuyla sırası, odak,
// kapanış yolları. Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır; saat testte ilerletilir.
import { act, useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, enterAddress, mount, page } from './dom.testHelper';
import { MarkSheetProvider } from '../components/MarkSheet';
import { useMarkSheet, type MarkSheetActions } from '../components/markSheetContext';
import { Screen } from '../components/Screen';
import { atlasByPlate } from '../data/atlas/index.ts';
import { getAtlas, locateRecord, venuesForFood } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { handleBackButton } from '../lib/backButton';
import { createJournalController, type JournalNotice } from '../lib/journal/controller';
import { entryKey, type Journal, type JournalRecord } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { journalWith, recordKeys, visitsOf } from '../lib/journal/sampleJournal.testHelper';
import * as stamps from '../lib/journal/stamps';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { JournalViewProvider, createJournalViewStore } from '../lib/journalViewState';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { closeOpenOverlay } from '../lib/overlay';
import { ProvinceViewProvider } from '../lib/provinceViewState';
import type { RecordType } from '../lib/route';
import { JournalScreen } from './JournalScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';

const NOW = new Date(2026, 11, 22, 15, 30);
const TODAY = '2026-12-22';
const EARLIER = '2026-11-14';
const PLATE = 27;
const PLACES = recordKeys(PLATE, 'yer');
const FOODS = recordKeys(PLATE, 'lezzet');
const TITLE = 'Gaziantep tamam';
const BODY = '5 yer ve 3 lezzete ulaştın. Bu, birinci damgan.';
const UNDO = 'Gittim olarak işaretlendiGeri al';
const LIST_HASH = `#/il/${PLATE}`;
const PASSPORT_TITLE = 'Pasaport sayfası';

const idOf = (key: string) => key.split(':') as [RecordType, string];
const nameOf = (key: string) => locateRecord(...idOf(key), atlasByPlate)?.record.name ?? '';
const recordHash = (key: string) => `#/il/${PLATE}/${idOf(key).join('/')}`;
const days = (count: number) => Array.from({ length: count }, () => EARLIER);
const visited = (places: number, foods: number, extra: Record<string, JournalRecord> = {}, root: Partial<Journal> = {}): Journal => {
  const journal = journalWith({ ...visitsOf(PLATE, 'yer', days(places)), ...visitsOf(PLATE, 'lezzet', days(foods)) }, root);
  return { ...journal, entries: { ...journal.entries, ...extra } };
};
// Dördü gidilmiş; beşinci yer damgayı tamamlar.
const FOUR = visited(4, 3);
const FIFTH = PLACES[4];

let cleanup: (() => void)[] = [];
let sheet: MarkSheetActions;
const seenActions = new Set<MarkSheetActions>();

function CaptureSheet() {
  const actions = useMarkSheet();
  useLayoutEffect(() => {
    sheet = actions;
    seenActions.add(actions);
  }, [actions]);
  return null;
}

function Current() {
  const { route } = useNavigation();
  switch (route.name) {
    case 'province':
      return <ProvinceScreen province={provinces[route.plate - 1] as Province} section={route.section} />;
    case 'record':
      return <RecordScreen key={route.id} province={provinces[route.plate - 1] as Province} type={route.type} id={route.id} />;
    case 'passportProvince':
      return (
        <Screen>
          <h1>{`${PASSPORT_TITLE} ${route.plate}`}</h1>
        </Screen>
      );
    default:
      return <JournalScreen />;
  }
}

interface StartOptions {
  notice?: JournalNotice;
  // Defter yüklenerek açılır.
  load?: boolean;
}

function start(journal: Journal, hash = LIST_HASH, { notice = undefined, load = false }: StartOptions = {}) {
  const storage = createJournalStorage(createMemoryAdapter(), () => NOW);
  const save = vi.spyOn(storage, 'save');
  let resolveLoad = () => {};
  vi.spyOn(storage, 'load').mockReturnValue(
    new Promise((resolve) => {
      resolveLoad = () => resolve({ journal });
    }),
  );
  const controller = createJournalController({
    storage,
    initialState: load ? undefined : { status: 'ready', journal, saveState: 'idle', notice: notice ?? null, undoable: null },
  });
  // Her sayfa açılırken belgedeki <dialog> sayısı ve geri al çubuğunun yazısı.
  const showModal = vi.spyOn(FakeNode.prototype, 'showModal').mockImplementation(function (this: FakeNode) {
    openings.push([dialogs().length, undoBar()]);
    this.opener = page.activeElement;
    this.setAttribute('open', '');
    this.descendants().find((node) => node.isTabStop())?.focus();
  });
  const openings: [number, string | undefined][] = [];
  cleanup.push(
    mount(
      <JournalProvider controller={controller}>
        <JournalViewProvider store={createJournalViewStore()}>
          <NavigationProvider>
            <ProvinceViewProvider>
              <MarkSheetProvider>
                <CaptureSheet />
                <Current />
              </MarkSheetProvider>
            </ProvinceViewProvider>
          </NavigationProvider>
        </JournalViewProvider>
      </JournalProvider>,
      hash,
    ),
    controller.dispose,
  );
  return {
    controller,
    save,
    showModal,
    openings,
    finishLoad: () => act(async () => resolveLoad()),
    entry: (key: string) => controller.getState().journal.entries[key],
    stampState: () => stamps.provinceStamp(controller.getState().journal, PLATE, atlasByPlate).state,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  seenActions.clear();
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const dialogs = () => page.descendants().filter((node) => node.nodeName === 'DIALOG');
const dialog = () => page.querySelector('dialog');
const dialogTitle = () => dialog()?.querySelector('h2')?.textContent;
const celebrating = () => dialogTitle()?.endsWith(' tamam') === true;
const screenTitle = () => page.querySelector('h1')?.textContent;
const undoBar = () => page.descendants().find((node) => node.attributes.get('role') === 'status')?.textContent;
const onMain = () => page.activeElement === page.querySelector('main');

// Düğmenin adı ya da yazısı; sayfa açıkken yalnızca sayfadakiler.
function button(text: string): FakeNode {
  const found = (dialog() ?? page)
    .descendants()
    .filter((node) => node.nodeName === 'BUTTON' && (node.textContent === text || node.attributes.get('aria-label') === text));
  expect(found, text).toHaveLength(1);
  return found[0];
}

const tapNode = (target: FakeNode) =>
  act(async () => {
    target.focus();
    target.dispatch('click');
  });
const tap = (text: string) => tapNode(button(text));
async function tapLater(text: string) {
  await wait(350);
  await tap(text);
}

// Listedeki durum dairesi.
function circle(key: string): FakeNode {
  const found = page.descendants().filter((node) => node.nodeName === 'BUTTON' && node.attributes.get('aria-label')?.startsWith(`${nameOf(key)}: `));
  expect(found, key).toHaveLength(1);
  return found[0];
}

// Canlandırma sınıfını taşıyan öğeler: daireler ve damga.
const animated = () => page.descendants().filter((node) => (node.attributes.get('class') ?? '').split(' ').includes('animate-stamp-press'));
// Tarayıcı hareket bitince gönderir; "Azalt"ta da gönderir, yalnızca hemen.
const endAnimation = (node: FakeNode) => act(async () => void node.dispatch('animationend'));
const pressedNames = () => animated().map((node) => (node.nodeName === 'BUTTON' ? node.attributes.get('aria-label')?.split(': ')[0] : node.nodeName));

// İl sayfasının "Sırala" listesi: ilçe listesinden sonra gelir.
async function sortBy(text: string) {
  const option = page.descendants().find((node) => node.nodeName === 'OPTION' && node.textContent === text) as FakeNode & { value: string };
  const select = option.parentNode as FakeNode & { value: string };
  await act(async () => {
    select.value = option.value;
    select.dispatch('change');
  });
}

// Listeden: daire, "Gittim", "Bitti". done verilmezse form açık kalır.
async function markFromList(key: string, { done = true, word = 'Gittim' } = {}) {
  await tapNode(circle(key));
  await tapLater(word);
  if (done) {
    await tapLater('Bitti');
    await wait(0);
  }
}

async function celebrate(options?: { journal?: Journal }) {
  const opened = start(options?.journal ?? FOUR);
  await markFromList(FIFTH);
  expect(dialogTitle()).toBe(TITLE);
  return opened;
}

const type = (tag: string, value: string) =>
  act(async () => {
    const field = dialog()?.querySelector(tag);
    Object.assign(field as FakeNode, { value });
    field?.dispatch('input');
  });

describe('daire basışı', () => {
  it('listede “Gittim” deyip sayfayı kapatınca yalnızca o kaydın dairesi basılır; bir saniye sonra işaret düşer', async () => {
    start(visited(1, 0));
    await markFromList(PLACES[1], { done: false });
    expect(pressedNames()).toEqual([]);
    await tapLater('Bitti');
    await wait(0);
    expect(dialog()).toBeNull();
    expect(pressedNames()).toEqual([nameOf(PLACES[1])]);
    await wait(999);
    expect(pressedNames()).toEqual([nameOf(PLACES[1])]);
    await wait(1);
    expect(pressedNames()).toEqual([]);
  });

  it('hareket bitince işaret hemen düşer; sıralama değişip satır yeniden kurulunca yinelenmez', async () => {
    start(visited(1, 0));
    await markFromList(PLACES[1]);
    const pressed = circle(PLACES[1]);
    expect(animated()[0] === pressed).toBe(true);
    await endAnimation(pressed);
    expect(pressedNames()).toEqual([]);
    await wait(350);
    await sortBy('Türe göre');
    expect(circle(PLACES[1]) === pressed).toBe(false);
    expect(Date.now() - NOW.getTime()).toBeLessThan(700 + 1000);
    expect(pressedNames()).toEqual([]);
    await sortBy('Ada göre');
    expect(seenActions.size).toBe(1);
  });

  it('kayıt sayfasındaki dairede de hareketin bitişi işareti düşürür', async () => {
    start(visited(1, 0), recordHash(PLACES[1]));
    await tap('Gittim');
    await tapLater('Bitti');
    await wait(0);
    expect(pressedNames()).toEqual(['SPAN']);
    await endAnimation(animated()[0]);
    expect(pressedNames()).toEqual([]);
  });

  it('kayıt sayfasında başlıktaki daire basılır', async () => {
    start(visited(1, 0), recordHash(PLACES[1]));
    await tap('Gittim');
    expect(pressedNames()).toEqual([]);
    await tapLater('Bitti');
    await wait(0);
    expect(pressedNames()).toEqual(['SPAN']);
    expect(animated()[0].attributes.get('aria-hidden')).toBe('true');
    await wait(1000);
    expect(pressedNames()).toEqual([]);
  });

  it('ikinci ziyarette, puan ve not değişiminde basılmaz', async () => {
    start(visited(1, 0), recordHash(PLACES[0]));
    await tap('Yeni ziyaret ekle');
    await tapLater('Bitti');
    await wait(0);
    expect(pressedNames()).toEqual([]);
    await act(async () => sheet.openVisit('yer', idOf(PLACES[0])[1], 0));
    await tapLater('4 puan');
    await type('textarea', 'not');
    await tap('Bitti');
    await wait(0);
    expect(dialog()).toBeNull();
    expect(pressedNames()).toEqual([]);
  });

  it('istekte ve sayfa işaretsiz kapanınca basılmaz', async () => {
    start(visited(1, 0));
    await markFromList(PLACES[1], { done: false, word: 'Gitmek istiyorum' });
    await wait(0);
    expect(dialog()).toBeNull();
    expect(pressedNames()).toEqual([]);
    await wait(350);
    await tapNode(circle(PLACES[2]));
    await act(async () => void closeOpenOverlay());
    await wait(0);
    expect(dialog()).toBeNull();
    expect(pressedNames()).toEqual([]);
  });

  it('ekran değişince düşer; aynı kaydın sayfasında da, hemen geri dönülen listede de oynamaz', async () => {
    start(visited(1, 0));
    await markFromList(PLACES[1]);
    expect(pressedNames()).toHaveLength(1);
    await enterAddress(recordHash(PLACES[1]));
    expect(screenTitle()).toBe(nameOf(PLACES[1]));
    expect(pressedNames()).toEqual([]);
    await browserBack(LIST_HASH);
    expect(screenTitle()).toBe('Gaziantep');
    expect(Date.now() - NOW.getTime()).toBeLessThan(1000 + 700);
    expect(pressedNames()).toEqual([]);
  });

  it('sayfa yeniden açılınca düşer, kapanınca geri gelmez', async () => {
    start(visited(1, 0));
    await markFromList(PLACES[1]);
    await wait(350);
    expect(pressedNames()).toHaveLength(1);
    await tapNode(circle(PLACES[2]));
    expect(dialog()).not.toBeNull();
    expect(pressedNames()).toEqual([]);
    await act(async () => void closeOpenOverlay());
    await wait(0);
    expect(pressedNames()).toEqual([]);
  });

  it('“Geri al” ile işareti kalkan dairede hareket sınıfı kalmaz', async () => {
    start(visited(1, 0));
    await markFromList(PLACES[1]);
    await wait(350);
    await tap('Geri al');
    expect(circle(PLACES[1]).attributes.get('aria-label')).toContain('işaretle ya da');
    expect(pressedNames()).toEqual([]);
  });

  it('ekran değiştiği için kapanan sayfadan sonra basılmaz', async () => {
    start(visited(1, 0), recordHash(PLACES[1]));
    await tap('Gittim');
    await browserBack(LIST_HASH);
    await wait(0);
    expect(dialog()).toBeNull();
    expect(pressedNames()).toEqual([]);
  });
});

describe('kutlama: sayfayı açan “Gittim”den önceki defterle karşılaştırılır', () => {
  it('listeden girişte', async () => {
    const { stampState } = await celebrate();
    expect(stampState()).toBe('stamped');
    expect(dialog()?.querySelector('p')?.textContent).toBe(BODY);
  });

  it('kayıt sayfasındaki “Gittim” ile girişte', async () => {
    start(FOUR, recordHash(FIFTH));
    await tap('Gittim');
    await tapLater('Bitti');
    await wait(0);
    expect(dialogTitle()).toBe(TITLE);
  });

  it('“Bir ziyaret daha ekle” ile girişte: damgası olan ilde de olmayanda da çıkmaz, önceki kapanışın defteri kullanılmaz', async () => {
    const { controller, entry } = start(FOUR);
    // Dördüncü yer sayfada yeniden ziyaret edilir.
    await tapNode(circle(PLACES[3]));
    await tapLater('Bir ziyaret daha ekle');
    await tapLater('Bitti');
    await wait(0);
    expect(entry(PLACES[3]).visits).toHaveLength(2);
    expect(dialog()).toBeNull();
    // Beşinci yer başka yoldan işaretlendi: il damgalıdır, sonraki ziyaret onu tamamlamış sayılmaz.
    await act(async () => void controller.addVisit(...idOf(FIFTH)));
    await wait(350);
    await tapNode(circle(FIFTH));
    await tapLater('Bir ziyaret daha ekle');
    await tapLater('Bitti');
    await wait(0);
    expect(entry(FIFTH).visits).toHaveLength(2);
    expect(dialog()).toBeNull();
    expect(pressedNames()).toEqual([]);
  });

  it('lezzet damgayı tamamlayınca da çıkar', async () => {
    start(visited(5, 2), `#/il/${PLATE}/lezzetler`);
    await markFromList(FOODS[2], { word: 'Yedim' });
    expect(dialogTitle()).toBe(TITLE);
  });

  it('altıncı yerde, ikinci ziyarette, istekte, mekânda ve başka ilin kaydında çıkmaz', async () => {
    const [venue] = recordKeys(PLATE, 'mekan');
    const cases: [Journal, () => void, string][] = [
      [visited(5, 3), () => sheet.openNewVisit(...idOf(PLACES[5])), 'Bitti'],
      [FOUR, () => sheet.openNewVisit(...idOf(PLACES[0])), 'Bitti'],
      [FOUR, () => sheet.openRecord(...idOf(FIFTH)), 'Gitmek istiyorum'],
      [FOUR, () => sheet.openNewVisit(...idOf(venue)), 'Bitti'],
      [FOUR, () => sheet.openNewVisit(...idOf(recordKeys(6, 'yer')[0])), 'Bitti'],
    ];
    for (const [journal, open, close] of cases) {
      const { showModal } = start(journal);
      await act(async () => open());
      await tapLater(close);
      await wait(1000);
      expect(dialog()).toBeNull();
      expect(showModal).toHaveBeenCalledTimes(1);
      cleanup.splice(0).forEach((run) => run());
      vi.restoreAllMocks();
    }
  });

  it('sayfa açıkken ziyaret tarihsiz yapılırsa yine çıkar', async () => {
    const { entry } = start(FOUR);
    await markFromList(FIFTH, { done: false });
    await tapLater('Tarihini hatırlamıyorum');
    await tap('Bitti');
    await wait(0);
    expect(entry(FIFTH).visits).toStrictEqual([{}]);
    expect(dialogTitle()).toBe(TITLE);
    // Tarihsiz ziyaret her tarihten öncedir; damganın tarihi ötekilerden gelir.
    expect(dialog()?.descendants().filter((node) => node.nodeName === 'TEXT').map((node) => node.textContent).join('')).toBe('GAZİANTEP14.11.2026');
  });

  it('sayfayı açan işlevler defter değişince yeniden üretilmez', async () => {
    const { controller } = start(FOUR);
    await markFromList(FIFTH, { done: false });
    await type('textarea', 'bir');
    await type('textarea', 'bir iki');
    await tapLater('Bitti');
    await wait(0);
    expect(celebrating()).toBe(true);
    await tapLater('Kapat');
    await wait(0);
    await act(async () => controller.undo());
    await wait(1000);
    await enterAddress(recordHash(FIFTH));
    expect(seenActions.size).toBe(1);
  });
});

describe('kutlama çıkmaz', () => {
  // Sayfa hiç açılmadı.
  const nothingOpened = (showModal: ReturnType<typeof start>['showModal']) => {
    expect(showModal).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
    expect(pressedNames()).toEqual([]);
  };

  it('dosyası okunamayan defterde', async () => {
    const { stampState } = start(FOUR, LIST_HASH, { notice: 'load-failed' });
    await markFromList(FIFTH);
    expect(stampState()).toBe('stamped');
    expect(dialog()).toBeNull();
    expect(undoBar()).toBe(UNDO);
  });

  it('yedekten geri yüklemede ve eşik düşünce', async () => {
    const { controller, showModal, stampState } = start(FOUR);
    await act(async () => void controller.setStampThreshold({ places: 3, foods: 1 }));
    expect(stampState()).toBe('stamped');
    await wait(1000);
    nothingOpened(showModal);
    await act(async () => void controller.setStampThreshold({ places: 5, foods: 3 }));
    await act(async () => void (await controller.replaceJournal(visited(5, 3))));
    expect(stampState()).toBe('stamped');
    await wait(1000);
    nothingOpened(showModal);
  });

  it('uygulama açılıp damgalı defter yüklenince', async () => {
    const { showModal, finishLoad, stampState } = start(visited(5, 3), LIST_HASH, { load: true });
    await finishLoad();
    await wait(1000);
    expect(stampState()).toBe('stamped');
    nothingOpened(showModal);
  });

  it('“Geri al” damgayı geri getirince', async () => {
    const { controller, showModal, stampState } = start(visited(5, 3), recordHash(FIFTH));
    await act(async () => void controller.removeVisit(...idOf(FIFTH), 0));
    expect(stampState()).toBe('started');
    await tap('Geri al');
    await wait(1000);
    expect(stampState()).toBe('stamped');
    nothingOpened(showModal);
  });

  it('tarayıcının geri düğmesiyle ekran değiştiği için kapanan sayfadan sonra; ziyaret ve geri al durur', async () => {
    const { stampState, showModal } = start(FOUR, recordHash(FIFTH));
    await tap('Gittim');
    await type('textarea', 'yarım');
    await browserBack(LIST_HASH);
    await wait(0);
    expect(stampState()).toBe('stamped');
    expect(dialog()).toBeNull();
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(undoBar()).toBe(UNDO);
  });

  it('hesap hata verirse: sayfa olağan kapanır, defter kaydedilir', async () => {
    vi.spyOn(stamps, 'stampSummary').mockImplementation(() => {
      throw new Error('hesap bozuk');
    });
    const { save, entry } = start(FOUR);
    await markFromList(FIFTH, { done: false });
    await type('textarea', 'son sözcük');
    await tapLater('Bitti');
    await wait(0);
    expect(dialog()).toBeNull();
    expect(entry(FIFTH)).toEqual({ visits: [{ date: TODAY, note: 'son sözcük' }] });
    expect(save.mock.lastCall?.[0].entries[FIFTH]).toEqual(entry(FIFTH));
    expect(undoBar()).toBe(UNDO);
    expect(pressedNames()).toEqual([nameOf(FIFTH)]);
  });
});

describe('sıra', () => {
  it('işaret sayfası kapanmadan açılmaz; bekleyen not önce yazılmıştır, odak önce açan öğeye dönmüştür', async () => {
    const { save, showModal, openings } = start(FOUR);
    await markFromList(FIFTH, { done: false });
    await wait(1000);
    save.mockClear();
    await type('textarea', 'son sözcük');
    await tap('Bitti');
    // "close" olayı daha gelmedi.
    expect(save).not.toHaveBeenCalled();
    expect(showModal).toHaveBeenCalledTimes(1);
    await wait(0);
    expect(celebrating()).toBe(true);
    // Tek <dialog> vardır; arada geri al çubuğu da belirmez.
    expect(openings).toEqual([[1, ''], [1, '']]);
    expect(dialogs()).toHaveLength(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].entries[FIFTH].visits).toEqual([{ date: TODAY, note: 'son sözcük' }]);
    expect(save.mock.invocationCallOrder[0]).toBeLessThan(showModal.mock.invocationCallOrder[1]);
    expect(dialog()?.opener === circle(FIFTH)).toBe(true);
  });

  it('mekân kutusu açıksa mekân kutlamadan önce işaretlenir; geri al ikisini birlikte kaldırır', async () => {
    const food = FOODS.find((key) => venuesForFood(getAtlas(PLATE, atlasByPlate) as AtlasFile, idOf(key)[1]).length > 0) as string;
    const [venue] = venuesForFood(getAtlas(PLATE, atlasByPlate) as AtlasFile, idOf(food)[1]);
    const others = FOODS.filter((key) => key !== food).slice(0, 2);
    const before = visited(5, 0, Object.fromEntries(others.map((key) => [key, { visits: [{ date: EARLIER }] }])));
    const { controller, entry, showModal } = start(before, recordHash(food));
    const setVisitVenue = vi.spyOn(controller, 'setVisitVenue');
    await tap('Yedim');
    await tapLater(venue.name);
    await tapLater('Bitti');
    await wait(0);
    expect(celebrating()).toBe(true);
    expect(entry(entryKey('mekan', venue.id))).toEqual({ visits: [{ date: TODAY }] });
    // Son çağrı kapanıştaki işaretlemedir.
    expect(setVisitVenue.mock.lastCall?.at(-1)).toBe(true);
    expect(setVisitVenue.mock.invocationCallOrder.at(-1)).toBeLessThan(showModal.mock.invocationCallOrder[1]);
    await tapLater('Kapat');
    await tapLater('Geri al');
    expect(controller.getState().journal).toBe(before);
  });
});

describe('geri al çubuğu', () => {
  it('kutlama açıkken görünmez; kapanınca görünür, 6 saniyesi o an başlar, “Geri al” damgayı kaldırır', async () => {
    const { controller, stampState } = await celebrate();
    expect(undoBar()).toBe('');
    await wait(20_000);
    expect(undoBar()).toBe('');
    expect(controller.getState().undoable).not.toBeNull();
    await tap('Kapat');
    await wait(0);
    expect(dialog()).toBeNull();
    expect(undoBar()).toBe(UNDO);
    await wait(5900);
    expect(undoBar()).toBe(UNDO);
    await tap('Geri al');
    expect(stampState()).toBe('started');
    expect(controller.getState().journal).toEqual(FOUR);
    expect(dialog()).toBeNull();
  });

  it('6 saniye sonra kaybolur', async () => {
    await celebrate();
    await wait(10_000);
    await tap('Kapat');
    await wait(5999);
    expect(undoBar()).toBe(UNDO);
    await wait(100);
    expect(undoBar()).toBe('');
  });

  it('“Pasaport sayfasını aç” önce kapatır, sonra gider; çubuk o ekranda 6 saniye görünür', async () => {
    const { showModal } = await celebrate();
    const close = vi.spyOn(FakeNode.prototype, 'close');
    const pushState = vi.spyOn(window.history, 'pushState');
    await wait(5000);
    await tap('Pasaport sayfasını aç');
    expect(close.mock.invocationCallOrder[0]).toBeLessThan(pushState.mock.invocationCallOrder[0]);
    await wait(0);
    expect(screenTitle()).toBe(`${PASSPORT_TITLE} ${PLATE}`);
    expect(window.location.hash).toBe(`#/pasaport/${PLATE}`);
    expect(dialog()).toBeNull();
    expect(onMain()).toBe(true);
    expect(undoBar()).toBe(UNDO);
    await wait(5900);
    expect(undoBar()).toBe(UNDO);
    await wait(200);
    expect(undoBar()).toBe('');
    // Geri dönülen listede ne kutlama ne hareket yinelenir.
    await browserBack(LIST_HASH);
    await wait(0);
    expect(screenTitle()).toBe('Gaziantep');
    expect(showModal).toHaveBeenCalledTimes(2);
    expect(animated()).toEqual([]);
  });

  it('kutlama açıkken adres başka yoldan değişirse kutlama kapanır, çubuk yeni ekranda o andan başlar', async () => {
    await celebrate();
    await wait(10_000);
    await enterAddress('#/defterim');
    await wait(0);
    expect(dialog()).toBeNull();
    expect(screenTitle()).toBe('Defterim');
    expect(undoBar()).toBe(UNDO);
    expect(onMain()).toBe(true);
    await wait(5900);
    expect(undoBar()).toBe(UNDO);
    await wait(200);
    expect(undoBar()).toBe('');
  });
});

describe('kutlama sayfası', () => {
  it('odak başlıktadır, sayfa başlığıyla adlanır; damga ekran okuyucudan gizlidir', async () => {
    await celebrate();
    const root = dialog() as FakeNode;
    const title = root.querySelector('h2') as FakeNode;
    expect(page.activeElement === title).toBe(true);
    expect(root.attributes.get('aria-labelledby')).toBe(title.attributes.get('id'));
    expect(title.attributes.get('id')).toBeTruthy();
    const drawings = root.descendants().filter((node) => node.nodeName === 'SVG');
    expect(drawings.map((node) => node.attributes.get('aria-hidden'))).toEqual(['true']);
    const buttons = root.descendants().filter((node) => node.nodeName === 'BUTTON');
    expect(buttons.map((node) => node.textContent)).toEqual(['Pasaport sayfasını aç', 'Kapat']);
  });

  it('hareketi yalnızca damga alır, bir kez; daire kutlamadan sonra da basılmaz', async () => {
    await celebrate();
    expect(pressedNames()).toEqual(['SVG']);
    const [stamp] = animated();
    await wait(1500);
    expect(animated()[0] === stamp).toBe(true);
    expect(pressedNames()).toEqual(['SVG']);
    await tap('Kapat');
    await wait(0);
    expect(circle(FIFTH).attributes.get('aria-label')).toContain('gittim olarak işaretli');
    expect(animated()).toEqual([]);
  });

  it('kapanınca odak açan daireye döner; öğe belgeden kalktıysa ana bölgeye', async () => {
    await celebrate();
    await tapLater('Kapat');
    await wait(0);
    expect(page.activeElement === circle(FIFTH)).toBe(true);
    cleanup.splice(0).forEach((run) => run());
    // İstek listesinde satır, işaretlenince kalkar.
    const wished = visited(4, 3, { [FIFTH]: { wish: EARLIER } });
    start(wished, '#/defterim');
    await tap('İstediklerim');
    await wait(350);
    await markFromList(FIFTH);
    expect(celebrating()).toBe(true);
    await tapLater('Kapat');
    await wait(0);
    expect(dialog()).toBeNull();
    expect(onMain()).toBe(true);
  });

  const ways: Record<string, () => Promise<void>> = {
    'geri tuşu': () =>
      act(async () => handleBackButton({ canGoBack: true }, { closeOverlay: closeOpenOverlay, goBack: () => expect.unreachable(), minimize: () => expect.unreachable() })),
    Esc: () => act(async () => dialog()?.close()),
    'dış dokunuş': () => act(async () => void dialog()?.dispatch('click')),
    Kapat: () => tap('Kapat'),
  };
  for (const [name, close] of Object.entries(ways)) {
    it(`${name} kapatır; ekran değişmez, kapanıştan sonraki 350 ms dokunuş arkaya geçmez`, async () => {
      const { showModal } = await celebrate();
      await wait(350);
      await close();
      await wait(0);
      expect(dialog()).toBeNull();
      expect(closeOpenOverlay()).toBe(false);
      expect(screenTitle()).toBe('Gaziantep');
      await wait(300);
      await tapNode(circle(PLACES[5]));
      expect(dialog()).toBeNull();
      await wait(50);
      await tapNode(circle(PLACES[5]));
      expect(dialogTitle()).toBe(nameOf(PLACES[5]));
      expect(showModal).toHaveBeenCalledTimes(3);
    });
  }

  it('açıldıktan sonraki 350 ms’de düğmeler ve dış dokunuş sayılmaz', async () => {
    await celebrate();
    for (const ms of [0, 349]) {
      await wait(ms);
      await tap('Kapat');
      await tap('Pasaport sayfasını aç');
      await act(async () => void dialog()?.dispatch('click'));
      await wait(0);
      expect(celebrating()).toBe(true);
      expect(screenTitle()).toBe('Gaziantep');
    }
    await wait(1);
    await tap('Kapat');
    await wait(0);
    expect(dialog()).toBeNull();
  });

  it('kapandıktan sonraki işaretlerde yeniden çıkmaz; geri alınıp yeniden işaretlenirse çıkar', async () => {
    const { controller } = await celebrate();
    await tapLater('Kapat');
    await wait(350);
    await markFromList(PLACES[5]);
    expect(dialog()).toBeNull();
    expect(pressedNames()).toEqual([nameOf(PLACES[5])]);
    await act(async () => void controller.removeVisit(...idOf(PLACES[5]), 0));
    await act(async () => void controller.removeVisit(...idOf(FIFTH), 0));
    await wait(350);
    await markFromList(PLACES[5]);
    expect(dialogTitle()).toBe(TITLE);
  });
});
