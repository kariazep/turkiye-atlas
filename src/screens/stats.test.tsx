// İstatistik: ilk çizim. Sayılar uydurma örnek defterindir.
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { atlasByPlate } from '../data/atlas/index.ts';
import { LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, setWish, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL, SAMPLE_PLACE_KINDS, journalWith, recordKeys, visitsOf } from '../lib/journal/sampleJournal.testHelper';
import { strings } from '../strings';
import { classesOf, descendants, parseMarkup, textOf, type Element } from './a11yRules.testHelper';
import { StatsScreen } from './StatsScreen';

const EMPTY_TEXT = 'İşaretledikçe burada sayılar birikir.';
const SECTIONS = ['YILLARA GÖRE', 'BÖLGELERE GÖRE GİTTİĞİN İL', 'YER TÜRLERİ', 'LEZZET TÜRLERİ', 'EN ÇOK KAYDIN OLAN İL'];

const byTag = (root: Element, tag: string) => descendants(root).filter((item) => item.tag === tag);
const texts = (root: Element, tag: string) => byTag(root, tag).map(textOf);

function draw(journal: Journal | JournalState = SAMPLE_JOURNAL): Element {
  const root = parseMarkup(
    renderToStaticMarkup(
      <JournalProvider initialState={'status' in journal ? journal : readyState(journal)}>
        <StatsScreen />
      </JournalProvider>,
    ),
  );
  return byTag(root, 'main')[0];
}

const hidden = (item: Element | null): boolean => item !== null && (item.attrs['aria-hidden'] === 'true' || hidden(item.parent));

// Başlığın altındaki satırlar: yazıları, adresi ve çubuğun dolu bölümü.
function rowsOf(root: Element, heading: string) {
  const section = byTag(root, 'section').find((item) => texts(item, 'h2')[0] === heading);
  return (section ? byTag(section, 'li') : []).map((row) => ({
    text: textOf(row),
    lines: byTag(row, 'span').filter((item) => item.children.length > 0 && item.children.every((child) => typeof child === 'string')).map(textOf),
    href: byTag(row, 'a')[0]?.attrs.href,
    width: descendants(row).find((item) => item.attrs.style?.startsWith('width:'))?.attrs.style?.slice('width:'.length),
    row,
  }));
}
const pairs = (root: Element, heading: string) => rowsOf(root, heading).map(({ lines, href }) => [...lines, href]);

describe('İstatistik', () => {
  it('üst etiket, başlık ve ikinci düzey bölüm başlıkları', () => {
    const root = draw();
    expect(texts(root, 'p')).toEqual(['113 KAYIT · 15 İL']);
    expect(texts(root, 'h1')).toEqual(['İstatistik']);
    expect(texts(root, 'h2')).toEqual(SECTIONS);
  });

  it('yıllar yeniden eskiye, özetlerine bağlantı; “Tarihi bilinmeyen” sonda ve bağlantısız', () => {
    expect(pairs(draw(), SECTIONS[0])).toEqual([
      ['2026', '8 yeni il · 37 yer · 25 lezzet · 2 mekân', '#/ozet/2026'],
      ['2025', '5 yeni il · 20 yer · 12 lezzet · 1 mekân', '#/ozet/2025'],
      ['Tarihi bilinmeyen', '8 yer · 7 lezzet · 1 mekân', undefined],
    ]);
  });

  it('sıfır olan parça ve tarihsiz ziyaret yokken “Tarihi bilinmeyen” yazılmaz', () => {
    const [place] = recordKeys(27, 'yer');
    const [food] = recordKeys(27, 'lezzet');
    const root = draw(journalWith({ [place]: ['2025-05-01', '2026-05-01'], [food]: ['2026-05-02'] }));
    expect(pairs(root, SECTIONS[0])).toEqual([
      ['2026', '1 yer · 1 lezzet', '#/ozet/2026'],
      ['2025', '1 yeni il · 1 yer', '#/ozet/2025'],
    ]);
  });

  it('1900 – 2100 dışındaki yıl bağlantısız yazılır', () => {
    const root = draw(journalWith(visitsOf(27, 'yer', ['1899-12-31', '1900-01-01', '2100-12-31', '2101-01-01'])));
    expect(rowsOf(root, SECTIONS[0]).map(({ lines, href }) => [lines[0], href])).toEqual([
      ['2101', undefined],
      ['2100', '#/ozet/2100'],
      ['1900', '#/ozet/1900'],
      ['1899', undefined],
    ]);
  });

  it('yedi bölge her zaman yazılır; paydaların toplamı 81', () => {
    const regions = rowsOf(draw(), SECTIONS[1]).map(({ text }) => text);
    expect(regions).toEqual([
      'Güneydoğu Anadolu, 4/9',
      'İç Anadolu, 4/13',
      'Doğu Anadolu, 4/14',
      'Karadeniz, 3/18',
      'Akdeniz, 0/8',
      'Ege, 0/8',
      'Marmara, 0/11',
    ]);
    expect(regions.reduce((sum, row) => sum + Number(row.split('/')[1]), 0)).toBe(81);
  });

  it('türlerde yalnızca kaydı olanlar, sayıya göre çoktan aza; payda atlastaki sayıdır', () => {
    const root = draw();
    const kinds = rowsOf(root, SECTIONS[2]).map(({ text }) => text);
    expect(kinds).toEqual(SAMPLE_PLACE_KINDS.map(({ kind, count, total }) => `${strings.placeKinds[kind]}, ${count}/${total}`));
    const counts = (rows: string[]) => rows.map((row) => Number(/, (\d+)\/\d+$/.exec(row)?.[1]));
    for (const [rows, total] of [[kinds, 65], [rowsOf(root, SECTIONS[3]).map(({ text }) => text), 44]] as const) {
      expect(counts(rows)).toEqual([...counts(rows)].sort((a, b) => b - a));
      expect(counts(rows).every((count) => count > 0)).toBe(true);
      expect(counts(rows).reduce((sum, count) => sum + count, 0)).toBe(total);
    }
  });

  it('en çok kaydın olduğu beş il, pasaport sayfalarına bağlantı', () => {
    expect(pairs(draw(), SECTIONS[4])).toEqual([
      ['Elazığ', '21 kayıt', '#/pasaport/23'],
      ['Gaziantep', '13 kayıt', '#/pasaport/27'],
      ['Diyarbakır', '10 kayıt', '#/pasaport/21'],
      ['Nevşehir', '9 kayıt', '#/pasaport/50'],
      ['Kayseri', '8 kayıt', '#/pasaport/38'],
    ]);
  });

  it('çubuğun genişliği orandır, sıfırda dolu bölüm yoktur; küçük pay en az 2 pikseldir', () => {
    const root = draw();
    const widths = [1, 2, 3].flatMap((index) => rowsOf(root, SECTIONS[index]));
    expect(widths.length).toBeGreaterThan(15);
    for (const { text, width, row } of widths) {
      // Türün adında da virgül olabilir ("Sebze, bakliyat ve tahıl, 1/39"): sayı son virgülden sonradır.
      const [count, total] = (/, (\d+\/\d+)$/.exec(text)?.[1] ?? '').split('/').map(Number);
      if (count === 0) {
        expect(width, text).toBeUndefined();
      } else {
        expect(parseFloat(width ?? ''), text).toBeCloseTo((count / total) * 100, 6);
        expect(classesOf(descendants(row).find(({ attrs }) => attrs.style) as Element)).toContain('min-w-0.5');
      }
    }
  });

  it('çubuk ekran okuyucudan gizlidir; satır “Kale, 9/<atlastaki kale sayısı>” okunur', () => {
    const castles = Object.values(atlasByPlate).flatMap(({ places }) => places.filter((place) => place.kind === 'kale')).length;
    const [kale] = rowsOf(draw(), SECTIONS[2]).filter(({ text }) => text.startsWith('Kale'));
    expect(kale.text).toBe(`Kale, 9/${castles}`);
    const inside = descendants(kale.row);
    expect(inside.filter((item) => item.children.some((child) => typeof child === 'string')).some(hidden)).toBe(false);
    expect(hidden(inside.find(({ attrs }) => attrs.style) ?? null)).toBe(true);
  });
});

describe('kaydı az ya da okunamayan defter', () => {
  it('yalnızca tarihsiz kayıtlarda yıl satırı yoktur, “Tarihi bilinmeyen” vardır', () => {
    const root = draw(journalWith({ ...visitsOf(23, 'yer', [undefined, undefined]) }));
    expect(texts(root, 'p')).toEqual(['2 KAYIT · 1 İL']);
    expect(pairs(root, SECTIONS[0])).toEqual([['Tarihi bilinmeyen', '2 yer', undefined]]);
    // Hiç lezzet yokken lezzet türlerinin başlığı da yazılmaz.
    expect(texts(root, 'h2')).toEqual(SECTIONS.filter((label) => label !== 'LEZZET TÜRLERİ'));
  });

  it.each([
    ['boş defterde', EMPTY_JOURNAL],
    ['yalnızca istek varken', setWish(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', true, '2026-12-23')],
  ])('%s yalnızca başlık ve boş durum cümlesi görünür', (name, journal) => {
    expect(Object.keys(journal.entries)).toHaveLength(name === 'boş defterde' ? 0 : 1);
    const root = draw(journal);
    expect(texts(root, 'h1')).toEqual(['İstatistik']);
    expect(texts(root, 'p')).toEqual([EMPTY_TEXT]);
    expect([...byTag(root, 'h2'), ...byTag(root, 'li')]).toEqual([]);
  });

  it.each([
    ['yüklenirken yalnızca başlık', LOADING_STATE, []],
    ['dosya okunamadıysa başlık ve bildirim', readyState(EMPTY_JOURNAL, 'load-failed'), [strings.journal.notices['load-failed'], '']],
  ])('%s', (_name, state, paragraphs) => {
    const root = draw(state);
    expect(texts(root, 'h1')).toEqual(['İstatistik']);
    expect(texts(root, 'p')).toEqual(paragraphs);
    // Yalnız simgeli düğme adıyla sayılır: geri düğmesi ve okunamayan dosyada yeniden deneme dışında düğme yoktur.
    const names = byTag(root, 'button').map((button) => textOf(button) || button.attrs['aria-label']);
    expect(names).toEqual(state.notice === 'load-failed' ? [strings.nav.back, strings.journal.retryLoad] : [strings.nav.back]);
    expect([...byTag(root, 'h2'), ...byTag(root, 'li')]).toEqual([]);
  });
});

describe('uygulamada', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it.each([
    ['#/istatistik', 'İstatistik', 'Defterim'],
    ['#/ozet/2026', '2026', 'Defterim'],
    ['#/ozet/2101', 'Yakınımda', 'Yakınımda'],
  ])('%s: başlık “%s”, alt gezinmede %s etkin', (hash, title, tab) => {
    vi.stubGlobal('window', { location: { hash }, history: { state: null }, scrollY: 0 });
    const root = parseMarkup(renderToStaticMarkup(<App />));
    expect(texts(root, 'h1')).toEqual([title]);
    expect(byTag(root, 'a').filter(({ attrs }) => attrs['aria-current'] === 'page').map(textOf)).toEqual([tab]);
  });
});
