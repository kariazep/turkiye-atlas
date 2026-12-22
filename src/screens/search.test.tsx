// F1-07 Arama ekranı: gerçek atlas verisiyle (Elazığ) arama, i/İ/ı farkı, süzgeçler, sonuç bağlantıları,
// bellekte korunan arama durumu ve her ekrandaki arama düğmesi (02-urun.md, ölçüt 11).
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { atlasByPlate } from '../data/atlas/index';
import { getAtlas } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { readyState } from '../lib/journal/controller';
import { addMark } from '../lib/journal/compat';
import { EMPTY_JOURNAL, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { formatRoute, SEARCH_ROUTE, type RecordType } from '../lib/route';
import { DEFAULT_FILTERS } from '../lib/search';
import { INITIAL_SEARCH_STATE, SearchProvider, createSearchStore, type SearchStore } from '../lib/searchState';
import { strings } from '../strings';
import { JournalScreen } from './JournalScreen';
import { MapScreen } from './MapScreen';
import { NearbyScreen } from './NearbyScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { ProvincesScreen } from './ProvincesScreen';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';
import { expectSearchButton } from './searchButton.testHelper';

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

const elazig = provinces[22] as Province;
const atlas = getAtlas(23) as AtlasFile;
const KALE = '23-harput-kalesi';
const KOFTE = '23-harput-koftesi';
const journal: Journal = addMark(addMark(EMPTY_JOURNAL, 'yer', KALE, '2026-10-01'), 'lezzet', KOFTE, '2026-10-05');

function render(node: ReactNode, store: SearchStore = createSearchStore(), state = readyState(journal)): string {
  return renderToStaticMarkup(
    <JournalProvider initialState={state}>
      <SearchProvider store={store}>{node}</SearchProvider>
    </JournalProvider>,
  );
}

function storeWith(query: string, patch: Partial<typeof DEFAULT_FILTERS> = {}): SearchStore {
  return createSearchStore({ query, filters: { ...DEFAULT_FILTERS, ...patch } });
}

function renderSearch(query: string, patch: Partial<typeof DEFAULT_FILTERS> = {}): string {
  return render(<SearchScreen />, storeWith(query, patch));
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
    metas: [...body.matchAll(/<span class="truncate[^"]*">([^<]*)<\/span>/g)].map((m) => m[1]),
  };
}

function records(markup: string) {
  return list(markup, strings.search.recordsListLabel);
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

function chip(markup: string, groupLabel: string, text: string): string | undefined {
  const group = new RegExp(`<div role="group" aria-label="${esc(groupLabel)}"[^>]*>([\\s\\S]*?)</div>`).exec(markup)?.[1] ?? '';
  return buttonTags(group).find((tag) => tag.endsWith(`>${esc(text)}</button>`));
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
    expect(markup).toContain(`aria-label="${esc(strings.mark.markLabel('İçli Köfte', 'lezzet'))}"`);
    // Sayaç satırı.
    expect(markup).toContain(`>${esc(strings.search.countLabel(found?.hrefs.length ?? 0))}</p>`);
    // "kofte" il adı değil.
    expect(provinceResults(markup)).toBeNull();
  });

  it('büyük ve küçük harf ile ı ve i farkı sonucu değiştirmez', () => {
    const base = records(renderSearch('içli köfte'));
    // Beklenen: atlasta adında "içli köfte" geçen bütün kayıtlar; Elazığ'ınki de içinde.
    const expected = atlasRecordHrefs((_type, name) => name.toLocaleLowerCase('tr-TR').includes('içli köfte'));
    expect(expected).toContain(recordHref('lezzet', '23-icli-kofte'));
    expect([...(base?.hrefs ?? [])].sort()).toEqual([...expected].sort());
    for (const query of ['İÇLİ KÖFTE', 'icli kofte', 'ıclı köfte', 'ICLI KOFTE']) {
      expect(records(renderSearch(query)), query).toEqual(base);
    }
  });

  it('"elazig", "ELAZIĞ", "Elazig": Elazığ ili en üstte, il sayfasına gider; kayıtlar altında', () => {
    const base = renderSearch('Elazığ');
    const baseProvinces = provinceResults(base);
    expect(baseProvinces?.hrefs).toEqual(['#/il/23']);
    expect(baseProvinces?.names).toEqual(['Elazığ']);
    expect(baseProvinces?.metas).toEqual(['Doğu Anadolu']);
    // İl grubu kayıt grubundan önce.
    expect(base.indexOf(esc(strings.search.provincesListLabel))).toBeLessThan(base.indexOf(esc(strings.search.recordsListLabel)));
    expect(base).toContain(`>${esc(strings.search.provincesGroup)}</p>`);
    expect(base).toContain(`>${esc(strings.search.recordsGroup)}</p>`);
    for (const query of ['elazig', 'ELAZIĞ', 'Elazig']) {
      const markup = renderSearch(query);
      expect(provinceResults(markup), query).toEqual(baseProvinces);
      expect(records(markup), query).toEqual(records(base));
    }
  });

  it('sonuçlar ada göre sıralı', () => {
    const names = records(renderSearch('harput'))?.names ?? [];
    expect(names.length).toBeGreaterThan(2);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'tr-TR')));
  });
});

describe('Arama ekranı: süzgeçler', () => {
  it('üç süzgeç: il açılır listesi (yalnızca içeriği olan iller), tür ve durum düğmeleri', () => {
    const markup = renderSearch('');
    const select = /<select [^>]*>([\s\S]*?)<\/select>/.exec(markup);
    expect(select?.[0]).toContain('min-h-touch-min');
    const options = [...(select?.[1] ?? '').matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g)].map((m) => [m[1], m[2]]);
    // Beklenen: atlasta dosyası olan iller, plaka sırasıyla; Elazığ içinde.
    const plates = Object.keys(atlasByPlate)
      .map(Number)
      .sort((a, b) => a - b);
    expect(options).toEqual([
      ['all', esc(strings.search.allProvinces)],
      ...plates.map((plate) => [String(plate), esc(provinces.find((province) => province.plate === plate)?.name ?? '')]),
    ]);
    expect(options).toContainEqual(['23', 'Elazığ']);
    const selectId = /<select [^>]*id="([^"]+)"/.exec(markup)?.[1];
    expect(markup).toContain(`<label for="${selectId}" class="sr-only">${esc(strings.search.provinceLabel)}</label>`);
    for (const text of ['Hepsi', 'Gezilecek', 'Lezzetler', 'Mekânlar']) {
      const tag = chip(markup, strings.search.kindLabel, text);
      expect(tag, text).toBeDefined();
      expect(tag).toContain('min-h-touch-min');
      expect(tag).toContain(`aria-pressed="${text === 'Hepsi'}"`);
    }
    for (const text of ['Hepsi', 'Gittim', 'Gitmedim']) {
      expect(chip(markup, strings.search.statusLabel, text), text).toContain(`aria-pressed="${text === 'Hepsi'}"`);
    }
    // İstek süzgecinin çipi henüz yok.
    expect(chip(markup, strings.search.statusLabel, 'İstiyorum')).toBeUndefined();
    expect(strings.search.statuses).toEqual({ all: 'Hepsi', marked: 'Gittim', unmarked: 'Gitmedim', wished: 'İstiyorum' });
  });

  it('boş sorgu ve tür süzgeci: yalnızca o türün kayıtları; il grubu yok', () => {
    const markup = renderSearch('', { kind: 'lezzet' });
    expect(chip(markup, strings.search.kindLabel, 'Lezzetler')).toContain('aria-pressed="true"');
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
    expect(provinceResults(renderSearch('elazig', { kind: 'mekan' }))).toBeNull();
  });

  it('il süzgeci seçiliyken açılır liste o ili gösterir ve sonuçlar o ilden', () => {
    const markup = renderSearch('', { province: 23 });
    expect(/<select [^>]*>/.exec(markup)?.[0]).toContain('border-accent');
    expect(records(markup)?.hrefs).toHaveLength(atlas.places.length + atlas.foods.length + atlas.venues.length);
  });

  it('sonuç yokken "Sonuç yok"; süzgeç seçiliyse süzgeçleri sıfırla düğmesi', () => {
    const plain = renderSearch('olmayanbirsey');
    expect(plain).toContain(`>${esc(strings.search.emptyTitle)}</h2>`);
    expect(plain).toContain(esc(strings.search.emptyBody));
    expect(plain).toContain(`>${esc(strings.search.countLabel(0))}</p>`);
    expect(plain).not.toContain(esc(strings.search.resetFilters));

    const filtered = renderSearch('kofte', { kind: 'yer' });
    expect(filtered).toContain(`>${esc(strings.search.emptyTitle)}</h2>`);
    expect(filtered).toContain(esc(strings.search.emptyBodyWithFilters));
    const reset = buttonTags(filtered).find((tag) => tag.endsWith(`>${esc(strings.search.resetFilters)}</button>`));
    expect(reset).toContain('min-h-touch');
  });
});

describe('arama durumu bellekte korunur', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('bir sonuca gidip dönünce arama metni, süzgeçler ve sonuçlar aynı kalır', () => {
    const store = createSearchStore();
    store.setQuery('harput');
    store.setKind('yer');
    const before = render(<SearchScreen />, store);
    // Sonuca gidildi: aynı sağlayıcı altında başka ekran çizilir, arama ekranı söküldü.
    render(<RecordScreen province={elazig} type="yer" id={KALE} />, store);
    const after = render(<SearchScreen />, store);
    expect(after).toBe(before);
    expect(after).toContain('value="harput"');
    expect(chip(after, strings.search.kindLabel, 'Gezilecek')).toContain('aria-pressed="true"');
  });

  it('depo: metin ve süzgeçler değişir, sıfırla yalnızca süzgeçleri temizler; dinleyiciye haber verir', () => {
    const store = createSearchStore();
    expect(store.getState()).toEqual(INITIAL_SEARCH_STATE);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.setQuery('kofte');
    store.setProvince(23);
    store.setKind('lezzet');
    store.setStatus('unmarked');
    expect(store.getState()).toEqual({ query: 'kofte', filters: { province: 23, kind: 'lezzet', status: 'unmarked' } });
    expect(listener).toHaveBeenCalledTimes(4);
    // Aynı değer yeniden yazılınca haber verilmez.
    store.setKind('lezzet');
    expect(listener).toHaveBeenCalledTimes(4);
    store.resetFilters();
    expect(store.getState()).toEqual({ query: 'kofte', filters: DEFAULT_FILTERS });
    unsubscribe();
    store.setQuery('');
    expect(listener).toHaveBeenCalledTimes(5);
  });

  it('arama metni diske, tarayıcı deposuna ya da adrese yazılmaz', () => {
    const storage = () => ({ setItem: vi.fn(), getItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() });
    const local = storage();
    const session = storage();
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', session);
    const store = createSearchStore();
    store.setQuery('kofte');
    store.setStatus('marked');
    render(<SearchScreen />, store);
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
