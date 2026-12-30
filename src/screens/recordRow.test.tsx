// Liste satırı (Faz 12 tasarımı, 9): düzen, ekrana göre simge, etiket ve ek satır. Gerçek atlas verisiyle; yalnızca Malatya örnektir.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordRow } from '../components/RecordRow';
import { atlasByPlate } from '../data/atlas/index.ts';
import { getAtlas } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit, setWish, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import {
  JournalViewProvider,
  createJournalViewStore,
  type JournalList,
} from '../lib/journalViewState';
import { IDLE_STATE } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import type { RecordType, Section } from '../lib/route';
import { DEFAULT_ATLAS_FILTERS, type AtlasFilters } from '../lib/searchFilters';
import { SearchProvider, createSearchStore } from '../lib/searchState';
import { strings } from '../strings';
import { JournalScreen } from './JournalScreen';
import { NearbyScreen } from './NearbyScreen';
import { ProvinceScreen, SectionList } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';

// Malatya burada içerik düzeyi 1 olan, değişmeyen örnek ildir: atlasa içerik eklenmesi testleri kırmaz.
vi.mock('../data/atlas/index.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../data/atlas/index.ts')>();
  const { MALATYA_SAMPLE } = await import('../data/atlas/sampleProvinces.testHelper');
  return { ...original, atlasByPlate: Object.freeze({ ...original.atlasByPlate, 44: MALATYA_SAMPLE }) };
});

// venuesForFood kaç kez çağrıldı: uzun listelerde satır başına hesap yapılmadığını gösterir.
const calls = vi.hoisted(() => ({ venuesForFood: 0 }));
vi.mock('../data/atlas/lookup.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../data/atlas/lookup.ts')>();
  return {
    ...original,
    venuesForFood: (...args: Parameters<typeof original.venuesForFood>) => {
      calls.venuesForFood += 1;
      return original.venuesForFood(...args);
    },
  };
});

const elazig = provinces[22] as Province;
const malatya = provinces[43] as Province;
const atlas = getAtlas(23, atlasByPlate) as AtlasFile;
const place = atlas.places[0];
const food = atlas.foods[0];
const venue = atlas.venues[0];

const TAG = /<span class="inline-flex[^"]*rounded-full[^"]*">([^<]*)<\/span>/g;
// Ara'da kaydın neden bulunduğunu söyleyen satır.
const EXTRA_LINE = /<span class="mt-0\.5 truncate[^"]*">(İlçe|Metninde|Kaynak): /;
const VENUE_LINE = /Nerede yenir: |Nereden alınır: /;

function render(
  node: ReactNode,
  { journal = EMPTY_JOURNAL, filters = {}, query = '', rowLimit, list }: {
    journal?: Journal;
    filters?: Partial<AtlasFilters>;
    query?: string;
    rowLimit?: number;
    list?: JournalList;
  } = {},
): string {
  const view = createJournalViewStore();
  if (list) {
    view.setSection(list);
  }
  const position = { lat: 38.6748, lon: 39.2225, accuracy: 12, at: 0 };
  return renderToStaticMarkup(
    <JournalProvider initialState={readyState(journal)}>
      <LocationProvider initialState={{ ...IDLE_STATE, status: 'ready', position }}>
        <SearchProvider store={createSearchStore({
            query,
            filters: { ...DEFAULT_ATLAS_FILTERS, ...filters },
            ...(rowLimit && { rowLimit }),
          })}>
          <JournalViewProvider store={view}>{node}</JournalViewProvider>
        </SearchProvider>
      </LocationProvider>
    </JournalProvider>,
  );
}

function unesc(value: string): string {
  return value.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}

// Adı verilen listenin satırları.
function items(markup: string, label: string): string[] {
  const body = new RegExp(`<ul aria-label="${label}"[^>]*>([\\s\\S]*?)</ul>`).exec(markup)?.[1];
  expect(body, label).toBeDefined();
  return (body as string).split('</li>').slice(0, -1);
}

const nameOf = (item: string) => unesc(/<span class="font-serif[^"]*">([^<]*)</.exec(item)?.[1] ?? '');
const metaOf = (item: string) => unesc(/<span class="font-sans text-meta text-ink-muted[^"]*">([^<]*)</.exec(item)?.[1] ?? '');
const tagsOf = (item: string) => [...item.matchAll(TAG)].map((match) => match[1]);
// Satırın ilk simgesi: ekran okuyucu adı; gizliyse null.
function iconLabel(item: string): string | null {
  const svg = /<svg [^>]*viewBox="0 0 20 20"[^>]*>/.exec(item)?.[0];
  expect(svg, nameOf(item)).toBeDefined();
  const label = / role="img" aria-label="([^"]*)"/.exec(svg as string)?.[1];
  if (label === undefined) {
    expect(svg).toContain('aria-hidden="true"');
    return null;
  }
  return label;
}

const section = (province: Province, name: Section) =>
  items(render(<ProvinceScreen province={province} section={name} />), strings.sections[name]);

function rowClasses(item: string, pattern: RegExp): string[] {
  return (pattern.exec(item)?.[1] ?? '').split(' ');
}

// Ara ("Bu ay") ve Yakınımda (günün kaydı) tarihe göre çizilir.
beforeEach(() => {
  calls.venuesForFood = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('satır düzeni', () => {
  const markup = render(
    <RecordRow
      to={{ name: 'record', plate: 23, type: 'yer', id: place.id }}
      name="Ad"
      meta="Ek bilgi"
      icon={<svg data-icon="" />}
      tags={[{ text: 'Mutlaka' }, { text: 'Kapandı', tone: 'accent' }]}
      text="Metin"
      extra="Nerede yenir: A, B"
      markable
    />,
  );

  it('sırası: simge, ad, ek bilgi, etiketler, metin, ek satır, durum dairesi', () => {
    const parts = ['data-icon', '>Ad<', '>Ek bilgi<', '>Mutlaka<', '>Kapandı<', '>Metin<', '>Nerede yenir: A, B<', '<button'];
    const positions = parts.map((part) => markup.indexOf(part));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('simge adın satır yüksekliğindeki kutuda ortalanır; metinle arası inline boşluktur', () => {
    const box = rowClasses(markup, /<span class="([^"]*)"><svg data-icon/);
    expect(box).toEqual(expect.arrayContaining(['h-(--text-item--line-height)', 'items-center', 'shrink-0']));
    expect(markup).toMatch(/class="[^"]*\bgap-inline\b[^"]*\bborder-b border-divider\b[^"]*"><span class="[^"]*"><svg data-icon/);
  });

  it('liste öğesi ve bağlantıda gölge, çerçeve ve köşe yuvarlama yoktur', () => {
    for (const tag of [/<li class="([^"]*)"/, /<a [^>]*class="([^"]*)"/]) {
      const classes = rowClasses(markup, tag);
      expect(classes.length).toBeGreaterThan(1);
      expect(classes.filter((name) => /shadow|border|rounded|ring|outline/.test(name))).toEqual([]);
    }
  });

  it('ek bilgi kesilmez, alt satıra geçer; boşluksuz uzun sözcük de bölünüp satıra sığar', () => {
    const classes = rowClasses(markup, /<span class="([^"]*)">Ek bilgi</);
    expect(classes).toEqual(expect.arrayContaining(['text-meta', 'text-ink-muted', 'wrap-anywhere']));
    expect(classes.filter((name) => /^(truncate|line-clamp|whitespace-nowrap|text-nowrap|overflow-)/.test(name))).toEqual([]);
  });

  it('etiketler sığmazsa alta geçer ama kendi içinde bölünmez; ek satır tek satırda kesilir', () => {
    expect(rowClasses(markup, /<span class="([^"]*)"><span class="inline-flex/)).toEqual(
      expect.arrayContaining(['flex', 'flex-wrap', 'whitespace-nowrap']),
    );
    expect(rowClasses(markup, /<span class="([^"]*)">Nerede yenir/)).toEqual(
      expect.arrayContaining(['truncate', 'text-meta', 'text-ink-muted']),
    );
  });

  it('simge, etiket ve ek satır verilmezse hiçbiri için boş kutu çizilmez', () => {
    const plain = render(
      <RecordRow to={{ name: 'province', plate: 23, section: 'gezilecek' }} name="Ad" meta="Ek bilgi" tags={[]} />,
    );
    expect(plain).not.toContain('<svg');
    expect(plain).not.toContain('flex-wrap');
    expect(plain).not.toMatch(/<span[^>]*><\/span>/);
  });
});

describe('il sayfası', () => {
  it('yer ve lezzette simge gizli ve tür yazıdadır; mekânda simge adıyla bildirilir', () => {
    for (const item of section(elazig, 'gezilecek')) {
      const record = atlas.places.find(({ name }) => name === nameOf(item));
      expect(record, nameOf(item)).toBeDefined();
      expect(iconLabel(item)).toBeNull();
      expect(metaOf(item)).toContain(strings.placeKinds[record!.kind]);
    }
    for (const item of section(elazig, 'lezzetler')) {
      const record = atlas.foods.find(({ name }) => name === nameOf(item));
      expect(iconLabel(item)).toBeNull();
      expect(metaOf(item)).toBe(strings.foodCategories[record!.category]);
      expect(tagsOf(item).includes('Coğrafi işaretli')).toBe(record!.registered);
      expect(tagsOf(item).includes('Mutlaka')).toBe(record!.priority === 'mutlaka');
    }
    for (const item of section(elazig, 'mekanlar')) {
      const record = atlas.venues.find(({ name }) => name === nameOf(item));
      expect(iconLabel(item)).toBe(record!.role === 'satis' ? 'Satış' : 'Yeme içme');
      expect(tagsOf(item)).not.toContain('Mutlaka');
    }
  });

  it('rolü yazılmamış mekânın simgesi "Yeme içme" adıyla bildirilir', () => {
    const { venues } = getAtlas(44, atlasByPlate) as AtlasFile;
    expect(venues.length).toBeGreaterThan(0);
    expect(venues.filter(({ role }) => role !== undefined)).toEqual([]);
    expect(section(malatya, 'mekanlar').map(iconLabel)).toEqual(venues.map(() => 'Yeme içme'));
  });

  it('türü yazılmış mekânın satırı tür adıyla başlar, simgesi rolüyle bildirilir; ötekinin satırı değişmez', () => {
    const plain = { ...venue, foods: [], role: undefined, kind: undefined };
    const venues: AtlasFile['venues'] = [
      { ...plain, id: '23-a', name: 'A', kind: 'kebap' },
      { ...plain, id: '23-b', name: 'B' },
      { ...plain, id: '23-c', name: 'C', kind: 'urun', role: 'satis' },
    ];
    const rows = items(render(<SectionList plate={23} atlas={{ ...atlas, venues }} section="mekanlar" />), strings.sections.mekanlar);
    const byName = new Map(rows.map((item) => [nameOf(item), [iconLabel(item), metaOf(item).split(' · ').slice(-2).join(' · ')]]));
    expect(byName.get('A')).toEqual(['Yeme içme', `Kebapçı · ${venue.district}`]);
    expect(byName.get('B')?.[1]).toMatch(new RegExp(`${venue.district}$`));
    expect(byName.get('B')?.[1]).not.toContain('Yeme içme');
    expect(byName.get('C')).toEqual(['Satış', `Yöresel ürün · ${venue.district}`]);
  });

  it('durum ve "Asırlık" etiketleri satırda görünür', () => {
    const patched: AtlasFile = {
      ...atlas,
      places: [{ ...place, priority: 'vakit-varsa', status: 'gecici-kapali' }],
      venues: [{ ...venue, founded: 1900, status: 'kapandi' }],
    };
    const row = (name: Section) =>
      items(render(<SectionList plate={23} atlas={patched} section={name} />), strings.sections[name])[0];
    expect(tagsOf(row('gezilecek'))).toEqual(['Geçici olarak kapalı']);
    expect(tagsOf(row('mekanlar'))).toEqual(['Asırlık', 'Kapandı']);
  });

  it('Elazığ lezzetlerinde "Nerede yenir" ve "Nereden alınır" satırları, yerlerde "Mutlaka" çıkar', () => {
    const foods = section(elazig, 'lezzetler');
    expect(foods.some((item) => item.includes('>Nerede yenir: '))).toBe(true);
    expect(foods.some((item) => item.includes('>Nereden alınır: '))).toBe(true);
    const places = section(elazig, 'gezilecek');
    expect(places.some((item) => tagsOf(item).includes('Mutlaka'))).toBe(true);
    expect([...places, ...section(elazig, 'mekanlar')].filter((item) => VENUE_LINE.test(item))).toEqual([]);
  });

  it('içerik düzeyi 1 olan ilde liste çizilir ve hiçbir satırda "Mutlaka" yoktur', () => {
    const file = getAtlas(44, atlasByPlate) as AtlasFile;
    expect(file.contentLevel).toBe(1);
    const sizes = { gezilecek: file.places.length, lezzetler: file.foods.length, mekanlar: file.venues.length };
    for (const name of ['gezilecek', 'lezzetler', 'mekanlar'] as const) {
      const list = section(malatya, name);
      expect(list).toHaveLength(sizes[name]);
      expect(list.filter((item) => tagsOf(item).includes('Mutlaka'))).toEqual([]);
    }
  });

  it('"Ne alınır" kaydında tür satırının başında gizli simge vardır', () => {
    const markup = render(<ProvinceScreen province={elazig} section="alinir" />);
    const rows = [...markup.matchAll(/<\/h2><div class="[^"]*">(<svg [^>]*>)<path [^>]*><\/path><\/svg><p class="[^"]*">([^<]*)<\/p><\/div>/g)];
    expect(rows).toHaveLength(atlas.buys!.length);
    for (const [, svg, kind] of rows) {
      expect(svg).toContain('aria-hidden="true"');
      expect(Object.values(strings.buyKinds)).toContain(kind);
    }
  });
});

describe('Yakınımda', () => {
  it('satırda adıyla bildirilen simge ve etiketler vardır, ek satır yoktur', () => {
    const list = items(render(<NearbyScreen />), strings.nearby.listLabel);
    const names = new Set<string>([...Object.values(strings.placeKinds), ...Object.values(strings.venueRoles)]);
    for (const item of list) {
      expect(names).toContain(iconLabel(item));
      expect(item).not.toMatch(VENUE_LINE);
    }
    expect(iconLabel(list.find((item) => nameOf(item) === 'Harput Kalesi') as string)).toBe('Kale');
    expect(list.some((item) => tagsOf(item).includes('Mutlaka'))).toBe(true);
  });
});

describe('Ara ve Defterim: yalnızca simge', () => {
  const expected: Record<RecordType, string> = {
    yer: strings.placeKinds[place.kind],
    lezzet: strings.foodCategories[food.category],
    mekan: strings.venueRoles[venue.role ?? 'yeme-icme'],
  };

  // Bu ekranlarda tek etiket kapalı yerin ve mekânın durumudur; doğrudan il dosyalarından, satırın adresiyle.
  const statuses = new Map<string, string>(
    Object.values(atlasByPlate).flatMap(({ province, places, venues }) =>
      ([['yer', places], ['mekan', venues]] as const).flatMap(([type, records]) =>
        records.flatMap(({ id, status }) => (status ? [[`#/il/${province}/${type}/${id}`, strings.record.statuses[status]] as const] : [])),
      ),
    ),
  );
  const statusOf = (item: string) => statuses.get(/<a [^>]*href="([^"]*)"/.exec(item)?.[1] ?? '');

  function expectIconOnly(list: string[]) {
    for (const item of list) {
      expect(iconLabel(item)).not.toBeNull();
      expect(tagsOf(item), nameOf(item)).toEqual([statusOf(item)].filter(Boolean));
      expect(item).not.toMatch(VENUE_LINE);
    }
    expect(calls.venuesForFood).toBe(0);
  }

  it('bütün atlas listelenirken durum dışında etiket ve boş sorguda ek satır yoktur, lezzet mekânları hesaplanmaz', () => {
    const list = items(
      render(<SearchScreen />, { filters: { status: 'unmarked' }, rowLimit: Infinity }),
      strings.search.recordsListLabel,
    );
    expect(list.length).toBeGreaterThan(2000);
    expectIconOnly(list);
    expect(list.filter((item) => tagsOf(item).length > 0)).toHaveLength(statuses.size);
    const row = (name: string) => list.find((item) => nameOf(item) === name && metaOf(item).endsWith('Elazığ')) as string;
    expect(iconLabel(row(place.name))).toBe(expected.yer);
    expect(iconLabel(row(food.name))).toBe(expected.lezzet);
    expect(iconLabel(row(venue.name))).toBe(expected.mekan);
    expect(metaOf(row(food.name))).toBe('Lezzetler · Elazığ');
    expect(list.filter((item) => EXTRA_LINE.test(item))).toEqual([]);
  });

  it("Ara'da ek satır yalnızca ad dışında eşleşen kayıttadır; durum dışında etiket ve mekân hesabı yine yoktur", () => {
    const markup = render(<SearchScreen />, { query: 'selçuklu', rowLimit: Infinity });
    const kinds = [undefined, 'İlçe', 'Metninde', 'Kaynak'];
    Object.values(strings.search.tierLists).forEach((label, index) => {
      const list = markup.includes(`aria-label="${label}"`) ? items(markup, label) : [];
      // Ad, ilçe ve metin bu sorguda hep doludur; kaynak adında geçmeyebilir.
      expect(index === 3 || list.length > 0, label).toBe(true);
      expectIconOnly(list);
      for (const item of list) {
        expect(EXTRA_LINE.exec(item)?.[1], label).toBe(kinds[index]);
      }
    });
  });

  it("Ara'da il satırı simgesizdir", () => {
    const list = items(render(<SearchScreen />, { query: 'elazığ' }), strings.search.provincesListLabel);
    expect(list).toHaveLength(1);
    expect(list[0]).not.toContain('<svg');
  });

  const records = [
    ['yer', place.id],
    ['lezzet', food.id],
    ['mekan', venue.id],
  ] as const;

  it.each([
    ['visited', strings.journal.listLabel],
    ['wished', strings.journal.lists.wished],
  ] as const)("Defterim'in %s bölümünde üç türün simgesi de adıyla bildirilir", (list, label) => {
    const journal = records.reduce<Journal>(
      (current, [type, id]) =>
        list === 'visited'
          ? addVisit(current, type, id, '2026-12-01')
          : setWish(current, type, id, true, '2026-12-01'),
      EMPTY_JOURNAL,
    );
    const rows = items(render(<JournalScreen />, { journal, list }), label);
    expect(rows.map(iconLabel).sort()).toEqual(Object.values(expected).sort());
    expectIconOnly(rows);
  });
});

describe('kayıt sayfası', () => {
  // Adın altındaki ek bilgi satırı: simgenin adı (gizliyse null) ve metin.
  function headerLine(type: RecordType, id: string): { label: string | null; meta: string } {
    const markup = render(<RecordScreen province={elazig} type={type} id={id} />);
    const line = /<\/h1>([\s\S]*?<\/p>)/.exec(markup)?.[1] ?? '';
    expect(line.indexOf('<svg')).toBeGreaterThan(0);
    expect(line.indexOf('<svg')).toBeLessThan(line.indexOf('<p '));
    return { label: iconLabel(line), meta: /<p [^>]*>([^<]*)<\/p>/.exec(line)?.[1] ?? '' };
  }

  it('ek bilgi satırı simgeyle başlar; yer ve lezzette gizli, mekânda adlıdır', () => {
    const kale = headerLine('yer', place.id);
    expect(kale.label).toBeNull();
    expect(kale.meta).toContain(strings.placeKinds[place.kind]);
    const lezzet = headerLine('lezzet', food.id);
    expect(lezzet.label).toBeNull();
    expect(lezzet.meta).toContain(strings.foodCategories[food.category]);
    expect(headerLine('mekan', venue.id).label).toBe(strings.venueRoles[venue.role ?? 'yeme-icme']);
  });

  it('"Nerede yenir" ve "Nereden alınır" mekân satırlarında yalnızca adlı simge vardır', () => {
    const linked = (role: 'yeme-icme' | 'satis') =>
      atlas.foods.find(({ id }) => atlas.venues.some((item) => (item.role ?? 'yeme-icme') === role && item.foods.includes(id)))!;
    for (const [role, title] of [
      ['yeme-icme', strings.record.whereToEat],
      ['satis', strings.record.whereToBuy],
    ] as const) {
      const markup = render(<RecordScreen province={elazig} type="lezzet" id={linked(role).id} />);
      const rows = items(markup, title).filter((item) => item.includes('<a '));
      expect(rows.length).toBeGreaterThan(0);
      for (const item of rows) {
        expect(iconLabel(item)).toBe(strings.venueRoles[role]);
        expect(tagsOf(item)).toEqual([]);
        expect(item).not.toMatch(VENUE_LINE);
      }
    }
  });
});
