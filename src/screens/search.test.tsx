// Arama ekranı: gerçek atlas verisiyle (Elazığ) arama, i/İ/ı farkı, süzgeçler, sonuç bağlantıları, bellekte korunan
// arama durumu ve her ekrandaki arama düğmesi (02-urun.md, ölçüt 11). Süzgeçler sayfası, dokunuşlar ve odak:
// searchTools.test.tsx.
import { act, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, mount, page } from './dom.testHelper';
import { atlasByPlate } from '../data/atlas/index';
import { getAtlas } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createMemoryAdapter } from '../lib/journal/storage';
import { NavigationProvider } from '../lib/navigation';
import { NEW_PREFS_FILE, PREFS_FILE, createPrefsController } from '../lib/prefs/controller';
import { PrefsProvider } from '../lib/prefs/react';
import type { SearchSort } from '../lib/searchCore';
import { formatRoute, SEARCH_ROUTE, type RecordType } from '../lib/route';
import { DEFAULT_ATLAS_FILTERS, type AtlasFilters } from '../lib/searchFilters';
import { INITIAL_SEARCH_STATE, ROW_STEP, SearchProvider, createSearchStore, type SearchStore } from '../lib/searchState';
import { strings } from '../strings';
import { JournalScreen } from './JournalScreen';
import { MapScreen } from './MapScreen';
import { NearbyScreen } from './NearbyScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { ProvincesScreen } from './ProvincesScreen';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';
import { expectSearchButton } from './searchButton.testHelper';

// Ara'nın yazmadan önceki hâli ("Bu ay") ve Yakınımda (günün kaydı) tarihe göre çizilir.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

const elazig = provinces[22] as Province;
const atlas = getAtlas(23, atlasByPlate) as AtlasFile;
const KALE = '23-harput-kalesi';
const KOFTE = '23-harput-koftesi';
const journal: Journal = addVisit(addVisit(EMPTY_JOURNAL, 'yer', KALE, '2026-10-01'), 'lezzet', KOFTE, '2026-10-05');

function render(node: ReactNode, store: SearchStore = createSearchStore(), state = readyState(journal)): string {
  return renderToStaticMarkup(
    <JournalProvider initialState={state}>
      <SearchProvider store={store}>{node}</SearchProvider>
    </JournalProvider>,
  );
}

// Satır sınırı kaldırılır: beklentiler sonuçların tamamına bakar (sınırın kendisi searchTools.test.tsx'te).
function storeWith(query: string, patch: Partial<AtlasFilters> = {}, sort: SearchSort = 'relevance'): SearchStore {
  return createSearchStore({ query, filters: { ...DEFAULT_ATLAS_FILTERS, ...patch }, sort, rowLimit: Infinity });
}

function renderSearch(query: string, patch: Partial<AtlasFilters> = {}, sort?: SearchSort): string {
  return render(<SearchScreen />, storeWith(query, patch, sort));
}

// Bir listenin içindeki bağlantılar, adlar ve ek bilgi satırları, sırasıyla.
function list(markup: string, label: string): { hrefs: string[]; names: string[]; metas: string[] } | null {
  const match = new RegExp(`<ul aria-label="${esc(label)}"[^>]*>([\\s\\S]*?)</ul>`).exec(markup);
  if (!match) {
    return null;
  }
  const body = match[1];
  return {
    hrefs: [...body.matchAll(/<a href="([^"]*)"/g)].map((m) => m[1]),
    names: [...body.matchAll(/<span class="font-serif[^"]*">([^<]*)<\/span>/g)].map((m) => m[1]),
    metas: [...body.matchAll(/<span class="font-sans text-meta text-ink-muted[^"]*">([^<]*)<\/span>/g)].map((m) => m[1]),
  };
}

const byName = (markup: string) => list(markup, strings.search.tierLists[1]);

// Kayıt sonuçlarının hepsi: tek liste ya da basamak grupları, ekrandaki sırayla.
function records(markup: string) {
  const lists = [strings.search.recordsListLabel, ...Object.values(strings.search.tierLists)]
    .map((label) => list(markup, label))
    .filter((found) => found !== null);
  return lists.length === 0
    ? null
    : {
        hrefs: lists.flatMap(({ hrefs }) => hrefs),
        names: lists.flatMap(({ names }) => names),
        metas: lists.flatMap(({ metas }) => metas),
      };
}

function provinceResults(markup: string) {
  return list(markup, strings.search.provincesListLabel);
}

function recordHref(type: RecordType, id: string): string {
  return formatRoute({ name: 'record', plate: 23, type, id });
}

// Gerçek atlasın bütün illerindeki kayıtların rotaları (beklentiler atlas içeriğinden türetilir; il eklendikçe kırılmaz).
function atlasRecordHrefs(filter: (type: RecordType, name: string) => boolean): string[] {
  const hrefs: string[] = [];
  for (const file of Object.values(atlasByPlate)) {
    const groups: [RecordType, readonly { id: string; name: string }[]][] = [
      ['yer', file.places],
      ['lezzet', file.foods],
      ['mekan', file.venues],
    ];
    for (const [type, items] of groups) {
      for (const item of items) {
        if (filter(type, item.name)) {
          hrefs.push(formatRoute({ name: 'record', plate: file.province, type, id: item.id }));
        }
      }
    }
  }
  return hrefs;
}

function searchLinks(markup: string): string[] {
  return [...markup.matchAll(/<a [^>]*>/g)].map((m) => m[0]).filter((tag) => tag.includes('href="#/ara"'));
}

function buttonTags(markup: string): string[] {
  return [...markup.matchAll(/<button [^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0]);
}

// Seçili süzgeç çiplerinin yazıları, sırasıyla.
function selectedChips(markup: string): string[] {
  return buttonTags(markup)
    .filter((tag) => /aria-label="[^"]* süzgecini kaldır"/.test(tag))
    .map((tag) => />([^<]*)<svg /.exec(tag)?.[1] ?? '');
}

describe('Arama ekranı: kutu ve boş durum', () => {
  it('başlık, erişilebilir etiketli arama kutusu, açılınca odak', () => {
    const markup = renderSearch('');
    expect(markup).toContain(`>${esc(strings.search.title)}</h1>`);
    const input = /<input [^>]*>/.exec(markup)?.[0] ?? '';
    for (const attr of [
      'type="search"',
      'lang="tr"',
      'autoCapitalize="none"',
      'autoCorrect="off"',
      'spellCheck="false"',
      'enterKeyHint="search"',
      'autofocus=""',
      'value=""',
      `placeholder="${esc(strings.search.placeholder)}"`,
      'min-h-touch',
    ]) {
      expect(input, attr).toContain(attr);
    }
    const id = /id="([^"]+)"/.exec(input)?.[1];
    expect(id).toBeDefined();
    expect(markup).toContain(`<label for="${id}" class="sr-only">${esc(strings.search.inputLabel)}</label>`);
    // Metin yokken temizle düğmesi yok.
    expect(markup).not.toContain(`aria-label="${esc(strings.search.clear)}"`);
  });

  it('hiç sorgu ve süzgeç yokken yönlendirme metni; liste ve sayaç yok', () => {
    const markup = renderSearch('   ');
    expect(markup).toContain(esc(strings.search.hint));
    expect(records(markup)).toBeNull();
    expect(provinceResults(markup)).toBeNull();
    expect(markup).not.toContain('SONUÇ');
  });

  it('metin varken temizle düğmesi en az dokunma hedefi boyutunda; geri dönülürken kutu yeniden odaklanmaz', () => {
    const markup = renderSearch('kofte');
    const clear = buttonTags(markup).find((tag) => tag.includes(`aria-label="${esc(strings.search.clear)}"`));
    expect(clear).toBeDefined();
    expect(clear).toContain('size-touch');
    expect(markup).toContain('value="kofte"');
    expect(markup).not.toContain('autofocus');
  });

  it('arama ekranında üst satırda geri düğmesi var, arama düğmesi yok; alt gezinme dört sekme, hiçbiri etkin değil', () => {
    const markup = renderSearch('');
    expect(markup).toContain(`aria-label="${esc(strings.nav.back)}"`);
    expect(searchLinks(markup)).toEqual([]);
    const nav = /<nav data-bottom-nav=""[^>]*>[\s\S]*?<\/nav>/.exec(markup)?.[0] ?? '';
    const tabs = [...nav.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
    expect(tabs).toHaveLength(4);
    expect(tabs.filter((tag) => tag.includes('aria-current'))).toEqual([]);
    expect(nav).not.toContain('#/ara');
  });
});

describe('Arama ekranı: gerçek veride sonuçlar', () => {
  it('"kofte" köfte geçen kayıtları bulur; satırlar kayıt rotasına gider, tür ve il gösterir, işaret düğmesi var', () => {
    const markup = renderSearch('kofte');
    const found = records(markup);
    expect(found).not.toBeNull();
    expect(found?.names).toContain('Harput Köftesi');
    expect(found?.names).toContain(esc('İçli Köfte'));
    const index = found?.names.indexOf('Harput Köftesi') ?? -1;
    expect(found?.hrefs[index]).toBe(recordHref('lezzet', KOFTE));
    expect(found?.metas[index]).toBe(esc(`${strings.sections.lezzetler} · Elazığ`));
    expect(strings.search.rowMeta('Lezzetler', 'Elazığ')).toBe('Lezzetler · Elazığ');
    // İşaretli kaydın düğmesi işaretli görünür.
    expect(markup).toContain(`aria-label="${esc(strings.mark.markedLabel('Harput Köftesi', 'lezzet'))}"`);
    expect(markup).toContain(`aria-label="${esc(strings.mark.markLabel('İçli Köfte'))}"`);
    // Sayaç satırı.
    expect(markup).toContain(`>${esc(strings.search.countLabel(found?.hrefs.length ?? 0))}</p>`);
    // "kofte" il adı değil.
    expect(provinceResults(markup)).toBeNull();
  });

  it('büyük ve küçük harf ile ı ve i farkı sonucu değiştirmez', () => {
    const base = byName(renderSearch('içli köfte'));
    // Beklenen: atlasta adında "içli köfte" geçen bütün kayıtlar; Elazığ'ınki de içinde.
    const expected = atlasRecordHrefs((_type, name) => name.toLocaleLowerCase('tr-TR').includes('içli köfte'));
    expect(expected).toContain(recordHref('lezzet', '23-icli-kofte'));
    expect([...(base?.hrefs ?? [])].sort()).toEqual([...expected].sort());
    for (const query of ['İÇLİ KÖFTE', 'icli kofte', 'ıclı köfte', 'ICLI KOFTE']) {
      expect(byName(renderSearch(query)), query).toEqual(base);
    }
  });

  it('"elazig", "ELAZIĞ", "Elazig": Elazığ ili en üstte, il sayfasına gider; kayıtlar altında', () => {
    const base = renderSearch('Elazığ');
    const baseProvinces = provinceResults(base);
    expect(baseProvinces?.hrefs).toEqual(['#/il/23']);
    expect(baseProvinces?.names).toEqual(['Elazığ']);
    expect(baseProvinces?.metas).toEqual(['Doğu Anadolu']);
    // İl grubu kayıt grubundan önce.
    expect(base.indexOf(esc(strings.search.provincesListLabel))).toBeLessThan(base.indexOf('>ADINDA GEÇENLER</p>'));
    expect(base).toContain(`>${esc(strings.search.provincesGroup)}</p>`);
    // Tek listede kayıtların başlığı yalnızca il sonuçları da varken çizilir.
    expect(base).not.toContain(`>${esc(strings.search.recordsGroup)}</p>`);
    const single = renderSearch('Elazığ', {}, 'name');
    expect(single).toContain(`>${esc(strings.search.recordsGroup)}</p>`);
    expect(renderSearch('kofte', {}, 'name')).not.toContain(`>${esc(strings.search.recordsGroup)}</p>`);
    for (const query of ['elazig', 'ELAZIĞ', 'Elazig']) {
      const markup = renderSearch(query);
      expect(provinceResults(markup), query).toEqual(baseProvinces);
      expect(records(markup), query).toEqual(records(base));
    }
  });

  it('sonuçlar her grupta ada göre sıralıdır; “Ada göre”de tek liste baştan sona ada göredir', () => {
    const sorted = (names: string[]) => [...names].sort((a, b) => a.localeCompare(b, 'tr-TR'));
    const markup = renderSearch('harput');
    const groups = Object.values(strings.search.tierLists).map((label) => list(markup, label)?.names ?? []);
    expect(groups.filter((names) => names.length > 1).length).toBeGreaterThan(1);
    for (const names of groups) {
      expect(names).toEqual(sorted(names));
    }
    const single = list(renderSearch('harput', {}, 'name'), strings.search.recordsListLabel)?.names ?? [];
    expect(single).toHaveLength(groups.flat().length);
    expect(single).toEqual(sorted(single));
    expect(single).not.toEqual(groups.flat());
  });
});

describe('Arama ekranı: süzgeçler', () => {
  it('ekranda il listesi, tür ve durum çipi yoktur; araç satırında “Süzgeçler” düğmesi ve “Sırala” listesi vardır', () => {
    const markup = renderSearch('');
    expect(markup).not.toContain('aria-pressed');
    expect(markup).not.toContain('role="group"');
    const selects = [...markup.matchAll(/<select [^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)];
    expect(selects).toHaveLength(1);
    const [tag, id, body] = selects[0];
    expect(tag).toContain('min-h-touch-min');
    expect(markup).toMatch(new RegExp(`<label for="${id}" class="(?!sr-only)[^"]*">Sırala</label>`));
    expect([...body.matchAll(/<option [^>]*>([^<]*)</g)].map((m) => m[1])).toEqual(['İlgiye göre', 'Ada göre', 'İle göre']);
    const button = buttonTags(markup).find((text) => text.endsWith('>Süzgeçler</button>'));
    expect(button).toContain('min-h-touch-min');
    expect(button).toContain('aria-haspopup="dialog"');
  });

  it('boş sorgu ve tür süzgeci: yalnızca o türün kayıtları; il grubu yok', () => {
    const markup = renderSearch('', { kind: 'lezzet' });
    expect(selectedChips(markup)).toEqual(['Lezzetler']);
    const found = records(markup);
    // Beklenen: atlastaki bütün illerin lezzetleri, yalnızca onlar.
    const expected = atlasRecordHrefs((type) => type === 'lezzet');
    expect(expected.length).toBeGreaterThanOrEqual(atlas.foods.length);
    expect(found?.hrefs).toHaveLength(expected.length);
    expect([...(found?.hrefs ?? [])].sort()).toEqual([...expected].sort());
    for (const href of found?.hrefs ?? []) {
      expect(href).toMatch(/^#\/il\/\d+\/lezzet\//);
    }
    expect(provinceResults(markup)).toBeNull();
  });

  it('süzgeç listeyi daraltır: "harput" → tür → durum', () => {
    const all = records(renderSearch('harput'))?.hrefs ?? [];
    const places = records(renderSearch('harput', { kind: 'yer' }))?.hrefs ?? [];
    const visited = records(renderSearch('harput', { kind: 'yer', status: 'marked' }))?.hrefs ?? [];
    const notVisited = records(renderSearch('harput', { kind: 'yer', status: 'unmarked' }))?.hrefs ?? [];
    expect(places.length).toBeLessThan(all.length);
    expect(visited).toEqual([recordHref('yer', KALE)]);
    expect(notVisited).not.toContain(recordHref('yer', KALE));
    expect(visited.length + notVisited.length).toBe(places.length);
  });

  it('durum süzgeci tek başına: Gittim işaretli kayıtları gösterir; il grubu gizlenir', () => {
    const markup = renderSearch('', { status: 'marked' });
    expect([...(records(markup)?.hrefs ?? [])].sort()).toEqual([recordHref('lezzet', KOFTE), recordHref('yer', KALE)].sort());
    expect(provinceResults(renderSearch('elazig', { status: 'marked' }))).toBeNull();
    expect(provinceResults(renderSearch('elazig', { status: 'wished' }))).toBeNull();
    expect(provinceResults(renderSearch('elazig', { kind: 'mekan' }))).toBeNull();
  });

  it('il süzgeci seçiliyken çipi il adını yazar, düğme süzgeç sayısını; sonuçlar o ilden', () => {
    const markup = renderSearch('', { province: 23 });
    expect(selectedChips(markup)).toEqual(['Elazığ']);
    expect(markup).toContain('>Süzgeçler (1)</button>');
    expect(records(markup)?.hrefs).toHaveLength(atlas.places.length + atlas.foods.length + atlas.venues.length);
  });

  it('sonuç yokken "Sonuç yok"; süzgeç seçiliyse süzgeçleri sıfırla düğmesi', () => {
    const plain = renderSearch('olmayanbirsey');
    expect(plain).toContain(`>${esc(strings.search.emptyTitle)}</h2>`);
    expect(plain).toContain(esc(strings.search.emptyBody));
    expect(plain).toContain(`>${esc(strings.search.countLabel(0))}</p>`);
    expect(plain).not.toContain(esc(strings.search.resetFilters));

    // Elazığ'da köfte yalnızca lezzetlerde ve mekânlarda geçer.
    const filtered = renderSearch('kofte', { province: 23, kind: 'yer' });
    expect(filtered).toContain(`>${esc(strings.search.emptyTitle)}</h2>`);
    expect(filtered).toContain(esc(strings.search.emptyBodyWithFilters));
    const reset = buttonTags(filtered).find((tag) => tag.endsWith(`>${esc(strings.search.resetFilters)}</button>`));
    expect(reset).toContain('min-h-touch');
  });
});

describe('arama durumu bellekte korunur', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('bir sonuca gidip dönünce arama metni, süzgeçler, sıralama ve açılmış satırlar aynı kalır', () => {
    const store = createSearchStore();
    store.setQuery('harput');
    store.setKind('yer');
    store.setSort('name');
    store.showMoreRows();
    const before = render(<SearchScreen />, store);
    // Sonuca gidildi: aynı sağlayıcı altında başka ekran çizilir, arama ekranı söküldü.
    render(<RecordScreen province={elazig} type="yer" id={KALE} />, store);
    const after = render(<SearchScreen />, store);
    expect(after).toBe(before);
    expect(store.getState().rowLimit).toBe(2 * ROW_STEP);
    expect(after).toContain('value="harput"');
    expect(selectedChips(after)).toEqual(['Gezilecek']);
    expect(after).toMatch(/<option value="name" selected="">/);
  });

  it('depo: her ayarlayıcı tek alanı değiştirir; değişmeyen durumda dinleyici çağrılmaz', () => {
    const store = createSearchStore();
    expect(store.getState()).toEqual(INITIAL_SEARCH_STATE);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    // "Bu ay" gerçek veride görünür olduğu yerde ve ayda (Elazığ, Aralık) denenir.
    const steps: [() => void, Partial<AtlasFilters>][] = [
      [() => store.setProvince(23), { province: 23 }],
      [() => store.setDistrict('Palu'), { district: 'Palu' }],
      [() => store.setStatus('unmarked'), { status: 'unmarked' }],
      [() => store.setRegistration('menşe'), { registration: 'menşe' }],
      [() => store.setPractical('thisMonth', true), { thisMonth: true }],
      [() => store.setPractical('thisMonth', false), { thisMonth: false }],
      [() => store.setKind('yer'), { kind: 'yer', registration: 'all' }],
      [() => store.setPlaceKind('kale'), { placeKind: 'kale' }],
      [() => store.setKind('lezzet'), { kind: 'lezzet', placeKind: 'all', district: 'all' }],
      [() => store.setFoodCategory('yemek'), { foodCategory: 'yemek' }],
      [() => store.clearFilter('kind'), { kind: 'all', foodCategory: 'all' }],
    ];
    let expected: AtlasFilters = DEFAULT_ATLAS_FILTERS;
    steps.forEach(([run, patch], index) => {
      run();
      expected = { ...expected, ...patch };
      expect(store.getState()).toEqual({ ...INITIAL_SEARCH_STATE, filters: expected });
      run();
      expect(listener).toHaveBeenCalledTimes(index + 1);
    });
    for (const run of [() => store.setQuery('kofte'), () => store.setSort('name')]) {
      listener.mockClear();
      run();
      run();
      expect(listener).toHaveBeenCalledTimes(1);
    }
    expect(store.getState()).toEqual({ query: 'kofte', filters: expected, sort: 'name', rowLimit: ROW_STEP });
    listener.mockClear();
    unsubscribe();
    store.setQuery('');
    expect(listener).not.toHaveBeenCalled();
  });

  it('depo: sıfırlama sorguya ve sıralamaya dokunmaz; sonuçları değiştiren her seçim satır sınırını başa döndürür', () => {
    const changes: ((store: SearchStore) => void)[] = [
      (store) => store.resetFilters(),
      (store) => store.setQuery('tava'),
      (store) => store.setSort('relevance'),
      (store) => store.setStatus('wished'),
    ];
    for (const change of changes) {
      const store = createSearchStore({ query: 'kofte', sort: 'name' });
      store.setKind('lezzet');
      store.showMoreRows();
      expect(store.getState().rowLimit).toBe(2 * ROW_STEP);
      change(store);
      expect(store.getState().rowLimit).toBe(ROW_STEP);
      store.showMoreRows();
      // Aynı değer yeniden verilince açılmış satırlar kalır.
      change(store);
      expect(store.getState().rowLimit).toBe(2 * ROW_STEP);
    }
    const store = createSearchStore({ query: 'kofte', sort: 'name' });
    store.setKind('lezzet');
    store.resetFilters();
    expect(store.getState()).toEqual({ ...INITIAL_SEARCH_STATE, query: 'kofte', sort: 'name' });
  });

  it('depo: il ve ilçeyle açınca sorgu boşalır; öteki süzgeçler, sıralama ve satır sınırı açılıştaki hâline döner', () => {
    const store = createSearchStore({
      query: 'kofte',
      filters: { ...DEFAULT_ATLAS_FILTERS, province: 44, kind: 'lezzet', status: 'unmarked' },
      sort: 'name',
      rowLimit: 3 * ROW_STEP,
    });
    const listener = vi.fn();
    store.subscribe(listener);
    store.openDistrict(23, 'Palu');
    expect(store.getState()).toEqual({
      ...INITIAL_SEARCH_STATE,
      filters: { ...DEFAULT_ATLAS_FILTERS, province: 23, district: 'Palu' },
    });
    store.openDistrict(23, 'Palu');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('yazarken hiçbir şey yazılmaz; arama tuşu ve sonuç açmak aramayı yalnızca ayar dosyasına yazar, tarayıcı deposuna ve adrese hiç', async () => {
    const storage = () => ({ setItem: vi.fn(), getItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() });
    const local = storage();
    const session = storage();
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', session);
    const pushState = vi.spyOn(window.history, 'pushState');
    const memory = createMemoryAdapter();
    const writeText = vi.fn(memory.writeText);
    const prefs = createPrefsController({ ...memory, writeText });
    await prefs.load();
    const store = createSearchStore();
    const unmount = mount(
      <JournalProvider initialState={readyState(journal)}>
        <PrefsProvider controller={prefs}>
          <SearchProvider store={store}>
            <NavigationProvider>
              <SearchScreen />
            </NavigationProvider>
          </SearchProvider>
        </PrefsProvider>
      </JournalProvider>,
      formatRoute(SEARCH_ROUTE),
    );
    const input = page.querySelector('input') as FakeNode;
    const type = (value: string) => act(async () => void Object.assign(input, { value }).dispatch('input'));
    for (const text of ['ko', 'kof', 'kofte']) {
      await type(text);
    }
    await act(async () => {
      store.setStatus('marked');
      store.setSort('name');
    });
    expect(store.getState().query).toBe('kofte');
    expect(writeText).not.toHaveBeenCalled();

    await act(async () => void input.dispatch('keydown', true, 0, { key: 'Enter' }));
    await type('harput');
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(pushState).not.toHaveBeenCalled();
    const link = page.descendants().find((node) => node.attributes.get('href') === recordHref('yer', KALE)) as FakeNode;
    await act(async () => void link.dispatch('click'));
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(new Set(writeText.mock.calls.map(([name]) => name))).toEqual(new Set([NEW_PREFS_FILE]));
    // Yalnızca sorgular: süzgeç ve sıralama yazılmaz.
    expect(JSON.parse(memory.files.get(PREFS_FILE) ?? '')).toStrictEqual({
      schemaVersion: 1,
      recentSearches: ['harput', 'kofte'],
    });
    expect(pushState.mock.calls.map(([, , url]) => url)).toEqual([recordHref('yer', KALE)]);
    unmount();
    pushState.mockRestore();
    for (const fn of [local.setItem, local.getItem, session.setItem, session.getItem]) {
      expect(fn).not.toHaveBeenCalled();
    }
    expect(formatRoute(SEARCH_ROUTE)).toBe('#/ara');
  });
});

describe('arama düğmesi her ekranda', () => {
  const screens: [string, ReactNode][] = [
    ['Yakınımda', <NearbyScreen />],
    ['İller', <ProvincesScreen />],
    ['Harita', <MapScreen />],
    ['Defterim', <JournalScreen />],
    ['İl sayfası', <ProvinceScreen province={elazig} section="gezilecek" />],
    ['Kayıt ayrıntısı', <RecordScreen province={elazig} type="yer" id={KALE} />],
    ['Kayıt bulunamadı', <RecordScreen province={elazig} type="yer" id="olmayan" />],
  ];

  for (const [name, node] of screens) {
    it(`${name}: üstte tek arama bağlantısı (#/ara, adı "Ara", büyüteç, renk temadan), başlıktan önce`, () => {
      expectSearchButton(render(node));
    });
  }

  it('strings: düğmenin adı "Ara"', () => {
    expect(strings.nav.search).toBe('Ara');
    expect(strings.search.countLabel(12)).toBe('12 SONUÇ');
  });
});
