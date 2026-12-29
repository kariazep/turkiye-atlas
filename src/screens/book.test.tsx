// Kitap ekranı: kapağın sayıları, anahtarların ilk hâli, adreslerin hâlleri, girişler ve basılan içerik. Kapaktan sonraki sayfalar bookPages.test.tsx'tedir.
// Sayılar uydurma örnek defterindir; bugün 23.12.2026'dır.
// Kâğıttaki görünüş yalnızca telefonda görülür; burada neyin basılacağı ve neyin gizleneceği denetlenir.
import { act, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, page } from './dom.testHelper';
import { App } from '../App';
import { stampDrawing } from '../lib/stampGeometry';
import { LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, serializeJournal, type Journal, type Visit } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { tripSummary } from '../lib/journal/trips';
import { SAMPLE_JOURNAL, SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL, fullJournal, journalWith, recordKeys, visitsOf } from '../lib/journal/sampleJournal.testHelper';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { atlasByPlate } from '../data/atlas/index.ts';
import { MARKS, markedJournal } from '../lib/book/book.testHelper';
import type { BookRoute } from '../lib/route';
import { strings } from '../strings';
import { classesOf, descendants, fromFake, parseMarkup, textOf, type Element } from './a11yRules.testHelper';
import { BookScreen } from './BookScreen';
import { TripScreen } from './TripScreen';
import { YearScreen } from './YearScreen';

// Uygulamanın bütünü örnek defterle açılır: depo, bellekteki dosyadan okur.
vi.mock('../lib/journal/capacitorStorage', () => ({
  createPlatformJournalStorage: () => createJournalStorage(createMemoryAdapter({ [CURRENT_FILE]: serializeJournal(SAMPLE_JOURNAL) })),
}));

const { book, journal: journalText, trips, yearSummary } = strings;
const now = () => new Date(2026, 11, 23, 12);

beforeEach(() => {
  vi.useFakeTimers({ now: now() });
});
afterEach(() => {
  vi.useRealTimers();
});

const draw = (node: ReactNode, journal: Journal | JournalState): Element =>
  parseMarkup(renderToStaticMarkup(<JournalProvider initialState={'status' in journal ? journal : readyState(journal)}>{node}</JournalProvider>));
const drawRoute = (route: BookRoute, journal: Journal | JournalState) => draw(<BookScreen route={route} today={now} />, journal);
const drawBook = (year: number, journal: Journal | JournalState = SAMPLE_JOURNAL) => drawRoute({ name: 'bookYear', year }, journal);
const drawTrip = (id: string, journal: Journal | JournalState = SAMPLE_TRIP_JOURNAL) => drawRoute({ name: 'bookTrip', id }, journal);

const byTag = (root: Element, tag: string) => descendants(root).filter((item) => item.tag === tag);
const texts = (root: Element, tag: string) => byTag(root, tag).map(textOf);
const main = (root: Element) => byTag(root, 'main')[0];
const counts = (root: Element) =>
  Object.fromEntries(byTag(byTag(main(root), 'dl')[0], 'div').map((item) => [textOf(byTag(item, 'dt')[0]), Number(textOf(byTag(item, 'dd')[0]))]));
const map = (root: Element) => byTag(main(root), 'svg').find(({ attrs }) => attrs.role === 'img');
const painted = (root: Element) => descendants(map(root) as Element).filter((path) => classesOf(path).includes('fill-accent')).map(({ attrs }) => Number(attrs['data-plate']));
const stampsOf = (root: Element) => byTag(main(root), 'svg').filter((item) => classesOf(item).includes('size-stamp-small'));
// Kapağın başlığının altı: harita, sayılar, damgalar ve imza.
const coverOf = (root: Element) => byTag(root, 'dl')[0].parent as Element;
const isSwitch = ({ attrs }: Element) => attrs.role === 'switch';
const buttons = (root: Element) => byTag(main(root), 'button').filter((item) => !isSwitch(item)).map(textOf).filter((text) => text !== '');
// Anahtarlar: ad, açıklama, durum.
const switches = (root: Element) =>
  descendants(main(root))
    .filter(isSwitch)
    .map((item) => {
      const part = (attribute: string) => textOf(descendants(item).find(({ attrs }) => attrs.id === item.attrs[attribute]) as Element);
      return [part('aria-labelledby'), part('aria-describedby'), item.attrs['aria-checked']];
    });

describe('kapak', () => {
  it('üst etiket, yıl, harita, sayılar, damgalar ve imza çizimdeki sıradadır', () => {
    const root = drawBook(2026);
    expect(texts(main(root), 'p').slice(0, 3)).toEqual(['GEZİ KİTABIM', book.hint, '']);
    expect(texts(coverOf(root), 'p')).toEqual(['Türkiye Atlası uygulamasındaki defterimden', 'Tarihi bilinmeyen 16 ziyaret kitapta yok.']);
    expect(texts(root, 'h1')).toEqual(['2026']);
    expect(map(root)?.attrs['aria-label']).toBe('2026 haritası: 10 il');
    expect(counts(root)).toEqual({ il: 10, 'yeni il': 8, yer: 37, lezzet: 25, mekân: 2, damga: 4 });
    expect(texts(main(root), 'dt')).toEqual(['il', 'yeni il', 'yer', 'lezzet', 'mekân', 'damga']);
    const order = descendants(main(root));
    const at = (item: Element | undefined) => order.indexOf(item as Element);
    const places = [at(byTag(root, 'h1')[0]), at(map(root)), at(byTag(root, 'dl')[0]), at(stampsOf(root)[0]), at(byTag(coverOf(root), 'p')[0]), at(byTag(main(root), 'section')[0])];
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it('damgalar en eskiden yeniye illerin damgalarıdır; sayıları yazılan damga sayısıdır', () => {
    const shapes = stampsOf(drawBook(2026)).map((stamp) => byTag(stamp, 'path')[0].attrs.d);
    expect(shapes).toEqual([38, 50, 53, 27].map((plate) => stampDrawing(plate, 'small').shape.d));
  });

  it('sayılar, boyalı iller ve damgalar yıl özeti ekranınınkiyle aynıdır', () => {
    const [place, second] = recordKeys(42, 'yer');
    const own = journalWith(
      { [place]: ['2026-05-01', '2026-06-01'], [second]: ['2024-01-01'], 'yer:kmja3kc01': ['2026-05-02'] },
      { own: { 'yer:kmja3kc01': { name: 'Dedemin bağı', province: 23 } } },
    );
    const journals: [Journal, number][] = [[SAMPLE_JOURNAL, 2026], [SAMPLE_JOURNAL, 2025], [own, 2026], [fullJournal((index) => (index % 3 ? ['2026-08-01'] : ['2025-08-01'])), 2026]];
    for (const [journal, year] of journals) {
      const cover = drawBook(year, journal);
      const summary = draw(<YearScreen year={year} today={now} />, journal);
      const shown = counts(summary);
      const printed = counts(cover);
      expect([printed.yer ?? 0, printed.lezzet ?? 0, printed.mekân ?? 0]).toEqual([shown.Yer, shown.Lezzet, shown.Mekân]);
      expect(painted(cover)).toEqual(painted(summary));
      expect(printed.il).toBe(painted(summary).length);
      const stamped = byTag(main(summary), 'a').filter(({ attrs }) => attrs.href?.startsWith('#/pasaport/'));
      expect(stampsOf(cover)).toHaveLength(stamped.length);
      expect(printed.damga ?? 0).toBe(stamped.length);
      expect(texts(summary, 'p')).toContain(yearSummary.provinces(year, year === 2026, printed.il, printed['yeni il'] ?? 0));
    }
  });

  it('il her zaman yazılır, sıfır olan öteki sayı yazılmaz; damga yoksa sırası da yoktur', () => {
    const [place] = recordKeys(23, 'yer');
    const root = drawBook(2026, journalWith({ [place]: ['2024-05-01', '2026-05-01'] }));
    expect(counts(root)).toEqual({ il: 1, yer: 1 });
    expect(stampsOf(root)).toEqual([]);
  });
});

describe('gezinin kitabı', () => {
  const { karadeniz, nemrut } = SAMPLE_TRIP_IDS;

  it('başlık gezinin adı ve tarih aralığıdır; sayılar gezi sayfasınınkiyle aynıdır', () => {
    const root = drawTrip(karadeniz);
    expect(texts(root, 'h1')).toEqual(['Karadeniz 2026']);
    expect(texts(main(root), 'p').slice(0, 2)).toEqual(['GEZİ KİTABIM', '12 – 16 TEMMUZ 2026']);
    const page = draw(<TripScreen id={karadeniz} />, SAMPLE_TRIP_JOURNAL);
    const { Gün, İl, Yer, Lezzet } = counts(page);
    expect(counts(root)).toEqual({ gün: Gün, il: İl, yer: Yer, lezzet: Lezzet });
    expect(texts(main(root), 'h2')).toEqual(['12 Temmuz · Trabzon', '14 Temmuz · Rize', '16 Temmuz · Artvin']);
    expect(byTag(main(root), 'li')).toHaveLength(tripSummary(SAMPLE_TRIP_JOURNAL, karadeniz, atlasByPlate)?.records ?? -1);
  });

  it('kayıtsız gezide başlık ve “kaydın yok”, bilinmeyen gezide “bulunamadı” yazar; anahtar, düğme, harita ve sayı yoktur', () => {
    const cases: [root: Element, title: string, lines: string[]][] = [
      [drawTrip(nemrut), 'Nemrut hafta sonu', ['GEZİ KİTABIM', '10 – 11 NİSAN 2027', 'Bu gezide henüz kaydın yok.']],
      [drawTrip('gyoktur00'), trips.unnamed, ['GEZİ KİTABIM', 'Bu gezi bulunamadı.']],
      [drawTrip('constructor'), trips.unnamed, ['GEZİ KİTABIM', 'Bu gezi bulunamadı.']],
    ];
    for (const [root, title, lines] of cases) {
      expect([texts(root, 'h1'), texts(main(root), 'p')]).toEqual([[title], lines]);
      expect([switches(root), buttons(root), map(root), byTag(main(root), 'dl')]).toEqual([[], [], undefined, []]);
    }
  });

  it('defter yüklenirken yalnızca başlık, okunamadıysa başlık ve bildirim vardır; önceki kopyadan açılanda kitap da vardır', () => {
    expect([texts(drawTrip(karadeniz, LOADING_STATE), 'h1'), texts(main(drawTrip(karadeniz, LOADING_STATE)), 'p')]).toEqual([[trips.unnamed], [book.label]]);
    const failed = drawTrip(karadeniz, readyState(SAMPLE_TRIP_JOURNAL, 'load-failed'));
    expect(texts(main(failed), 'p')).toEqual([book.label, journalText.notices['load-failed'], '']);
    expect([switches(failed), buttons(failed)]).toEqual([[], [journalText.retryLoad]]);
    const older = drawTrip(karadeniz, readyState(SAMPLE_TRIP_JOURNAL, 'from-previous'));
    expect(texts(main(older), 'p')).toContain(journalText.notices['from-previous']);
    expect(buttons(older)).toEqual([book.print]);
  });
});

describe('anahtarlar', () => {
  const marked = [drawBook(2026, markedJournal()), drawTrip(MARKS.tripId, markedJournal())];

  it('“Notlarım” açık, “Kiminle” ve “Atlasın anlatımı” kapalı gelir; sayılar kitaptakilerdir', () => {
    for (const root of marked) {
      // İki ziyaretin notu, kendi yerinin ziyaret notu ve gezinin notu.
      expect(switches(root)).toEqual([
        ['Notlarım', '4 notun kitaba girer', 'true'],
        ['Kiminle', 'Kiminle bilgisi kitaba girmez', 'false'],
        ['Atlasın anlatımı', 'Yalnızca kendi yazdıkların basılır', 'false'],
      ]);
      const notes = byTag(main(root), 'p').map(textOf).filter((line) => /-NOT|GEZI-NOTU/.test(line));
      expect(notes).toHaveLength(4);
    }
  });

  it('kitapta not ya da “kiminle” yoksa o anahtar çizilmez; defterin kitapta olmayan notu anahtarı getirmez', () => {
    const names = (root: Element) => switches(root).map(([name]) => name);
    for (const draw of [(journal: Journal) => drawBook(2026, journal), (journal: Journal) => drawTrip(MARKS.tripId, journal)]) {
      expect(names(draw(markedJournal({ notes: false })))).toEqual(['Kiminle', 'Atlasın anlatımı']);
      expect(names(draw(markedJournal({ companions: false })))).toEqual(['Notlarım', 'Atlasın anlatımı']);
    }
    const [place, second] = recordKeys(42, 'yer');
    const elsewhere = journalWith(
      { [place]: ['2026-05-01', { date: '2025-05-01', note: 'Geçen yıl', with: 'Ailemle' }], [second]: [{ note: 'Tarihsiz' }] },
      { trips: { g1: { name: 'Bahar', start: '2026-05-01', end: '2026-05-02' }, g2: { name: 'Güz', note: 'Boş gezi' } } },
    );
    expect([names(drawBook(2026, elsewhere)), names(drawTrip('g1', elsewhere))]).toEqual([['Atlasın anlatımı'], ['Atlasın anlatımı']]);
    expect(switches(drawBook(2025, elsewhere)).slice(0, 2)).toEqual([
      ['Notlarım', '1 notun kitaba girer', 'true'],
      ['Kiminle', 'Kiminle bilgisi kitaba girmez', 'false'],
    ]);
  });

  it('kitapta yalnızca kendi yerlerin varsa “Atlasın anlatımı” çizilmez; hiç anahtar yoksa çizgili kutusu da yoktur', () => {
    const own = { 'yer:kmja3kc01': { name: 'Dedemin bağı', province: 23, note: 'Yer notu' } };
    const trips = { g1: { name: 'Bahar', start: '2026-05-01', end: '2026-05-02' } };
    const books = (visit: Visit) => {
      // Atlasın kaydı defterde var, bu kitaplarda yok.
      const journal = journalWith({ 'yer:kmja3kc01': [visit], [recordKeys(42, 'yer')[0]]: ['2025-05-01'] }, { own, trips });
      return [drawBook(2026, journal), drawTrip('g1', journal)];
    };
    for (const root of books({ date: '2026-05-01', note: 'Not' })) {
      expect(switches(root)).toEqual([['Notlarım', '1 notun kitaba girer', 'true']]);
    }
    for (const root of books({ date: '2026-05-01' })) {
      expect(switches(root)).toEqual([]);
      expect(descendants(main(root)).filter(({ attrs }) => (attrs.class ?? '').includes('divide-y'))).toEqual([]);
      expect(buttons(root)).toContain(book.print);
      expect(textOf(root)).not.toContain('CC BY-NC-SA');
    }
  });

  it('başlıkla kitabın arasında, yazdırma düğmesinin üstündedir', () => {
    for (const root of marked) {
      const order = descendants(main(root));
      const at = (item: Element | undefined) => order.indexOf(item as Element);
      const places = [at(byTag(root, 'h1')[0]), ...order.filter(isSwitch).map(at), at(byTag(root, 'button').find((item) => textOf(item) === book.print)), at(map(root))];
      expect(places).toHaveLength(6);
      expect(places).toEqual([...places].sort((a, b) => a - b));
    }
  });
});

describe('girişler', () => {
  const links = (root: Element) => byTag(main(root), 'a').filter((link) => textOf(link) === 'Kitabını hazırla').map(({ attrs }) => attrs.href);

  it('kaydı olan yılın özetinde ve gezinin sayfasında “PAYLAŞ”ın sonundadır; kaydetme kapalıyken de vardır', () => {
    const { karadeniz } = SAMPLE_TRIP_IDS;
    for (const journal of [SAMPLE_TRIP_JOURNAL, readyState(SAMPLE_TRIP_JOURNAL, 'migration-blocked')]) {
      for (const [root, href] of [
        [draw(<YearScreen year={2026} today={now} />, journal), '#/kitap/yil/2026'],
        [draw(<TripScreen id={karadeniz} />, journal), `#/kitap/gezi/${karadeniz}`],
      ] as const) {
        expect(links(root)).toEqual([href]);
        const section = byTag(main(root), 'section').at(-1) as Element;
        expect([texts(section, 'h2'), texts(section, 'a').at(-1)]).toEqual([['PAYLAŞ'], 'Kitabını hazırla']);
      }
    }
  });

  it('yalnızca lezzeti ya da yalnızca tarihsiz ziyareti olan gezide de vardır', () => {
    const [food] = recordKeys(61, 'lezzet');
    for (const visit of [{ date: '2026-05-01', trip: 'g1' }, { trip: 'g1' }]) {
      expect(links(draw(<TripScreen id="g1" />, journalWith({ [food]: [visit] }, { trips: { g1: { name: 'Bahar' } } })))).toEqual(['#/kitap/gezi/g1']);
    }
  });

  it('kaydı olmayan yılda ve gezide, bilinmeyen gezide ve okunamayan defterde yoktur', () => {
    const roots = [
      draw(<YearScreen year={2027} today={now} />, SAMPLE_TRIP_JOURNAL),
      draw(<YearScreen year={2026} today={now} />, EMPTY_JOURNAL),
      draw(<TripScreen id={SAMPLE_TRIP_IDS.nemrut} />, SAMPLE_TRIP_JOURNAL),
      draw(<TripScreen id="gyoktur00" />, SAMPLE_TRIP_JOURNAL),
      draw(<TripScreen id={SAMPLE_TRIP_IDS.karadeniz} />, readyState(SAMPLE_TRIP_JOURNAL, 'load-failed')),
    ];
    expect(roots.map(links)).toEqual(roots.map(() => []));
  });
});

describe('adresin hâlleri', () => {
  const EMPTY = { current: 'Bu yıl henüz kaydın yok.', past: 'Bu yılda kaydın yok.' };

  it('kayıtsız yılda başlık ve bugünkü cümle vardır; düğme, harita ve sayı yoktur', () => {
    for (const [year, text] of [[2026, EMPTY.current], [1999, EMPTY.past], [2030, EMPTY.past]] as const) {
      const root = drawBook(year, EMPTY_JOURNAL);
      expect(texts(root, 'h1')).toEqual([String(year)]);
      expect(texts(main(root), 'p')).toEqual([book.label, text]);
      expect([switches(root), buttons(root), map(root), byTag(main(root), 'dl')]).toEqual([[], [], undefined, []]);
    }
  });

  it('defter yüklenirken yalnızca başlık, okunamadıysa başlık ve bildirim vardır', () => {
    expect(texts(main(drawBook(2026, LOADING_STATE)), 'p')).toEqual([book.label]);
    const failed = drawBook(2026, readyState(EMPTY_JOURNAL, 'load-failed'));
    expect(texts(main(failed), 'p')).toEqual([book.label, journalText.notices['load-failed'], '']);
    for (const [root, offered] of [[drawBook(2026, LOADING_STATE), []], [failed, [journalText.retryLoad]]] as const) {
      expect(texts(root, 'h1')).toEqual(['2026']);
      expect([switches(root), buttons(root), map(root)]).toEqual([[], offered, undefined]);
    }
  });

  it('önceki kopyadan ya da boş açılan defterde ve kaydetme kapalıyken kapak basılabilir, bildirim ekranda durur', () => {
    for (const notice of ['from-previous', 'from-new', 'corrupt-set-aside', 'migration-blocked'] as const) {
      const root = drawBook(2026, readyState(SAMPLE_JOURNAL, notice));
      expect(texts(main(root), 'p'), notice).toContain(journalText.notices[notice]);
      expect(buttons(root), notice).toEqual([book.print]);
    }
    expect(texts(main(drawBook(2026)), 'p').filter((text) => (Object.values(journalText.notices) as string[]).includes(text))).toEqual([]);
  });
});

// Baskıda gizlenen öğe: sınıfını kendisi ya da bir üstü taşır.
const hiddenInPrint = (element: Element): boolean =>
  (element.attrs.class ?? '').split(' ').includes('print:hidden') || (element.parent !== null && hiddenInPrint(element.parent));
const rawClasses = (element: Element) => (element.attrs.class ?? '').split(' ');

describe('basılan içerik', () => {
  // Uygulamanın bütünü: sağlayıcılar, örtü, çubuklar ve alt gezinmeyle.
  async function openApp(hash: string): Promise<Element> {
    vi.useRealTimers();
    const unmount = mount(<App />, hash);
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(page.querySelector('dl')).not.toBeNull();
    });
    const root = fromFake(page.body);
    unmount();
    return root;
  }

  it('uygulamanın bütününden kâğıda yalnızca kapak, günler ve künye geçer: düğme, bağlantı, gezinme ve sabit konumlu öğe kalmaz', async () => {
    const root = await openApp('#/kitap/yil/2026');
    const printed = descendants(root).filter((item) => !hiddenInPrint(item));
    expect(printed.filter((item) => ['button', 'a', 'nav', 'input', 'dialog'].includes(item.tag) || classesOf(item).some((name) => ['fixed', 'sticky'].includes(name)))).toEqual([]);
    const lines = printed.flatMap(({ children }) => children.filter((child): child is string => typeof child === 'string' && child.trim() !== ''));
    // Sayının adı belgede sayıdan öncedir, ekranda altındadır.
    const printedCover = [
      'GEZİ KİTABIM', '2026',
      'il', '10', 'yeni il', '8', 'yer', '37', 'lezzet', '25', 'mekân', '2', 'damga', '4',
      'Türkiye Atlası uygulamasındaki defterimden', 'Tarihi bilinmeyen 16 ziyaret kitapta yok.',
    ];
    expect(lines.slice(0, printedCover.length)).toEqual(printedCover);
    // Bu defterde gezi yoktur: kitap aylara ayrılır.
    expect(lines.slice(printedCover.length, printedCover.length + 3)).toEqual(['GEZİYE BAĞLI DEĞİL', 'Nisan 2026', '22 Nisan · Sivas']);
    expect(lines.at(-1)).toBe(book.colophon(false));
    const rows = printed.filter(({ tag }) => tag === 'li');
    expect(rows).toHaveLength(64);
    expect(textOf(rows[0])).toBe('Divriği Cam Seyir Terası Yer · Divriği');
    // Harita ve dört damga.
    expect(printed.filter(({ tag }) => tag === 'svg')).toHaveLength(5);
    // Aynı öğeler ekranda durur.
    expect(texts(root, 'button')).toContain(book.print);
    expect(switches(root)).toHaveLength(1);
    expect(byTag(root, 'nav').length).toBeGreaterThan(0);
  });

  it('gizlenecek her öğe gizleme sınıfını kendisi taşır', async () => {
    const root = await openApp('#/kitap/yil/2026');
    const own = (item: Element | null | undefined) => rawClasses(item as Element).includes('print:hidden');
    const header = byTag(root, 'header')[0];
    const back = byTag(header, 'button').find(({ attrs }) => attrs['aria-label'] === strings.nav.back) as Element;
    expect(own(back.parent), 'üst satır').toBe(true);
    expect(own(byTag(header, 'svg')[0]), 'eş yükselti süsü').toBe(true);
    const fixed = descendants(root).filter((item) => classesOf(item).includes('fixed'));
    // Durum çubuğu örtüsü, alt çubuklar ve alt gezinme.
    expect(fixed).toHaveLength(3);
    expect(fixed.every(own)).toBe(true);
    expect(fixed.filter(({ attrs }) => attrs['data-bottom-bars'] !== undefined || attrs['data-bottom-nav'] !== undefined)).toHaveLength(2);
    const print = byTag(root, 'button').find((item) => textOf(item) === book.print) as Element;
    expect(own(print.parent), 'düğme, açıklama ve sonuç').toBe(true);
    const panel = texts(print.parent as Element, 'p');
    expect(panel).toEqual([book.hint, '']);
    const drawn = descendants(drawBook(2026, markedJournal())).filter(isSwitch);
    expect(drawn).toHaveLength(3);
    expect(drawn.every((item) => own(item.parent?.parent)), 'anahtarlar').toBe(true);
    const notice = byTag(drawBook(2026, readyState(SAMPLE_JOURNAL, 'from-previous')), 'p').find((item) => textOf(item) === journalText.notices['from-previous']);
    expect(own(notice), 'bildirim').toBe(true);
  });

  it('ekranın en az yüksekliği ve bütün kenar boşlukları baskıda sıfırdır: boş ikinci sayfa doğmaz', () => {
    const screen = main(drawBook(2026));
    expect(rawClasses(screen)).toEqual(expect.arrayContaining(['min-h-dvh', 'print:min-h-0', 'print:p-0']));
    const last = byTag(screen, 'p').at(-1)?.parent as Element;
    for (const block of [coverOf(screen), last]) {
      expect(rawClasses(block)).toEqual(expect.arrayContaining(['pb-margin', 'print:pb-0']));
    }
  });

  it('çok damgalı yılda damgalar küçülür, hepsi basılır', () => {
    const sizes = (provinces: number) => {
      const entries = Object.assign(
        {},
        ...Array.from({ length: provinces }, (_, index) => ({
          ...visitsOf(index + 1, 'yer', Array<string>(5).fill('2026-05-01')),
          ...visitsOf(index + 1, 'lezzet', Array<string>(3).fill('2026-05-01')),
        })),
      ) as Record<string, string[]>;
      const stamps = stampsOf(drawBook(2026, journalWith(entries)));
      expect(stamps).toHaveLength(provinces);
      return [...new Set(stamps.map((stamp) => rawClasses(stamp).filter((name) => name.startsWith('print:')).join(' ')))];
    };
    expect([14, 15, 33, 34, 81].map(sizes)).toEqual([[''], ['print:size-stamp-print-many'], ['print:size-stamp-print-many'], ['print:size-stamp-print-most'], ['print:size-stamp-print-most']]);
  });
});

describe('uygulamada', () => {
  it('ekran ayrı parçadır: ilk çizimde yalnızca başlığı vardır, alt gezinmede etkin sekme yoktur', () => {
    for (const [hash, title] of [['#/kitap/yil/2026', '2026'], [`#/kitap/gezi/${SAMPLE_TRIP_IDS.karadeniz}`, trips.unnamed]]) {
      vi.stubGlobal('window', { location: { hash }, history: { state: null }, scrollY: 0 });
      const root = parseMarkup(renderToStaticMarkup(<App />));
      vi.unstubAllGlobals();
      expect([texts(root, 'h1'), texts(main(root), 'p')]).toEqual([[title], [book.label]]);
      expect(byTag(root, 'a').filter(({ attrs }) => attrs['aria-current'] !== undefined)).toEqual([]);
    }
  });
});
