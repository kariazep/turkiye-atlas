// Pasaport, ilin pasaport sayfası ve il sayfasındaki damga satırı: ilk çizim. Sayılar uydurma örnek defterindir.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { atlasByPlate } from '../data/atlas/index.ts';
import { REGIONS, provinces } from '../data/provinces';
import { LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { journalEntries } from '../lib/journal/derived';
import { EMPTY_JOURNAL, setStampThreshold, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL, journalWith, visitsOf } from '../lib/journal/sampleJournal.testHelper';
import { EMPTY_PREFS, type TextSize } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import { serifTextWidth } from '../lib/stampGeometry';
import { compareTr } from '../lib/turkish';
import { strings } from '../strings';
import { classesOf, descendants, parseMarkup, textOf, type Element } from './a11yRules.testHelper';
import { PassportScreen } from './PassportScreen';
import { ProvincePassportScreen } from './ProvincePassportScreen';
import { ProvinceScreen } from './ProvinceScreen';

// Tunceli burada değişmeyen örnek ildir (5 yer, 1 lezzet): atlasa içerik eklenmesi testleri kırmaz.
vi.mock('../data/atlas/index.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../data/atlas/index.ts')>();
  const { TUNCELI_SAMPLE } = await import('../data/atlas/sampleProvinces.testHelper');
  return { ...original, atlasByPlate: Object.freeze({ ...original.atlasByPlate, 62: TUNCELI_SAMPLE }) };
});

const LOAD_FAILED = readyState(EMPTY_JOURNAL, 'load-failed');
const FAILED_TEXT = strings.journal.notices['load-failed'];

function draw(node: ReactNode, journal: Journal | JournalState, textSize: TextSize = 'normal'): Element {
  return parseMarkup(
    renderToStaticMarkup(
      <JournalProvider initialState={'status' in journal ? journal : readyState(journal)}>
        <PrefsProvider initialPrefs={{ ...EMPTY_PREFS, appearance: { theme: 'light', textSize, contrast: 'normal', motion: 'normal' } }}>
          {node}
        </PrefsProvider>
      </JournalProvider>,
    ),
  );
}

const passport = (journal: Journal | JournalState = SAMPLE_JOURNAL, textSize?: TextSize) => draw(<PassportScreen />, journal, textSize);
const provincePage = (plate: number, journal: Journal | JournalState = SAMPLE_JOURNAL) =>
  draw(<ProvincePassportScreen province={provinces[plate - 1]} />, journal);

const byTag = (root: Element, tag: string) => descendants(root).filter((item) => item.tag === tag);
const texts = (root: Element, tag: string) => byTag(root, tag).map(textOf);
const main = (root: Element) => byTag(root, 'main')[0];
const cells = (root: Element) => byTag(root, 'a').filter(({ attrs }) => /^#\/pasaport\/\d+$/.test(attrs.href ?? ''));
const isStamp = (svg: Element) => classesOf(svg).includes('text-accent');

// Hücrenin satırları (ad, altındaki metinler), okunuşu ve çizimi.
function cell(root: Element, plate: number) {
  const [link] = cells(root).filter(({ attrs }) => attrs.href === `#/pasaport/${plate}`);
  const [svg] = byTag(link, 'svg');
  return {
    lines: texts(link, 'span'),
    spoken: link.attrs['aria-label'],
    drawing: isStamp(svg) ? 'damga' : classesOf(svg).includes('opacity-45') ? 'soluk çerçeve' : 'çerçeve',
  };
}

// Başlık yazısında ekran okuyucudan gizli (görünen) ve yalnızca okunan parça ayrıdır.
const regionHeadings = (root: Element) => byTag(root, 'h2').map((heading) => byTag(heading, 'span').map(textOf));

describe('Pasaport', () => {
  it('örnek defterde 6/81 damga; bölgeler sabit sırada, sayaçları görünür ve okunur', () => {
    const root = passport();
    expect(texts(root, 'h1')).toEqual(['Pasaport']);
    expect(texts(root, 'p').slice(0, 2)).toEqual(['6/81 DAMGA', 'Damga için 5 yer ve 3 lezzet.']);
    expect(regionHeadings(root)).toEqual([
      ['AKDENİZ · 0/8', "Akdeniz: 8 ilin 0'ı damgalı"],
      ['DOĞU ANADOLU · 1/14', "Doğu Anadolu: 14 ilin 1'i damgalı"],
      ['EGE · 0/8', "Ege: 8 ilin 0'ı damgalı"],
      ['GÜNEYDOĞU ANADOLU · 2/9', "Güneydoğu Anadolu: 9 ilin 2'si damgalı"],
      ['İÇ ANADOLU · 2/13', "İç Anadolu: 13 ilin 2'si damgalı"],
      ['KARADENİZ · 1/18', "Karadeniz: 18 ilin 1'i damgalı"],
      ['MARMARA · 0/11', "Marmara: 11 ilin 0'ı damgalı"],
    ]);
  });

  it('81 hücre vardır; iller bölgesinin listesinde Türkçe ada göredir', () => {
    const root = passport();
    expect(cells(root)).toHaveLength(81);
    expect(new Set(cells(root).map(({ attrs }) => attrs.href)).size).toBe(81);
    const lists = byTag(main(root), 'ul');
    expect(lists.map(({ attrs }) => attrs['aria-label'])).toEqual([...REGIONS]);
    for (const list of lists) {
      const names = cells(list).map((link) => texts(link, 'span')[0]);
      const expected = provinces.filter(({ region }) => region === list.attrs['aria-label']).map(({ name }) => name);
      expect(names).toEqual(expected.sort(compareTr));
    }
  });

  it('hücreler: damgalı, tarihsiz damgalı, başlanmış ve gidilmemiş iller', () => {
    const root = passport();
    expect(cell(root, 27)).toEqual({ lines: ['Gaziantep', '14.11.2026'], spoken: 'Gaziantep: damgalı, 14.11.2026', drawing: 'damga' });
    expect(cell(root, 23)).toEqual({ lines: ['Elazığ', 'Tarihi bilinmiyor'], spoken: 'Elazığ: damgalı, tarihi bilinmiyor', drawing: 'damga' });
    expect(cell(root, 6)).toEqual({ lines: ['Ankara', 'Yer 3/5', 'Lezzet 1/3'], spoken: 'Ankara: yer 3/5, lezzet 1/3', drawing: 'çerçeve' });
    expect(cell(root, 61).lines).toEqual(['Trabzon', 'Yer 4/5', 'Lezzet 3/3']);
    expect(cell(root, 42)).toEqual({ lines: ['Konya'], spoken: 'Konya: kaydın yok', drawing: 'soluk çerçeve' });
  });

  it('ilin durumu yalnızca renkle ayrılmaz: damga ile çerçevenin çizgisi, başlanmış ile gidilmemişin metni başkadır', () => {
    const root = passport();
    // Renk ve soluklukla ilgili her şey atılınca kalan çizim: halka sayısı, kesikli çizgi, dolu ya da boş biçim.
    const lineStyle = (plate: number) => {
      const [svg] = byTag(cells(root).find(({ attrs }) => attrs.href === `#/pasaport/${plate}`) as Element, 'svg');
      return {
        rings: byTag(svg, 'circle').length,
        dashed: byTag(svg, 'circle').some(({ attrs }) => attrs['stroke-dasharray'] !== undefined),
        solid: byTag(svg, 'path')[0].attrs.fill === 'currentColor',
      };
    };
    const [stamped, started, none] = [27, 6, 42];
    expect(lineStyle(stamped)).toEqual({ rings: 2, dashed: false, solid: true });
    expect(lineStyle(started)).toEqual({ rings: 1, dashed: true, solid: false });
    const under = (plate: number) => cell(root, plate).lines.slice(1);
    expect([under(stamped), under(started), under(none)]).toEqual([['14.11.2026'], ['Yer 3/5', 'Lezzet 1/3'], []]);
    // Bütün hücrelerde: metin ile çizim birbirini tutar.
    for (const { plate } of provinces) {
      const { lines, spoken, drawing } = cell(root, plate);
      const kind = lines.length === 1 ? 'soluk çerçeve' : lines[1].startsWith('Yer ') ? 'çerçeve' : 'damga';
      expect(drawing, spoken).toBe(kind);
      expect(spoken).toMatch({ damga: /: damgalı, /, çerçeve: /: yer \d+\/\d+, lezzet /, 'soluk çerçeve': /: kaydın yok$/ }[kind]);
    }
  });

  it('pay gerekeni aşmaz; yalnızca mekânına gidilen il başlanmıştır', () => {
    const many = passport(journalWith(visitsOf(27, 'yer', Array<string>(8).fill('2026-01-02'))));
    expect(cell(many, 27).lines).toEqual(['Gaziantep', 'Yer 5/5', 'Lezzet 0/3']);
    const venueOnly = passport(journalWith(visitsOf(23, 'mekan', ['2026-01-02'])));
    expect(cell(venueOnly, 23)).toEqual({ lines: ['Elazığ', 'Yer 0/5', 'Lezzet 0/3'], spoken: 'Elazığ: yer 0/5, lezzet 0/3', drawing: 'çerçeve' });
  });

  it('hücre tek bağlantıdır, en az 48 pikseldir; içindeki çizim gizlidir', () => {
    for (const link of cells(passport())) {
      expect(classesOf(link)).toEqual(expect.arrayContaining(['min-h-touch-min', 'min-w-touch-min']));
      expect(byTag(link, 'a').concat(byTag(link, 'button'))).toEqual([]);
      expect(byTag(link, 'svg').map(({ attrs }) => attrs['aria-hidden'])).toEqual(['true']);
      expect(link.parent?.children).toHaveLength(1);
    }
  });

  it('gereken, ildeki kayıt sayısını aşmaz: 10 yer ve 5 lezzet eşiğinde örnek ilde 5 yer, 1 lezzet', () => {
    const journal = journalWith(visitsOf(62, 'yer', ['2026-01-02']));
    const root = passport(setStampThreshold(journal, { places: 10, foods: 5 }));
    expect(texts(root, 'p')).toContain('Damga için 10 yer ve 5 lezzet.');
    expect(cell(root, 62).lines.slice(1, 3)).toEqual(['Yer 1/5', 'Lezzet 0/1']);
  });

  it('boş defterde 0/81 ve 81 soluk çerçeve çizer', () => {
    const root = passport(EMPTY_JOURNAL);
    expect(texts(root, 'p')).toContain('0/81 DAMGA');
    expect(cells(root).every((link) => byTag(link, 'svg').every((svg) => classesOf(svg).includes('opacity-45')))).toBe(true);
  });
});

describe('Pasaport ızgarasının sütunları', () => {
  // 360 piksellik ekranda kenar boşluklarından kalan genişlik.
  const CONTENT = 312;
  const SIZES: [textSize: TextSize, meta: number, columns: number][] = [
    ['normal', 13, 3],
    ['large', 13 * 1.15, 2],
    ['largest', 13 * 1.3, 2],
  ];
  const columnsOf = (list: Element) => /^grid-cols-\[repeat\((\d),minmax\(min-content,1fr\)\)\]$/.exec(classesOf(list).find((name) => name.startsWith('grid-cols-')) ?? '')?.[1];

  it.each(SIZES)('%s yazıda sütun sayısı doğrudur; sütunlar adla esner, aralarında boşluk yoktur', (textSize, _meta, columns) => {
    const lists = byTag(main(passport(SAMPLE_JOURNAL, textSize)), 'ul');
    expect(lists).toHaveLength(7);
    for (const list of lists) {
      expect(columnsOf(list)).toBe(String(columns));
      expect(classesOf(list).filter((name) => /^(gap|p[xlr]?|m[xlr]?)-/.test(name))).toEqual([]);
    }
  });

  // Adın altına yazılabilen en geniş satır "Tarihi bilinmiyor"dur: gömülü Inter'le ölçüldü, 13 boyda 96,8 piksel
  // (tarih en çok 71, "Lezzet 3/3" 65).
  const cellWidth = (name: string, size: number) => Math.max(serifTextWidth(name, size), (96.8 / 13) * size);

  it.each(SIZES)('%s yazıda her bölgede sütunların en geniş satırlarının toplamı içerik genişliğini aşmaz', (textSize, meta, columns) => {
    for (const list of byTag(main(passport(SAMPLE_JOURNAL, textSize)), 'ul')) {
      const widths = Array<number>(columns).fill(0);
      cells(list).forEach((link, index) => {
        const width = cellWidth(texts(link, 'span')[0], meta);
        widths[index % columns] = Math.max(widths[index % columns], width);
      });
      expect(widths.reduce((sum, width) => sum + width, 0), list.attrs['aria-label']).toBeLessThanOrEqual(CONTENT);
    }
  });

  it.each(SIZES)('%s yazıda 81 adın her biri, en uzun adlar aynı satıra düşse de sığar', (_textSize, meta, columns) => {
    const names = provinces.map(({ name }) => serifTextWidth(name, meta)).sort((a, b) => b - a);
    expect(names).toHaveLength(81);
    expect(names.slice(0, columns).reduce((sum, width) => sum + width, 0)).toBeLessThanOrEqual(CONTENT);
    // Eşit sütuna sığmayan tek ad Kahramanmaraş'tır, o da yalnızca üç sütunda.
    expect(names.filter((width) => width > CONTENT / columns)).toHaveLength(columns === 3 ? 1 : 0);
  });
});

describe('ilin pasaport sayfası', () => {
  const sections = (root: Element) => texts(root, 'h2');
  const bars = (root: Element) => descendants(root).flatMap(({ attrs }) => (attrs.style?.startsWith('width:') ? [attrs.style] : []));
  const rows = (root: Element) => byTag(root, 'li').filter((row) => byTag(row, 'a').length > 0);
  // Yaydaki harfler, birleşik.
  const arc = (root: Element) => texts(byTag(main(root), 'svg').filter((svg) => classesOf(svg).includes('size-stamp'))[0], 'text').join('');

  it('Gaziantep: damga, dolu çubuklar, ilk gidiş ve 13 kayıt', () => {
    const root = provincePage(27);
    expect(texts(root, 'p')).toEqual(expect.arrayContaining(['27 · GÜNEYDOĞU ANADOLU', '14.11.2026 · 2 gezi günü']));
    expect(texts(root, 'h1')).toEqual(['Gaziantep']);
    expect(arc(root)).toBe('GAZİANTEP14.11.2026');
    expect(sections(root)).toEqual(['DAMGA İÇİN', 'İLK GİDİŞİN', 'BURADA 13 KAYDIN']);
    expect(texts(root, 'li').slice(0, 2)).toEqual(['Yer6, gereken 5', 'Lezzet6, gereken 3']);
    expect(bars(root)).toEqual(['width:100%', 'width:100%']);
  });

  it('satırlar Gittiklerim sırasıyladır; ek bilgide tür ve tarih, altında yalnızca kapalı yerin durumu, sağda durum dairesi vardır', () => {
    const root = provincePage(27);
    const expected = journalEntries(SAMPLE_JOURNAL, atlasByPlate).filter(({ plate }) => plate === 27);
    expect(rows(root).map((row) => byTag(row, 'a')[0].attrs.href)).toEqual(expected.map(({ type, record }) => `#/il/27/${type}/${record.id}`));
    expect(rows(root)).toHaveLength(13);
    for (const [index, row] of rows(root).entries()) {
      const { type, record } = expected[index];
      const status = type === 'lezzet' || !record.status ? '' : strings.record.statuses[record.status];
      expect(textOf(row)).toMatch(new RegExp(`[^ ] · 1[45]\\.11\\.2026${status}$`));
      expect(byTag(row, 'button').map(({ attrs }) => attrs['aria-label'])).toEqual([
        strings.mark.markedLabel(expected[index].record.name, expected[index].type),
      ]);
    }
  });

  it('Elazığ: tarihsiz damganın alt yayı boştur, bilinen ilk tarih ayrıca yazar', () => {
    const root = provincePage(23);
    expect(arc(root)).toBe('ELAZIĞ');
    expect(texts(root, 'p')).toContain('Tarihi bilinmiyor · bilinen ilk tarih 03.05.2025 · 3 gezi günü');
  });

  it('hiç tarihli ziyaret yoksa yalnızca “Tarihi bilinmiyor” yazar', () => {
    const root = provincePage(44, journalWith(visitsOf(44, 'yer', [undefined])));
    expect(texts(root, 'p')).toContain('Tarihi bilinmiyor');
    expect(sections(root)).toContain('BURADA 1 KAYDIN');
  });

  it('başlanmış il: boş çerçeve ve kısmen dolu çubuklar', () => {
    const root = provincePage(6);
    const [svg] = byTag(main(root), 'svg').filter((item) => classesOf(item).includes('size-stamp'));
    expect([isStamp(svg), classesOf(svg).includes('opacity-45')]).toEqual([false, false]);
    expect(bars(root)[0]).toBe('width:60%');
    expect(texts(root, 'li')[1]).toBe('Lezzet1, gereken 3');
  });

  it('kaydı olmayan il: soluk çerçeve, boş çubuklar, kısa metin ve il sayfası düğmesi', () => {
    const root = provincePage(42);
    expect(texts(root, 'li')).toEqual(['Yer0, gereken 5', 'Lezzet0, gereken 3']);
    expect(bars(root)).toEqual([]);
    expect(texts(root, 'p')).toContain('Bu ilde henüz kaydın yok.');
    expect(sections(root)).toEqual(['DAMGA İÇİN']);
    const [svg] = byTag(main(root), 'svg').filter((item) => classesOf(item).includes('size-stamp'));
    expect(classesOf(svg)).toContain('opacity-45');
  });

  it.each([27, 42])('%i: “İl sayfasını aç” ilin sayfasına gider', (plate) => {
    const [link] = byTag(provincePage(plate), 'a').filter((item) => textOf(item) === 'İl sayfasını aç');
    expect(link.attrs.href).toBe(`#/il/${plate}`);
  });

  it('eşik burada da geçerlidir', () => {
    const root = provincePage(27, setStampThreshold(SAMPLE_JOURNAL, { places: 10, foods: 5 }));
    expect(texts(root, 'li').slice(0, 2)).toEqual(['Yer6, gereken 10', 'Lezzet6, gereken 5']);
    expect(bars(root)).toEqual(['width:60%', 'width:100%']);
  });
});

describe('il sayfasındaki damga satırı', () => {
  const line = (plate: number, journal: Journal | JournalState = SAMPLE_JOURNAL) =>
    cells(draw(<ProvinceScreen province={provinces[plate - 1]} section="gezilecek" />, journal));

  it.each([
    [6, 'Damgaya 2 yer, 2 lezzet kaldı'],
    [61, 'Damgaya 1 yer kaldı'],
    [53, 'Damgalandı · 14.07.2026'],
    [23, 'Damgalandı'],
    [42, 'Damgaya 5 yer, 3 lezzet kaldı'],
  ])('%i: “%s”, ilin pasaport sayfasına en az 48 piksellik bağlantı', (plate, text) => {
    const [link, ...rest] = line(plate);
    expect(rest).toEqual([]);
    expect(textOf(link)).toBe(text);
    expect(link.attrs.href).toBe(`#/pasaport/${plate}`);
    expect(classesOf(link)).toContain('min-h-touch-min');
  });

  it('yalnızca lezzet kaldıysa yalnızca o yazılır', () => {
    const journal = journalWith(visitsOf(23, 'yer', Array<string>(5).fill('2026-01-02')));
    expect(textOf(line(23, journal)[0])).toBe('Damgaya 3 lezzet kaldı');
  });

  it('defter yüklenirken ve dosyası okunamadıysa çizilmez', () => {
    expect([line(23, LOADING_STATE), line(23, LOAD_FAILED)]).toEqual([[], []]);
  });
});

describe('defter okunamıyorken', () => {
  const SCREENS = [
    ['Pasaport', passport, 'Pasaport', []],
    ['ilin pasaport sayfası', (journal: JournalState) => provincePage(27, journal), 'Gaziantep', ['27 · GÜNEYDOĞU ANADOLU']],
  ] as const;

  it.each(SCREENS)('%s yüklenirken yalnızca başlığını çizer', (_name, screen, title, label) => {
    const root = main(screen(LOADING_STATE));
    expect(texts(root, 'h1')).toEqual([title]);
    expect(texts(root, 'p')).toEqual(label);
    expect([...byTag(root, 'h2'), ...byTag(root, 'li')]).toEqual([]);
    expect(texts(root, 'button').filter(Boolean)).toEqual([]);
  });

  it.each(SCREENS)('%s dosya okunamadıysa başlığı ve bildirimi çizer', (_name, screen, title, label) => {
    const root = main(screen(LOAD_FAILED));
    expect(texts(root, 'h1')).toEqual([title]);
    expect(texts(root, 'p')).toEqual([...label, FAILED_TEXT, '']);
    expect([...byTag(root, 'h2'), ...byTag(root, 'li')]).toEqual([]);
    expect(texts(root, 'button').filter(Boolean)).toEqual([strings.journal.retryLoad]);
  });

  it('öteki bildirimlerde defter okunmuştur; sayfalar olağan çizilir', () => {
    expect(texts(passport(readyState(SAMPLE_JOURNAL, 'migration-blocked')), 'p')).toContain('6/81 DAMGA');
  });
});

describe('uygulamada', () => {
  afterEach(() => void vi.unstubAllGlobals());
  const openAt = (hash: string) => {
    vi.stubGlobal('window', { location: { hash }, history: { state: null }, scrollY: 0 });
    return parseMarkup(renderToStaticMarkup(<App />));
  };

  it('adresler ekranları açar, alt gezinmede Defterim etkindir; geçersiz plaka ana ekrana düşer', () => {
    for (const [hash, title, tab] of [
      ['#/pasaport', 'Pasaport', 'Defterim'],
      ['#/pasaport/27', 'Gaziantep', 'Defterim'],
      ['#/pasaport/82', 'Yakınımda', 'Yakınımda'],
    ]) {
      const root = openAt(hash);
      expect(texts(root, 'h1'), hash).toEqual([title]);
      expect(byTag(root, 'a').filter(({ attrs }) => attrs['aria-current'] === 'page').map(textOf), hash).toEqual([tab]);
    }
  });
});
