// Defterim'in başı: kutular (Pasaport, İstatistik, yıl, Geziler, Listelerim, Yarışma) ve "BUGÜN GEÇMİŞTE". Bugün ekrana dışarıdan verilir; sayılar
// uydurma örnek defterindir.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RECORD_COUNT } from '../data/atlas/atlasCount.testHelper';
import { LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, MAX_LISTS, MAX_TRIPS, addVisit, setWish, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL, SAMPLE_NAMES, SAMPLE_TODAY, SAMPLE_TRIP_JOURNAL, fullJournal, journalWith, recordKeys, visitsOf } from '../lib/journal/sampleJournal.testHelper';
import { nameWidth } from '../lib/map/names';
import { EMPTY_PREFS, TEXT_SIZES, type TextSize } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import { strings } from '../strings';
import { classesOf, descendants, parseMarkup, textOf, type Element } from './a11yRules.testHelper';
import { JournalScreen } from './JournalScreen';

const byTag = (root: Element, tag: string) => descendants(root).filter((item) => item.tag === tag);
const texts = (root: Element, tag: string) => byTag(root, tag).map(textOf);

interface Options {
  today?: string;
  textSize?: TextSize;
  quizBest?: number;
}

function draw(journal: Journal | JournalState = SAMPLE_JOURNAL, { today = SAMPLE_TODAY, textSize = 'normal', quizBest }: Options = {}): Element {
  const root = parseMarkup(
    renderToStaticMarkup(
      <JournalProvider initialState={'status' in journal ? journal : readyState(journal)}>
        <PrefsProvider initialPrefs={{ ...EMPTY_PREFS, quizBest, appearance: { theme: 'light', textSize, contrast: 'normal', motion: 'normal' } }}>
          <JournalScreen today={() => new Date(`${today}T12:00:00`)} />
        </PrefsProvider>
      </JournalProvider>,
    ),
  );
  return byTag(root, 'main')[0];
}

const BOX_ADDRESS = /^#\/(pasaport|istatistik|ozet\/\d+|geziler|listeler|yarisma)$/;
const boxesOf = (root: Element) => byTag(root, 'a').filter(({ attrs }) => BOX_ADDRESS.test(attrs.href));
const spoken = (root: Element) => boxesOf(root).map(({ attrs }) => attrs['aria-label']);
// Pasaport, İstatistik ve yıl kutuları; ötekiler Geziler, Listelerim ve Yarışma.
const firstThree = (root: Element) => spoken(root).slice(0, 3);
const pastSection = (root: Element) => byTag(root, 'section').find((item) => texts(item, 'h2')[0] === 'BUGÜN GEÇMİŞTE');
const pastRows = (root: Element) => byTag(pastSection(root) ?? { ...root, children: [] }, 'li');
// Satırın adı ve ek bilgisi.
const linesOf = (row: Element) => byTag(row, 'span').filter(({ children }) => children.length === 1 && typeof children[0] === 'string').map(textOf);

const undated = Array<undefined>(8).fill(undefined);
const UNDATED = journalWith({ ...visitsOf(23, 'yer', undated), ...visitsOf(23, 'lezzet', undated) });
const listsOf = (count: number): Journal['lists'] =>
  Object.fromEntries(Array.from({ length: count }, (_, index) => [`lmja3k${100 + index}`, { name: `Liste ${index}`, color: 'navy' as const }]));
// Örnek defter, üç gezi ve dört listeyle.
const COLLECTED: Journal = { ...SAMPLE_TRIP_JOURNAL, lists: listsOf(4) };

describe('kutular', () => {
  it('örnek defterde damga, tarihli yıl, bu yılın yeni ili, gezi ve liste sayısı, yarışmanın en iyi sonucu; altı kutu bu sırayladır, her biri kendi ekranına giden tek bağlantı', () => {
    const boxes = boxesOf(draw(COLLECTED, { quizBest: 8 }));
    expect(boxes.map(({ attrs }) => attrs.href)).toEqual(['#/pasaport', '#/istatistik', '#/ozet/2026', '#/geziler', '#/listeler', '#/yarisma']);
    expect(boxes.map(linesOf)).toEqual([
      ['Pasaport', '6 damga'],
      ['İstatistik', '2 yıl'],
      ['2026', '8 yeni il'],
      ['Geziler', '3 gezi'],
      ['Listelerim', '4 liste'],
      ['Yarışma', 'en iyi 8/10'],
    ]);
    for (const box of boxes) {
      expect(classesOf(box)).toContain('min-h-touch');
      expect(descendants(box).filter(({ tag }) => tag === 'a' || tag === 'button')).toEqual([]);
    }
  });

  it('kutu tek adla okunur', () => {
    expect(spoken(draw(COLLECTED))).toEqual(['Pasaport, 6 damga', 'İstatistik, 2 yıl', '2026, 8 yeni il', 'Geziler, 3 gezi', 'Listelerim, 4 liste', 'Yarışma, 10 soru']);
  });

  it('ızgarada yalnızca altı kutu vardır', () => {
    const [box] = boxesOf(draw(COLLECTED));
    expect((box.parent as Element).children).toHaveLength(6);
  });

  it('çerçeve ayırıcı çizgidir; gölge, dolgu ve yuvarlak köşe yoktur', () => {
    for (const box of boxesOf(draw(COLLECTED))) {
      const classes = (box.attrs.class ?? '').split(' ');
      expect(classes).toEqual(expect.arrayContaining(['border', 'border-divider']));
      expect(classes.filter((name) => /^(shadow|rounded|bg-)/.test(name))).toEqual([]);
    }
  });

  it('tarihli yıl yokken İstatistik kayıt sayısını yazar', () => {
    expect(firstThree(draw(UNDATED))).toEqual(['Pasaport, 1 damga', 'İstatistik, 16 kayıt', '2026, 0 yeni il']);
  });

  it('boş defterde ve yalnızca istek varken “Boş”, “0 damga” ve “0 yeni il”; gezi ve liste yokken ikisi de “Boş”', () => {
    for (const journal of [EMPTY_JOURNAL, setWish(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', true, SAMPLE_TODAY)]) {
      expect(spoken(draw(journal))).toEqual(['Pasaport, 0 damga', 'İstatistik, Boş', '2026, 0 yeni il', 'Geziler, Boş', 'Listelerim, Boş', 'Yarışma, 10 soru']);
    }
  });

  it('yıl kutusu verilen günün yılıdır', () => {
    expect(spoken(draw(SAMPLE_JOURNAL, { today: '2027-01-01' }))[2]).toBe('2027, 0 yeni il');
    expect(spoken(draw(SAMPLE_JOURNAL, { today: '2025-12-31' }))[2]).toBe('2025, 5 yeni il');
  });
});

describe('Defterim’in sırası', () => {
  it('sayaçlar, kutular, bildirim, “BUGÜN GEÇMİŞTE”, liste çipleri', () => {
    const root = draw(readyState(SAMPLE_JOURNAL, 'migration-blocked'));
    const order = descendants(root);
    const notice = byTag(root, 'p').find((item) => textOf(item) === strings.journal.notices['migration-blocked']) as Element;
    const chips = byTag(root, 'div').find(({ attrs }) => attrs['aria-label'] === strings.journal.listPickerLabel) as Element;
    const parts = [byTag(root, 'dl')[0], ...boxesOf(root), notice, pastSection(root) as Element, chips].map((item) => order.indexOf(item));
    expect(parts).toHaveLength(10);
    expect(parts).not.toContain(-1);
    expect(parts).toEqual([...parts].sort((a, b) => a - b));
  });

  it('yüklenirken ve dosya okunamadıysa kutular ve “BUGÜN GEÇMİŞTE” yoktur', () => {
    for (const state of [LOADING_STATE, { ...LOADING_STATE, journal: SAMPLE_JOURNAL }, readyState(SAMPLE_JOURNAL, 'load-failed')]) {
      const root = draw(state);
      expect(boxesOf(root)).toEqual([]);
      expect(pastSection(root)).toBeUndefined();
    }
  });

  it.each(['migration-blocked', 'from-new', 'from-previous', 'corrupt-set-aside'] as const)('%s bildiriminde ikisi de vardır', (notice) => {
    const root = draw(readyState(SAMPLE_JOURNAL, notice));
    expect(texts(root, 'p')).toContain(strings.journal.notices[notice]);
    expect(boxesOf(root)).toHaveLength(6);
    expect(pastRows(root)).toHaveLength(2);
  });
});

describe('“BUGÜN GEÇMİŞTE”', () => {
  const [first, second, third, fourth, fifth] = recordKeys(27, 'yer');

  it('bir yıl önce bugün gidilenler ada göre; satır kayda gider, yanında durum dairesi vardır', () => {
    const rows = pastRows(draw());
    expect(rows.map(linesOf)).toEqual(SAMPLE_NAMES.onThisDay.map((name) => [name, 'Bir yıl önce bugün · Elazığ']));
    expect(rows.map((row) => byTag(row, 'a')[0].attrs.href)).toEqual([
      expect.stringMatching(/^#\/il\/23\/lezzet\//),
      expect.stringMatching(/^#\/il\/23\/yer\//),
    ]);
    expect(rows.map((row) => byTag(row, 'button').map(({ attrs }) => attrs['aria-label']))).toEqual([
      [strings.mark.markedLabel(SAMPLE_NAMES.onThisDay[0], 'lezzet')],
      [strings.mark.markedLabel(SAMPLE_NAMES.onThisDay[1], 'yer')],
    ]);
  });

  it('iki yıl ve ötesi rakamla; yakın yıldan uzağa, aynı kayıt iki yılda iki satırdır', () => {
    const rows = pastRows(draw(journalWith({ [first]: ['2023-12-23', '2025-12-23'], [second]: ['2024-12-23'] })));
    expect(rows.map((row) => linesOf(row)[1])).toEqual(['Bir yıl önce bugün · Gaziantep', '2 yıl önce bugün · Gaziantep', '3 yıl önce bugün · Gaziantep']);
    expect(linesOf(rows[0])[0]).toBe(linesOf(rows[2])[0]);
  });

  it('üç kayıtta düğme yoktur; dört ve üstünde üç satır ve kalanın sayısı', () => {
    const days = (...keys: string[]) => journalWith(Object.fromEntries(keys.map((key) => [key, ['2025-12-23']])));
    const more = (root: Element) => texts(root, 'button').filter((text) => / kayıt daha göster$/.test(text));
    const three = draw(days(first, second, third));
    expect([pastRows(three).length, more(three)]).toEqual([3, []]);
    const four = draw(days(first, second, third, fourth));
    expect([pastRows(four).length, more(four)]).toEqual([3, ['1 kayıt daha göster']]);
    expect(more(draw(days(first, second, third, fourth, fifth)))).toEqual(['2 kayıt daha göster']);
  });

  it('o gün kayıt yoksa bölüm çizilmez; ekranın kalanı aynıdır', () => {
    const without = draw(SAMPLE_JOURNAL, { today: '2026-12-22' });
    expect(pastSection(without)).toBeUndefined();
    expect(textOf(without)).not.toContain('GEÇMİŞTE');
    const [withSection, chipsAfter] = [draw(), (root: Element) => byTag(root, 'div').filter(({ parent }) => parent === root).length];
    expect(chipsAfter(without)).toBe(chipsAfter(withSection));
  });

  it('yalnızca bugün eklenen kayıt bölümü açmaz; ileri tarihli ve tarihsiz ziyaret de', () => {
    expect(pastSection(draw(addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', SAMPLE_TODAY)))).toBeUndefined();
    expect(pastSection(draw(journalWith({ [first]: ['2027-12-23'], [second]: [undefined] })))).toBeUndefined();
  });
});

describe('kutuların genişliği', () => {
  // 360 piksellik ekranda kenar boşluklarından kalan genişlik; theme.css'teki yazı ölçekleri.
  const CONTENT = 312;
  const SCALES: Record<TextSize, number> = { normal: 1, large: 1.15, largest: 1.3 };
  const TITLES = ['Pasaport', 'İstatistik', '2026', 'Geziler', 'Listelerim', 'Yarışma'];
  // Kayıt sayısı atlasla büyür: bugünkü değer ve dört hanenin en genişi.
  const VALUES = ['81 damga', '22 yıl', '81 yeni il', `${RECORD_COUNT} kayıt`, '9.999 kayıt', '200 gezi', '50 liste', 'en iyi 9/10', '10 soru', 'Boş'];
  // Tailwind aralığı: 1 birim 4 pikseldir.
  const spacing = (item: Element, prefix: string) => 4 * Number(classesOf(item).find((name) => name.startsWith(prefix))?.slice(prefix.length));
  const gridOf = (root: Element) => boxesOf(root)[0].parent as Element;

  // Harf genişliği tahminiyle en geniş yazı: başlık gövde (14), değer ek bilgi (13) boyundadır.
  const widest = (textSize: TextSize) =>
    Math.max(...TITLES.map((text) => nameWidth(text, 14 * SCALES[textSize])), ...VALUES.map((text) => nameWidth(text, 13 * SCALES[textSize])));

  function innerWidth(root: Element, columns: number): number {
    const box = boxesOf(root)[0];
    const width = (CONTENT - (columns - 1) * spacing(gridOf(root), 'gap-')) / columns;
    // Çerçeve iki yanda birer piksel.
    return width - 2 - 2 * spacing(box, 'px-');
  }

  it('yazılar kutunun sınandığı boylarda çizilir', () => {
    for (const box of boxesOf(draw(COLLECTED))) {
      const [title, value] = byTag(box, 'span').map(classesOf);
      expect(title).toContain('text-body');
      expect(value).toContain('text-meta');
    }
  });

  it.each(TEXT_SIZES)('%s yazıda başlıklar ve en uzun değerler kutuya sığar', (textSize) => {
    const root = draw(SAMPLE_JOURNAL, { textSize });
    const columns = textSize === 'largest' ? 2 : 3;
    expect(classesOf(gridOf(root)).filter((name) => name.startsWith('grid-cols-'))).toEqual([`grid-cols-${columns}`]);
    expect(widest(textSize)).toBeLessThanOrEqual(innerWidth(root, columns));
  });

  it('tam puan Büyük yazıda iki satıra geçer; sözcükleri kutuya sığar, öteki boylarda tek satırdır', () => {
    const fits = (value: string, textSize: TextSize) =>
      nameWidth(value, 13 * SCALES[textSize]) <= innerWidth(draw(SAMPLE_JOURNAL, { textSize }), textSize === 'largest' ? 2 : 3);
    expect(TEXT_SIZES.map((textSize) => fits('en iyi 10/10', textSize))).toEqual(TEXT_SIZES.map((textSize) => textSize !== 'large'));
    expect(fits('en iyi', 'large') && fits('10/10', 'large')).toBe(true);
    const box = boxesOf(draw(SAMPLE_JOURNAL, { textSize: 'large', quizBest: 10 })).at(-1) as Element;
    expect(linesOf(box)).toEqual(['Yarışma', 'en iyi 10/10']);
    expect(byTag(box, 'span').flatMap(classesOf).filter((name) => /nowrap|truncate/.test(name))).toEqual([]);
  });

  it('en büyük yazı üç sütuna sığmazdı', () => {
    expect(widest('largest')).toBeGreaterThan(innerWidth(draw(), 3));
  });

  it('bütün atlası gidilmiş defterin değerleri sınanan sözlerdir', () => {
    expect(firstThree(draw(fullJournal(() => [undefined])))).toEqual(['Pasaport, 81 damga', `İstatistik, ${RECORD_COUNT} kayıt`, '2026, 0 yeni il']);
    expect(spoken(draw(fullJournal(() => [SAMPLE_TODAY])))[2]).toBe('2026, 81 yeni il');
    const trips = Object.fromEntries(Array.from({ length: MAX_TRIPS }, (_, index) => [`gmja3k${100 + index}`, { name: `Gezi ${index}` }]));
    expect(spoken(draw({ ...EMPTY_JOURNAL, trips, lists: listsOf(MAX_LISTS) })).slice(3)).toEqual(['Geziler, 200 gezi', 'Listelerim, 50 liste', 'Yarışma, 10 soru']);
  });
});
