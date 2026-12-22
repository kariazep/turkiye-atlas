// Erişilebilirlik taramaları: bütün ekranlar, anlamlı durumlarıyla. Kurallar ve istisnalar a11yRules.testHelper.ts'te.
import { act, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { mount, page } from './dom.testHelper';
import { IntroProvider } from '../components/Intro';
import { DeleteVisit, MarkSheetProvider } from '../components/MarkSheet';
import type { SheetTarget } from '../components/markSheetLogic';
import { RecordRow } from '../components/RecordRow';
import { getAtlas, venuesForFood } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { summarizeJournal } from '../lib/backup/backup';
import { LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { JournalViewProvider, createJournalViewStore } from '../lib/journalViewState';
import { IDLE_STATE, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { EMPTY_PREFS, type Prefs } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import { SECTIONS, type RecordType, type Route } from '../lib/route';
import { DEFAULT_ATLAS_FILTERS, type AtlasFilters } from '../lib/searchFilters';
import { SearchProvider, createSearchStore } from '../lib/searchState';
import { strings } from '../strings';
import {
  TEXT_EXCEPTIONS,
  TOUCH_CLASSES,
  TOUCH_EXCEPTIONS,
  descendants,
  fromFake,
  headingProblems,
  kindIconProblems,
  kindIcons,
  nameProblems,
  navProblems,
  parseMarkup,
  textOf,
  textProblems,
  touchProblems,
  widthProblems,
  type Element,
} from './a11yRules.testHelper';
import { FaqScreen } from './FaqScreen';
import { HelpScreen } from './HelpScreen';
import { JournalScreen } from './JournalScreen';
import { MapScreen } from './MapScreen';
import { NearbyScreen } from './NearbyScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { ProvincesScreen } from './ProvincesScreen';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';
import { RestoreConfirmPanel, SettingsScreen } from './SettingsScreen';
import { SourcesScreen } from './SourcesScreen';
import { WhatsNewScreen } from './WhatsNewScreen';

// Günün kaydı ve "Bu ay" tarihe bağlıdır; ekranlar dosya yüklenirken, "Bu ay"da kaydı olan bir ayda çizilir.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date(2027, 6, 15, 12));
afterAll(() => {
  vi.useRealTimers();
});

const elazig = provinces[22] as Province;
const adana = provinces[0] as Province;
const atlas = getAtlas(23) as AtlasFile;
const PLACE = '23-harput-kalesi';
const FOOD = '23-harput-koftesi';
const SHOP = '23-elazig-kapali-carsi';
const [VENUE] = venuesForFood(atlas, FOOD);

const full: Journal = {
  schemaVersion: 2,
  entries: {
    [`yer:${PLACE}`]: {
      visits: [
        { date: '2026-08-14', rating: 4, with: 'Ailemle', note: 'Gün batımında güzel.' },
        { date: '2026-10-01' },
      ],
      again: true,
    },
    [`lezzet:${FOOD}`]: { visits: [{ date: '2026-10-05', rating: 5, where: { venue: VENUE.id } }] },
    [`mekan:${VENUE.id}`]: { visits: [{ date: '2026-10-05' }] },
    'lezzet:23-patila': { visits: [{ date: '2026-10-06', where: { text: 'Evde' } }] },
    'lezzet:23-elazig-orcigi': { wish: '2026-10-07' },
    'yer:23-hazar-golu': { wish: '2026-10-07' },
  },
};
const withJournal = readyState(full);
const emptyJournal = readyState(EMPTY_JOURNAL);

const located = (patch: Partial<LocationState> = {}, lat = 38.6748, lon = 39.2225): LocationState => ({
  ...IDLE_STATE,
  status: 'ready',
  position: { lat, lon, accuracy: 12, at: new Date(2026, 11, 22, 10, 52).getTime() },
  ...patch,
});

interface World {
  journal?: JournalState;
  prefs?: Prefs;
  location?: LocationState;
  search?: { query?: string; filters?: Partial<AtlasFilters> };
  view?: 'visited' | 'wished';
  sheet?: SheetTarget;
}

function draw(node: ReactNode, { journal = withJournal, prefs, location = IDLE_STATE, search = {}, view, sheet }: World = {}) {
  const viewStore = createJournalViewStore();
  if (view) {
    viewStore.setSection(view);
  }
  const store = createSearchStore({ query: search.query ?? '', filters: { ...DEFAULT_ATLAS_FILTERS, ...search.filters } });
  return parseMarkup(
    renderToStaticMarkup(
      <JournalProvider initialState={journal}>
        <PrefsProvider initialPrefs={prefs}>
          <LocationProvider initialState={location}>
            <SearchProvider store={store}>
              <JournalViewProvider store={viewStore}>
                <MarkSheetProvider initialTarget={sheet}>{node}</MarkSheetProvider>
              </JournalViewProvider>
            </SearchProvider>
          </LocationProvider>
        </PrefsProvider>
      </JournalProvider>,
    ),
  );
}

type Case = [state: string, root: Element];

const record = (type: RecordType, id: string, world?: World) => draw(<RecordScreen province={elazig} type={type} id={id} />, world);

// Rota adıyla: yeni bir rota eklenip taranmazsa derleme hata verir.
const SCREENS: Record<Route['name'], Case[]> = {
  nearby: [
    ['konum bekleniyor', draw(<NearbyScreen />)],
    ...(['prompt', 'denied', 'off', 'error', 'locating'] as const).map((status): Case => [
      `konum yok (${status})`,
      draw(<NearbyScreen />, { location: { ...IDLE_STATE, status } }),
    ]),
    ['konum var', draw(<NearbyScreen />, { location: located() })],
    ['konum yenilenemedi', draw(<NearbyScreen />, { location: located({ status: 'error' }) })],
    ['süzgeçli', draw(<NearbyScreen />, { location: located({ filters: { kind: 'mekan', status: 'unvisited' } }) })],
    ['süzgeçle boş', draw(<NearbyScreen />, { journal: emptyJournal, location: located({ filters: { kind: 'all', status: 'wished' } }) })],
    ['yarıçapta kayıt yok', draw(<NearbyScreen />, { location: located({}, 0, 0) })],
  ],
  provinces: [['liste', draw(<ProvincesScreen />)]],
  map: [
    ['dolu defter', draw(<MapScreen />)],
    ['boş defter', draw(<MapScreen />, { journal: emptyJournal })],
    ['yükleniyor', draw(<MapScreen />, { journal: LOADING_STATE })],
  ],
  journal: [
    ['Gittiklerim', draw(<JournalScreen />)],
    ['İstediklerim', draw(<JournalScreen />, { view: 'wished' })],
    ['boş defter', draw(<JournalScreen />, { journal: emptyJournal })],
    ['boş istek listesi', draw(<JournalScreen />, { journal: emptyJournal, view: 'wished' })],
    ['yükleniyor', draw(<JournalScreen />, { journal: LOADING_STATE })],
    ['okunamayan defter', draw(<JournalScreen />, { journal: readyState(EMPTY_JOURNAL, 'load-failed') })],
    [
      'gecikmiş yedek',
      draw(<JournalScreen />, { prefs: { schemaVersion: 1, backup: { on: '2026-01-01', fingerprint: '1a2b3c4d' } } }),
    ],
    ['kaydetme hatası', draw(<JournalScreen />, { journal: { ...withJournal, saveState: 'error' } })],
    [
      'geri al çubuğu',
      draw(<JournalScreen />, { journal: { ...withJournal, undoable: { journal: EMPTY_JOURNAL, label: 'wish-added', at: Date.now() } } }),
    ],
  ],
  search: [
    ['yönlendirme', draw(<SearchScreen />)],
    ['il ve kayıt sonuçları', draw(<SearchScreen />, { search: { query: 'elazığ' } })],
    ['süzgeçli', draw(<SearchScreen />, { search: { filters: { province: 23, kind: 'mekan' } } })],
    ['sonuç yok', draw(<SearchScreen />, { search: { query: 'qqqq' } })],
    ['süzgeçle sonuç yok', draw(<SearchScreen />, { search: { query: 'qqqq', filters: { kind: 'yer' } } })],
  ],
  settings: [
    ['ayarlar okunmadı', draw(<SettingsScreen />, { journal: LOADING_STATE })],
    ['ayarlar okundu', draw(<SettingsScreen />, { prefs: EMPTY_PREFS })],
    [
      'koyu, en büyük, yüksek kontrast',
      draw(<SettingsScreen />, {
        prefs: { schemaVersion: 1, appearance: { theme: 'dark', textSize: 'largest', contrast: 'high' }, introSeen: true },
      }),
    ],
  ],
  sources: [['liste', draw(<SourcesScreen />)]],
  whatsnew: [['liste', draw(<WhatsNewScreen />)]],
  help: [['kılavuz', draw(<HelpScreen />)]],
  faq: [['sorular', draw(<FaqScreen />)]],
  province: [
    ...SECTIONS.map((section): Case => [`Elazığ ${section}`, draw(<ProvinceScreen province={elazig} section={section} />)]),
    ['Elazığ, konum var', draw(<ProvinceScreen province={elazig} section="mekanlar" />, { location: located() })],
    ['Adana, boş defter', draw(<ProvinceScreen province={adana} section="lezzetler" />, { journal: emptyJournal })],
  ],
  record: [
    ['yer, gidilmiş', record('yer', PLACE, { location: located() })],
    ['yer, işaretsiz', record('yer', PLACE, { journal: emptyJournal })],
    ['yer, istekte', record('yer', '23-hazar-golu')],
    ['lezzet, mekânlı', record('lezzet', FOOD)],
    ['lezzet, tescilli', record('lezzet', '23-elazig-geven-bali')],
    ['mekân, yeme içme', record('mekan', VENUE.id)],
    ['mekân, satış', record('mekan', SHOP)],
    ['bulunamadı', record('yer', 'yok')],
  ],
};

const formOf = (type: RecordType, id: string, isNew: boolean, markVenue = false): SheetTarget => ({
  type,
  id,
  form: { index: 0, isNew, markVenue },
});

// İşaret sayfası açıldığı ekranla birlikte çizilir.
const SHEETS: Case[] = [
  ['işaretsiz kayıt', draw(<JournalScreen />, { journal: emptyJournal, sheet: { type: 'yer', id: PLACE } })],
  ['istekteki kayıt', draw(<JournalScreen />, { sheet: { type: 'yer', id: '23-hazar-golu' } })],
  ['gidilmiş kayıt', draw(<JournalScreen />, { sheet: { type: 'yer', id: PLACE } })],
  ['yeni ziyaret formu', draw(<JournalScreen />, { sheet: formOf('yer', PLACE, true) })],
  [
    'lezzet formu, mekân kutusuyla',
    draw(<JournalScreen />, {
      journal: readyState({ schemaVersion: 2, entries: { [`lezzet:${FOOD}`]: full.entries[`lezzet:${FOOD}`] } }),
      sheet: formOf('lezzet', FOOD, false, true),
    }),
  ],
];

// Tanıtım: gerçek istemciyle, üç adım. Saat her okunuşta ilerler; çift dokunuş koruması beklenmez.
function introSteps(): Case[] {
  let clock = 0;
  const now = () => (clock += 1000);
  const unmount = mount(
    <JournalProvider initialState={emptyJournal}>
      <PrefsProvider initialPrefs={EMPTY_PREFS}>
        <IntroProvider now={now}>
          <JournalScreen />
        </IntroProvider>
      </PrefsProvider>
    </JournalProvider>,
  );
  const steps = strings.intro.steps.map(({ title }): Case => {
    const root = fromFake(page.body);
    const next = page.querySelector('dialog')?.descendants().filter((node) => node.nodeName === 'BUTTON').at(-1);
    if (next?.textContent === strings.intro.next) {
      act(() => void next.dispatch('click'));
    }
    return [title, root];
  });
  unmount();
  return steps;
}
const INTRO = introSteps();

// Ekranın yalnızca bir dokunuştan sonra gelen ya da bugünkü veride karşılığı olmayan parçaları; başlık düzeni taranmaz.
const noop = () => {};
const PARTS: Case[] = [
  [
    'geri yükleme onayı',
    draw(
      <RestoreConfirmPanel backup={summarizeJournal(full)} sourceVersion={1} currentCount={3} working={false} onConfirm={noop} onCancel={noop} />,
    ),
  ],
  ['ziyaret silme onayı', draw(<DeleteVisit isArmed={() => true} now={() => 0} onDelete={noop} initialConfirming />)],
  [
    'kapanan kaydın satırı',
    draw(
      <ul>
        <RecordRow
          to={{ name: 'record', plate: 23, type: 'yer', id: PLACE }}
          name="Ad"
          meta="Kale"
          tags={[{ text: strings.record.statuses['gecici-kapali'], tone: 'accent' }]}
          markable
        />
      </ul>,
    ),
  ],
];

const named = (group: string, cases: Case[]): Case[] => cases.map(([state, root]) => [`${group}: ${state}`, root]);
const FULL: Case[] = [
  ...Object.entries(SCREENS).flatMap(([name, cases]) => named(name, cases)),
  ...named('işaret sayfası', SHEETS),
  ...named('tanıtım', INTRO),
];
const ALL: Case[] = [...FULL, ...named('parça', PARTS)];

// Bir durumun gerçekten beklenen ekranı çizdiğinin kanıtı.
const rootOf = (name: string) => ALL.find(([state]) => state === name)?.[1] as Element;
const texts = (name: string, tag: string) => descendants(rootOf(name)).filter((item) => item.tag === tag).map(textOf);

describe('taranan ekranlar', () => {
  it('durumlar beklenen içeriği çizer: görünüm çipleri, yardım bağlantıları, tanıtım düğmeleri ve formlar taramadadır', () => {
    const { appearance, help } = strings.settings;
    const chips = [appearance.themes, appearance.textSizes, appearance.contrasts].flatMap((names) => Object.values(names));
    for (const state of ['settings: ayarlar okunmadı', 'settings: ayarlar okundu']) {
      expect(texts(state, 'button')).toEqual(expect.arrayContaining([...chips, help.introButton]));
      expect(texts(state, 'a')).toEqual(expect.arrayContaining([help.guideLink, help.faqLink]));
    }
    const lastButtons = INTRO.map(([title]) => texts(`tanıtım: ${title}`, 'button').slice(-2));
    const { skip, next, start } = strings.intro;
    expect(lastButtons).toEqual([[skip, next], [skip, next], [skip, start]]);
    expect(INTRO.map(([title]) => texts(`tanıtım: ${title}`, 'h2').at(-1))).toEqual(strings.intro.steps.map(({ title }) => title));
    expect(texts('işaret sayfası: lezzet formu, mekân kutusuyla', 'label')).toContain(strings.mark.markVenueToo);
    expect(texts('işaret sayfası: yeni ziyaret formu', 'textarea')).toHaveLength(1);
    for (const [state] of SCREENS.nearby) {
      expect(texts(`nearby: ${state}`, 'p'), state).toContain(strings.discover.dailyLabel);
    }
    expect(texts('nearby: süzgeçle boş', 'button')).toContain(strings.search.resetFilters);
    expect(texts('search: süzgeçle sonuç yok', 'button')).toContain(strings.search.resetFilters);
    expect(texts('journal: kaydetme hatası', 'button')).toContain(strings.journal.retrySave);
    expect(texts('journal: geri al çubuğu', 'button')).toContain(strings.undo.action);
    expect(texts('journal: gecikmiş yedek', 'a')).toContain(strings.settings.backup);
    const missing = SCREENS.record.filter(([state]) => texts(`record: ${state}`, 'h1')[0] === strings.record.notFoundTitle);
    expect(missing.map(([state]) => state)).toEqual(['bulunamadı']);
  });
});

// Taramada karşılığı bulunan istisnalar; karşılığı kalmayan listede durmasın.
function usedExceptions(scan: (root: Element, used: Set<string>) => string[]): string[] {
  const used = new Set<string>();
  ALL.forEach(([, root]) => scan(root, used));
  return [...used].sort();
}

describe('dokunma hedefi', () => {
  it.each(ALL)('%s: her düğme, bağlantı ve form alanı en az 44 piksellik hedef sınıfı taşır', (_state, root) => {
    expect(touchProblems(root)).toEqual([]);
  });

  it.each(ALL)('%s: kısa yazılı düğme ve bağlantı en az 44 piksel genişliktedir', (_state, root) => {
    expect(widthProblems(root)).toEqual([]);
  });

  it('en çok beş istisna vardır; her birinin nedeni yazılıdır ve ekranda karşılığı vardır', () => {
    expect(TOUCH_EXCEPTIONS.length).toBeLessThanOrEqual(5);
    for (const { name, reason } of TOUCH_EXCEPTIONS) {
      expect(reason.length, name).toBeGreaterThan(20);
    }
    expect(usedExceptions(touchProblems)).toEqual(TOUCH_EXCEPTIONS.map(({ name }) => name).sort());
  });
});

describe('adlar ve başlıklar', () => {
  it.each(ALL)('%s: adsız düğme, bağlantı, form alanı ve ne gizli ne adlı çizim yok', (_state, root) => {
    expect(nameProblems(root)).toEqual([]);
  });

  it.each(ALL)('%s: tür adı yazıda geçmiyorsa simge türün adını taşır', (_state, root) => {
    expect(kindIconProblems(root)).toEqual([]);
  });

  it('Yakınımda, Ara, Defterim ve mekân satırlarında simge adlıdır', () => {
    for (const state of ['nearby: konum var', 'search: il ve kayıt sonuçları', 'journal: Gittiklerim', 'province: Elazığ mekanlar']) {
      const icons = kindIcons(rootOf(state));
      expect(icons.length, state).toBeGreaterThan(0);
      for (const { icon, kind } of icons) {
        expect(icon.attrs['aria-label'], state).toBe(kind);
      }
    }
  });

  it.each(FULL)('%s: tek h1 vardır, başlık düzeyi atlanmaz', (_state, root) => {
    expect(headingProblems(root)).toEqual([]);
  });
});

describe('yazı boyu', () => {
  it.each(ALL)('%s: yazı taşıyan öğede sabit yükseklik ve satır kırmama yok', (_state, root) => {
    expect(textProblems(root)).toEqual([]);
  });

  it.each(FULL)('%s: alt gezinme etiketleri ölçeklenmeyen yazı boyunu kullanır', (_state, root) => {
    expect(navProblems(root)).toEqual([]);
  });

  it('istisnaların nedeni yazılıdır ve ekranda karşılığı vardır', () => {
    for (const { name, reason } of TEXT_EXCEPTIONS) {
      expect(reason.length, name).toBeGreaterThan(20);
    }
    expect(usedExceptions(textProblems)).toEqual(TEXT_EXCEPTIONS.map(({ name }) => name).sort());
  });
});

describe('taramaların kendisi eksikleri yakalar', () => {
  const scan = (scanner: (root: Element) => string[], markup: string) => scanner(parseMarkup(markup));

  it('hedef sınıfı olmayan öğe; ön ekli ya da içteki öğedeki sınıf sayılmaz', () => {
    for (const name of TOUCH_CLASSES) {
      expect(scan(touchProblems, `<button class="flex ${name}">Aç</button>`)).toEqual([]);
    }
    const bad = [
      '<button class="flex h-8">Aç</button>',
      '<a href="#/"><span class="min-h-touch">Aç</span></a>',
      '<input type="text" class="w-full"/>',
      '<textarea class="p-3"></textarea>',
      '<select class="min-h-touch-minimum"></select>',
      '<label class="flex"><input type="checkbox" class="size-5"/>Kutu</label>',
      '<input type="file" class=""/>',
    ];
    for (const markup of bad) {
      expect(scan(touchProblems, markup), markup).toHaveLength(1);
    }
  });

  it('genişliği yalnızca kısa yazısından gelen düğme ve bağlantı', () => {
    for (const markup of ['<button class="min-h-touch">Yenile</button>', '<a href="#/" class="min-h-touch-min min-w-0"><span>DHA</span></a>']) {
      expect(scan(widthProblems, markup), markup).toHaveLength(1);
    }
    const good = [
      '<button class="min-h-touch min-w-touch-min">Yenile</button>',
      '<button class="min-h-touch px-3.5">5 km</button>',
      '<button class="min-h-touch">Yeniden dene</button>',
    ];
    for (const markup of good) {
      expect(scan(widthProblems, markup), markup).toEqual([]);
    }
  });

  it('adsız öğe ve çizim', () => {
    const bad = [
      '<button><svg aria-hidden="true"></svg></button>',
      '<a href="#/"><span aria-hidden="true">Aç</span></a>',
      '<button aria-labelledby="yok"></button>',
      '<button aria-label=" ">Aç</button>',
      '<input type="search" placeholder="Ara"/>',
      '<svg></svg>',
      '<svg aria-label="Kale"></svg>',
      '<svg role="img"></svg>',
      '<svg role="img" aria-label="Harita"><a href="#/" aria-label="Adana"></a></svg>',
    ];
    for (const markup of bad) {
      expect(scan(nameProblems, markup), markup).toHaveLength(1);
    }
    const good = [
      '<a href="#/"><svg role="img" aria-label="Kale"></svg></a>',
      '<h2 id="b">Başlık</h2><button aria-labelledby="b"></button>',
      '<label for="a">Not</label><textarea id="a"></textarea>',
      '<label><input type="checkbox"/>Kutu</label>',
      '<div aria-hidden="true"><svg></svg></div>',
    ];
    for (const markup of good) {
      expect(scan(nameProblems, markup), markup).toEqual([]);
    }
  });

  it('gizli tür simgesinin türü yazıda yoksa', () => {
    const icon = (attrs: string) => `<svg ${attrs}><path d="${kindIconPath()}"></path></svg>`;
    expect(scan(kindIconProblems, `<a href="#/">${icon('aria-hidden="true"')}<span>Kale · Merkez</span></a>`)).toEqual([]);
    expect(scan(kindIconProblems, `<a href="#/">${icon('aria-hidden="true"')}<span>Merkez</span></a>`)).toHaveLength(1);
    expect(scan(kindIconProblems, `<a href="#/">${icon('role="img" aria-label="Cami"')}<span>Kale</span></a>`)).toHaveLength(1);
  });

  it('eksik, fazla ya da atlanmış başlık', () => {
    const bad = ['<p>Yazı</p>', '<h1>A</h1><h1>B</h1>', '<h2>A</h2><h1>B</h1>', '<h1>A</h1><h3>B</h3>', '<h1>A</h1><dialog><h3>B</h3></dialog>', '<h1>A</h1><dialog><h1>B</h1></dialog>'];
    for (const markup of bad) {
      expect(scan(headingProblems, markup), markup).not.toEqual([]);
    }
    expect(scan(headingProblems, '<h1>A</h1><h2>B</h2><h3>C</h3><h2>D</h2><dialog><h2>E</h2></dialog>')).toEqual([]);
  });

  it('yazıyı kesen ya da taşıran sınıf', () => {
    const bad = ['h-8', 'h-[30px]', 'h-touch', 'max-h-10', 'size-touch', 'supports-[height:1dvh]:max-h-[85dvh]', 'whitespace-nowrap', 'truncate'];
    for (const name of bad) {
      expect(scan(textProblems, `<p class="${name}">Yazı</p>`), name).toHaveLength(1);
    }
    expect(scan(textProblems, '<p style="color:red;height:20px">Yazı</p>')).toHaveLength(1);
    expect(scan(textProblems, '<p class="min-h-touch h-auto">Yazı</p><i class="h-1"></i>')).toEqual([]);
  });
});

function kindIconPath(): string {
  const [{ icon }] = kindIcons(record('yer', PLACE));
  return descendants(icon)[0].attrs.d;
}
