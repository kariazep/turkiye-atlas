// Ziyaret formundaki GEZİ alanı: ne zaman çizilir, seçenekleri, dokunuşların deftere yazdığı ve "Geri al". Gerçek
// react-dom istemcisi küçük bir DOM taklidiyle çalışır.
import { act, useLayoutEffect } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, mount, page } from '../screens/dom.testHelper';
import { atlasByPlate } from '../data/atlas';
import { createJournalController, readyState } from '../lib/journal/controller';
import { dateOfDay, dayNumber } from '../lib/journal/dates';
import { NO_TRIP, parseEntryKey, type Journal, type Trip, type Visit } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { journalWith, recordKeys } from '../lib/journal/sampleJournal.testHelper';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { UNKNOWN_TRIP, randomOf, slowTripOf } from '../lib/journal/tripJournals.testHelper';
import { tripSections, undatedLinks } from '../lib/journal/trips';
import type { RecordType } from '../lib/route';
import { strings } from '../strings';
import { MarkSheetProvider } from './MarkSheet';
import { useMarkSheet } from './markSheetContext';
import { UndoBar } from './UndoBar';

const NOW = new Date(2026, 11, 23, 12);
const TODAY = '2026-12-23';
const [A, B, C, D] = ['gmja3k2x1', 'gmja3k2x2', 'gmja3k2x3', 'gmja3k2x4'];
const TRIPS: Record<string, Trip> = {
  [A]: { name: 'Karadeniz 2026', start: '2026-07-12', end: '2026-07-16' },
  [B]: { name: 'Kapadokya', start: '2026-04-22', end: '2026-04-26' },
  [C]: { name: 'Yolda' },
  [D]: { name: 'Eskiden' },
};
const KEY = recordKeys(53, 'yer')[0];
const ID = KEY.slice(4);
const IN_A = '2026-07-14';
const IN_B = '2026-04-23';
const LONELY = '2026-01-05';
const BY_DATE = 'Karadeniz 2026 (tarihe göre)';
const NO_DATE_TRIP = 'Geziye bağlı değil (tarihe göre)';

let cleanup: (() => void)[] = [];
let sheet: ReturnType<typeof useMarkSheet>;
function CaptureSheet() {
  const actions = useMarkSheet();
  useLayoutEffect(() => {
    sheet = actions;
  }, [actions]);
  return null;
}

function start(journal: Journal) {
  const controller = createJournalController({ storage: createJournalStorage(createMemoryAdapter()), initialState: readyState(journal) });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <MarkSheetProvider>
        <CaptureSheet />
        <UndoBar />
      </MarkSheetProvider>
    </JournalProvider>,
  );
  cleanup.push(unmount, controller.dispose);
  const journalNow = () => controller.getState().journal;
  return { controller, journal: journalNow, visits: (key = KEY) => journalNow().entries[key]?.visits };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
async function openForm(index = 0, key = KEY) {
  const parsed = parseEntryKey(key);
  await act(async () => sheet.openVisit(parsed?.type as RecordType, parsed?.id ?? '', index));
  await wait(350);
}
async function openVisits(visits: readonly Visit[], trips = TRIPS) {
  const started = start(journalWith({ [KEY]: visits }, { trips }));
  await openForm();
  return started;
}
async function tap(name: string) {
  const found = page.descendants().filter((node) => node.nodeName === 'BUTTON' && node.textContent === name);
  expect(found, name).toHaveLength(1);
  await act(async () => void found[0].dispatch('click'));
  await wait(0);
  await wait(350);
}
const picker = () => page.querySelector('select');
const optionsOf = (select: FakeNode) => select.options as (FakeNode & { value: string; selected: boolean })[];
const optionTexts = () => optionsOf(picker() as FakeNode).map(({ textContent }) => textContent);
// Seçili çizilen seçeneklerin yazısı; her zaman tam bir tane olmalıdır.
const selected = () => optionsOf(picker() as FakeNode).filter((option) => option.selected).map(({ textContent }) => textContent);
// Aynı formun durağan çizimi: istemci karşılığı olmayan değerde ilk seçeneği seçer, burada ise hiçbiri seçili çizilmez.
function drawnSelection(journal: Journal, key: string, index: number): string[] {
  const { type, id } = parseEntryKey(key) as { type: RecordType; id: string };
  const markup = renderToStaticMarkup(
    <JournalProvider initialState={readyState(journal)}>
      <MarkSheetProvider initialTarget={{ type, id, form: { index, isNew: false } }}>içerik</MarkSheetProvider>
    </JournalProvider>,
  );
  return [...markup.matchAll(/<option [^>]*selected=""[^>]*>([^<]*)</g)].map((match) => match[1]);
}
async function choose(name: string) {
  const option = optionsOf(picker() as FakeNode).find(({ textContent }) => textContent === name);
  expect(option, name).toBeDefined();
  await act(async () => {
    Object.assign(picker() ?? {}, { value: option?.value });
    picker()?.dispatch('change');
  });
}
async function setDate(value: string) {
  const input = page.descendants().find((node) => node.nodeName === 'INPUT' && (node as { type?: string }).type === 'date');
  await act(async () => {
    Object.assign(input ?? {}, { value });
    input?.dispatch('input');
  });
}

describe('GEZİ alanı', () => {
  it('gezisiz defterde çizilmez; gezi varken yalnızca kendisi eklenir, TARİH’in altındadır', async () => {
    const drawn = async (trips?: Record<string, Trip>) => {
      start(journalWith({ [KEY]: [{ date: IN_A, rating: 4, note: 'Sisli' }] }, trips && { trips }));
      await openForm();
      const form = page.querySelector('dialog') as FakeNode;
      const field = form.descendants().filter((node) => node.nodeName === 'DIV' && node.childNodes.some(({ nodeName }) => nodeName === 'SELECT'));
      const before = field[0]?.parentNode?.childNodes[(field[0]?.parentNode?.childNodes.indexOf(field[0]) ?? 0) - 1]?.textContent;
      field.forEach((node) => node.parentNode?.childNodes.splice(node.parentNode.childNodes.indexOf(node), 1));
      const outline = form.descendants().map(({ nodeName, attributes, childNodes }) => [nodeName, attributes.get('class'), childNodes.length]);
      const label = field[0]?.querySelector('label')?.textContent;
      cleanup.splice(0).forEach((run) => run());
      return { count: field.length, label, before, outline, text: form.textContent };
    };
    const without = await drawn();
    const withTrips = await drawn(TRIPS);
    expect([without.count, withTrips.count, withTrips.label]).toEqual([0, 1, 'GEZİ']);
    expect(withTrips.before).toBe(`TARİH${strings.mark.noDate}`);
    expect([withTrips.outline, withTrips.text]).toEqual([without.outline, without.text]);
  });

  it('seçenekler: tarihe göre olan, “Hiçbiri”, öteki geziler yeniden eskiye, tarihsizler sonda ada göre', async () => {
    await openVisits([{ date: IN_A }]);
    expect(optionTexts()).toEqual([BY_DATE, 'Hiçbiri', 'Kapadokya', 'Eskiden', 'Yolda']);
    expect(selected()).toEqual([BY_DATE]);
  });

  it('tarihe göre gezi yoksa “Hiçbiri” yalnızca zaten seçiliyse vardır', async () => {
    await openVisits([{ date: LONELY }, { date: LONELY, trip: NO_TRIP }]);
    expect(optionTexts()).toEqual([NO_DATE_TRIP, 'Karadeniz 2026', 'Kapadokya', 'Eskiden', 'Yolda']);
    await openForm(1);
    expect(optionTexts().slice(0, 3)).toEqual([NO_DATE_TRIP, 'Hiçbiri', 'Karadeniz 2026']);
    expect(selected()).toEqual(['Hiçbiri']);
  });

  it('“Hiçbiri” ziyareti geziden çıkarır, ziyaret durur; tarihe göre olan seçilince alan silinir', async () => {
    const { visits, journal } = await openVisits([{ date: IN_A, rating: 5 }]);
    await choose('Hiçbiri');
    expect(visits()).toEqual([{ date: IN_A, rating: 5, trip: NO_TRIP }]);
    expect([selected(), tripSections(journal(), A, atlasByPlate)]).toEqual([['Hiçbiri'], []]);
    await choose('Kapadokya');
    expect(visits()).toEqual([{ date: IN_A, rating: 5, trip: B }]);
    expect(selected()).toEqual(['Kapadokya']);
    await choose(BY_DATE);
    expect(visits()).toEqual([{ date: IN_A, rating: 5 }]);
    expect(tripSections(journal(), A, atlasByPlate)).toHaveLength(1);
  });

  it('tarihe göre gelen geziyi adıyla seçmek alan yazmaz', async () => {
    const { visits, controller } = await openVisits([{ date: IN_A, trip: B }]);
    await act(async () => controller.updateVisit('yer', ID, 0, { trip: A }));
    expect(visits()).toEqual([{ date: IN_A }]);
    expect(selected()).toEqual([BY_DATE]);
  });

  it('tarih değişince ilk seçenek yeni tarihe göre yazılır, elle seçim değişmez', async () => {
    const { visits } = await openVisits([{ date: IN_A }]);
    await setDate(IN_B);
    expect([optionTexts()[0], selected()]).toEqual(['Kapadokya (tarihe göre)', ['Kapadokya (tarihe göre)']]);
    await setDate(LONELY);
    expect([optionTexts()[0], selected()]).toEqual([NO_DATE_TRIP, [NO_DATE_TRIP]]);
    await choose('Yolda');
    await setDate(IN_A);
    expect([optionTexts()[0], selected(), visits()]).toEqual([BY_DATE, ['Yolda'], [{ date: IN_A, trip: C }]]);
    await choose('Hiçbiri');
    await setDate(IN_B);
    expect([optionTexts()[0], selected()]).toEqual(['Kapadokya (tarihe göre)', ['Hiçbiri']]);
  });

  it('“Tarihini hatırlamıyorum” seçilince ilk seçenek geziye bağlı değildir; elle bağ durur', async () => {
    const { visits } = await openVisits([{ date: IN_A }]);
    await tap(strings.mark.noDate);
    expect([optionTexts()[0], selected(), visits()]).toEqual([NO_DATE_TRIP, [NO_DATE_TRIP], [{}]]);
    await choose('Karadeniz 2026');
    expect([selected(), visits()]).toEqual([['Karadeniz 2026'], [{ trip: A }]]);
  });

  it('bağlı tarihsiz ziyarete gezinin gününü verip geri alınca bağ durur', async () => {
    const { visits } = await openVisits([{ trip: A }]);
    await tap(strings.mark.noDate);
    await setDate(IN_A);
    expect([selected(), optionTexts().includes('Karadeniz 2026'), visits()]).toEqual([[BY_DATE], false, [{ date: IN_A, trip: A }]]);
    await tap(strings.mark.noDate);
    expect([selected(), visits()]).toEqual([['Karadeniz 2026'], [{ trip: A }]]);
  });

  it.each<[string, (controller: ReturnType<typeof start>['controller']) => void, string]>([
    ['gezinin tarihleri ziyareti içine alınca', (controller) => controller.updateTrip(B, { name: 'Kapadokya', start: IN_A, end: IN_A }), 'Kapadokya (tarihe göre)'],
    ['gezi yeniden adlanınca', (controller) => controller.updateTrip(B, { name: 'Nevşehir', start: IN_B, end: IN_B }), 'Nevşehir'],
    ['gezi silinince', (controller) => controller.deleteTrip(B), BY_DATE],
  ])('elle bağlı ziyaretin formu açıkken %s seçim karşılıksız kalmaz', async (_name, change, expected) => {
    const { controller } = await openVisits([{ date: IN_A, trip: B }]);
    expect(selected()).toEqual(['Kapadokya']);
    await act(async () => change(controller));
    expect(selected()).toEqual([expected]);
  });

  it('çakışan gezi silinince elle bağlı gezi tarihe göre de gelir; dosyadaki alan durur', async () => {
    const trips = { ...TRIPS, [D]: { name: 'Uzun', start: '2026-07-01', end: '2026-07-31' } };
    const { controller, visits } = await openVisits([{ date: IN_A, trip: D }], trips);
    expect([optionTexts()[0], selected()]).toEqual([BY_DATE, ['Uzun']]);
    await act(async () => controller.deleteTrip(A));
    expect([optionTexts()[0], selected(), visits()]).toEqual(['Uzun (tarihe göre)', ['Uzun (tarihe göre)'], [{ date: IN_A, trip: D }]]);
  });

  it('artık olmayan geziyi gösteren bağda ilk seçenek seçilidir; formu açmak dosyayı değiştirmez', async () => {
    const { visits, journal } = await openVisits([{ date: IN_A, trip: UNKNOWN_TRIP }]);
    expect([selected(), visits()]).toEqual([[BY_DATE], [{ date: IN_A, trip: UNKNOWN_TRIP }]]);
    expect(drawnSelection(journal(), KEY, 0)).toEqual([BY_DATE]);
  });

  it('son gezi silinince alan kalkar', async () => {
    const { controller } = await openVisits([{ date: IN_A, trip: NO_TRIP }], { [A]: TRIPS[A] });
    expect(selected()).toEqual(['Hiçbiri']);
    await act(async () => controller.deleteTrip(A));
    expect(picker()).toBeNull();
  });
});

describe('“Geri al” ve GEZİ', () => {
  it('yeni ziyaretin gezisi değişse de geri alınca ziyaret bağıyla birlikte gider', async () => {
    const journal = journalWith({ [KEY]: [{ date: IN_A }] }, { trips: TRIPS });
    const started = start(journal);
    await act(async () => sheet.openNewVisit('yer', ID));
    await wait(350);
    await choose('Kapadokya');
    await choose('Karadeniz 2026');
    expect(started.visits()).toEqual([{ date: IN_A }, { date: TODAY, trip: A }]);
    await tap(strings.mark.done);
    await tap(strings.undo.action);
    expect(started.journal()).toBe(journal);
  });

  it('eski bir ziyaretin gezisi değişince eklenen ziyaretin geri alınması biter', async () => {
    const { controller, visits } = start(journalWith({ [KEY]: [{ date: IN_A }] }, { trips: TRIPS }));
    await act(async () => void controller.addVisit('yer', ID));
    await openForm(0);
    await choose('Hiçbiri');
    expect(controller.getState().undoable).toBeNull();
    expect(visits()).toEqual([{ date: IN_A, trip: NO_TRIP }, { date: TODAY }]);
  });
});

// Bir ziyaret hiçbir işlem sırasıyla iki gezide görünmez, formdaki seçim de karşılıksız kalmaz.
describe('rastgele işlem dizisi', () => {
  const KEYS = [KEY, recordKeys(61, 'lezzet')[0], recordKeys(8, 'yer')[0]];
  const FIRST = dayNumber('2026-07-01');

  function check(journal: Journal) {
    const ids = Object.keys(journal.trips ?? {});
    // Her gün ve kayıt için: ekranlardaki gezilerde sayılan ziyaretler, defterde o gezide olması gerekenlerdir.
    const shown = ids.flatMap((id) =>
      tripSections(journal, id, atlasByPlate).flatMap(({ date, records }) => records.flatMap(({ key, count }) => Array<string>(count).fill(`${id} ${key} ${date ?? '-'}`))),
    );
    const expected = Object.entries(journal.entries).flatMap(([key, { visits = [] }]) =>
      visits.flatMap((visit) => {
        const id = slowTripOf(journal, visit);
        return id === undefined ? [] : [`${id} ${key} ${visit.date ?? '-'}`];
      }),
    );
    expect(shown.sort()).toEqual(expected.sort());
    // Bağlama sayfaları: tarihsiz ziyaret en çok bir gezinin "gezidekiler"indedir.
    const linked = ids.flatMap((id) => undatedLinks(journal, id, atlasByPlate).linked.map(({ key, index }) => `${key}:${index}`));
    expect(new Set(linked).size).toBe(linked.length);
  }

  it('gezi ve ziyaret işlemleri karışık sırada: bir ziyaret en çok bir gezide, seçili seçenek tek', { timeout: 30_000 }, async () => {
    const random = randomOf(1606);
    const int = (limit: number) => Math.floor(random() * limit);
    const pick = <T,>(items: readonly T[]): T => items[int(items.length)];
    const day = () => dateOfDay(FIRST + int(12));
    const info = () => {
      const from = FIRST + int(12);
      return { name: pick(['Yaz', 'Kış', 'Bahar']), ...(random() < 0.8 && { start: dateOfDay(from), end: dateOfDay(from + int(6)) }) };
    };
    const { controller, journal } = start(journalWith(Object.fromEntries(KEYS.map((key) => [key, [day(), undefined, { trip: UNKNOWN_TRIP }]])), { trips: TRIPS }));
    let drawn = 0;
    for (let step = 0; step < 500; step += 1) {
      const key = pick(KEYS);
      const { type, id } = parseEntryKey(key) as { type: RecordType; id: string };
      const count = journal().entries[key]?.visits?.length ?? 0;
      const index = int(Math.max(count, 1));
      const trips = Object.keys(journal().trips ?? {});
      const operations = [
        () => count < 6 && controller.addVisit(type, id),
        () => count > 1 && controller.removeVisit(type, id, index),
        () => controller.updateVisit(type, id, index, { date: random() < 0.3 ? null : day() }),
        () => controller.updateVisit(type, id, index, { trip: pick([null, NO_TRIP, ...trips]) }),
        () => controller.updateVisit(type, id, index, { trip: pick([null, NO_TRIP, ...trips]) }),
        () => trips.length < 5 && controller.createTrip(info()),
        () => trips.length > 0 && controller.updateTrip(pick(trips), info()),
        () => trips.length > 0 && random() < 0.5 && controller.deleteTrip(pick(trips)),
        () => controller.undo(),
      ];
      vi.setSystemTime(NOW.getTime() + step);
      await act(async () => void pick(operations)());
      check(journal());
      if (step % 25 === 0) {
        await openForm(0, key);
      }
      // Açık form her işlemden sonra yeniden çizilir.
      if (picker()) {
        drawn += 1;
        expect(selected()).toHaveLength(1);
        const values = optionsOf(picker() as FakeNode).map(({ value }) => value);
        expect(new Set(values).size).toBe(values.length);
      }
      journal().entries[key]?.visits?.forEach((_, at) => {
        expect(drawnSelection(journal(), key, at)).toHaveLength(journal().trips === undefined ? 0 : 1);
      });
    }
    expect(drawn).toBeGreaterThan(300);
  });
});
