// Dışa aktarma ekranı: bölümleri, anahtarları, paylaşılan dosyanın içeriği ve öteki ekranlardaki girişleri. Paylaşma menüsü
// ve önbellek sahtedir; dosyaların biçimi table.test.ts ile gpx.test.ts'te denenir. Bugün 23.12.2026'dır.
import { act, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { all, choose, manageApps, openApp, tap, target } from './app.testHelper';
import { FakeNode, enterAddress, mount, page } from './dom.testHelper';
import { App } from '../App';
import { lazyScreen } from '../components/lazyScreen';
import { atlasFor } from '../data/atlas/merged';
import { gpxText } from '../lib/export/gpx';
import { pointSets, selectPoints } from '../lib/export/pointSets';
import { journalTable, tableWorkbook } from '../lib/export/table';
import { readWorkbook } from '../lib/export/xlsx.testHelper';
import { LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, serializeJournal, type Journal, type OwnPlace, type Visit } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL, SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL, journalWith, recordKeys } from '../lib/journal/sampleJournal.testHelper';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { IDLE_STATE } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { EMPTY_PREFS, type Prefs } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import type { FileContent } from '../lib/share/shareFile';
import type { ShareRequest } from '../lib/share/shareMenu';
import { strings } from '../strings';
import { descendants, parseMarkup, textOf, type Element } from './a11yRules.testHelper';
import { ExportScreen } from './ExportScreen';

vi.mock('../data/districts', () => ({ loadDistricts: () => Promise.resolve(null), peekDistricts: () => null }));

// Uygulamanın bütünü (App) örnek defterle açılır.
vi.mock('../lib/journal/capacitorStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/journal/capacitorStorage')>()),
  createPlatformJournalStorage: () => createJournalStorage(createMemoryAdapter({ [CURRENT_FILE]: serializeJournal(SAMPLE_JOURNAL) })),
}));

const phone = vi.hoisted(() => ({
  written: [] as { path: string; content: FileContent }[],
  requests: [] as ShareRequest[],
  menu: null as unknown as () => Promise<unknown>,
}));
vi.mock('../lib/share/shareFile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/share/shareFile')>()),
  platformShareDeps: () => ({
    native: true,
    now: () => 1,
    loadShare: async () => ({
      share: (request: ShareRequest) => {
        phone.requests.push(request);
        return phone.menu();
      },
    }),
    loadCacheFiles: async () => ({
      list: async () => [],
      write: async (path: string, content: FileContent) => {
        phone.written.push({ path, content });
        return `file:///cache/${path}`;
      },
      removeFolder: async () => {},
      removeFile: async () => {},
    }),
    download: () => {},
  }),
}));

manageApps();
beforeEach(() => {
  phone.written = [];
  phone.requests = [];
  phone.menu = async () => ({});
});

const { share: shareText, journal: journalText } = strings;
const TABLE = 'TABLO (EXCEL)';
const POINTS = 'HARİTA NOKTALARI (GPX)';
const NOTHING = 'Paylaşılacak kaydın yok.';
const WARNING = "Evin gibi bir yerin noktası da gider. Google Haritalar'dan yapıştırdığın noktalar varsa açma.";
const DONE = 'Dosya, seçtiğin uygulamaya verildi.';

// Her kişisel alan başka hiçbir yerde geçmeyen bir işaretle yazılıdır; noktalar uydurmadır.
const [KALE, CAMI] = recordKeys(23, 'yer');
const [FOOD] = recordKeys(23, 'lezzet');
const [OWN, OWN_VENUE] = ['yer:kmja3kb12', 'mekan:kmja3kb13'];
const [TRIP, LIST] = ['gmja3k2x1', 'lmja3k9z0'];
const OWN_PLACES: Readonly<Record<string, OwnPlace>> = {
  [OWN]: { name: 'ZZBAG', province: 7, district: 'ZZILCE', lat: 36.98761, lon: 30.12349, note: 'ZZKENDINOT' },
  [OWN_VENUE]: { name: 'ZZFIRIN', province: 7, lat: 36.55557, lon: 31.77773 },
};
const journal: Journal = {
  ...EMPTY_JOURNAL,
  trips: { [TRIP]: { name: 'Karadeniz 2026', start: '2026-07-10', end: '2026-07-19', note: 'ZZGEZINOTU', route: { stops: [KALE, OWN, CAMI] } } },
  lists: { [LIST]: { name: 'Çocuklarla', color: 'teal', items: [OWN, KALE, FOOD] } },
  own: OWN_PLACES,
  entries: {
    [KALE]: { again: true, visits: [{ date: '2026-07-12', rating: 5, with: 'ZZKIMINLE', note: 'ZZNOT' }, { date: '2025-05-03', note: 'ZZIKINCI' }] },
    [FOOD]: { visits: [{ date: '2026-07-12', with: 'ZZKIMINLE', where: { text: 'ZZNEREDE' } }] },
    [OWN]: { visits: [{ date: '2026-07-13' }] },
    [OWN_VENUE]: { visits: [{}] },
    [CAMI]: { wish: '2026-10-07' },
  },
};
const itinerary = { stops: [CAMI, OWN] };
// Bellekte telefonun konumu varken.
const located = (app: ReactNode) => (
  <LocationProvider initialState={{ ...IDLE_STATE, status: 'ready', position: { lat: 41.23456, lon: 35.65432, accuracy: 12, at: 1 } }}>{app}</LocationProvider>
);

const section = (label: string) => {
  const found = all('section').find((node) => node.querySelector('h2')?.textContent === label);
  if (!found) {
    throw new Error(`Bölüm yok: ${label}`);
  }
  return found;
};
const lines = (label: string) => section(label).descendants().filter(({ nodeName }) => nodeName === 'P').map((node) => node.textContent);
const switches = () => page.descendants().filter(({ attributes }) => attributes.get('role') === 'switch');
const switchOf = (label: string) => switches().find((node) => node.textContent.startsWith(label));
const switchTexts = () => switches().map((node) => [node.textContent, node.attributes.get('aria-checked')]);
const flip = (label: string) => act(async () => void switchOf(label)?.dispatch('click'));
const options = () => all('option').map((node) => node.textContent);
const chosen = () => (all('option') as (FakeNode & { selected: boolean })[]).find(({ selected }) => selected)?.textContent;
const hash = () => window.location.hash;
const button = (name: string) => target(name) as FakeNode;
const isOff = (name: string) => button(name).attributes.has('disabled') || button(name).attributes.get('aria-disabled') === 'true';
// Kaydırmalar, sırayla: gezinmeninki sayfanın yeri, öğeninki öğenin metni ve hizası.
const watchScrolls = () => {
  const scrolls: unknown[] = [];
  const spies = [
    vi.spyOn(window, 'scrollTo').mockImplementation((...to: unknown[]) => void scrolls.push(to)),
    vi.spyOn(FakeNode.prototype, 'scrollIntoView').mockImplementation(function (this: FakeNode, ...options: unknown[]) {
      scrolls.push([this.textContent, ...options]);
    }),
  ];
  onTestFinished(() => spies.forEach((spy) => spy.mockRestore()));
  return scrolls;
};
const TO_TOP = [0, 0];
const TO_POINTS = [POINTS, { block: 'start' }];
const lastFile = () => {
  const file = phone.written.at(-1);
  if (!file) {
    throw new Error('Dosya yazılmadı');
  }
  const { content } = file;
  // Excel dosyası sıkıştırılmaz: metni baytların içinde okunur.
  const text = content.kind === 'text' ? content.text : new TextDecoder().decode(content.bytes);
  return { name: file.path.split('/').at(-1), content, text, mimeType: content.mimeType, request: phone.requests.at(-1) };
};

describe('ekran', () => {
  const draw = (state: JournalState, prefs: Prefs | undefined = EMPTY_PREFS) =>
    parseMarkup(
      renderToStaticMarkup(
        <JournalProvider initialState={state}>
          <PrefsProvider initialPrefs={prefs}>
            <ExportScreen />
          </PrefsProvider>
        </JournalProvider>,
      ),
    );
  const texts = (root: Element, tag: string) => {
    const [main] = descendants(root).filter((item) => item.tag === 'main');
    return descendants(main).filter((item) => item.tag === tag).map(textOf);
  };

  it('üst etiket, başlık, yedek olmadığı, tablo ve harita noktaları bu sıradadır', () => {
    const root = draw(readyState(journal));
    expect(texts(root, 'p').slice(0, 2)).toEqual(['AYARLAR', 'Bu dosyalar yedek değildir; defterini yalnızca yedekten geri yükleyebilirsin.']);
    expect([texts(root, 'h1'), texts(root, 'h2')]).toEqual([['Dışa ve içe aktar'], [TABLE, POINTS, 'İÇE AL']]);
    expect(texts(root, 'button').filter((name) => name.endsWith('paylaş'))).toEqual(['Tabloyu paylaş', 'Noktaları paylaş']);
  });

  it('defter ya da ayarlar okunurken yalnızca başlık vardır; dosyası okunamayan defterde nedeni de yazar', () => {
    const unread = parseMarkup(renderToStaticMarkup(<JournalProvider initialState={readyState(journal)}><ExportScreen /></JournalProvider>));
    for (const [root, paragraphs, offered] of [
      [draw(LOADING_STATE), ['AYARLAR'], []],
      [unread, ['AYARLAR'], []],
      [draw(readyState(EMPTY_JOURNAL, 'load-failed')), ['AYARLAR', journalText.notices['load-failed'], ''], [journalText.retryLoad]],
    ] as const) {
      expect([texts(root, 'h1'), texts(root, 'h2'), texts(root, 'p')]).toEqual([['Dışa ve içe aktar'], [], paragraphs]);
      expect(texts(root, 'button').filter(Boolean)).toEqual(offered);
    }
  });

  it('eksik olabilecek defterde bildirim görünür, dışa verme açıktır; kaydetme kapalıyken de', () => {
    for (const notice of ['from-previous', 'from-new', 'corrupt-set-aside', 'migration-blocked'] as const) {
      const root = draw(readyState(journal, notice));
      expect(texts(root, 'p'), notice).toContain(journalText.notices[notice]);
      expect(texts(root, 'button'), notice).toEqual(expect.arrayContaining(['Tabloyu paylaş', 'Noktaları paylaş']));
    }
  });
});

describe('tablo bölümü', () => {
  it('çizimdeki defterde: 4 not, 12 kiminle, 113 ziyaret, 12 istek', async () => {
    const wished = recordKeys(34, 'yer').slice(0, 12);
    const entries = Object.entries(SAMPLE_JOURNAL.entries).map(([key, { visits = [] }], index) => {
      const visit: Visit = { ...visits[0], ...(index < 12 && { with: 'Ailemle' }), ...(index < 4 && { note: 'Not' }) };
      return [key, { visits: [visit] }];
    });
    await openApp('#/aktar', {
      journal: { ...EMPTY_JOURNAL, entries: { ...Object.fromEntries(entries), ...Object.fromEntries(wished.map((key) => [key, { wish: '2026-10-07' }])) } },
    });
    expect(lines(TABLE)).toEqual(['Ziyaretlerin ve isteklerin; tablo uygulamalarında açılır.', '113 ziyaret, 12 istek. Konum girmez.', '']);
    expect(switchTexts()).toEqual([
      ['Notlarım4 notun dosyaya girer', 'true'],
      ['KiminleKiminle bilgisi dosyaya girmez', 'false'],
    ]);
    await flip('Kiminle');
    expect(switchTexts()[1]).toEqual(['Kiminle12 ziyarette yazılı', 'true']);
    expect(lines(POINTS)).toEqual(['69 nokta. Konumu olmayan 44 lezzet girmez.', '']);
  });

  it('gezi, liste ya da “Nerede” metni dosyaya giriyorsa hemen altında söyler; girmiyorsa yazmaz', async () => {
    const sentence = 'Gezi ve liste adların, “Nerede” yazdıkların da girer.';
    const visit = (part: Visit): Journal => journalWith({ [FOOD]: [{ date: '2026-07-12', ...part }] });
    const cases: [Journal, boolean][] = [
      [visit({}), false],
      [visit({ where: { text: 'Evde' } }), true],
      [{ ...visit({}), trips: journal.trips }, true],
      [{ ...visit({}), lists: journal.lists }, true],
      [{ ...visit({ date: '2020-01-01' }), trips: journal.trips }, false],
    ];
    for (const [given, isShown] of cases) {
      const { close } = await openApp('#/aktar', { journal: given });
      expect(lines(TABLE)[1] === sentence).toBe(isShown);
      expect(lines(TABLE).includes(sentence)).toBe(isShown);
      close();
    }
  });

  it('notu ya da “kiminle”si olmayan defterde o anahtar yoktur; sıfır olan sayı yazılmaz', async () => {
    const summaryOf = async (given: Journal) => {
      const { close } = await openApp('#/aktar', { journal: given });
      const result = [lines(TABLE).at(-2), switchTexts().map(([name]) => name)];
      close();
      return result;
    };
    expect(await summaryOf(journalWith({ [FOOD]: [{}] }))).toEqual(['1 ziyaret. Konum girmez.', []]);
    expect(await summaryOf(journalWith({ [FOOD]: [{ note: 'x' }, {}] }))).toEqual(['2 ziyaret. Konum girmez.', ['Notlarım1 notun dosyaya girer']]);
    expect(await summaryOf(journalWith({ [FOOD]: [{ with: 'x' }] }))).toEqual(['1 ziyaret. Konum girmez.', ['KiminleKiminle bilgisi dosyaya girmez']]);
    expect(await summaryOf({ ...EMPTY_JOURNAL, entries: { [KALE]: { wish: '2026-10-07' } } })).toEqual(['1 istek. Konum girmez.', []]);
  });

  it('kaydı olmayan bölümde anahtar ve düğme yerine bunu söyler; öteki bölümü etkilemez', async () => {
    const state = () => [lines(TABLE).at(-1), target('Tabloyu paylaş') !== undefined, lines(POINTS).at(-1), target('Noktaları paylaş') !== undefined];
    const empty = await openApp('#/aktar');
    expect(state()).toEqual([NOTHING, false, NOTHING, false]);
    expect([switches(), all('select')]).toEqual([[], []]);
    empty.close();
    // Tabloda ziyareti ve isteği olmayan, haritada kendi yeri olan defter; sonra tersi (“ne alınır” kaydı).
    const own = await openApp('#/aktar', { journal: { ...EMPTY_JOURNAL, own: OWN_PLACES } });
    expect(state()).toEqual([NOTHING, false, '', true]);
    own.close();
    await openApp('#/aktar', { journal: journalWith({ 'alinir:23-orcik': [{ note: 'x' }] }) });
    expect(state()).toEqual(['', true, NOTHING, false]);
  });
});

describe('anahtarlar', () => {
  it('“Notlarım” açık, “Kiminle” ve “Kendi yerlerimin konumu” kapalı gelir; açıklama duruma göredir', async () => {
    await openApp('#/aktar', { journal });
    expect(switchTexts()).toEqual([
      ['Notlarım2 notun dosyaya girer', 'true'],
      ['KiminleKiminle bilgisi dosyaya girmez', 'false'],
      ['Kendi yerlerimin konumu2 noktan var; açmazsan girmez', 'false'],
    ]);
    for (const name of ['Notlarım', 'Kiminle', 'Kendi']) {
      await flip(name);
    }
    expect(switchTexts()).toEqual([
      ['NotlarımNotların dosyaya girmez', 'false'],
      ['Kiminle2 ziyarette yazılı', 'true'],
      ['Kendi yerlerimin konumu2 noktan dosyaya girer', 'true'],
    ]);
  });

  it('durumları saklanmaz: ekran yeniden açılınca baştaki gibidir; defter ve ayar dosyası değişmez', async () => {
    const app = await openApp('#/ayarlar', { journal, route: itinerary });
    const before = [app.journal(), app.prefsText()];
    await tap('Dışa ve içe aktar');
    const opened = switchTexts();
    for (const name of ['Notlarım', 'Kiminle', 'Kendi']) {
      await flip(name);
    }
    await tap('Tabloyu paylaş');
    await tap('Noktaları paylaş');
    await tap('Geri');
    expect(hash()).toBe('#/ayarlar');
    await tap('Dışa ve içe aktar');
    expect(switchTexts()).toEqual(opened);
    expect(app.journal()).toBe(before[0]);
    expect(app.prefsText()).toBe(before[1]);
  });

  it('kendi yerlerinin anahtarı yalnızca kümede konumlu kendi yerin varken çizilir; uyarısı kapalıyken de açıkken de altındadır', async () => {
    await openApp('#/aktar', { journal, route: { stops: [KALE] } });
    const wording = () => {
      const nodes = section(POINTS).descendants();
      return nodes.slice(nodes.indexOf(switchOf('Kendi') as FakeNode)).find(({ nodeName }) => nodeName === 'P')?.textContent;
    };
    // Ekran okuyucu anahtarda önce durumun açıklamasını, sonra uyarıyı okur.
    const spoken = () => switchOf('Kendi')?.attributes.get('aria-describedby')?.split(' ').map((id) => page.descendants().find(({ attributes }) => attributes.get('id') === id)?.textContent);
    expect([wording(), spoken()]).toEqual([WARNING, ['2 noktan var; açmazsan girmez', WARNING]]);
    await flip('Kendi');
    expect([wording(), spoken()]).toEqual([WARNING, ['2 noktan dosyaya girer', WARNING]]);
    for (const name of ['İstediklerim', 'Rotam', "2025'te gittiklerim"]) {
      await choose(name);
      expect(switchOf('Kendi'), name).toBeUndefined();
      expect(lines(POINTS), name).not.toContain(WARNING);
    }
  });

  it('küme her değişince kapanır: listeden de adresten de; aynı kümeye dönünce de', async () => {
    await openApp('#/aktar', { journal, route: itinerary });
    const isOwnOn = () => switchOf('Kendi')?.attributes.get('aria-checked');
    for (const name of ['Rotam', 'Gittiklerim', 'Karadeniz 2026: rota', 'Çocuklarla']) {
      await flip('Kendi');
      expect(isOwnOn(), name).toBe('true');
      await choose(name);
      expect([chosen(), isOwnOn()]).toEqual([name, 'false']);
    }
    await flip('Kendi');
    await enterAddress('#/aktar/gittiklerim');
    expect([chosen(), isOwnOn()]).toEqual(['Gittiklerim', 'false']);
    // Tablonun anahtarları kümeye bağlı değildir.
    await flip('Notlarım');
    await choose('Rotam');
    expect(switchOf('Notlarım')?.attributes.get('aria-checked')).toBe('false');
  });
});

describe('harita noktaları bölümü', () => {
  it('kümeler tasarımdaki sıradadır, ilki seçilidir; özet seçili kümenindir', async () => {
    await openApp('#/aktar', { journal, route: itinerary });
    expect(options()).toEqual([
      'Gittiklerim', 'İstediklerim', 'Rotam', "2026'da gittiklerim", "2025'te gittiklerim",
      'Karadeniz 2026: gidilenler', 'Karadeniz 2026: rota', 'Çocuklarla', 'Tekrar giderim', 'Kendi yerlerin',
    ]);
    expect(all('label').map((node) => node.textContent)).toEqual(['NE GİTSİN']);
    expect([chosen(), lines(POINTS).at(-2)]).toEqual(['Gittiklerim', '1 nokta. Konumu olmayan 1 lezzet girmez. Kendi eklediğin 2 yer girmez.']);
    await flip('Kendi');
    expect(lines(POINTS).at(-2)).toBe('3 nokta. Konumu olmayan 1 lezzet girmez.');
    await choose('İstediklerim');
    expect([chosen(), lines(POINTS).at(-2)]).toEqual(['İstediklerim', '1 nokta.']);
  });

  it('gittiği yer olmayan defterde ilk dolu küme açılır', async () => {
    const wish: Journal = { ...EMPTY_JOURNAL, entries: { [KALE]: { wish: '2026-10-07' } } };
    const list: Journal = { ...EMPTY_JOURNAL, lists: { [LIST]: { name: 'Bayramda', color: 'teal', items: [KALE] } } };
    for (const [given, route, name] of [
      [wish, undefined, 'İstediklerim'],
      [EMPTY_JOURNAL, { stops: [KALE] }, 'Rotam'],
      [list, undefined, 'Bayramda'],
    ] as const) {
      const { close } = await openApp('#/aktar', { journal: given, route });
      expect([chosen(), options()]).toEqual([name, [name]]);
      close();
    }
  });

  it('adresteki küme açılır, hazır listeler de; silinmiş, boş ya da bilinmeyen küme ilk kümeyle açılır', async () => {
    for (const [address, name] of [
      ['istediklerim', 'İstediklerim'],
      ['rotam', 'Rotam'],
      ['yil-2025', "2025'te gittiklerim"],
      [`gezi-${TRIP}`, 'Karadeniz 2026: gidilenler'],
      [`rota-${TRIP}`, 'Karadeniz 2026: rota'],
      [`liste-${LIST}`, 'Çocuklarla'],
      ['liste-tekrar', 'Tekrar giderim'],
      ['liste-kendi-yerlerin', 'Kendi yerlerin'],
      ['gezi-gsilinmis', 'Gittiklerim'],
      ['liste-lsilinmis', 'Gittiklerim'],
      ['yil-1999', 'Gittiklerim'],
      ['', 'Gittiklerim'],
    ]) {
      const { close } = await openApp(`#/aktar/${address}`, { journal, route: itinerary });
      expect(chosen(), address).toBe(name);
      close();
    }
  });

  it('girecek nokta yokken düğme etkin değildir, nedeni üstünde yazar ve düğmeye bağlıdır; anahtar açılınca etkinleşir', async () => {
    await openApp('#/aktar/liste-kendi-yerlerin', { journal });
    expect(lines(POINTS).at(-2)).toBe('Girecek nokta yok. Kendi eklediğin 2 yer girmez.');
    const share = button('Noktaları paylaş');
    expect(share.attributes.has('disabled')).toBe(true);
    const reason = page.descendants().find(({ attributes }) => attributes.get('id') === share.attributes.get('aria-describedby'));
    expect(reason?.textContent).toBe(lines(POINTS).at(-2));
    expect(isOff('Tabloyu paylaş')).toBe(false);
    await flip('Kendi');
    expect(isOff('Noktaları paylaş')).toBe(false);
    expect(lines(POINTS).at(-2)).toBe('2 nokta.');
  });

  it('kapandı denen durak rotada girmez ve özet bunu söyler; öteki kümede yazılır', async () => {
    await openApp(`#/aktar/rota-${TRIP}`, { journal: { ...journal, closed: [KALE] } });
    expect(lines(POINTS).at(-2)).toBe('1 nokta. Kapandı dediğin 1 durak girmez. Kendi eklediğin 1 yer girmez.');
    await choose('Çocuklarla');
    expect(lines(POINTS).at(-2)).toBe('1 nokta. Konumu olmayan 1 lezzet girmez. Kendi eklediğin 1 yer girmez.');
  });
});

describe('paylaşılan dosya', () => {
  it('anahtarlara dokunmadan paylaşılan tabloda notlar vardır, “kiminle” adı yoktur', async () => {
    await openApp('#/aktar', { journal });
    await tap('Tabloyu paylaş');
    expect([/ZZNOT/.test(lastFile().text), lastFile().text.includes('ZZKIMINLE')]).toEqual([true, false]);
  });

  it('tablo, ekrandaki iki anahtarın dört durumunda da tam olarak o durumun tablosudur', async () => {
    await openApp('#/aktar', { journal, around: located });
    const source = atlasFor(journal);
    for (const [notes, companions] of [[true, true], [false, true], [false, false], [true, false]] as const) {
      for (const [name, wanted] of [['Notlarım', notes], ['Kiminle', companions]] as const) {
        if (switchOf(name)?.attributes.get('aria-checked') !== String(wanted)) {
          await flip(name);
        }
      }
      await tap('Tabloyu paylaş');
      const file = lastFile();
      const bytes = tableWorkbook(journalTable(journal, source, { notes, companions }));
      expect(file.content).toMatchObject({ kind: 'binary', bytes });
      expect(readWorkbook(bytes).rows).toHaveLength(1 + 6);
      expect([/ZZNOT|ZZIKINCI/.test(file.text), file.text.includes('ZZKIMINLE')]).toEqual([notes, companions]);
      // Gezinin notu, kendi yerinin notu ve hiçbir konum dosyada yoktur.
      expect(file.text).not.toMatch(/ZZKENDINOT|ZZGEZINOTU|3[06][.,]\d{3}|41[.,]23|35[.,]65/);
      expect([file.name, file.mimeType]).toEqual(['turkiye-atlasi-defter-2026-12-23.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
      expect(file.request).toMatchObject({ title: 'Türkiye Atlası: Defterim', dialogTitle: 'Dosyayı nereye göndereceğini seç' });
      expect(lines(TABLE).at(-1)).toBe(DONE);
    }
    expect(phone.written).toHaveLength(4);
  });

  it('her kümede harita dosyası, ekrandaki anahtarın durumuyla aynıdır; bellekteki konum hiçbirinde yoktur', async () => {
    await openApp('#/aktar', { journal, route: itinerary, around: located });
    const source = atlasFor(journal);
    const sets = pointSets(journal, itinerary.stops);
    expect(sets).toHaveLength(10);
    for (const set of sets) {
      await choose(set.name);
      for (const withOwn of [false, true]) {
        if (withOwn && !switchOf('Kendi')) {
          continue;
        }
        if (withOwn) {
          await flip('Kendi');
        }
        const { points } = selectPoints(set, source, withOwn);
        expect(isOff('Noktaları paylaş'), set.name).toBe(points.length === 0);
        if (points.length === 0) {
          continue;
        }
        await tap('Noktaları paylaş');
        const file = lastFile();
        expect(file.text, set.name).toBe(gpxText(set, points));
        expect(/ZZBAG|ZZFIRIN|ZZILCE|36[.,]98|36[.,]55|30[.,]12|31[.,]77/.test(file.text), set.name).toBe(withOwn);
        expect(file.text, set.name).not.toMatch(/ZZNOT|ZZIKINCI|ZZKIMINLE|ZZNEREDE|ZZKENDINOT|ZZGEZINOTU|41[.,]23|35[.,]65|<time/);
        expect(file.mimeType).toBe('application/gpx+xml');
        expect(file.request).toMatchObject({ title: `Türkiye Atlası: ${set.name}`, dialogTitle: 'Dosyayı nereye göndereceğini seç' });
        expect(lines(POINTS).at(-1)).toBe(DONE);
      }
    }
  });

  it('harita dosyasının adı kümenindir', async () => {
    await openApp('#/aktar', { journal, route: itinerary });
    const names: Record<string, string> = {};
    for (const name of options().filter((option) => option !== 'Kendi yerlerin')) {
      await choose(name);
      await tap('Noktaları paylaş');
      names[name] = lastFile().name ?? '';
    }
    expect(names).toEqual({
      'Gittiklerim': 'turkiye-atlasi-gittiklerim.gpx',
      'İstediklerim': 'turkiye-atlasi-istediklerim.gpx',
      'Rotam': 'turkiye-atlasi-rotam.gpx',
      "2026'da gittiklerim": 'turkiye-atlasi-2026.gpx',
      "2025'te gittiklerim": 'turkiye-atlasi-2025.gpx',
      'Karadeniz 2026: gidilenler': 'turkiye-atlasi-karadeniz-2026.gpx',
      'Karadeniz 2026: rota': 'turkiye-atlasi-karadeniz-2026-rota.gpx',
      'Çocuklarla': 'turkiye-atlasi-cocuklarla.gpx',
      'Tekrar giderim': 'turkiye-atlasi-tekrar-giderim.gpx',
    });
  });

  it('bir iş sürerken iki düğme de kapanır; sonuç yalnızca basılan düğmenin altında yazar, odak düğmede kalır', async () => {
    let close = () => {};
    phone.menu = () => new Promise<void>((resolve) => (close = resolve));
    await openApp('#/aktar', { journal });
    await tap('Noktaları paylaş');
    expect([isOff('Tabloyu paylaş'), isOff('Noktaları paylaş')]).toEqual([true, true]);
    // disabled öğe tarayıcıda odağını yitirirdi.
    expect(button('Noktaları paylaş').attributes.has('disabled')).toBe(false);
    await tap('Tabloyu paylaş');
    await tap('Noktaları paylaş');
    expect(phone.written).toHaveLength(1);
    await act(async () => close());
    expect([isOff('Tabloyu paylaş'), isOff('Noktaları paylaş')]).toEqual([false, false]);
    expect([lines(TABLE).at(-1), lines(POINTS).at(-1)]).toEqual(['', DONE]);
    expect(page.activeElement).toBe(button('Noktaları paylaş'));
  });

  it('menü kapatılınca hiçbir şey yazmaz; açılamazsa hatayı yazar', async () => {
    await openApp('#/aktar', { journal });
    phone.menu = () => Promise.reject(new Error('Share canceled'));
    await tap('Tabloyu paylaş');
    expect(lines(TABLE).at(-1)).toBe('');
    phone.menu = () => Promise.reject(new Error('Unsupported url'));
    await tap('Tabloyu paylaş');
    expect(lines(TABLE).at(-1)).toBe('Dosya paylaşma menüsüne verilemedi. Yeniden dene.');
    const live = section(TABLE).descendants().filter(({ attributes }) => attributes.get('role') === 'status' && attributes.get('aria-live') === 'polite');
    expect(live.map((node) => node.textContent)).toEqual([shareText.menuFailed]);
  });

  it('küme değişince önceki dosyanın sonucu kalmaz', async () => {
    await openApp('#/aktar', { journal });
    await tap('Noktaları paylaş');
    expect(lines(POINTS).at(-1)).toBe(DONE);
    await choose('Çocuklarla');
    expect(lines(POINTS).at(-1)).toBe('');
  });

  it('anahtar değişince o bölümde önceki dosyanın sonucu kalmaz, öteki bölümünki durur', async () => {
    await openApp('#/aktar', { journal });
    const results = () => [lines(TABLE).at(-1), lines(POINTS).at(-1)];
    for (const [name, left] of [['Notlarım', ['', DONE]], ['Kiminle', ['', DONE]], ['Kendi', [DONE, '']]] as const) {
      for (const isBack of [false, true]) {
        await tap('Tabloyu paylaş');
        await tap('Noktaları paylaş');
        expect(results(), name).toEqual([DONE, DONE]);
        switchOf(name)?.focus();
        await flip(name);
        expect(results(), `${name}, ${isBack ? 'geri' : 'öteki'}`).toEqual(left);
        expect(page.activeElement).toBe(switchOf(name));
      }
    }
  });

  it('menü açıkken anahtar değişirse eski dosyanın sonucu yeni seçimin altına yazılmaz', async () => {
    let close = () => {};
    phone.menu = () => new Promise<void>((resolve) => (close = resolve));
    await openApp('#/aktar', { journal });
    await tap('Tabloyu paylaş');
    await flip('Notlarım');
    expect(isOff('Tabloyu paylaş')).toBe(true);
    await act(async () => close());
    expect([lines(TABLE).at(-1), isOff('Tabloyu paylaş')]).toEqual(['', false]);
  });
});

describe('girişler', () => {
  const SHARE = 'Noktaları paylaş';
  const isExportOpen = () => all('h1')[0].textContent === 'Dışa ve içe aktar';

  it('beş giriş de kendi kümesiyle açar: odak HARİTA NOKTALARI’ndadır, geri düğmesi geldiği ekrana döner', async () => {
    for (const [from, to, name] of [
      ['#/ozet/2026', '#/aktar/yil-2026', "2026'da gittiklerim"],
      [`#/gezi/${TRIP}`, `#/aktar/gezi-${TRIP}`, 'Karadeniz 2026: gidilenler'],
      [`#/gezi/${TRIP}/rota`, `#/aktar/rota-${TRIP}`, 'Karadeniz 2026: rota'],
      ['#/rotam', '#/aktar/rotam', 'Rotam'],
      [`#/liste/${LIST}`, `#/aktar/liste-${LIST}`, 'Çocuklarla'],
      ['#/liste/tekrar', '#/aktar/liste-tekrar', 'Tekrar giderim'],
      ['#/liste/kendi-yerlerin', '#/aktar/liste-kendi-yerlerin', 'Kendi yerlerin'],
    ]) {
      const { close } = await openApp(from, { journal, route: itinerary });
      await tap(SHARE);
      expect([hash(), isExportOpen(), chosen()], from).toEqual([to, true, name]);
      expect(page.activeElement?.textContent, from).toBe(POINTS);
      await tap('Geri');
      expect(hash()).toBe(from);
      expect(isExportOpen()).toBe(false);
      close();
    }
  });

  it('bir kümeyle gelince bölümün başlığı ekranın üstüne, durum çubuğunun altına kayar; gezinmenin başa kaydırmasından sonra', async () => {
    await openApp('#/ozet/2026', { journal, route: itinerary });
    const scrolls = watchScrolls();
    await tap(SHARE);
    expect(scrolls).toEqual([TO_TOP, TO_POINTS]);
    expect(page.activeElement.attributes.get('class')).toMatch(/(^| )scroll-mt-\[calc\(.*env\(safe-area-inset-top\)\)\]( |$)/);
  });

  it('ekranın kodu gezinmeden sonra gelse de başlığa kayar', async () => {
    let finish = () => {};
    const LazyExport = lazyScreen<{ set?: string }>(() => new Promise((resolve) => (finish = () => resolve(ExportScreen))), { title: () => null, failed: '' });
    const Current = () => {
      const { route } = useNavigation();
      return route.name === 'export' ? <LazyExport set={route.set} /> : null;
    };
    await openApp('#/ozet/2026', { journal, around: () => <NavigationProvider><Current /></NavigationProvider> });
    const scrolls = watchScrolls();
    await enterAddress('#/aktar/yil-2026');
    expect(scrolls).toEqual([TO_TOP]);
    await act(async () => finish());
    expect(scrolls).toEqual([TO_TOP, TO_POINTS]);
    expect(page.activeElement?.textContent).toBe(POINTS);
  });

  it('listeden küme seçmek yeni giriş eklemez: geri düğmesi yine geldiği ekrana döner; odak listede kalır, sayfa kaymaz', async () => {
    await openApp('#/ozet/2026', { journal, route: itinerary });
    await tap(SHARE);
    const scrolls = watchScrolls();
    act(() => all('select')[0].setAttribute('tabindex', '0'));
    all('select')[0].focus();
    for (const [name, address] of [['Rotam', '#/aktar/rotam'], ['Çocuklarla', `#/aktar/liste-${LIST}`]]) {
      await choose(name);
      expect([hash(), chosen()]).toEqual([address, name]);
      expect(page.activeElement).toBe(all('select')[0]);
    }
    expect(scrolls).toEqual([]);
    await tap('Geri');
    expect(hash()).toBe('#/ozet/2026');
  });

  it('başka ekrana gidip geri gelince seçili küme ve kaydırma yeri durur, odak yeniden bölüme taşınmaz', async () => {
    await openApp('#/ozet/2026', { journal, route: itinerary });
    await tap(SHARE);
    await choose('Rotam');
    const scrolls = watchScrolls();
    Object.assign(window, { scrollY: 640 });
    await tap(strings.nav.settings);
    Object.assign(window, { scrollY: 0 });
    expect(hash()).toBe('#/ayarlar');
    await tap('Geri');
    expect(scrolls).toEqual([TO_TOP, [0, 640]]);
    expect([hash(), chosen()]).toEqual(['#/aktar/rotam', 'Rotam']);
    expect(page.activeElement?.textContent).not.toBe(POINTS);
  });

  it('planlanan geziden yalnızca rotası açılır', async () => {
    const page = `#/gezi/${SAMPLE_TRIP_IDS.nemrut}`;
    await openApp(page, { journal: SAMPLE_TRIP_JOURNAL });
    expect(target(SHARE)).toBeUndefined();
    await enterAddress(`${page}/rota`);
    await tap(SHARE);
    expect([chosen(), lines(POINTS).at(-2)]).toEqual(['Nemrut hafta sonu: rota', '5 nokta.']);
    expect(options()).not.toContain('Nemrut hafta sonu: gidilenler');
  });

  it('Ayarlar’daki bağlantı kümesiz açar: odak bölüme taşınmaz; geri düğmesi Ayarlar’a döner', async () => {
    await openApp('#/ayarlar', { journal });
    expect(all('h2').map((node) => node.textContent)).toContain('DIŞA VE İÇE AKTAR');
    const scrolls = watchScrolls();
    await tap('Dışa ve içe aktar');
    expect(scrolls).toEqual([TO_TOP]);
    expect([hash(), isExportOpen(), chosen()]).toEqual(['#/aktar', true, 'Gittiklerim']);
    expect(page.activeElement?.textContent).not.toBe(POINTS);
    await tap('Geri');
    expect(hash()).toBe('#/ayarlar');
  });

  it('kümede yer ya da mekân yokken düğme çizilmez: yalnızca lezzet, boş rota, boş liste', async () => {
    const foods: Journal = {
      ...journalWith({ [FOOD]: [{ date: '2026-07-12' }] }),
      trips: { [TRIP]: { name: 'Karadeniz 2026', start: '2026-07-10', end: '2026-07-19' } },
      lists: { [LIST]: { name: 'Tatlar', color: 'teal', items: [FOOD] }, lmja3k9z1: { name: 'Boş', color: 'navy' } },
    };
    for (const address of ['#/ozet/2026', `#/gezi/${TRIP}`, `#/gezi/${TRIP}/rota`, '#/rotam', `#/liste/${LIST}`, '#/liste/lmja3k9z1', '#/liste/tekrar']) {
      const { close } = await openApp(address, { journal: foods });
      expect(target(SHARE), address).toBeUndefined();
      close();
    }
  });

  it('mekân yeter; kaydetme kapalıyken de vardır; okunamayan defterde hiçbirinde yoktur', async () => {
    const [venue] = recordKeys(23, 'mekan');
    const venues: Journal = {
      ...journalWith({ [venue]: [{ date: '2026-07-12' }] }),
      trips: { [TRIP]: { name: 'Karadeniz 2026', start: '2026-07-10', end: '2026-07-19' } },
      lists: { [LIST]: { name: 'Fırınlar', color: 'teal', items: [venue] } },
    };
    const route = { stops: [KALE] };
    for (const address of ['#/ozet/2026', `#/gezi/${TRIP}`, `#/liste/${LIST}`, '#/rotam']) {
      const open = await openApp(address, { journal: venues, notice: 'migration-blocked', route });
      expect(target(SHARE), address).toBeDefined();
      open.close();
      const failed = await openApp(address, { notice: 'load-failed', route });
      expect(target(SHARE), address).toBeUndefined();
      failed.close();
    }
  });

  it('yeri: yıl özetinde ve gezide kart düğmesinden sonra, rotada Google Haritalar’ın, listede satırların altında', async () => {
    const names = () => (page.querySelector('main') as FakeNode).descendants().filter(({ nodeName }) => /^(A|BUTTON)$/.test(nodeName)).map((node) => node.textContent);
    const opened = async (address: string) => {
      const { close } = await openApp(address, { journal: { ...journal, entries: { ...journal.entries, [CAMI]: { visits: [{}] } } }, route: itinerary });
      const result = names();
      close();
      return result;
    };
    expect((await opened('#/ozet/2026')).slice(-3)).toEqual([strings.card.fromSection, SHARE, 'Kitabını hazırla']);
    expect((await opened(`#/gezi/${TRIP}`)).slice(-4)).toEqual([strings.trips.undatedTitle, strings.card.fromSection, SHARE, 'Kitabını hazırla']);
    for (const address of ['#/rotam', `#/gezi/${TRIP}/rota`]) {
      const found = await opened(address);
      expect(found.slice(found.indexOf(strings.itinerary.openInMaps)).slice(0, 3), address).toEqual([strings.itinerary.openInMaps, SHARE, strings.itinerary.addStops]);
    }
    expect((await opened(`#/liste/${LIST}`)).at(-1)).toBe(SHARE);
    expect((await opened('#/liste/kendi-yerlerin')).slice(-2)).toEqual([SHARE, strings.ownPlace.add]);
  });
});

describe('uygulamada', () => {
  let unmount = () => {};
  afterEach(() => {
    unmount();
    unmount = () => {};
  });

  it('ekran ayrı parçadır: önce yalnızca başlığı çizilir, alt gezinmede etkin sekme yoktur; kodu gelince kümesiyle açılır', async () => {
    vi.useRealTimers();
    unmount = mount(<App />, '#/aktar/yil-2025');
    expect([all('h1').map((node) => node.textContent), all('h2')]).toEqual([['Dışa ve içe aktar'], []]);
    expect(all('a').filter(({ attributes }) => attributes.has('aria-current'))).toEqual([]);
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(all('h2').map((node) => node.textContent)).toContain(POINTS);
    });
    expect(chosen()).toBe("2025'te gittiklerim");
    expect(page.activeElement?.textContent).toBe(POINTS);
    expect(lines(TABLE)).toContain('113 ziyaret. Konum girmez.');
  });
});

