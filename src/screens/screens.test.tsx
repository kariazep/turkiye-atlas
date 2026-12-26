// Ekranların sunucu tarafı çizimiyle kabul ölçütleri (02-urun.md: 1, 2, 5, 6), gerçek veride, bütün kayıtlarla.
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { ELAZIG_COUNT } from '../data/atlas/elazigCount.testHelper';
import { atlasByPlate } from '../data/atlas/index.ts';
import { countRecords, getAtlas } from '../data/atlas/lookup';
import type { AtlasFile } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import { buildMapsDirectionsUrl, buildMapsSearchUrl } from '../lib/maps';
import { formatRoute, type RecordType, type Route } from '../lib/route';
import { formatDateTr } from '../lib/turkish';
import { strings } from '../strings';
import { ProvinceScreen } from './ProvinceScreen';
import { ProvincesScreen } from './ProvincesScreen';
import { RecordScreen } from './RecordScreen';

// React'ın metin ve öznitelik kaçışıyla aynı.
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

// Ekranın kendi içeriği (<main>); alt gezinme ve kaydetme çubuğu dışarıda kalır.
function mainRegion(markup: string): string {
  const start = markup.indexOf('<main');
  const end = markup.indexOf('</main>');
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return markup.slice(start, end);
}

function hrefsWithPrefix(markup: string, prefix: string): string[] {
  return hrefs(markup).filter((href) => href.startsWith(prefix));
}

function anchorTagsWithHref(markup: string, href: string): string[] {
  return [...markup.matchAll(/<a [^>]*>/g)].map((m) => m[0]).filter((tag) => tag.includes(`href="${esc(href)}"`));
}

const elazig = provinces[22] as Province;
const atlas = getAtlas(23, atlasByPlate) as AtlasFile;
// Elazığ atlasının toplam kayıt sayısı (yer, lezzet, mekân).
const ELAZIG_TOTAL = countRecords(atlas).total;

function recordHref(type: RecordType, id: string): string {
  return formatRoute({ name: 'record', plate: 23, type, id });
}

function renderRecord(type: RecordType, id: string): string {
  return renderToStaticMarkup(<RecordScreen province={elazig} type={type} id={id} />);
}

// Yakınımda'daki günün kaydı tarihe bağlıdır.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ön koşullar', () => {
  it('Elazığ dosyasının bütün kayıtları yüklüdür', () => {
    expect(elazig.name).toBe('Elazığ');
    expect(atlas.places.length + atlas.foods.length + atlas.venues.length).toBe(ELAZIG_COUNT.total);
  });

  it('uygulama kabuğu window olmadan çizilir; ana ekran Yakınımda', () => {
    const markup = renderToStaticMarkup(<App />);
    expect(markup).toContain(`>${esc(strings.nearby.title)}</h1>`);
  });
});

describe('ölçüt 1: il sayfaları', () => {
  it('iller listesinde 81 il, her biri doğru il sayfasına bağlı', () => {
    const markup = renderToStaticMarkup(<ProvincesScreen />);
    const links = hrefsWithPrefix(markup, '#/il/');
    expect(links).toEqual(provinces.map((p) => `#/il/${p.plate}`));
    expect(links).toHaveLength(81);
    expect(markup).toContain(esc(strings.provinces.regionWithCount('Doğu Anadolu', ELAZIG_TOTAL)));
  });

  it('Elazığ: başlık, ilerleme ve bölüm sekmeleri', () => {
    const markup = renderToStaticMarkup(<ProvinceScreen province={elazig} section="gezilecek" />);
    expect(markup).toContain('23 · DOĞU ANADOLU');
    expect(markup).toContain('<h1');
    const { places, foods, venues } = ELAZIG_COUNT;
    expect(markup).toContain(esc(`Gezilen 0/${places} · Tadılan 0/${foods} · Mekân 0/${venues}`));
    expect(markup).toContain('role="progressbar"');
    expect(markup).toContain('aria-valuenow="0"');
    for (const name of Object.values(strings.sections)) {
      expect(markup).toContain(`>${esc(name)}</button>`);
    }
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).not.toContain(esc(strings.province.preparingTitle));
  });

  const sectionCases: { section: 'gezilecek' | 'lezzetler' | 'mekanlar'; type: RecordType; items: { id: string; name: string }[] }[] = [
    { section: 'gezilecek', type: 'yer', items: atlas.places },
    { section: 'lezzetler', type: 'lezzet', items: atlas.foods },
    { section: 'mekanlar', type: 'mekan', items: atlas.venues },
  ];

  for (const { section, type, items } of sectionCases) {
    it(`Elazığ ${section}: bütün kayıtlar adlarıyla ve bağlantılarıyla listelenir`, () => {
      const markup = renderToStaticMarkup(<ProvinceScreen province={elazig} section={section} />);
      for (const item of items) {
        expect(markup).toContain(esc(item.name));
      }
      const links = hrefsWithPrefix(markup, '#/il/23/');
      expect([...links].sort()).toEqual(items.map((item) => recordHref(type, item.id)).sort());
    });
  }

  // İçeriği olmayan il ("hazırlanıyor") denemeleri preparing.test.tsx'te: atlas modülü yalnızca Elazığ'ı
  // içerecek biçimde taklit edilir; gerçek veride içeriksiz il kalmasına bağlı değildir.
});

describe('ölçüt 2: her kayıtta gerekçe', () => {
  it('Elazığ’ın her kaydının ayrıntısında tam gerekçe metni görünür', () => {
    let checked = 0;
    for (const place of atlas.places) {
      expect(renderRecord('yer', place.id), place.id).toContain(esc(place.why));
      checked += 1;
    }
    for (const food of atlas.foods) {
      expect(renderRecord('lezzet', food.id), food.id).toContain(esc(food.description));
      checked += 1;
    }
    for (const venue of atlas.venues) {
      const markup = renderRecord('mekan', venue.id);
      expect(markup, venue.id).toContain(esc(venue.why));
      expect(markup, venue.id).toContain(esc(venue.address));
      checked += 1;
    }
    expect(checked).toBe(ELAZIG_COUNT.total);
  });

  it('ayrıntıda kaynaklar ve son doğrulama tarihi görünür', () => {
    const all: [RecordType, { id: string; sources: string[]; verifiedOn: string }[]][] = [
      ['yer', atlas.places],
      ['lezzet', atlas.foods],
      ['mekan', atlas.venues],
    ];
    for (const [type, records] of all) {
      for (const record of records) {
        const markup = renderRecord(type, record.id);
        const list = /<ul aria-label="Kaynaklar"[^>]*>([\s\S]*?)<\/ul>/.exec(markup)?.[1] ?? '';
        const names = [...list.matchAll(/<li>(?:<a [^>]*>|<span [^>]*>)([^<]*)</g)].map((match) => match[1]);
        expect(names, record.id).toEqual(record.sources.map(esc));
        expect(markup).toContain(esc(`Son doğrulama: ${formatDateTr(record.verifiedOn)}`));
        expect(markup).toMatch(/Son doğrulama: \d{2}\.\d{2}\.\d{4}</);
      }
    }
  });
});

describe('ölçüt 5: lezzet ve mekân eşleşmesi', () => {
  it('her lezzetin ayrıntısı, onu içeren mekânların tamamını ve yalnızca onları listeler', () => {
    for (const food of atlas.foods) {
      const markup = renderRecord('lezzet', food.id);
      const expected = atlas.venues.filter((v) => v.foods.includes(food.id));
      // Yeme-içme mekânı "Nerede yenir", satış mekânı ve satış kaynağı "Nereden alınır" bölümündedir (F10-05).
      const layers: [string, boolean][] = [
        [strings.record.whereToEat, expected.some((v) => v.role !== 'satis')],
        [strings.record.whereToBuy, expected.some((v) => v.role === 'satis') || food.whereToBuy !== undefined],
        [strings.record.howToFind, food.howToFind !== undefined],
      ];
      for (const [title, shown] of layers) {
        expect(markup.includes(`>${title}</h2>`), `${food.id}: ${title}`).toBe(shown);
      }
      const listed = hrefsWithPrefix(markup, '#/il/23/mekan/');
      expect([...listed].sort(), food.id).toEqual(expected.map((v) => recordHref('mekan', v.id)).sort());
      for (const venue of expected) {
        expect(markup).toContain(esc(venue.name));
      }
      // Elazığ içerik düzeyi 2'dir: her lezzete ulaşmanın bir yolu yazılıdır.
      expect(markup, food.id).not.toContain(esc(strings.record.noVenues));
    }
  });

  it('her mekânın ayrıntısı, lezzetlerinin tamamını ve yalnızca onları listeler', () => {
    for (const venue of atlas.venues) {
      const markup = renderRecord('mekan', venue.id);
      // Lezzete bağlanmayan mekânda bölüm yoktur.
      const title = `>${venue.role === 'satis' ? strings.record.whatToBuy : strings.record.whatToEat}</h2>`;
      expect(markup.includes(title), venue.id).toBe(venue.foods.length > 0);
      const listed = hrefsWithPrefix(markup, '#/il/23/lezzet/');
      expect(listed, venue.id).toEqual(venue.foods.map((id) => recordHref('lezzet', id)));
      for (const id of venue.foods) {
        const food = atlas.foods.find((f) => f.id === id);
        expect(markup).toContain(esc(food?.name ?? 'yok'));
      }
    }
  });

  it('yer ayrıntısında eşleşme bölümü yoktur', () => {
    for (const place of atlas.places) {
      const markup = renderRecord('yer', place.id);
      expect(markup).not.toContain(esc(strings.record.whereToEat));
      expect(markup).not.toContain(esc(strings.record.whatToEat));
    }
  });
});

describe('ölçüt 6: Haritalar\'da aç', () => {
  const query = (name: string, district: string) =>
    district === 'Merkez' ? `${name}, Elazığ` : `${name}, ${district}, Elazığ`;

  it('her yer ve mekânda kaydın aramasını açan dış bağlantı vardır', () => {
    for (const [type, records] of [
      ['yer', atlas.places],
      ['mekan', atlas.venues],
    ] as const) {
      for (const record of records) {
        const markup = renderRecord(type, record.id);
        const url = buildMapsSearchUrl(query(record.name, record.district));
        const tags = anchorTagsWithHref(markup, url);
        expect(tags, record.id).toHaveLength(1);
        expect(tags[0]).toContain('target="_blank"');
        expect(tags[0]).toMatch(/rel="[^"]*noopener[^"]*"/);
        expect(tags[0]).toContain(esc(strings.record.openInMapsLabel(record.name)));
        expect(markup).toContain(esc(strings.record.openInMaps));
      }
    }
  });

  it('Harput Kalesi ve Hazar Gölü sorguları beklendiği gibi', () => {
    const harput = renderRecord('yer', '23-harput-kalesi');
    expect(hrefs(harput)).toContain(buildMapsSearchUrl('Harput Kalesi, Elazığ'));
    const hazar = renderRecord('yer', '23-hazar-golu');
    expect(hrefs(hazar)).toContain(buildMapsSearchUrl('Hazar Gölü, Sivrice, Elazığ'));
  });

  it('lezzet ayrıntısında Google Haritalar bağlantısı yoktur', () => {
    for (const food of atlas.foods) {
      const markup = renderRecord('lezzet', food.id);
      expect(markup).not.toContain('google.com/maps');
      expect(markup).not.toContain(esc(strings.record.openInMaps));
    }
  });
});

describe('Yol tarifi', () => {
  const query = (name: string, district: string) =>
    district === 'Merkez' ? `${name}, Elazığ` : `${name}, ${district}, Elazığ`;

  it('Elazığ’ın yerleri, mekânları ve lezzetleri eksiksizdir', () => {
    expect(atlas.places.length + atlas.venues.length).toBe(ELAZIG_COUNT.places + ELAZIG_COUNT.venues);
    expect(atlas.foods).toHaveLength(ELAZIG_COUNT.foods);
  });

  it('her yer ve mekânda yol tarifi bağlantısı tam beklenen adresle bir kez vardır', () => {
    for (const [type, records] of [
      ['yer', atlas.places],
      ['mekan', atlas.venues],
    ] as const) {
      for (const record of records) {
        const markup = renderRecord(type, record.id);
        const url = buildMapsDirectionsUrl(query(record.name, record.district));
        const tags = anchorTagsWithHref(markup, url);
        expect(tags, record.id).toHaveLength(1);
        expect(tags[0]).toContain('target="_blank"');
        expect(tags[0]).toContain('rel="noopener noreferrer"');
        expect(tags[0]).toContain(`aria-label="${esc(strings.record.directionsLabel(record.name))}"`);
        expect(markup).toContain(esc(strings.record.directions));
        // Konum bağlantıya eklenmez.
        expect(url).not.toContain('origin');
        expect(hrefsWithPrefix(markup, 'https://www.google.com/maps/dir/')).toEqual([url]);
      }
    }
  });

  it('yol tarifi Haritalar\'da aç düğmesinin hemen ardından gelir', () => {
    const markup = renderRecord('yer', '23-hazar-golu');
    const external = hrefsWithPrefix(markup, 'https://www.google.com/maps/');
    expect(external).toEqual([
      buildMapsSearchUrl('Hazar Gölü, Sivrice, Elazığ'),
      buildMapsDirectionsUrl('Hazar Gölü, Sivrice, Elazığ'),
    ]);
  });

  it('lezzet ayrıntısında yol tarifi bağlantısı yoktur', () => {
    for (const food of atlas.foods) {
      const markup = renderRecord('lezzet', food.id);
      expect(markup).not.toContain('google.com/maps/dir');
      expect(markup).not.toContain(esc(strings.record.directions));
    }
  });
});

describe('kayıt ayrıntısı ayrıntıları', () => {
  it('etiket satırı ve tescil türü', () => {
    expect(renderRecord('yer', '23-harput-kalesi')).toContain('ELAZIĞ · GEZİLECEK');
    expect(renderRecord('mekan', atlas.venues[0].id)).toContain('ELAZIĞ · MEKÂNLAR');
    const okuzgozu = renderRecord('lezzet', '23-elazig-okuzgozu-uzumu');
    expect(okuzgozu).toContain('ELAZIĞ · LEZZETLER');
    expect(okuzgozu).toContain(esc('Meyve · Coğrafi işaretli (menşe adı)'));
    expect(renderRecord('lezzet', '23-palu-tava')).toContain(esc('Coğrafi işaretli (mahreç işareti)'));
    expect(renderRecord('lezzet', '23-harput-koftesi')).not.toContain(esc('Coğrafi işaretli'));
  });

  it('bilinmeyen kayıt "bulunamadı" der ve il sayfasına bağlanır', () => {
    const cases: [RecordType, string, Route][] = [
      ['yer', 'olmayan', { name: 'province', plate: 23, section: 'gezilecek' }],
      ['lezzet', '23-harput-kalesi', { name: 'province', plate: 23, section: 'lezzetler' }],
      ['mekan', 'x', { name: 'province', plate: 23, section: 'mekanlar' }],
    ];
    for (const [type, id, back] of cases) {
      const markup = renderRecord(type, id);
      expect(markup).toContain(esc(strings.record.notFoundTitle));
      expect(markup).toContain(esc(strings.record.notFoundBody));
      expect(markup).toContain(esc(strings.record.backToProvince));
      // Üst satırdaki Ayarlar (F1-08) ve arama (F1-07) düğmeleri her ekranda vardır; onların dışında tek
      // bağlantı il sayfasıdır.
      expect(hrefs(mainRegion(markup))).toEqual(['#/ayarlar', '#/ara', formatRoute(back)]);
    }
    // Başka ilin kayıt kimliği, içeriği olan başka bir ilde de bulunamaz. İl çalışma anında seçilir: Elazığ dışında
    // içeriği olan ilk il.
    const otherProvince = provinces.find((province) => province.plate !== 23 && getAtlas(province.plate, atlasByPlate) !== undefined);
    expect(otherProvince, 'Elazığ dışında içeriği olan il yok').toBeDefined();
    const other = renderToStaticMarkup(
      <RecordScreen province={otherProvince as Province} type="yer" id="23-harput-kalesi" />,
    );
    expect(other).toContain(esc(strings.record.notFoundTitle));
  });
});
