// F10-06: il sayfasının başı ve "Ne alınır" bölümü (tasarım 8.2). Elazığ (23) gerçek verisiyle, yeni alanları
// taşımayan il alanları atılmış İstanbul (34), yalnızca "Ne zaman gidilir" yazılan il Malatya (44) ile denenir; öteki
// illere içerik eklenmesi testleri kırmaz.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { atlasByPlate } from '../data/atlas/index.ts';
import { countRecords, getAtlas } from '../data/atlas/lookup';
import { recordsByDistance } from '../data/atlas/nearby';
import type { AtlasBuy, AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { readyState } from '../lib/journal/controller';
import { journalCounters, journalEntries } from '../lib/journal/derived';
import { EMPTY_JOURNAL, addVisit, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { RECORD_TYPES, SECTIONS, type Section } from '../lib/route';
import { searchAtlas } from '../lib/searchCore';
import { DEFAULT_ATLAS_FILTERS } from '../lib/searchFilters';
import { SearchProvider, createSearchStore } from '../lib/searchState';
import { strings } from '../strings';
import { headingProblems, parseMarkup, textProblems, widthProblems } from './a11yRules.testHelper';
import { JournalScreen } from './JournalScreen';
import { ProvinceScreen, SectionList } from './ProvinceScreen';
import { SearchScreen } from './SearchScreen';

// Aylar listesinin en uzun metni.
const WHEN_TO_GO = vi.hoisted(
  () => 'Nisan, mayıs, haziran, eylül ve ekim gezmek için ılımandır. Nisan ve mayısta sık sık yağmur yağar; temmuz ve ağustos sıcak geçer.',
);

vi.mock('../data/atlas/index.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../data/atlas/index.ts')>();
  const bareFile = (plate: number) => {
    const bare = { ...original.atlasByPlate[plate], contentLevel: 1 as const };
    delete bare.tagline;
    delete bare.intro;
    delete bare.whenToGo;
    delete bare.bestMonths;
    delete bare.buys;
    delete bare.badges;
    return bare;
  };
  const monthsOnly = { ...bareFile(44), whenToGo: WHEN_TO_GO, bestMonths: [4, 5, 6, 9, 10] };
  return { ...original, atlasByPlate: Object.freeze({ ...original.atlasByPlate, 34: bareFile(34), 44: monthsOnly }) };
});

const elazig = provinces[22] as Province;
const istanbul = provinces[33] as Province;
const malatya = provinces[43] as Province;
const atlas = getAtlas(23, atlasByPlate) as AtlasFile;
const buys = atlas.buys as AtlasBuy[];

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

function renderProvince(province: Province, section: Section = 'gezilecek'): string {
  return renderToStaticMarkup(<ProvinceScreen province={province} section={section} />);
}

function renderBuys(items: AtlasBuy[]): string {
  return renderToStaticMarkup(<SectionList plate={23} atlas={{ ...atlas, buys: items }} section="alinir" />);
}

// Uygulamayı verilen adresle açar (ilk çizim).
function renderAt(hash: string): string {
  vi.stubGlobal('window', { location: { hash }, history: { state: null }, scrollY: 0 });
  return renderToStaticMarkup(<App />);
}

// Bölüm sekmeleri: ad ve seçili olup olmadığı.
function tabs(markup: string): { name: string; selected: boolean }[] {
  const nav = /<nav aria-label="Bölümler"[^>]*>([\s\S]*?)<\/nav>/.exec(markup)?.[1] ?? '';
  return [...nav.matchAll(/<button [^>]*aria-pressed="(true|false)"[^>]*>([^<]*)<\/button>/g)].map((match) => ({
    name: match[2],
    selected: match[1] === 'true',
  }));
}

function selectedTab(markup: string): string | undefined {
  return tabs(markup).find((tab) => tab.selected)?.name;
}

function expectInOrder(markup: string, parts: string[]) {
  let from = 0;
  for (const part of parts) {
    const index = markup.indexOf(esc(part), from);
    expect(index, part).toBeGreaterThanOrEqual(0);
    from = index + esc(part).length;
  }
}

// Ara'nın "Bu ay" bölümü ve Yakınımda'daki günün kaydı tarihe bağlıdır.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ölçüt 1: il sayfasının başı', () => {
  it('tagline, intro ve whenToGo olmayan ilde sayfa bugünkü görünümdedir', () => {
    const markup = renderProvince(istanbul);
    // Addan hemen sonra ilerleme satırı, ilerleme çubuğundan hemen sonra sekmeler gelir.
    expect(markup).toMatch(/<\/h1><p class="font-sans text-body text-ink-muted">Gezilen /);
    expect(markup).toMatch(/role="progressbar"[^>]*><div [^>]*><\/div><\/div><a href="#\/pasaport\/34"[^>]*>[^<]*<\/a><\/div><\/header><div aria-hidden="true"><\/div><nav /);
    expect(markup).not.toContain('text-hook');
    expect(markup).not.toContain('Ne zaman gidilir');
    expect(tabs(markup).map((tab) => tab.name)).toEqual(['Gezilecek', 'Lezzetler', 'Mekânlar']);
  });

  it('yalnızca "Ne zaman gidilir" yazılan ilde satır ilerleme ile sekmelerin arasında tek başınadır; boş parça çizilmez, metin kesilmez', () => {
    const markup = renderProvince(malatya);
    // Kapak cümlesinin yeri boş kalmaz: addan hemen sonra ilerleme satırı gelir.
    expect(markup).toMatch(/<\/h1><p class="font-sans text-body text-ink-muted">Gezilen /);
    expect(markup).not.toContain('text-hook');
    const [, box, line] = /<\/header><div class="([^"]*)">(.*?)<\/div><div aria-hidden="true"><\/div><nav /.exec(markup) ?? [];
    expect(line).toBe(`<p>${esc(`Ne zaman gidilir: ${WHEN_TO_GO}`)}</p>`);
    expect(box.split(' ')).toEqual(expect.arrayContaining(['px-margin', 'pb-5', 'text-body', 'text-ink']));
    // Uzun metin alt satıra geçer.
    expect(box.split(' ').filter((name) => /^(truncate|line-clamp|whitespace|overflow|h-|max-h-)/.test(name))).toEqual([]);
    const root = parseMarkup(markup);
    expect([...widthProblems(root), ...textProblems(root), ...headingProblems(root)]).toEqual([]);
  });

  it('verisi olan ilde kapak cümlesi adın, giriş ve "Ne zaman gidilir" ilerlemenin altındadır', () => {
    const markup = renderProvince(elazig);
    expectInOrder(markup, [
      'Elazığ',
      atlas.tagline as string,
      'Gezilen ',
      atlas.intro as string,
      `Ne zaman gidilir: ${atlas.whenToGo}`,
      'Gezilecek',
    ]);
    // Kapak cümlesi kancayla aynı tema değerlerini kullanır.
    const classes = new RegExp(`<p class="([^"]*)">${esc(atlas.tagline as string)}</p>`).exec(markup)?.[1].split(' ');
    expect(classes).toEqual(expect.arrayContaining(['font-serif', 'italic', 'text-hook']));
  });
});

describe('ölçüt 2: "Ne alınır" olmayan il ve kayıt biçimindeki adres', () => {
  it('buys olmayan ilde sekme yoktur; #/il/34/alinir "Gezilecek" bölümünü açar', () => {
    for (const hash of ['#/il/34/alinir', '#/il/34/alinir/34-olmayan']) {
      const markup = renderAt(hash);
      expect(tabs(markup).map((tab) => tab.name), hash).toEqual(['Gezilecek', 'Lezzetler', 'Mekânlar']);
      expect(selectedTab(markup), hash).toBe('Gezilecek');
      expect(markup, hash).toContain('<ul aria-label="Gezilecek"');
      expect(markup, hash).not.toContain('Ne alınır');
    }
  });

  it('#/il/23/alinir/<kimlik> kayıt sayfası açmaz, bölümün kendisini açar', () => {
    const section = renderAt('#/il/23/alinir');
    expect(selectedTab(section)).toBe('Ne alınır');
    for (const id of [buys[0].id, 'olmayan']) {
      const markup = renderAt(`#/il/23/alinir/${id}`);
      expect(markup).toBe(section);
      expect(markup).not.toContain(strings.record.notFoundTitle);
    }
  });
});

describe('ölçüt 3: "Ne alınır" bölümü', () => {
  it('sekme dördüncü sıradadır; satırlar bağlantı değildir ve işaret düğmesi taşımaz', () => {
    expect(SECTIONS.indexOf('alinir')).toBe(3);
    const markup = renderProvince(elazig, 'alinir');
    expect(tabs(markup)).toEqual([
      { name: 'Gezilecek', selected: false },
      { name: 'Lezzetler', selected: false },
      { name: 'Mekânlar', selected: false },
      { name: 'Ne alınır', selected: true },
    ]);
    const body = markup.slice(markup.indexOf('<ul aria-label="Ne alınır"'), markup.indexOf('</main>'));
    // Bölümdeki bağlantılar yalnızca kaynak adresleridir; uygulama içi bağlantı ve düğme yoktur.
    expect(body).not.toContain('href="#');
    expect(body).not.toContain('<button');
    for (const buy of buys) {
      expect(body, buy.id).toContain(`>${esc(buy.name)}</h2>`);
    }
  });

  it('her kayıt ad, tür, kanca, tanım, satış yeri ve kaynaklarıyla tam metin, ada göre listelenir', () => {
    const markup = renderProvince(elazig, 'alinir');
    expect(markup).toContain(strings.sortOrder.byName);
    const names = [...markup.matchAll(/<h2 [^>]*>([^<]*)<\/h2>/g)].map((match) => match[1]);
    expect(names).toEqual(['Bakır İşi', 'İğne Oyası', 'Sekiz Köşe Şapka']);
    for (const buy of buys) {
      expectInOrder(markup, [
        buy.name,
        'El sanatı',
        buy.hook as string,
        buy.description,
        ...(buy.whereToBuy ? ['Nereden alınır', ...buy.whereToBuy.map((source) => source.name)] : []),
        'KAYNAKLAR',
        ...buy.sources,
      ]);
    }
  });

  it('tescil künyesi varsa satırları görünür; isteğe bağlı parçalar yalnızca verisi varsa çizilir', () => {
    const plain: AtlasBuy = {
      id: '23-ornek',
      name: 'Örnek',
      kind: 'hediyelik',
      description: 'Örnek tanım.',
      sources: ['Kaynak A', 'Kaynak B'],
      verifiedOn: '2026-12-01',
    };
    const bare = renderBuys([plain]);
    expectInOrder(bare, ['Örnek', 'Hediyelik', 'Örnek tanım.', 'KAYNAKLAR', 'Kaynak A', 'Kaynak B']);
    for (const absent of ['text-hook', 'TESCİL KÜNYESİ', 'Nereden alınır']) {
      expect(bare).not.toContain(absent);
    }
    const registered = renderBuys([{ ...plain, registration: { no: 123, date: '2020-03-04', holder: 'Örnek Oda' } }]);
    expectInOrder(registered, ['TESCİL KÜNYESİ', 'Tescil no', '123', 'Tescil tarihi', '04.03.2020', 'Tescil ettiren', 'Örnek Oda']);
    expect(registered).not.toContain('Coğrafi sınır');
  });
});

describe('ölçüt 4: buys kayıtları öteki ekranlarda yoktur', () => {
  // Elle bozulmuş defter: ne alınır kimlikleri kayıt türleriyle işaretlenmiş gibi.
  const journal: Journal = buys.reduce<Journal>(
    (current, buy) => RECORD_TYPES.reduce((inner, type) => addVisit(inner, type, buy.id, '2026-12-01'), current),
    EMPTY_JOURNAL,
  );
  const ids = new Set(buys.map((buy) => buy.id));

  function render(node: ReactNode, query = ''): string {
    return renderToStaticMarkup(
      <JournalProvider initialState={readyState(journal)}>
        <SearchProvider store={createSearchStore({ query })}>{node}</SearchProvider>
      </JournalProvider>,
    );
  }

  it('aramada yoktur', () => {
    for (const buy of buys) {
      const hits = searchAtlas(buy.name, DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL, 12, atlasByPlate);
      expect(hits.filter(({ hit }) => ids.has(hit.record.id)), buy.id).toEqual([]);
      expect(render(<SearchScreen />, buy.name), buy.id).not.toContain(buy.id);
    }
  });

  it("Yakınımda'da yoktur", () => {
    const nearby = recordsByDistance({ lat: 38.68, lon: 39.22 }, atlasByPlate);
    expect(nearby.length).toBeGreaterThan(0);
    expect(nearby.filter((item) => ids.has(item.entry.record.id))).toEqual([]);
  });

  it("Defterim'de ve sayaçlarda yoktur", () => {
    expect(journalEntries(journal, atlasByPlate)).toEqual([]);
    expect(journalCounters(journal, atlasByPlate)).toEqual({ places: 0, foods: 0, venues: 0, provinces: 0, wishes: 0 });
    const markup = render(<JournalScreen />);
    for (const buy of buys) {
      expect(markup).not.toContain(esc(buy.name));
    }
  });

  it('ilerleme satırında ve iller listesindeki toplamda sayılmaz', () => {
    const markup = render(<ProvinceScreen province={elazig} section="alinir" />);
    expect(markup).toContain(
      strings.province.progress(0, atlas.places.length, 0, atlas.foods.length, 0, atlas.venues.length),
    );
    expect(markup).toContain('aria-valuenow="0"');
    expect(countRecords(atlas)).toEqual(countRecords({ ...atlas, buys: undefined }));
  });
});
