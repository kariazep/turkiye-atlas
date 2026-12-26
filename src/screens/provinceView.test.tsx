// İl sayfasının ilçe ve sıralama seçimi, başlıklı listesi ve seçimlerin bellekteki ömrü. Gerçek react-dom istemcisi
// küçük bir DOM taklidiyle çalışır; telefonun açılır listesi ve taşma gerçek cihazda denenir.
import { act, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserBack, mount, page, type FakeNode } from './dom.testHelper';
import { App } from '../App';
import { atlasByPlate } from '../data/atlas/index.ts';
import { getAtlas, sortByName } from '../data/atlas/lookup';
import { VENUE_KINDS, type AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { sortByDistance } from '../lib/distance';
import { createJournalController, readyState, type JournalController } from '../lib/journal/controller';
import type { JournalRecord } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { IDLE_STATE, createLocationController, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { createPrefsController } from '../lib/prefs/controller';
import { INITIAL_PROVINCE_VIEW, ProvinceViewProvider, createProvinceViewStore } from '../lib/provinceViewState';
import { strings } from '../strings';
import {
  classesOf,
  descendants,
  fromFake,
  headingProblems,
  kindIconProblems,
  nameProblems,
  textOf,
  textProblems,
  touchProblems,
} from './a11yRules.testHelper';
import { ProvinceScreen, SectionList } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';

// Malatya ve Tunceli burada değişmeyen örnek illerdir: atlasa içerik eklenmesi testleri kırmaz.
vi.mock('../data/atlas/index.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../data/atlas/index.ts')>();
  const { MALATYA_SAMPLE, TUNCELI_SAMPLE } = await import('../data/atlas/sampleProvinces.testHelper');
  return { ...original, atlasByPlate: Object.freeze({ ...original.atlasByPlate, 44: MALATYA_SAMPLE, 62: TUNCELI_SAMPLE }) };
});

const NOW = new Date(2026, 11, 22, 12);
const atlas = getAtlas(23, atlasByPlate) as AtlasFile;
const CENTER = { lat: 38.6748, lon: 39.2225 };
const LOCATED: LocationState = { ...IDLE_STATE, status: 'ready', position: { ...CENTER, accuracy: 12, at: 0 } };
const [PALU_VISITED, PALU_WISHED] = sortByName(atlas.places.filter(({ district }) => district === 'Palu'));
const ENTRIES: Record<string, JournalRecord> = {
  [`yer:${PALU_VISITED.id}`]: { visits: [{ date: '2026-12-01' }, { date: '2026-12-02' }] },
  [`yer:${PALU_WISHED.id}`]: { wish: '2026-12-02' },
};

const PLACES = '#/il/23/gezilecek';
const FOODS = '#/il/23/lezzetler';
const VENUES = '#/il/23/mekanlar';
const MALATYA_PLACES = '#/il/44/gezilecek';

let cleanup: (() => void)[] = [];

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

function Current() {
  const { route } = useNavigation();
  if (route.name !== 'province' && route.name !== 'record') {
    return null;
  }
  const province = provinces[route.plate - 1] as Province;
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

// Uygulamanın kabuğu gibi: defter, konum, il sayfası durumu, gezinme ve geçerli ekran.
function open(hash: string, { entries = {}, location = IDLE_STATE, content = <Current /> }: World = {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  const adapter = createMemoryAdapter();
  const write = vi.spyOn(adapter, 'writeText');
  const journal: JournalController = createJournalController({
    storage: createJournalStorage(adapter, () => NOW),
    now: () => NOW,
    initialState: readyState({ schemaVersion: 4, entries }),
  });
  const locate = vi.fn(() => Promise.resolve({ ...CENTER, accuracy: 12, at: 0 }));
  const position = createLocationController({
    source: { check: () => Promise.resolve('granted' as const), locate },
    initialState: location,
  });
  // Açılıştaki izin yoklaması testte yapılmaz; konumu yalnızca testin kendisi ister.
  position.init = () => Promise.resolve();
  const store = createProvinceViewStore();
  const unmount = mount(
    <JournalProvider controller={journal}>
      <LocationProvider controller={position}>
        <ProvinceViewProvider store={store}>
          <NavigationProvider>{content}</NavigationProvider>
        </ProvinceViewProvider>
      </LocationProvider>
    </JournalProvider>,
    hash,
  );
  cleanup.push(() => {
    unmount();
    journal.dispose();
  });
  return { store, write, locate, position };
}

const all = (tag: string) => page.descendants().filter((node) => node.nodeName === tag.toUpperCase());

function picker(label: string): FakeNode | undefined {
  const id = all('label').find((node) => node.textContent === label)?.attributes.get('for');
  return all('select').find((node) => node.attributes.get('id') === id);
}
const optionsOf = (label: string) => picker(label)?.options.map((node) => node.textContent);
const selectedOf = (label: string) =>
  picker(label)?.options.filter((node) => (node as FakeNode & { selected?: boolean }).selected).map((node) => node.textContent);

// Açılır listede yazısıyla seçim.
function choose(label: string, text: string) {
  const select = picker(label) as FakeNode & { value?: string };
  const option = select.options.find((node) => node.textContent === text);
  expect(option, text).toBeDefined();
  return act(async () => {
    select.value = (option as FakeNode & { value: string }).value;
    select.dispatch('change');
  });
}

const rowName = (row: FakeNode) => row.descendants().find((node) => node.attributes.get('class')?.startsWith('font-serif text-item'))?.textContent;
const lists = () =>
  all('ul').map((list) => ({
    label: list.attributes.get('aria-label'),
    names: list.descendants().filter((node) => node.nodeName === 'LI').map(rowName),
  }));
// Görünen başlık ve ekran okuyucunun okuduğu.
const groupTitles = () =>
  all('h2').map((title) => {
    const [visible, spoken] = title.childNodes;
    expect(visible.attributes.get('aria-hidden')).toBe('true');
    expect(spoken.attributes.get('class')).toBe('sr-only');
    return [visible.textContent, spoken.textContent];
  });
const orderLabels = () => all('p').map((node) => node.textContent).filter((text) => /^(ADA GÖRE|YAKINDAN UZAĞA)$/.test(text));
const placeNames = (items: { name: string }[]) => sortByName(items).map(({ name }) => name);

describe('seçim satırı', () => {
  it('Gezilecek, Lezzetler ve Mekânlar kendi seçeneklerini gösterir; sıra etiketi çizilmez', async () => {
    open(PLACES);
    expect(optionsOf('İlçe')).toEqual([
      'Tüm ilçeler',
      'Ağın (2)',
      'Baskil (3)',
      'Karakoçan (1)',
      'Keban (2)',
      'Merkez (14)',
      'Palu (3)',
      'Sivrice (2)',
    ]);
    expect(optionsOf('Sırala')).toEqual(['Ada göre', 'İlçeye göre', 'Türe göre', 'Önerilen önce']);
    expect(selectedOf('İlçe')).toEqual(['Tüm ilçeler']);
    expect(selectedOf('Sırala')).toEqual(['Ada göre']);
    expect(orderLabels()).toEqual([]);
    await browserBack(FOODS);
    expect(picker('İlçe')).toBeUndefined();
    expect(optionsOf('Sırala')).toEqual(['Ada göre', 'Türe göre', 'Önerilen önce']);
    await browserBack(VENUES);
    const venuesIn = (name: string) => atlas.venues.filter(({ district }) => district === name).length;
    expect(optionsOf('İlçe')).toEqual(['Tüm ilçeler', `Keban (${venuesIn('Keban')})`, `Merkez (${venuesIn('Merkez')})`]);
    expect(optionsOf('Sırala')).toEqual(['Ada göre', 'İlçeye göre', 'Türe göre']);
    await browserBack('#/il/62/gezilecek');
    expect(optionsOf('İlçe')).toEqual(expect.arrayContaining(['Merkez / Ovacık (1)', 'Merkez / Pülümür (1)']));
    await choose('Sırala', 'İlçeye göre');
    expect(lists().map(({ label }) => label)).toEqual(
      expect.arrayContaining(['Gezilecek, Merkez / Ovacık', 'Gezilecek, Merkez / Pülümür']),
    );
  });

  it('tek seçenek kalan listede ve "Ne alınır"da seçim satırı yoktur, bugünkü etiket kalır', () => {
    const [base] = atlas.places;
    const places = ['B', 'A'].map((name) => {
      const place = { ...base, id: name, name };
      delete place.priority;
      return place;
    });
    open('', { content: <SectionList plate={23} atlas={{ ...atlas, places }} section="gezilecek" /> });
    expect(all('select')).toEqual([]);
    expect(orderLabels()).toEqual(['ADA GÖRE']);
    expect(lists()).toEqual([{ label: 'Gezilecek', names: ['A', 'B'] }]);
    cleanup.splice(0).forEach((run) => run());
    open('#/il/23/alinir');
    expect(all('select')).toEqual([]);
    expect(orderLabels()).toEqual(['ADA GÖRE']);
  });

  it('listeler görünen etiketli ve hedef sınıflıdır; satır sığmazsa alta geçer', () => {
    open(PLACES);
    const root = fromFake(page.body);
    const selects = descendants(root).filter(({ tag }) => tag === 'select');
    expect(selects).toHaveLength(2);
    for (const select of selects) {
      expect(classesOf(select)).toEqual(expect.arrayContaining(['min-h-touch-min', 'max-w-full']));
      const label = select.parent?.children[0];
      expect(typeof label === 'object' && classesOf(label)).not.toContain('sr-only');
      expect(select.parent?.parent && classesOf(select.parent.parent)).toContain('flex-wrap');
    }
    expect(textProblems(root)).toEqual([]);
    expect(touchProblems(root)).toEqual([]);
    expect(nameProblems(root)).toEqual([]);
  });

  it('ilçe seçilince yalnızca o ilçe listelenir; sekmeler ve ilerleme değişmez, "Tüm ilçeler" geri getirir', async () => {
    open(PLACES, { entries: ENTRIES });
    const outside = () => [all('header')[0].textContent, all('nav')[0].textContent];
    const before = { outside: outside(), lists: lists() };
    await choose('İlçe', 'Palu (3)');
    expect(lists()).toEqual([
      { label: 'Gezilecek', names: placeNames(atlas.places.filter(({ district }) => district === 'Palu')) },
    ]);
    expect(selectedOf('İlçe')).toEqual(['Palu (3)']);
    expect(outside()).toEqual(before.outside);
    await choose('İlçe', 'Tüm ilçeler');
    expect(lists()).toEqual(before.lists);
  });
});

describe('başlıklı liste', () => {
  it('ilçeye göre: her ilçe kendi adlı listesidir; sayaç yalnızca ziyareti olan kaydı sayar', async () => {
    open(PLACES, { entries: ENTRIES });
    await choose('Sırala', 'İlçeye göre');
    expect(groupTitles()).toEqual([
      ['AĞIN · 0/2', 'Ağın: 2 kayıt, 0 işaretli'],
      ['BASKİL · 0/3', 'Baskil: 3 kayıt, 0 işaretli'],
      ['KARAKOÇAN · 0/1', 'Karakoçan: 1 kayıt, 0 işaretli'],
      ['KEBAN · 0/2', 'Keban: 2 kayıt, 0 işaretli'],
      ['MERKEZ · 0/14', 'Merkez: 14 kayıt, 0 işaretli'],
      ['PALU · 1/3', 'Palu: 3 kayıt, 1 işaretli'],
      ['SİVRİCE · 0/2', 'Sivrice: 2 kayıt, 0 işaretli'],
    ]);
    expect(lists()).toEqual(
      ['Ağın', 'Baskil', 'Karakoçan', 'Keban', 'Merkez', 'Palu', 'Sivrice'].map((name) => ({
        label: `Gezilecek, ${name}`,
        names: placeNames(atlas.places.filter(({ district }) => district === name)),
      })),
    );
  });

  it('önerilen önce ve türe göre başlıkları; önceliği yazılmamışlar "ÖTEKİLER"', async () => {
    open(PLACES);
    await choose('Sırala', 'Önerilen önce');
    expect(groupTitles().map(([visible]) => visible)).toEqual(['MUTLAKA · 0/5', 'VAKİT VARSA · 0/14', 'MERAKLISINA · 0/8']);
    await browserBack(VENUES);
    await choose('Sırala', 'Türe göre');
    // Mekânların hepsinin türü yazılıdır: tür sırasında, kaydı olmayan türün başlığı yok.
    expect(groupTitles().map(([visible]) => visible.split(' · ')[0])).toEqual(
      ['KEBAPÇI', 'LOKANTA', 'KÖFTECİ', 'BALIK LOKANTASI', 'TATLICI', 'FIRIN', 'YÖRESEL ÜRÜN'],
    );
    const kinds = VENUE_KINDS.map((kind) => ({ kind, items: atlas.venues.filter((venue) => venue.kind === kind) })).filter(({ items }) => items.length > 0);
    expect(groupTitles().map(([visible]) => visible.split(' · ')[1])).toEqual(kinds.map(({ items }) => `0/${items.length}`));
    expect(lists()).toEqual(kinds.map(({ kind, items }) => ({ label: `Mekânlar, ${strings.venueKinds[kind]}`, names: placeNames(items) })));
    expect(strings.province.groupLabel(strings.province.otherPriority, 0, 2)).toBe('ÖTEKİLER · 0/2');
  });

  it('satırlar düz listedekilerle aynıdır', async () => {
    open(PLACES, { entries: ENTRIES });
    const rows = () =>
      Object.fromEntries(
        descendants(fromFake(page.body))
          .filter(({ tag }) => tag === 'li')
          .map((row) => [descendants(row).find(({ tag }) => tag === 'a')?.attrs.href, [textOf(row), descendants(row).map(({ attrs }) => attrs.class)]]),
      );
    const flat = rows();
    await choose('Sırala', 'Türe göre');
    expect(rows()).toEqual(flat);
  });

  it('erişilebilirlik kurallarından geçer: tek h1, düzey atlanmaz, adlar ve hedefler tam', async () => {
    open(PLACES, { entries: ENTRIES });
    for (const sort of ['İlçeye göre', 'Türe göre', 'Önerilen önce']) {
      await choose('Sırala', sort);
      const root = fromFake(page.body);
      expect(descendants(root).filter(({ tag }) => tag === 'h2').length, sort).toBeGreaterThan(1);
      for (const scan of [headingProblems, nameProblems, kindIconProblems, touchProblems, textProblems]) {
        expect(scan(root), `${sort}: ${scan.name}`).toEqual([]);
      }
    }
  });

  it('ilçe süzgeciyle tek grup çizilir; seçenekler süzülmemiş listeye bakar', async () => {
    open(PLACES);
    const sorts = optionsOf('Sırala');
    const districts = optionsOf('İlçe');
    await choose('Sırala', 'İlçeye göre');
    // Karakoçan'da tek kayıt, dolayısıyla tek tür vardır.
    await choose('İlçe', 'Karakoçan (1)');
    expect(groupTitles().map(([visible]) => visible)).toEqual(['KARAKOÇAN · 0/1']);
    expect(optionsOf('Sırala')).toEqual(sorts);
    expect(optionsOf('İlçe')).toEqual(districts);
  });
});

describe('seçimlerin ömrü', () => {
  it('sıralama seçimi illerde ortaktır; sunulmayan ilde açılış sırası kullanılır, seçim silinmez', async () => {
    open(PLACES);
    await choose('Sırala', 'Önerilen önce');
    await browserBack(MALATYA_PLACES);
    expect(selectedOf('Sırala')).toEqual(['Ada göre']);
    expect(all('h2')).toEqual([]);
    await browserBack(PLACES);
    expect(selectedOf('Sırala')).toEqual(['Önerilen önce']);
    await choose('Sırala', 'İlçeye göre');
    await browserBack(MALATYA_PLACES);
    expect(selectedOf('Sırala')).toEqual(['İlçeye göre']);
    // Seçim bölüme göredir.
    await browserBack(FOODS);
    expect(selectedOf('Sırala')).toEqual(['Ada göre']);
  });

  it('ilçe seçimi yalnızca kendi ilinde ve bölümündedir; kayda gidip dönünce ikisi de korunur', async () => {
    open(PLACES);
    await choose('İlçe', 'Merkez (14)');
    await choose('Sırala', 'Türe göre');
    await browserBack(VENUES);
    expect(lists()[0].names).toHaveLength(atlas.venues.length);
    await browserBack('#/il/62/gezilecek');
    expect(selectedOf('İlçe')).toEqual(['Tüm ilçeler']);
    await browserBack(`#/il/23/yer/${PALU_VISITED.id}`);
    expect(picker('Sırala')).toBeUndefined();
    await browserBack(PLACES);
    expect(selectedOf('İlçe')).toEqual(['Merkez (14)']);
    expect(selectedOf('Sırala')).toEqual(['Türe göre']);
  });

  it('diske ve adrese yazılmaz; yeni depo boştur', async () => {
    const { store, write } = open(PLACES);
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    const address = window.location.hash;
    await choose('İlçe', 'Palu (3)');
    await choose('Sırala', 'İlçeye göre');
    expect(store.getState()).toEqual({ sorts: { gezilecek: 'byDistrict' }, districts: { '23/gezilecek': 'Palu' } });
    expect(write).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(window.location.hash).toBe(address);
    expect(createProvinceViewStore().getState()).toEqual(INITIAL_PROVINCE_VIEW);
    expect(INITIAL_PROVINCE_VIEW).toEqual({ sorts: {}, districts: {} });
  });

  it('uygulamada kayda gidip dönünce korunur, uygulama yeniden açılınca unutulur', async () => {
    const prefs = createPrefsController(createMemoryAdapter(), { schemaVersion: 1, introSeen: true });
    const start = () => mount(<App prefsController={prefs} />, PLACES);
    const stop = start();
    await choose('İlçe', 'Palu (3)');
    await choose('Sırala', 'İlçeye göre');
    await browserBack(`#/il/23/yer/${PALU_VISITED.id}`);
    await browserBack(PLACES);
    expect(selectedOf('İlçe')).toEqual(['Palu (3)']);
    expect(selectedOf('Sırala')).toEqual(['İlçeye göre']);
    stop();
    cleanup.push(start());
    expect(selectedOf('İlçe')).toEqual(['Tüm ilçeler']);
    expect(selectedOf('Sırala')).toEqual(['Ada göre']);
  });

  it('listede olmayan ilçe seçili kalmışsa liste daralmaz', () => {
    const { store } = open(PLACES);
    act(() => store.setDistrict(23, 'gezilecek', 'Yok'));
    expect(selectedOf('İlçe')).toEqual(['Tüm ilçeler']);
    expect(lists()[0].names).toHaveLength(atlas.places.length);
  });
});

describe('konum sonradan gelince', () => {
  const nearestFirst = sortByDistance(atlas.places, CENTER).map(({ item }) => item.name);

  it('seçim yapılmamışsa liste yakından uzağa döner; il sayfası konumu kendisi istemez', async () => {
    const { position, locate } = open(PLACES);
    expect(lists()[0].names).toEqual(placeNames(atlas.places));
    expect(locate).not.toHaveBeenCalled();
    await act(async () => void (await position.request()));
    expect(optionsOf('Sırala')).toEqual(['Yakından uzağa', 'Ada göre', 'İlçeye göre', 'Türe göre', 'Önerilen önce']);
    expect(selectedOf('Sırala')).toEqual(['Yakından uzağa']);
    expect(lists()).toEqual([{ label: 'Gezilecek', names: nearestFirst }]);
  });

  it('seçim yapılmışsa seçim kalır', async () => {
    const { position } = open(PLACES);
    await choose('Sırala', 'Önerilen önce');
    await act(async () => void (await position.request()));
    expect(selectedOf('Sırala')).toEqual(['Önerilen önce']);
    expect(all('h2')).toHaveLength(3);
  });

  it('konumla açılan listede "Ada göre" seçilebilir', async () => {
    open(PLACES, { location: LOCATED });
    expect(selectedOf('Sırala')).toEqual(['Yakından uzağa']);
    await choose('Sırala', 'Ada göre');
    expect(lists()[0].names).toEqual(placeNames(atlas.places));
  });
});

describe('seçimin görünümü ve sayaç', () => {
  it('ilçe seçilince ilçe listesi vurgu rengine geçer, “Tüm ilçeler”de döner; sıralama listesi hiç geçmez', async () => {
    open(PLACES);
    const look = (label: string) =>
      (picker(label)?.attributes.get('class') ?? '').split(' ').filter((name) => /^(border|text)-(accent|ink)$/.test(name));
    const idle = ['border-ink', 'text-ink'];
    expect(look('İlçe')).toEqual(idle);
    await choose('İlçe', 'Palu (3)');
    expect(look('İlçe')).toEqual(['border-accent', 'text-accent']);
    await choose('Sırala', 'Türe göre');
    expect(look('Sırala')).toEqual(idle);
    await choose('İlçe', 'Tüm ilçeler');
    expect(look('İlçe')).toEqual(idle);
  });

  it('tek ziyareti olan kayıt da grup sayacında sayılır', async () => {
    open(PLACES, { entries: { [`yer:${PALU_VISITED.id}`]: { visits: [{ date: '2026-12-01' }] } } });
    await choose('Sırala', 'İlçeye göre');
    expect(groupTitles()).toContainEqual(['PALU · 1/3', 'Palu: 3 kayıt, 1 işaretli']);
  });
});
