// "BUGÜN GEÇMİŞTE"nin dokunuşla değişen yanları: kalan satırları açma, odak, ekrandan çıkıp dönme, işaret sayfası.
// Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserBack, mount, page, returnFromBackground, type FakeNode } from './dom.testHelper';
import { MarkSheetProvider } from '../components/MarkSheet';
import { createJournalController, readyState } from '../lib/journal/controller';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_NAMES, SAMPLE_JOURNAL, journalWith, recordKeys } from '../lib/journal/sampleJournal.testHelper';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { onThisDay } from '../lib/journal/years';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { JournalScreen } from './JournalScreen';
import { ListsScreen } from './ListsScreen';
import { PassportScreen } from './PassportScreen';
import { QuizScreen } from './QuizScreen';
import { StatsScreen } from './StatsScreen';
import { atlasByPlate } from '../data/atlas/index.ts';
import { TripsScreen } from './TripsScreen';
import { YearScreen } from './YearScreen';

const TODAY = new Date(2026, 11, 23, 12);
const FIVE = journalWith(Object.fromEntries(recordKeys(27, 'yer').slice(0, 5).map((key) => [key, ['2025-12-23']])));
const NAMES = onThisDay(FIVE, '2026-12-23', atlasByPlate).map(({ record }) => record.name);
const MORE = '2 kayıt daha göster';

let cleanup: (() => void)[] = [];

function Current() {
  const { route } = useNavigation();
  switch (route.name) {
    case 'passport':
      return <PassportScreen />;
    case 'stats':
      return <StatsScreen />;
    case 'year':
      return <YearScreen year={route.year} />;
    case 'trips':
      return <TripsScreen />;
    case 'lists':
      return <ListsScreen />;
    case 'quiz':
      return <QuizScreen />;
    default:
      return <JournalScreen />;
  }
}

function start(journal = FIVE) {
  const controller = createJournalController({ storage: createJournalStorage(createMemoryAdapter()), initialState: readyState(journal) });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <NavigationProvider>
        <MarkSheetProvider>
          <Current />
        </MarkSheetProvider>
      </NavigationProvider>
    </JournalProvider>,
    '#/defterim',
  );
  cleanup.push(unmount, controller.dispose);
  return controller;
}

beforeEach(() => {
  vi.useFakeTimers({ now: TODAY });
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

const nameOf = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
const targets = (text: string) => page.descendants().filter((node) => /^(BUTTON|A)$/.test(node.nodeName) && nameOf(node) === text);

async function tap(text: string) {
  expect(targets(text), text).toHaveLength(1);
  await act(async () => {
    targets(text)[0].focus();
    targets(text)[0].dispatch('click');
  });
}

// Bölümün satırlarının bağlantıları.
function rowLinks(): FakeNode[] {
  const section = page.descendants().find((node) => node.nodeName === 'SECTION' && node.querySelector('h2')?.textContent === 'BUGÜN GEÇMİŞTE');
  return (section?.descendants() ?? []).filter((node) => node.nodeName === 'A');
}
const rowNames = () => rowLinks().map((link) => NAMES.find((name) => link.textContent.includes(name)));

describe('kalan kayıtları göstermek', () => {
  it('düğme hepsini açar ve kalkar; odak ilk yeni satıra geçer', async () => {
    start();
    expect(rowNames()).toEqual(NAMES.slice(0, 3));
    await tap(MORE);
    expect(rowNames()).toEqual(NAMES);
    expect(targets(MORE)).toEqual([]);
    expect(page.activeElement === rowLinks()[3]).toBe(true);
  });

  it('ekrandan çıkıp dönünce yeniden üç satırdır; odak satırlara gitmez', async () => {
    start();
    await tap(MORE);
    await tap('İstatistik, 1 yıl');
    expect(page.querySelector('h1')?.textContent).toBe('İstatistik');
    await browserBack('#/defterim');
    expect(rowNames()).toEqual(NAMES.slice(0, 3));
    expect(targets(MORE)).toHaveLength(1);
    // Dönüşte odak satırlarda değil, çıkılan bağlantıda.
    expect(page.activeElement === targets('İstatistik, 1 yıl')[0]).toBe(true);
  });

  it('açıkken bir satır eksilince odak kapılmaz', async () => {
    const controller = start();
    await tap(MORE);
    await act(async () => targets('Gittiklerim')[0].focus());
    const [{ type, record }] = onThisDay(FIVE, '2026-12-23', atlasByPlate);
    await act(async () => void controller.removeVisit(type, record.id, 0));
    expect(rowNames()).toEqual(NAMES.slice(1));
    expect(page.activeElement.textContent).toBe('Gittiklerim');
  });
});

describe('“Geri al”dan sonra odak', () => {
  const onMain = () => page.activeElement === page.querySelector('main');

  it('satırı kaldırınca ana bölgeye geçer; bölümün son satırı kalkınca da', async () => {
    for (const [journal, left] of [[FIVE, 5], [journalWith({}), 0]] as const) {
      const controller = start(journal);
      const id = recordKeys(27, 'yer')[5].split(':')[1];
      await act(async () => {
        const index = controller.addVisit('yer', id) as number;
        controller.updateVisit('yer', id, index, { date: '2025-12-23' });
      });
      expect(onThisDay(controller.getState().journal, '2026-12-23', atlasByPlate)).toHaveLength(left + 1);
      expect(rowLinks().length).toBeGreaterThan(0);
      await tap('Geri al');
      expect(onThisDay(controller.getState().journal, '2026-12-23', atlasByPlate)).toHaveLength(left);
      expect(rowLinks()).toHaveLength(Math.min(left, 3));
      expect(onMain()).toBe(true);
      cleanup.forEach((run) => run());
      cleanup = [];
    }
  });

  it('satır yerinde kalıyorsa da belgenin başına düşmez', async () => {
    const controller = start();
    const { type, record } = onThisDay(FIVE, '2026-12-23', atlasByPlate)[0];
    await act(async () => void controller.addVisit(type, record.id));
    await tap('Geri al');
    expect(rowNames()).toEqual(NAMES.slice(0, 3));
    expect(onMain()).toBe(true);
  });
});

describe('satır', () => {
  it('aynı kayıt iki yıldan gelince iki ayrı satırdır', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    start(journalWith({ [recordKeys(27, 'yer')[0]]: ['2024-12-23', '2025-12-23'] }));
    expect(rowLinks()).toHaveLength(2);
    // Anahtarlar çakışsaydı react-dom uyarırdı.
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('daire işaret sayfasını açar', async () => {
    start(SAMPLE_JOURNAL);
    const [, place] = SAMPLE_NAMES.onThisDay;
    await tap(`${place}: gittim olarak işaretli, seçenekleri aç`);
    expect(page.querySelector('dialog')?.querySelector('h2')?.textContent).toBe(place);
  });
});

describe('gün değişimi', () => {
  it('uygulama ertesi gün öne gelince o günün kayıtları ve yılı gelir', async () => {
    const [first, second] = recordKeys(27, 'yer');
    start(journalWith({ [first]: ['2025-12-23'], [second]: ['2025-12-24'] }));
    const [today] = rowNames();
    await returnFromBackground(() => {});
    expect(rowNames()).toEqual([today]);
    await returnFromBackground(() => vi.setSystemTime(new Date(2026, 11, 24, 8)));
    expect(rowNames()).toHaveLength(1);
    expect(rowNames()).not.toEqual([today]);
    await returnFromBackground(() => vi.setSystemTime(new Date(2027, 0, 1, 8)));
    expect(rowNames()).toEqual([]);
    expect(targets('2027, 0 yeni il')).toHaveLength(1);
  });

  it('ekrandan çıkınca dinleyici kalmaz', () => {
    const count = () => page.listeners.filter(({ type }) => type === 'visibilitychange').length;
    const before = count();
    start();
    expect(count()).toBeGreaterThan(before);
    cleanup.forEach((run) => run());
    cleanup = [];
    expect(count()).toBe(before);
  });
});

describe('kutular', () => {
  it('kendi ekranlarını açar, geri düğmesi Defterim’e döner', async () => {
    start(SAMPLE_JOURNAL);
    const title = () => page.querySelector('h1')?.textContent;
    for (const [box, screen] of [
      ['Pasaport, 6 damga', 'Pasaport'],
      ['İstatistik, 2 yıl', 'İstatistik'],
      ['2026, 8 yeni il', '2026'],
      ['Geziler, Boş', 'Geziler'],
      ['Listelerim, Boş', 'Listelerim'],
      ['Yarışma, 10 soru', 'Yarışma'],
    ]) {
      await tap(box);
      expect(title()).toBe(screen);
      await tap('Geri');
      expect(title()).toBe('Defterim');
    }
  });
});
