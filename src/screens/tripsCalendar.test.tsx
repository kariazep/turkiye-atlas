// Geziler'in takvimi: ayın ızgarası, günün bölümü, ay ve yıl geçişi, bellekte kalan görünüm. Gerçek react-dom istemcisi
// küçük bir DOM taklidiyle çalışır.
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, mount, page, returnFromBackground } from './dom.testHelper';
import { MarkSheetProvider } from '../components/MarkSheet';
import { createJournalController, readyState, LOADING_STATE, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL, SAMPLE_TODAY, SAMPLE_TRIP_JOURNAL, journalWith, recordKeys } from '../lib/journal/sampleJournal.testHelper';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { JournalViewProvider } from '../lib/journalViewState';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { strings } from '../strings';
import { classesOf, descendants, parseMarkup } from './a11yRules.testHelper';
import { DayButton } from './trips/DayButton';
import { TripsScreen } from './TripsScreen';

const text = strings.trips.calendar;
const JULY_14 = '14 Temmuz 2026, 8 kayıt, Karadeniz 2026';
const JULY_13 = '13 Temmuz 2026, kayıt yok, Karadeniz 2026';
const JULY_1 = '1 Temmuz 2026, kayıt yok';
const [P1, P2, P3] = recordKeys(6, 'yer');
const [FOOD] = recordKeys(6, 'lezzet');

let cleanup: (() => void)[] = [];

function Current() {
  const { route } = useNavigation();
  return route.name === 'trips' ? <TripsScreen /> : <h1>{route.name}</h1>;
}

function open(state: JournalState) {
  const controller = createJournalController({ storage: createJournalStorage(createMemoryAdapter()), initialState: state });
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
    '#/geziler',
  );
  cleanup.push(unmount, controller.dispose);
  return { controller, close: () => cleanup.splice(-2).forEach((run) => run()) };
}

const setToday = (iso: string) => {
  const [year, month, day] = iso.split('-').map(Number);
  vi.setSystemTime(new Date(year, month - 1, day, 12));
};
beforeEach(() => {
  vi.useFakeTimers();
  setToday(SAMPLE_TODAY);
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

const all = (tag: string) => page.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const texts = (tag: string) => all(tag).map((node) => node.textContent);
const spoken = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
const button = (name: string) => all('button').find((node) => spoken(node) === name);
const days = () => all('button').filter((node) => /^\d+ \S+ \d{4},/.test(spoken(node)));
const pressedDays = () => days().filter((node) => node.attributes.get('aria-pressed') === 'true').map(spoken);
const monthTitle = () => texts('h2')[0];
const focusedName = () => spoken(page.activeElement);
const announced = () => page.descendants().find((node) => node.nodeName === 'P' && node.attributes.has('aria-live'))?.textContent;

async function tap(name: string) {
  const found = button(name);
  expect(found, name).toBeDefined();
  await act(async () => {
    found?.focus();
    found?.dispatch('click');
  });
}
async function tapTimes(name: string, times: number) {
  for (let i = 0; i < times; i += 1) {
    await tap(name);
  }
}
type Option = FakeNode & { value: string; selected: boolean };
const yearPicker = () => all('select')[0] as FakeNode & { value?: string };
const yearOptions = () => (yearPicker().options as Option[]).map((option) => option.textContent);
const chosenYear = () => (yearPicker().options as Option[]).find((option) => option.selected)?.textContent;
async function chooseYear(year: string) {
  const option = (yearPicker().options as Option[]).find((item) => item.textContent === year);
  expect(option, year).toBeDefined();
  await act(async () => {
    Object.assign(yearPicker(), { value: option?.value });
    (yearPicker().options as Option[]).forEach((item) => (item.selected = item === option));
    yearPicker().dispatch('change');
  });
}
async function openCalendar(journal: Journal = SAMPLE_TRIP_JOURNAL) {
  const app = open(readyState(journal));
  await tap(text.calendar);
  return app;
}
// Örnek defterin takvimi Aralık 2026'da açılır.
async function openJuly(journal: Journal = SAMPLE_TRIP_JOURNAL) {
  const app = await openCalendar(journal);
  await tapTimes(text.previousMonth, 5);
  expect(monthTitle()).toBe('Temmuz 2026');
  return app;
}
const hasClass = (node: FakeNode, name: string) => [node, ...node.descendants()].some((item) => item.attributes.get('class')?.split(' ').includes(name));
const numbers = (nodes: FakeNode[]) => nodes.map((node) => Number(node.textContent));

describe('ayın ızgarası', () => {
  it('bugünün ayıyla açılır; örnek defterin Temmuz 2026’sında dolu ve alt çizgili günler doğrudur, seçili gün yoktur', async () => {
    await openCalendar();
    expect([monthTitle(), chosenYear(), days().length]).toEqual(['Aralık 2026', '2026', 31]);
    await tapTimes(text.previousMonth, 5);
    expect(numbers(days())).toEqual(Array.from({ length: 31 }, (_, index) => index + 1));
    expect(numbers(days().filter((day) => hasClass(day, 'bg-accent')))).toEqual([12, 14, 16]);
    expect(numbers(days().filter((day) => hasClass(day, 'border-ink')))).toEqual([12, 13, 14, 15, 16]);
    expect([pressedDays(), texts('h2'), announced()]).toEqual([[], ['Temmuz 2026'], '']);
  });

  it('ay pazartesiden sayılan sütununda başlar: 1 Temmuz 2026 çarşamba', async () => {
    await openJuly();
    const first = days()[0] as FakeNode & { style: { gridColumnStart?: number } };
    const heads = page.descendants().find((node) => node.attributes.get('aria-hidden') === 'true' && node.textContent === 'PtSaÇaPeCuCtPz');
    expect(heads?.childNodes[Number(first.style.gridColumnStart) - 1].textContent).toBe('Ça');
    expect(days().slice(1).some((day) => 'gridColumnStart' in day.style)).toBe(false);
  });

  it('her günün okunuşu tam tarihi, kayıt sayısını ve gezileri söyler', async () => {
    await openJuly();
    expect(days().slice(11, 17).map(spoken)).toEqual([
      '12 Temmuz 2026, 7 kayıt, Karadeniz 2026',
      JULY_13,
      JULY_14,
      '15 Temmuz 2026, kayıt yok, Karadeniz 2026',
      '16 Temmuz 2026, 3 kayıt, Karadeniz 2026',
      '17 Temmuz 2026, kayıt yok',
    ]);
  });

  it('boş defterde de çizilir; defter yüklenirken görünüm düğmeleri ve takvim yoktur', async () => {
    const { close } = await openCalendar(EMPTY_JOURNAL);
    expect([days().length, texts('p')]).toEqual([31, ['', text.legend]]);
    close();
    open(LOADING_STATE);
    expect([button(text.calendar), days()]).toEqual([undefined, []]);
  });

  it('tarihi bilinmeyen kayıtların sayısı yalnızca varsa yazar', async () => {
    const { close } = await openCalendar();
    expect(texts('p')).toContain('Tarihi bilinmeyen 16 kaydın takvimde görünmez.');
    close();
    await openCalendar(journalWith({ [P1]: ['2026-12-01'] }));
    expect(texts('p').some((line) => line.includes('Tarihi bilinmeyen'))).toBe(false);
  });
});

describe('günün hâlleri', () => {
  const BITS = [false, true];
  const cases = BITS.flatMap((filled) => BITS.flatMap((inTrip) => BITS.flatMap((selected) => BITS.map((isToday) => ({ filled, inTrip, selected, isToday })))));
  const draw = ({ filled, inTrip, selected, isToday }: (typeof cases)[number]) =>
    parseMarkup(
      renderToStaticMarkup(
        <DayButton
          month={{ year: 2026, month: 7 }}
          day={{ date: '2026-07-14', day: 14, records: filled ? 2 : 0, inTrip, tripNames: [] }}
          isToday={isToday}
          selected={selected}
          onPress={() => {}}
        />,
      ),
    );

  it('on altı birleşimin her biri kendi renkleriyle çizilir; seçim ve bugün ekran okuyucuya da bildirilir', () => {
    expect(cases).toHaveLength(16);
    for (const state of cases) {
      const [day, ring, circle] = descendants(draw(state));
      const name = JSON.stringify(state);
      expect(classesOf(day).includes('border-ink'), name).toBe(state.inTrip);
      expect(classesOf(ring).includes('border-accent'), name).toBe(state.selected);
      expect(['bg-accent', 'text-on-accent'].map((item) => classesOf(circle).includes(item)), name).toEqual([state.filled, state.filled]);
      expect(classesOf(circle).includes('text-ink'), name).toBe(!state.filled);
      expect(classesOf(circle).includes('font-bold'), name).toBe(state.isToday);
      expect([day.attrs['aria-pressed'], day.attrs['aria-current']], name).toEqual([String(state.selected), state.isToday ? 'date' : undefined]);
      expect(classesOf(day), name).toContain('min-h-touch');
    }
  });

  it('hiçbir hâl yalnızca renkle ayrılmaz: renkler silinince de on altı ayrı çizim kalır', () => {
    // Renk adları tek bir "boyalı"ya iner; saydam çizgi ve zeminsiz daire hiç çizilmemiş sayılır.
    const shape = (state: (typeof cases)[number]) =>
      descendants(draw(state))
        .map((item) =>
          classesOf(item)
            .filter((name) => !/^text-(?:ink|on-accent)$/.test(name) && name !== 'border-transparent')
            .map((name) => name.replace(/^(bg|border)-(?:accent|ink)$/, '$1-boyalı'))
            .join(' '),
        )
        .join('|');
    expect(new Set(cases.map(shape)).size).toBe(16);
  });
});

describe('günün bölümü', () => {
  it('güne dokununca kayıtları gün içi sırasında açılır ve duyurulur, odak günde kalır; yeniden dokununca kapanır', async () => {
    await openJuly();
    await tap(JULY_14);
    expect(texts('h2')).toEqual(['Temmuz 2026', '14 TEMMUZ · KARADENİZ 2026']);
    const rows = all('li').map((row) => row.textContent);
    expect(rows).toHaveLength(8);
    expect(rows.every((row) => row.includes('Rize · '))).toBe(true);
    const links = all('li').map((row) => row.querySelector('a')?.attributes.get('href') ?? '');
    expect(links.map((href) => /\/(yer|lezzet|mekan)\//.exec(href)?.[1])).toEqual([...Array<string>(5).fill('yer'), ...Array<string>(3).fill('lezzet')]);
    expect(all('li').every((row) => row.querySelector('button') !== null)).toBe(true);
    expect([pressedDays(), focusedName(), announced()]).toEqual([[JULY_14], JULY_14, '14 Temmuz, 8 kayıt']);
    await tap(JULY_14);
    expect([texts('h2'), all('li'), pressedDays(), focusedName(), announced()]).toEqual([['Temmuz 2026'], [], [], JULY_14, '']);
  });

  it('başka güne dokununca bölüm o güne geçer; kaydı olmayan günde söyler, gezi günüyse gezinin adını da yazar', async () => {
    await openJuly();
    await tap(JULY_14);
    await tap(JULY_13);
    expect([pressedDays(), texts('h2')[1], all('li')]).toEqual([[JULY_13], '13 TEMMUZ · KARADENİZ 2026', []]);
    expect([texts('p').at(-1), announced()]).toEqual(['Bu gün kaydın yok.', '13 Temmuz, kayıt yok']);
    await tap(JULY_1);
    expect([texts('h2')[1], texts('p').at(-1)]).toEqual(['1 TEMMUZ', 'Bu gün kaydın yok.']);
  });

  it('başlık ve okunuş ziyaretlerin gerçek gezilerini yazar, çizgi gezinin aralığını gösterir', async () => {
    const journal = journalWith(
      {
        [P1]: [{ date: '2026-12-02', trip: 'gtest02' }, { date: '2026-12-05' }],
        [P2]: [{ date: '2026-12-03', trip: 'none' }, { date: '2026-12-10', trip: 'gtest02' }],
        [P3]: [{ date: '2026-12-05', trip: 'gtest02' }, { date: '2026-12-05' }],
        [FOOD]: [{ date: '2026-12-05' }],
      },
      { trips: { gtest01: { name: 'Kış', start: '2026-12-01', end: '2026-12-06' }, gtest02: { name: 'İzmir işi', start: '2026-05-01', end: '2026-05-02' } } },
    );
    await openCalendar(journal);
    const seen = async (day: number, name: string) => {
      await tap(name);
      return [texts('h2')[1], hasClass(days()[day - 1], 'border-ink'), all('li').length];
    };
    // Aralıktaki günün tek ziyareti elle başka geziye bağlı.
    expect(await seen(2, '2 Aralık 2026, 1 kayıt, İzmir işi')).toEqual(['2 ARALIK · İZMİR İŞİ', true, 1]);
    // Bütün ziyaretleri elle gezi dışında: çizgi durur, gezinin adı yazmaz.
    expect(await seen(3, '3 Aralık 2026, 1 kayıt')).toEqual(['3 ARALIK', true, 1]);
    // Ziyaretler iki geziye dağılıyor; iki kez gidilen kayıt tek satırdır.
    expect(await seen(5, '5 Aralık 2026, 3 kayıt, İzmir işi, Kış')).toEqual(['5 ARALIK · İZMİR İŞİ, KIŞ', true, 3]);
    // Aralık dışındaki gün: çizgi yok, ad var.
    expect(await seen(10, '10 Aralık 2026, 1 kayıt, İzmir işi')).toEqual(['10 ARALIK · İZMİR İŞİ', false, 1]);
  });

  it('günün son kaydı silinince bölüm boşalır, sayı yeniden duyurulur ve odak boşa düşmez', async () => {
    const { controller } = await openCalendar(journalWith({ [P1]: ['2026-12-02'] }));
    await tap('2 Aralık 2026, 1 kayıt');
    await act(async () => {
      all('li')[0].querySelector('button')?.focus();
      controller.removeVisit('yer', P1.slice('yer:'.length), 0);
    });
    expect([texts('p').at(-1), announced(), page.activeElement.nodeName]).toEqual(['Bu gün kaydın yok.', '2 Aralık, kayıt yok', 'MAIN']);
  });
});

describe('ay ve yıl geçişi', () => {
  it('Aralık’tan sonra yıl artar, geri dönünce azalır; seçim kalkar, geri gelmez, odak düğmede kalır', async () => {
    await openCalendar();
    await tap('23 Aralık 2026, kayıt yok');
    await tap(text.nextMonth);
    expect([monthTitle(), chosenYear(), focusedName(), pressedDays(), texts('h2').length]).toEqual(['Ocak 2027', '2027', 'Sonraki ay', [], 1]);
    await tap(text.previousMonth);
    expect([monthTitle(), chosenYear(), focusedName(), pressedDays()]).toEqual(['Aralık 2026', '2026', 'Önceki ay', []]);
  });

  it('1900 Ocak’ta önceki, 2100 Aralık’ta sonraki ay düğmesi pasiftir ve odağını korur', async () => {
    const journal = journalWith({ [P1]: ['1900-02-01', '2100-11-30'] });
    await openCalendar(journal);
    const passive = () => [text.previousMonth, text.nextMonth].map((name) => button(name)?.attributes.get('aria-disabled') === 'true');
    expect(passive()).toEqual([false, false]);
    await chooseYear('1900');
    await tapTimes(text.previousMonth, 11);
    expect([monthTitle(), passive(), focusedName()]).toEqual(['Ocak 1900', [true, false], 'Önceki ay']);
    expect(button(text.previousMonth)?.attributes.has('disabled')).toBe(false);
    await tap('1 Ocak 1900, kayıt yok');
    await tap(text.previousMonth);
    expect([monthTitle(), pressedDays()]).toEqual(['Ocak 1900', ['1 Ocak 1900, kayıt yok']]);
    await chooseYear('2100');
    await tapTimes(text.nextMonth, 11);
    expect([monthTitle(), passive(), focusedName()]).toEqual(['Aralık 2100', [false, true], 'Sonraki ay']);
    await tap(text.nextMonth);
    expect(monthTitle()).toBe('Aralık 2100');
  });

  it('yıl seçici kaydı ya da gezisi olan yılları, bu yılı ve açık yılı taşır; seçince ay durur, seçim kalkar', async () => {
    await openJuly();
    expect(yearOptions()).toEqual(['2027', '2026', '2025']);
    await tap(JULY_14);
    await chooseYear('2025');
    expect([monthTitle(), pressedDays(), texts('h2').length]).toEqual(['Temmuz 2025', [], 1]);
    await tapTimes(text.previousMonth, 7);
    expect([monthTitle(), yearOptions()]).toEqual(['Aralık 2024', ['2027', '2026', '2025', '2024']]);
    await chooseYear('2026');
    expect(yearOptions()).toEqual(['2027', '2026', '2025']);
  });
});

describe('bellekte kalan görünüm', () => {
  it('çizelgeye gidip gelince ve bir kayda girip dönünce ay ve görünüm durur; yeniden açılınca çizelge ve bu aydır', async () => {
    const { close } = await openJuly();
    await tap(text.timeline);
    expect([days(), texts('h2')[0]]).toEqual([[], strings.trips.plannedLabel]);
    await tap(text.calendar);
    expect([monthTitle(), pressedDays()]).toEqual(['Temmuz 2026', []]);
    await tap(JULY_14);
    await act(async () => void all('li')[0].querySelector('a')?.dispatch('click'));
    expect(texts('h1')).toEqual(['record']);
    await browserBack('#/geziler');
    expect(monthTitle()).toBe('Temmuz 2026');
    close();
    open(readyState(SAMPLE_JOURNAL));
    expect([days(), button(text.timeline)?.attributes.get('aria-pressed')]).toEqual([[], 'true']);
    await tap(text.calendar);
    expect(monthTitle()).toBe('Aralık 2026');
  });

  it('bugün kalındır; gün ve ay değişip uygulama öne gelince yeni güne geçer, önceki ayın seçimi kalkar', async () => {
    setToday('2026-12-31');
    await openCalendar();
    const bold = () => days().filter((day) => hasClass(day, 'font-bold') && day.attributes.get('aria-current') === 'date').map(spoken);
    expect(bold()).toEqual(['31 Aralık 2026, kayıt yok']);
    await tap('31 Aralık 2026, kayıt yok');
    await returnFromBackground(() => setToday('2027-01-01'));
    expect([monthTitle(), bold(), pressedDays(), texts('h2').length]).toEqual(['Ocak 2027', ['1 Ocak 2027, kayıt yok'], [], 1]);
    // Kullanıcının seçtiği ay günle birlikte değişmez.
    await tap(text.nextMonth);
    await returnFromBackground(() => setToday('2027-03-01'));
    expect([monthTitle(), bold()]).toEqual(['Şubat 2027', []]);
  });
});
