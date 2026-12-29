// F10-05: yeni kayıt sayfası (tasarım 8.1). Kabul ölçütleri uydurma kayıtlarla denenir: atlas modülü, her testin
// kendi ilini koyduğu bir nesneyle taklit edilir. Bugünün tarihi 22.12.2026'ya sabitlenir.
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordsByDistance } from '../data/atlas/nearby';
import type { AtlasFile, AtlasFood, AtlasPlace, AtlasVenue } from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import type { RecordType } from '../lib/route';
import { searchAtlas } from '../lib/searchCore';
import { DEFAULT_ATLAS_FILTERS } from '../lib/searchFilters';
import { EMPTY_JOURNAL, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { IDLE_STATE } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { buildGeoUri, buildMapsDirectionsUrl, buildMapsSearchUrl } from '../lib/maps';
import { strings } from '../strings';
import { headingProblems, kindIconProblems, nameProblems, parseMarkup, textProblems, touchProblems } from './a11yRules.testHelper';
import { ProvinceScreen } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';
import { FoodLayers } from './record/FoodLayers';
import { SourceList } from './record/SourceList';

const store = vi.hoisted(() => ({ files: {} as Record<number, unknown> }));
vi.mock('../data/atlas/index.ts', () => ({ atlasByPlate: store.files, atlasFilesByPath: {} }));

const elazig = provinces[22] as Province;
const BASE = { sources: ['Kaynak A', 'Kaynak B'], verifiedOn: '2026-12-01' };

const basePlace: AtlasPlace = {
  ...BASE,
  id: '23-yer',
  name: 'Örnek Yer',
  district: 'Merkez',
  kind: 'kale',
  lat: 38.7,
  lon: 39.2,
  why: 'Yerin notu.',
};
const baseFood: AtlasFood = {
  ...BASE,
  id: '23-lezzet',
  name: 'Örnek Lezzet',
  category: 'yemek',
  registered: false,
  registrationType: null,
  description: 'Lezzetin notu.',
};
const baseVenue: AtlasVenue = {
  ...BASE,
  id: '23-mekan',
  name: 'Örnek Mekân',
  district: 'Merkez',
  address: 'Örnek Cadde No:1',
  lat: 38.6,
  lon: 39.2,
  foods: ['23-lezzet'],
  why: 'Mekânın notu.',
};

interface Records {
  places?: AtlasPlace[];
  foods?: AtlasFood[];
  venues?: AtlasVenue[];
}

function setAtlas({ places = [], foods = [baseFood], venues = [] }: Records): AtlasFile {
  const file: AtlasFile = {
    schemaVersion: 2,
    province: 23,
    updatedOn: '2026-12-22',
    contentLevel: 1,
    places,
    foods,
    venues,
  };
  store.files[23] = file;
  return file;
}

function render(type: RecordType, id: string): string {
  return renderToStaticMarkup(<RecordScreen province={elazig} type={type} id={id} />);
}

function renderPlace(patch: Partial<AtlasPlace> = {}): string {
  setAtlas({ places: [{ ...basePlace, ...patch }] });
  return render('yer', basePlace.id);
}

function renderFood(patch: Partial<AtlasFood> = {}, venues: AtlasVenue[] = []): string {
  setAtlas({ foods: [{ ...baseFood, ...patch }], venues });
  return render('lezzet', baseFood.id);
}

function renderVenue(patch: Partial<AtlasVenue> = {}): string {
  setAtlas({ venues: [{ ...baseVenue, ...patch }] });
  return render('mekan', baseVenue.id);
}

// Etiketleri atılmış metin; parçalar "|" ile ayrılır.
function textOf(markup: string): string {
  return markup
    .replace(/<[^>]*>/g, '|')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\|+/g, '|');
}

function expectInOrder(markup: string, parts: string[]) {
  const text = textOf(markup);
  const positions = parts.map((part) => text.indexOf(part));
  parts.forEach((part, index) => expect(positions[index], part).toBeGreaterThanOrEqual(0));
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
}

function classesOf(tag: string): string[] {
  return (/class="([^"]*)"/.exec(tag)?.[1] ?? '').split(/\s+/);
}

// Erişilebilir adıyla bir listenin içi; liste yoksa null.
function listBody(markup: string, label: string): string | null {
  return new RegExp(`<ul aria-label="${label}"[^>]*>([\\s\\S]*?)</ul>`).exec(markup)?.[1] ?? null;
}

// Künye şeridinin öğeleri: ekrandaki kısa metin ve ekran okuyucunun okuduğu cümle.
function facts(markup: string): { text: string; spoken: string }[] {
  const body = listBody(markup, strings.record.factsLabel);
  return [...(body ?? '').matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map(([, item]) => ({
    text: /<span aria-hidden="true">([^<]*)<\/span>/.exec(item)?.[1] ?? '',
    spoken: /<span class="sr-only">([^<]*)<\/span>/.exec(item)?.[1] ?? '',
  }));
}

function anchor(markup: string, name: string): string | undefined {
  return [...markup.matchAll(/<a [^>]*>([^<]*)<\/a>/g)].find((match) => match[1] === name)?.[0];
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
});

afterEach(() => {
  vi.useRealTimers();
  delete store.files[23];
});

const NEW_HEADINGS = [
  'ANA MALZEMELER',
  'KÖKEN VE ADIN ÖYKÜSÜ',
  'NE ZAMAN YENİR',
  'Mevsimi:',
  'NASIL YENİR',
  'ÇEŞİTLEMELER',
  'TESCİL KÜNYESİ',
  'Nereden alınır',
  'Nasıl bulunur',
  'Ne alınır',
  'Mutlaka',
  'Vakit varsa',
  'Meraklısına',
  'Kapandı',
  'Geçici olarak kapalı',
  'Asırlık',
  'den beri',
  'Yeniden doğrulanacak',
];

describe('ölçüt 1: yeni alanı olmayan kayıt bugünkü gibi', () => {
  it('yer, lezzet ve mekânda yeni parça yok, bugünkü parçalar aynı sırada', () => {
    const place = renderPlace();
    const food = renderFood({}, [baseVenue]);
    const venue = renderVenue();
    for (const markup of [place, food, venue]) {
      expect(markup).not.toContain('text-hook');
      expect(listBody(markup, strings.record.factsLabel)).toBeNull();
      for (const heading of NEW_HEADINGS) {
        // Kapandı düğmesi etiket değildir.
        expect(textOf(markup).replace(strings.record.closedNote.mark, ''), heading).not.toContain(heading);
      }
    }
    const footer = ['KAYNAKLAR', 'Kaynak A', 'Kaynak B', 'Son doğrulama: 01.12.2026'];
    expectInOrder(place, [
      'ELAZIĞ · GEZİLECEK', 'Örnek Yer', 'Kale · Merkez', 'Yerin notu.', 'Gittim', "Haritalar'da aç", 'Yol tarifi', ...footer,
    ]);
    expectInOrder(food, [
      'ELAZIĞ · LEZZETLER', 'Örnek Lezzet', 'Yemek', 'Lezzetin notu.', 'Yedim', 'Nerede yenir', 'Örnek Mekân', ...footer,
    ]);
    expectInOrder(venue, [
      'ELAZIĞ · MEKÂNLAR', 'Örnek Mekân', 'Merkez', 'ADRES', 'Örnek Cadde No:1', 'Mekânın notu.', 'Gittim',
      "Haritalar'da aç", 'Yol tarifi', 'Ne yenir', 'Örnek Lezzet', ...footer,
    ]);
  });

  it('tescilli ama künyesiz lezzette bugünkü tescil ibaresi yerinde, panel yok', () => {
    const text = textOf(renderFood({ registered: true, registrationType: 'menşe' }));
    expect(text).toContain('Yemek · Coğrafi işaretli (menşe adı)');
    expect(text).not.toContain('TESCİL KÜNYESİ');
  });
});

describe('mekânın türü ve eksik parçaları', () => {
  it('türü yazılmış mekânın ek bilgisi tür adıyla başlar; simge rolüyle bildirilir', () => {
    const markup = renderVenue({ kind: 'kebap', founded: 1950 });
    expect(textOf(markup)).toMatch(/Kebapçı · Merkez · 1950/);
    expect(markup).toContain('aria-label="Yeme içme"');
    expect(markup).not.toContain('aria-label="Kebapçı"');
  });

  it('lezzete bağlı değilse "Ne yenir" ve "Ne alınır" çizilmez, öteki parçalar yerindedir', () => {
    for (const patch of [{ kind: 'kebap' }, { kind: 'urun', role: 'satis' }] as const) {
      const markup = renderVenue({ ...patch, foods: [] });
      const text = textOf(markup);
      expect(text).not.toContain(strings.record.whatToEat);
      expect(text).not.toContain(strings.record.whatToBuy);
      expect(markup).not.toMatch(/<ul[^>]*><\/ul>/);
      expectInOrder(markup, ['Örnek Mekân', 'Merkez', 'ADRES', 'Mekânın notu.', 'Gittim', 'KAYNAKLAR']);
    }
  });

  it('adresi bilinmiyorsa "ADRES" çizilmez', () => {
    const markup = renderVenue({ address: '' });
    expect(textOf(markup)).not.toContain(strings.record.addressLabel);
    expectInOrder(markup, ['Örnek Mekân', 'Merkez', 'Mekânın notu.', 'Ne yenir', 'Örnek Lezzet']);
  });

  it('erişilebilirlik kurallarından geçer', () => {
    for (const markup of [
      renderVenue({ kind: 'kebap', foods: [], address: '' }),
      renderVenue({ kind: 'urun', role: 'satis' }),
      renderFood({}, [{ ...baseVenue, kind: 'pide' }]),
    ]) {
      const root = parseMarkup(markup);
      for (const problems of [headingProblems, nameProblems, kindIconProblems, touchProblems, textProblems]) {
        expect(problems(root), problems.name).toEqual([]);
      }
    }
  });
});

describe('8.1 sırası: bütün alanları dolu kayıt', () => {
  it('yer: etiket, durum, kanca, künye şeridi, not, Gittim, Haritalar', () => {
    const markup = renderPlace({ priority: 'mutlaka', status: 'gecici-kapali', hook: 'Kanca cümlesi.', fee: 'ucretsiz' });
    expectInOrder(markup, [
      'Kale · Merkez', 'Mutlaka', 'Geçici olarak kapalı', 'Kanca cümlesi.', 'Ücretsiz', 'Yerin notu.', 'Gittim', "Haritalar'da aç",
    ]);
    const hook = /<p class="([^"]*)">Kanca cümlesi\.<\/p>/.exec(markup)?.[1].split(' ');
    expect(hook).toEqual(expect.arrayContaining(['font-serif', 'italic', 'text-hook']));
  });

  it('mekân: kanca adresten önce', () => {
    expectInOrder(renderVenue({ hook: 'Kanca cümlesi.' }), ['Kanca cümlesi.', 'ADRES', 'Mekânın notu.']);
  });
});

describe('ölçüt 2: künye şeridi', () => {
  it('bütün öğeler tasarımdaki sırayla ve metinlerle', () => {
    const markup = renderPlace({
      bestMonths: [4, 5, 6, 7, 8, 9, 10],
      duration: 'yarim-gun',
      fee: 'ucretli',
      museumCard: true,
      kids: 'uygun',
      access: 'kismen',
    });
    expect(facts(markup).map((fact) => fact.text)).toEqual([
      'Nis–Eki', 'Yarım gün', 'Ücretli', 'Müzekart geçer', 'Çocukla uygun', 'Kısmen erişilebilir',
    ]);
    // Her öğenin satır içi çizgi simgesi var; simge ekran okuyucudan gizli, rengi yazıdan gelir.
    const icons = [...(listBody(markup, strings.record.factsLabel) ?? '').matchAll(/<svg [^>]*>[\s\S]*?<\/svg>/g)].map((m) => m[0]);
    expect(new Set(icons).size).toBe(6);
    for (const icon of icons) {
      expect(icon).toContain('aria-hidden="true"');
      expect(icon).toContain('stroke="currentColor"');
    }
  });

  it('yalnızca dolu öğeler; museumCard: false "Müzekart geçmez" yazar', () => {
    expect(facts(renderPlace({ fee: 'ucretli', museumCard: false })).map((fact) => fact.text)).toEqual(['Ücretli', 'Müzekart geçmez']);
    expect(facts(renderPlace({ kids: 'dikkat', access: 'uygun-degil' })).map((fact) => fact.text)).toEqual([
      'Çocukla dikkat ister', 'Erişim zor',
    ]);
  });

  it('kalan sabit metinler', () => {
    const durations = (['30dk', '1sa', '2sa', 'tam-gun'] as const).map((duration) => facts(renderPlace({ duration }))[0].text);
    expect(durations).toEqual(['30 dk', '1 saat', '2 saat', 'Tam gün']);
    expect(facts(renderPlace({ fee: 'ucretsiz', access: 'uygun' })).map((fact) => fact.text)).toEqual(['Ücretsiz', 'Erişilebilir']);
  });

  it('hiç öğe yoksa şerit yok', () => {
    expect(listBody(renderPlace({ hook: 'Kanca.' }), strings.record.factsLabel)).toBeNull();
  });
});

describe('ölçüt 3: lezzet bölümleri ve tescil künyesi', () => {
  it('bütün başlıklar tasarımdaki sırayla', () => {
    expectInOrder(
      renderFood({
        ingredients: ['Un', 'Ceviz'],
        origin: 'Köken metni.',
        whenEaten: 'Zaman metni.',
        months: [7, 8, 9],
        howEaten: 'Nasıl metni.',
        variants: 'Çeşit metni.',
        registered: true,
        registrationType: 'mahreç',
        registration: { no: 398, date: '2018-11-30', holder: 'Kurum', area: 'İl sınırı', group: 'Bal' },
      }),
      [
        'Lezzetin notu.', 'ANA MALZEMELER', 'Un · Ceviz', 'KÖKEN VE ADIN ÖYKÜSÜ', 'Köken metni.', 'NE ZAMAN YENİR', 'Zaman metni.',
        'Mevsimi: Tem–Eyl', 'NASIL YENİR', 'Nasıl metni.', 'ÇEŞİTLEMELER', 'Çeşit metni.', 'TESCİL KÜNYESİ', 'Tür|mahreç işareti',
        'Tescil no|398', 'Tescil tarihi|30.11.2018', 'Tescil ettiren|Kurum', 'Coğrafi sınır|İl sınırı', 'Ürün grubu|Bal', 'Yedim',
      ],
    );
  });

  it('yalnızca dolu başlıklar; yalnızca months varsa da mevsim satırı çıkar', () => {
    const text = textOf(renderFood({ howEaten: 'Nasıl metni.' }));
    expect(text).toContain('NASIL YENİR');
    for (const heading of ['ANA MALZEMELER', 'KÖKEN VE ADIN ÖYKÜSÜ', 'NE ZAMAN YENİR', 'Mevsimi:', 'ÇEŞİTLEMELER', 'TESCİL KÜNYESİ']) {
      expect(text).not.toContain(heading);
    }
    expectInOrder(renderFood({ months: [8, 9] }), ['NE ZAMAN YENİR', 'Mevsimi: Ağu–Eyl']);
  });

  it('tescil paneli yalnızca dolu satırları gösterir, ince çizgilidir', () => {
    const markup = renderFood({ registered: true, registrationType: 'menşe', registration: { no: 7, date: '2020-01-31' } });
    const terms = [...markup.matchAll(/<dt[^>]*>([^<]*)<\/dt>/g)].map((match) => match[1]);
    expect(terms).toEqual(['Tür', 'Tescil no', 'Tescil tarihi']);
    expect(textOf(markup)).toContain('31.01.2020');
    const panel = /<section [^>]*>(?=<h2[^>]*>TESCİL KÜNYESİ)/.exec(markup)?.[0] ?? '';
    expect(classesOf(panel)).toEqual(expect.arrayContaining(['border', 'border-divider', 'p-4']));
  });
});

describe('ölçüt 4: katmanlar', () => {
  const eat = { ...baseVenue, id: '23-yeme', name: 'Yeme Yeri', role: 'yeme-icme' as const };
  const shop = { ...baseVenue, id: '23-satis', name: 'Satış Yeri', role: 'satis' as const };

  it('mekânlar rolüne göre, whereToBuy ve howToFind kendi bölümünde', () => {
    const markup = renderFood(
      {
        whereToBuy: [{ name: 'Üretici Birliği', kind: 'tescil-ettiren', district: 'Sivrice', note: 'Önceden sorulmalı.' }],
        howToFind: 'Pazarda bulunur.',
      },
      [eat, shop],
    );
    const eatList = listBody(markup, 'Nerede yenir') ?? '';
    const buyList = listBody(markup, 'Nereden alınır') ?? '';
    expect(eatList).toContain('Yeme Yeri');
    expect(eatList).not.toContain('Satış Yeri');
    expect(buyList).not.toContain('Yeme Yeri');
    expectInOrder(buyList, ['Satış Yeri', 'Üretici Birliği', 'Tescil ettiren · Sivrice', 'Önceden sorulmalı.']);
    expectInOrder(markup, ['Yedim', 'Nerede yenir', 'Nereden alınır', 'Nasıl bulunur', 'Pazarda bulunur.', 'KAYNAKLAR']);
    expect(textOf(markup)).not.toContain(strings.record.noVenues);
  });

  it('konum varken satış mekânları yakından uzağa ve mesafeli, koordinatsız olan sonda; konum yoksa ada göre', () => {
    const shops: AtlasVenue[] = [
      { ...shop, id: '23-a', name: 'Adressiz Satış', lat: null, lon: null },
      { ...shop, id: '23-b', name: 'Bakkal', lat: 38.9 },
      { ...shop, id: '23-c', name: 'Çarşı', lat: 38.61 },
    ];
    const food: AtlasFood = { ...baseFood, whereToBuy: [{ name: 'Üretici Birliği', kind: 'uretici' }] };
    const atlas = setAtlas({ foods: [food], venues: shops });
    const buyList = (position: { lat: number; lon: number } | null) =>
      listBody(
        renderToStaticMarkup(<FoodLayers plate={23} atlas={atlas} food={food} position={position} />),
        'Nereden alınır',
      ) ?? '';

    const near = buyList({ lat: 38.6, lon: 39.2 });
    expectInOrder(near, ['Çarşı', '1,1 km · Merkez', 'Bakkal', '33,4 km · Merkez', 'Adressiz Satış', 'Üretici Birliği']);
    expect(textOf(near).match(/ km · /g)).toHaveLength(2);

    const unknown = buyList(null);
    expectInOrder(unknown, ['Adressiz Satış', 'Bakkal', 'Çarşı', 'Üretici Birliği']);
    expect(textOf(unknown)).not.toContain(' km · ');
  });

  it('yalnızca bir katman doluysa ötekilerin başlığı yok', () => {
    const buyOnly = textOf(renderFood({}, [shop]));
    expect(buyOnly).toContain('Nereden alınır');
    expect(buyOnly).not.toContain('Nerede yenir');
    const findOnly = textOf(renderFood({ howToFind: 'Pazarda bulunur.' }));
    expect(findOnly).toContain('Nasıl bulunur');
    expect(findOnly).not.toContain('Nerede yenir');
    expect(findOnly).not.toContain(strings.record.noVenues);
  });

  it('üçü de yoksa bugünkü başlık ve "henüz mekân eklenmedi" metni', () => {
    expectInOrder(renderFood(), ['Nerede yenir', 'Bu lezzet için henüz mekân eklenmedi.']);
  });
});

describe('ölçüt 5: mekân', () => {
  it("1926'da kurulan mekân: 1926'dan beri ve Asırlık; 1927'de Asırlık yok", () => {
    expectInOrder(renderVenue({ founded: 1926 }), ["Merkez · 1926'dan beri", 'Asırlık']);
    const younger = textOf(renderVenue({ founded: 1927 }));
    expect(younger).toContain("1927'den beri");
    expect(younger).not.toContain('Asırlık');
  });

  it('satış yerinde bağlı lezzetlerin başlığı "Ne alınır"', () => {
    const shop = renderVenue({ role: 'satis' });
    expect(listBody(shop, 'Ne alınır')).toContain('Örnek Lezzet');
    expect(textOf(shop)).not.toContain('Ne yenir');
    expect(listBody(renderVenue({ role: 'yeme-icme' }), 'Ne yenir')).toContain('Örnek Lezzet');
  });
});

describe('ölçüt 6: öncelik ve durum', () => {
  it('öncelik etiketi yalnızca alan doluysa', () => {
    expect(textOf(renderPlace({ priority: 'mutlaka' }))).toContain('|Mutlaka|');
    expect(textOf(renderPlace({ priority: 'vakit-varsa' }))).toContain('|Vakit varsa|');
    expect(textOf(renderFood({ priority: 'meraklisina' }))).toContain('|Meraklısına|');
    expect(textOf(renderPlace())).not.toMatch(/Mutlaka|Vakit varsa|Meraklısına/);
  });

  it('durum etiketleri doğru metinle', () => {
    expect(textOf(renderVenue({ status: 'kapandi' }))).toContain('|Kapandı|');
    expect(textOf(renderVenue({ status: 'gecici-kapali' }))).toContain('|Geçici olarak kapalı|');
  });

  it('atlasın kapandı dediği kayıtta kapandı düğmesi ve “senin notun” yoktur; geçici kapalı olanda düğme vardır', () => {
    const { mark, unmark, hint } = strings.record.closedNote;
    for (const markup of [renderVenue({ status: 'kapandi' }), renderPlace({ status: 'kapandi' })]) {
      expect(textOf(markup)).toContain('|Kapandı|');
      for (const absent of [mark, unmark, hint, 'senin notun']) {
        expect(textOf(markup), absent).not.toContain(absent);
      }
    }
    expect(textOf(renderVenue({ status: 'gecici-kapali' }))).toContain(`|${mark}|`);
  });

  it("kapanan kayıt Yakınımda'da yok; il sayfasında ve aramada var, geçici kapalı üçünde de var", () => {
    const file = setAtlas({
      places: [
        { ...basePlace, id: '23-kapali-yer', name: 'Kapalı Yer', status: 'kapandi' },
        { ...basePlace, id: '23-gecici-yer', name: 'Geçici Yer', status: 'gecici-kapali' },
      ],
      venues: [{ ...baseVenue, id: '23-kapali-mekan', name: 'Kapalı Mekân', status: 'kapandi' }],
    });
    const source = { 23: file };
    expect(recordsByDistance({ lat: 38.7, lon: 39.2 }, source).map((item) => item.entry.record.id)).toEqual(['23-gecici-yer']);

    const page = (section: 'gezilecek' | 'mekanlar') =>
      renderToStaticMarkup(<ProvinceScreen province={elazig} section={section} />);
    expect(page('gezilecek')).toContain('Kapalı Yer');
    expect(page('gezilecek')).toContain('Geçici Yer');
    expect(page('mekanlar')).toContain('Kapalı Mekân');
    const hits = searchAtlas('kapalı', DEFAULT_ATLAS_FILTERS, EMPTY_JOURNAL, 12, source).map(({ hit }) => hit.record.id);
    expect([...hits].sort()).toEqual(['23-kapali-mekan', '23-kapali-yer']);
  });
});

describe('Başka harita uygulamasında aç', () => {
  const OTHER_MAP = 'Başka harita uygulamasında aç';
  // Haritalara giden bağlantıların href'leri, sayfadaki sırasıyla.
  const mapLinks = (markup: string) =>
    [...markup.matchAll(/<a href="((?:geo:|https:\/\/www\.google\.com\/maps\/)[^"]*)"/g)].map((match) =>
      match[1].replace(/&amp;/g, '&'),
    );

  it('koordinatı olan yer ve mekânda, öteki iki düğmenin altında çizilir', () => {
    expect(mapLinks(renderPlace())).toEqual([
      buildMapsSearchUrl('Örnek Yer, Elazığ'),
      buildMapsDirectionsUrl('Örnek Yer, Elazığ'),
      buildGeoUri(38.7, 39.2, 'Örnek Yer'),
    ]);
    expect(mapLinks(renderVenue())).toEqual([
      buildMapsSearchUrl('Örnek Mekân, Elazığ'),
      buildMapsDirectionsUrl('Örnek Mekân, Elazığ'),
      buildGeoUri(38.6, 39.2, 'Örnek Mekân'),
    ]);
  });

  it('koordinatsız mekânda çizilmez, öteki iki düğme kalır; lezzette hiçbiri yoktur', () => {
    const venue = renderVenue({ lat: null, lon: null });
    expect(mapLinks(venue)).toEqual([
      buildMapsSearchUrl('Örnek Mekân, Elazığ'),
      buildMapsDirectionsUrl('Örnek Mekân, Elazığ'),
    ]);
    expect(textOf(venue)).not.toContain(OTHER_MAP);
    const food = renderFood({}, [baseVenue]);
    expect(mapLinks(food)).toEqual([]);
    expect(textOf(food)).not.toContain(OTHER_MAP);
  });

  it('adı kayıt adıyla başlar, hedefi en az 48, metni sarabilir, öteki dış bağlantılar gibi açılır', () => {
    const tag = anchor(renderPlace(), OTHER_MAP) ?? '';
    expect(tag).toContain('aria-label="Örnek Yer: başka harita uygulamasında aç"');
    expect(tag).toContain('target="_blank"');
    expect(tag).toContain('rel="noopener noreferrer"');
    const classes = classesOf(tag);
    expect(classes).toEqual(expect.arrayContaining(['min-h-touch', 'w-full', 'text-center']));
    expect(classes.filter((name) => /^(h-|size-|whitespace-nowrap|truncate)/.test(name))).toEqual([]);
  });

  it('konum bellekteyken de adreste yalnızca kaydın koordinatı ve adı vardır', () => {
    setAtlas({ places: [basePlace] });
    const position = { lat: 38.123456, lon: 39.654321, accuracy: 12, at: Date.now() };
    const markup = renderToStaticMarkup(
      <LocationProvider initialState={{ ...IDLE_STATE, status: 'ready', position }}>
        <RecordScreen province={elazig} type="yer" id={basePlace.id} />
      </LocationProvider>,
    );
    // Konum gerçekten bellekte: uzaklık satırı çizildi.
    expect(textOf(markup)).toContain('Kuş uçuşu');
    expect(mapLinks(markup)[2]).toBe('geo:38.7,39.2?q=38.7,39.2(%C3%96rnek%20Yer)');
    for (const value of ['38.123', '39.654']) {
      expect(markup).not.toContain(value);
    }
  });
});

describe('kayıt sayfasının sırası: defter harita düğmelerinden önce', () => {
  const OWN_ID = 'kmja3kb12';
  const OWN_KEY = `yer:${OWN_ID}`;
  const WRAPPER = ['flex', 'flex-col', 'gap-5', 'border-t', 'border-divider', 'pt-5'];
  const POSITION = { lat: 38.65, lon: 39.25, accuracy: 12, at: 0 };

  function renderWith(type: RecordType, id: string, journal: Journal, located = false): string {
    const state = located ? { ...IDLE_STATE, status: 'ready' as const, position: POSITION } : IDLE_STATE;
    return renderToStaticMarkup(
      <JournalProvider initialJournal={journal}>
        <LocationProvider initialState={state}>
          <RecordScreen province={elazig} type={type} id={id} />
        </LocationProvider>
      </JournalProvider>,
    );
  }

  function ownJournal(coordinates: { lat?: number; lon?: number } = { lat: 38.6, lon: 39.2 }): Journal {
    return { ...EMPTY_JOURNAL, own: { [OWN_KEY]: { name: 'Kendi Yerim', province: 23, note: 'Kendi notum.', ...coordinates } } };
  }

  // Harita öbeğinin sarmalayıcıları: ayırıcılı ve ilk çocuğu görünmez harita başlığı olan "section"lar.
  const HEADING = `<h2 class="sr-only">${strings.record.mapsHeading}</h2>`;
  const OPENING = `<section class="${WRAPPER.join(' ')}">${HEADING}`;
  const wrappers = (markup: string) => markup.split(OPENING).slice(1);

  // Başlıklar, belge sırasıyla: "düzey metin".
  const headings = (markup: string) =>
    [...markup.matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/g)].map(([, level, body]) => `h${level} ${body.replace(/<[^>]*>/g, '')}`);

  const PAGES = [
    { name: 'yer', type: 'yer', id: basePlace.id, note: 'Yerin notu.', journal: EMPTY_JOURNAL },
    { name: 'mekân', type: 'mekan', id: baseVenue.id, note: 'Mekânın notu.', journal: EMPTY_JOURNAL },
    { name: 'kendi yerin', type: 'yer', id: OWN_ID, note: 'Kendi notum.', journal: ownJournal() },
  ] as const;

  beforeEach(() => {
    setAtlas({ places: [basePlace], venues: [baseVenue] });
  });

  it.each(PAGES)('$name: defter ve "Gittim", uzaklık ve harita düğmeleri, listeler', ({ type, id, note, journal }) => {
    expectInOrder(renderWith(type, id, journal, true), [
      note, strings.mark.sectionLabel, strings.mark.word[type], 'Kuş uçuşu', strings.record.openInMaps,
      strings.record.directions, strings.record.openInOtherMap, strings.lists.sectionLabel,
    ]);
  });

  it.each(PAGES)('$name: ziyaretli kayıtta harita düğmeleri defterin tamamından sonradır', ({ type, id, journal }) => {
    const visited: Journal = { ...journal, entries: { [`${type}:${id}`]: { visits: [{ date: '2026-09-05' }, {}] } } };
    expectInOrder(renderWith(type, id, visited, true), [
      strings.mark.sectionLabel, strings.mark.visited(type, 2), strings.mark.addVisit, strings.mark.again[type],
      strings.mark.againYes, strings.mark.againNo, 'Kuş uçuşu', strings.record.openInMaps, strings.lists.sectionLabel,
    ]);
  });

  it('mekânda "burada yediklerin" de harita düğmelerinden öncedir', () => {
    const journal: Journal = {
      ...EMPTY_JOURNAL,
      entries: { [`lezzet:${baseFood.id}`]: { visits: [{ date: '2026-09-05', where: { venue: baseVenue.id } }] } },
    };
    expectInOrder(renderWith('mekan', baseVenue.id, journal), [
      strings.mark.sectionLabel, strings.mark.tastingsLabel, 'Örnek Lezzet', strings.record.openInMaps, strings.lists.sectionLabel,
    ]);
  });

  it.each(PAGES)('$name: uzaklık ve harita öbeği tek ayırıcılı sarmalayıcıdadır', ({ type, id, journal }) => {
    const located = renderWith(type, id, journal, true);
    expect(wrappers(located)).toHaveLength(1);
    expect(wrappers(located)[0]).toMatch(/^<p [^>]*>Kuş uçuşu/);
    // Konum yokken uzaklık satırı çizilmez, düğmeler aynı sarmalayıcıda kalır.
    const unlocated = renderWith(type, id, journal);
    expect(wrappers(unlocated)).toHaveLength(1);
    expect(textOf(unlocated)).not.toContain('Kuş uçuşu');
    expect(wrappers(unlocated)[0]).toMatch(/^<div [^>]*><a /);
  });

  it.each(PAGES)('$name: başlık sırasında defter, harita ve yol tarifi, listeler', ({ type, id, journal }) => {
    const [first, ...rest] = headings(renderWith(type, id, journal));
    expect(first).toMatch(/^h1 /);
    expect(rest.slice(0, 3)).toEqual([
      `h2 ${strings.mark.sectionLabel}`, `h2 ${strings.record.mapsHeading}`, `h2 ${strings.lists.sectionLabel}`,
    ]);
    expect(rest.filter((heading) => !heading.startsWith('h2 '))).toEqual([]);
  });

  it.each(PAGES)('$name: ziyaretsiz sayfada tek dolu düğme "Gittim"dir, harita düğmeleri çerçevelidir', ({ type, id, journal }) => {
    const markup = renderWith(type, id, journal, true);
    const filled = [...markup.matchAll(/<(a|button) [^>]*>([^<]*)<\/\1>/g)]
      .filter(([tag]) => classesOf(tag).includes('w-full') && classesOf(tag).includes('bg-accent'))
      .map(([, , name]) => name);
    expect(filled).toEqual([strings.mark.word[type]]);
    const outline = classesOf(anchor(markup, 'Yol tarifi') ?? '');
    expect(outline).toEqual(expect.arrayContaining(['min-h-touch', 'border', 'border-accent', 'bg-transparent', 'text-accent']));
    expect(classesOf(anchor(markup, 'Haritalar&#x27;da aç') ?? '')).toEqual(outline);
  });

  it('koordinatsız kendi yerinde öbek de ayırıcısı da başlığı da çizilmez', () => {
    for (const located of [false, true]) {
      const markup = renderWith('yer', OWN_ID, ownJournal({}), located);
      expectInOrder(markup, ['Kendi notum.', strings.mark.sectionLabel, strings.mark.word.yer, strings.lists.sectionLabel]);
      expect(wrappers(markup)).toEqual([]);
      expect(headings(markup)).not.toContain(`h2 ${strings.record.mapsHeading}`);
      expect(textOf(markup)).not.toContain(strings.record.openInMaps);
    }
  });

  it('lezzette sıra değişmez: defter, listeler, katmanlar; harita öbeği yoktur', () => {
    const markup = renderWith('lezzet', baseFood.id, EMPTY_JOURNAL, true);
    expectInOrder(markup, [
      'Lezzetin notu.', strings.mark.sectionLabel, strings.mark.word.lezzet, strings.lists.sectionLabel, 'Nerede yenir',
    ]);
    expect(wrappers(markup)).toEqual([]);
    expect(headings(markup)).not.toContain(`h2 ${strings.record.mapsHeading}`);
  });
});

describe('ölçüt 7: kaynaklar', () => {
  const registry = new Map([
    ['Adresli', { url: 'https://ornek.test/' }],
    ['Adressiz', {}],
    ['Wikidata', { url: 'https://www.wikidata.org/' }],
    ['OpenStreetMap', { url: 'https://www.openstreetmap.org/' }],
  ]);
  const record = {
    sources: ['Adresli', 'Adressiz', 'Wikidata'],
    ids: { wikidata: 'Q42' },
    links: [{ label: 'Resmî sayfa', url: 'https://ornek.test/resmi' }],
  };

  it('adresi olan ad güvenli dış bağlantı, olmayan düz metin', () => {
    const markup = renderToStaticMarkup(<SourceList record={record} registry={registry} />);
    const link = anchor(markup, 'Adresli');
    expect(link).toContain('href="https://ornek.test/"');
    expect(anchor(markup, 'Adressiz')).toBeUndefined();
    expect(markup).toContain('>Adressiz</');
    for (const [tag] of markup.matchAll(/<a [^>]*>/g)) {
      expect(tag).toContain('target="_blank"');
      expect(tag).toContain('rel="noopener noreferrer"');
    }
  });

  it('Wikidata ve OpenStreetMap adı öğenin kendi sayfasına, kimlik yoksa kütükteki adrese gider', () => {
    const sources = ['Wikidata', 'OpenStreetMap'];
    const ids = { wikidata: 'Q42', osm: 'way/7' };
    const withId = renderToStaticMarkup(<SourceList record={{ sources, ids }} registry={registry} />);
    expect(anchor(withId, 'Wikidata')).toContain('href="https://www.wikidata.org/wiki/Q42"');
    expect(anchor(withId, 'OpenStreetMap')).toContain('href="https://www.openstreetmap.org/way/7"');
    const withoutId = renderToStaticMarkup(<SourceList record={{ sources }} registry={registry} />);
    expect(anchor(withoutId, 'Wikidata')).toContain('href="https://www.wikidata.org/"');
    expect(anchor(withoutId, 'OpenStreetMap')).toContain('href="https://www.openstreetmap.org/"');
  });

  it('kimliği olan kayıtta ad kaynaklarda yoksa ne ad ne bağlantı görünür', () => {
    const ids = { wikidata: 'Q42', osm: 'way/7' };
    const markup = renderToStaticMarkup(<SourceList record={{ sources: ['Adresli', 'Wikidata'], ids }} registry={registry} />);
    expect(anchor(markup, 'Wikidata')).toContain('/wiki/Q42"');
    expect(markup.toLowerCase()).not.toContain('openstreetmap');
    const neither = renderToStaticMarkup(<SourceList record={{ sources: ['Adresli'], ids }} registry={registry} />);
    expect(neither.match(/<a /g)).toHaveLength(1);
    expect(neither).not.toContain('Q42');
  });

  it('links satırları listenin sonunda', () => {
    const body = listBody(renderToStaticMarkup(<SourceList record={record} registry={registry} />), 'Kaynaklar') ?? '';
    const items = [...body.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((match) => textOf(match[1]).replaceAll('|', ''));
    expect(items).toEqual(['Adresli', 'Adressiz', 'Wikidata', 'Resmî sayfa']);
    expect(anchor(body, 'Resmî sayfa')).toContain('href="https://ornek.test/resmi"');
  });

  it('kayıt sayfası gerçek kütüğü kullanır', () => {
    const markup = renderPlace({ sources: ['DHA', 'Yerel bilgi (adres)'] });
    expect(anchor(markup, 'DHA')).toContain('target="_blank"');
    expect(anchor(markup, 'Yerel bilgi (adres)')).toBeUndefined();
  });
});

describe('ölçüt 8: güncellik', () => {
  it('altı ayı dolan mekânda "Yeniden doğrulanacak", dolmayanda yok', () => {
    expectInOrder(renderVenue({ verifiedOn: '2026-06-21' }), ['Son doğrulama: 21.06.2026', 'Yeniden doğrulanacak']);
    expect(textOf(renderVenue({ verifiedOn: '2026-06-22' }))).not.toContain('Yeniden doğrulanacak');
  });

  it('süre kaydın türüne göre: ücretli yer 12, öteki yer ve lezzet 24 ay', () => {
    const verifiedOn = '2025-12-21';
    expect(textOf(renderPlace({ verifiedOn, fee: 'ucretli' }))).toContain('Yeniden doğrulanacak');
    expect(textOf(renderPlace({ verifiedOn }))).not.toContain('Yeniden doğrulanacak');
    expect(textOf(renderFood({ verifiedOn }))).not.toContain('Yeniden doğrulanacak');
  });
});

describe('ölçüt 9: erişilebilirlik', () => {
  it('her bağlantının dokunma hedefi en az 48', () => {
    const pages = [
      renderPlace({ sources: ['DHA', 'Wikidata'], ids: { wikidata: 'Q42' }, links: [{ label: 'Resmî', url: 'https://ornek.test/' }] }),
      renderFood({ sources: ['DHA'] }, [baseVenue, { ...baseVenue, id: '23-satis', role: 'satis' }]),
      renderVenue({ sources: ['DHA'], role: 'satis' }),
    ];
    for (const markup of pages) {
      const main = markup.slice(markup.indexOf('<main'), markup.indexOf('</main>'));
      const external = [...main.matchAll(/<a [^>]*target="_blank"[^>]*>/g)].map((match) => match[0]);
      expect(external.length).toBeGreaterThan(0);
      for (const [anchorMarkup] of main.matchAll(/<a [^>]*>[\s\S]*?<\/a>/g)) {
        // Liste satırında en az yükseklik bağlantının içindeki satır gövdesindedir.
        expect(anchorMarkup).toMatch(/\bmin-h-touch(-min)?\b|\bsize-touch\b/);
      }
    }
    // Kısa kaynak adlarında ("DHA") genişlik de 48'in altına inmez.
    expect(classesOf(anchor(pages[0], 'DHA') ?? '')).toEqual(expect.arrayContaining(['min-h-touch-min', 'min-w-touch-min']));
  });

  it('künye şeridi öğelerinin ekran okuyucu adları tam cümle', () => {
    const spoken = (patch: Partial<AtlasPlace>) => facts(renderPlace(patch)).map((fact) => fact.spoken);
    expect(
      spoken({ bestMonths: [4, 5, 6, 7, 8, 9, 10], duration: '30dk', fee: 'ucretli', museumCard: false, kids: 'dikkat', access: 'uygun-degil' }),
    ).toEqual([
      'En iyi aylar: nisandan ekime',
      'Gezmek yaklaşık 30 dakika sürer',
      'Giriş ücretlidir',
      'Girişte Müzekart geçmez',
      'Çocukla gezerken dikkat ister',
      'Erişimi zordur',
    ]);
    expect(spoken({ bestMonths: [1, 2, 6, 12] })).toEqual(['En iyi aylar: haziran, aralıktan şubata']);
    expect(spoken({ bestMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] })).toEqual(['En iyi aylar: her mevsim']);
  });

  it('kayıt bileşenlerinde ham ya da tema dışı renk yok (tema listesi: scripts/lib/theme.test.mjs)', () => {
    const components = import.meta.glob<string>('/src/screens/record/*.tsx', { query: '?raw', import: 'default', eager: true });
    expect(Object.keys(components).length).toBeGreaterThan(0);
    for (const [path, code] of Object.entries(components)) {
      expect(code, path).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|shadow/i);
      expect(code, path).not.toMatch(/\b(?:bg|text|border|stroke|fill)-[a-z]+-\d{2,3}\b/);
    }
  });
});
