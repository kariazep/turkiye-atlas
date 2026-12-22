// F1-05 ekranları: Yakınımda'nın her durumu, il sayfasında yakından uzağa sıralama (ölçüt 4), kayıt ayrıntısında mesafe.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { foodsForVenue, getAtlas, sortByName, venuesForFood } from '../data/atlas/lookup';
import { nearbyRecords, nearestRecord } from '../data/atlas/nearby';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { formatDistance, sortByDistance } from '../lib/distance';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { IDLE_STATE, RADIUS_OPTIONS, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { formatRoute, type RecordType } from '../lib/route';
import { formatClockTr } from '../lib/turkish';
import { strings } from '../strings';
import { NearbyScreen } from './NearbyScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';
import { foodListMeta, placeMeta, venueListMeta } from './recordText';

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
    metas: [...body.matchAll(/<span class="truncate[^"]*">([^<]*)<\/span>/g)].map((m) => m[1]),
  };
}

const DISTANCE_PREFIX = /^\d[\d.]*(,\d)? k?m · /;

describe('Yakınımda: konum yokken durumlar', () => {
  it('idle: yalnızca başlık', () => {
    const main = mainRegion(render(<NearbyScreen />, IDLE_STATE));
    expect(main).toContain(`>${esc(strings.nearby.title)}</h1>`);
    expect(main).not.toContain('<button');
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
      expect(buttonTags(main)).toHaveLength(1);
      expect(main).toContain(`href="#/iller"`);
      expect(main).toContain(`>${esc(strings.nearby.goToProvinces)}</a>`);
      expect(main).not.toContain('KM İÇİNDE');
      expect(main).not.toContain('aria-pressed');
    });
  }

  it('durum metinleri karttaki gibi', () => {
    expect(strings.nearby.prompt.title).toBe('Yakındaki yerleri görmek için konumunu kullan');
    expect(strings.nearby.prompt.body).toBe(
      'Konumun yalnızca mesafeleri hesaplamak için, uygulama açıkken kullanılır. Kaydedilmez, hiçbir yere gönderilmez.',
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
    expect(main).not.toContain('<button');
  });
});

describe('Yakınımda: konum varken', () => {
  it('Elazığ merkezinde 20 km: sayı etiketi, yarıçap seçimi, sıralı ve mesafeli liste', () => {
    const markup = render(<NearbyScreen />, located());
    const main = mainRegion(markup);
    const expected = nearbyRecords(CENTER, 20);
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
      expect(main).toContain(esc(item.entry.record.why));
      expect(main).toContain(esc(strings.mark.markLabel(item.entry.record.name, item.entry.type)));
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
      const expected = nearbyRecords(CENTER, radius);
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
    expect(nearbyRecords(FAR_FROM_TURKEY, 100)).toEqual([]);
    const main = mainRegion(render(<NearbyScreen />, located({ radiusKm: 100 }, FAR_FROM_TURKEY)));
    const nearest = nearestRecord(FAR_FROM_TURKEY);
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

describe('ölçüt 4: il sayfasında sıralama', () => {
  const placeSections = [
    { section: 'gezilecek', label: strings.sections.gezilecek, type: 'yer' as RecordType },
    { section: 'mekanlar', label: strings.sections.mekanlar, type: 'mekan' as RecordType },
  ] as const;

  for (const { section, label, type } of placeSections) {
    it(`${section}: konumla yakından uzağa, her satırda mesafe; etiket YAKINDAN UZAĞA`, () => {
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
      expect(markup).toContain(`>${strings.sortOrder.byDistance}</p>`);
      expect(markup).not.toContain(`>${strings.sortOrder.byName}</p>`);
    });

    it(`${section}: konumsuz ada göre, hiçbir satırda mesafe yok; etiket ADA GÖRE`, () => {
      const markup = render(<ProvinceScreen province={elazig} section={section} />, IDLE_STATE);
      const items: readonly { id: string; name: string }[] = section === 'gezilecek' ? atlas.places : atlas.venues;
      const rows = list(markup, label);
      expect(rows.hrefs).toEqual(sortByName(items).map((item) => formatRoute({ name: 'record', plate: 23, type, id: item.id })));
      expect(rows.metas).toHaveLength(items.length);
      for (const meta of rows.metas) {
        expect(meta).not.toMatch(DISTANCE_PREFIX);
        expect(meta).not.toMatch(/\d km|\d m\b/);
      }
      expect(markup).toContain(`>${strings.sortOrder.byName}</p>`);
      expect(markup).not.toContain(`>${strings.sortOrder.byDistance}</p>`);
    });
  }

  it('lezzetler konum varken de ada göre ve mesafesiz', () => {
    const markup = render(<ProvinceScreen province={elazig} section="lezzetler" />, located());
    const rows = list(markup, strings.sections.lezzetler);
    expect(rows.hrefs).toEqual(
      sortByName(atlas.foods).map((food) => formatRoute({ name: 'record', plate: 23, type: 'lezzet', id: food.id })),
    );
    expect(rows.metas).toEqual(sortByName(atlas.foods).map((food) => esc(foodListMeta(food))));
    expect(markup).toContain(`>${strings.sortOrder.byName}</p>`);
    expect(markup).not.toContain(`>${strings.sortOrder.byDistance}</p>`);
  });

  it('sıralama etiketi metinleri', () => {
    expect(strings.sortOrder).toEqual({ byDistance: 'YAKINDAN UZAĞA', byName: 'ADA GÖRE' });
  });
});

describe('kayıt ayrıntısında mesafe', () => {
  it('yer ve mekânda konum varken "Kuş uçuşu …", yokken hiç', () => {
    for (const [type, records] of [
      ['yer', atlas.places],
      ['mekan', atlas.venues],
    ] as const) {
      for (const record of records) {
        const withFix = render(<RecordScreen province={elazig} type={type} id={record.id} />, located());
        const expected = sortByDistance([record], CENTER)[0].distanceKm;
        expect(expected).not.toBeNull();
        expect(withFix, record.id).toContain(`>${esc(strings.record.distance(formatDistance(expected ?? 0)))}</p>`);
        const without = render(<RecordScreen province={elazig} type={type} id={record.id} />, IDLE_STATE);
        expect(without, record.id).not.toContain('Kuş uçuşu');
      }
    }
    expect(strings.record.distance('2,3 km')).toBe('Kuş uçuşu 2,3 km');
  });

  it('lezzet ayrıntısında mesafe satırı yok; "Nerede yenir" konumla yakından uzağa ve mesafeli', () => {
    let checked = 0;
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
      expect(rows.metas).toEqual(sorted.map(({ item, distanceKm }) => esc(`${formatDistance(distanceKm ?? 0)} · ${item.district}`)));

      const without = list(render(<RecordScreen province={elazig} type="lezzet" id={food.id} />, IDLE_STATE), strings.record.whereToEat);
      expect(without.hrefs).toEqual(venues.map((v) => formatRoute({ name: 'record', plate: 23, type: 'mekan', id: v.id })));
      expect(without.metas).toEqual(venues.map((v) => esc(v.district)));
      checked += 1;
    }
    expect(checked).toBeGreaterThan(0);
  });
});
