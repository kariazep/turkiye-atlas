// İşaret sayfası, geri al çubuğu, Defter bölümü ve Defterim'in tarayıcıya bağlanan yanları: açılış, odak, geri tuşu,
// "close" olayı, süreler. Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır; StrictMode yok (yayındaki gibi).
import { act, useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, mount, page } from './dom.testHelper';
import { MarkSheetProvider } from '../components/MarkSheet';
import { useMarkSheet } from '../components/markSheetContext';
import { atlasByPlate } from '../data/atlas/index.ts';
import { getAtlas, venuesForFood } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { createJournalController, type JournalController } from '../lib/journal/controller';
import type { JournalRecord } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { JournalViewProvider, createJournalViewStore } from '../lib/journalViewState';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { closeOpenOverlay } from '../lib/overlay';
import { JournalScreen } from './JournalScreen';
import { RecordScreen } from './RecordScreen';

const NOW = new Date(2026, 11, 22, 15, 30);
const TODAY = '2026-12-22';
const elazig = provinces[22] as Province;
const PLACE = '23-harput-kalesi';
const PLACE_KEY = `yer:${PLACE}`;
const FOOD = '23-harput-koftesi';
const [VENUE] = venuesForFood(getAtlas(23, atlasByPlate) as AtlasFile, FOOD);
const RECORD_HASH = `#/il/23/yer/${PLACE}`;
const JOURNAL_HASH = '#/defterim';
const CIRCLE = 'Harput Kalesi: istek listende, seçenekleri aç';

type Entries = Record<string, JournalRecord>;

let cleanup: (() => void)[] = [];

function Current() {
  const { route } = useNavigation();
  return route.name === 'record' ? (
    <RecordScreen key={route.id} province={elazig} type={route.type} id={route.id} />
  ) : (
    <JournalScreen />
  );
}

// Ekranın kendi düğmelerinden bağımsız açma işlevleri.
let sheet: ReturnType<typeof useMarkSheet>;
function CaptureSheet() {
  const actions = useMarkSheet();
  useLayoutEffect(() => {
    sheet = actions;
  }, [actions]);
  return null;
}

// Uygulamanın kabuğu gibi: gezinme, işaret sayfası ve geçerli ekran. load: defter yüklenerek açılır.
function start(entries: Entries, hash: string, load = false) {
  const storage = createJournalStorage(createMemoryAdapter(), () => NOW);
  const save = vi.spyOn(storage, 'save');
  const journal = { schemaVersion: 4, entries } as const;
  let resolveLoad = () => {};
  vi.spyOn(storage, 'load').mockReturnValue(
    new Promise((resolve) => {
      resolveLoad = () => resolve({ journal });
    }),
  );
  const controller: JournalController = createJournalController({
    storage,
    initialState: load ? undefined : { status: 'ready', journal, saveState: 'idle', notice: null, undoable: null },
  });
  const view = createJournalViewStore();
  const showModal = vi.spyOn(FakeNode.prototype, 'showModal');
  const unmount = mount(
    <JournalProvider controller={controller}>
      <JournalViewProvider store={view}>
        <NavigationProvider>
          <MarkSheetProvider>
            <CaptureSheet />
            <Current />
          </MarkSheetProvider>
        </NavigationProvider>
      </JournalViewProvider>
    </JournalProvider>,
    hash,
  );
  cleanup.push(unmount, controller.dispose);
  const finishLoad = () => act(async () => resolveLoad());
  return { controller, save, view, showModal, finishLoad, entries: () => controller.getState().journal.entries };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));

// Adı ya da yazısı verilen düğme; işaret sayfası açıkken yalnızca sayfadakiler (arkası dokunulamaz).
function button(text: string): FakeNode {
  const root = page.querySelector('dialog') ?? page;
  const found = root
    .descendants()
    .filter((node) => node.nodeName === 'BUTTON' && (node.textContent === text || node.attributes.get('aria-label') === text));
  expect(found, text).toHaveLength(1);
  return found[0];
}

// Dokunuş: önce odak, sonra tıklama.
function tap(text: string) {
  const target = button(text);
  return act(async () => {
    target.focus();
    target.dispatch('click');
  });
}

// Klavyeyle basış (Enter, Space): tarayıcı detail'i 0 olan bir tıklama üretir.
function pressKey(target: FakeNode) {
  return act(async () => void target.dispatch('click', true, 0));
}

// Alt gezinmedeki bağlantı.
function navLink(text: string): FakeNode {
  const found = page.descendants().filter((node) => node.nodeName === 'A' && node.textContent === text);
  expect(found, text).toHaveLength(1);
  return found[0];
}

// Dönen değer: tarayıcının kendi davranışı (href) engellendi mi.
async function tapNav(text: string) {
  let prevented = false;
  await act(async () => {
    prevented = navLink(text).dispatch('click').defaultPrevented;
  });
  return prevented;
}

const screenTitle = () => page.querySelector('h1')?.textContent;

// Çift dokunuş korumasının süresi geçtikten sonra dokunur.
async function tapLater(text: string) {
  await wait(350);
  await tap(text);
}

function type(tag: string, value: string) {
  const field = page.querySelector(tag);
  return act(async () => {
    Object.assign(field as FakeNode, { value });
    field?.dispatch('input');
  });
}

const sheetOpen = () => page.querySelector('dialog') !== null;
const focused = () => `${page.activeElement.nodeName} ${page.activeElement.textContent.slice(0, 20)}`;
const undoBar = () =>
  page.descendants().find((node) => node.attributes.get('role') === 'status')?.textContent;
const pressed = () =>
  page.descendants().filter((node) => node.attributes.get('aria-pressed') === 'true').map((node) => node.textContent);

const visited = (...dates: string[]): Entries => ({ [PLACE_KEY]: { visits: dates.map((date) => ({ date })) } });
const wished: Entries = { [PLACE_KEY]: { wish: '2026-12-01' } };

describe('işaret sayfasının açılışı ve kapanışı', () => {
  it('sayfa showModal ile bir kez açılır; odak ilk düğmede değil başlıktadır', async () => {
    const { showModal } = start(wished, JOURNAL_HASH);
    await tap(CIRCLE);
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(page.querySelector('dialog')?.open).toBe(true);
    expect(focused()).toBe('H2 Harput Kalesi');
  });

  it('doğrudan formla açılınca ve düğmelerden forma geçince de odak başlıktadır', async () => {
    start(visited('2026-08-14'), RECORD_HASH);
    await tap('Yeni ziyaret ekle');
    expect(focused()).toBe('H2 Harput Kalesi');
    cleanup.splice(0).forEach((run) => run());
    start(wished, JOURNAL_HASH);
    await tap(CIRCLE);
    await tapLater('Gittim');
    expect(page.querySelector('textarea')).not.toBeNull();
    expect(focused()).toBe('H2 Harput Kalesi');
  });

  it('geri tuşu açık sayfayı kapatır, odak açan öğeye döner; sayfa kapanınca kayıt kalmaz', async () => {
    start(wished, JOURNAL_HASH);
    expect(closeOpenOverlay()).toBe(false);
    await tap(CIRCLE);
    await act(async () => void expect(closeOpenOverlay()).toBe(true));
    await wait(0);
    expect(sheetOpen()).toBe(false);
    expect(page.activeElement === button(CIRCLE)).toBe(true);
    expect(closeOpenOverlay()).toBe(false);
  });

  it('kapanış bir kez işlenir, bekleyen metin o an yazılır', async () => {
    const { save, entries } = start(visited(TODAY), RECORD_HASH);
    await tap('Yeni ziyaret ekle');
    save.mockClear();
    await type('textarea', 'son sözcük');
    expect(save).not.toHaveBeenCalled();
    await tapLater('Bitti');
    const dialog = page.querySelector('dialog');
    await wait(0);
    expect(sheetOpen()).toBe(false);
    expect(entries()[PLACE_KEY].visits?.[1]).toEqual({ date: TODAY, note: 'son sözcük' });
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => dialog?.close());
    await wait(1000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('ekran değişince (tarayıcının geri düğmesi) sayfa olağan yoldan kapanır', async () => {
    const { save } = start(visited(TODAY), RECORD_HASH);
    await tap('Yeni ziyaret ekle');
    await type('textarea', 'yarım');
    save.mockClear();
    await browserBack(JOURNAL_HASH);
    await wait(0);
    expect(sheetOpen()).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
    expect(page.activeElement === page.querySelector('main')).toBe(true);
  });
});

describe('odak boşa düşmez', () => {
  it('açan satır listeden kalktıysa kapanınca odak ekranın ana bölgesindedir', async () => {
    start(wished, JOURNAL_HASH);
    await tap(CIRCLE);
    await tapLater('Gittim');
    await tapLater('Bitti');
    await wait(0);
    expect(page.activeElement === page.querySelector('main')).toBe(true);
    expect(page.activeElement.attributes.get('tabindex')).toBe('-1');
  });

  it('silme onayı açılınca odak “Vazgeç”tedir; ziyaret silinip satırı kalkınca ana bölgeye geçer', async () => {
    const { entries } = start(visited('2026-08-14'), RECORD_HASH);
    await tap('14.08.2026 ziyaretini düzenle');
    await tapLater('Ziyareti sil');
    expect(focused()).toBe('BUTTON Vazgeç');
    await tapLater('Sil');
    await wait(0);
    expect(entries()).toEqual({});
    expect(page.activeElement === page.querySelector('main')).toBe(true);
  });

  it('Defter bölümünde “Gittim” düğmesi kaybolsa da odak bölümün başlığına döner', async () => {
    start({}, RECORD_HASH);
    await tap('Gittim');
    await tapLater('Bitti');
    await wait(0);
    expect(focused()).toBe('H2 DEFTER');
  });
});

describe('çift dokunuş', () => {
  it('bölümün durumu değişince düğmeler 350 ms dokunuşu yok sayar', async () => {
    const { entries } = start({}, RECORD_HASH);
    await tap('Gitmek istiyorum');
    await wait(349);
    await tap('Gittim');
    await tap('İstekten çıkar');
    expect(entries()).toEqual({ [PLACE_KEY]: { wish: TODAY } });
    expect(sheetOpen()).toBe(false);
    await wait(1);
    await tap('İstekten çıkar');
    expect(entries()).toEqual({});
    await tap('Gitmek istiyorum');
    expect(entries()).toEqual({});
    await tapLater('Gittim');
    expect(entries()).toEqual(visited(TODAY));
  });

  it('“Yeni ziyaret ekle” ziyaret sayısı yeni değiştiyse yok sayılır', async () => {
    const { controller, entries } = start(visited('2026-08-14'), RECORD_HASH);
    await act(async () => void controller.addVisit('yer', PLACE));
    await tap('Yeni ziyaret ekle');
    expect(entries()[PLACE_KEY].visits).toHaveLength(2);
    await tapLater('Yeni ziyaret ekle');
    expect(entries()[PLACE_KEY].visits).toHaveLength(3);
  });

  it('yeni açılan formda “Ziyareti sil”, onayda “Sil” 350 ms yok sayılır', async () => {
    const { entries } = start(visited('2026-08-14'), RECORD_HASH);
    await tap('14.08.2026 ziyaretini düzenle');
    await tap('Ziyareti sil');
    expect(page.textContent).not.toContain('Vazgeç');
    await tapLater('Ziyareti sil');
    await wait(349);
    await tap('Sil');
    expect(entries()).toEqual(visited('2026-08-14'));
    await wait(1);
    await tap('Sil');
    expect(entries()).toEqual({});
  });

  it('açık sayfada forma geçilince koruma yeniden başlar; not alanı beklemez', async () => {
    const { entries } = start(wished, JOURNAL_HASH);
    await tap(CIRCLE);
    await tapLater('Gittim');
    await wait(349);
    await tap('4 puan');
    await tap('Bitti');
    await wait(0);
    expect(sheetOpen()).toBe(true);
    expect(entries()).toEqual(visited(TODAY));
    await act(async () => page.querySelector('textarea')?.focus());
    expect(page.activeElement.nodeName).toBe('TEXTAREA');
    await wait(1);
    await tap('4 puan');
    expect(entries()[PLACE_KEY].visits).toEqual([{ date: TODAY, rating: 4 }]);
  });
});

describe('kapanıştan sonraki çift dokunuş', () => {
  const HARPUT = 'Harput Kalesi';

  async function closeWithDone(ms: number) {
    start({}, RECORD_HASH);
    await tap('Gittim');
    await tapLater('Bitti');
    await wait(ms);
    expect(sheetOpen()).toBe(false);
    expect(screenTitle()).toBe(HARPUT);
  }

  it('“Bitti”den 200 ms sonra alt gezinmeye düşen dokunuş ekranı değiştirmez', async () => {
    await closeWithDone(200);
    // Bağlantının kendi davranışı da engellenir: tarayıcı adresi kendisi değiştirmesin.
    expect(await tapNav('Defterim')).toBe(true);
    expect(screenTitle()).toBe(HARPUT);
  });

  it('400 ms sonra değiştirir; yutulan dokunuş süreyi uzatmaz', async () => {
    await closeWithDone(200);
    await tapNav('Defterim');
    await wait(200);
    await tapNav('Defterim');
    expect(screenTitle()).toBe('Defterim');
  });

  it('klavyeyle basış 200 ms sonra da çalışır', async () => {
    await closeWithDone(200);
    await pressKey(navLink('Defterim'));
    expect(screenTitle()).toBe('Defterim');
  });

  it('kapanış isteği ile “close” olayı arasında gelen dokunuş da yok sayılır', async () => {
    start({}, RECORD_HASH);
    await tap('Gittim');
    await tapLater('Bitti');
    await tapNav('Defterim');
    await wait(0);
    expect(screenTitle()).toBe(HARPUT);
  });

  it('dışına dokunarak kapatınca 200 ms içinde bir daireye düşen dokunuş sayfayı açmaz', async () => {
    const { showModal } = start(wished, JOURNAL_HASH);
    await tap(CIRCLE);
    await wait(350);
    await act(async () => void page.querySelector('dialog')?.dispatch('click'));
    await wait(200);
    expect(sheetOpen()).toBe(false);
    await tap(CIRCLE);
    expect(sheetOpen()).toBe(false);
    expect(showModal).toHaveBeenCalledTimes(1);
    await wait(200);
    await tap(CIRCLE);
    expect(sheetOpen()).toBe(true);
  });

  it('geri tuşu, Esc, “Gitmek istiyorum” ve “İstekten çıkar” ile kapanınca da geçerlidir', async () => {
    const food = `#/il/23/lezzet/${FOOD}`;
    const ways: [Entries, () => Promise<void>][] = [
      [wished, () => act(async () => void closeOpenOverlay())],
      // Esc'te tarayıcı sayfayı kendisi kapatır.
      [wished, () => act(async () => page.querySelector('dialog')?.close())],
      [wished, () => tap('İstekten çıkar')],
      [{}, () => tap('Gitmek istiyorum')],
    ];
    for (const [entries, close] of ways) {
      start(entries, food);
      await act(async () => sheet.openRecord('yer', PLACE));
      await wait(350);
      await close();
      await wait(200);
      expect(sheetOpen()).toBe(false);
      await tapNav('Defterim');
      expect(screenTitle()).not.toBe('Defterim');
      await wait(200);
      await tapNav('Defterim');
      expect(screenTitle()).toBe('Defterim');
      cleanup.splice(0).forEach((run) => run());
    }
  });

  it('koruma sürerken yeniden açılan sayfada yalnızca açılış koruması işler; Android geri tuşu yine kapatır', async () => {
    start(wished, JOURNAL_HASH);
    await tap(CIRCLE);
    await act(async () => void closeOpenOverlay());
    await wait(100);
    await pressKey(button(CIRCLE));
    expect(sheetOpen()).toBe(true);
    await tapLater('Gittim');
    expect(page.querySelector('textarea')).not.toBeNull();
    await act(async () => void expect(closeOpenOverlay()).toBe(true));
    await wait(0);
    expect(sheetOpen()).toBe(false);
  });

  it('yeniden açılan sayfada kapanış koruması dokunuşu yutmaz (alanlar beklemez)', async () => {
    start(wished, JOURNAL_HASH);
    await tap(CIRCLE);
    await act(async () => void closeOpenOverlay());
    await wait(0);
    await pressKey(button(CIRCLE));
    let prevented = true;
    await act(async () => {
      prevented = (page.querySelector('dialog') as FakeNode).dispatch('click').defaultPrevented;
    });
    expect(prevented).toBe(false);
  });

  it('saat geri alınırsa dokunuşlar kilitlenmez', async () => {
    await closeWithDone(0);
    vi.setSystemTime(new Date(NOW.getTime() - 3_600_000));
    await tapNav('Defterim');
    expect(screenTitle()).toBe('Defterim');
  });

  it('sağlayıcı sökülünce belgede tıklama dinleyicisi kalmaz', () => {
    const count = () => page.listeners.filter((item) => item.type === 'click').length;
    start({}, RECORD_HASH);
    // Sağlayıcınınki ve kayıt sayfasındaki liste sayfalarınınki.
    expect(count()).toBe(2);
    cleanup.splice(0).forEach((run) => run());
    expect(count()).toBe(0);
  });
});

describe('“Kaydı aç”', () => {
  it('kayıt sayfasına götürür ve sayfayı bir kez kapatır', async () => {
    start({ [`mekan:${VENUE.id}`]: { visits: [{ date: '2026-08-14' }] } }, `#/il/23/lezzet/${FOOD}`);
    await tap(`${VENUE.name}: gittim olarak işaretli, seçenekleri aç`);
    const dispatch = vi.spyOn(FakeNode.prototype, 'dispatch');
    await tapLater('Kaydı aç');
    await wait(0);
    expect(screenTitle()).toBe(VENUE.name);
    expect(sheetOpen()).toBe(false);
    expect(dispatch.mock.calls.filter(([name]) => name === 'close')).toHaveLength(1);
    expect(page.activeElement === page.querySelector('main')).toBe(true);
  });
});

describe('“Tarihini hatırlamıyorum”', () => {
  const NO_DATE = 'Tarihini hatırlamıyorum';
  const SAVED_TODAY = 'Bugünün tarihiyle kaydedildi';
  const visits = (entries: Entries) => entries[PLACE_KEY].visits;
  // react-dom alanın türünü öznitelik olarak değil, öğenin alanı olarak yazar.
  const dateField = () => {
    const fields = page.descendants().filter((node) => (node as { type?: string }).type === 'date');
    expect(fields).toHaveLength(1);
    return fields[0] as FakeNode & { value: string };
  };
  // Tarih seçicisinden gelen değer; boş metin seçicinin "temizle"sidir.
  const pick = (value: string) =>
    act(async () => {
      const field = dateField();
      field.value = value;
      field.dispatch('input');
    });
  const chip = () => button(NO_DATE).attributes.get('aria-pressed');

  async function openVisit(date?: string) {
    const opened = start({ [PLACE_KEY]: { visits: [date === undefined ? { rating: 4 } : { date, rating: 4 }] } }, RECORD_HASH);
    await act(async () => sheet.openVisit('yer', PLACE, 0));
    await wait(350);
    return opened;
  }

  it('tarihli ziyaret: tarih silinir, alan boşalır, çip seçilir; yeniden dokununca aynı tarih geri gelir', async () => {
    const { entries, save } = await openVisit('2026-08-14');
    expect([dateField().value, chip()]).toEqual(['2026-08-14', 'false']);
    await tap(NO_DATE);
    expect(visits(entries())).toStrictEqual([{ rating: 4 }]);
    expect([dateField().value, chip()]).toEqual(['', 'true']);
    expect(save).toHaveBeenCalledTimes(1);
    await tap(NO_DATE);
    expect(visits(entries())).toEqual([{ date: '2026-08-14', rating: 4 }]);
    expect([dateField().value, chip()]).toEqual(['2026-08-14', 'false']);
  });

  it('çip tarihi silip geri getirirken odak çipte kalır; üstteki “Bugünün tarihiyle kaydedildi” kalkıp gelse de', async () => {
    start({}, RECORD_HASH);
    await tap('Gittim');
    for (const savedToday of [false, true]) {
      await tapLater(NO_DATE);
      expect(page.textContent.includes(SAVED_TODAY)).toBe(savedToday);
      expect(page.activeElement === button(NO_DATE)).toBe(true);
    }
  });

  it('baştan tarihsiz ziyaret: yeniden dokununca bugün yazılır', async () => {
    const { entries } = await openVisit();
    expect([dateField().value, chip()]).toEqual(['', 'true']);
    await tap(NO_DATE);
    expect(visits(entries())).toEqual([{ date: TODAY, rating: 4 }]);
    expect([dateField().value, chip()]).toEqual([TODAY, 'false']);
  });

  it('yeni ziyaret: seçiciden seçilen tarih, çipe iki kez dokununca geri gelir', async () => {
    const { entries } = start({}, RECORD_HASH);
    await tap('Gittim');
    await wait(350);
    await pick('2020-08-14');
    await tap(NO_DATE);
    expect(visits(entries())).toStrictEqual([{}]);
    await tap(NO_DATE);
    expect(visits(entries())).toEqual([{ date: '2020-08-14' }]);
    expect(dateField().value).toBe('2020-08-14');
  });

  it('ileri tarihli ziyaret: yeniden dokununca bugün yazılır', async () => {
    const { entries } = await openVisit('2027-03-01');
    await tap(NO_DATE);
    expect(visits(entries())).toStrictEqual([{ rating: 4 }]);
    await tap(NO_DATE);
    expect(visits(entries())).toEqual([{ date: TODAY, rating: 4 }]);
  });

  it('tarihsizken seçilen tarih çipi kaldırır ve hatırlanan olur; seçicinin boş değeri bir şey değiştirmez', async () => {
    const { entries, save } = await openVisit('2026-08-14');
    await pick('');
    expect([dateField().value, chip()]).toEqual(['2026-08-14', 'false']);
    expect(save).not.toHaveBeenCalled();
    await tap(NO_DATE);
    await pick('');
    expect([dateField().value, chip()]).toEqual(['', 'true']);
    expect(visits(entries())).toStrictEqual([{ rating: 4 }]);
    await pick('2025-05-03');
    expect([dateField().value, chip()]).toEqual(['2025-05-03', 'false']);
    await tap(NO_DATE);
    await tap(NO_DATE);
    expect(visits(entries())).toEqual([{ date: '2025-05-03', rating: 4 }]);
  });

  it('form gece yarısını geçerse yazılan bugün, dokunulan andaki gündür', async () => {
    const { entries } = await openVisit();
    vi.setSystemTime(new Date(2026, 11, 23, 0, 5));
    await tap(NO_DATE);
    expect(visits(entries())).toEqual([{ date: '2026-12-23', rating: 4 }]);
  });

  it('yeni ziyarette “Bugünün tarihiyle kaydedildi” kaybolur; “Geri al” ziyareti bütünüyle geri alır', async () => {
    const { controller, entries } = start(wished, RECORD_HASH);
    const before = controller.getState().journal;
    await tapLater('Gittim');
    expect(page.textContent).toContain(SAVED_TODAY);
    await tapLater(NO_DATE);
    expect(page.textContent).not.toContain(SAVED_TODAY);
    expect(visits(entries())).toStrictEqual([{}]);
    await tap('Bitti');
    await wait(400);
    expect(undoBar()).toBe('Gittim olarak işaretlendiGeri al');
    await tap('Geri al');
    expect(controller.getState().journal).toBe(before);
  });

  it('form ilk açılınca 350 ms içindeki dokunuş sayılmaz', async () => {
    const { entries } = start({}, RECORD_HASH);
    await tap('Gittim');
    await wait(349);
    await tap(NO_DATE);
    expect(entries()).toEqual(visited(TODAY));
    await wait(1);
    await tap(NO_DATE);
    expect(visits(entries())).toStrictEqual([{}]);
  });

  it('kayıt sayfasında satırın okunuşu “Tarihi bilinmiyor, ziyareti düzenle”dir ve formu açar', async () => {
    start({ [PLACE_KEY]: { visits: [{}] } }, RECORD_HASH);
    await tap('Tarihi bilinmiyor, ziyareti düzenle');
    expect(chip()).toBe('true');
  });
});

describe('geri al çubuğu', () => {
  it('sayfa açıkken yoktur; kapanınca görünür ve 6 saniye sonra kaybolur', async () => {
    const { controller } = start(wished, JOURNAL_HASH);
    await tap(CIRCLE);
    await tapLater('Gittim');
    await wait(20_000);
    expect(undoBar()).toBe('');
    await tap('Bitti');
    await wait(0);
    expect(undoBar()).toBe('Gittim olarak işaretlendiGeri al');
    await wait(5900);
    expect(undoBar()).toBe('Gittim olarak işaretlendiGeri al');
    await wait(200);
    expect(undoBar()).toBe('');
    expect(controller.getState().undoable).toBeNull();
  });

  it('kayıt sayfasında “Gittim” ile açılan formda da süre kapanışta başlar', async () => {
    start({}, RECORD_HASH);
    await tap('Gittim');
    await wait(20_000);
    await tap('Bitti');
    await wait(5900);
    expect(undoBar()).toBe('Gittim olarak işaretlendiGeri al');
  });

  it('eski işlemin çubuğu, başka bir sayfa açılıp kapanınca yeniden belirmez', async () => {
    const food = `lezzet:${FOOD}`;
    start({ ...wished, [food]: { visits: [{ date: TODAY, where: { venue: VENUE.id } }] } }, RECORD_HASH);
    await tap('İstekten çıkar');
    expect(undoBar()).toBe('İstekten çıkarıldıGeri al');
    await browserBack(`#/il/23/lezzet/${FOOD}`);
    await wait(1000);
    await tap('22.12.2026 ziyaretini düzenle');
    await wait(3000);
    await act(async () => void closeOpenOverlay());
    await wait(0);
    expect(undoBar()).toBe('İstekten çıkarıldıGeri al');
    await tapLater('22.12.2026 ziyaretini düzenle');
    expect(sheetOpen()).toBe(true);
    await wait(10_000);
    await act(async () => void closeOpenOverlay());
    await wait(0);
    expect(undoBar()).toBe('');
  });
});

describe("Defterim'de açılan bölüm", () => {
  it("İstediklerim'de son istek “Gittim” olunca bölüm değişmez", async () => {
    const { view } = start(wished, JOURNAL_HASH);
    expect(pressed()).toEqual(['İstediklerim', 'Hepsi']);
    await tap(CIRCLE);
    await tapLater('Gittim');
    await tapLater('Bitti');
    await wait(0);
    expect(pressed()).toEqual(['İstediklerim', 'Hepsi']);
    expect(page.textContent).toContain('İstek listen boş');
    await tapLater('Gittiklerim');
    expect(view.getState().section).toBe('visited');
  });

  it('bölüm defter yüklenirken sabitlenmez, hazır olunca bir kez belirlenir', async () => {
    const { view, controller, finishLoad } = start(wished, JOURNAL_HASH, true);
    expect(view.getState().section).toBeNull();
    await finishLoad();
    expect(view.getState().section).toBe('wished');
    await act(async () => void controller.addVisit('yer', PLACE));
    expect(view.getState().section).toBe('wished');
  });

  it('boş defterle açıldı, sonra yalnızca istek eklendi: İstediklerim açılır ve öyle kalır', async () => {
    const { view, controller } = start({}, JOURNAL_HASH);
    expect(pressed()).toEqual(['Gittiklerim', 'Hepsi']);
    expect(view.getState().section).toBeNull();
    await browserBack(RECORD_HASH);
    await tapLater('Gitmek istiyorum');
    await browserBack(JOURNAL_HASH);
    expect(pressed()).toEqual(['İstediklerim', 'Hepsi']);
    expect(view.getState().section).toBe('wished');
    await act(async () => void controller.addVisit('yer', PLACE));
    expect(pressed()).toEqual(['İstediklerim', 'Hepsi']);
  });

  it('boş defterle açıldı, sonra gidilen kayıt eklendi: Gittiklerim sabitlenir', async () => {
    const { view, controller } = start({}, JOURNAL_HASH);
    await browserBack(RECORD_HASH);
    await act(async () => void controller.addVisit('yer', PLACE));
    expect(view.getState().section).toBeNull();
    await browserBack(JOURNAL_HASH);
    expect(pressed()).toEqual(['Gittiklerim', 'Hepsi']);
    expect(view.getState().section).toBe('visited');
  });

  it('yalnızca atlasta bulunmayan kayıt varken bölüm sabitlenmez', async () => {
    const { view } = start({ 'yer:23-kaldirilan-yer': { visits: [{ date: TODAY }] } }, JOURNAL_HASH);
    expect(pressed()).toEqual(['Gittiklerim', 'Hepsi']);
    expect(view.getState().section).toBeNull();
  });

  it('boş defterde bölüme dokunmak seçimi sabitler; sonradan eklenen istek değiştirmez', async () => {
    const { view, controller } = start({}, JOURNAL_HASH);
    await tap('Gittiklerim');
    expect(view.getState().section).toBe('visited');
    await act(async () => void controller.setWish('yer', PLACE, true));
    expect(pressed()).toEqual(['Gittiklerim', 'Hepsi']);
  });
});
