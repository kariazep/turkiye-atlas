// Ara'nın araç satırı, Süzgeçler sayfası, seçili süzgeçleri, sonuç grupları, parça parça çizimi ve odağı. Gerçek
// react-dom istemcisi küçük bir DOM taklidiyle çalışır; klavye, taşma ve telefonun açılır listesi telefonda denenir.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, enterAddress, mount, page } from './dom.testHelper';
import { chipClass } from '../components/Chip';
import { selectedFilters } from '../components/filterText';
import { atlasByPlate } from '../data/atlas/index.ts';
import type { AtlasPlace } from '../data/atlas/types';
import { provinces } from '../data/provinces';
import { distanceKm, formatDistance } from '../lib/distance';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { IDLE_STATE, createLocationController, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { closeOpenOverlay } from '../lib/overlay';
import { sectionForType } from '../lib/route';
import { searchAtlas, sortResults } from '../lib/searchCore';
import { DEFAULT_ATLAS_FILTERS, type AtlasFilters } from '../lib/searchFilters';
import {
  INITIAL_SEARCH_STATE,
  ROW_STEP,
  SearchProvider,
  createSearchStore,
  type SearchState,
  type SearchStore,
} from '../lib/searchState';
import { strings } from '../strings';
import {
  classesOf,
  descendants,
  fromFake,
  headingProblems,
  kindIconProblems,
  kindIcons,
  nameProblems,
  textOf,
  textProblems,
  touchProblems,
  widthProblems,
} from './a11yRules.testHelper';
import { SearchScreen } from './SearchScreen';

// Malatya burada önceliği, mevsimi ve pratik bilgisi hiç yazılmamış ildir; ilk yeri ve ilk lezzeti de atlasta artık bulunmayan
// “Diğer” türündedir. Böylece illere içerik eklenmesi testleri kırmaz.
vi.mock('../data/atlas/index.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../data/atlas/index.ts')>();
  const file = original.atlasByPlate[44];
  const places = file.places.map((record, index) => {
    const bare = { ...record, ...(index === 0 && { kind: 'diger' as const }) };
    for (const field of ['priority', 'bestMonths', 'fee', 'museumCard', 'kids', 'access'] as const) {
      delete bare[field];
    }
    return bare;
  });
  const foods = file.foods.map((record, index) => {
    const bare = { ...record, ...(index === 0 && { category: 'diger' as const }) };
    delete bare.priority;
    delete bare.months;
    return bare;
  });
  return { ...original, atlasByPlate: Object.freeze({ ...original.atlasByPlate, 44: { ...file, places, foods } }) };
});

const ELAZIG = 23;
const MALATYA = 44;
const DECEMBER = new Date(2026, 11, 22, 12);
const CENTER = { lat: 38.6748, lon: 39.2225 };
const LOCATED: LocationState = { ...IDLE_STATE, status: 'ready', position: { ...CENTER, accuracy: 12, at: 0 } };
// Gerçek veriye bağlı beklentiler (içerik değişince burası güncellenir).
const REAL = {
  practicalCount: 14,
  placeInfoCount: 8,
  foodInfoCount: 6,
  thisMonth: 'Hazarbaba Kayak Merkezi',
  kofteNames: ['Ekmek Arası Salçalı Köfte', 'Harput Köftesi', 'İçli Köfte'],
  kofteTexts: ["Amca'nın Yeri", 'Balakgazi Tesisleri', 'Elazığ Mutfağı', 'Koçoğlu Restoran'],
  paluDistrict: 'Surp Lusavoriç Kilisesi',
  sourceQuery: 'goturkiye',
};
const ARA = '#/ara';
// Mevsim ve pratik bilgi çipinin okunan adı: ad, eşleşen kayıt sayısı ve ekran okuyucuya söylenen birim.
const practical = (name: string, count: number) =>
  `${strings.search.practicalChip(name, count)}${strings.search.practicalChipSpokenUnit}`;

const filtersOf = (patch: Partial<AtlasFilters>): AtlasFilters => ({ ...DEFAULT_ATLAS_FILTERS, ...patch });

let cleanup: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(DECEMBER);
  page.activeElement = page.body;
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

function Current() {
  const { route } = useNavigation();
  return route.name === 'search' ? <SearchScreen /> : <h1>{route.name}</h1>;
}

function open(state: Partial<SearchState> = {}, location: LocationState = IDLE_STATE, hash = ARA) {
  const store = createSearchStore(state);
  const locate = vi.fn(() => Promise.resolve({ ...CENTER, accuracy: 12, at: 0 }));
  const position = createLocationController({
    source: { check: () => Promise.resolve('granted' as const), locate },
    initialState: location,
  });
  // Açılıştaki izin yoklaması testte yapılmaz.
  position.init = () => Promise.resolve();
  const focused = vi.spyOn(FakeNode.prototype, 'focus');
  const unmount = mount(
    <JournalProvider initialState={readyState(EMPTY_JOURNAL)}>
      <LocationProvider controller={position}>
        <SearchProvider store={store}>
          <NavigationProvider>
            <Current />
          </NavigationProvider>
        </SearchProvider>
      </LocationProvider>
    </JournalProvider>,
    hash,
  );
  cleanup.push(unmount, () => focused.mockRestore());
  return { store, locate };
}

const all = (tag: string, root: FakeNode = page) =>
  root.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const sheet = () => page.querySelector('dialog');
const nameOf = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;

// Sayfa açıkken yalnızca sayfadaki düğmeler (arkasına dokunulamaz).
function button(name: string | RegExp): FakeNode {
  const found = all('button', sheet() ?? page).filter((node) =>
    typeof name === 'string' ? nameOf(node) === name : name.test(nameOf(node)),
  );
  expect(found.map(nameOf), String(name)).toHaveLength(1);
  return found[0];
}

function tapNode(node: FakeNode) {
  return act(async () => {
    node.focus();
    node.dispatch('click');
  });
}
const tap = (name: string | RegExp) => tapNode(button(name));
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));

// Sayfayı açar ve çift dokunuş korumasının süresini geçirir.
async function openSheet() {
  await tap(/^Süzgeçler/);
  vi.setSystemTime(Date.now() + 1000);
}

function picker(label: string, root: FakeNode = page): FakeNode | undefined {
  const id = all('label', root).find((node) => node.textContent === label)?.attributes.get('for');
  return all('select', root).find((node) => node.attributes.get('id') === id);
}
const optionsOf = (label: string) => picker(label)?.options.map((node) => node.textContent);
const chosen = (label: string) =>
  picker(label)?.options.filter((node) => (node as FakeNode & { selected: boolean }).selected).map((node) => node.textContent);

function choose(label: string, text: string) {
  const select = picker(label) as FakeNode & { value?: string };
  const option = select.options.find((node) => node.textContent === text) as FakeNode & { value: string };
  expect(option, text).toBeDefined();
  return act(async () => {
    select.value = option.value;
    select.dispatch('change');
  });
}

const group = (label: string) =>
  all('div', sheet() ?? page).find(
    (node) => node.attributes.get('role') === 'group' && node.attributes.get('aria-label') === label,
  );
const chips = (label: string) => {
  const found = group(label);
  return found ? all('button', found).map((node) => node.textContent) : null;
};
const pressed = (label: string) =>
  all('button', group(label) as FakeNode)
    .filter((node) => node.attributes.get('aria-pressed') === 'true')
    .map((node) => node.textContent);
// Sayfadaki grup başlıkları.
const groupLabels = () =>
  all('p', sheet() as FakeNode)
    .filter((node) => node.attributes.get('class')?.includes('tracking-label'))
    .map((node) => node.textContent);
const showButton = () => all('button', sheet() as FakeNode).at(-1) as FakeNode;

const selectedNames = () =>
  all('button')
    .map((node) => node.attributes.get('aria-label') ?? '')
    .filter((name) => name.endsWith('süzgecini kaldır'));

interface Row {
  name: string | undefined;
  meta: string | undefined;
  extra: string | undefined;
}
const lines = (row: FakeNode, start: string) =>
  row.descendants().find((node) => node.nodeName === 'SPAN' && node.attributes.get('class')?.startsWith(start))?.textContent;
const lists = (): { label: string | undefined; rows: Row[] }[] =>
  all('ul').map((list) => ({
    label: list.attributes.get('aria-label'),
    rows: all('li', list).map((row) => ({
      name: lines(row, 'font-serif'),
      meta: lines(row, 'truncate'),
      extra: lines(row, 'mt-0.5 truncate'),
    })),
  }));
const recordRows = () => lists().filter(({ label }) => label !== strings.search.provincesListLabel).flatMap(({ rows }) => rows);
const labels = () =>
  all('p')
    .filter((node) => node.attributes.get('class')?.includes('tracking-label'))
    .map((node) => node.textContent);
// Kalan sonuç sayısına göre düğmenin yazısı; en çok 60 satır eklenir.
const showMore = (total: number, shown: number) => `${Math.min(ROW_STEP, total - shown)} kayıt daha göster`;
async function showAllRows(total: number) {
  for (let shown = recordRows().length; shown < total; shown = recordRows().length) {
    await tap(showMore(total, shown));
  }
}
const live = () => page.descendants().filter((node) => node.attributes.get('aria-live') === 'polite');
const input = () => page.querySelector('input') as FakeNode;
const isFocused = (node: FakeNode | null) => page.activeElement === node;

const expected = (query: string, patch: Partial<AtlasFilters> = {}) =>
  searchAtlas(query, filtersOf(patch), EMPTY_JOURNAL, 12, atlasByPlate);

describe('düzen ve araç satırı', () => {
  it('sırası: başlık, arama kutusu, “Süzgeçler”, “Sırala”, seçili süzgeçler, sonuçlar', () => {
    open({ query: 'harput', filters: filtersOf({ province: ELAZIG }) });
    const order = page.descendants();
    const at = [page.querySelector('h1'), input(), button(/^Süzgeçler/), picker('Sırala'), button(/kaldır$/), live()[0], all('ul')[0]];
    const positions = at.map((node) => order.indexOf(node as FakeNode));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(page.descendants().filter((node) => node.attributes.has('aria-pressed'))).toEqual([]);
  });

  it('kutunun etiketi, örnek metni ve yönlendirme', () => {
    open();
    expect(all('label')[0].textContent).toBe('Atlasta ara');
    expect(input().attributes.get('placeholder')).toBe('Ad, ilçe ya da bir sözcük');
    expect(page.textContent).toContain('Ad, ilçe, kayıt metni ya da kaynak adı yaz. Türkçe harfleri yazmasan da bulunur.');
    // Sonuç sayısı ve sonuç listesi yok; yalnızca "Bu ay" bölümü.
    expect(labels()).toEqual(['BU AY · ARALIK']);
    expect(lists().map(({ label }) => label)).toEqual(['Bu ay']);
  });

  it('“Süzgeçler” etkin süzgeçlerin sayısını yazar ve sayfayı açar', async () => {
    const { store } = open();
    expect(button('Süzgeçler')).toBeDefined();
    act(() => store.openDistrict(ELAZIG, 'Palu'));
    await tap('Süzgeçler (2)');
    expect(sheet()?.open).toBe(true);
  });

  it('“Sırala” yalnızca koşulu sağlanan seçenekleri sunar; seçim depoya yazılır', async () => {
    const { store } = open({ query: 'kofte' });
    expect(optionsOf('Sırala')).toEqual(['İlgiye göre', 'Ada göre', 'İle göre']);
    expect(chosen('Sırala')).toEqual(['İlgiye göre']);
    await choose('Sırala', 'İle göre');
    expect(store.getState().sort).toBe('province');
    expect(chosen('Sırala')).toEqual(['İle göre']);
    act(() => store.setProvince(ELAZIG));
    expect(optionsOf('Sırala')).toEqual(['İlgiye göre', 'Ada göre', 'Önerilen önce']);
    expect(chosen('Sırala')).toEqual(['İlgiye göre']);
    act(() => store.setProvince(MALATYA));
    expect(optionsOf('Sırala')).toEqual(['İlgiye göre', 'Ada göre']);
  });

  it('“Yakından uzağa” konum bellekteyken vardır; konum silinince etkin sıralama “İlgiye göre” olur, seçim kalır', async () => {
    const { store, locate } = open({ query: 'harput' }, LOCATED);
    expect(optionsOf('Sırala')).toEqual(['İlgiye göre', 'Ada göre', 'Yakından uzağa', 'İle göre']);
    await choose('Sırala', 'Yakından uzağa');
    const results = sortResults(expected('harput'), 'distance', CENTER);
    expect(recordRows().map(({ name }) => name)).toEqual(results.slice(0, ROW_STEP).map(({ hit }) => hit.record.name));
    // Koordinatı olmayanlar sondadır.
    await showAllRows(results.length);
    const metas = recordRows().map(({ meta }) => meta ?? '');
    const [first] = results;
    const { lat, lon } = first.hit.record as { lat: number; lon: number };
    const section = strings.sections[sectionForType(first.hit.type)];
    expect(metas[0]).toBe(`${formatDistance(distanceKm(CENTER, { lat, lon }))} · ${section} · Elazığ`);
    // Koordinatı olmayan kayıtta uzaklık yoktur.
    const foods = metas.filter((meta) => meta.includes('Lezzetler'));
    expect(foods.length).toBeGreaterThan(0);
    expect(foods.every((meta) => meta.startsWith('Lezzetler · '))).toBe(true);
    expect(locate).not.toHaveBeenCalled();
    cleanup.splice(0).forEach((run) => run());
    // Aynı seçim, konumsuz.
    const later = open({ query: 'harput', sort: store.getState().sort });
    expect(chosen('Sırala')).toEqual(['İlgiye göre']);
    expect(lists()[0].label).toBe('Adında geçenler');
    expect(later.store.getState().sort).toBe('distance');
  });
});

describe('Süzgeçler sayfası', () => {
  it('grupların sırası; koşulu sağlanmayan grup ve çip çizilmez', async () => {
    const { store } = open();
    await openSheet();
    expect(groupLabels()).toEqual(['İL VE İLÇE', 'TÜR', 'DURUM', 'TESCİL', 'MEVSİM VE PRATİK BİLGİ']);
    expect(optionsOf('İl')?.slice(0, 2)).toEqual(['Tüm iller', 'Adana']);
    expect(optionsOf('İl')).toHaveLength(provinces.length + 1);
    expect(picker('İlçe')).toBeUndefined();
    expect(chips('Tür')).toEqual(['Hepsi', 'Gezilecek', 'Lezzetler', 'Mekânlar']);
    expect(chips('Durum')).toEqual(['Hepsi', 'Gittim', 'Gitmedim', 'İstiyorum']);
    expect(chips('Tescil')).toEqual(['Hepsi', 'Coğrafi işaretli', 'Menşe adı', 'Mahreç işareti', 'Tescilsiz']);
    await tap('Gezilecek');
    expect(groupLabels()).toEqual(['İL VE İLÇE', 'TÜR', 'YER TÜRÜ', 'DURUM', 'MEVSİM VE PRATİK BİLGİ']);
    await choose('İl', 'Elazığ');
    expect(optionsOf('İlçe')).toEqual(['Tüm ilçeler', 'Ağın', 'Baskil', 'Karakoçan', 'Keban', 'Merkez', 'Palu', 'Sivrice']);
    await tap('Lezzetler');
    // Aralık'ta mevsimi gelen lezzet yoktur; öteki pratik süzgeçler yalnızca yerleri listeler.
    expect(groupLabels()).toEqual(['İL VE İLÇE', 'TÜR', 'LEZZET TÜRÜ', 'DURUM', 'TESCİL']);
    expect(picker('İlçe')).toBeUndefined();
    await tap('Mekânlar');
    expect(groupLabels()).toEqual(['İL VE İLÇE', 'TÜR', 'DURUM']);
    expect(picker('İlçe')).toBeDefined();
    expect(store.getState().filters).toEqual(filtersOf({ province: ELAZIG, kind: 'mekan' }));
  });

  it('Aralık’ta Elazığ’da yalnızca “Bu ay” ve “Ücretsiz” vardır, not kayıt sayısını yazar; Malatya’da grup yoktur', async () => {
    open({ filters: filtersOf({ province: ELAZIG }) });
    await openSheet();
    expect(chips('Mevsim ve pratik bilgi')).toEqual(['Bu ay · 1 kayıt', 'Ücretsiz · 2 kayıt']);
    // "kayıt" sözü yalnızca ekran okuyucu içindir.
    const unit = all('span', sheet() as FakeNode).filter((node) => node.attributes.get('class') === 'sr-only');
    expect(unit.map((node) => node.textContent)).toEqual([' kayıt', ' kayıt']);
    expect(sheet()?.textContent).toContain(`Bu bilgiler ${REAL.practicalCount} kayıtta yazılı.`);
    await choose('İl', 'Malatya');
    expect(chips('Mevsim ve pratik bilgi')).toBeNull();
    expect(sheet()?.textContent).not.toContain('kayıtta yazılı');
  });

  it.each([
    ['Ücretsiz', ({ fee }: AtlasPlace) => fee === 'ucretsiz'],
    ['Müzekart geçer', ({ museumCard }: AtlasPlace) => museumCard === true],
  ])('“%s” içeriği tamamlanmamış illerde de vardır; yalnızca bilgisi öyle yazılan yerleri listeler', async (name, matches) => {
    const places = Object.values(atlasByPlate).flatMap((file) =>
      file.places.filter(matches).map((place) => ({ place, province: provinces[file.province - 1].name })),
    );
    open();
    await openSheet();
    expect(chips('Mevsim ve pratik bilgi')).toContain(practical(name, places.length));
    await tap(practical(name, places.length));
    expect(showButton().textContent).toBe(`${places.length} sonucu göster`);
    const other = places.find(({ province }) => province !== 'Elazığ')?.province ?? '';
    await choose('İl', other);
    expect(pressed('Mevsim ve pratik bilgi')).toEqual([practical(name, places.filter(({ province }) => province === other).length)]);
    await tapNode(showButton());
    await settle();
    const names = places.filter(({ province }) => province === other).map(({ place }) => place.name);
    expect(recordRows().map((row) => row.name).sort()).toEqual(names.sort());
  });

  it('seçili türde kayıt bulmayacak ilçe, tescil ve “Bu ay” çizilmez; not türün kayıtlarını sayar', async () => {
    const { store } = open({ filters: filtersOf({ province: ELAZIG, thisMonth: true }) });
    await openSheet();
    await tap('Gezilecek');
    await choose('İlçe', 'Palu');
    // Sayı ilçe süzgecine bakmaz: kapsam il ve türdür.
    expect(chips('Mevsim ve pratik bilgi')).toEqual([practical('Bu ay', 1), practical('Ücretsiz', 2)]);
    expect(sheet()?.textContent).toContain(`Bu bilgiler ${REAL.placeInfoCount} kayıtta yazılı.`);
    await tap('Mekânlar');
    const districts = new Set(
      expected('', { province: ELAZIG, kind: 'mekan' }).map(({ hit }) => (hit.record as { district: string }).district),
    );
    expect(new Set(optionsOf('İlçe')?.slice(1))).toEqual(districts);
    expect(store.getState().filters).toEqual(filtersOf({ province: ELAZIG, kind: 'mekan' }));
    cleanup.splice(0).forEach((run) => run());
    // Temmuz'da mevsimi gelen lezzet vardır.
    vi.setSystemTime(new Date(2026, 6, 22, 12));
    open({ filters: filtersOf({ province: ELAZIG, kind: 'lezzet' }) });
    await openSheet();
    expect(chips('Mevsim ve pratik bilgi')).toEqual([practical('Bu ay', 3)]);
    expect(sheet()?.textContent).toContain(`Bu bilgiler ${REAL.foodInfoCount} kayıtta yazılı.`);
  });

  it('tek seçimli grupta bir çip açıktır; mevsim ve pratik bilgi çipleri ayrı ayrı açılıp kapanır', async () => {
    const { store } = open({ filters: filtersOf({ province: ELAZIG }) });
    await openSheet();
    await tap('Gitmedim');
    await tap('İstiyorum');
    expect(pressed('Durum')).toEqual(['İstiyorum']);
    const [month, free] = [practical('Bu ay', 1), practical('Ücretsiz', 2)];
    await tap(month);
    await tap(free);
    expect(pressed('Mevsim ve pratik bilgi')).toEqual([month, free]);
    await tap(month);
    expect(pressed('Mevsim ve pratik bilgi')).toEqual([free]);
    expect(store.getState().filters).toEqual(filtersOf({ province: ELAZIG, status: 'wished', free: true }));
  });

  it.each([
    ['yer', 'Yer türü', strings.placeKinds],
    ['lezzet', 'Lezzet türü', strings.foodCategories],
  ] as const)('%s türleri: “Hepsi”, sonra ada göre, “Diğer” sonda; yalnızca ilde bulunanlar; simge gizli', async (kind, label, names) => {
    open({ filters: filtersOf({ kind }) });
    await openSheet();
    const [first, ...rest] = chips(label) ?? [];
    expect(first).toBe('Hepsi');
    expect(rest.at(-1)).toBe('Diğer');
    expect(rest.slice(0, -1)).toEqual(rest.slice(0, -1).sort((a, b) => a.localeCompare(b, 'tr')));
    expect(rest.every((name) => Object.values<string>(names).includes(name))).toBe(true);
    const icons = kindIcons(fromFake(group(label) as FakeNode));
    expect(icons.map(({ kind: name }) => name)).toEqual(rest);
    for (const { icon } of icons) {
      expect(icon.attrs['aria-hidden']).toBe('true');
      expect(icon.parent?.tag).toBe('button');
    }
    await choose('İl', 'Elazığ');
    const field = kind === 'yer' ? 'kind' : 'category';
    const present = expected('', { province: ELAZIG, kind }).map(
      ({ hit }) => (names as Record<string, string>)[(hit.record as unknown as Record<string, string>)[field]],
    );
    expect(new Set(chips(label)?.slice(1))).toEqual(new Set(present));
  });

  it('başlıkla adlandırılmış dialogdur; açılınca odak başlıkta, düğmesiyle kapanınca “Süzgeçler”dedir', async () => {
    open();
    await openSheet();
    const title = page.querySelector('h2') as FakeNode;
    expect(title.textContent).toBe('Süzgeçler');
    expect(sheet()?.attributes.get('aria-labelledby')).toBe(title.attributes.get('id'));
    expect(isFocused(title)).toBe(true);
    await tapNode(showButton());
    await settle();
    expect(sheet()).toBeNull();
    expect(isFocused(button('Süzgeçler'))).toBe(true);
    expect(all('h1')).toHaveLength(1);
  });

  it('Android geri tuşu yalnızca sayfayı kapatır; Esc de kapatır; kapalıyken kayıt kalmaz', async () => {
    open({ query: 'kofte' });
    expect(closeOpenOverlay()).toBe(false);
    await openSheet();
    await act(async () => void expect(closeOpenOverlay()).toBe(true));
    await settle();
    expect(sheet()).toBeNull();
    expect(page.querySelector('h1')?.textContent).toBe('Ara');
    expect(isFocused(button('Süzgeçler'))).toBe(true);
    expect(closeOpenOverlay()).toBe(false);
    await openSheet();
    // Tarayıcı Esc'te dialogu kendisi kapatır.
    await act(async () => sheet()?.close());
    await settle();
    expect(sheet()).toBeNull();
    expect(closeOpenOverlay()).toBe(false);
  });

  it('çift dokunuşun ikincisi sayfada bir şey seçmez ve sayfayı kapatmaz; süre geçince dışına dokunmak kapatır', async () => {
    const { store } = open();
    await tap('Süzgeçler');
    await tap('Lezzetler');
    await tapNode(sheet() as FakeNode);
    expect(store.getState()).toEqual(INITIAL_SEARCH_STATE);
    await settle();
    expect(sheet()).not.toBeNull();
    vi.setSystemTime(Date.now() + 1000);
    await tapNode(sheet() as FakeNode);
    await settle();
    expect(sheet()).toBeNull();
  });

  it('dokununca seçim hemen uygulanır ve düğmedeki sayı güncellenir; sonuç yokken “Sonuç yok” yazar ve yine kapatır', async () => {
    const { store } = open({ query: 'elazığ' });
    await openSheet();
    const records = expected('elazığ').length;
    // İl sonucu da sayılır.
    expect(showButton().textContent).toBe(`${records + 1} sonucu göster`);
    await tap('Lezzetler');
    expect(store.getState().filters.kind).toBe('lezzet');
    expect(showButton().textContent).toBe(`${expected('elazığ', { kind: 'lezzet' }).length} sonucu göster`);
    await tap('Gittim');
    expect(showButton().textContent).toBe('Sonuç yok');
    await tap('Sonuç yok');
    await settle();
    expect(sheet()).toBeNull();
    expect(live()[0].textContent).toBe('0 SONUÇ');
  });

  it('ilçe ile tescil birlikte seçilince sonuç boştur', async () => {
    open({ filters: filtersOf({ province: ELAZIG, district: 'Palu' }) });
    await openSheet();
    expect(showButton().textContent).toBe(`${expected('', { province: ELAZIG, district: 'Palu' }).length} sonucu göster`);
    await tap('Coğrafi işaretli');
    expect(showButton().textContent).toBe('Sonuç yok');
  });

  it('“Sıfırla” süzgeçleri varsayılana döndürür; sorgu ve sıralama kalır, sayfa açık kalır', async () => {
    const { store } = open({ query: 'kofte', sort: 'name', filters: filtersOf({ province: ELAZIG, kind: 'lezzet' }) });
    await openSheet();
    await tap('Sıfırla');
    expect(store.getState()).toEqual({ ...INITIAL_SEARCH_STATE, query: 'kofte', sort: 'name' });
    expect(sheet()?.open).toBe(true);
    expect(chosen('İl')).toEqual(['Tüm iller']);
  });

  it('ilçe notu yalnızca ilçe seçiliyken görünür; il değişince ilçe sıfırlanır', async () => {
    const note = 'İlçe seçilince lezzetler listelenmez.';
    const { store } = open({ filters: filtersOf({ province: ELAZIG }) });
    await openSheet();
    expect(sheet()?.textContent).not.toContain(note);
    await choose('İlçe', 'Merkez');
    expect(sheet()?.textContent).toContain(note);
    await choose('İl', 'Malatya');
    expect(store.getState().filters).toEqual(filtersOf({ province: MALATYA }));
    expect(chosen('İlçe')).toEqual(['Tüm ilçeler']);
    expect(sheet()?.textContent).not.toContain(note);
  });

  it('görünmez olan “Bu ay” listeyi daraltmaz, çipi de çizilmez', () => {
    open({ query: 'kayak', filters: filtersOf({ province: ELAZIG, thisMonth: true }) });
    expect(selectedNames()).toEqual(['Elazığ süzgecini kaldır', 'Bu ay süzgecini kaldır']);
    expect(recordRows().map(({ name }) => name)).toEqual([REAL.thisMonth]);
    cleanup.splice(0).forEach((run) => run());
    // Malatya'da bu ay hiçbir kayıt yok: ay değişip eşleşme kalmadığında da durum budur.
    open({ filters: filtersOf({ province: MALATYA, thisMonth: true }) });
    expect(selectedNames()).toEqual(['Malatya süzgecini kaldır']);
    expect(live()[0].textContent).toBe(`${expected('', { province: MALATYA }).length} SONUÇ`);
  });

  it('erişilebilirlik taramalarından geçer; çipler ortak görünümdedir ve sığmazsa alta geçer', async () => {
    for (const kind of ['yer', 'lezzet', 'all'] as const) {
      open({ query: 'e', filters: filtersOf({ province: ELAZIG, kind, status: 'unmarked' }) });
      await openSheet();
      const root = fromFake(page.body);
      expect(touchProblems(root)).toEqual([]);
      expect(widthProblems(root)).toEqual([]);
      expect(nameProblems(root)).toEqual([]);
      expect(kindIconProblems(root)).toEqual([]);
      expect(headingProblems(root)).toEqual([]);
      expect(textProblems(root)).toEqual([]);
      const dialog = descendants(root).find(({ tag }) => tag === 'dialog')!;
      const toggles = descendants(dialog).filter(({ attrs }) => attrs['aria-pressed'] !== undefined);
      expect(toggles.length).toBeGreaterThan(10);
      for (const chip of toggles) {
        const look = chipClass(chip.attrs['aria-pressed'] === 'true', 'paper-alt');
        const icon = kindIcons(chip).length > 0;
        expect(chip.attrs.class, textOf(chip)).toBe(icon ? `${look} gap-2 [&>svg]:text-current` : look);
        expect(classesOf(chip.parent!)).toContain('flex-wrap');
      }
      cleanup.splice(0).forEach((run) => run());
    }
  });
});

describe('seçili süzgeçler', () => {
  it('sırası sabittir; yazısı seçilen değerdir', () => {
    const everything: AtlasFilters = {
      accessible: true,
      kids: true,
      museumCard: true,
      free: true,
      thisMonth: true,
      registration: 'menşe',
      status: 'unmarked',
      foodCategory: 'yemek',
      placeKind: 'kale',
      kind: 'yer',
      district: 'Palu',
      province: ELAZIG,
    };
    expect(selectedFilters(everything).map(({ name }) => name)).toEqual([
      'Elazığ',
      'Palu',
      'Gezilecek',
      'Kale',
      'Yemek',
      'Gitmedim',
      'Menşe adı',
      'Bu ay',
      'Ücretsiz',
      'Müzekart geçer',
      'Çocukla',
      'Erişilebilir',
    ]);
    expect(selectedFilters(DEFAULT_ATLAS_FILTERS)).toEqual([]);
    const names = (['registered', 'mahreç', 'geleneksel', 'unregistered'] as const).map(
      (registration) => selectedFilters(filtersOf({ registration }))[0].name,
    );
    expect(names).toEqual(['Coğrafi işaretli', 'Mahreç işareti', 'Geleneksel ürün adı', 'Tescilsiz']);
  });

  it('dokununca süzgeç kalkar (ille ilçe, türle alt tür birlikte) ve odak “Süzgeçler” düğmesine geçer', async () => {
    const { store } = open({
      filters: filtersOf({ province: ELAZIG, district: 'Palu', kind: 'yer', placeKind: 'kale', status: 'unmarked' }),
    });
    expect(selectedNames()).toEqual(['Elazığ', 'Palu', 'Gezilecek', 'Kale', 'Gitmedim'].map((name) => `${name} süzgecini kaldır`));
    const chip = button('Palu süzgecini kaldır');
    expect(chip.textContent).toBe('Palu');
    expect(all('svg', chip).map((icon) => icon.attributes.get('aria-hidden'))).toEqual(['true']);
    await tap('Gezilecek süzgecini kaldır');
    expect(store.getState().filters).toEqual(filtersOf({ province: ELAZIG, district: 'Palu', status: 'unmarked' }));
    expect(isFocused(button('Süzgeçler (3)'))).toBe(true);
    await tap('Elazığ süzgecini kaldır');
    expect(selectedNames()).toEqual(['Gitmedim süzgecini kaldır']);
    await tap('Gitmedim süzgecini kaldır');
    expect(isFocused(button('Süzgeçler'))).toBe(true);
    expect(live()[0].textContent).toBe('');
  });

  it('araç satırı ve çipler hedef sınıflıdır; sığmazsa alta geçer', () => {
    open({ query: 'e', filters: filtersOf({ province: ELAZIG, kind: 'yer' }) });
    const root = fromFake(page.body);
    expect([touchProblems(root), textProblems(root), nameProblems(root)]).toEqual([[], [], []]);
    for (const node of [button(/^Süzgeçler/), button('Elazığ süzgecini kaldır')]) {
      expect(node.parentNode?.attributes.get('class')?.split(' ')).toContain('flex-wrap');
    }
  });
});

describe('sonuç grupları ve ek satır', () => {
  it('“İlgiye göre” ve dolu sorguda kaydı olan basamaklar başlıklıdır; öteki sıralamada tek liste, aynı ek satırlarla', async () => {
    open({ query: 'köfte', filters: filtersOf({ province: ELAZIG }) });
    expect(labels()).toEqual(['7 SONUÇ', 'ADINDA GEÇENLER', 'METNİNDE GEÇENLER']);
    const [byName, byText, ...others] = lists();
    expect(others).toEqual([]);
    expect(byName).toEqual({
      label: 'Adında geçenler',
      rows: REAL.kofteNames.map((name) => ({ name, meta: 'Lezzetler · Elazığ', extra: undefined })),
    });
    expect(byText.label).toBe('Metninde geçenler');
    expect(byText.rows.map(({ name }) => name)).toEqual(REAL.kofteTexts);
    for (const { extra } of byText.rows) {
      expect(extra).toMatch(/^Metninde: /);
      expect(extra?.toLocaleLowerCase('tr-TR')).toContain('köfte');
    }
    await choose('Sırala', 'Ada göre');
    expect(labels()).toEqual(['7 SONUÇ']);
    expect(lists().map(({ label }) => label)).toEqual(['Kayıt sonuçları']);
    expect(lists()[0].rows.filter(({ extra }) => extra !== undefined)).toHaveLength(REAL.kofteTexts.length);
  });

  it('ilçe ve kaynak eşleşmesi kendi grubunda, ek satırda ilçe ve kaynak adıyla', () => {
    open({ query: 'palu', filters: filtersOf({ province: ELAZIG }) });
    const district = lists().find(({ label }) => label === 'İlçesi tutanlar');
    expect(labels()).toContain('İLÇESİ TUTANLAR');
    expect(district?.rows.find(({ name }) => name === REAL.paluDistrict)?.extra).toBe('İlçe: Palu');
    cleanup.splice(0).forEach((run) => run());
    open({ query: REAL.sourceQuery });
    expect(labels()).toContain('KAYNAĞI TUTANLAR');
    const source = lists().find(({ label }) => label === 'Kaynağı tutanlar');
    expect(source?.rows).toHaveLength(ROW_STEP);
    for (const { extra } of source?.rows ?? []) {
      expect(extra).toMatch(/^Kaynak: .*goturkiye/i);
    }
  });

  it('il sonuçları en üsttedir; il dışında süzgeç varken yoktur', () => {
    const { store } = open({ query: 'elazığ' });
    expect(labels().slice(0, 3)).toEqual([expect.stringMatching(/ SONUÇ$/), 'İLLER', 'ADINDA GEÇENLER']);
    act(() => store.setSort('name'));
    expect(labels().slice(1)).toEqual(['İLLER', 'KAYITLAR']);
    act(() => store.setKind('mekan'));
    expect(labels()).toHaveLength(1);
  });

  it('boş sorguda süzgeçle tek liste, ek satırsız', () => {
    open({ filters: filtersOf({ province: ELAZIG, kind: 'mekan' }) });
    expect(lists().map(({ label }) => label)).toEqual(['Kayıt sonuçları']);
    expect(recordRows().filter(({ extra }) => extra !== undefined)).toEqual([]);
  });
});

describe('60’ar çizim', () => {
  it('ilk 60 satır ve “daha göster”; dokununca 60 satır eklenir, odak eklenen ilk satırın bağlantısındadır', async () => {
    const { store } = open({ filters: filtersOf({ kind: 'mekan' }) });
    const total = expected('', { kind: 'mekan' }).length;
    expect(total).toBeGreaterThan(ROW_STEP);
    expect(recordRows()).toHaveLength(ROW_STEP);
    expect(live()[0].textContent).toBe(`${total} SONUÇ`);
    await tap(showMore(total, ROW_STEP));
    expect(recordRows()).toHaveLength(Math.min(2 * ROW_STEP, total));
    expect(isFocused(all('li')[ROW_STEP].querySelector('a'))).toBe(true);
    await showAllRows(total);
    expect(recordRows()).toHaveLength(total);
    expect(all('button').filter((node) => /daha göster$/.test(node.textContent))).toEqual([]);
    // Bir kayda gidip dönünce açılmış satırlar kalır, odak alınmaz.
    await tapNode(all('li')[70].querySelector('a') as FakeNode);
    expect(page.querySelector('h1')?.textContent).toBe('record');
    await browserBack(ARA);
    expect(recordRows()).toHaveLength(total);
    expect(isFocused(page.body)).toBe(true);
    act(() => store.setStatus('unmarked'));
    expect(recordRows()).toHaveLength(ROW_STEP);
    // Bütün mekân satırlarını çizdiği için süresi listeyle büyür; yüklü makinede 5 saniyelik varsayılan sınırı aşabiliyor.
  }, 20_000);

  it('sınır gruplar boyunca sayılır, il satırları girmez', async () => {
    open({ query: 'an' });
    const results = sortResults(expected('an'), 'relevance', null);
    expect(results.length).toBeGreaterThan(2 * ROW_STEP);
    const provinceRows = () => lists().find(({ label }) => label === 'İl sonuçları')?.rows.length ?? 0;
    const inProvinces = provinceRows();
    expect(inProvinces).toBeGreaterThan(0);
    expect(recordRows()).toHaveLength(ROW_STEP);
    expect(live()[0].textContent).toBe(`${results.length + inProvinces} SONUÇ`);
    await tap('60 kayıt daha göster');
    expect(recordRows().map(({ name }) => name)).toEqual(results.slice(0, 2 * ROW_STEP).map(({ hit }) => hit.record.name));
    expect(provinceRows()).toBe(inProvinces);
    const added = results[ROW_STEP].hit.record;
    expect(page.activeElement.attributes.get('href')).toContain(added.id);
  });

  it('eklenen ilk satır yeni bir grubun ilk satırı olsa da odağı alır', async () => {
    // Adında geçenleri ilk çizime sığan, bütün sonuçları sığmayan ilk sözcük; atlas büyüyünce sıradakine geçilir.
    const resultsOf = (query: string) => sortResults(expected(query), 'relevance', null);
    const byName = (query: string) => resultsOf(query).filter(({ match }) => match?.tier === 1).length;
    const query = ['köfte', 'kebap', 'peynir', 'tereyağı', 'cevizli'].find((word) => byName(word) < ROW_STEP && resultsOf(word).length > ROW_STEP) ?? '';
    const results = resultsOf(query);
    expect(byName(query)).toBeLessThan(ROW_STEP);
    expect(results.length).toBeGreaterThan(ROW_STEP);
    open({ query });
    await tap(showMore(results.length, ROW_STEP));
    expect(page.activeElement.attributes.get('href')).toContain(results[ROW_STEP].hit.record.id);
  });
});

describe('duyuru', () => {
  it('bölge yazmadan önce de belgededir ve boştur; ilk sonuçla dolar, sayı değişmediyse yeniden yazılmaz', () => {
    const { store } = open();
    const [region, ...others] = live();
    expect(others).toEqual([]);
    expect(region.textContent).toBe('');
    act(() => store.setQuery('kofte'));
    expect(live()[0] === region).toBe(true);
    const before = region.textContent;
    expect(before).toMatch(/^\d+ SONUÇ$/);
    const text = region.descendants().find((node) => node.nodeType === 3) as FakeNode;
    const write = vi.fn();
    Object.defineProperty(text, 'nodeValue', { get: () => before, set: write });
    act(() => store.setQuery('köfte'));
    act(() => store.setSort('name'));
    expect(region.contains(text)).toBe(true);
    expect(write).not.toHaveBeenCalled();
    act(() => store.setQuery(''));
    expect(region.textContent).toBe('');
  });
});

describe('arama kutusunun kendiliğinden odağı', () => {
  // react-dom autoFocus'u öğe takılınca focus() ile verir.
  const opened = (state: Partial<SearchState>) => {
    const result = open(state);
    return { ...result, focused: isFocused(input()) };
  };

  it('yalnızca sorgu boş ve süzgeçler varsayılanken açılınca', () => {
    const cases: [Partial<SearchState>, boolean][] = [
      [{}, true],
      [{ sort: 'name' }, true],
      [{ query: 'kofte' }, false],
      [{ filters: filtersOf({ kind: 'yer' }) }, false],
    ];
    for (const [state, focused] of cases) {
      expect(opened(state).focused, JSON.stringify(state)).toBe(focused);
      cleanup.splice(0).forEach((run) => run());
      page.activeElement = page.body;
    }
  });

  it('il ve ilçeyle açılınca odaklanmaz', () => {
    const store: SearchStore = createSearchStore();
    store.openDistrict(ELAZIG, 'Palu');
    expect(opened(store.getState()).focused).toBe(false);
  });

  it.each([
    ['kayıt', 'Adında geçenler', 'record'],
    ['il', 'İl sonuçları', 'province'],
  ])('%s sonucundan geri dönünce sorgu boş olsa da odaklanmaz; sonraki açılışta odaklanır', async (_name, label, screen) => {
    const { store } = open({ query: 'elazığ' });
    const list = all('ul').find((node) => node.attributes.get('aria-label') === label);
    await tapNode(list?.querySelector('a') as FakeNode);
    expect(page.querySelector('h1')?.textContent).toBe(screen);
    act(() => store.setQuery(''));
    await browserBack(ARA);
    expect(isFocused(input())).toBe(false);
    await browserBack('#/defterim');
    await enterAddress(ARA);
    expect(isFocused(input())).toBe(true);
  });
});
