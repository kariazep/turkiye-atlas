// İçeriği olmayan il ("hazırlanıyor") durumu. Ekranlar atlası modül düzeyindeki atlasByPlate'ten okur; bu dosyada
// atlas modülü yalnızca Elazığ'ı (23) içerecek biçimde taklit edilir. Böylece Elazığ dışındaki her il içeriksizdir
// ve denemeler gerçek veride içeriksiz il kalmasına bağlı değildir (81 il dolunca da çalışır).
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atlasByPlate, atlasFilesByPath } from '../data/atlas/index';
import { getAtlas } from '../data/atlas/lookup';
import { provinces, type Province } from '../data/provinces';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { MapViewProvider, createMapViewStore } from '../lib/mapViewState';
import { searchAtlas, searchProvinceNames } from '../lib/searchCore';
import { DEFAULT_ATLAS_FILTERS } from '../lib/searchFilters';
import { SearchProvider, createSearchStore } from '../lib/searchState';
import { strings } from '../strings';
import { MapScreen } from './MapScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';
import { expectSearchButton } from './searchButton.testHelper';

// lookup.ts, search.ts ve derived.ts'in içe aktardığı aynı modül; yalnızca Elazığ dosyası kalır.
vi.mock('../data/atlas/index.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../data/atlas/index.ts')>();
  const elazigEntry = Object.entries(original.atlasFilesByPath).find(([, file]) => file.province === 23);
  if (!elazigEntry) {
    throw new Error('Gerçek atlasta Elazığ dosyası bulunamadı');
  }
  const [path, file] = elazigEntry;
  return {
    atlasFilesByPath: Object.freeze({ [path]: file }),
    atlasByPlate: Object.freeze({ 23: file }),
  };
});

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

// Çizimdeki bütün href değerleri (kaçışı çözülmüş).
function hrefs(markup: string): string[] {
  return [...markup.matchAll(/href="([^"]*)"/g)].map((match) =>
    match[1].replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'),
  );
}

function hrefsWithPrefix(markup: string, prefix: string): string[] {
  return hrefs(markup).filter((href) => href.startsWith(prefix));
}

function classesOf(tag: string): string[] {
  return (/class="([^"]*)"/.exec(tag)?.[1] ?? '').split(/\s+/);
}

// Bir listenin içindeki bağlantılar, sırasıyla; liste yoksa null.
function listHrefs(markup: string, label: string): string[] | null {
  const match = new RegExp(`<ul aria-label="${esc(label)}"[^>]*>([\\s\\S]*?)</ul>`).exec(markup);
  return match ? [...match[1].matchAll(/<a href="([^"]*)"/g)].map((m) => m[1]) : null;
}

const istanbul = provinces[33] as Province;
const marked = addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01');

function render(node: ReactNode, query = ''): string {
  return renderToStaticMarkup(
    <JournalProvider initialState={readyState(marked)}>
      <SearchProvider store={createSearchStore({ query })}>{node}</SearchProvider>
    </JournalProvider>,
  );
}

// Ara'nın "Bu ay" bölümü tarihe bağlıdır.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('taklit atlas', () => {
  it('yalnızca Elazığ içerir', () => {
    expect(Object.keys(atlasByPlate)).toEqual(['23']);
    expect(Object.values(atlasFilesByPath).map((file) => file.province)).toEqual([23]);
    expect(getAtlas(23, atlasByPlate)?.province).toBe(23);
    expect(getAtlas(34, atlasByPlate)).toBeUndefined();
    expect(getAtlas(6, atlasByPlate)).toBeUndefined();
    expect(istanbul.name).toBe('İstanbul');
  });
});

describe('içeriği olmayan il: il sayfası', () => {
  it('İstanbul (34) "hazırlanıyor" der, sekme ve liste göstermez', () => {
    const markup = renderToStaticMarkup(<ProvinceScreen province={istanbul} section="gezilecek" />);
    expect(markup).toContain('İstanbul');
    expect(markup).toContain(esc(strings.province.preparingTitle));
    expect(markup).toContain(esc(strings.province.preparingBody));
    expect(markup).not.toContain('aria-pressed');
    expect(markup).not.toContain('role="progressbar"');
    expect(hrefsWithPrefix(markup, '#/il/')).toEqual([]);
  });

  it('Elazığ dışındaki 80 ilin her biri "hazırlanıyor" der', () => {
    const others = provinces.filter((province) => province.plate !== 23);
    expect(others).toHaveLength(80);
    for (const province of others) {
      const markup = renderToStaticMarkup(<ProvinceScreen province={province} section="gezilecek" />);
      expect(markup, province.name).toContain(esc(strings.province.preparingTitle));
    }
  });

  it('işaretli defterle de "hazırlanıyor" der', () => {
    expect(render(<ProvinceScreen province={istanbul} section="gezilecek" />)).toContain(
      esc(strings.province.preparingTitle),
    );
  });

  it('küçük ekran: ekran gövdesi satıra sığmayan kelimeyi böler', () => {
    const main = /<main [^>]*>/.exec(render(<ProvinceScreen province={istanbul} section="gezilecek" />))?.[0] ?? '';
    expect(classesOf(main)).toContain('wrap-break-word');
  });

  it('üstte tek arama bağlantısı (#/ara, adı "Ara", büyüteç, renk temadan), başlıktan önce', () => {
    expectSearchButton(render(<ProvinceScreen province={istanbul} section="gezilecek" />));
  });
});

describe('içeriği olmayan il: Harita sekmesi', () => {
  it('seçili il satırı sayılar yerine "hazırlanıyor" der ve il sayfasına bağlanır; komşular yerindedir', () => {
    const store = createMapViewStore();
    store.setMapProvince(34);
    const markup = render(
      <MapViewProvider store={store}>
        <MapScreen />
      </MapViewProvider>,
    );
    expect(markup).toContain('>İstanbul</h2>');
    expect(markup).toContain(`>${esc(strings.province.preparingTitle)}</p>`);
    expect(markup).toMatch(new RegExp(`<a href="#/il/34" class="[^"]*">${strings.map.openProvince}</a>`));
    expect(markup).not.toContain(strings.map.openProvinceMap);
    expect(markup).not.toContain('haritada');
    expect(markup).toContain('>Kocaeli</button>');
  });
});

describe('içeriği olmayan il: kayıt ayrıntısı', () => {
  it('içeriği olmayan ilde kayıt "bulunamadı" der', () => {
    const markup = renderToStaticMarkup(<RecordScreen province={istanbul} type="yer" id="23-harput-kalesi" />);
    expect(markup).toContain(esc(strings.record.notFoundTitle));
  });
});

describe('içeriği olmayan il: arama', () => {
  it('il sonucu olarak bulunur; kayıt listesi yok', () => {
    // Sorgu ili çalışma anında seçilir: Elazığ dışında, adıyla aramada tek il sonucu ve sıfır kayıt sonucu veren
    // ilk il (Elazığ kayıtlarının adında o il adı geçerse deneme yanlış kırılmasın).
    const target = provinces.find(
      (province) =>
        province.plate !== 23 &&
        searchProvinceNames(province.name, DEFAULT_ATLAS_FILTERS).length === 1 &&
        searchAtlas(province.name, DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL, 12, atlasByPlate).length === 0,
    );
    if (!target) {
      throw new Error('Adıyla aramada yalnızca kendisini bulan, kayıt sonucu vermeyen il seçilemedi');
    }
    expect(getAtlas(target.plate, atlasByPlate)).toBeUndefined();
    const markup = render(<SearchScreen />, target.name);
    expect(listHrefs(markup, strings.search.provincesListLabel)).toEqual([`#/il/${target.plate}`]);
    expect(listHrefs(markup, strings.search.recordsListLabel)).toBeNull();
    expect(markup).toContain(`>${esc(strings.search.countLabel(1))}</p>`);
    // Tek grupta grup etiketi yok.
    expect(markup).not.toContain(`>${esc(strings.search.recordsGroup)}</p>`);
  });
});
