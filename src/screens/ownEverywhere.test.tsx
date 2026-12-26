// Kendi yerin her ekranda atlas kaydı gibi görünür; damgayı, paydalı sayıları, günün kaydını, "Bu ay"ı ve yarışmayı
// değiştirmez. Aynı ekran kendi yeri olan ve olmayan defterle çizilip karşılaştırılır.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { MarkSheetProvider } from '../components/MarkSheet';
import { atlasByPlate } from '../data/atlas/index.ts';
import { provinces } from '../data/provinces';
import { suggestChain } from '../lib/corridor';
import { ownInfoOf, type ImportPoint } from '../lib/import/points';
import { readyState } from '../lib/journal/controller';
import { addVisit, createOwn, createOwnMany, type Journal, type OwnPlace } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL } from '../lib/journal/sampleJournal.testHelper';
import { JournalViewProvider, createJournalViewStore } from '../lib/journalViewState';
import { IDLE_STATE, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { MapViewProvider, createMapViewStore, type CorridorChoices } from '../lib/mapViewState';
import { EMPTY_OWN_FORM, ownInfo } from '../lib/ownForm';
import { EMPTY_PREFS, type Prefs } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import { ProvinceViewProvider, createProvinceViewStore } from '../lib/provinceViewState';
import type { ProvinceSort } from '../lib/provinceSort';
import type { Section } from '../lib/route';
import { DEFAULT_ATLAS_FILTERS, type AtlasFilters } from '../lib/searchFilters';
import { SearchProvider, createSearchStore } from '../lib/searchState';
import { strings } from '../strings';
import { descendants, parseMarkup, textOf, type Element } from './a11yRules.testHelper';
import { CorridorScreen } from './CorridorScreen';
import { ItineraryScreen } from './ItineraryScreen';
import { StopSheet } from './itinerary/StopSheet';
import { JournalScreen } from './JournalScreen';
import { ListScreen } from './ListScreen';
import { ListsScreen } from './ListsScreen';
import { MapScreen } from './MapScreen';
import { NearbyScreen } from './NearbyScreen';
import { PassportScreen } from './PassportScreen';
import { ProvincePassportScreen } from './ProvincePassportScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { ProvincesScreen } from './ProvincesScreen';
import { QuizScreen } from './QuizScreen';
import { RankingScreen } from './RankingScreen';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';
import { StatsScreen } from './StatsScreen';
import { TripsScreen } from './TripsScreen';
import { YearScreen } from './YearScreen';

vi.mock('../data/districts', () => ({ loadDistricts: () => Promise.resolve(null), peekDistricts: () => null }));
vi.useFakeTimers({ now: new Date(2026, 11, 23, 12), toFake: ['Date'] });
afterAll(() => void vi.useRealTimers());

const now = () => new Date(2026, 11, 23, 12);
const [ELAZIG, MALATYA, KONYA] = [23, 44, 42];
const TAG = 'Senin eklediğin';
// Konumlu yer (ziyaretli), konumsuz ve ilçesiz mekân (ziyaretli), istekli konumsuz yer, Konya'da tek kayıt.
const [VINEYARD, BAKERY, SPRING, BENCH] = ['yer:kmja3kb12', 'mekan:kmja3kb13', 'yer:kmja3kb14', 'yer:kmja3kb15'];
const mine: Journal = {
  ...SAMPLE_JOURNAL,
  own: {
    [VINEYARD]: { name: 'Dedemin bağı', province: ELAZIG, district: 'Sivrice', kind: 'doga', lat: 38.44512, lon: 39.3124, note: 'Anahtar komşuda.' },
    [BAKERY]: { name: 'Köşedeki fırın', province: ELAZIG },
    [SPRING]: { name: 'Soğuk pınar', province: MALATYA, kind: 'doga' },
    [BENCH]: { name: 'Sahildeki bank', province: KONYA },
  },
  entries: {
    ...SAMPLE_JOURNAL.entries,
    [VINEYARD]: { visits: [{ date: '2026-12-01', rating: 5 }, { date: '2024-12-23' }] },
    [BAKERY]: { visits: [{ date: '2026-11-30' }, {}] },
    [SPRING]: { wish: '2026-12-20' },
    [BENCH]: { visits: [{ date: '2026-10-06' }] },
  },
};

interface World {
  journal?: Journal;
  location?: { lat: number; lon: number };
  query?: string;
  filters?: Partial<AtlasFilters>;
  corridor?: Partial<CorridorChoices>;
  route?: Prefs['route'];
  map?: number;
  view?: 'list' | 'map';
  wishes?: boolean;
  sort?: ProvinceSort;
  district?: string;
}

function draw(node: ReactNode, { journal = mine, location, query = '', filters = {}, corridor = {}, route, map, view = 'list', wishes = false, sort, district }: World = {}): Element {
  const mapView = createMapViewStore();
  mapView.setMapProvince(map ?? null);
  mapView.setCorridor(corridor);
  mapView.setNearbyView(view);
  mapView.setSectionView('gezilecek', view);
  mapView.setSectionView('mekanlar', view);
  const journalView = createJournalViewStore();
  journalView.setSection(wishes ? 'wished' : 'visited');
  const provinceView = createProvinceViewStore();
  for (const section of ['gezilecek', 'mekanlar'] as const) {
    if (sort) {
      provinceView.setSort(section, sort);
    }
    provinceView.setDistrict(ELAZIG, section, district ?? null);
  }
  const position: LocationState = location ? { ...IDLE_STATE, status: 'ready', position: { ...location, accuracy: 12, at: 0 } } : IDLE_STATE;
  const store = createSearchStore({ query, filters: { ...DEFAULT_ATLAS_FILTERS, ...filters }, rowLimit: Infinity });
  return parseMarkup(
    renderToStaticMarkup(
      <JournalProvider initialState={readyState(journal)}>
        <PrefsProvider initialPrefs={{ ...EMPTY_PREFS, route }}>
          <LocationProvider initialState={position}>
            <SearchProvider store={store}>
              <JournalViewProvider store={journalView}>
                <ProvinceViewProvider store={provinceView}>
                  <MapViewProvider store={mapView}>
                    <MarkSheetProvider>{node}</MarkSheetProvider>
                  </MapViewProvider>
                </ProvinceViewProvider>
              </JournalViewProvider>
            </SearchProvider>
          </LocationProvider>
        </PrefsProvider>
      </JournalProvider>,
    ),
  );
}

const texts = (root: Element, tag: string) => descendants(root).filter((item) => item.tag === tag).map(textOf);
const links = (root: Element) => descendants(root).flatMap(({ tag, attrs }) => (tag === 'a' ? [attrs.href ?? ''] : []));
// Kaydın listedeki satırı; yoksa undefined.
const rowOf = (root: Element, key: string) => {
  const id = key.split(':')[1];
  const link = descendants(root).find(({ tag, attrs }) => tag === 'a' && attrs.href?.endsWith(`/${id}`));
  return link && descendants(link).filter(({ tag }) => tag === 'span').map(textOf);
};
const province = (plate: number, section: Section) => <ProvinceScreen province={provinces[plate - 1]} section={section} />;
const passport = (plate: number) => <ProvincePassportScreen province={provinces[plate - 1]} />;
const record = (plate: number, key: string) => {
  const [type, id] = key.split(':') as ['yer' | 'mekan', string];
  return <RecordScreen province={provinces[plate - 1]} type={type} id={id} />;
};
const NEAR = { lat: 38.45, lon: 39.31 };
// Atlasın Elazığ'daki bir kaydı, bağın yakınında.
const NEIGHBOR = 'yer:23-hazar-golu';

describe('birleşik dizini okuyan ekranlar', () => {
  it('il listeleri: satırın ek bilgisi “Senin eklediğin” ile başlar; ilçesi ve lezzeti olmayan mekânda boş parça yazılmaz', () => {
    expect(rowOf(draw(province(ELAZIG, 'gezilecek')), VINEYARD)).toEqual(expect.arrayContaining(['Dedemin bağı', `${TAG} · Doğa · Sivrice · 2 kez`, 'Anahtar komşuda.']));
    expect(rowOf(draw(province(ELAZIG, 'gezilecek'), { location: NEAR }), VINEYARD)).toEqual(expect.arrayContaining([expect.stringMatching(/^Senin eklediğin · \d+ m · Doğa · Sivrice · 2 kez$/)]));
    expect(rowOf(draw(province(ELAZIG, 'mekanlar')), BAKERY)).toEqual(expect.arrayContaining([`${TAG} · 2 kez`]));
    expect(rowOf(draw(province(ELAZIG, 'gezilecek'), { journal: SAMPLE_JOURNAL }), VINEYARD)).toBeUndefined();
  });

  it('kayıt sayfası', () => {
    expect(texts(draw(record(ELAZIG, VINEYARD)), 'h1')).toEqual(['Dedemin bağı']);
  });

  it('Ara: ad, ilçe ve not eşleşir', () => {
    for (const query of ['dedemin', 'sivrice', 'komşuda']) {
      expect(rowOf(draw(<SearchScreen />, { query }), VINEYARD), query).toEqual(expect.arrayContaining([`${TAG} · Gezilecek · Elazığ · 2 kez`]));
    }
  });

  it('Yakınımda ve haritası', () => {
    const root = draw(<NearbyScreen />, { location: NEAR });
    expect(rowOf(root, VINEYARD)).toEqual(expect.arrayContaining([expect.stringMatching(/^Senin eklediğin · \d+ m · Elazığ · Gezilecek · 2 kez$/)]));
    const total = (journal: Journal) => Number(/(\d+) KAYIT/.exec(textOf(draw(<NearbyScreen />, { journal, location: NEAR })))?.[1]);
    expect(total(mine)).toBe(total(SAMPLE_JOURNAL) + 1);
    const pins = (journal: Journal) => texts(draw(<NearbyScreen />, { journal, location: NEAR, view: 'map' }), 'p').find((line) => /İŞARET/.test(line));
    expect(pins(mine)).toContain(`${total(mine)} KAYIT`);
  });

  it('il haritası ve Harita sekmesindeki sayısı', () => {
    const counted = (journal: Journal) => Number(/haritada (\d+) kayıt/.exec(textOf(draw(<MapScreen />, { journal, map: ELAZIG })))?.[1]);
    expect(counted(mine)).toBe(counted(SAMPLE_JOURNAL) + 1);
    const label = (journal: Journal) => Number(/(\d+) KAYIT/.exec(textOf(draw(province(ELAZIG, 'gezilecek'), { journal, view: 'map' })))?.[1]);
    expect(label(mine)).toBe(label(SAMPLE_JOURNAL) + 1);
  });

  it('Rotam, durak adayları ve Harita ile Defterim’deki rota satırları', () => {
    const route = { stops: [NEIGHBOR, VINEYARD] };
    const root = draw(<ItineraryScreen />, { route });
    expect(textOf(root)).toContain('2 DURAK');
    expect(rowOf(root, VINEYARD)).toEqual(expect.arrayContaining([expect.stringMatching(/^Senin eklediğin · Doğa · Sivrice · .+ sonra · gittim$/)]));
    const wished: Journal = { ...mine, entries: { ...mine.entries, [VINEYARD]: { wish: '2026-12-01' } } };
    const sheet = draw(<StopSheet stops={[]} onAdd={() => {}} onRemove={() => {}} onClosing={() => {}} onClosed={() => {}} />, { journal: wished });
    expect(texts(sheet, 'li').join()).toContain('Dedemin bağı');
    expect(texts(sheet, 'li').join()).not.toContain('Soğuk pınar');
    expect(textOf(draw(<MapScreen />, { route }))).toContain('2 durak');
    expect(textOf(draw(<JournalScreen today={now} />, { route, wishes: true }))).toContain('Rotam (2 durak)');
  });

  it('Yol üstü', () => {
    const corridor = { from: ELAZIG, to: MALATYA, chain: suggestChain(ELAZIG, MALATYA), nearKm: 50 as const };
    expect(rowOf(draw(<CorridorScreen />, { corridor }), VINEYARD)).toEqual(expect.arrayContaining([expect.stringMatching(/^Senin eklediğin · \d+\. km · güzergâhtan .+ · Doğa · 2 kez$/)]));
    expect(rowOf(draw(<CorridorScreen />, { corridor }), BAKERY)).toBeUndefined();
  });

  it('yakındaki kayıtlar, atlas kaydının sayfasında ve kendi yerinin sayfasında', () => {
    expect(rowOf(draw(record(ELAZIG, NEIGHBOR)), VINEYARD)).toEqual(expect.arrayContaining([expect.stringMatching(/^Senin eklediğin · .+ · Elazığ · Gezilecek$/)]));
    const own = draw(record(ELAZIG, VINEYARD));
    expect(rowOf(own, NEIGHBOR)).toBeDefined();
    expect(texts(own, 'a')).toEqual(expect.arrayContaining([expect.stringContaining('Sivrice')]));
  });

  it('Defterim’in sayaçları, listeleri ve “bugün geçmişte”', () => {
    const root = draw(<JournalScreen today={now} />);
    expect(texts(root, 'dd')).toEqual(['67', '44', '5', '16', '1']);
    expect(texts(draw(<JournalScreen today={now} />, { journal: SAMPLE_JOURNAL }), 'dd')).toEqual(['65', '44', '4', '15', '0']);
    expect(textOf(root)).toContain('Senin eklediğin · 2 yıl önce');
    expect(textOf(root)).toContain('Senin eklediğin · Elazığ · Gezilecek · 01.12.2026');
    expect(rowOf(draw(<JournalScreen today={now} />, { wishes: true }), SPRING)).toEqual(expect.arrayContaining([`${TAG} · Malatya · Gezilecek · eklendi 20.12.2026`]));
  });

  it('yıl özeti, yıl çipleri ve hedef', () => {
    const year = (value: number, journal = mine) => draw(<YearScreen year={value} today={now} />, { journal: { ...journal, goals: { 2026: { provinces: 40 } } } });
    const [before, after] = [SAMPLE_JOURNAL, mine].map((journal) => texts(year(2026, journal), 'dd').map(Number));
    expect(after).toEqual([before[0] + 2, before[1], before[2] + 1, before[3] + 3]);
    expect(texts(year(2026), 'button')).toContain('2024');
    expect(texts(year(2026, SAMPLE_JOURNAL), 'button')).not.toContain('2024');
    const goal = (journal: Journal) => Number(/(\d+)\/40/.exec(textOf(year(2026, journal)))?.[1]);
    expect(goal(mine)).toBe(goal(SAMPLE_JOURNAL) + 1);
    expect(textOf(year(2026))).toContain(`${TAG} · 5/5 · Elazığ · 01.12.2026`);
  });

  it('Geziler: bağlı olmayan günler', () => {
    expect(textOf(draw(<TripsScreen />))).toContain('06.10.2026Konya · 1 kayıt');
    expect(textOf(draw(<TripsScreen />, { journal: SAMPLE_JOURNAL }))).not.toContain('Konya');
  });

  it('listeler ve sıralama', () => {
    const listed: Journal = {
      ...mine,
      lists: { lmja3k9z0: { name: 'Bağlar', color: 'pine', items: [VINEYARD, BAKERY] } },
      rankings: { 'yer:doga': [VINEYARD] },
    };
    expect(textOf(draw(<ListsScreen />, { journal: listed }))).toContain('Bağlar2 kayıt · Elazığ');
    expect(textOf(draw(<ListsScreen />, { journal: listed }))).toContain('Kendi yerlerin4 kayıt');
    expect(rowOf(draw(<ListScreen id="lmja3k9z0" />, { journal: listed }), VINEYARD)).toEqual(expect.arrayContaining([`${TAG} · Doğa · Sivrice · 2 kez`]));
    const all = draw(<ListScreen id="kendi-yerlerin" />, { journal: listed });
    expect(textOf(all)).toContain("4 KAYIT · 3'Ü GİDİLMİŞ");
    expect(texts(all, 'h2')).toEqual(['ELAZIĞ', 'KONYA', 'MALATYA']);
    expect(rowOf(draw(<RankingScreen kind={{ kind: 'yer', sub: 'doga' }} />, { journal: listed }), VINEYARD)).toEqual(expect.arrayContaining([`${TAG} · Elazığ · 5/5 · 01.12.2026`]));
  });

  it('il boyaması, “x/81 il”, il pasaport sayfasının geçmişi ve İstatistik’in sayıları', () => {
    const map = draw(<MapScreen />);
    expect(textOf(map)).toContain('16/81');
    expect(descendants(map).some(({ attrs }) => attrs['data-plate'] === String(KONYA) && attrs.class?.includes('fill-accent'))).toBe(true);
    const page = draw(passport(KONYA));
    expect(textOf(page)).toContain('06.10.2026');
    expect(rowOf(page, BENCH)).toEqual(expect.arrayContaining([expect.stringMatching(/^Senin eklediğin · /)]));
    expect(texts(page, 'h2')).toEqual(['DAMGA İÇİN', 'İLK GİDİŞİN', expect.stringMatching(/1/)]);
    const stats = textOf(draw(<StatsScreen />));
    expect(stats).toContain('116 KAYIT · 16 İL');
    expect(stats).toContain('2024');
  });

  it('yarışmanın “Gittiğim iller” sayısı: onuncu il kendi yerinle gelir', () => {
    const nine = Object.fromEntries(Object.entries(SAMPLE_JOURNAL.entries).filter(([key]) => /:(23|44|62|12|21|47|63|58|38)-/.test(key)));
    const locked = (journal: Journal) => textOf(draw(<QuizScreen />, { journal })).includes(strings.quiz.visitedLocked);
    expect(locked({ ...SAMPLE_JOURNAL, entries: nine })).toBe(true);
    expect(locked({ ...mine, entries: { ...nine, [BENCH]: mine.entries[BENCH] } })).toBe(false);
  });
});

describe('yalnızca atlası sayan yerler', () => {
  const same = (node: ReactNode, pick: (root: Element) => unknown, world: World = {}) => {
    const [with_, without] = [mine, SAMPLE_JOURNAL].map((journal) => pick(draw(node, { ...world, journal })));
    expect(with_).toEqual(without);
    return with_;
  };

  it('Pasaport ekranı ve “DAMGA İÇİN” aynen kalır; kendi yerinle boyanan ilde sıfırdır', () => {
    same(<PassportScreen />, textOf);
    const needed = (root: Element) => textOf(root).split('DAMGA İÇİN')[1].split(/İLK GİDİŞİN|Bu ilde/)[0];
    for (const plate of [ELAZIG, MALATYA, KONYA]) {
      same(passport(plate), needed);
    }
    expect(needed(draw(passport(KONYA)))).toBe('Yer0, gereken 5Lezzet0, gereken 3');
  });

  it('il sayfasındaki ilerleme, damga satırı, İller listesi ve Harita’daki “gezilen x/y”', () => {
    for (const plate of [ELAZIG, MALATYA, KONYA]) {
      const header = same(province(plate, 'gezilecek'), (root) => texts(root, 'header')) as string[];
      expect(header.join()).toMatch(/Gezilen \d+\/\d+/);
    }
    same(<ProvincesScreen />, textOf);
    same(<MapScreen />, (root) => /Gezilen [^h]*haritada/.exec(textOf(root))?.[0], { map: ELAZIG });
  });

  it('gruplu listenin başlığındaki “1/3” kendi yerini saymaz; yalnızca kendi yerlerin olan grupta sayı yoktur', () => {
    const headings = (journal: Journal, plate = ELAZIG, section: Section = 'gezilecek', sort: ProvinceSort = 'byKind') => texts(draw(province(plate, section), { journal, sort }), 'h2');
    expect(headings(mine)).toEqual(headings(SAMPLE_JOURNAL));
    const districts = headings(mine, ELAZIG, 'mekanlar', 'byDistrict');
    expect(districts.at(-1)).toBe('İLÇESİ YAZILMAMIŞİlçesi yazılmamış');
    // Paydaların toplamı atlasın Elazığ'daki mekân sayısıdır; fırın sayılmaz.
    const totals = districts.slice(0, -1).map((heading) => Number(/\/(\d+)/.exec(heading)?.[1]));
    expect(totals.reduce((sum, count) => sum + count, 0)).toBe(atlasByPlate[ELAZIG].venues.length);
    expect(rowOf(draw(province(ELAZIG, 'mekanlar'), { sort: 'byDistrict' }), BAKERY)).toBeDefined();
  });

  it('İstatistik’in tür oranları', () => {
    const ratios = (root: Element) => textOf(root).split('YER TÜRLERİ')[1].split('EN ÇOK KAYDIN')[0];
    same(<StatsScreen />, ratios);
  });

  it('yıl özetinin damgaları', () => {
    same(<YearScreen year={2026} today={now} />, (root) => links(root).filter((href) => href.startsWith('#/pasaport/')));
  });

  it('günün kaydı ve “Bu ay”', () => {
    const records = (root: Element) => links(root).filter((href) => /^#\/il\/\d+\/(yer|lezzet)\//.test(href));
    expect(same(<NearbyScreen />, records)).toHaveLength(1);
    expect(same(<SearchScreen />, records)).not.toEqual([]);
  });
});

describe('konumsuz kendi yer', () => {
  const everywhere: Element[] = [
    draw(province(ELAZIG, 'mekanlar'), { location: NEAR }),
    draw(province(ELAZIG, 'mekanlar'), { view: 'map' }),
    draw(province(MALATYA, 'gezilecek'), { location: NEAR }),
    draw(<NearbyScreen />, { location: NEAR }),
    draw(<SearchScreen />, { query: 'fırın', location: NEAR }),
    draw(<JournalScreen today={now} />),
    draw(<ItineraryScreen />, { route: { stops: [BAKERY, SPRING, VINEYARD] } }),
    draw(<ListScreen id="kendi-yerlerin" />),
    draw(<MapScreen />, { map: ELAZIG }),
    draw(record(ELAZIG, BAKERY), { location: NEAR }),
    draw(record(MALATYA, SPRING), { location: NEAR }),
    draw(record(ELAZIG, VINEYARD), { location: NEAR }),
    draw(passport(ELAZIG)),
    draw(<YearScreen year={2026} today={now} />),
  ];

  it('Yakınımda’da ve durakta yoktur; mesafe sırasında sondadır; haritada “haritada yeri olmayanlar” arasında sayılır', () => {
    const nearby = draw(<NearbyScreen />, { location: NEAR });
    expect([rowOf(nearby, BAKERY), rowOf(nearby, SPRING)]).toEqual([undefined, undefined]);
    expect(textOf(draw(<ItineraryScreen />, { route: { stops: [BAKERY, SPRING, VINEYARD] } }))).toContain('1 DURAK');
    const rows = links(draw(province(ELAZIG, 'mekanlar'), { location: NEAR })).filter((href) => href.includes('/mekan/'));
    expect(rows.at(-1)).toBe('#/il/23/mekan/kmja3kb13');
    const missing = (journal: Journal) => Number(/Haritada yeri yok \((\d+)\)/.exec(textOf(draw(province(ELAZIG, 'mekanlar'), { journal, view: 'map' })))?.[1] ?? 0);
    expect(missing(mine)).toBe(missing(SAMPLE_JOURNAL) + 1);
  });

  it('hiçbir ekranda “NaN”, “null” ya da “undefined” yazmaz, boş ayraç kalmaz', () => {
    for (const root of everywhere) {
      expect(textOf(root)).not.toMatch(/NaN|null|undefined/);
      expect(links(root).join(' ')).not.toMatch(/NaN|null|undefined/);
      expect(descendants(root).filter(({ tag }) => tag === 'span').map(textOf).filter((line) => / · $|· ·|^· /.test(line))).toEqual([]);
    }
  });
});

describe('dosyadan eklenen yer', () => {
  const [GARDEN, CAFE] = ['yer:kmja3kb20', 'mekan:kmja3kb21'];
  const point: ImportPoint = { name: 'Tepe çay bahçesi', lat: 38.47, lon: 39.31, province: ELAZIG, district: 'Sivrice', similar: null };
  const visited = (journal: Journal) => addVisit(addVisit(journal, 'yer', GARDEN.slice(4), '2026-12-01'), 'mekan', CAFE.slice(6), '2026-12-01');
  const imported = visited(createOwnMany(SAMPLE_JOURNAL, [GARDEN, CAFE].map((key) => ({ key, info: ownInfoOf(point) as OwnPlace }))));
  // Aynı bilgiler forma elle yazılmış.
  const typed = visited(
    ([['yer', GARDEN], ['mekan', CAFE]] as const).reduce<Journal>(
      (journal, [type, key]) =>
        createOwn(journal, key, ownInfo({ ...EMPTY_OWN_FORM, type, name: 'Tepe çay bahçesi', province: ELAZIG, district: 'Sivrice', coordinates: '38.47000, 39.31000' }) as OwnPlace),
      SAMPLE_JOURNAL,
    ),
  );

  it('Kendi yerlerin’de, ilinde, Ara’da, haritada ve sayılarda vardır', () => {
    const list = draw(<ListScreen id="kendi-yerlerin" />, { journal: imported });
    expect(textOf(list)).toContain("2 KAYIT · 2'Sİ GİDİLMİŞ");
    expect([rowOf(list, GARDEN), rowOf(list, CAFE)]).toEqual([
      expect.arrayContaining(['Tepe çay bahçesi', `${TAG} · Diğer · Sivrice`]),
      expect.arrayContaining(['Tepe çay bahçesi', `${TAG} · Sivrice`]),
    ]);
    expect(rowOf(draw(province(ELAZIG, 'gezilecek'), { journal: imported }), GARDEN)).toBeDefined();
    expect(rowOf(draw(province(ELAZIG, 'mekanlar'), { journal: imported }), CAFE)).toBeDefined();
    expect(rowOf(draw(<SearchScreen />, { journal: imported, query: 'tepe cay' }), GARDEN)).toBeDefined();
    const onMap = (journal: Journal) => Number(/haritada (\d+) kayıt/.exec(textOf(draw(<MapScreen />, { journal, map: ELAZIG })))?.[1]);
    expect(onMap(imported)).toBe(onMap(SAMPLE_JOURNAL) + 2);
    expect(rowOf(draw(<NearbyScreen />, { journal: imported, location: NEAR }), GARDEN)).toBeDefined();
    const counts = (journal: Journal) => texts(draw(<JournalScreen today={now} />, { journal }), 'dd').map(Number);
    const [before, after] = [counts(SAMPLE_JOURNAL), counts(imported)];
    expect(after.slice(0, 3)).toEqual([before[0] + 1, before[1], before[2] + 1]);
  });

  it('bütün ekranlarda elle eklenmiş yerin aynısıdır', () => {
    const corridor = { from: ELAZIG, to: MALATYA, chain: suggestChain(ELAZIG, MALATYA), nearKm: 50 as const };
    const screens: [node: ReactNode, world?: World][] = [
      [<ListScreen id="kendi-yerlerin" />],
      [province(ELAZIG, 'gezilecek')],
      [province(ELAZIG, 'gezilecek'), { sort: 'byDistrict' }],
      [province(ELAZIG, 'mekanlar'), { view: 'map' }],
      [record(ELAZIG, GARDEN)],
      [record(ELAZIG, CAFE), { location: NEAR }],
      [<SearchScreen />, { query: 'sivrice' }],
      [<NearbyScreen />, { location: NEAR }],
      [<MapScreen />, { map: ELAZIG }],
      [<CorridorScreen />, { corridor }],
      [<ItineraryScreen />, { route: { stops: [GARDEN, NEIGHBOR] } }],
      [<JournalScreen today={now} />],
      [<PassportScreen />],
      [passport(ELAZIG)],
      [<StatsScreen />],
      [<YearScreen year={2026} today={now} />],
      [<TripsScreen />],
      [<QuizScreen />],
    ];
    for (const [index, [node, world]] of screens.entries()) {
      expect(textOf(draw(node, { ...world, journal: imported })), `${index}`).toBe(textOf(draw(node, { ...world, journal: typed })));
    }
  });
});

describe('kendi yerinin sayfası', () => {
  const root = draw(record(ELAZIG, VINEYARD), { location: NEAR });

  it('etiketi, notu, uzaklığı, Defter bölümü, listeleri ve “Düzenle”si vardır; kaynak, künye ve “Hata bildir” yoktur', () => {
    const shown = textOf(root);
    for (const part of [TAG, 'Doğa · Sivrice', 'Anahtar komşuda.', 'Kuş uçuşu', 'DEFTER', 'LİSTELERİN', 'YAKINDAKİ KAYITLAR']) {
      expect(shown, part).toContain(part);
    }
    expect(links(root)).toContain('#/yerim/yer/kmja3kb12');
    for (const part of [strings.record.reportIssue, 'Kaynak', 'Doğrulandı', 'doğrulan']) {
      expect(shown, part).not.toContain(part);
    }
    expect(descendants(root).some(({ tag }) => tag === 'footer')).toBe(false);
  });

  it('harita düğmeleri koordinatla açılır; ad yalnızca “geo:” adresindedir; konumsuzda hiçbiri yoktur', () => {
    const outside = (page: Element) => links(page).filter((href) => !href.startsWith('#'));
    expect(outside(root)).toEqual([
      'https://www.google.com/maps/search/?api=1&query=38.44512%2C39.3124',
      'https://www.google.com/maps/dir/?api=1&destination=38.44512%2C39.3124',
      'geo:38.44512,39.3124?q=38.44512,39.3124(Dedemin%20ba%C4%9F%C4%B1)',
    ]);
    expect(outside(draw(record(ELAZIG, BAKERY)))).toEqual([]);
  });

  it('kendi yerinin adı, notu ve konumu hiçbir “Hata bildir” adresinde geçmez', () => {
    // Yakınında kendi yerin olan atlas kaydı.
    const reports = links(draw(record(ELAZIG, NEIGHBOR))).filter((href) => href.includes('/issues/new'));
    expect(reports).toHaveLength(1);
    const text = decodeURIComponent(reports[0]);
    expect(text).toContain('Hazar Gölü');
    expect(text).not.toMatch(/Dedemin|komşuda|38\.44|39\.31/);
  });
});

describe('Ara', () => {
  const found = (filters: Partial<AtlasFilters>, query = 'dedemin') => rowOf(draw(<SearchScreen />, { query, filters }), VINEYARD) !== undefined;

  it('tescil ve pratik süzgeçler seçiliyken çıkmaz; il, ilçe, tür ve durum süzgeçleriyle çıkar', () => {
    expect(found({ province: ELAZIG, district: 'Sivrice', kind: 'yer', placeKind: 'doga', status: 'marked' })).toBe(true);
    for (const filters of [{ registration: 'registered' }, { registration: 'unregistered' }, { thisMonth: true }, { free: true }, { status: 'wished' }, { province: MALATYA }] as const) {
      expect(found(filters), JSON.stringify(filters)).toBe(false);
    }
  });

  it('yalnızca kendi yerinde geçen ilçe süzgeçte kalır', () => {
    // Atlasta Elazığ'ın Arıcak ilçesinde yer yoktur.
    const journal: Journal = { ...mine, own: { ...mine.own, [VINEYARD]: { name: 'Dedemin bağı', province: ELAZIG, district: 'Arıcak' } } };
    expect(rowOf(draw(<SearchScreen />, { journal, filters: { province: ELAZIG, kind: 'yer', district: 'Arıcak' } }), VINEYARD)).toBeDefined();
  });

  it('sonuç yokken ve listenin sonunda “Kendi yerin olarak ekle” vardır; yazmadan önce yoktur', () => {
    const add = strings.ownPlace.addFromSearch;
    expect(texts(draw(<SearchScreen />, { query: 'qqqq' }), 'a')).toContain(add);
    expect(texts(draw(<SearchScreen />, { query: 'dedemin' }), 'a').at(-1)).toBeDefined();
    const main = descendants(draw(<SearchScreen />, { query: 'dedemin' })).find(({ tag }) => tag === 'main') as Element;
    expect(texts(main, 'a').at(-1)).toBe(add);
    expect(texts(draw(<SearchScreen />), 'a')).not.toContain(add);
  });
});

describe('ilçe adları', () => {
  it('formun “Elâzığ Merkez”i atlasın “Merkez”idir: aynı süzgeçte ve grupta', () => {
    const journal: Journal = { ...mine, own: { ...mine.own, [VINEYARD]: { name: 'Dedemin bağı', province: ELAZIG, district: 'Elâzığ Merkez', kind: 'doga' } } };
    expect(rowOf(draw(province(ELAZIG, 'gezilecek'), { journal, district: 'Merkez' }), VINEYARD)).toEqual(expect.arrayContaining([`${TAG} · Doğa · Merkez · 2 kez`]));
    const headings = texts(draw(province(ELAZIG, 'gezilecek'), { journal, sort: 'byDistrict' }), 'h2');
    expect(headings).toEqual(texts(draw(province(ELAZIG, 'gezilecek'), { journal: SAMPLE_JOURNAL, sort: 'byDistrict' }), 'h2'));
  });
});
