// Yıl özetinin dokunuşla değişen yanları: yıl çipleri ve geri dönüş, hedef sayfası, kaydetme, odak, işaret sayfası ve
// geri al. Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, enterAddress, mount, page, returnFromBackground } from './dom.testHelper';
import { MarkSheetProvider } from '../components/MarkSheet';
import { backupText, parseBackup } from '../lib/backup/backup';
import { createJournalController, readyState } from '../lib/journal/controller';
import { goalOf, parseEntryKey, parseJournalFile, type Journal, type YearGoal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL, SAMPLE_TODAY, journalWith, recordKeys } from '../lib/journal/sampleJournal.testHelper';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter, type FileAdapter } from '../lib/journal/storage';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { closeOpenOverlay } from '../lib/overlay';
import type { RecordType } from '../lib/route';
import { JournalScreen } from './JournalScreen';
import { PassportScreen } from './PassportScreen';
import { YearScreen } from './YearScreen';

let cleanup: (() => void)[] = [];

function Current() {
  const { route } = useNavigation();
  switch (route.name) {
    case 'year':
      return <YearScreen year={route.year} />;
    case 'passport':
      return <PassportScreen />;
    default:
      return <JournalScreen />;
  }
}

function start(journal: Journal, hash: string, adapter: FileAdapter = createMemoryAdapter()) {
  const controller = createJournalController({ storage: createJournalStorage(adapter), initialState: readyState(journal) });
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
  return { controller, goal: (year: number) => goalOf(controller.getState().journal, year) };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const sheet = () => page.querySelector('dialog');

// Adı ya da yazısı verilen düğmeler ve bağlantılar; sayfa açıkken yalnızca sayfadakiler.
function targets(text: string): FakeNode[] {
  return (sheet() ?? page)
    .descendants()
    .filter((node) => /^(BUTTON|A)$/.test(node.nodeName) && (node.textContent === text || node.attributes.get('aria-label') === text));
}

async function tap(text: string) {
  const [target] = targets(text);
  expect(target, text).toBeDefined();
  await act(async () => {
    target.focus();
    target.dispatch('click');
  });
}

async function tapTimes(text: string, times: number) {
  for (let i = 0; i < times; i += 1) {
    await tap(text);
  }
}

async function openGoals(opener = 'Hedef koy') {
  await tap(opener);
  await wait(350);
}

const title = () => page.querySelector('h1')?.textContent;
const headings = () => page.descendants().filter(({ nodeName }) => nodeName === 'H2').map((node) => node.textContent);
const passive = (name: string) => targets(name)[0].attributes.get('aria-disabled') === 'true';
const liveRegions = () => (sheet()?.descendants() ?? []).filter((node) => node.attributes.has('aria-live'));
const values = () => liveRegions().map((node) => node.textContent);
const withGoal = (year: number, goal: YearGoal, journal: Journal = SAMPLE_JOURNAL): Journal => ({ ...journal, goals: { [year]: goal } });

const MORE = { provinces: 'Yeni il hedefini artır', places: 'Yeni yer hedefini artır', foods: 'Yeni lezzet hedefini artır' };
const LESS = { provinces: 'Yeni il hedefini azalt', places: 'Yeni yer hedefini azalt', foods: 'Yeni lezzet hedefini azalt' };

describe('yıl çipleri', () => {
  it('dokununca o yıla geçilir, odak çipte kalır; geri tuşu yılları gezmeden gelinen ekrana döner', async () => {
    start(SAMPLE_JOURNAL, '#/pasaport');
    await enterAddress('#/ozet/2026');
    expect(title()).toBe('2026');
    await tap('2025');
    expect([title(), window.location.hash]).toEqual(['2025', '#/ozet/2025']);
    expect(page.activeElement.textContent).toBe('2025');
    expect(page.activeElement.attributes.get('aria-pressed')).toBe('true');
    await tap('2027');
    expect(title()).toBe('2027');
    await tap('Geri');
    expect(title()).toBe('Pasaport');
  });

  it('doğrudan adresle açıldıysa geri tuşu Defterim’e çıkar', async () => {
    start(SAMPLE_JOURNAL, '#/ozet/2026');
    await tap('2025');
    await tap('Geri');
    expect(title()).toBe('Defterim');
  });

  it('adresten açılan kayıtsız yılın çipi başka yıla geçilince kalkar; hedef konan yılınki durur', async () => {
    const { controller } = start(SAMPLE_JOURNAL, '#/ozet/1999');
    const years = () => page.descendants().filter((node) => /^\d{4}$/.test(node.textContent) && node.nodeName === 'BUTTON').map((node) => node.textContent);
    expect(years()).toEqual(['2027', '2026', '2025', '1999']);
    await act(async () => void controller.setGoal(2030, 'provinces', 1));
    await tap('2026');
    expect(years()).toEqual(['2030', '2027', '2026', '2025']);
  });
});

describe('hedef sayfası', () => {
  it('başlığı yıllıdır; “Yok”tan artınca il 1, yer ve lezzet 5 olur, defter ve arkadaki bölüm hemen değişir', async () => {
    const { controller, goal } = start(SAMPLE_JOURNAL, '#/ozet/2026');
    await openGoals();
    expect(sheet()?.querySelector('h2')?.textContent).toBe('2026 hedefin');
    expect(values()).toEqual(['Yok', 'Yok', 'Yok']);
    await tap(MORE.provinces);
    expect(goal(2026)).toEqual({ provinces: 1 });
    await tap(MORE.places);
    await tap(MORE.foods);
    expect(goal(2026)).toEqual({ provinces: 1, places: 5, foods: 5 });
    expect(values()).toEqual(['1', '5', '5']);
    expect(page.querySelector('main')?.textContent).toContain('HEDEFİNYeni il8/1Hedef tamamYeni yer37/5Hedef tamamYeni lezzet25/5Hedef tamamHedefi değiştir');
    expect(controller.getState().undoable).toBeNull();
  });

  it('en azdan azalınca “Yok”a döner; son hedef kalkınca alan da kalkar', async () => {
    const { controller, goal } = start(withGoal(2026, { provinces: 1, places: 5, foods: 10 }), '#/ozet/2026');
    await openGoals('Hedefi değiştir');
    await tap(LESS.provinces);
    await tap(LESS.places);
    await tap(LESS.foods);
    expect(values()).toEqual(['Yok', 'Yok', '5']);
    expect(goal(2026)).toEqual({ foods: 5 });
    await tap(LESS.foods);
    expect(controller.getState().journal).not.toHaveProperty('goals');
    expect(targets('Kapat')).toHaveLength(1);
  });

  it('beşin katı olmayan değer dokunulan yöndeki kata gider', async () => {
    const { goal } = start(withGoal(2026, { places: 12, foods: 12 }), '#/ozet/2026');
    await openGoals('Hedefi değiştir');
    await tap(MORE.places);
    await tap(LESS.foods);
    expect(goal(2026)).toEqual({ places: 15, foods: 10 });
  });

  it('“Yok”ta azalt, 81 ve 500’de artır pasiftir; pasife dokunmak defteri değiştirmez', async () => {
    const { controller } = start(withGoal(2026, { provinces: 81, places: 500 }), '#/ozet/2026');
    await openGoals('Hedefi değiştir');
    expect(Object.values(MORE).map(passive)).toEqual([true, true, false]);
    expect(Object.values(LESS).map(passive)).toEqual([false, false, true]);
    const before = controller.getState().journal;
    for (const name of [MORE.provinces, MORE.places, LESS.foods]) {
      await tap(name);
    }
    expect(controller.getState().journal).toBe(before);
  });

  it('art arda on dokunuş tek tek sayılır; süren yazmanın ardından yalnızca son değer yazılır', async () => {
    const memory = createMemoryAdapter();
    let release = () => {};
    const gate = new Promise<void>((resolve) => void (release = resolve));
    const written: (number | undefined)[] = [];
    const slow: FileAdapter = {
      ...memory,
      async writeText(name, text) {
        written.push(goalOf(parseJournalFile(text).journal, 2026)?.provinces);
        await gate;
        await memory.writeText(name, text);
      },
    };
    const { controller, goal } = start(SAMPLE_JOURNAL, '#/ozet/2026', slow);
    await openGoals();
    // Dokunuşlar arasında zaman geçmez: açılış koruması dışında bekleme yoktur.
    await tapTimes(MORE.provinces, 10);
    expect(goal(2026)).toEqual({ provinces: 10 });
    expect(written).toEqual([1]);
    release();
    await act(async () => controller.flush());
    expect(written).toEqual([1, 10]);
    expect(parseJournalFile(memory.files.get(CURRENT_FILE) ?? '').journal.goals).toEqual({ 2026: { provinces: 10 } });
    expect(controller.getState().saveState).toBe('idle');
  });

  it('açılıştan sonraki 350 ms içindeki dokunuş sayılmaz', async () => {
    const { goal } = start(SAMPLE_JOURNAL, '#/ozet/2026');
    await tap('Hedef koy');
    await wait(349);
    await tap(MORE.provinces);
    expect(goal(2026)).toBeUndefined();
    await wait(1);
    await tapTimes(MORE.provinces, 2);
    expect(goal(2026)).toEqual({ provinces: 2 });
  });

  it('düğmeler adlıdır, en az 44 pikseldir; yazı alanı yoktur', async () => {
    start(SAMPLE_JOURNAL, '#/ozet/2026');
    await openGoals();
    const buttons = sheet()?.descendants().filter(({ nodeName }) => nodeName === 'BUTTON') ?? [];
    expect(buttons.slice(0, 6).map((node) => node.attributes.get('aria-label'))).toEqual(
      (['provinces', 'places', 'foods'] as const).flatMap((kind) => [LESS[kind], MORE[kind]]),
    );
    for (const button of buttons.slice(0, 6)) {
      expect(button.attributes.get('class')?.split(' ')).toContain('size-touch');
    }
    expect(sheet()?.querySelector('input')).toBeNull();
  });

  it('değişen değer tek canlı bölgede yazar; ötekiler değişmez', async () => {
    start(SAMPLE_JOURNAL, '#/ozet/2026');
    await openGoals();
    const regions = liveRegions();
    expect(regions).toHaveLength(3);
    await tap(MORE.places);
    // Aynı öğeler: sökülüp yeniden kurulan bölge okunmazdı.
    expect(liveRegions().every((node, index) => node === regions[index])).toBe(true);
    expect(values()).toEqual(['Yok', '5', 'Yok']);
    expect(sheet()?.descendants().filter((node) => node.nodeType === 3 && node.textContent === '5')).toHaveLength(1);
  });

  it('dokunulan düğme pasifleşince odak onda kalır', async () => {
    start(withGoal(2026, { provinces: 80, places: 5 }), '#/ozet/2026');
    await openGoals('Hedefi değiştir');
    for (const name of [MORE.provinces, LESS.places]) {
      await tap(name);
      expect(passive(name), name).toBe(true);
      expect(page.activeElement.attributes.get('aria-label')).toBe(name);
      // Tarayıcı, disabled yazılan öğenin odağını düşürür.
      expect(page.activeElement.attributes.has('disabled')).toBe(false);
    }
  });

  it('açılınca odak başlıktadır; hedef konduktan sonra kapanınca yazısı değişen aynı düğmeye döner', async () => {
    start(SAMPLE_JOURNAL, '#/ozet/2026');
    await openGoals();
    expect(page.activeElement.textContent).toBe('2026 hedefin');
    await tap(MORE.provinces);
    await act(async () => void expect(closeOpenOverlay()).toBe(true));
    await wait(0);
    expect(sheet()).toBeNull();
    expect(page.activeElement.textContent).toBe('Hedefi değiştir');
  });

  it('sayfa açıkken yıl biterse sayfa kapanana kadar durur; düğme kalmadığı için odak ana bölgeye geçer', async () => {
    const { goal } = start(SAMPLE_JOURNAL, '#/ozet/2026');
    await openGoals();
    vi.setSystemTime(new Date(2027, 0, 1, 0, 0, 1));
    await tap(MORE.provinces);
    expect(goal(2026)).toEqual({ provinces: 1 });
    await tap('Kapat');
    await wait(0);
    expect(targets('Hedefi değiştir')).toEqual([]);
    expect(page.activeElement === page.querySelector('main')).toBe(true);
  });
});

describe('gün değişimi', () => {
  const main = () => page.querySelector('main')?.textContent;

  it('uygulama ertesi gün öne gelince dönem ve yılın yeri yeni güne göredir', async () => {
    start(SAMPLE_JOURNAL, '#/ozet/2026');
    expect(main()).toContain('1 OCAK – 23 ARALIK');
    expect(targets('Hedef koy')).toHaveLength(1);
    await returnFromBackground(() => vi.setSystemTime(new Date(2026, 11, 24, 8)));
    expect(main()).toContain('1 OCAK – 24 ARALIK');
    await returnFromBackground(() => vi.setSystemTime(new Date(2027, 0, 1, 8)));
    expect(main()).toContain('1 OCAK – 31 ARALIK');
    expect(targets('Hedef koy')).toEqual([]);
  });
});

describe('gelecek yılın hedefi', () => {
  it('aralıkta konur, dosyaya yazılır ve yedekten geri gelir', async () => {
    const memory = createMemoryAdapter();
    const { controller } = start(SAMPLE_JOURNAL, '#/ozet/2026', memory);
    await tap('2027');
    await openGoals();
    expect(sheet()?.querySelector('h2')?.textContent).toBe('2027 hedefin');
    await tapTimes(MORE.provinces, 12);
    await tapTimes(MORE.places, 2);
    await act(async () => controller.flush());
    const goals = { 2027: { provinces: 12, places: 10 } };
    expect(parseJournalFile(memory.files.get(CURRENT_FILE) ?? '').journal.goals).toEqual(goals);
    const backup = parseBackup(backupText(controller.getState().journal), SAMPLE_TODAY);
    expect(backup.ok && backup.journal.goals).toEqual(goals);
    // Boş defterli telefona geri yüklenince ekran aynı hedefi gösterir.
    cleanup.forEach((run) => run());
    cleanup = [];
    const restored = start(journalWith({}), '#/ozet/2027');
    await act(async () => void (await restored.controller.replaceJournal((backup as { journal: Journal }).journal)));
    expect(page.querySelector('main')?.textContent).toContain('HEDEFİNYeni il0/12Yeni yer0/10Hedefi değiştir');
  });
});

describe('kayıt satırları', () => {
  const [first, second] = recordKeys(23, 'yer');
  const { type, id } = parseEntryKey(second) as { type: RecordType; id: string };
  const circles = () => page.descendants().filter((node) => node.attributes.get('aria-haspopup') === 'dialog' && node.attributes.has('aria-label'));

  it('daire işaret sayfasını açar; kapanınca odak daireye döner', async () => {
    start(SAMPLE_JOURNAL, '#/ozet/2026');
    const [circle] = circles();
    await act(async () => {
      circle.focus();
      circle.dispatch('click');
    });
    expect(targets('Bir ziyaret daha ekle')).toHaveLength(1);
    await act(async () => void closeOpenOverlay());
    await wait(0);
    expect(page.activeElement === circle).toBe(true);
  });

  it('“Geri al” kaydı kaldırınca sayılar ve bölümler birlikte güncellenir, odak ana bölgeye geçer', async () => {
    const { controller } = start(journalWith({ [first]: ['2026-05-01'] }), '#/ozet/2026');
    await act(async () => void controller.addVisit(type, id));
    expect(headings()).toEqual(['YILIN İLK KAYDI', 'YILIN SON KAYDI', 'AYLAR', 'PAYLAŞ']);
    expect(page.textContent).toContain('Aralık1 kayıt');
    await tap('Geri al');
    expect(headings()).toEqual(['YILIN İLK KAYDI', 'AYLAR', 'PAYLAŞ']);
    expect(page.textContent).not.toContain('Aralık1 kayıt');
    expect(page.activeElement === page.querySelector('main')).toBe(true);
  });

  it('yılın tek kaydı geri alınınca boş yıl metni gelir', async () => {
    const { controller } = start(journalWith({}), '#/ozet/2026');
    await act(async () => void controller.addVisit(type, id));
    await tap('Geri al');
    expect(headings()).toEqual([]);
    expect(page.textContent).toContain('Bu yıl henüz kaydın yok.');
    expect(page.activeElement === page.querySelector('main')).toBe(true);
  });
});
