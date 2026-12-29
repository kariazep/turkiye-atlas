// Paylaşım kartı ekranı: ilk çizim, adreslerin hâlleri, ekranın girişleri. Sayılar uydurma örnek defterindir; bugün
// 23.12.2026'dır. Görselin çizilmesi ve gönderilmesi cardLifecycle.test.tsx'te.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { atlasByPlate } from '../data/atlas/index.ts';
import { atlasFor } from '../data/atlas/merged';
import { provinces } from '../data/provinces';
import { LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL, SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL, journalWith, recordKeys, visitsOf } from '../lib/journal/sampleJournal.testHelper';
import { MapViewProvider, createMapViewStore } from '../lib/mapViewState';
import type { CardRoute } from '../lib/route';
import { measureText, textsOf } from '../lib/share/card.testHelper';
import { cardContent, type CardRequest } from '../lib/share/cardContent';
import { cardScene } from '../lib/share/cardScene';
import { strings } from '../strings';
import { ancestor, classesOf, descendants, parseMarkup, textOf, type Element } from './a11yRules.testHelper';
import { CardScreen } from './CardScreen';
import { MapScreen } from './MapScreen';
import { TripScreen } from './TripScreen';
import { YearScreen } from './YearScreen';

const { card } = strings;
const now = () => new Date(2026, 11, 23, 12);
const { karadeniz, kapadokya, nemrut } = SAMPLE_TRIP_IDS;
const MAP: CardRoute = { name: 'cardMap' };
const year = (value: number): CardRoute => ({ name: 'cardYear', year: value });
const trip = (id: string): CardRoute => ({ name: 'cardTrip', id });
const UNDATED = journalWith(visitsOf(23, 'yer', [undefined, undefined]));

beforeEach(() => {
  vi.useFakeTimers({ now: now() });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (node: ReactNode, journal: Journal | JournalState): Element =>
  parseMarkup(renderToStaticMarkup(<JournalProvider initialState={'status' in journal ? journal : readyState(journal)}>{node}</JournalProvider>));
const drawCard = (route: CardRoute, journal: Journal | JournalState = SAMPLE_TRIP_JOURNAL) => draw(<CardScreen route={route} today={now} />, journal);

const byTag = (root: Element, tag: string) => descendants(root).filter((item) => item.tag === tag);
const main = (root: Element) => byTag(root, 'main')[0];
const texts = (root: Element, tag: string) => byTag(main(root), tag).map(textOf);
const chips = (root: Element) =>
  byTag(main(root), 'button')
    .filter(({ parent }) => parent?.attrs['aria-label'] === card.kindsLabel)
    .map((chip) => `${textOf(chip)}${chip.attrs['aria-pressed'] === 'true' ? ' *' : ''}`);
// Açılır liste: etiketi, seçili olanı ve seçenekleri.
const picker = (root: Element) => {
  const [select] = byTag(main(root), 'select');
  const options = select ? byTag(select, 'option') : [];
  return select && [texts(root, 'label')[0], textOf(options.find(({ attrs }) => attrs.selected !== undefined) as Element), options.map(textOf)];
};
const buttonNamed = (root: Element, name: string) => byTag(main(root), 'button').find((button) => textOf(button) === name);

describe('ekran', () => {
  it('başlığı etiket görünümünde tek h1 olan “PAYLAŞIM KARTI”dır; alt gezinmede etkin sekme yoktur', () => {
    for (const route of [MAP, year(2026), trip(karadeniz)]) {
      const root = drawCard(route);
      const headings = descendants(main(root)).filter(({ tag }) => /^h[1-6]$/.test(tag));
      expect(headings.map(textOf)).toEqual(['PAYLAŞIM KARTI']);
      expect([headings[0].tag, classesOf(headings[0]).includes('text-label')]).toEqual(['h1', true]);
      expect(byTag(root, 'a').filter(({ attrs }) => attrs['aria-current'] !== undefined)).toEqual([]);
    }
  });

  it('hazırlanırken çerçeve kartın oranındadır, “Paylaş” etkin değildir', () => {
    const root = drawCard(MAP);
    const waiting = byTag(main(root), 'p').find((item) => textOf(item) === 'Kart hazırlanıyor…') as Element;
    expect(classesOf(waiting.parent as Element)).toContain('aspect-4/5');
    expect(byTag(main(root), 'img')).toEqual([]);
    expect(buttonNamed(root, 'Paylaş')?.attrs['aria-disabled']).toBe('true');
    // İçi değişince okunan bölge ekranla birlikte gelir.
    expect(ancestor(waiting, ({ attrs }) => attrs['aria-live'] === 'polite')).not.toBeNull();
  });
});

describe('kart seçimi', () => {
  it('“Yılım” yalnızca tarihli ziyaret, “Gezim” yalnızca ziyareti olan gezi varken vardır', () => {
    const [place] = recordKeys(23, 'yer');
    const planned = { trips: { [nemrut]: SAMPLE_TRIP_JOURNAL.trips?.[nemrut] as NonNullable<Journal['trips']>[string] } };
    const cases: [Journal, string[]][] = [
      [SAMPLE_TRIP_JOURNAL, ['Haritam *', 'Yılım', 'Gezim']],
      [SAMPLE_JOURNAL, ['Haritam *', 'Yılım']],
      [{ ...SAMPLE_JOURNAL, ...planned }, ['Haritam *', 'Yılım']],
      [UNDATED, ['Haritam *']],
      // Tarihsiz ziyaret elle geziye bağlı.
      [journalWith({ [place]: [{ trip: kapadokya }] }, { trips: { [kapadokya]: { name: 'Eskiden' } } }), ['Haritam *', 'Gezim']],
      // Özeti açılmayan yıl.
      [journalWith({ [place]: ['1899-05-01'] }), ['Haritam *']],
      [EMPTY_JOURNAL, ['Haritam *']],
    ];
    for (const [journal, expected] of cases) {
      expect(chips(drawCard(MAP, journal))).toEqual(expected);
    }
  });

  it('yıllar ve geziler yeniden eskiyedir; planlanan gezi listede yoktur', () => {
    expect(picker(drawCard(MAP))).toBeUndefined();
    expect(picker(drawCard(year(2025)))).toEqual(['YIL', '2025', ['2026', '2025']]);
    expect(picker(drawCard(trip(kapadokya)))).toEqual(['GEZİ', 'Kapadokya', ['Karadeniz 2026', 'Kapadokya']]);
    expect(chips(drawCard(year(2025)))).toEqual(['Haritam', 'Yılım *', 'Gezim']);
    expect(chips(drawCard(trip(kapadokya)))).toEqual(['Haritam', 'Yılım', 'Gezim *']);
  });
});

describe('kartın taşıdıkları', () => {
  const NAME = 'Yayla yolu';
  const [place, second] = recordKeys(53, 'yer');
  const journal = journalWith(
    { [place]: [{ date: '2026-07-14', note: 'Gizli not', with: 'Zeynep' }], [second]: [{ date: '2026-07-15' }] },
    { trips: { [karadeniz]: { name: NAME, start: '2026-07-12', end: '2026-07-16', note: 'Gezi notu' } } },
  );
  const written = (request: CardRequest) => {
    const content = cardContent(request, journal, atlasFor(journal), atlasByPlate);
    return content ? textsOf(cardScene(content, measureText)).join('\n') : '';
  };
  const names = atlasByPlate[53].places.map(({ name }) => name);

  it('görselin altındaki cümle o kartın içeriğiyle doğrudur', () => {
    const cases: [CardRoute, CardRequest, string][] = [
      [MAP, { kind: 'map' }, 'Kartta yer adı, not, tarih ve konum yok. Gördüğün görsel gider.'],
      [year(2026), { kind: 'year', year: 2026 }, 'Kartta yıl dışında tarih yok; yer adı, not ve konum da yok. Gördüğün görsel gider.'],
      [trip(karadeniz), { kind: 'trip', id: karadeniz }, 'Kartta gezinin adı, illeri ve gün sayısı var; yer adı, not, tarih ve konum yok. Gördüğün görsel gider.'],
    ];
    for (const [route, request, sentence] of cases) {
      expect(texts(drawCard(route, journal), 'p')).toContain(sentence);
      const text = written(request);
      expect(text).not.toBe('');
      expect(names.filter((name) => text.includes(name)), request.kind).toEqual([]);
      expect(text).not.toMatch(/not|Zeynep|Temmuz|TEMMUZ|\d{2}\.\d{2}|\d{4}-\d{2}/);
      expect(/\d{4}/.test(text), request.kind).toBe(request.kind === 'year');
      expect(text.includes(NAME)).toBe(request.kind === 'trip');
      expect(text.includes(provinces[52].name)).toBe(request.kind === 'trip');
      expect(text.includes('2\ngün')).toBe(request.kind === 'trip');
    }
  });
});

describe('adresin hâlleri', () => {
  const EMPTY_THIS_YEAR = 'Bu yıl henüz kaydın yok.';
  const EMPTY_YEAR = 'Bu yılda kaydın yok.';

  it.each<[string, CardRoute, Journal, string, string[], unknown]>([
    ['boş defter', MAP, EMPTY_JOURNAL, 'Paylaşılacak kaydın yok.', ['Haritam *'], undefined],
    ['içinde bulunulan yıl', year(2026), EMPTY_JOURNAL, EMPTY_THIS_YEAR, ['Haritam'], undefined],
    ['geçmiş yıl', year(1999), SAMPLE_JOURNAL, EMPTY_YEAR, ['Haritam', 'Yılım *'], ['YIL', '1999', ['2026', '2025', '1999']]],
    ['gelecek yıl', year(2030), SAMPLE_JOURNAL, EMPTY_YEAR, ['Haritam', 'Yılım *'], ['YIL', '2030', ['2030', '2026', '2025']]],
    ['yalnızca tarihsiz ziyaretler', year(2026), UNDATED, EMPTY_THIS_YEAR, ['Haritam'], undefined],
    ['kayıtsız gezi', trip(nemrut), SAMPLE_TRIP_JOURNAL, 'Bu gezide henüz kaydın yok.', ['Haritam', 'Yılım', 'Gezim *'], ['GEZİ', 'Nemrut hafta sonu', ['Nemrut hafta sonu', 'Karadeniz 2026', 'Kapadokya']]],
    ['ziyaretli gezisi olmayan defterde kayıtsız gezi', trip(nemrut), { ...EMPTY_JOURNAL, trips: SAMPLE_TRIP_JOURNAL.trips }, 'Bu gezide henüz kaydın yok.', ['Haritam'], undefined],
    ['bilinmeyen gezi', trip('gyoktur00'), SAMPLE_TRIP_JOURNAL, 'Bu gezi bulunamadı.', ['Haritam', 'Yılım', 'Gezim *'], undefined],
    ['nesnenin kendi adı olan kimlik', trip('constructor'), SAMPLE_TRIP_JOURNAL, 'Bu gezi bulunamadı.', ['Haritam', 'Yılım', 'Gezim *'], undefined],
  ])('%s: cümle ve öteki kartların çipleri vardır; önizleme ve “Paylaş” yoktur', (_state, route, journal, sentence, expectedChips, expectedPicker) => {
    const root = drawCard(route, journal);
    expect(texts(root, 'p')).toEqual([sentence]);
    expect(chips(root)).toEqual(expectedChips);
    expect(picker(root)).toEqual(expectedPicker);
    expect(buttonNamed(root, 'Paylaş')).toBeUndefined();
  });

  it('defter yüklenirken yalnızca başlık, okunamadıysa başlık ve bildirim vardır', () => {
    for (const route of [MAP, year(2026), trip(karadeniz)]) {
      const loading = drawCard(route, LOADING_STATE);
      const failed = drawCard(route, readyState(EMPTY_JOURNAL, 'load-failed'));
      expect(texts(loading, 'p')).toEqual([]);
      expect(texts(failed, 'p')).toEqual([strings.journal.notices['load-failed'], '']);
      expect(byTag(main(failed), 'button').map((button) => textOf(button) || button.attrs['aria-label'])).toEqual([strings.nav.back, strings.journal.retryLoad]);
      for (const root of [loading, failed]) {
        expect([texts(root, 'h1'), chips(root), buttonNamed(root, 'Paylaş')]).toEqual([['PAYLAŞIM KARTI'], [], undefined]);
      }
    }
  });

  it('önceki kopyadan ya da boş açılan defterde ve kaydetme kapalıyken bildirim durur, kart paylaşılabilir', () => {
    for (const notice of ['from-previous', 'from-new', 'corrupt-set-aside', 'migration-blocked'] as const) {
      const root = drawCard(MAP, readyState(SAMPLE_JOURNAL, notice));
      expect(texts(root, 'p')[0], notice).toBe(strings.journal.notices[notice]);
      expect(buttonNamed(root, 'Paylaş'), notice).toBeDefined();
    }
  });
});

describe('girişler', () => {
  const links = (root: Element, name: string) => byTag(main(root), 'a').filter((link) => textOf(link) === name).map(({ attrs }) => attrs.href);
  const drawMap = (journal: Journal | JournalState, selected: number | null = null) => {
    const store = createMapViewStore();
    store.setMapProvince(selected);
    return draw(
      <MapViewProvider store={store}>
        <MapScreen />
      </MapViewProvider>,
      journal,
    );
  };
  const drawTrip = (id: string, journal: Journal | JournalState = SAMPLE_TRIP_JOURNAL) => draw(<TripScreen id={id} />, journal);
  const drawYear = (value: number, journal: Journal | JournalState = SAMPLE_JOURNAL) => draw(<YearScreen year={value} today={now} />, journal);
  const UNREAD = [LOADING_STATE, readyState(SAMPLE_TRIP_JOURNAL, 'load-failed')];

  it('Harita: en az bir boyalı il varken ve il seçili değilken, haritanın hemen altındadır', () => {
    const root = drawMap(SAMPLE_JOURNAL);
    expect(links(root, 'Haritamı paylaş')).toEqual(['#/paylas/haritam']);
    const order = descendants(main(root));
    const link = byTag(main(root), 'a').find((item) => textOf(item) === 'Haritamı paylaş') as Element;
    const drawing = byTag(main(root), 'svg').find(({ attrs }) => attrs.role === 'group') as Element;
    expect(order.indexOf(link)).toBeGreaterThan(order.indexOf(drawing));
    expect(order.indexOf(link)).toBeLessThan(order.indexOf(byTag(main(root), 'ul')[0]));
    // Yalnızca tarihsiz ziyaret ili boyar; kaydetme kapalıyken defter okunur.
    expect(links(drawMap(UNDATED), 'Haritamı paylaş')).toHaveLength(1);
    expect(links(drawMap(readyState(SAMPLE_JOURNAL, 'migration-blocked')), 'Haritamı paylaş')).toHaveLength(1);
    const wished = { ...EMPTY_JOURNAL, entries: { [recordKeys(23, 'yer')[0]]: { wish: '2026-10-07' } } };
    for (const none of [drawMap(EMPTY_JOURNAL), drawMap(wished), drawMap(SAMPLE_JOURNAL, 23), ...UNREAD.map((state) => drawMap(state))]) {
      expect(links(none, 'Haritamı paylaş')).toEqual([]);
    }
  });

  it('yıl özetinde o yılın, gezi sayfasında gezinin kartı “PAYLAŞ” bölümünün ilk düğmesidir', () => {
    for (const [root, href] of [
      [drawYear(2025), '#/paylas/yil/2025'],
      [drawTrip(kapadokya), `#/paylas/gezi/${kapadokya}`],
      [drawTrip(kapadokya, readyState(SAMPLE_TRIP_JOURNAL, 'migration-blocked')), `#/paylas/gezi/${kapadokya}`],
    ] as const) {
      const section = byTag(main(root), 'section').at(-1) as Element;
      expect(byTag(section, 'h2').map(textOf)).toEqual(['PAYLAŞ']);
      const [first] = byTag(section, 'a');
      expect([first.attrs.href, textOf(first)]).toEqual([href, 'Kartını paylaş']);
    }
  });

  it('kaydı olmayan yılda ve gezide, defter yüklenirken ve okunamadıysa giriş yoktur', () => {
    const roots = [
      drawYear(1999),
      drawTrip(nemrut),
      drawTrip('gyoktur00'),
      ...UNREAD.flatMap((state) => [drawYear(2026, state), drawTrip(karadeniz, state)]),
    ];
    for (const root of roots) {
      expect(links(root, 'Kartını paylaş')).toEqual([]);
      expect(texts(root, 'h2')).not.toContain('PAYLAŞ');
    }
  });
});

describe('açılış parçası', () => {
  // Kaynakların durağan içe aktarmaları; yalnızca türler ve import() sayılmaz.
  const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true });
  const resolve = (from: string, specifier: string) => {
    const parts = from.split('/').slice(0, -1);
    for (const part of specifier.split('/')) {
      if (part === '..') {
        parts.pop();
      } else if (part !== '.') {
        parts.push(part);
      }
    }
    const path = parts.join('/');
    return [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`].find((name) => Object.hasOwn(sources, name));
  };
  const importsOf = (path: string) =>
    [...sources[path].matchAll(/^(?:import|export)\s(?!type\b)(?:[^'";]*?\sfrom\s)?['"](\.[^'"]+)['"]/gm)].flatMap(([, specifier]) => resolve(path, specifier) ?? []);

  it('kart ekranının ve çizimin kodu açılışta yüklenmez; giriş düğmeleri de onu getirmez', () => {
    const loaded = new Set<string>();
    const visit = (path: string) => {
      if (!loaded.has(path)) {
        loaded.add(path);
        importsOf(path).forEach(visit);
      }
    };
    visit('/src/main.tsx');
    // Dolaşmanın kendisi çalışıyor.
    for (const path of ['/src/screens/MapScreen.tsx', '/src/screens/YearScreen.tsx', '/src/screens/trips/TripBody.tsx', '/src/screens/card/CardTitle.tsx']) {
      expect(loaded, path).toContain(path);
    }
    expect(importsOf('/src/screens/CardScreen.tsx')).toEqual(expect.arrayContaining(['/src/lib/share/cardContent.ts', '/src/lib/share/cardPainter.ts']));
    const lazy = ['/src/screens/CardScreen.tsx', '/src/screens/card/SharePanel.tsx', '/src/screens/card/useCardImage.ts'];
    expect([...loaded].filter((path) => lazy.includes(path) || path.startsWith('/src/lib/share/card'))).toEqual([]);
  });

  it('uygulamada ilk çizimde yalnızca başlığı vardır', () => {
    for (const hash of ['#/paylas/haritam', '#/paylas/yil/2026', `#/paylas/gezi/${karadeniz}`]) {
      vi.stubGlobal('window', { location: { hash }, history: { state: null }, scrollY: 0 });
      const root = parseMarkup(renderToStaticMarkup(<App />));
      expect([texts(root, 'h1'), texts(root, 'p')], hash).toEqual([['PAYLAŞIM KARTI'], []]);
    }
  });
});
