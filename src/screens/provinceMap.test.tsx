// İl sayfasında Liste ve Harita: görünüm düğmesi, haritadaki kayıtlar, ilçeye inme ve seçimlerin bellekteki ömrü.
// Gerçek react-dom istemcisi küçük DOM taklidiyle çalışır; dokunma ve taşma gerçek cihazda denenir.
import { act, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserBack, mount, page, type FakeNode } from './dom.testHelper';
import { App } from '../App';
import { atlasByPlate } from '../data/atlas';
import { venueCount } from '../data/atlas/atlasCount.testHelper';
import type { AtlasFile } from '../data/atlas/types';
import { createDistrictReader, type DistrictReader } from '../data/districtMap';
import { provinces } from '../data/provinces';
import { turkeyMap } from '../data/turkeyMap';
import { createJournalController, readyState } from '../lib/journal/controller';
import type { JournalRecord } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { IDLE_STATE, createLocationController, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { districtBaseBox, provinceBaseBox, recordPoints } from '../lib/map/items';
import { fitBox, frameFor, type Box } from '../lib/map/view';
import { INITIAL_MAP_VIEW, MapViewProvider, createMapViewStore } from '../lib/mapViewState';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { createPrefsController } from '../lib/prefs/controller';
import { ProvinceViewProvider, createProvinceViewStore } from '../lib/provinceViewState';
import { strings } from '../strings';
import { classesOf, descendants, fromFake, headingProblems, nameProblems, textProblems, touchProblems, widthProblems } from './a11yRules.testHelper';
import { MapScreen } from './MapScreen';
import { ProvinceScreen, SectionList } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';

const files = vi.hoisted(() => ({ reader: undefined as DistrictReader | undefined }));
vi.mock('../data/districts', () => ({
  loadDistricts: (plate: number) => files.reader?.load(plate),
  peekDistricts: (plate: number) => files.reader?.peek(plate),
}));

// Malatya ve Tunceli burada değişmeyen örnek illerdir: atlasa içerik eklenmesi testleri kırmaz.
vi.mock('../data/atlas/index.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../data/atlas/index.ts')>();
  const { MALATYA_SAMPLE, TUNCELI_SAMPLE } = await import('../data/atlas/sampleProvinces.testHelper');
  return { ...original, atlasByPlate: Object.freeze({ ...original.atlasByPlate, 44: MALATYA_SAMPLE, 62: TUNCELI_SAMPLE }) };
});

const MARDIN_VENUES = venueCount(47);
// Mekânlarının hepsinin konumu olan ilk il.
const LOCATED_PLATE = provinces.map(({ plate }) => plate).find((plate) => venueCount(plate).located > 0 && venueCount(plate).unlocated === 0) as number;
// Elazığ, Mardin ve örnek illerin kayıtlarına bağlı beklentiler; mekân sayıları atlastan sayılır.
const DATA = {
  elazig: '27 KAYIT · 6 İŞARET',
  elazigZoomed: '14 KAYIT · 5 İŞARET',
  cluster: '14 kayıt, yaklaş',
  pin: { id: '23-golan-kaplicalari', name: 'Golan Kaplıcaları', label: 'Golan Kaplıcaları, Kaplıca, gitmedim', row: 'Kaplıca · Karakoçan' },
  palu: /^3 KAYIT · \d İŞARET$/,
  paluOption: 'Palu (3)',
  locatedVenues: new RegExp(`^${venueCount(LOCATED_PLATE).total} KAYIT · \\d İŞARET$`),
  mardinVenues: new RegExp(`^${MARDIN_VENUES.located} KAYIT · \\d İŞARET$`),
  mardinTotal: MARDIN_VENUES.total,
  mardinUnlocated: MARDIN_VENUES.unlocated,
  tunceliDistrict: 'Merkez / Ovacık',
  tunceliOption: 'Merkez / Ovacık (1)',
  // Tek mekânının konumu olmayan ilçe (Malatya, Mekânlar).
  emptyOption: 'Battalgazi (1)',
};

const PLACES = '#/il/23/gezilecek';
const FOODS = '#/il/23/lezzetler';
const VENUES = '#/il/23/mekanlar';
const MALATYA = '#/il/44/gezilecek';
const CENTER = { lat: 38.6748, lon: 39.2225 };
const located = (lat = CENTER.lat, lon = CENTER.lon): LocationState => ({
  ...IDLE_STATE,
  status: 'ready',
  position: { lat, lon, accuracy: 12, at: 0 },
});
const elazig = atlasByPlate[23];
const { list, map } = strings.viewToggle;
const { wholeProvince, zoomOut, selectedLabel, empty, districtSource } = strings.mapView;

let cleanup: (() => void)[] = [];
beforeEach(() => {
  files.reader = createDistrictReader({});
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.restoreAllMocks();
});

function Current() {
  const { route } = useNavigation();
  if (route.name === 'map') {
    return <MapScreen />;
  }
  if (route.name !== 'province' && route.name !== 'record') {
    return null;
  }
  const province = provinces[route.plate - 1];
  return route.name === 'province' ? (
    <ProvinceScreen province={province} section={route.section} />
  ) : (
    <RecordScreen province={province} type={route.type} id={route.id} />
  );
}

interface World {
  entries?: Record<string, JournalRecord>;
  location?: LocationState;
  content?: ReactNode;
}

function open(hash: string, { entries = {}, location = IDLE_STATE, content = <Current /> }: World = {}) {
  const adapter = createMemoryAdapter();
  const write = vi.spyOn(adapter, 'writeText');
  const journal = createJournalController({
    storage: createJournalStorage(adapter),
    initialState: readyState({ schemaVersion: 4, entries }),
  });
  const locate = vi.fn(() => Promise.resolve({ ...CENTER, accuracy: 12, at: 0 }));
  const position = createLocationController({
    source: { check: () => Promise.resolve('granted' as const), locate },
    initialState: location,
  });
  position.init = () => Promise.resolve();
  const mapView = createMapViewStore();
  const provinceView = createProvinceViewStore();
  const unmount = mount(
    <JournalProvider controller={journal}>
      <LocationProvider controller={position}>
        <ProvinceViewProvider store={provinceView}>
          <MapViewProvider store={mapView}>
            <NavigationProvider>{content}</NavigationProvider>
          </MapViewProvider>
        </ProvinceViewProvider>
      </LocationProvider>
    </JournalProvider>,
    hash,
  );
  cleanup.push(unmount, journal.dispose);
  return { journal, write, locate, mapView, provinceView };
}

const all = (tag: string) => page.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const nameOf = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
const buttons = () => all('button').map(nameOf);
function button(name: string): FakeNode {
  const node = all('button').find((item) => nameOf(item) === name);
  expect(node, name).toBeDefined();
  return node as FakeNode;
}
const tap = (name: string) =>
  act(async () => {
    const node = button(name);
    node.focus();
    node.dispatch('click');
  });
const focused = () => nameOf(page.activeElement);
const pickerOf = (label: string) => {
  const id = all('label').find((node) => node.textContent === label)?.attributes.get('for');
  return all('select').find((node) => node.attributes.get('id') === id);
};
const chosen = (label: string) =>
  pickerOf(label)?.options.find((node) => (node as FakeNode & { selected?: boolean }).selected)?.textContent;
function choose(label: string, text: string) {
  const select = pickerOf(label) as FakeNode & { value?: string };
  const option = select.options.find((node) => node.textContent === text) as FakeNode & { value: string };
  expect(option, text).toBeDefined();
  return act(async () => {
    select.value = option.value;
    select.dispatch('change');
  });
}
const paragraphs = () => all('p').map((node) => node.textContent);
// Haritanın sayı satırı; harita çizilmiyorsa undefined.
const countLine = () => paragraphs().find((text) => / KAYIT · \d+ İŞARET$/.test(text));
const rows = () => all('li').length;
const toggle = () => page.descendants().find((node) => node.attributes.get('role') === 'group' && nameOf(node) === strings.viewToggle.label);
const pressed = () => toggle()?.childNodes.filter((node) => node.attributes.get('aria-pressed') === 'true').map(nameOf);
const drawing = () => all('svg').find((node) => node.attributes.get('viewbox')?.startsWith('0 0 312'));
const frameHeight = () => drawing()?.attributes.get('viewbox')?.split(' ')[3];
const transform = () => drawing()?.querySelector('g')?.attributes.get('transform');
const outlines = () =>
  (drawing()?.descendants() ?? []).filter((node) => node.attributes.get('class')?.includes('fill-none')).map((node) => node.attributes.get('d'));
const outside = () => [all('header')[0].textContent, all('nav')[0].textContent];
const dots = () => page.descendants().filter((node) => node.attributes.has('data-map-position')).length;

// Beklenen görünüm: verilen kutunun ilin çerçevesine sığdırılmış hâli.
function transformOf(plate: number, box: Box) {
  const all = recordPoints(atlasByPlate[plate].places.map((record) => ({ record })));
  const { x, y, scale } = fitBox(box, frameFor(provinceBaseBox(plate, all)));
  return `matrix(${scale} 0 0 ${scale} ${-x * scale} ${-y * scale})`;
}
const placePoints = (plate: number, district: string) =>
  recordPoints(atlasByPlate[plate].places.filter((place) => place.district === district).map((record) => ({ record })));

const PALU_SHAPE = 'M700 250L760 250L760 290L700 290Z';
const districtFile = (name: string) => ({
  plate: 23,
  source: 'x',
  osmBase: 'x',
  outline: turkeyMap.provinces[22].d,
  districts: [{ name, d: PALU_SHAPE, lx: 730, ly: 270 }],
});

describe('görünüm düğmesi', () => {
  it('Gezilecek ve Mekânlar’da seçim satırındadır, açılışta “Liste” seçilidir; Lezzetler ve “Ne alınır”da yoktur', async () => {
    open(PLACES);
    for (const hash of [PLACES, VENUES]) {
      await browserBack(hash);
      expect(toggle()?.childNodes.map(nameOf), hash).toEqual([list, map]);
      expect(pressed(), hash).toEqual([list]);
      expect(drawing(), hash).toBeUndefined();
    }
    for (const hash of [FOODS, '#/il/23/alinir']) {
      await browserBack(hash);
      expect(toggle(), hash).toBeUndefined();
      expect(rows(), hash).toBeGreaterThan(0);
    }
  });

  it('konumlu kaydı olmayan bölümde yoktur; “Harita” seçilmiş olsa da liste bugünkü gibidir', () => {
    const venues = elazig.venues.map((venue) => ({ ...venue, lat: null, lon: null }));
    const atlas: AtlasFile = { ...elazig, venues };
    const { mapView } = open('', { content: <SectionList plate={23} atlas={atlas} section="mekanlar" /> });
    act(() => mapView.setSectionView('mekanlar', 'map'));
    expect(toggle()).toBeUndefined();
    expect(drawing()).toBeUndefined();
    expect(rows()).toBe(venues.length);
    expect(chosen('Sırala')).toBe('Ada göre');
  });

  it('listelerle aynı, alt satıra geçebilen satırdadır; düğmeler hedef sınıflıdır, yazı büyüyebilir', () => {
    open(PLACES);
    const root = fromFake(page.body);
    const group = descendants(root).find(({ attrs }) => attrs['aria-label'] === strings.viewToggle.label);
    const line = group?.parent?.parent;
    expect(line && classesOf(line)).toContain('flex-wrap');
    expect(line && descendants(line).filter(({ tag }) => tag === 'select')).toHaveLength(2);
    const parts = descendants(root).filter(({ parent }) => parent === group);
    expect(parts).toHaveLength(2);
    for (const part of parts) {
      expect(classesOf(part)).toContain('min-h-touch-min');
      expect(classesOf(part).join(' ')).not.toMatch(/(^| )(h-|w-|size-|whitespace-nowrap|truncate)/);
    }
    for (const scan of [touchProblems, widthProblems, nameProblems, textProblems]) {
      expect(scan(root), scan.name).toEqual([]);
    }
  });
});

describe('Harita ve Liste arasında', () => {
  it('“Harita” listenin yerine haritayı çizer; “İlçe” kalır, “Sırala” gider; odak ve başlıklar yerindedir', async () => {
    open(PLACES);
    await choose('Sırala', 'İlçeye göre');
    const before = { outside: outside(), rows: rows(), headings: all('h2').map((node) => node.textContent) };
    await tap(map);
    expect(pressed()).toEqual([map]);
    expect(focused()).toBe(map);
    expect(countLine()).toBe(DATA.elazig);
    expect(rows()).toBe(0);
    expect(pickerOf('İlçe')).toBeDefined();
    expect(pickerOf('Sırala')).toBeUndefined();
    expect(paragraphs()).not.toContain(strings.sortOrder.byName);
    expect(buttons()).not.toContain(wholeProvince);
    expect(all('h1')).toHaveLength(1);
    expect(headingProblems(fromFake(page.body))).toEqual([]);
    expect(outside()).toEqual(before.outside);

    await tap(list);
    expect(focused()).toBe(list);
    expect(drawing()).toBeUndefined();
    expect(chosen('Sırala')).toBe('İlçeye göre');
    expect(rows()).toBe(before.rows);
    expect(all('h2').map((node) => node.textContent)).toEqual(before.headings);
  });

  it('tek sıralaması olan bölümde de haritada sıra etiketi yoktur', async () => {
    const [base] = elazig.places;
    const places = ['B', 'A'].map((name) => {
      const place = { ...base, id: name, name };
      delete place.priority;
      return place;
    });
    open('', { content: <SectionList plate={23} atlas={{ ...elazig, places }} section="gezilecek" /> });
    expect(paragraphs()).toContain(strings.sortOrder.byName);
    await tap(map);
    expect(paragraphs()).not.toContain(strings.sortOrder.byName);
  });
});

describe('haritadaki kayıtlar', () => {
  it('listenin kayıtlarıdır; ilçe seçimi haritayı da daraltır, sekmeler ve ilerleme değişmez', async () => {
    open(PLACES);
    await tap(map);
    const before = outside();
    await choose('İlçe', DATA.paluOption);
    expect(countLine()).toMatch(DATA.palu);
    expect(outside()).toEqual(before);
    await tap(list);
    expect(rows()).toBe(3);
  });

  it('konumsuz mekânlar ayrıca sayılır, ikisinin toplamı bölümün kayıt sayısıdır; hepsi konumluysa düğme yoktur', async () => {
    open('#/il/47/mekanlar');
    expect(rows()).toBe(DATA.mardinTotal);
    expect(DATA.mardinUnlocated).toBeGreaterThan(0);
    await tap(map);
    expect(countLine()).toMatch(DATA.mardinVenues);
    expect(Number.parseInt(countLine() ?? '', 10) + DATA.mardinUnlocated).toBe(DATA.mardinTotal);
    expect(outside()[0]).toContain(`/${DATA.mardinTotal}`);
    await tap(strings.mapView.unlocated(DATA.mardinUnlocated));
    expect(rows()).toBe(DATA.mardinUnlocated);
    // Başka ilin haritasında açık kalmaz.
    await browserBack('#/il/44/mekanlar');
    expect(button(strings.mapView.unlocated(1)).attributes.get('aria-expanded')).toBe('false');
    await browserBack(`#/il/${LOCATED_PLATE}/mekanlar`);
    expect(countLine()).toMatch(DATA.locatedVenues);
    expect(buttons().filter((name) => name.startsWith('Haritada yeri yok'))).toEqual([]);
  });

  it('seçilen ilçede konumlu kayıt yoksa metin gelir, konumsuz kayıt ve “Tüm il” kalır', async () => {
    open('#/il/44/mekanlar');
    await tap(map);
    await choose('İlçe', DATA.emptyOption);
    expect(paragraphs()).toContain(empty);
    expect(buttons()).toEqual(expect.arrayContaining([wholeProvince, strings.mapView.unlocated(1)]));
  });

  it('bellekteki konum görünümdeyse noktayla çizilir; harita konumu kendisi istemez', async () => {
    const { locate } = open(PLACES);
    await tap(map);
    expect(dots()).toBe(0);
    expect(locate).not.toHaveBeenCalled();
    cleanup.splice(0).forEach((run) => run());

    open(PLACES, { location: located() });
    await tap(map);
    expect(dots()).toBe(1);
    cleanup.splice(0).forEach((run) => run());

    open(PLACES, { location: located(41, 29) });
    await tap(map);
    expect(dots()).toBe(0);
  });
});

describe('ilçeye inme', () => {
  const provinceBox = provinceBaseBox(23, recordPoints(elazig.places.map((record) => ({ record }))));

  it('ilçe çizimi varsa kutu çizimle kayıtların birleşimidir ve ilçe vurgulanır; çerçevenin yüksekliği değişmez', async () => {
    files.reader = createDistrictReader({ './districts/23.json': async () => districtFile('Palu') });
    await files.reader.load(23);
    open(PLACES);
    await tap(map);
    const height = frameHeight();
    expect(transform()).toBe(transformOf(23, provinceBox));
    expect(outlines()).toEqual([turkeyMap.provinces[22].d]);
    await choose('İlçe', DATA.paluOption);
    expect(transform()).toBe(transformOf(23, districtBaseBox([{ d: PALU_SHAPE }], placePoints(23, 'Palu')) as Box));
    expect(outlines()).toEqual([turkeyMap.provinces[22].d, PALU_SHAPE]);
    expect(frameHeight()).toBe(height);
    expect(paragraphs()).toContain(districtSource);
  });

  it('ilin görünümü çizilen il hattına sığar; çerçevenin yüksekliği dosyaya bağlı değildir', async () => {
    open(PLACES);
    await tap(map);
    const height = frameHeight();
    expect(transform()).toBe(transformOf(23, provinceBox));
    cleanup.splice(0).forEach((run) => run());

    // Kaba çokgenden batıya ve güneye taşan hat.
    const outline = 'M640 190L770 190L770 290L640 290Z';
    files.reader = createDistrictReader({ './districts/23.json': async () => ({ ...districtFile('Palu'), outline }) });
    await files.reader.load(23);
    open(PLACES);
    await tap(map);
    expect(transform()).toBe(transformOf(23, { minX: 640, minY: 190, maxX: 770, maxY: 290 }));
    expect(frameHeight()).toBe(height);
  });

  it('dosya yoksa ya da ad eşleşmiyorsa kutu kayıtlarındır, vurgu yoktur', async () => {
    const recordBox = districtBaseBox([], placePoints(23, 'Palu')) as Box;
    open(PLACES);
    await tap(map);
    const height = frameHeight();
    await choose('İlçe', DATA.paluOption);
    expect(transform()).toBe(transformOf(23, recordBox));
    expect(frameHeight()).toBe(height);
    cleanup.splice(0).forEach((run) => run());

    files.reader = createDistrictReader({ './districts/23.json': async () => districtFile('Başka') });
    await files.reader.load(23);
    open(PLACES);
    await tap(map);
    await choose('İlçe', DATA.paluOption);
    expect(transform()).toBe(transformOf(23, recordBox));
    expect(outlines()).toEqual([turkeyMap.provinces[22].d]);

    await browserBack('#/il/62/gezilecek');
    await choose('İlçe', DATA.tunceliOption);
    expect(transform()).toBe(transformOf(62, districtBaseBox([], placePoints(62, DATA.tunceliDistrict)) as Box));
    expect(countLine()).toBe('1 KAYIT · 1 İŞARET');
  });

  it('kaydın ilçe alanı iki ilçe sayıyorsa harita ikisine birden gider ve ikisini de vurgular', async () => {
    const shapes = ['M700 180L720 180L720 200L700 200Z', 'M715 160L745 160L745 178L715 178Z'];
    const districts = ['Tunceli Merkez', 'Ovacık'].map((name, index) => ({ name, d: shapes[index], lx: 718, ly: 170 + 20 * index }));
    const outline = turkeyMap.provinces[61].d;
    files.reader = createDistrictReader({ './districts/62.json': async () => ({ ...districtFile(''), plate: 62, outline, districts }) });
    await files.reader.load(62);
    open('#/il/62/gezilecek');
    await tap(map);
    await choose('İlçe', DATA.tunceliOption);
    const box = districtBaseBox(shapes.map((d) => ({ d })), placePoints(62, DATA.tunceliDistrict)) as Box;
    expect(transform()).toBe(transformOf(62, box));
    expect(outlines()).toEqual([outline, ...shapes]);
    expect(countLine()).toBe('1 KAYIT · 1 İŞARET');
  });

  it('dosya yüklenirken çerçeve boştur; işaretler bir kez, ilçenin yerinde çizilir', async () => {
    let finish = () => {};
    const file = new Promise((resolve) => (finish = () => resolve(districtFile('Palu'))));
    files.reader = createDistrictReader({ './districts/23.json': () => file });
    const { provinceView, mapView } = open(PLACES);
    act(() => {
      provinceView.setDistrict(23, 'gezilecek', 'Palu');
      mapView.setSectionView('gezilecek', 'map');
    });
    const marks = () => buttons().filter((name) => /, (yaklaş|listele|gitmedim)$/.test(name));
    expect(drawing()).toBeUndefined();
    expect(marks()).toEqual([]);
    await act(async () => finish());
    expect(transform()).toBe(transformOf(23, districtBaseBox([{ d: PALU_SHAPE }], placePoints(23, 'Palu')) as Box));
    expect(marks().length).toBeGreaterThan(0);
  });

  it('“Tüm il” ilçe seçiliyken hep durur; yaklaşmayı ve ilçe seçimini kaldırır, odak görünüm düğmesine geçer', async () => {
    open(PLACES);
    await tap(map);
    await choose('İlçe', 'Merkez (14)');
    expect(buttons()).toContain(wholeProvince);
    expect(buttons()).not.toContain(zoomOut);
    await tap(buttons().find((name) => name.endsWith(', yaklaş')) as string);
    expect(buttons()).toContain(zoomOut);
    await tap(wholeProvince);
    expect(chosen('İlçe')).toBe('Tüm ilçeler');
    expect(countLine()).toBe(DATA.elazig);
    expect(buttons()).not.toContain(wholeProvince);
    expect(buttons()).not.toContain(zoomOut);
    expect(focused()).toBe(map);
  });
});

describe('seçili kaydın satırı', () => {
  it('listedeki satırın aynısıdır; konum bellekteyse uzaklığı da yazar', async () => {
    const entries = { [`yer:${DATA.pin.id}`]: { visits: [{ date: '2026-12-01' }, { date: '2026-12-02' }] } };
    for (const location of [IDLE_STATE, located()]) {
      open(PLACES, { entries, location });
      const inList = all('li').find((row) => row.textContent.includes(DATA.pin.name))?.textContent;
      await tap(map);
      await tap(DATA.pin.label.replace('gitmedim', 'gittim'));
      expect(paragraphs()).toContain(selectedLabel);
      expect(all('li').map((row) => row.textContent)).toEqual([inList]);
      expect(inList).toContain(DATA.pin.row);
      expect(/\d km/.test(inList ?? '')).toBe(location !== IDLE_STATE);
      cleanup.splice(0).forEach((run) => run());
    }
  });

  it('kaydı açar; dönünce harita aynı yaklaşma ve seçimdedir', async () => {
    open(PLACES);
    await tap(map);
    await tap(DATA.cluster);
    const pin = buttons().find((name) => name.endsWith(', gitmedim')) as string;
    await tap(pin);
    const link = all('li')[0].querySelector('a') as FakeNode;
    await act(async () => void link.dispatch('click'));
    expect(window.location.hash).toBe(link.attributes.get('href'));
    expect(all('h1')[0].textContent).toBe(pin.split(', ')[0]);
    await browserBack(PLACES);
    expect(countLine()).toBe(DATA.elazigZoomed);
    expect(button(pin).attributes.get('aria-pressed')).toBe('true');
  });
});

describe('seçimlerin ömrü', () => {
  it('görünüm bölüme göredir ve illerde ortaktır; yaklaşma yalnızca kendi ilinde ve bölümündedir', async () => {
    open(PLACES);
    await tap(map);
    await tap(DATA.cluster);
    await browserBack(MALATYA);
    expect(pressed()).toEqual([map]);
    expect(buttons()).not.toContain(zoomOut);
    await browserBack(VENUES);
    expect(pressed()).toEqual([list]);
    await tap(map);
    expect(buttons()).not.toContain(zoomOut);
    await browserBack(PLACES);
    expect(countLine()).toBe(DATA.elazigZoomed);
  });

  it('listeye geçip dönmek ve sıralamayı değiştirmek yaklaşmayı korur', async () => {
    open(PLACES);
    await tap(map);
    await tap(DATA.cluster);
    await tap(list);
    await choose('Sırala', 'Ada göre');
    await tap(map);
    expect(countLine()).toBe(DATA.elazigZoomed);
  });

  it('liste görünümündeyken değişip geri alınan ilçe de yaklaşmayı ve seçimi boşaltır', async () => {
    const { mapView } = open(PLACES);
    for (const [target, isKept] of [
      [DATA.cluster, () => buttons().includes(zoomOut)],
      [DATA.pin.label, () => paragraphs().includes(selectedLabel)],
    ] as const) {
      await tap(map);
      await tap(target);
      expect(isKept(), target).toBe(true);
      await tap(list);
      await choose('İlçe', DATA.paluOption);
      await choose('İlçe', 'Tüm ilçeler');
      await tap(map);
      expect(isKept(), target).toBe(false);
      expect(countLine(), target).toBe(DATA.elazig);
      expect(mapView.getState().zooms['il/23/gezilecek'], target).toMatchObject({ levels: [], selection: null });
      await tap(list);
    }
  });

  it('diske ve adrese yazılmaz; yeni depo boştur', async () => {
    const { write, mapView } = open(PLACES);
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    await tap(map);
    await tap(DATA.cluster);
    expect(mapView.getState().sectionViews).toEqual({ gezilecek: 'map' });
    expect(Object.keys(mapView.getState().zooms)).toEqual(['il/23/gezilecek']);
    for (const spy of [write, replace, push]) {
      expect(spy).not.toHaveBeenCalled();
    }
    expect(createMapViewStore().getState()).toEqual(INITIAL_MAP_VIEW);
  });

  it('uygulama yeniden açılınca “Liste” ve taban görünüm gelir', async () => {
    const prefs = createPrefsController(createMemoryAdapter(), { schemaVersion: 1, introSeen: true });
    const start = () => mount(<App prefsController={prefs} />, PLACES);
    const stop = start();
    await tap(map);
    await tap(DATA.cluster);
    stop();
    cleanup.push(start());
    expect(pressed()).toEqual([list]);
    await tap(map);
    expect(countLine()).toBe(DATA.elazig);
  });
});

describe('Harita sekmesinden gelmek', () => {
  const { openProvinceMap } = strings.map;
  const link = (matches: (node: FakeNode) => boolean) => all('a').find(matches) as FakeNode;
  const byText = () => link((node) => node.textContent === openProvinceMap);
  const onMap = () => link((node) => node.querySelector('path')?.attributes.get('data-plate') === '23');
  const press = (find: () => FakeNode) => act(async () => find().dispatch('click'));
  const address = () => (window as unknown as { location: { hash: string } }).location.hash;

  it.each([
    ['“İl haritasını aç”', byText],
    ['seçili ile yeniden dokunmak', onMap],
  ])('%s il sayfasını Gezilecek’in haritasıyla açar; “Liste”ye dönülmüş olsa da yeniden harita gelir', async (_name, opening) => {
    open('#/harita');
    await press(onMap);
    expect(address()).toBe('#/harita');
    await press(opening);
    expect(address()).toBe('#/il/23');
    expect(all('h1').map((node) => node.textContent)).toEqual(['Elazığ']);
    expect(pressed()).toEqual([map]);
    expect(countLine()).toBe(DATA.elazig);
    expect(drawing()).toBeDefined();
    expect(all('nav')[0].childNodes.filter((node) => node.attributes.get('aria-pressed') === 'true').map(nameOf)).toEqual([
      strings.sections.gezilecek,
    ]);

    await tap(list);
    expect(drawing()).toBeUndefined();
    await browserBack('#/harita');
    await press(opening);
    expect(pressed()).toEqual([map]);
    expect(countLine()).toBe(DATA.elazig);
  });
});
