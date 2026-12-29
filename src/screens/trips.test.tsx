// Geziler, gezi sayfasının başlığı ve gezi formu: çizilen hâller, kaydetme, silme, geri tuşu ve odak. Gerçek react-dom
// istemcisi küçük bir DOM taklidiyle çalışır.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, enterAddress, mount, page } from './dom.testHelper';
import { atlasByPlate } from '../data/atlas';
import { MarkSheetProvider } from '../components/MarkSheet';
import { createJournalController, readyState, LOADING_STATE, type JournalNotice, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, MAX_TRIPS, MAX_TRIP_DAYS, type Journal, type Trip } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL, SAMPLE_TODAY, SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL, journalWith, recordKeys } from '../lib/journal/sampleJournal.testHelper';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { tripSummary } from '../lib/journal/trips';
import { JournalViewProvider, createJournalViewStore } from '../lib/journalViewState';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { closeOpenOverlay } from '../lib/overlay';
import { ROW_STEP } from '../lib/searchState';
import { strings } from '../strings';
import { JournalScreen } from './JournalScreen';
import { TripScreen } from './TripScreen';
import { TripsScreen } from './TripsScreen';

const text = strings.trips;
const { form } = text;
const { karadeniz, kapadokya, nemrut } = SAMPLE_TRIP_IDS;
const [P1, P2, P3] = recordKeys(6, 'yer');
const SAVE = 'Kaydet';
const QUESTION = 'Yazdıkların silinsin mi?';

let cleanup: (() => void)[] = [];

function Current() {
  const { route } = useNavigation();
  switch (route.name) {
    case 'trips':
      return <TripsScreen />;
    case 'trip':
      return <TripScreen key={route.id} id={route.id} />;
    default:
      return <JournalScreen />;
  }
}

function open(hash: string, state: JournalState) {
  const adapter = createMemoryAdapter();
  const controller = createJournalController({ storage: createJournalStorage(adapter), initialState: state });
  // Defterin kaç kez değiştiği (kaydetme durumu sayılmaz).
  let changes = 0;
  let last = state.journal;
  controller.subscribe(() => {
    const { journal: next } = controller.getState();
    changes += next === last ? 0 : 1;
    last = next;
  });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <JournalViewProvider>
        <NavigationProvider>
          <MarkSheetProvider>
            <Current />
          </MarkSheetProvider>
        </NavigationProvider>
      </JournalViewProvider>
    </JournalProvider>,
    hash,
  );
  cleanup.push(unmount, controller.dispose);
  const journal = () => controller.getState().journal;
  return {
    journal,
    trips: () => Object.values(journal().trips ?? {}),
    changes: () => changes,
    written: () => adapter.files.get(CURRENT_FILE) ?? '',
  };
}
const start = (hash: string, journal: Journal = SAMPLE_TRIP_JOURNAL, notice?: JournalNotice) => open(hash, readyState(journal, notice));

beforeEach(() => {
  const [year, month, day] = SAMPLE_TODAY.split('-').map(Number);
  vi.useFakeTimers({ now: new Date(year, month - 1, day, 12) });
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const dialog = () => page.querySelector('dialog');
const dialogTitle = () => dialog()?.querySelector('h2')?.textContent;
const all = (tag: string) => (dialog() ?? page).descendants().filter((node) => node.nodeName === tag.toUpperCase());
const texts = (tag: string) => all(tag).map((node) => node.textContent);
const shown = () => page.querySelector('main')?.textContent ?? '';
const hash = () => window.location.hash;
const focused = () => `${page.activeElement.nodeName} ${page.activeElement.textContent}`;
const spoken = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
const target = (name: string): FakeNode | undefined =>
  (dialog() ?? page).descendants().find((node) => /^(BUTTON|A)$/.test(node.nodeName) && (node.textContent === name || spoken(node) === name));

async function press(node: FakeNode | undefined) {
  await act(async () => {
    node?.focus();
    node?.dispatch('click');
  });
}
async function tap(name: string) {
  const found = target(name);
  expect(found, name).toBeDefined();
  await press(found);
  // Çift dokunuş korumaları biter, "close" olayı gelir.
  await wait(0);
  await wait(350);
}
const row = (name: string) => all('li').find((node) => node.textContent.startsWith(name));
async function openRow(name: string) {
  await press(row(name)?.querySelector('a') ?? undefined);
  await wait(350);
}
// react-dom bu alanları öznitelik olarak değil, öğenin özelliği olarak yazar.
type Field = FakeNode & { value?: string };
const field = (label: string): Field | undefined => {
  const id = all('label').find((node) => node.textContent === label)?.attributes.get('for');
  return all('input').concat(all('textarea')).find((node) => node.attributes.get('id') === id);
};
async function type(label: string, value: string) {
  await act(async () => {
    const input = field(label);
    // react-dom, değerin değiştiğini öğenin value'sundan anlar.
    Object.assign(input ?? {}, { value });
    input?.dispatch('input');
  });
}
const values = () => [form.name, form.start, form.end, form.note].map((label) => field(label)?.value ?? '');
const canSave = () => target(SAVE)?.attributes.has('disabled') === false;
const describedBy = (label: string) => {
  const id = field(label)?.attributes.get('aria-describedby');
  return id && dialog()?.descendants().find(({ attributes }) => attributes.get('id') === id)?.textContent;
};
// Android geri tuşu: açık sayfa varsa yalnızca onu kapatır.
async function closeByBack() {
  await act(async () => void expect(closeOpenOverlay()).toBe(true));
  await wait(0);
  await wait(350);
}
const withTrips = (trips: Record<string, Trip>, journal: Journal = SAMPLE_JOURNAL): Journal => ({ ...journal, trips });
const LOOSE = '14 – 15.11.2026, Gaziantep, 13 kayıt: gezi yap';

describe('çizelge', () => {
  it('örnek defterin bölümleri ve satırları', () => {
    start('#/geziler');
    expect(texts('h1')).toEqual(['Geziler']);
    expect(shown()).toContain('3 GEZİ · 19 GEZİ GÜNÜ');
    expect(page.querySelector('main')?.descendants().filter(({ nodeName }) => nodeName === 'SECTION').map((section) => [
      section.querySelector('h2')?.textContent,
      ...section.descendants().filter(({ nodeName }) => nodeName === 'LI').map(({ textContent }) => textContent),
    ])).toEqual([
      ['PLANLADIKLARIN', 'Nemrut hafta sonu10 – 11.04.2027 · rotada 5 durak'],
      [
        '2026',
        '14 – 15.11.2026Gaziantep · 13 kayıt · geziye bağlı değil',
        '05.09.2026Malatya · 3 kayıt · geziye bağlı değil',
        '14.08.2026Elazığ · 4 kayıt · geziye bağlı değil',
        'Karadeniz 202612 – 16.07.2026 · 3 il · 18 kayıt',
        'Kapadokya22 – 26.04.2026 · 4 il · 26 kayıt',
      ],
      [
        '2025',
        '23.12.2025Elazığ · 2 kayıt · geziye bağlı değil',
        '28 – 31.10.20253 il · 21 kayıt · geziye bağlı değil',
        '19 – 20.07.20252 il · 7 kayıt · geziye bağlı değil',
        '03.05.2025Elazığ · 3 kayıt · geziye bağlı değil',
      ],
    ]);
    // Açılışta görünüm çizelgedir.
    expect([text.calendar.timeline, text.calendar.calendar].map((name) => target(name)?.attributes.get('aria-pressed'))).toEqual(['true', 'false']);
  });

  it('her satır tek bağlantı ya da düğmedir, en az 48 yüksektir ve tek okunuşu vardır', () => {
    start('#/geziler');
    const targets = all('li').map((item) => item.descendants().filter(({ nodeName }) => /^(A|BUTTON)$/.test(nodeName)));
    expect(targets.every((found) => found.length === 1)).toBe(true);
    expect(targets.every(([found]) => found.attributes.get('class')?.split(' ').includes('min-h-touch'))).toBe(true);
    expect(targets.map(([found]) => found.nodeName).join(' ')).toBe('A BUTTON BUTTON BUTTON A A BUTTON BUTTON BUTTON BUTTON');
    expect(spoken(targets[1][0])).toBe(LOOSE);
    expect(spoken(targets[7][0])).toBe('28 – 31.10.2025, 3 il, 21 kayıt: gezi yap');
    expect(targets[4][0].attributes.get('href')).toBe(`#/gezi/${karadeniz}`);
  });

  it('kaydı ve rotası olmayan geziler, tarihsizler ve tek il', () => {
    const journal = journalWith({ [P1]: [{ trip: 'gtest04' }] }, {
      trips: {
        gtest01: { name: 'Geçmiş', start: '2026-01-02', end: '2026-01-03' },
        gtest02: { name: 'Rotasız', start: '2027-01-02', end: '2027-01-02' },
        gtest03: { name: 'Bir gün' },
        gtest04: { name: 'Eskiden' },
      },
    });
    start('#/geziler', journal);
    expect(shown()).toContain('4 GEZİ');
    expect(shown()).not.toContain('GEZİ GÜNÜ');
    expect(texts('h2')).toEqual(['PLANLADIKLARIN', '2026', 'TARİHİ YAZILMAMIŞ']);
    expect(texts('li')).toEqual(['Rotasız02.01.2027 · rota yok', 'Bir günrota yok', 'Geçmiş02 – 03.01.2026 · kayıt yok', 'EskidenAnkara · 1 kayıt']);
  });

  it('bütün ziyaretleri “Hiçbiri” olan günler düğme değildir', () => {
    start('#/geziler', journalWith({ [P1]: [{ date: '2026-05-01', trip: 'none' }], [P2]: ['2026-06-01', { date: '2026-06-01', trip: 'none' }] }));
    expect(all('li').map((item) => [item.textContent.slice(0, 10), item.querySelector('button') !== null, item.querySelector('svg') !== null])).toEqual([
      ['01.06.2026', true, true],
      ['01.05.2026', false, false],
    ]);
  });

  it.each<[string, Journal]>([
    ['boş', EMPTY_JOURNAL],
    ['yalnızca tarihsiz ziyaretli', journalWith({ [P1]: [undefined] })],
  ])('%s defterde yol gösteren metin ve “Yeni gezi” çizilir', async (_name, journal) => {
    start('#/geziler', journal);
    expect(texts('p')).toEqual(['Henüz gezin yok. Bir ad ve tarih aralığı yaz; o günlerin kayıtları kendiliğinden gelir.']);
    expect(all('li')).toEqual([]);
    await tap(text.create);
    expect(dialogTitle()).toBe('Yeni gezi');
  });

  // Ayrı günlerde birer ziyaret: her gün bir satır.
  const spread = (count: number) => journalWith({ [P1]: Array.from({ length: count }, (_, index) => `${2026 - Math.floor(index / 100)}-${String(1 + Math.floor((index % 100) / 14)).padStart(2, '0')}-${String(1 + (index % 14) * 2).padStart(2, '0')}`) });

  it('60 satırdan sonrası “daha göster” ile gelir, odak ilk yeni satırdadır; geziye gidip dönünce açık kalır', async () => {
    start('#/geziler', { ...spread(130), trips: { gtest01: { name: 'Eski', start: '2020-01-01', end: '2020-01-01' } } });
    expect(all('li')).toHaveLength(ROW_STEP);
    expect(texts('h2')).toEqual(['2026']);
    await tap('60 satır daha göster');
    expect(all('li')).toHaveLength(120);
    expect(all('li')[ROW_STEP].contains(page.activeElement)).toBe(true);
    await tap('11 satır daha göster');
    expect(all('li')).toHaveLength(131);
    expect(all('li')[120].contains(page.activeElement)).toBe(true);
    expect(texts('button').some((name) => name.includes('daha göster'))).toBe(false);
    await openRow('Eski');
    await browserBack('#/geziler');
    expect(all('li')).toHaveLength(131);
  });

  it('ilk yeni satır düğme değilse de odağı alır', async () => {
    start('#/geziler', spread(61), 'migration-blocked');
    await tap('1 satır daha göster');
    expect(all('li')[ROW_STEP].contains(page.activeElement)).toBe(true);
    expect(page.activeElement.nodeName).toBe('DIV');
  });

  it('200 gezide “Yeni gezi” yerine sınır yazar, günlerden de form açılmaz', () => {
    const trips = Object.fromEntries(Array.from({ length: MAX_TRIPS }, (_, index) => [`gtest${100 + index}`, { name: `Gezi ${index}`, start: '2020-01-01', end: '2020-01-02' }]));
    start('#/geziler', journalWith({ [P1]: ['2026-05-01'] }, { trips }));
    expect(target(text.create)).toBeUndefined();
    expect(shown()).toContain('En çok 200 gezi eklenebilir.');
    expect(row('01.05.2026')?.querySelector('button')).toBeNull();
  });
});

describe('yeni gezi', () => {
  it('bağlı olmayan günlerden açılan formda tarihler dolu, ad boş, odak başlıktadır; kaydedince günler gezinin satırına döner', async () => {
    const { trips } = start('#/geziler', SAMPLE_JOURNAL);
    await press(target(LOOSE));
    expect([dialogTitle(), values(), focused()]).toEqual(['Yeni gezi', ['', '2026-11-14', '2026-11-15', ''], 'H2 Yeni gezi']);
    await wait(350);
    expect(canSave()).toBe(false);
    expect(describedBy(form.name)).toBe('Geziye bir ad yaz.');
    expect(texts('p')).toContain('Bu günlerde 13 ziyaretin var; geziye kendiliğinden girer.');
    await type(form.name, 'Antep');
    await tap(SAVE);
    expect(trips()).toEqual([{ name: 'Antep', start: '2026-11-14', end: '2026-11-15' }]);
    // Kaydedince gezinin sayfası açılır.
    expect(hash()).toMatch(/^#\/gezi\/g/);
    expect([texts('h1'), shown().includes('14 – 15.11.2026')]).toEqual([['Antep'], true]);
    await browserBack('#/geziler');
    expect(row('Antep')?.textContent).toBe('Antep14 – 15.11.2026 · Gaziantep · 13 kayıt');
    expect(target(LOOSE)).toBeUndefined();
  });

  it('defter bir kez değişir ve hemen yazılır; çift dokunuş iki gezi açmaz, açılan ekrana da düşmez', async () => {
    const { trips, changes, written } = start('#/geziler', SAMPLE_JOURNAL);
    await tap(text.create);
    await type(form.name, ' Bahar ');
    const save = target(SAVE);
    await act(async () => {
      save?.dispatch('click', true, 1);
      save?.dispatch('click', true, 1);
    });
    await wait(0);
    expect([trips(), changes(), hash().startsWith('#/gezi/')]).toEqual([[{ name: 'Bahar' }], 1, true]);
    expect(written()).toContain('"Bahar"');
    // Parmağın altına alt gezinme gelmiştir.
    const nav = target(strings.nav.journal);
    await act(async () => void nav?.dispatch('click', true, 1));
    expect(texts('h1')).toEqual(['Bahar']);
    await wait(350);
    await act(async () => void nav?.dispatch('click', true, 1));
    expect(texts('h1')).toEqual(['Defterim']);
  });

  it('dokunulmamış boş form uyarısız açılır; ad yazılıp silinince ya da başka alan dolunca neden yazar', async () => {
    start('#/geziler', SAMPLE_JOURNAL);
    await tap(text.create);
    expect([canSave(), texts('p'), values()]).toEqual([false, [], ['', '', '', '']]);
    expect(target(form.clearDates)).toBeUndefined();
    expect(target(form.delete)).toBeUndefined();
    await type(form.name, 'A');
    expect([canSave(), texts('p')]).toEqual([true, []]);
    for (const blank of ['', '   ']) {
      await type(form.name, blank);
      expect([canSave(), describedBy(form.name), field(form.name)?.attributes.get('aria-invalid')]).toEqual([false, 'Geziye bir ad yaz.', 'true']);
    }
    await tap('Vazgeç');
    await tap('Yazdıklarımı sil');
    await tap(text.create);
    expect(texts('p')).toEqual([]);
    await type(form.note, 'Yağmurluk');
    expect(describedBy(form.name)).toBe('Geziye bir ad yaz.');
  });

  it('adın eksik olduğu, form açılırken var olan canlı bölgede belirir', async () => {
    start('#/geziler', SAMPLE_JOURNAL);
    await tap(text.create);
    const live = all('div').find((node) => node.attributes.get('aria-live') === 'polite');
    expect(live?.textContent).toBe('');
    await type(form.name, 'A');
    await type(form.name, '');
    expect(live?.textContent).toBe('Geziye bir ad yaz.');
    await type(form.name, 'B');
    expect(live?.textContent).toBe('');
  });

  it('adı, tarihleri ve notu yazar; tarihsiz gezi de kaydedilir', async () => {
    const { trips } = start('#/geziler', EMPTY_JOURNAL);
    await tap(text.create);
    await type(form.name, 'Ege');
    await type(form.start, '2027-05-01');
    await type(form.end, '2027-05-04');
    await type(form.note, 'Bilet al');
    await tap(form.clearDates);
    expect(values()).toEqual(['Ege', '', '', 'Bilet al']);
    expect(page.activeElement === field(form.start)).toBe(true);
    expect(target(form.clearDates)).toBeUndefined();
    await tap(SAVE);
    expect(trips()).toEqual([{ name: 'Ege', note: 'Bilet al' }]);
    expect(shown()).toContain('TARİHİ YOK');
  });
});

describe('formun tarihleri', () => {
  const problem = () => [canSave(), describedBy(form.start), describedBy(form.end)];
  const blocked = (reason: string) => [false, reason, reason];

  it('başlangıç seçilince boş bitiş dolar, dolu bitiş durur; uygunsuz aralığın nedeni yazar', async () => {
    start('#/geziler', EMPTY_JOURNAL);
    await tap(text.create);
    await type(form.name, 'Deneme');
    await type(form.start, '2026-07-12');
    expect(values().slice(1, 3)).toEqual(['2026-07-12', '2026-07-12']);
    expect(problem()).toEqual([true, undefined, undefined]);
    await type(form.end, '2026-07-16');
    await type(form.start, '2026-07-13');
    expect(values().slice(1, 3)).toEqual(['2026-07-13', '2026-07-16']);
    await type(form.end, '');
    expect(problem()).toEqual(blocked('İki tarihi de yaz ya da ikisini de boş bırak.'));
    await type(form.end, '2026-07-12');
    expect(problem()).toEqual(blocked('Bitiş, başlangıçtan önce olamaz.'));
    await type(form.end, '2027-07-14');
    expect(problem()).toEqual(blocked(`Bir gezi en çok ${MAX_TRIP_DAYS} gün olabilir.`));
    await type(form.end, '2027-07-13');
    expect(problem()).toEqual([true, undefined, undefined]);
    await type(form.start, '');
    expect(problem()).toEqual(blocked('İki tarihi de yaz ya da ikisini de boş bırak.'));
    await type(form.start, '1899-12-31');
    await type(form.end, '1900-01-01');
    expect(problem()).toEqual(blocked('Yıl 1900 ile 2100 arasında olmalı.'));
    await tap(form.clearDates);
    expect(problem()).toEqual([true, undefined, undefined]);
  });

  it('ziyaret sayısı kaydettikten sonraki sayıyla aynıdır', async () => {
    const { journal } = start('#/geziler');
    await tap(text.create);
    await type(form.name, 'Yaz');
    await type(form.start, '2026-07-14');
    await type(form.end, '2026-09-05');
    const count = Number(/Bu günlerde (\d+) ziyaretin var/.exec(texts('p').join())?.[1]);
    await tap(SAVE);
    expect(count).toBeGreaterThan(0);
    expect(tripSummary(journal(), hash().replace('#/gezi/', ''), atlasByPlate)?.visits).toBe(count);
  });

  const overlaps = () => texts('p').filter((line) => line.includes('ortak gün'));

  it('ziyareti olmayan günler ve çakışan geziler: gün sayısı ve günleri alacak gezinin adı', async () => {
    start(`#/gezi/${karadeniz}`);
    await tap(text.edit);
    expect(texts('p')).toContain('Bu günlerde 18 ziyaretin var; geziye kendiliğinden girer.');
    expect(overlaps()).toEqual([]);
    await type(form.start, '2026-04-25');
    expect(overlaps()).toEqual(['Kapadokya ile 2 ortak gün var; o günlerin ziyaretleri Karadeniz 2026 gezisine girer.']);
    await type(form.name, '');
    expect(overlaps()).toEqual(['Kapadokya ile 2 ortak gün var; o günlerin ziyaretleri bu geziye girer.']);
    await type(form.start, '2026-04-20');
    await type(form.end, '2026-04-22');
    expect(overlaps()).toEqual(['Kapadokya ile 1 ortak gün var; o günün ziyaretleri Kapadokya gezisine girer.']);
    await type(form.end, '2026-04-21');
    expect([texts('p').includes('Bu günlerde ziyaretin yok.'), overlaps()]).toEqual([true, []]);
  });

  it('aynı gün başlayan gezilerde erken biten alır', async () => {
    start('#/geziler', withTrips({ gtest01: { name: 'Uzun', start: '2026-07-12', end: '2026-07-20' }, gtest02: { name: 'Kısa', start: '2026-07-12', end: '2026-07-13' } }));
    await tap(text.create);
    await type(form.name, 'Orta');
    await type(form.start, '2026-07-12');
    await type(form.end, '2026-07-16');
    expect(overlaps()).toEqual([
      'Kısa ile 2 ortak gün var; o günlerin ziyaretleri Kısa gezisine girer.',
      'Uzun ile 5 ortak gün var; o günlerin ziyaretleri Kısa, Orta gezilerine girer.',
    ]);
    await type(form.name, '');
    expect(overlaps()).toContain('Uzun ile 5 ortak gün var; o günlerin ziyaretleri bu geziye ve Kısa gezisine girer.');
  });

  it('üç gezide ortak günler iki ayrı geziye dağılabilir', async () => {
    start(`#/gezi/gtest01`, withTrips({
      gtest01: { name: 'Bir', start: '2026-07-01', end: '2026-07-10' },
      gtest02: { name: 'İki', start: '2026-07-03', end: '2026-07-06' },
      gtest03: { name: 'Üç', start: '2026-07-05', end: '2026-07-08' },
    }));
    await tap(text.edit);
    expect(overlaps()).toEqual([
      'İki ile 4 ortak gün var; o günlerin ziyaretleri İki, Üç gezilerine girer.',
      'Üç ile 4 ortak gün var; o günlerin ziyaretleri Üç gezisine girer.',
    ]);
  });
});

describe('formdan çıkış', () => {
  // Tarayıcının kapatma isteği: "cancel" engellenmezse sayfa kapanır.
  async function escape() {
    await act(async () => {
      if (!dialog()?.dispatch('cancel', false, 0, { cancelable: true }).defaultPrevented) {
        dialog()?.close();
      }
    });
    await wait(0);
    await wait(350);
  }

  it('dışına dokunmak kapatmaz; değişiklik yokken geri tuşu sormadan kapatır, dolu gelen tarihler değişiklik sayılmaz', async () => {
    const { changes } = start('#/geziler');
    await tap(LOOSE);
    await act(async () => void dialog()?.dispatch('click'));
    await wait(350);
    expect(dialog()?.open).toBe(true);
    await closeByBack();
    expect([dialog(), changes(), hash()]).toEqual([null, 0, '#/geziler']);
    expect(spoken(page.activeElement)).toBe(LOOSE);
  });

  it.each([
    ['geri tuşu', closeByBack],
    ['tarayıcının kapatması', escape],
  ])('her alandaki değişiklikte %s sorar, ikincisi forma döner; yazılan durur', async (_name, leave) => {
    const { changes } = start(`#/gezi/${karadeniz}`);
    for (const [label, value] of [[form.name, 'Doğu Karadeniz'], [form.start, '2026-07-11'], [form.end, '2026-07-17'], [form.note, 'Sis']] as const) {
      await tap(text.edit);
      await type(label, value);
      await leave();
      expect(dialog()?.textContent, label).toContain(QUESTION);
      await leave();
      expect(dialog()?.textContent, label).not.toContain(QUESTION);
      expect(field(label)?.value).toBe(value);
      await leave();
      await tap('Yazdıklarımı sil');
      expect(dialog()).toBeNull();
    }
    expect(changes()).toBe(0);
    expect(focused()).toBe('BUTTON Düzenle');
  });
});

describe('gezi sayfası ve düzenleme', () => {
  it('tarih, ad ve “Düzenle”; Defterim sekmesi etkindir', () => {
    start(`#/gezi/${karadeniz}`);
    expect([texts('h1'), all('header')[0].textContent]).toEqual([['Karadeniz 2026'], '12 – 16.07.2026Karadeniz 2026Düzenle']);
    const active = all('nav')[0].descendants().filter(({ attributes }) => attributes.get('aria-current') === 'page');
    expect(active.map(({ textContent }) => textContent)).toEqual(['Defterim']);
  });

  it('kaydedince adı ve tarihi değişir, rotası durur; odak “Düzenle”dedir', async () => {
    const { journal, changes, written } = start(`#/gezi/${nemrut}`);
    await tap(text.edit);
    expect([dialogTitle(), values()]).toEqual(['Geziyi düzenle', ['Nemrut hafta sonu', '2027-04-10', '2027-04-11', '']]);
    await type(form.name, 'Nemrut');
    await type(form.end, '2027-04-12');
    await tap(SAVE);
    expect(journal().trips?.[nemrut]).toEqual({ ...SAMPLE_TRIP_JOURNAL.trips?.[nemrut], name: 'Nemrut', end: '2027-04-12' });
    expect([changes(), written().includes('"Nemrut"'), texts('h1'), focused()]).toEqual([1, true, ['Nemrut'], 'BUTTON Düzenle']);
  });

  it('aynı değerlerle kaydetmek defteri değiştirmez', async () => {
    const { journal, changes } = start(`#/gezi/${karadeniz}`);
    const before = journal();
    await tap(text.edit);
    await tap(SAVE);
    expect([journal() === before, changes(), dialog()]).toEqual([true, 0, null]);
  });

  it('addaki işaretler, tırnak ve emoji düz metindir; uzun ad kesilmez', async () => {
    const name = `<b>"Ege'de" & 🌊</b> ${'uzun ad '.repeat(8)}`.slice(0, 60).trim();
    const { trips } = start('#/geziler', EMPTY_JOURNAL);
    await tap(text.create);
    expect(field(form.name)?.attributes.get('maxlength')).toBe('60');
    await type(form.name, name);
    await tap(SAVE);
    expect(trips()).toEqual([{ name }]);
    expect([texts('h1'), all('b')]).toEqual([[name], []]);
    const heading = all('h1')[0].attributes.get('class') ?? '';
    expect(heading).toContain('wrap-anywhere');
    await browserBack('#/geziler');
    expect(row(name)?.textContent).toBe(`${name}rota yok`);
    expect(`${heading} ${row(name)?.descendants().map(({ attributes }) => attributes.get('class')).join(' ')}`).not.toMatch(/truncate|nowrap|line-clamp/);
  });

  it('bilinmeyen kimlik bulunamadığını yazar, Geziler’e bağlanır', async () => {
    start('#/gezi/gyoktur00');
    expect([texts('h1'), shown()]).toEqual([['Gezi'], "GeziBu gezi bulunamadı.Geziler'i aç"]);
    await tap("Geziler'i aç");
    expect(hash()).toBe('#/geziler');
  });
});

describe('geziyi silme', () => {
  const linked: Journal = withTrips(SAMPLE_TRIP_JOURNAL.trips ?? {}, journalWith({
    [P1]: [{ date: '2026-07-12', rating: 5, note: 'Sisliydi' }, { trip: karadeniz, rating: 3 }],
    [P2]: [{ date: '2026-07-13', trip: 'none' }],
    [P3]: ['2026-04-23'],
  }));
  // Ziyaretler, geziye bağları dışında.
  const visitsOf = (journal: Journal) => Object.values(journal.entries).flatMap(({ visits = [] }) => visits.map(({ date, rating, note }) => [date, rating, note]));

  async function remove() {
    await tap(text.edit);
    await tap(form.delete);
    expect(dialog()?.textContent).toContain('Ziyaretlerin ve puanların durur; gezinin adı, notu ve rotası silinir.');
    await tap(form.delete);
  }

  it('iki adımlıdır; onay açıkken geri tuşu yalnızca onayı kapatır', async () => {
    const { changes } = start(`#/gezi/${karadeniz}`, linked);
    await tap(text.edit);
    await tap(form.delete);
    await closeByBack();
    expect([dialogTitle(), dialog()?.textContent.includes(form.deleteWarning), focused()]).toEqual(['Geziyi düzenle', false, 'BUTTON Geziyi sil']);
    await closeByBack();
    expect([dialog(), changes(), hash()]).toEqual([null, 0, `#/gezi/${karadeniz}`]);
  });

  it('Geziler’den gelindiyse geri gidilir; ziyaretler, puanlar ve notlar durur', async () => {
    const { journal } = start('#/defterim', linked);
    await enterAddress('#/geziler');
    await openRow('Karadeniz 2026');
    await remove();
    expect([hash(), texts('h1')]).toEqual(['#/geziler', ['Geziler']]);
    expect(Object.keys(journal().trips ?? {}).sort()).toEqual([kapadokya, nemrut].sort());
    expect(visitsOf(journal())).toEqual(visitsOf(linked));
    // Silinen gezi geçmişte geride değildir, Geziler de iki kez yoktur.
    await browserBack('#/defterim');
    expect(texts('h1')).toEqual(['Defterim']);
  });

  it('doğrudan açılan gezide Geziler silinen adresin yerine geçer; “bulunamadı” hiç görünmez', async () => {
    start(`#/gezi/${karadeniz}`, linked);
    await tap(text.edit);
    await tap(form.delete);
    await press(target(form.delete));
    expect(shown()).not.toContain(text.notFound);
    await wait(0);
    expect(shown()).not.toContain(text.notFound);
    expect([hash(), texts('h1')]).toEqual(['#/geziler', ['Geziler']]);
  });
});

describe('defter hazır değilken', () => {
  const ADDRESSES = [['#/geziler', 'Geziler'], [`#/gezi/${karadeniz}`, 'Gezi']] as const;

  it.each(ADDRESSES)('%s yüklenirken yalnızca başlık çizilir', (address, title) => {
    open(address, LOADING_STATE);
    expect(shown()).toBe(title);
  });

  it('dosya okunamadıysa başlık ve bildirim', async () => {
    start('#/geziler', EMPTY_JOURNAL, 'load-failed');
    for (const [address, title] of ADDRESSES) {
      await enterAddress(address);
      expect(shown()).toBe(`${title}${strings.journal.notices['load-failed']}${strings.journal.retryLoad}`);
    }
  });

  it('geçiş kopyası yazılamadıysa çizelge okunur, değiştiren hiçbir düğme yoktur', async () => {
    start('#/geziler', SAMPLE_TRIP_JOURNAL, 'migration-blocked');
    expect(all('li')).toHaveLength(10);
    expect(shown()).toContain(strings.journal.notices['migration-blocked']);
    expect(target(text.create)).toBeUndefined();
    expect(all('li').filter((item) => item.querySelector('button'))).toEqual([]);
    expect(row('Karadeniz 2026')?.querySelector('a')).not.toBeNull();
    await enterAddress(`#/gezi/${karadeniz}`);
    expect([texts('h1'), target(text.edit)]).toEqual([['Karadeniz 2026'], undefined]);
    expect(shown()).toContain(strings.journal.notices['migration-blocked']);
  });

  it('kaydetme kapalıyken boş çizelge olmayan forma yönlendirmez', () => {
    start('#/geziler', EMPTY_JOURNAL, 'migration-blocked');
    expect(texts('p')).toEqual([strings.journal.notices['migration-blocked'], 'Henüz gezin yok.']);
  });
});

describe('Geziler’in görünümü', () => {
  it('açılışta çizelge ve bugünün ayı; yalnızca verilen alan değişir', () => {
    const store = createJournalViewStore();
    expect(store.getState().trips).toEqual({ mode: 'timeline', month: null, rowLimit: ROW_STEP });
    store.setTrips({ mode: 'calendar' });
    store.setTrips({ month: { year: 2026, month: 7 } });
    expect(store.getState().trips).toEqual({ mode: 'calendar', month: { year: 2026, month: 7 }, rowLimit: ROW_STEP });
  });
});
