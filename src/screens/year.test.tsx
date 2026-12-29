// Yıl özeti: ilk çizim. Sayılar uydurma örnek defterindir (sampleJournal.testHelper.ts); bugün 23.12.2026'dır.
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, type Journal, type YearGoal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL, SAMPLE_NAMES, journalWith, recordKeys, visitsOf } from '../lib/journal/sampleJournal.testHelper';
import { strings } from '../strings';
import { classesOf, descendants, parseMarkup, textOf, type Element } from './a11yRules.testHelper';
import { YearScreen } from './YearScreen';

const LOAD_FAILED = readyState(EMPTY_JOURNAL, 'load-failed');
const SAMPLE_PROVINCES_2026 = [6, 8, 23, 27, 38, 44, 50, 53, 58, 61];
const SECTIONS_2026 = ['BU YILIN DAMGALARI', 'YILIN İLK KAYDI', 'YILIN SON KAYDI', 'AYLAR', 'PAYLAŞ'];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function draw(year: number, journal: Journal | JournalState = SAMPLE_JOURNAL, today?: Date): Element {
  return parseMarkup(
    renderToStaticMarkup(
      <JournalProvider initialState={'status' in journal ? journal : readyState(journal)}>
        <YearScreen year={year} today={today && (() => today)} />
      </JournalProvider>,
    ),
  );
}

const byTag = (root: Element, tag: string) => descendants(root).filter((item) => item.tag === tag);
const texts = (root: Element, tag: string) => byTag(root, tag).map(textOf);
const main = (root: Element) => byTag(root, 'main')[0];
const headings = (root: Element) => texts(root, 'h2');
const label = (root: Element) => texts(main(root), 'p')[0];
const section = (root: Element, heading: string) =>
  byTag(root, 'section').find((item) => texts(item, 'h2')[0] === heading) as Element;
// Listenin satırları; satırdaki yazılar ayrı ayrı.
const lines = (row: Element): string[] =>
  descendants(row).flatMap((item) => item.children.filter((child): child is string => typeof child === 'string'));
const rows = (root: Element, heading: string) => byTag(section(root, heading), 'li').map(lines);
const chips = (root: Element) => byTag(byTag(main(root), 'div').find(({ attrs }) => attrs['aria-label'] === 'Yıl') as Element, 'button');
const counters = (root: Element) => byTag(root, 'dl').flatMap((list) => byTag(list, 'div').map((item) => [textOf(byTag(item, 'dt')[0]), textOf(byTag(item, 'dd')[0])]));
const map = (root: Element) => byTag(main(root), 'svg').find(({ attrs }) => attrs.role === 'img' && attrs['aria-label']?.includes('haritası'));
const painted = (root: Element) =>
  descendants(map(root) as Element).filter((path) => classesOf(path).includes('fill-accent')).map(({ attrs }) => Number(attrs['data-plate']));
const goalButtons = (root: Element) => byTag(main(root), 'button').filter(({ attrs }) => attrs['aria-haspopup'] === 'dialog' && attrs['aria-label'] === undefined).map(textOf);
const withGoal = (year: number, goal: YearGoal, journal: Journal = SAMPLE_JOURNAL): Journal => ({ ...journal, goals: { [year]: goal } });

describe('yıl özeti, bu yıl', () => {
  it('üst etiket bugüne kadardır; başlık yıldır, sayılar ve cümle yılındır', () => {
    const root = draw(2026);
    expect(label(root)).toBe('1 OCAK – 23 ARALIK');
    expect(texts(root, 'h1')).toEqual(['2026']);
    expect(counters(root)).toEqual([['Yer', '37'], ['Lezzet', '25'], ['Mekân', '2'], ['Gezi günü', '11']]);
    expect(texts(root, 'p')).toContain('Bu yıl 10 ile gittin; sekizine ilk kez.');
    expect(headings(root)).toEqual(SECTIONS_2026);
  });

  it('haritada 81 il vardır, yalnızca yılın illeri boyalıdır; tek resim olarak okunur, içinde dokunulan bir şey yoktur', () => {
    const root = draw(2026);
    const drawing = map(root) as Element;
    expect(drawing.attrs['aria-label']).toBe('2026 haritası: 10 il');
    expect(byTag(drawing, 'path')).toHaveLength(81);
    expect(painted(root)).toEqual(SAMPLE_PROVINCES_2026);
    const fills = byTag(drawing, 'path').flatMap((path) => classesOf(path).filter((name) => name.startsWith('fill-')));
    expect(fills.filter((name) => name !== 'fill-accent')).toEqual(Array(71).fill('fill-paper-alt'));
    for (const item of descendants(drawing)) {
      expect(item.tag).toBe('path');
      expect(Object.keys(item.attrs).filter((name) => /^(aria-|href|tabindex|role)/.test(name))).toEqual([]);
    }
  });

  it('damgalar tarih sırasıyladır ve ilin pasaport sayfasını açar', () => {
    const links = byTag(section(draw(2026), 'BU YILIN DAMGALARI'), 'a');
    expect(links.map((link) => [link.attrs.href, ...texts(link, 'span')])).toEqual([
      ['#/pasaport/38', 'Kayseri', '23.04.2026'],
      ['#/pasaport/50', 'Nevşehir', '24.04.2026'],
      ['#/pasaport/53', 'Rize', '14.07.2026'],
      ['#/pasaport/27', 'Gaziantep', '14.11.2026'],
    ]);
  });

  it('yılın ilk ve son kaydı: ad, il, tarih ve durum dairesi', () => {
    const root = draw(2026);
    expect(rows(root, 'YILIN İLK KAYDI')).toEqual([[SAMPLE_NAMES.firstOf2026, 'Sivas · 22.04.2026']]);
    expect(rows(root, 'YILIN SON KAYDI')).toEqual([[SAMPLE_NAMES.lastOf2026, 'Gaziantep · 15.11.2026']]);
    expect(byTag(section(root, 'YILIN İLK KAYDI'), 'button')).toHaveLength(1);
  });

  it('aylar: yalnızca kaydı olanlar, ocaktan aralığa; en kalabalık ayın çubuğu doludur', () => {
    const root = draw(2026);
    expect(rows(root, 'AYLAR')).toEqual([
      ['Nisan', '26 kayıt'],
      ['Temmuz', '18 kayıt'],
      ['Ağustos', '4 kayıt'],
      ['Eylül', '3 kayıt'],
      ['Kasım', '13 kayıt'],
    ]);
    const widths = descendants(section(root, 'AYLAR')).flatMap(({ attrs }) => attrs.style ?? []);
    expect(widths[0]).toBe('width:100%');
    expect(widths[4]).toBe('width:50%');
  });

  it('1 Ocak’ta üst etiket yalnızca o gündür; 31 Aralık’ta geçmiş yılınki gibidir', () => {
    expect(label(draw(2026, SAMPLE_JOURNAL, new Date(2026, 0, 1)))).toBe('1 OCAK');
    expect(label(draw(2026, SAMPLE_JOURNAL, new Date(2026, 11, 31)))).toBe('1 OCAK – 31 ARALIK');
  });

  it('yıl değişince “bu yıl” sonraki çizimde değişir', () => {
    const before = draw(2026, SAMPLE_JOURNAL, new Date(2026, 11, 31, 23, 59));
    const after = draw(2026, SAMPLE_JOURNAL, new Date(2027, 0, 1, 0, 0));
    expect([goalButtons(before), goalButtons(after)]).toEqual([['Hedef koy'], []]);
    expect(headings(after)[0]).toBe("2026'NIN DAMGALARI");
    expect(label(draw(2027, SAMPLE_JOURNAL, new Date(2027, 0, 1, 0, 0)))).toBe('1 OCAK');
  });
});

describe('yıl özeti, geçmiş yıl', () => {
  it('bütün yılı kapsar; cümle ve damga başlığı yıl adlıdır', () => {
    const root = draw(2025);
    expect(label(root)).toBe('1 OCAK – 31 ARALIK');
    expect(texts(root, 'p')).toContain("2025'te 6 ile gittin; beşine ilk kez.");
    expect(headings(root)[0]).toBe("2025'İN DAMGALARI");
    expect(byTag(section(root, "2025'İN DAMGALARI"), 'a').map(({ attrs }) => attrs.href)).toEqual(['#/pasaport/21']);
    expect(goalButtons(root)).toEqual([]);
  });

  it('konmuş hedefin sonucu görünür, düğmesi yoktur; konmamışsa bölüm yoktur', () => {
    const root = draw(2025, withGoal(2025, { provinces: 10, places: 20 }));
    expect(rows(root, 'HEDEFİN')).toEqual([
      ['Yeni il', '5/10'],
      ['Yeni yer', '20/20', 'Hedef tamam'],
    ]);
    expect(goalButtons(root)).toEqual([]);
    expect(headings(draw(2025))).not.toContain('HEDEFİN');
  });
});

describe('gittiğin illerin cümlesi', () => {
  const sentence = strings.yearSummary.provinces;

  it('bir bölümü yeni, hepsi yeni, hiçbiri yeni değil ve tek il', () => {
    expect(sentence(2026, true, 10, 8)).toBe('Bu yıl 10 ile gittin; sekizine ilk kez.');
    expect(sentence(2026, true, 3, 3)).toBe('Bu yıl 3 ile gittin; hepsine ilk kez.');
    expect(sentence(2026, true, 3, 0)).toBe('Bu yıl 3 ile gittin.');
    expect(sentence(2026, true, 1, 1)).toBe('Bu yıl 1 ile gittin, ilk kez.');
    expect(sentence(2026, true, 1, 0)).toBe('Bu yıl 1 ile gittin.');
    expect(sentence(2026, false, 81, 1)).toBe("2026'da 81 ile gittin; birine ilk kez.");
  });

  it('tek ilin yeni olup olmadığı defterden gelir', () => {
    const [, place] = recordKeys(23, 'yer');
    const first = visitsOf(23, 'yer', ['2026-05-01']);
    expect(texts(draw(2026, journalWith(first)), 'p')).toContain('Bu yıl 1 ile gittin, ilk kez.');
    expect(texts(draw(2026, journalWith({ ...first, [place]: ['2024-05-01'] })), 'p')).toContain('Bu yıl 1 ile gittin.');
    // Tarihi bilinmeyen ziyaret varsa il yeni sayılmaz.
    expect(texts(draw(2026, journalWith({ ...first, [place]: [undefined] })), 'p')).toContain('Bu yıl 1 ile gittin.');
  });
});

describe('yıl çipleri', () => {
  it('yeniden eskiye yazılır, açık olan yıl seçilidir; adresteki kayıtsız yıl da vardır', () => {
    const shown = (year: number) => chips(draw(year)).map((chip) => [textOf(chip), chip.attrs['aria-pressed']]);
    expect(shown(2026)).toEqual([['2027', 'false'], ['2026', 'true'], ['2025', 'false']]);
    expect(shown(1999)).toEqual([['2027', 'false'], ['2026', 'false'], ['2025', 'false'], ['1999', 'true']]);
  });
});

describe('hedef bölümü', () => {
  it('hedef yokken yalnızca “Hedef koy” vardır', () => {
    const root = draw(2026);
    expect(goalButtons(root)).toEqual(['Hedef koy']);
    expect(headings(root)).toEqual(SECTIONS_2026);
  });

  it('süren hedef: sayısı, çubuğu ve “Hedefi değiştir”', () => {
    const root = draw(2026, withGoal(2026, { provinces: 10 }));
    expect(rows(root, 'HEDEFİN')).toEqual([['Yeni il', '8/10']]);
    expect(descendants(section(root, 'HEDEFİN')).flatMap(({ attrs }) => attrs.style ?? [])).toEqual(['width:80%']);
    expect(goalButtons(root)).toEqual(['Hedefi değiştir']);
    expect(headings(root)).toEqual(['HEDEFİN', ...SECTIONS_2026]);
  });

  it('ulaşılan ve aşılan hedefte “Hedef tamam” yazar, çubuk doludur', () => {
    for (const [goal, progress] of [[8, '8/8'], [5, '8/5']] as const) {
      const root = draw(2026, withGoal(2026, { provinces: goal }));
      expect(rows(root, 'HEDEFİN')).toEqual([['Yeni il', progress, 'Hedef tamam']]);
      expect(descendants(section(root, 'HEDEFİN')).flatMap(({ attrs }) => attrs.style ?? [])).toEqual(['width:100%']);
    }
  });

  it('üç hedef il, yer, lezzet sırasıyladır', () => {
    expect(rows(draw(2026, withGoal(2026, { foods: 30, places: 50, provinces: 10 })), 'HEDEFİN')).toEqual([
      ['Yeni il', '8/10'],
      ['Yeni yer', '37/50'],
      ['Yeni lezzet', '25/30'],
    ]);
  });
});

describe('gelecek yıl', () => {
  it('yalnızca hedef bölümü çizilir', () => {
    const root = draw(2027);
    expect(label(root)).toBe('HENÜZ BAŞLAMADI');
    expect(texts(main(root), 'p')).toEqual(['HENÜZ BAŞLAMADI']);
    expect([headings(root), goalButtons(root), map(root), counters(root)]).toEqual([[], ['Hedef koy'], undefined, []]);
    expect(rows(draw(2027, withGoal(2027, { places: 30 })), 'HEDEFİN')).toEqual([['Yeni yer', '0/30']]);
  });

  it('o yıla tarihli ziyaret varsa sayfa olağandır, yazılar yıl adlıdır', () => {
    const journal = journalWith({
      ...visitsOf(23, 'yer', Array<string>(5).fill('2027-01-02')),
      ...visitsOf(23, 'lezzet', Array<string>(3).fill('2027-01-02')),
    });
    const root = draw(2027, journal);
    expect(label(root)).toBe('HENÜZ BAŞLAMADI');
    expect(texts(root, 'p')).toContain("2027'de 1 ile gittin, ilk kez.");
    expect(headings(root)).toEqual(["2027'NİN DAMGALARI", 'YILIN İLK KAYDI', 'YILIN SON KAYDI', 'AYLAR', 'PAYLAŞ']);
    expect(goalButtons(root)).toEqual(['Hedef koy']);
  });
});

describe('kaydı olmayan yıl ve okunamayan defter', () => {
  const EMPTY = 'Bu yıl henüz kaydın yok.';
  const EMPTY_PAST = 'Bu yılda kaydın yok.';

  it('bu yıl ve geçmiş yıl kısa metin yazar; harita, sayaç ve bölüm çizilmez', () => {
    const wishAndUndated: Journal = { ...EMPTY_JOURNAL, entries: { [recordKeys(23, 'yer')[0]]: { visits: [{}] }, [recordKeys(23, 'yer')[1]]: { wish: '2026-01-01' } } };
    for (const journal of [EMPTY_JOURNAL, wishAndUndated]) {
      const root = draw(2026, journal);
      expect(texts(main(root), 'p')).toEqual(['1 OCAK – 23 ARALIK', EMPTY]);
      expect([headings(root), goalButtons(root), map(root), counters(root)]).toEqual([[], ['Hedef koy'], undefined, []]);
    }
    const past = draw(1999);
    expect(texts(main(past), 'p')).toEqual(['1 OCAK – 31 ARALIK', EMPTY_PAST]);
    expect([headings(past), goalButtons(past), map(past)]).toEqual([[], [], undefined]);
  });

  it('kaydı olmayan yılda da konmuş hedef görünür', () => {
    const root = draw(2026, withGoal(2026, { provinces: 3 }, EMPTY_JOURNAL));
    expect(rows(root, 'HEDEFİN')).toEqual([['Yeni il', '0/3']]);
    expect(texts(root, 'p')).toContain(EMPTY);
  });

  it('dosya okunamadıysa yalnızca başlık ve bildirim; yüklenirken yalnızca başlık vardır', () => {
    const failed = draw(2026, LOAD_FAILED);
    expect(texts(failed, 'h1')).toEqual(['2026']);
    expect(texts(main(failed), 'p')).toEqual(['1 OCAK – 23 ARALIK', strings.journal.notices['load-failed'], '']);
    // Yalnız simgeli geri düğmesi adıyla sayılır; değiştiren düğme yoktur.
    expect(byTag(main(failed), 'button').map((button) => textOf(button) || button.attrs['aria-label'])).toEqual([strings.nav.back, strings.journal.retryLoad]);
    const loading = draw(2026, LOADING_STATE);
    expect(texts(main(loading), 'p')).toEqual(['1 OCAK – 23 ARALIK']);
    for (const root of [failed, loading]) {
      expect([headings(root), goalButtons(root), map(root), byTag(main(root), 'ul')]).toEqual([[], [], undefined, []]);
      expect(texts(main(root), 'button').filter((text) => /\d{4}/.test(text))).toEqual([]);
    }
  });
});

describe('“PAYLAŞ”', () => {
  const links = (root: Element) => byTag(section(root, 'PAYLAŞ'), 'a').map((link) => [link.attrs.href, textOf(link)]);

  it('sayfanın sonundadır; o yılın kartını, harita noktalarını ve kitabını açar', () => {
    for (const year of [2026, 2025]) {
      const root = draw(year);
      expect(links(root)).toEqual([
        [`#/paylas/yil/${year}`, 'Kartını paylaş'],
        [`#/aktar/yil-${year}`, 'Noktaları paylaş'],
        [`#/kitap/yil/${year}`, 'Kitabını hazırla'],
      ]);
      expect(headings(root).at(-1)).toBe('PAYLAŞ');
    }
  });

  it('o yılın kaydı yokken ve defter okunamadıysa yoktur; kaydetme kapalıyken vardır', () => {
    for (const root of [draw(2027), draw(1999), draw(2026, EMPTY_JOURNAL), draw(2026, LOAD_FAILED), draw(2026, LOADING_STATE)]) {
      expect(headings(root)).not.toContain('PAYLAŞ');
    }
    expect(links(draw(2026, readyState(SAMPLE_JOURNAL, 'migration-blocked')))).toHaveLength(3);
  });
});

describe('çizilmeyen bölümler', () => {
  it('tek kayıtta son kayıt; damga ve yüksek puan yoksa onların bölümleri çizilmez', () => {
    const [key] = recordKeys(23, 'yer');
    expect(headings(draw(2026, journalWith({ [key]: [{ date: '2026-05-01', rating: 3 }] })))).toEqual(['YILIN İLK KAYDI', 'AYLAR', 'PAYLAŞ']);
  });

  it('yüksek puanlar puanla başlar, puana göre sıralıdır', () => {
    const [first, second] = recordKeys(23, 'yer');
    const root = draw(2026, journalWith({ [first]: [{ date: '2026-05-01', rating: 4 }], [second]: [{ date: '2026-04-01', rating: 5 }] }));
    expect(headings(root)).toEqual(['YILIN İLK KAYDI', 'YILIN SON KAYDI', 'EN YÜKSEK PUANLARIN', 'AYLAR', 'PAYLAŞ']);
    expect(rows(root, 'EN YÜKSEK PUANLARIN').map(([, meta]) => meta)).toEqual(['5/5 · Elazığ · 01.04.2026', '4/5 · Elazığ · 01.05.2026']);
  });
});

describe('dil', () => {
  it('özet ve hedef metinlerinde baskı kuran söz, bölümlerde uyarı yoktur', () => {
    const render = (value: unknown): string =>
      typeof value === 'function' ? String(value) : typeof value === 'object' && value !== null ? Object.values(value).map(render).join('\n') : String(value);
    const written = [strings.yearSummary, strings.goal].map(render).join('\n');
    expect(written).toContain('Hedef tamam');
    const screens = [draw(2026, withGoal(2026, { provinces: 81, places: 500 })), draw(2025, withGoal(2025, { provinces: 81 }))];
    for (const text of [written, ...screens.map((root) => textOf(main(root)))]) {
      expect(text.toLocaleLowerCase('tr')).not.toMatch(/geride|geri kal|kaçır|\bseri\b|yetiş|başarısız|hatırlat|son gün|kaldı/);
    }
    for (const root of screens) {
      expect(descendants(main(root)).filter(({ attrs }) => attrs.role === 'alert')).toEqual([]);
    }
  });
});

describe('uygulamada', () => {
  it('#/ozet/2026 yıl özetini açar, alt gezinmede Defterim etkindir', () => {
    vi.stubGlobal('window', { location: { hash: '#/ozet/2026' }, history: { state: null }, scrollY: 0 });
    const root = parseMarkup(renderToStaticMarkup(<App />));
    expect(texts(root, 'h1')).toEqual(['2026']);
    expect(byTag(root, 'a').filter(({ attrs }) => attrs['aria-current'] === 'page').map(textOf)).toEqual(['Defterim']);
  });
});
