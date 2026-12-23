// Pasaport ve ilin pasaport sayfasının dokunuşla değişen yanları: eşik sayfası, geri al, odak, geri dönüş ve kaydırma.
// Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, mount, page } from './dom.testHelper';
import { MarkSheetProvider } from '../components/MarkSheet';
import { provinces } from '../data/provinces';
import { createJournalController, readyState } from '../lib/journal/controller';
import { DEFAULT_STAMP_THRESHOLD, parseEntryKey, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL, journalWith, recordKeys, visitsOf } from '../lib/journal/sampleJournal.testHelper';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { closeOpenOverlay, isOverlayOpen } from '../lib/overlay';
import type { RecordType } from '../lib/route';
import { JournalScreen } from './JournalScreen';
import { PassportScreen } from './PassportScreen';
import { ProvincePassportScreen } from './ProvincePassportScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';

let cleanup: (() => void)[] = [];

function Current() {
  const { route } = useNavigation();
  switch (route.name) {
    case 'passport':
      return <PassportScreen />;
    case 'passportProvince':
      return <ProvincePassportScreen province={provinces[route.plate - 1]} />;
    case 'province':
      return <ProvinceScreen province={provinces[route.plate - 1]} section={route.section} />;
    case 'record':
      return <RecordScreen province={provinces[route.plate - 1]} type={route.type} id={route.id} />;
    default:
      return <JournalScreen />;
  }
}

function start(journal: Journal, hash: string) {
  const controller = createJournalController({
    storage: createJournalStorage(createMemoryAdapter()),
    initialState: readyState(journal),
  });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <NavigationProvider>
        <MarkSheetProvider>
          <Current />
        </MarkSheetProvider>
      </NavigationProvider>
    </JournalProvider>,
    hash,
  );
  cleanup.push(unmount, controller.dispose);
  return { controller, journal: () => controller.getState().journal };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));

// Adı ya da yazısı verilen düğmeler ve bağlantılar; sayfa açıkken yalnızca sayfadakiler.
function targets(text: string): FakeNode[] {
  return (page.querySelector('dialog') ?? page)
    .descendants()
    .filter((node) => /^(BUTTON|A)$/.test(node.nodeName) && (node.textContent === text || node.attributes.get('aria-label') === text));
}

async function tap(text: string, index = 0) {
  const target = targets(text)[index];
  expect(target, text).toBeDefined();
  await act(async () => {
    target.focus();
    target.dispatch('click');
  });
}

async function tapLater(text: string, index?: number) {
  await wait(350);
  await tap(text, index);
}

const title = () => page.querySelector('h1')?.textContent;
const paragraphs = () => page.descendants().filter(({ nodeName }) => nodeName === 'P').map((node) => node.textContent);
const headings = () => page.descendants().filter(({ nodeName }) => nodeName === 'H2').map((node) => node.textContent);
const pressed = () =>
  (page.querySelector('dialog')?.descendants() ?? [])
    .filter((node) => node.attributes.get('aria-pressed') === 'true')
    .map((node) => node.textContent);
const links = (hash: string) => page.descendants().filter((node) => node.attributes.get('href') === hash);
const sheetOpen = () => page.querySelector('dialog') !== null;
const OPEN = 'Eşiği değiştir';

describe('damga eşiği sayfası', () => {
  it('seçili çipler yürürlükteki eşiktir; dokununca defter, sayaç ve cümle değişir', async () => {
    const { controller, journal } = start(SAMPLE_JOURNAL, '#/pasaport');
    await tap(OPEN);
    expect(pressed()).toEqual(['5', '3']);
    await tapLater('10');
    expect(journal().stamp).toEqual({ places: 10, foods: 3 });
    expect(pressed()).toEqual(['10', '3']);
    expect(paragraphs()).toEqual(expect.arrayContaining(['0/81 DAMGA', 'Damga için 10 yer ve 3 lezzet.']));
    // "3" ve "5" iki grupta da vardır; ilki YER'dedir.
    await tap('3', 0);
    await tap('1');
    expect(journal().stamp).toEqual({ places: 3, foods: 1 });
    expect(paragraphs()).toContain('Damga için 3 yer ve 1 lezzet.');
    expect(controller.getState().undoable).toBeNull();
  });

  it('eşik düşünce damgalar aynı tarihle geri gelir; varsayılan dosyaya yazılmaz', async () => {
    const { journal } = start({ ...SAMPLE_JOURNAL, stamp: { places: 10, foods: 3 } }, '#/pasaport');
    expect(links('#/pasaport/27')[0].textContent).toBe('GaziantepYer 6/10Lezzet 3/3');
    await tap(OPEN);
    await tapLater(String(DEFAULT_STAMP_THRESHOLD.places), 0);
    expect(journal()).not.toHaveProperty('stamp');
    expect(paragraphs()).toContain('6/81 DAMGA');
    expect(links('#/pasaport/27')[0].textContent).toBe('Gaziantep14.11.2026');
  });

  it('seçim çipleri en az 44 piksel geniştir ve adlı iki gruptadır', async () => {
    start(SAMPLE_JOURNAL, '#/pasaport');
    await tap(OPEN);
    const groups = page.querySelector('dialog')?.descendants().filter((node) => node.attributes.get('role') === 'group') ?? [];
    expect(groups.map((group) => [group.attributes.get('aria-label'), group.childNodes.map((chip) => chip.textContent)])).toEqual([
      ['YER', ['3', '5', '10']],
      ['LEZZET', ['1', '3', '5']],
    ]);
    for (const chip of groups.flatMap((group) => group.childNodes)) {
      expect(chip.attributes.get('class')?.split(' ')).toEqual(expect.arrayContaining(['min-h-touch-min', 'min-w-touch-min']));
    }
  });

  it('açılınca odak başlıktadır; geri tuşu kapatır, odak düğmeye döner', async () => {
    start(SAMPLE_JOURNAL, '#/pasaport');
    await tap(OPEN);
    expect(page.activeElement.textContent).toBe('Damga eşiği');
    await act(async () => void expect(closeOpenOverlay()).toBe(true));
    await wait(0);
    expect(sheetOpen()).toBe(false);
    expect(isOverlayOpen()).toBe(false);
    expect(page.activeElement.textContent).toBe(OPEN);
  });

  it('açılıştan ve kapanıştan sonraki 350 ms içindeki dokunuş sayılmaz', async () => {
    const { journal } = start(SAMPLE_JOURNAL, '#/pasaport');
    await tap(OPEN);
    await wait(349);
    await tap('10');
    expect(journal()).not.toHaveProperty('stamp');
    await wait(1);
    await tap('Kapat');
    await wait(349);
    expect(sheetOpen()).toBe(false);
    await tap(OPEN);
    expect(sheetOpen()).toBe(false);
    await wait(1);
    await tap(OPEN);
    expect(sheetOpen()).toBe(true);
  });
});

describe('ilin pasaport sayfasında kayıtlar', () => {
  // Elazığ: gerekenden bir eksik yer, tamamı lezzet.
  const almost = journalWith({
    ...visitsOf(23, 'yer', Array<string>(4).fill('2026-08-14')),
    ...visitsOf(23, 'lezzet', Array<string>(3).fill('2026-08-14')),
  });
  const fifth = recordKeys(23, 'yer')[4];
  const { type, id } = parseEntryKey(fifth) as { type: RecordType; id: string };

  it('daire işaret sayfasını açar; sayfada silme yoktur', async () => {
    start(SAMPLE_JOURNAL, '#/pasaport/27');
    const circle = page.descendants().find((node) => node.attributes.get('aria-haspopup') === 'dialog');
    await act(async () => void circle?.dispatch('click'));
    const buttons = page.querySelector('dialog')?.descendants().filter(({ nodeName }) => nodeName === 'BUTTON') ?? [];
    expect(buttons.map((node) => node.textContent)).toEqual(['Bir ziyaret daha ekle', 'Kaydı aç']);
  });

  it('bir ziyaret daha eklenince satır başa geçer; daire basılmaz (bütün satırlar zaten gidilmiştir), odak dairede kalır', async () => {
    start(almost, '#/pasaport/23');
    const rows = () => page.descendants().filter((node) => /^#\/il\/23\/(yer|lezzet)\//.test(node.attributes.get('href') ?? ''));
    const last = rows().at(-1) as FakeNode;
    const button = last.parentNode?.querySelector('button') as FakeNode;
    const circle = button.attributes.get('aria-label') as string;
    await tap(circle);
    await tapLater('Bir ziyaret daha ekle');
    await tapLater('Bitti');
    await wait(0);
    expect(sheetOpen()).toBe(false);
    expect(rows()[0] === last).toBe(true);
    expect(page.descendants().filter((node) => node.attributes.get('class')?.includes('animate-'))).toEqual([]);
    expect(page.activeElement === button).toBe(true);
  });

  it('“Geri al” kaydı kaldırınca damga ve sayılar birlikte güncellenir, odak ana bölgeye geçer', async () => {
    const { controller } = start(almost, '#/pasaport/23');
    await act(async () => void controller.addVisit(type, id));
    expect(headings()).toEqual(['DAMGA İÇİN', 'İLK GİDİŞİN', 'BURADA 8 KAYDIN']);
    expect(page.textContent).toContain('Yer5, gereken 5');
    expect(page.textContent).toContain('23.12.2026');
    await tap('Geri al');
    expect(headings()).toContain('BURADA 7 KAYDIN');
    expect(page.textContent).toContain('Yer4, gereken 5');
    expect(page.textContent).not.toContain('23.12.2026');
    expect(page.activeElement === page.querySelector('main')).toBe(true);
  });

  it('son kayıt da geri alınınca boş durum görünür, odak yine ana bölgededir', async () => {
    const { controller } = start(journalWith({}), '#/pasaport/23');
    await act(async () => void controller.addVisit(type, id));
    await tap('Geri al');
    expect(paragraphs()).toContain('Bu ilde henüz kaydın yok.');
    expect(page.activeElement === page.querySelector('main')).toBe(true);
  });

  it('kayıt sayfasında ziyaret silinip geri dönülünce sayılar günceldir', async () => {
    const { journal } = start({ ...almost, entries: { ...almost.entries, [fifth]: { visits: [{ date: '2026-09-01' }] } } }, '#/pasaport/23');
    expect(headings()).toContain('BURADA 8 KAYDIN');
    await act(async () => void links(`#/il/23/${type}/${id}`)[0].dispatch('click'));
    await tap('01.09.2026 ziyaretini düzenle');
    await tapLater('Ziyareti sil');
    await tapLater('Sil');
    await wait(0);
    expect(journal().entries).not.toHaveProperty(fifth);
    await browserBack('#/pasaport/23');
    expect(headings()).toContain('BURADA 7 KAYDIN');
    expect(page.textContent).toContain('Yer4, gereken 5');
  });
});

describe('geri dönüş', () => {
  const open = (hash: string) => act(async () => void links(hash)[0].dispatch('click'));

  it('Pasaport’tan girildiyse Pasaport’a, eski kaydırma yerine döner', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    start(SAMPLE_JOURNAL, '#/pasaport');
    Object.assign(window, { scrollY: 1234 });
    await open('#/pasaport/27');
    expect([title(), scrollTo.mock.lastCall]).toEqual(['Gaziantep', [0, 0]]);
    Object.assign(window, { scrollY: 0 });
    await tap('Geri');
    expect([title(), scrollTo.mock.lastCall]).toEqual(['Pasaport', [0, 1234]]);
  });

  it('il sayfasından girildiyse il sayfasına döner', async () => {
    start(SAMPLE_JOURNAL, '#/il/53');
    await tap('Damgalandı · 14.07.2026');
    expect(headings()).toContain('DAMGA İÇİN');
    await tap('Geri');
    expect(links('#/pasaport/53')).toHaveLength(1);
    expect(headings()).not.toContain('DAMGA İÇİN');
  });

  it('doğrudan adresle açıldıysa üst ekranlara çıkar', async () => {
    start(SAMPLE_JOURNAL, '#/pasaport/27');
    await tap('Geri');
    expect(title()).toBe('Pasaport');
    await tap('Geri');
    expect(title()).toBe('Defterim');
  });
});
