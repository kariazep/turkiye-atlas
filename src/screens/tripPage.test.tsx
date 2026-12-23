// Gezi sayfasının içi: sayaçlar, not, gün bölümleri, "daha göster" ve tarihsiz ziyaretleri bağlama sayfası. Gerçek
// react-dom istemcisi küçük bir DOM taklidiyle çalışır.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, mount, page } from './dom.testHelper';
import { MarkSheetProvider } from '../components/MarkSheet';
import { atlasByPlate } from '../data/atlas';
import { locateRecord } from '../data/atlas/lookup';
import { provinces } from '../data/provinces';
import { createJournalController, readyState, type JournalNotice } from '../lib/journal/controller';
import { NO_TRIP, parseEntryKey, type Journal, type Trip } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_TODAY, SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL, journalWith, recordKeys } from '../lib/journal/sampleJournal.testHelper';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { JournalViewProvider } from '../lib/journalViewState';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { ROW_STEP } from '../lib/searchState';
import { compareTr } from '../lib/turkish';
import { strings } from '../strings';
import { RecordScreen } from './RecordScreen';
import { TripScreen } from './TripScreen';

const text = strings.trips;
const { karadeniz, kapadokya } = SAMPLE_TRIP_IDS;
const KARADENIZ_HASH = `#/gezi/${karadeniz}`;
// Trabzon, Rize ve Artvin'in kayıtları (örnek gezinin illeri), Ankara'nın yerleri.
const [T1, T2] = recordKeys(61, 'yer');
const [TF1] = recordKeys(61, 'lezzet');
const [R1] = recordKeys(53, 'yer');
const [P1, P2, P3] = recordKeys(6, 'yer');
const nameOf = (key: string) => {
  const parsed = parseEntryKey(key);
  return (parsed && parsed.type !== 'alinir' && locateRecord(parsed.type, parsed.id, atlasByPlate)?.record.name) || '';
};
// T1 ve TF1'in türleri.
const PLACE_KIND = 'Kilise ve sinagog';
const FOOD_KIND = 'Yemek';
const TRIP: Trip = { name: 'Karadeniz 2026', start: '2026-07-12', end: '2026-07-16' };
const UNDATED = 'TARİHİ BİLİNMEYEN';

let cleanup: (() => void)[] = [];

function Current() {
  const { route } = useNavigation();
  switch (route.name) {
    case 'record':
      return <RecordScreen key={route.id} province={provinces[route.plate - 1]} type={route.type} id={route.id} />;
    case 'trip':
      return <TripScreen key={route.id} id={route.id} />;
    default:
      return null;
  }
}

function start(journal: Journal, { hash = KARADENIZ_HASH, notice }: { hash?: string; notice?: JournalNotice } = {}) {
  const controller = createJournalController({
    storage: createJournalStorage(createMemoryAdapter()),
    initialState: readyState(journal, notice),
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
  const visits = (key: string) => controller.getState().journal.entries[key]?.visits;
  return { controller, visits };
}

beforeEach(() => {
  const [year, month, day] = SAMPLE_TODAY.split('-').map(Number);
  vi.useFakeTimers({ now: new Date(year, month - 1, day, 12) });
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const inside = (root: FakeNode, tag: string) => root.descendants().filter(({ nodeName }) => nodeName === tag.toUpperCase());
const main = () => page.querySelector('main') as FakeNode;
const dialog = () => page.querySelector('dialog');
const spoken = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
const buttonsNamed = (name: string) => inside(dialog() ?? page, 'button').filter((node) => node.textContent === name || spoken(node) === name);
async function press(node: FakeNode | undefined) {
  await act(async () => {
    node?.focus();
    node?.dispatch('click');
  });
  // "close" olayı gelir, çift dokunuş korumaları biter.
  await wait(0);
  await wait(350);
}
async function tap(name: string, at = 0) {
  const found = buttonsNamed(name)[at];
  expect(found, name).toBeDefined();
  await press(found);
}
// Gün bölümleri; sayfanın sonundaki “PAYLAŞ” ayrıdır.
const daySections = () => inside(main(), 'section').filter((section) => section.querySelector('h2')?.textContent !== strings.share.sectionLabel);
// Bölümler: başlık ve satırların yazısı.
const sections = () =>
  daySections().map((section): [string | undefined, string[]] => [
    section.querySelector('h2')?.textContent,
    inside(section, 'li').map(({ textContent }) => textContent),
  ]);
const headings = () => sections().map(([heading]) => heading);
// Sayaçlar ekrandaki sırayla: Gün, İl, Yer, Lezzet, Mekân.
const counters = () => inside(main(), 'dl').flatMap((list) => inside(list, 'dd').map(({ textContent }) => Number(textContent)));
const focused = () => spoken(page.activeElement) || page.activeElement.nodeName;

describe('rota düğmesi', () => {
  it('altında, sayaçlarla aynı boşluk vardır: gün başlığı da “kaydın yok” da düğmeye yapışmaz', () => {
    const classOf = (node: FakeNode | null | undefined) => node?.attributes.get('class')?.split(' ');
    for (const journal of [SAMPLE_TRIP_JOURNAL, journalWith({}, { trips: { [karadeniz]: TRIP } })]) {
      start(journal);
      const link = inside(main(), 'a').find((node) => node.attributes.get('href') === `${KARADENIZ_HASH}/rota`);
      expect(classOf(link?.parentNode)).toContain('pb-5');
      expect(classOf(main().querySelector('dl'))).toContain('pb-5');
      cleanup.splice(0).forEach((run) => run());
    }
  });
});

describe('gün bölümleri', () => {
  it('örnek gezinin sayaçları, başlıkları ve satır sayıları; gün içinde yer, lezzet, mekân, sonra ad', () => {
    start(SAMPLE_TRIP_JOURNAL);
    expect(inside(main(), 'dt').map(({ textContent }) => textContent)).toEqual(['Gün', 'İl', 'Yer', 'Lezzet', 'Mekân']);
    expect(counters()).toEqual([3, 3, 11, 7, 0]);
    expect(sections().map(([heading, rows]) => [heading, rows.length])).toEqual([
      ['1. GÜN · 12.07.2026 · TRABZON', 7],
      ['3. GÜN · 14.07.2026 · RİZE', 8],
      ['5. GÜN · 16.07.2026 · ARTVİN', 3],
    ]);
    for (const section of daySections()) {
      const records = inside(section, 'a').map((link) => {
        const [, type, id] = /^#\/il\/\d+\/(\w+)\/(.+)$/.exec(link.attributes.get('href') ?? '') ?? [];
        return { type, name: nameOf(`${type}:${id}`) };
      });
      const order = ['yer', 'lezzet', 'mekan'];
      expect(records).toEqual([...records].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || compareTr(a.name, b.name)));
    }
  });

  it('satırda tür, o günün en yüksek puanı ve sayısı; not başlığın altındadır', () => {
    start(journalWith(
      { [T1]: [{ date: '2026-07-12', rating: 3 }, { date: '2026-07-12', rating: 5 }, { date: '2026-07-13', rating: 1 }], [TF1]: ['2026-07-12'] },
      { trips: { [karadeniz]: { ...TRIP, note: 'Yağmurluk almayı unutma,\nAyder sisliydi.' } } },
    ));
    expect(sections().map(([, rows]) => rows)).toEqual([[`${nameOf(T1)}${PLACE_KIND} · 5/5 · 2 kez`, `${nameOf(TF1)}${FOOD_KIND}`], [`${nameOf(T1)}${PLACE_KIND} · 1/5`]]);
    expect(inside(main(), 'p').map(({ textContent }) => textContent)).toContain('Yağmurluk almayı unutma,\nAyder sisliydi.');
  });

  it('aralık dışından bağlanan gün numarasızdır ve tarih sırasındadır; tarihsizler sondadır', () => {
    start(journalWith(
      { [T1]: ['2026-07-12', { trip: karadeniz }], [R1]: [{ date: '2026-07-20', trip: karadeniz }], [P1]: [{ date: '2026-07-01', trip: karadeniz }] },
      { trips: { [karadeniz]: TRIP } },
    ));
    expect(headings()).toEqual(['01.07.2026 · ANKARA', '1. GÜN · 12.07.2026 · TRABZON', '20.07.2026 · RİZE', UNDATED]);
    // Tarihsiz ziyaret gün saymaz; iki bölümdeki kayıt bir kez sayılır.
    expect(counters()).toEqual([3, 3, 3, 0, 0]);
  });

  it('tarihsiz gezide hiçbir başlık numaralı değildir', () => {
    start(journalWith({ [T1]: [{ date: '2026-07-12', trip: karadeniz }, { trip: karadeniz }] }, { trips: { [karadeniz]: { name: 'Eskiden' } } }));
    expect(main().textContent).toContain('TARİHİ YOK');
    expect(headings()).toEqual(['12.07.2026 · TRABZON', UNDATED]);
  });

  it('günün illeri en çok üç adla yazılır', () => {
    const [A1] = recordKeys(8, 'yer');
    const day = (keys: string[]) => {
      start(journalWith(Object.fromEntries(keys.map((key) => [key, ['2026-07-12']])), { trips: { [karadeniz]: TRIP } }));
      const [heading] = headings();
      cleanup.splice(0).forEach((run) => run());
      return heading;
    };
    expect(day([T1, R1, A1])).toBe('1. GÜN · 12.07.2026 · ARTVİN, RİZE, TRABZON');
    expect(day([T1, R1, A1, P1])).toBe('1. GÜN · 12.07.2026 · ANKARA, ARTVİN, RİZE ve 1 il daha');
  });

  it.each<[string, Journal, string[], number[]]>([
    ['boş', journalWith({ [P1]: ['2025-01-01'] }, { trips: { [karadeniz]: TRIP } }), [], [0, 0, 0, 0, 0]],
    ['tarihsiz ve boş', journalWith({}, { trips: { [karadeniz]: { name: 'Bir gün' } } }), [], [0, 0, 0, 0, 0]],
    ['yalnızca tarihsiz ziyaretli', journalWith({ [T1]: [{ trip: karadeniz }], [P1]: [{ trip: karadeniz }] }, { trips: { [karadeniz]: TRIP } }), [UNDATED], [0, 2, 2, 0, 0]],
    ['bilinmeyen', journalWith({ [T1]: [{ trip: karadeniz }] }), [], []],
  ])('%s gezi çizilir', (name, journal, expected, counts) => {
    start(journal);
    expect(headings()).toEqual(expected);
    expect(counters()).toEqual(counts);
    expect(main().textContent.includes('Bu gezide henüz kaydın yok.')).toBe(name.includes('boş'));
    expect(main().textContent.includes(text.notFound)).toBe(name === 'bilinmeyen');
    expect(page.body.textContent).not.toMatch(/undefined|null|NaN/);
  });

  it('500 kayıtlı günde satırlar 60’ar çizilir, odak ilk yeni satırdadır; kayda gidip dönünce açık kalır', { timeout: 30_000 }, async () => {
    const keys = Object.keys(atlasByPlate).flatMap((plate) => recordKeys(Number(plate), 'yer')).slice(0, 500);
    start(journalWith(
      { ...Object.fromEntries(keys.map((key) => [key, ['2026-07-12']])), [TF1]: [{ trip: karadeniz }] },
      { trips: { [karadeniz]: TRIP } },
    ));
    const counts = () => sections().map(([, rows]) => rows.length);
    expect(counts()).toEqual([ROW_STEP, 1]);
    expect(counters()[2]).toBe(500);
    await tap('60 kayıt daha göster');
    expect(counts()).toEqual([120, 1]);
    const added = inside(main(), 'li')[ROW_STEP];
    expect(added.contains(page.activeElement)).toBe(true);
    await press(added.querySelector('a') ?? undefined);
    await browserBack(KARADENIZ_HASH);
    expect(counts()).toEqual([120, 1]);
    for (let shown = 120; shown < 480; shown += ROW_STEP) {
      await tap('60 kayıt daha göster');
    }
    await tap('20 kayıt daha göster');
    expect(counts()).toEqual([500, 1]);
    expect(buttonsNamed('daha göster')).toEqual([]);
    expect(page.body.textContent).not.toMatch(/undefined|null|NaN/);
  });
});

describe('satırdaki daire', () => {
  const journal = journalWith({ [T1]: ['2026-07-12'], [R1]: ['2026-07-14'] }, { trips: { [karadeniz]: TRIP } });
  const circle = (key: string) => strings.mark.markedLabel(nameOf(key), 'yer');

  it('işaret sayfasını açar; ziyaret silinince satır, gün ve sayaçlar düzelir, “Geri al” geri getirir', async () => {
    const { visits } = start(journal);
    const before = sections();
    await tap(circle(R1));
    expect(dialog()?.querySelector('h2')?.textContent).toBe(nameOf(R1));
    await tap(strings.mark.openRecord);
    await press(inside(main(), 'button').find(({ textContent }) => textContent.startsWith('14.07.2026')));
    await tap(strings.mark.deleteVisit);
    await tap(strings.mark.deleteConfirm);
    expect(visits(R1)).toBeUndefined();
    await browserBack(KARADENIZ_HASH);
    expect(headings()).toEqual(['1. GÜN · 12.07.2026 · TRABZON']);
    expect(counters()).toEqual([1, 1, 1, 0, 0]);
    await tap(strings.undo.action);
    expect(sections()).toEqual(before);
    expect(counters()).toEqual([2, 2, 2, 0, 0]);
    // Kaybolan "Geri al" düğmesinin odağı ekranın ana bölgesindedir.
    expect(page.activeElement).toBe(main());
  });

  it('sayfa açıkken satır kalkarsa kapanınca odak ana bölgeye gider', async () => {
    const { controller } = start(journal);
    await press(buttonsNamed(circle(R1))[0]);
    await act(async () => controller.removeVisit('yer', R1.slice(4), 0));
    expect(headings()).toEqual(['1. GÜN · 12.07.2026 · TRABZON']);
    await act(async () => dialog()?.close());
    await wait(0);
    expect(dialog()).toBeNull();
    expect(page.activeElement).toBe(main());
  });

  it('gezinin sayfasından eklenen ziyaret bugünün gezisine girer, “Geri al” ile çıkar', async () => {
    start({ ...journal, trips: { [karadeniz]: { ...TRIP, start: '2026-07-12', end: SAMPLE_TODAY } } });
    await tap(circle(R1));
    await tap(strings.mark.addAnotherVisit);
    await tap(strings.mark.done);
    expect(headings()).toHaveLength(3);
    await tap(strings.undo.action);
    expect(headings()).toHaveLength(2);
  });
});

describe('tarihsiz ziyaretleri bağlama', () => {
  const other = { ...SAMPLE_TRIP_JOURNAL.trips?.[kapadokya], name: 'Kapadokya' };
  const linkable = journalWith(
    {
      [T1]: ['2026-07-12', {}],
      // Aynı kaydın iki tarihsiz ziyareti: biri notlu.
      [P1]: [{ note: 'Çocukken, dedemle' }, '2026-01-01', {}],
      [P2]: [{ trip: NO_TRIP }],
      [P3]: [{ trip: kapadokya }],
    },
    { trips: { [karadeniz]: TRIP, [kapadokya]: other } },
  );
  const add = (key: string) => `${nameOf(key)}: geziye ekle`;
  const remove = (key: string) => `${nameOf(key)}: geziden çıkar`;
  const groups = () =>
    inside(dialog() as FakeNode, 'ul').map((list) => [list.attributes.get('aria-label'), ...inside(list, 'button').map(spoken)]);
  const sheetRows = () => inside(dialog() as FakeNode, 'li').map(({ textContent }) => textContent);
  const NONE = 'Bağlanacak tarihsiz ziyaret kalmadı.';

  it('düğme yalnızca defterde tarihsiz ziyaret varken ve kaydetme açıkken çizilir', () => {
    const drawn = (journal: Journal, notice?: JournalNotice) => {
      start(journal, { notice });
      const found = buttonsNamed('Tarihsiz ziyaret ekle').length;
      cleanup.splice(0).forEach((run) => run());
      return found;
    };
    const trips = { [karadeniz]: TRIP };
    expect(drawn(linkable)).toBe(1);
    expect(drawn(journalWith({ [T1]: ['2026-07-12'] }, { trips }))).toBe(0);
    expect(drawn(journalWith({ 'yer:6-kaldirilan-yer': [undefined] }, { trips }))).toBe(0);
    expect(drawn(linkable, 'migration-blocked')).toBe(0);
  });

  it('Ekle ve Çıkar dokunulduğu an uygulanır; başka geziye bağlı olan listede yoktur', async () => {
    const { visits } = start(linkable);
    await tap(text.undatedTitle);
    expect(dialog()?.querySelector('h2')?.textContent).toBe('Tarihsiz ziyaret ekle');
    expect(groups()).toEqual([['Ankara', ...[P1, P1, P2].sort((a, b) => compareTr(nameOf(a), nameOf(b))).map(add)], ['Trabzon', add(T1)]]);
    await tap(add(T1));
    expect(visits(T1)).toEqual([{ date: '2026-07-12' }, { trip: karadeniz }]);
    expect(groups()[0]).toEqual(['Bu gezidekiler', remove(T1)]);
    expect(dialog()?.textContent).toContain('BU GEZİDEKİLER');
    expect(headings()).toEqual(['1. GÜN · 12.07.2026 · TRABZON', UNDATED]);
    // Elle “Hiçbiri” yapılmış ziyaret de bağlanabilir; çıkarınca alan kalmaz.
    await tap(add(P2));
    expect(visits(P2)).toEqual([{ trip: karadeniz }]);
    await tap(remove(P2));
    await tap(remove(T1));
    expect([visits(P2), visits(T1)]).toEqual([[{}], [{ date: '2026-07-12' }, {}]]);
    expect(visits(P3)).toEqual([{ trip: kapadokya }]);
    await tap('Kapat');
    expect([dialog(), focused()]).toEqual([null, 'Tarihsiz ziyaret ekle']);
  });

  it('aynı kaydın iki ziyareti notla ve sırayla ayrılır, ayrı ayrı bağlanır', async () => {
    const { visits } = start(linkable);
    await tap(text.undatedTitle);
    const rowsOf = (key: string) => sheetRows().filter((row) => row.startsWith(nameOf(key)));
    expect(rowsOf(P1).map((row) => /Çocukken, dedemle|\d\. ziyaret/.exec(row)?.[0])).toEqual(['Çocukken, dedemle', '2. ziyaret']);
    expect(rowsOf(P2)[0]).not.toMatch(/ziyaret/);
    // Aynı adlı iki düğmenin açıklaması ayrıdır.
    const describedBy = buttonsNamed(add(P1)).map((node) => node.attributes.get('aria-describedby'));
    const descriptions = describedBy.map((id) => page.descendants().find(({ attributes }) => attributes.get('id') === id)?.textContent);
    expect(descriptions[0]).toContain('Çocukken, dedemle');
    expect(descriptions[1]).toContain('2. ziyaret');
    await tap(add(P1), 1);
    expect(visits(P1)).toEqual([{ note: 'Çocukken, dedemle' }, { date: '2026-01-01' }, { trip: karadeniz }]);
    expect(sheetRows()[0]).toMatch(/Ankara · 2\. ziyaretÇıkar$/);
    await tap(add(P1));
    expect(visits(P1)?.map(({ trip }) => trip)).toEqual([karadeniz, undefined, karadeniz]);
  });

  it('dokunulan satır kalkınca odak yerine gelene, sonra öncekine, hiçbiri yoksa başlığa geçer', async () => {
    const [first, second] = [P1, P2].sort((a, b) => compareTr(nameOf(a), nameOf(b)));
    start(journalWith({ [P1]: [undefined], [P2]: [undefined], [T1]: [undefined] }, { trips: { [karadeniz]: TRIP } }));
    await tap(text.undatedTitle);
    await tap(add(first));
    expect(focused()).toBe(add(second));
    await tap(add(T1));
    expect(focused()).toBe(add(second));
    await tap(add(second));
    expect(focused()).toBe('Tarihsiz ziyaret ekle');
    expect(page.activeElement.nodeName).toBe('H2');
    expect(dialog()?.textContent).toContain(NONE);
    await tap(remove(first));
    expect(focused()).toBe(remove(second));
    await tap(remove(T1));
    expect(focused()).toBe(remove(second));
    await tap(remove(second));
    expect(page.activeElement.nodeName).toBe('H2');
    expect(dialog()?.textContent).not.toContain(NONE);
  });

  it('ekleyince alttaki liste yerinde kalır; çift dokunuşun ikincisi başka ziyarete işlemez', async () => {
    const { visits } = start(journalWith({ [T1]: [undefined], [T2]: [undefined] }, { trips: { [karadeniz]: TRIP } }));
    await tap(text.undatedTitle);
    // Yerleşim yoktur: her satır 60 piksel sayılır, üst liste uzadıkça alttaki bölüm iner.
    vi.spyOn(FakeNode.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top: 100 + 60 * inside(dialog() as FakeNode, 'button').filter((node) => node.textContent === 'Çıkar').length }));
    const [button] = buttonsNamed(add(T1));
    await act(async () => {
      button.dispatch('click');
    });
    await act(async () => {
      buttonsNamed(add(T2))[0].dispatch('click');
    });
    expect([visits(T1), visits(T2)]).toEqual([[{ trip: karadeniz }], [{}]]);
    expect(page.descendants().filter(({ scrollTop }) => scrollTop > 0).map(({ scrollTop }) => scrollTop)).toEqual([60]);
  });

  it('sayfa açıkken bir ziyaret silinip sıra kayınca dokunuş yine doğru ziyarete işler', async () => {
    const { controller, visits } = start(journalWith({ [P1]: [{ note: 'ilk' }, { note: 'iki' }, { note: 'üç' }] }, { trips: { [karadeniz]: TRIP } }));
    await tap(text.undatedTitle);
    await act(async () => controller.removeVisit('yer', P1.slice(4), 0));
    expect(sheetRows().map((row) => /ilk|iki|üç/.exec(row)?.[0])).toEqual(['iki', 'üç']);
    await tap(add(P1), 1);
    expect(visits(P1)).toEqual([{ note: 'iki' }, { note: 'üç', trip: karadeniz }]);
    // Son tarihsiz ziyaret de kalkarsa sayfa durur ve kendisi kapanır.
    await act(async () => controller.updateVisit('yer', P1.slice(4), 0, { date: '2026-01-01' }));
    await act(async () => controller.updateVisit('yer', P1.slice(4), 1, { date: '2026-01-02' }));
    expect(dialog()?.textContent).toContain(NONE);
    await tap('Kapat');
    expect([dialog(), page.activeElement]).toEqual([null, main()]);
  });

  it('bütün tarihsiz ziyaretler başka geziye bağlıysa cümle yazar', async () => {
    start(journalWith({ [P3]: [{ trip: kapadokya }] }, { trips: linkable.trips }));
    await tap(text.undatedTitle);
    expect([groups(), dialog()?.textContent.includes(NONE)]).toEqual([[], true]);
  });

  it('örnek defterin 16 tarihsiz kaydı iki il başlığındadır', async () => {
    start(SAMPLE_TRIP_JOURNAL);
    await tap(text.undatedTitle);
    expect(groups().map(([name, ...rows]) => [name, rows.length])).toEqual([['Elazığ', 12], ['Malatya', 4]]);
  });
});
