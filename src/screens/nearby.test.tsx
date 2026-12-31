// F1-05 ekranları: Yakınımda'nın her durumu, il sayfasında yakından uzağa sıralama (ölçüt 4), kayıt ayrıntısında mesafe.
// Yakınımda'nın tür ve durum çipleri: düğmelerin işleyicileri JSX üretilirken yakalanıp doğrudan çağrılır (DOM yok).
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chipClass } from '../components/Chip';
import { atlasByPlate } from '../data/atlas/index.ts';
import { foodsForVenue, getAtlas, sortByName, venuesForFood } from '../data/atlas/lookup';
import { filterNearby, nearbyRecords, nearestRecord, unlocatedVenueCount, type NearbyFilters } from '../data/atlas/nearby';
import { WITH_APPROXIMATE } from '../data/atlas/position';
import type { AtlasFile, Venue } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { provinceAt } from '../data/turkeyMap';
import { formatDistance, sortByDistance } from '../lib/distance';
import { createJournalController, readyState, type JournalController } from '../lib/journal/controller';
import { EMPTY_JOURNAL, type JournalRecord } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import {
  IDLE_STATE,
  RADIUS_OPTIONS,
  createLocationController,
  type LocationController,
  type LocationState,
} from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { MapViewProvider, createMapViewStore } from '../lib/mapViewState';
import { formatRoute, type RecordType } from '../lib/route';
import { formatClockTr } from '../lib/turkish';
import { strings } from '../strings';
import { NearbyScreen } from './NearbyScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';
import { foodListMeta, placeMeta, venueListMeta } from './recordText';

type Props = Record<string, unknown>;
const jsx = vi.hoisted(() => ({ elements: [] as { type: string; props: Record<string, unknown> }[] }));

vi.mock('react/jsx-dev-runtime', async (importOriginal) => {
  const original = await importOriginal<typeof import('react/jsx-dev-runtime')>();
  const jsxDEV: typeof original.jsxDEV = (type, props, ...rest) => {
    if (typeof type === 'string') {
      jsx.elements.push({ type, props: props as Record<string, unknown> });
    }
    return original.jsxDEV(type, props, ...rest);
  };
  return { ...original, jsxDEV };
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

// Elazığ merkezi; 13 Aralık 2026 10.52 (cihazın yerel saati).
const CENTER = { lat: 38.6748, lon: 39.2225 };
const AT = new Date(2026, 11, 13, 10, 52).getTime();
// Türkiye dışında, ekvator ile başlangıç meridyeninin kesişimi: Türkiye'deki her kayda binlerce km uzak; en büyük
// yarıçapta (100 km) bile hiç kayıt yoktur, hangi ile içerik eklenirse eklensin.
const FAR_FROM_TURKEY = { lat: 0, lon: 0 };

function located(overrides: Partial<LocationState> = {}, origin = CENTER, accuracy = 12): LocationState {
  return {
    ...IDLE_STATE,
    status: 'ready',
    position: { lat: origin.lat, lon: origin.lon, accuracy, at: AT },
    ...overrides,
  };
}

function render(node: ReactNode, location: LocationState): string {
  return renderToStaticMarkup(
    <JournalProvider initialState={readyState(EMPTY_JOURNAL)}>
      <LocationProvider initialState={location}>{node}</LocationProvider>
    </JournalProvider>,
  );
}

function mainRegion(markup: string): string {
  const start = markup.indexOf('<main');
  const end = markup.indexOf('</main>');
  expect(start).toBeGreaterThanOrEqual(0);
  return markup.slice(start, end);
}

function buttonTags(markup: string): string[] {
  return [...markup.matchAll(/<button [^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0]);
}

function buttonWithText(markup: string, text: string): string | undefined {
  return buttonTags(markup).find((tag) => tag.endsWith(`>${esc(text)}</button>`));
}

// Bir listenin içindeki kayıt bağlantıları ve ek bilgi satırları, sırasıyla.
function list(markup: string, label: string): { hrefs: string[]; metas: string[] } {
  const match = new RegExp(`<ul aria-label="${esc(label)}"[^>]*>([\\s\\S]*?)</ul>`).exec(markup);
  expect(match, label).not.toBeNull();
  const body = match?.[1] ?? '';
  return {
    hrefs: [...body.matchAll(/<a href="([^"]*)"/g)].map((m) => m[1]),
    metas: [...body.matchAll(/<span class="font-sans text-meta text-ink-muted[^"]*">([^<]*)<\/span>/g)].map((m) => m[1]),
  };
}

const DISTANCE_PREFIX = /^\d[\d.]*(,\d)? k?m · /;

// Yakınımda'daki günün kaydı tarihe bağlıdır.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Yakınımda: konum yokken durumlar', () => {
  it('idle: yalnızca başlık', () => {
    const main = mainRegion(render(<NearbyScreen />, IDLE_STATE));
    expect(main).toContain(`>${esc(strings.nearby.title)}</h1>`);
    // Tek düğme günün kaydının dairesidir.
    expect(buttonTags(main)).toHaveLength(1);
    expect(main).not.toContain('<h2');
    expect(main).not.toContain('role="status"');
    expect(main).not.toContain('KM İÇİNDE');
    // Geri düğmesi yok.
    expect(main).not.toContain(`aria-label="${esc(strings.nav.back)}"`);
  });

  const cases = [
    { status: 'prompt', text: strings.nearby.prompt, action: 'Konumu kullan' },
    { status: 'denied', text: strings.nearby.denied, action: 'Yeniden dene' },
    { status: 'off', text: strings.nearby.off, action: 'Yeniden dene' },
    { status: 'error', text: strings.nearby.error, action: 'Yeniden dene' },
  ] as const;

  for (const { status, text, action } of cases) {
    it(`${status}: başlık, açıklama, birincil düğme ve İllere git`, () => {
      const main = mainRegion(render(<NearbyScreen />, { ...IDLE_STATE, status }));
      expect(main).toContain(`>${esc(text.title)}</h2>`);
      expect(main).toContain(esc(text.body));
      const button = buttonWithText(main, action);
      expect(button, status).toBeDefined();
      expect(button).toContain('bg-accent');
      expect(button).toContain('text-on-accent');
      expect(button).toContain('min-h-touch ');
      // Öteki düğme günün kaydının dairesidir.
      expect(buttonTags(main)).toHaveLength(2);
      expect(main).toContain(`href="#/iller"`);
      expect(main).toContain(`>${esc(strings.nearby.goToProvinces)}</a>`);
      expect(main).not.toContain('KM İÇİNDE');
      expect(main).not.toContain('aria-pressed');
    });
  }

  it('durum metinleri karttaki gibi', () => {
    expect(strings.nearby.prompt.title).toBe('Yakındaki yerleri görmek için konumunu kullan');
    expect(strings.nearby.prompt.body).toBe(
      "Konumun yalnızca uygulama açıkken kullanılır: mesafeleri hesaplamak, yerini haritada göstermek, Rotam'ı sıralamak ve Yol üstü'nde başlangıç ilini seçmek için. Uygulama, konumunu hiçbir yere göndermez; konumu telefonun kendisi hesaplar, çoğunlukla Google Play hizmetleriyle. Konumun saklanmaz; tek istisna, kendi eklediğin yer için senin yazdığın ya da dosyadan aldığın noktadır.",
    );
    expect(strings.nearby.denied.title).toBe('Konum izni kapalı');
    expect(strings.nearby.off.title).toBe('Telefonun konumu kapalı');
    expect(strings.nearby.off.body).toBe("Hızlı ayarlardan Konum'u açıp yeniden dene.");
    expect(strings.nearby.error.title).toBe('Konum alınamadı');
  });

  it('locating: "Konum alınıyor…" durum satırı', () => {
    const main = mainRegion(render(<NearbyScreen />, { ...IDLE_STATE, status: 'locating' }));
    expect(main).toContain(`<p role="status"`);
    expect(main).toContain(`>${esc(strings.nearby.locating)}</p>`);
    // Tek düğme günün kaydının dairesidir.
    expect(buttonTags(main)).toHaveLength(1);
  });
});

describe('Yakınımda: konum varken', () => {
  it('Elazığ merkezinde 20 km: sayı etiketi, yarıçap seçimi, sıralı ve mesafeli liste', () => {
    const markup = render(<NearbyScreen />, located());
    const main = mainRegion(markup);
    const expected = nearbyRecords(CENTER, 20, atlasByPlate, WITH_APPROXIMATE);
    expect(expected.length).toBeGreaterThan(0);
    expect(main).toContain(`>${strings.nearby.countLabel(20, expected.length)}</p>`);
    expect(strings.nearby.countLabel(20, 14)).toBe('20 KM İÇİNDE 14 KAYIT');

    // Yarıçap seçimi.
    expect(main).toContain(`role="group" aria-label="${esc(strings.nearby.radiusLabel)}"`);
    for (const radius of RADIUS_OPTIONS) {
      const tag = buttonWithText(main, `${radius} km`);
      expect(tag, String(radius)).toBeDefined();
      expect(tag).toContain(`aria-pressed="${radius === 20}"`);
      expect(tag).toContain('rounded-full');
      expect(tag).toContain('min-h-touch-min');
      expect(tag).toContain(radius === 20 ? 'bg-accent' : 'border-ink');
    }

    // Liste: yakından uzağa, mesafe başta, il ve bölüm.
    const rows = list(main, strings.nearby.listLabel);
    expect(rows.hrefs).toEqual(
      expected.map((item) =>
        formatRoute({ name: 'record', plate: item.entry.plate, type: item.entry.type, id: item.entry.record.id }),
      ),
    );
    // İl adı her kaydın kendi ilinden gelir (yarıçap il sınırına bakmaz); merkezdeki kayıtlar Elazığ'dır.
    const provinceNameOf = (plate: number) => provinces.find((province) => province.plate === plate)?.name;
    expect(expected[0].entry.plate).toBe(23);
    expect(rows.metas).toEqual(
      expected.map((item) =>
        esc(
          `${formatDistance(item.distanceKm)} · ${provinceNameOf(item.entry.plate) ?? ''} · ${item.entry.type === 'yer' ? 'Gezilecek' : 'Mekânlar'}`,
        ),
      ),
    );
    expect(rows.metas[0]).toContain(esc(' · Elazığ · '));
    for (const item of expected) {
      expect(main).toContain(esc(item.entry.record.why ?? ''));
      expect(main).toContain(esc(strings.mark.markLabel(item.entry.record.name)));
    }

    // Konum satırı.
    expect(main).toContain(esc(strings.nearby.lastFix(formatClockTr(AT))));
    expect(formatClockTr(AT)).toBe('10.52');
    expect(main).toContain('Son konum: 10.52');
    expect(buttonWithText(main, strings.nearby.refresh)).toBeDefined();
    expect(main).toContain(esc(strings.nearby.straightLine));
    expect(main).not.toContain(esc(strings.nearby.coarse));
    expect(main).not.toContain(esc(strings.nearby.emptyTitle));
  });

  it('her yarıçapta sayı ve liste derlemeyle aynı', () => {
    for (const radius of RADIUS_OPTIONS) {
      const main = mainRegion(render(<NearbyScreen />, located({ radiusKm: radius })));
      const expected = nearbyRecords(CENTER, radius, atlasByPlate, WITH_APPROXIMATE);
      expect(main).toContain(`>${radius} KM İÇİNDE ${expected.length} KAYIT</p>`);
      expect(list(main, strings.nearby.listLabel).hrefs).toHaveLength(expected.length);
    }
  });

  it('doğruluk 1000 metreden kötüyse yaklaşık konum uyarısı', () => {
    expect(mainRegion(render(<NearbyScreen />, located({}, CENTER, 1500)))).toContain(esc(strings.nearby.coarse));
    expect(mainRegion(render(<NearbyScreen />, located({}, CENTER, 1000)))).not.toContain(esc(strings.nearby.coarse));
  });

  it('yenilenirken "Konum yenileniyor…", liste kalır', () => {
    const main = mainRegion(render(<NearbyScreen />, located({ status: 'locating' })));
    expect(main).toContain(esc(strings.nearby.refreshing));
    expect(main).not.toContain(esc(strings.nearby.locating));
    expect(list(main, strings.nearby.listLabel).hrefs.length).toBeGreaterThan(0);
  });

  it('yenileme başarısızsa son konumla uyarı ve "Yeniden dene", liste kalır', () => {
    for (const status of ['error', 'off'] as const) {
      const main = mainRegion(render(<NearbyScreen />, located({ status, errorKind: status === 'off' ? 'off' : 'timeout' })));
      expect(main).toContain(esc('Konum yenilenemedi. Son konum: 10.52'));
      expect(buttonWithText(main, strings.nearby.retry)).toBeDefined();
      expect(buttonWithText(main, strings.nearby.refresh)).toBeUndefined();
      expect(list(main, strings.nearby.listLabel).hrefs.length).toBeGreaterThan(0);
      expect(main).not.toContain(esc(strings.nearby.error.title));
    }
  });

  it('yarıçapta kayıt yoksa: başlık, açıklama ve en yakın kayda bağlantı', () => {
    // En büyük yarıçap seçeneği 100 km.
    expect(Math.max(...RADIUS_OPTIONS)).toBe(100);
    expect(nearbyRecords(FAR_FROM_TURKEY, 100, atlasByPlate, WITH_APPROXIMATE)).toEqual([]);
    const main = mainRegion(render(<NearbyScreen />, located({ radiusKm: 100 }, FAR_FROM_TURKEY)));
    const nearest = nearestRecord(FAR_FROM_TURKEY, atlasByPlate, WITH_APPROXIMATE);
    expect(nearest).toBeDefined();
    expect(main).toContain('>100 KM İÇİNDE 0 KAYIT</p>');
    expect(main).toContain(`>${esc(strings.nearby.emptyTitle)}</h2>`);
    expect(main).toContain(esc(strings.nearby.emptyBody));
    const text = strings.nearby.nearest(nearest?.entry.record.name ?? '', formatDistance(nearest?.distanceKm ?? 0));
    expect(text).toMatch(/^En yakın kayıt: .+, \d[\d.]* km$/);
    expect(main).toContain(`>${esc(text)}</a>`);
    expect(main).toContain(
      `href="${esc(formatRoute({ name: 'record', plate: nearest?.entry.plate ?? 0, type: nearest?.entry.type ?? 'yer', id: nearest?.entry.record.id ?? '' }))}"`,
    );
    expect(main).not.toContain(`aria-label="${esc(strings.nearby.listLabel)}"`);
    // Yarıçap seçimi kalır: genişletilebilsin.
    expect(main).toContain('aria-pressed="true"');
  });
});

describe('Yakınımda: tür ve durum çipleri', () => {
  const NOW = new Date(2026, 11, 22, 15, 30);
  const KINDS = [
    ['all', 'Hepsi'],
    ['yer', 'Gezilecek'],
    ['mekan', 'Mekânlar'],
  ] as const;
  const STATUSES = [
    ['all', 'Hepsi'],
    ['unvisited', 'Gitmediklerim'],
    ['wished', 'İstediklerim'],
  ] as const;

  const journals: JournalController[] = [];
  afterEach(() => {
    for (const journal of journals.splice(0)) {
      journal.dispose();
    }
  });

  function openJournal(entries: Record<string, JournalRecord> = {}): JournalController {
    const journal = createJournalController({
      storage: createJournalStorage(createMemoryAdapter(), () => NOW),
      now: () => NOW,
      initialState: readyState({ schemaVersion: 4, entries }),
    });
    journals.push(journal);
    return journal;
  }

  function openLocation(initialState: LocationState = located()): LocationController {
    return createLocationController({
      source: { check: () => Promise.resolve('granted'), locate: () => Promise.reject(new Error('beklenmeyen istek')) },
      initialState,
    });
  }

  function draw(location: LocationController, journal: JournalController, node: ReactNode = <NearbyScreen />): string {
    jsx.elements.length = 0;
    return mainRegion(
      renderToStaticMarkup(
        <JournalProvider controller={journal}>
          <LocationProvider controller={location}>{node}</LocationProvider>
        </JournalProvider>,
      ),
    );
  }

  // Son çizimdeki düğmeye basar; grup verilirse yalnızca o çip grubunda aranır ("Hepsi" iki grupta da var).
  function press(text: string, group?: string) {
    let current: unknown;
    const found: Props[] = [];
    for (const { type, props } of jsx.elements) {
      if (props.role === 'group') {
        current = props['aria-label'];
      } else if (type === 'button' && props.children === text && (group === undefined || current === group)) {
        found.push(props);
      }
    }
    expect(found, text).toHaveLength(1);
    (found[0].onClick as () => void)();
  }

  function chips(main: string, group: string): { text: string; pressed: boolean; className: string }[] {
    const body = new RegExp(`<div role="group" aria-label="${group}"[^>]*>([\\s\\S]*?)</div>`).exec(main)?.[1];
    expect(body, group).toBeDefined();
    return buttonTags(body ?? '').map((tag) => ({
      text: />([^<]*)<\/button>$/.exec(tag)?.[1] ?? '',
      pressed: tag.includes('aria-pressed="true"'),
      className: /class="([^"]*)"/.exec(tag)?.[1] ?? '',
    }));
  }

  const selected = (main: string, group: string) => chips(main, group).filter((chip) => chip.pressed).map((chip) => chip.text);
  const hrefOf = ({ entry }: ReturnType<typeof nearbyRecords>[number]) =>
    formatRoute({ name: 'record', plate: entry.plate, type: entry.type, id: entry.record.id });
  const hrefs = (main: string) => list(main, strings.nearby.listLabel).hrefs;

  // Merkeze 20 km'deki ilk iki yer ve ilk iki mekân: biri gidilmiş, biri istekli.
  const near = nearbyRecords(CENTER, 20, atlasByPlate, WITH_APPROXIMATE);
  const [visitedPlace, wishedPlace] = near.filter((item) => item.entry.type === 'yer');
  const [visitedVenue, wishedVenue] = near.filter((item) => item.entry.type === 'mekan');
  const entries: Record<string, JournalRecord> = {
    [`yer:${visitedPlace.entry.record.id}`]: { visits: [{ date: '2026-12-01' }] },
    [`yer:${wishedPlace.entry.record.id}`]: { wish: '2026-12-02' },
    [`mekan:${visitedVenue.entry.record.id}`]: { visits: [{ date: '2026-12-03' }] },
    [`mekan:${wishedVenue.entry.record.id}`]: { wish: '2026-12-04' },
  };

  it('iki grup yarıçapın altında, görünüm düğmesinin üstünde, adlarıyla ve yarıçap çiplerinin görünümüyle çizilir; açılışta "Hepsi" seçili', () => {
    const main = draw(openLocation(), openJournal());
    const groups = [...main.matchAll(/role="group" aria-label="([^"]*)"/g)].map((m) => m[1]);
    expect(groups).toEqual(['Yarıçap', 'Tür', 'Durum', 'Görünüm']);
    for (const [group, options] of [
      ['Tür', KINDS],
      ['Durum', STATUSES],
    ] as const) {
      expect(chips(main, group)).toEqual(
        options.map(([value, text]) => ({ text, pressed: value === 'all', className: chipClass(value === 'all') })),
      );
    }
    // En küçük dokunma hedefi (48) çip sınıfındadır.
    expect(chipClass(false)).toContain('min-h-touch-min');
    expect(chipClass(true)).toContain('min-h-touch-min');
  });

  for (const [kind, kindText] of KINDS) {
    for (const [status, statusText] of STATUSES) {
      it(`${kindText} + ${statusText}: çipler seçilir, liste ve üst etiketteki sayı süzülmüş sonuçtur`, () => {
        const location = openLocation();
        const journal = openJournal(entries);
        draw(location, journal);
        press(kindText, 'Tür');
        press(statusText, 'Durum');
        const main = draw(location, journal);
        const filters: NearbyFilters = { kind, status };
        const expected = filterNearby(near, journal.getState().journal, filters);
        expect(expected.length).toBeGreaterThan(0);
        expect(hrefs(main)).toEqual(expected.map(hrefOf));
        expect(main).toContain(`>20 KM İÇİNDE ${expected.length} KAYIT</p>`);
        expect(selected(main, 'Tür')).toEqual([kindText]);
        expect(selected(main, 'Durum')).toEqual([statusText]);
      });
    }
  }

  it('"Gitmediklerim" isteklileri de içerir, "İstediklerim" yalnızca isteklileri', () => {
    const location = openLocation();
    const journal = openJournal(entries);
    draw(location, journal);
    press('Gitmediklerim', 'Durum');
    const unvisited = hrefs(draw(location, journal));
    expect(unvisited).toEqual(near.filter((item) => item !== visitedPlace && item !== visitedVenue).map(hrefOf));
    expect(unvisited).toContain(hrefOf(wishedPlace));
    press('İstediklerim', 'Durum');
    expect(hrefs(draw(location, journal))).toEqual(
      near.filter((item) => item === wishedPlace || item === wishedVenue).map(hrefOf),
    );
  });

  it('yarıçap değişince ve başka ekrana gidip dönünce süzgeç korunur', () => {
    const location = openLocation();
    const journal = openJournal(entries);
    draw(location, journal);
    press('Mekânlar', 'Tür');
    press('Gitmediklerim', 'Durum');
    draw(location, journal);
    press('50 km', 'Yarıçap');
    draw(location, journal, <ProvinceScreen province={elazig} section="gezilecek" />);
    const main = draw(location, journal);
    const expected = filterNearby(nearbyRecords(CENTER, 50, atlasByPlate, WITH_APPROXIMATE), journal.getState().journal, { kind: 'mekan', status: 'unvisited' });
    expect(selected(main, 'Yarıçap')).toEqual(['50 km']);
    expect(selected(main, 'Tür')).toEqual(['Mekânlar']);
    expect(selected(main, 'Durum')).toEqual(['Gitmediklerim']);
    expect(main).toContain(`>50 KM İÇİNDE ${expected.length} KAYIT</p>`);
    expect(hrefs(main)).toEqual(expected.map(hrefOf));
  });

  it('süzgeçle sonuç yoksa metin ve sıfırlama düğmesi; sıfırlama iki grubu "Hepsi" yapar, yarıçap kalır', () => {
    const location = openLocation(located({ radiusKm: 50 }));
    const journal = openJournal();
    draw(location, journal);
    press('Gezilecek', 'Tür');
    press('İstediklerim', 'Durum');
    const empty = draw(location, journal);
    expect(empty).toContain('>50 KM İÇİNDE 0 KAYIT</p>');
    expect(empty).toContain('>Bu süzgeçle sonuç yok</h2>');
    expect(buttonWithText(empty, 'Süzgeçleri sıfırla')).toContain('min-h-touch ');
    expect(empty).not.toContain(esc(strings.nearby.emptyTitle));
    expect(empty).not.toContain(esc(strings.nearby.emptyBody));
    expect(empty).not.toContain('En yakın kayıt');
    expect(empty).not.toContain(`aria-label="${esc(strings.nearby.listLabel)}"`);

    press('Süzgeçleri sıfırla');
    const main = draw(location, journal);
    expect(selected(main, 'Yarıçap')).toEqual(['50 km']);
    expect(selected(main, 'Tür')).toEqual(['Hepsi']);
    expect(selected(main, 'Durum')).toEqual(['Hepsi']);
    expect(hrefs(main)).toEqual(nearbyRecords(CENTER, 50, atlasByPlate, WITH_APPROXIMATE).map(hrefOf));
    expect(main).not.toContain('Süzgeçleri sıfırla');
  });

  it('yarıçapta hiç kayıt yokken: süzgeç "Hepsi" ise yarıçap metni, tek grup bile seçiliyse süzgeç metni', () => {
    const location = openLocation(located({}, FAR_FROM_TURKEY));
    const journal = openJournal();
    const plain = draw(location, journal);
    expect(plain).toContain('>Bu yarıçapta kayıt yok</h2>');
    expect(plain).toContain('En yakın kayıt');
    expect(plain).not.toContain('Bu süzgeçle sonuç yok');
    expect(plain).not.toContain('Süzgeçleri sıfırla');
    for (const [text, group] of [
      ['Mekânlar', 'Tür'],
      ['Gitmediklerim', 'Durum'],
    ] as const) {
      press(text, group);
      const filtered = draw(location, journal);
      expect(filtered).toContain('>Bu süzgeçle sonuç yok</h2>');
      expect(filtered).not.toContain('Bu yarıçapta kayıt yok');
      press('Süzgeçleri sıfırla');
      expect(draw(location, journal)).toContain('>Bu yarıçapta kayıt yok</h2>');
    }
  });

  it('listeden işaretlenen kayıt "Gitmediklerim"den çıkar, geri alınca yerine döner', () => {
    const location = openLocation();
    const journal = openJournal(entries);
    draw(location, journal);
    press('Gitmediklerim', 'Durum');
    const before = hrefs(draw(location, journal));
    const target = hrefOf(wishedPlace);
    expect(before).toContain(target);

    journal.addVisit('yer', wishedPlace.entry.record.id);
    const marked = draw(location, journal);
    expect(hrefs(marked)).toEqual(before.filter((href) => href !== target));
    expect(marked).toContain(`>20 KM İÇİNDE ${before.length - 1} KAYIT</p>`);

    journal.undo();
    expect(hrefs(draw(location, journal))).toEqual(before);
  });

  it('konum yokken süzgeç seçili kalmış olsa da çip çizilmez', () => {
    for (const status of ['idle', 'prompt', 'denied', 'off', 'error', 'locating'] as const) {
      const main = draw(openLocation({ ...IDLE_STATE, status, filters: { kind: 'yer', status: 'wished' } }), openJournal());
      expect(main, status).not.toContain('role="group"');
      expect(main, status).not.toContain('aria-pressed');
      expect(main, status).not.toContain('Bu süzgeçle sonuç yok');
    }
  });
});

describe('Yakınımda: haritada yeri olmayan mekânlar satırı', () => {
  const HREF = `href="${formatRoute({ name: 'province', plate: 23, section: 'mekanlar' })}"`;
  const unlocated = atlas.venues.filter(({ status, lat, lon, approx }) => status !== 'kapandi' && (lat === null || lon === null) && approx === undefined);
  const line = (count: number, name = 'Elazığ') => esc(strings.nearby.unlocatedVenues(name, count));
  // Satırın değişmeyen kısmı: hiç çizilmediğini sınamak için.
  const FIXED = 'mekânın haritada yeri yok';
  const draw = (state: LocationState, journal: Partial<typeof EMPTY_JOURNAL> = {}) =>
    mainRegion(
      renderToStaticMarkup(
        <JournalProvider initialState={readyState({ ...EMPTY_JOURNAL, ...journal })}>
          <LocationProvider initialState={state}>
            <NearbyScreen />
          </LocationProvider>
        </JournalProvider>,
      ),
    );

  it('ilin sayısını yazar, mekân listesine götürür; listenin altında, mesafe notunun üstündedir', () => {
    expect(unlocated.length).toBeGreaterThan(0);
    expect(strings.nearby.unlocatedVenues('Elazığ', 4)).toBe(
      "Elazığ'da 4 mekânın haritada yeri yok; burada görünmez. İlin mekânlarına git",
    );
    // Sayılı özneyle yüklem tekil kalır; bir mekânda da aynı cümle.
    expect(strings.nearby.unlocatedVenues('Iğdır', 1)).toBe(
      "Iğdır'da 1 mekânın haritada yeri yok; burada görünmez. İlin mekânlarına git",
    );
    expect(HREF).toBe('href="#/il/23/mekanlar"');
    const main = draw(located());
    expect(main).toContain(`>${line(unlocated.length)}</a>`);
    expect(main).toContain(HREF);
    const at = main.indexOf(line(unlocated.length));
    expect(at).toBeGreaterThan(main.indexOf(`aria-label="${esc(strings.nearby.listLabel)}"`));
    expect(at).toBeLessThan(main.indexOf(strings.nearby.straightLine));
    // Sonuç sayısına girmez.
    expect(main).toContain(`>${strings.nearby.countLabel(20, nearbyRecords(CENTER, 20, atlasByPlate, WITH_APPROXIMATE).length)}</p>`);
  });

  it('koordinatsız mekânı olmayan ilde satır yok', () => {
    const batman = { lat: 37.8874, lon: 41.1322 };
    expect(unlocatedVenueCount(72, atlasByPlate)).toBe(0);
    expect(draw(located({}, batman))).not.toContain(FIXED);
  });

  it('senin "kapandı" dediğin mekân sayılmaz, eklediğin noktasız mekân sayılır', () => {
    const closed = [`mekan:${unlocated[0].id}`];
    expect(draw(located(), { closed })).toContain(line(unlocated.length - 1));
    const own = { 'mekan:kendi-deneme': { name: 'Deneme', province: 23, addedOn: '2026-12-01' } };
    expect(draw(located(), { own })).toContain(line(unlocated.length + 1));
  });

  it('tür süzgeci "Gezilecek" iken yok; "Mekânlar" ve "Hepsi" iken var; durum ve yarıçap sayıyı değiştirmez', () => {
    expect(draw(located({ filters: { kind: 'yer', status: 'all' } }))).not.toContain(FIXED);
    for (const kind of ['all', 'mekan'] as const) {
      for (const status of ['all', 'unvisited', 'wished'] as const) {
        const main = draw(located({ radiusKm: 5, filters: { kind, status } }));
        expect(main, `${kind}/${status}`).toContain(line(unlocated.length));
      }
    }
  });

  it('süzgeçle sonuç yokken ve yarıçapta kayıt yokken de çizilir', () => {
    const filtered = draw(located({ filters: { kind: 'all', status: 'wished' } }));
    expect(filtered).toContain(esc(strings.nearby.emptyFiltered));
    expect(filtered).toContain(line(unlocated.length));
    // Türkiye dışında provinceAt il bulamaz: en yakın kaydın ili kullanılır.
    const plate = nearestRecord(FAR_FROM_TURKEY, atlasByPlate)?.entry.plate ?? 0;
    const count = unlocatedVenueCount(plate, atlasByPlate, WITH_APPROXIMATE);
    expect(count).toBeGreaterThan(0);
    const empty = draw(located({ radiusKm: 100 }, FAR_FROM_TURKEY));
    expect(empty).toContain(esc(strings.nearby.emptyTitle));
    expect(empty).toContain(line(count, provinces[plate - 1].name));
  });

  it('bulunulan il il sınırından okunur, en yakın kaydın ilinden değil; bağlantı o ile gider', () => {
    // Antalya sınırının içinde, en yakın kaydı Muğla'da olan bir nokta.
    const border = { lat: 36.5, lon: 29.5 };
    expect(provinceAt(border.lat, border.lon)).toBe(7);
    expect(nearestRecord(border, atlasByPlate)?.entry.plate).toBe(48);
    const count = unlocatedVenueCount(7, atlasByPlate, WITH_APPROXIMATE);
    expect(count).toBeGreaterThan(0);
    const main = draw(located({}, border));
    expect(main).toContain(line(count, 'Antalya'));
    expect(main).toContain('href="#/il/7/mekanlar"');
  });

  it('harita görünümünde de haritanın altında, mesafe notunun üstünde çizilir', () => {
    const mapView = createMapViewStore();
    mapView.setNearbyView('map');
    const main = mainRegion(
      render(
        <MapViewProvider store={mapView}>
          <NearbyScreen />
        </MapViewProvider>,
        located(),
      ),
    );
    expect(main).not.toContain(`aria-label="${esc(strings.nearby.listLabel)}"`);
    expect(main).toContain('data-map-position=""');
    const at = main.indexOf(line(unlocated.length));
    expect(at).toBeGreaterThan(main.indexOf('data-map-position=""'));
    expect(at).toBeLessThan(main.indexOf(strings.nearby.straightLine));
  });

  it('konum yokken çizilmez', () => {
    for (const status of ['idle', 'prompt', 'denied', 'off', 'error', 'locating'] as const) {
      expect(draw({ ...IDLE_STATE, status }), status).not.toContain(FIXED);
    }
  });
});

describe('ölçüt 4: il sayfasında sıralama', () => {
  const placeSections = [
    { section: 'gezilecek', label: strings.sections.gezilecek, type: 'yer' as RecordType },
    { section: 'mekanlar', label: strings.sections.mekanlar, type: 'mekan' as RecordType },
  ] as const;

  // Sıralama listesi çizilince üst etiketin yerini seçili seçenek alır.
  function expectSelectedSort(markup: string, name: string) {
    const body = /<label [^>]*>Sırala<\/label><select [^>]*>([\s\S]*?)<\/select>/.exec(markup)?.[1] ?? '';
    expect([...body.matchAll(/<option [^>]*selected=""[^>]*>([^<]*)<\/option>/g)].map((m) => m[1])).toEqual([name]);
    for (const order of Object.values(strings.sortOrder)) {
      expect(markup).not.toContain(`>${order}</p>`);
    }
  }

  for (const { section, label, type } of placeSections) {
    it(`${section}: konumla yakından uzağa, her satırda mesafe; seçili sıralama "Yakından uzağa"`, () => {
      const markup = render(<ProvinceScreen province={elazig} section={section} />, located());
      const items = section === 'gezilecek' ? atlas.places : atlas.venues;
      const sorted = sortByDistance<{ id: string; name: string; lat: number | null; lon: number | null }>(items, CENTER);
      const rows = list(markup, label);
      expect(rows.hrefs).toEqual(sorted.map(({ item }) => formatRoute({ name: 'record', plate: 23, type, id: item.id })));
      // Sıra mesafe sırasıdır.
      const distances = sorted.map((entry) => entry.distanceKm ?? Number.POSITIVE_INFINITY);
      expect([...distances].sort((a, b) => a - b)).toEqual(distances);
      sorted.forEach(({ item, distanceKm }, index) => {
        const base =
          section === 'gezilecek'
            ? placeMeta(atlas.places.find((p) => p.id === item.id) ?? atlas.places[0])
            : venueListMeta(
                atlas.venues.find((v) => v.id === item.id) ?? atlas.venues[0],
                foodsForVenue(atlas, atlas.venues.find((v) => v.id === item.id) ?? atlas.venues[0]),
              );
        if (distanceKm === null) {
          expect(rows.metas[index]).toBe(esc(base));
        } else {
          expect(rows.metas[index]).toBe(esc(`${formatDistance(distanceKm)} · ${base}`));
          expect(rows.metas[index]).toMatch(DISTANCE_PREFIX);
        }
      });
      expectSelectedSort(markup, strings.sortOptions.byDistance);
    });

    it(`${section}: konumsuz ada göre, hiçbir satırda mesafe yok; seçili sıralama "Ada göre"`, () => {
      const markup = render(<ProvinceScreen province={elazig} section={section} />, IDLE_STATE);
      const items: readonly { id: string; name: string }[] = section === 'gezilecek' ? atlas.places : atlas.venues;
      const rows = list(markup, label);
      expect(rows.hrefs).toEqual(sortByName(items).map((item) => formatRoute({ name: 'record', plate: 23, type, id: item.id })));
      expect(rows.metas).toHaveLength(items.length);
      for (const meta of rows.metas) {
        expect(meta).not.toMatch(DISTANCE_PREFIX);
        expect(meta).not.toMatch(/\d km|\d m\b/);
      }
      expectSelectedSort(markup, strings.sortOptions.byName);
    });
  }

  it('lezzetler konum varken de ada göre ve mesafesiz', () => {
    const markup = render(<ProvinceScreen province={elazig} section="lezzetler" />, located());
    const rows = list(markup, strings.sections.lezzetler);
    expect(rows.hrefs).toEqual(
      sortByName(atlas.foods).map((food) => formatRoute({ name: 'record', plate: 23, type: 'lezzet', id: food.id })),
    );
    expect(rows.metas).toEqual(sortByName(atlas.foods).map((food) => esc(foodListMeta(food))));
    expectSelectedSort(markup, strings.sortOptions.byName);
  });

  it('sıralama etiketi metinleri', () => {
    expect(strings.sortOrder).toEqual({ byDistance: 'YAKINDAN UZAĞA', byName: 'ADA GÖRE' });
  });
});

describe('kayıt ayrıntısında mesafe', () => {
  it('yer ve mekânda konum varken "Kuş uçuşu …", yokken ve kaydın koordinatı yoksa hiç', () => {
    // Koordinatı olan ve olmayan kayıt sayısı.
    const checked = { located: 0, unlocated: 0 };
    for (const [type, records] of [
      ['yer', atlas.places],
      ['mekan', atlas.venues],
    ] as const) {
      for (const record of records) {
        const withFix = render(<RecordScreen province={elazig} type={type} id={record.id} />, located());
        // Beklenen nokta kayıttan doğrudan okunur: uygulamanın konum işlevi kullanılmaz.
        const approx = 'approx' in record ? record.approx : undefined;
        const approximate = record.lat === null && approx !== undefined;
        const point = { ...record, lat: record.lat ?? approx?.lat ?? null, lon: record.lon ?? approx?.lon ?? null };
        const expected = sortByDistance([point], CENTER)[0].distanceKm;
        expect(expected === null, record.id).toBe(record.lat === null && !approximate);
        if (expected === null) {
          expect(withFix, record.id).not.toContain('Kuş uçuşu');
          checked.unlocated += 1;
        } else {
          expect(withFix, record.id).toContain(`>${esc(strings.record.distance(formatDistance(expected), approximate))}</p>`);
          checked.located += 1;
        }
        const without = render(<RecordScreen province={elazig} type={type} id={record.id} />, IDLE_STATE);
        expect(without, record.id).not.toContain('Kuş uçuşu');
      }
    }
    expect(Math.min(checked.located, checked.unlocated)).toBeGreaterThan(0);
    expect(strings.record.distance('2,3 km')).toBe('Kuş uçuşu 2,3 km');
  });

  it('lezzet ayrıntısında mesafe satırı yok; "Nerede yenir" konumla yakından uzağa ve mesafeli', () => {
    let checked = 0;
    // "700 m · Lokanta · Merkez"; koordinatı olmayan mekânda mesafe yazmaz.
    const metaOf = ({ kind, district }: Venue, distanceKm: number | null = null) =>
      esc([distanceKm === null ? null : formatDistance(distanceKm), kind && strings.venueKinds[kind], district].filter(Boolean).join(' · '));
    for (const food of atlas.foods) {
      const venues = venuesForFood(atlas, food.id).filter((venue) => venue.role !== 'satis');
      const withFix = render(<RecordScreen province={elazig} type="lezzet" id={food.id} />, located());
      expect(withFix).not.toContain('Kuş uçuşu');
      if (venues.length === 0) {
        continue;
      }
      const sorted = sortByDistance(venues, CENTER);
      const rows = list(withFix, strings.record.whereToEat);
      expect(rows.hrefs).toEqual(sorted.map(({ item }) => formatRoute({ name: 'record', plate: 23, type: 'mekan', id: item.id })));
      expect(rows.metas).toEqual(sorted.map(({ item, distanceKm }) => metaOf(item, distanceKm)));

      const without = list(render(<RecordScreen province={elazig} type="lezzet" id={food.id} />, IDLE_STATE), strings.record.whereToEat);
      expect(without.hrefs).toEqual(venues.map((v) => formatRoute({ name: 'record', plate: 23, type: 'mekan', id: v.id })));
      expect(without.metas).toEqual(venues.map((v) => metaOf(v)));
      checked += 1;
    }
    expect(checked).toBeGreaterThan(0);
  });
});
