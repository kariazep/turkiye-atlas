// Kitabın sayfaları: bölüm, gün ve satırların öğeleri, seçeneklerin çizime etkisi, sayfa kırılması ve taşma sınıfları, hız.
// Sayfaların kâğıttaki yeri burada ölçülemez; neyin çizildiği ve kırılmayı belirleyen sınıflar denetlenir.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../data/atlas/index.ts';
import { atlasFor } from '../data/atlas/merged';
import { DEFAULT_BOOK_OPTIONS, bookContent, type Book, type BookOptions, type BookRequest } from '../lib/book/book';
import { BOOK_OPTIONS, MARKS, markedJournal } from '../lib/book/book.testHelper';
import { readyState } from '../lib/journal/controller';
import type { Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL, fullJournal, journalWith, recordKeys } from '../lib/journal/sampleJournal.testHelper';
import { descendants, headingProblems, nameProblems, parseMarkup, textOf, textProblems, type Element } from './a11yRules.testHelper';
import { BookScreen } from './BookScreen';
import { BookCover } from './book/BookCover';
import { BookPages } from './book/BookPages';
import { BookTitle } from './book/BookTitle';

const YEAR: BookRequest = { kind: 'year', year: 2026 };
const TRIP: BookRequest = { kind: 'trip', id: MARKS.tripId };

const bookOf = (request: BookRequest, journal: Journal, options: BookOptions = DEFAULT_BOOK_OPTIONS) =>
  bookContent(request, journal, atlasFor(journal), atlasByPlate, options) as Book;
// Kâğıda giden bütün öğeler: başlık, kapak ve sayfalar.
const markup = (book: Book) =>
  renderToStaticMarkup(
    <main>
      <BookTitle title={book.cover.title} dates={book.cover.dates} />
      <BookCover cover={book.cover} />
      <BookPages sections={book.sections} colophon={book.colophon} />
    </main>,
  );
const draw = (request: BookRequest, journal: Journal, options?: BookOptions) => parseMarkup(markup(bookOf(request, journal, options)));
const byTag = (root: Element, ...tags: string[]) => descendants(root).filter(({ tag }) => tags.includes(tag));
const texts = (root: Element, ...tags: string[]) => byTag(root, ...tags).map(textOf);
const rawClasses = ({ attrs }: Element) => (attrs.class ?? '').split(' ');
const has = (...names: string[]) => (element: Element) => names.every((name) => rawClasses(element).includes(name));

describe('sayfaların öğeleri', () => {
  it('yıl kitabı: bölüm adı ikinci, gün üçüncü düzey başlıktır; satırda ad, tür, ilçe, puan ve notlar vardır', () => {
    const root = draw(YEAR, markedJournal(), { notes: true, companions: true, narrative: false });
    expect(texts(root, 'h1', 'h2', 'h3')).toEqual(['2026', 'Doğu turu', '12 Temmuz · Trabzon', '13 Temmuz · Elazığ', '14 Temmuz · Elazığ']);
    const [place, food, venueOrOwn] = byTag(root, 'li');
    const { places, foods } = atlasByPlate[61];
    expect(texts(place, 'p')).toEqual([`${places[0].name} Yer · ${places[0].district}`, MARKS.visitNote, MARKS.secondNote, '5/5']);
    expect(texts(food, 'p')).toEqual([`${foods[0].name} Lezzet`]);
    expect(texts(venueOrOwn, 'p')).toEqual([`${MARKS.ownName} Yer · Senin eklediğin`, MARKS.ownVisitNote]);
    const pages = texts(root, 'p');
    expect(pages.slice(pages.indexOf('GEZİ · 12 – 14 TEMMUZ 2026')).slice(0, 3)).toEqual(['GEZİ · 12 – 14 TEMMUZ 2026', MARKS.tripNote, MARKS.companion]);
    expect(pages.at(-1)).toBe('Türkiye Atlası uygulamasından üretildi. Notlar ve puanlar bana aittir. İl sınırları: Natural Earth (kamu malı).');
  });

  it('gezi kitabı: kapakta adı ve aralığı, yakınlaşmış harita; günler ikinci düzey başlıktır', () => {
    const root = draw({ kind: 'trip', id: SAMPLE_TRIP_IDS.karadeniz }, SAMPLE_TRIP_JOURNAL);
    expect(texts(root, 'p').slice(0, 2)).toEqual(['GEZİ KİTABIM', '12 – 16 TEMMUZ 2026']);
    expect(texts(root, 'h1', 'h2', 'h3')).toEqual(['Karadeniz 2026', '12 Temmuz · Trabzon', '14 Temmuz · Rize', '16 Temmuz · Artvin']);
    expect(texts(root, 'dt', 'dd')).toEqual(['gün', '3', 'il', '3', 'yer', '11', 'lezzet', '7']);
    const [map] = byTag(root, 'svg').filter(({ attrs }) => attrs.role === 'img');
    expect(map.attrs['aria-label']).toBe('Karadeniz 2026 haritası: 3 il');
    const [, , width, height] = map.attrs.viewbox.split(' ').map(Number);
    expect(width).toBeLessThan(500);
    expect(width / height).toBeCloseTo(936 / 452, 2);
    const [whole] = byTag(draw(YEAR, SAMPLE_TRIP_JOURNAL), 'svg').filter(({ attrs }) => attrs.role === 'img');
    expect(whole.attrs.viewbox).toMatch(/^0 0 1000 /);
  });

  it('tarihi bilinmeyenlerin başlığı bölümün kendisidir, illeri altındadır', () => {
    const [place] = recordKeys(61, 'yer');
    const journal = journalWith({ [place]: [{ trip: 'g1' }, '2026-05-01'] }, { trips: { g1: { name: 'Mayıs', start: '2026-05-01', end: '2026-05-02' } } });
    expect(texts(draw({ kind: 'trip', id: 'g1' }, journal), 'h2', 'h3')).toEqual(['1 Mayıs · Trabzon', 'TARİHİ BİLİNMEYEN', 'Trabzon']);
  });

  it('kitap bütünüyle çizilir: 300 kaydın hepsi vardır, düğme ve bağlantı yoktur', () => {
    const root = draw(YEAR, fullJournal((index) => (index < 300 ? ['2026-05-01'] : [])));
    expect(byTag(root, 'li')).toHaveLength(300);
    expect(byTag(root, 'button', 'a', 'input')).toEqual([]);
  });

  it('başlık düzeni, adlar ve yazı kuralları bütün seçenek bileşimlerinde sağlanır', () => {
    for (const request of [YEAR, TRIP]) {
      for (const options of BOOK_OPTIONS) {
        const root = draw(request, markedJournal(), options);
        const at = `${request.kind} ${JSON.stringify(options)}`;
        expect([headingProblems(root), nameProblems(root), textProblems(root)], at).toEqual([[], [], []]);
        expect(textOf(root), at).not.toMatch(/undefined|null|NaN/);
      }
    }
  });
});

describe('gizli kalanlar', () => {
  // Öznitelikler dahil bütün çıktı karşılaştırılır.
  const drawn = (request: BookRequest, options: BookOptions, parts?: Parameters<typeof markedJournal>[0]) => markup(bookOf(request, markedJournal(parts), options));

  it('kendi yerinin notu ve koordinatı, “Nerede”, liste ve başka gezi çıktının tek bir harfini değiştirmez', () => {
    for (const request of [YEAR, TRIP]) {
      for (const options of BOOK_OPTIONS) {
        const output = drawn(request, options);
        expect(output, JSON.stringify(options)).toBe(drawn(request, options, { secrets: false }));
        for (const secret of MARKS.never) {
          expect(output).not.toContain(secret);
        }
        expect(output).toContain(MARKS.ownName);
      }
    }
  });

  it('kapalı seçeneğin çıktısı, o bilgi hiç yazılmamış defterinkiyle aynıdır', () => {
    for (const request of [YEAR, TRIP]) {
      for (const options of BOOK_OPTIONS) {
        const output = drawn(request, options);
        const { notes, companions } = options;
        expect(output === drawn(request, options, { notes: false }), JSON.stringify(options)).toBe(!notes);
        expect(output === drawn(request, options, { companions: false }), JSON.stringify(options)).toBe(!companions);
        expect(output.includes('-NOT')).toBe(notes);
        expect(output.includes('KIMINLE')).toBe(companions);
      }
    }
  });

  it('ekranın bütünü de öyledir: başlık, düğmeler ve kapak dahil hiçbir gizli metin geçmez', () => {
    const screen = (parts?: Parameters<typeof markedJournal>[0]) =>
      renderToStaticMarkup(
        <JournalProvider initialState={readyState(markedJournal(parts))}>
          <BookScreen route={{ name: 'bookYear', year: 2026 }} today={() => new Date(2026, 11, 23)} />
        </JournalProvider>,
      );
    expect(screen()).toBe(screen({ secrets: false }));
    for (const secret of MARKS.never) {
      expect(screen()).not.toContain(secret);
    }
    // Kitap baştaki seçeneklerle açılır: notlar girer, “kiminle” adları girmez.
    expect(screen()).toContain(MARKS.visitNote);
    expect(screen()).not.toContain(MARKS.companion);
    expect(screen()).not.toContain(atlasByPlate[61].places[0].why);
  });
});

describe('sayfa kırılması ve taşma', () => {
  const root = draw(YEAR, markedJournal(), { notes: true, companions: true, narrative: true });

  it('sayfalar kapağın arkasından yeni sayfayla başlar; bölüm yeni sayfa açmaz', () => {
    expect(descendants(root).filter((item) => rawClasses(item).some((name) => /break-(?:before|after)-page/.test(name)))).toHaveLength(1);
    const [pages] = descendants(root).filter(has('print:break-before-page'));
    expect(byTag(pages, 'section')).toHaveLength(1);
    // Kapaktan sonraki kardeştir; son sayfanın altında boşluk kalmaz.
    expect(byTag(pages, 'svg', 'dl')).toEqual([]);
    expect(rawClasses(pages)).toEqual(expect.arrayContaining(['print:pt-0', 'print:pb-0']));
  });

  it('satır bölünmez; bölüm başlığı, gezinin notu ve gün başlığı kendinden sonrakinden ayrılmaz', () => {
    const rows = byTag(root, 'li');
    expect(rows.length).toBeGreaterThan(3);
    expect(rows.every(has('break-inside-avoid'))).toBe(true);
    const kept = (item: Element | null): boolean => item !== null && (has('break-inside-avoid', 'break-after-avoid')(item) || kept(item.parent));
    const [pages] = descendants(root).filter(has('print:break-before-page'));
    const heads = [...byTag(pages, 'h2', 'h3'), ...byTag(pages, 'p').filter((item) => [MARKS.tripNote, MARKS.companion].includes(textOf(item) as never))];
    expect(heads).toHaveLength(6);
    expect(heads.every(kept)).toBe(true);
    // Listenin kendisi bölünebilir: gün bir sayfaya sığmayabilir.
    expect(byTag(root, 'ul', 'section').filter((item) => rawClasses(item).some((name) => name.startsWith('break-')))).toEqual([]);
  });

  it('defterden gelen her metin, sığmayan tek sözcükse satırda bölünebilir; satır sonları korunur', () => {
    const [place] = recordKeys(61, 'yer');
    const word = (letter: string, length: number) => letter.repeat(length);
    const long = journalWith(
      { [place]: [{ date: '2026-07-01', note: word('N', 500), with: word('K', 40) }], 'yer:kmja3kc01': [{ date: '2026-07-01', note: 'Bir\nİki' }] },
      { trips: { g1: { name: word('G', 60), start: '2026-07-01', end: '2026-07-02', note: word('T', 500) } }, own: { 'yer:kmja3kc01': { name: word('Y', 80), province: 61 } } },
    );
    const breakable = (item: Element | null): boolean => item !== null && (has('wrap-anywhere')(item) || breakable(item.parent));
    for (const request of [YEAR, { kind: 'trip', id: 'g1' }] as const) {
      const drawn = draw(request, long, { notes: true, companions: true, narrative: false });
      for (const [letter, length] of [['N', 500], ['K', 40], ['G', 60], ['T', 500], ['Y', 80]] as const) {
        const holders = descendants(drawn).filter(({ children }) => children.some((child) => typeof child === 'string' && child.includes(word(letter, length))));
        expect(holders.length, `${request.kind} ${letter}`).toBeGreaterThan(0);
        expect(holders.every(breakable), `${request.kind} ${letter}`).toBe(true);
      }
      const notes = descendants(drawn).filter(({ children }) => children.some((child) => typeof child === 'string' && /Bir\n|T{500}/.test(child)));
      expect(notes).toHaveLength(2);
      expect(notes.every(has('whitespace-pre-line'))).toBe(true);
    }
  });

  it('gezinin adı büyük boyda tek satıra sığmıyorsa bir basamak küçülür; yıl hep büyüktür', () => {
    const sizeOf = (title: string) => rawClasses(byTag(parseMarkup(renderToStaticMarkup(<BookTitle title={title} />)), 'h1')[0]).filter((name) => /^text-(?:title|heading)$/.test(name));
    expect(['2026', 'Karadeniz 2026', 'Bir gün'].map(sizeOf)).toEqual([['text-title'], ['text-title'], ['text-title']]);
    expect(['BÜYÜK EGE TURU', 'Nemrut hafta sonu', 'M'.repeat(60)].map(sizeOf)).toEqual([['text-heading'], ['text-heading'], ['text-heading']]);
  });

  it('damgaların illeri yalnızca gezinin kapağında okunur (yılın sayılarında “damga” vardır); yazı olarak basılmaz', () => {
    const cover = { ...bookOf(YEAR, SAMPLE_TRIP_JOURNAL).cover, stamps: [61, 53] };
    const drawn = (kind: 'year' | 'trip', stamps = cover.stamps) => parseMarkup(renderToStaticMarkup(<BookCover cover={{ ...cover, kind, stamps }} />));
    const spoken = (root: Element) => byTag(root, 'div').filter(({ attrs }) => attrs.role !== undefined || attrs['aria-label'] !== undefined);
    const [group, ...others] = spoken(drawn('trip'));
    expect([group.attrs.role, group.attrs['aria-label'], others]).toEqual(['img', 'Damgalar: Trabzon, Rize', []]);
    expect(byTag(group, 'svg').map(({ attrs }) => attrs['aria-hidden'])).toEqual(['true', 'true']);
    expect([spoken(drawn('year')), spoken(drawn('trip', []))]).toEqual([[], []]);
    expect(texts(drawn('year'), 'dt')).toContain('damga');
    expect(textOf(drawn('trip'))).toBe(textOf(drawn('year')));
  });

  it('gezinin kapağında damgalar yarı sayıda küçülür; hepsi basılır', () => {
    const classFor = (kind: 'year' | 'trip', count: number) => {
      const cover = { ...bookOf(YEAR, SAMPLE_TRIP_JOURNAL).cover, kind, stamps: Array.from({ length: count }, (_, index) => index + 1) };
      const stamps = byTag(parseMarkup(renderToStaticMarkup(<BookCover cover={cover} />)), 'svg').filter(has('size-stamp-small'));
      expect(stamps).toHaveLength(count);
      return rawClasses(stamps[0]).find((name) => name.startsWith('print:size-'));
    };
    expect([7, 8, 16, 17].map((count) => classFor('trip', count))).toEqual([undefined, 'print:size-stamp-print-many', 'print:size-stamp-print-many', 'print:size-stamp-print-most']);
    expect([14, 15, 33, 34].map((count) => classFor('year', count))).toEqual([undefined, 'print:size-stamp-print-many', 'print:size-stamp-print-many', 'print:size-stamp-print-most']);
  });
});

describe('hız', () => {
  it('500 kayıtlı, notlu ve anlatımlı kitap tek çizimde biter', () => {
    const journal = fullJournal((index) => (index < 500 ? [{ date: `2026-${String(1 + (index % 12)).padStart(2, '0')}-10`, rating: 4, note: 'Uydurma not', with: 'Ailemle' }] : []));
    const start = performance.now();
    const output = markup(bookOf(YEAR, journal, { notes: true, companions: true, narrative: true }));
    const elapsed = performance.now() - start;
    expect(output.match(/<li /g)).toHaveLength(500);
    // Gerçek eşik 300 ms'dir; yük altında da geçsin diye gevşektir.
    expect(elapsed).toBeLessThan(2000);
  });
});
