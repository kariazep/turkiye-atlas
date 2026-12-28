import { describe, expect, it } from 'vitest';
import { FOOD_CATEGORIES, PLACE_KINDS } from '../data/atlas/types';
import { formatRoute, parentRoute, parseRoute, RANKING_KINDS, RECORD_TYPES, SECTIONS, type Route } from './route';

const NEARBY: Route = { name: 'nearby' };
const PROVINCES: Route = { name: 'provinces' };

describe('parseRoute / formatRoute', () => {
  it('her rota türünde gidiş-dönüş güvenlidir', () => {
    const routes: Route[] = [
      NEARBY,
      PROVINCES,
      { name: 'map' },
      { name: 'itinerary' },
      { name: 'journal' },
      { name: 'search' },
      { name: 'settings' },
      { name: 'sources' },
      { name: 'whatsnew' },
    ];
    for (const plate of [1, 9, 23, 81]) {
      for (const section of SECTIONS) {
        routes.push({ name: 'province', plate, section });
      }
      for (const type of RECORD_TYPES) {
        routes.push({ name: 'record', plate, type, id: '23-harput-kalesi' });
      }
    }
    for (const route of routes) {
      expect(parseRoute(formatRoute(route))).toEqual(route);
    }
  });

  it('adres biçimleri beklendiği gibidir', () => {
    expect(formatRoute(NEARBY)).toBe('#/');
    expect(formatRoute(PROVINCES)).toBe('#/iller');
    expect(formatRoute({ name: 'province', plate: 23, section: 'gezilecek' })).toBe('#/il/23');
    expect(formatRoute({ name: 'province', plate: 23, section: 'mekanlar' })).toBe('#/il/23/mekanlar');
    expect(formatRoute({ name: 'record', plate: 23, type: 'lezzet', id: '23-palu-tava' })).toBe(
      '#/il/23/lezzet/23-palu-tava',
    );
  });

  it('bölüm verilmezse Gezilecek açılır', () => {
    expect(parseRoute('#/il/23')).toEqual({ name: 'province', plate: 23, section: 'gezilecek' });
    expect(parseRoute('#/il/23/gezilecek')).toEqual({ name: 'province', plate: 23, section: 'gezilecek' });
    expect(parseRoute('#/il/23/lezzetler')).toEqual({ name: 'province', plate: 23, section: 'lezzetler' });
  });

  it('"alinir" bölümdür, kayıt türü değildir: kimlikli adres bölümü açar', () => {
    const section: Route = { name: 'province', plate: 23, section: 'alinir' };
    expect(formatRoute(section)).toBe('#/il/23/alinir');
    expect(parseRoute('#/il/23/alinir')).toEqual(section);
    expect(parseRoute('#/il/23/alinir/23-bakir-isi')).toEqual(section);
    for (const hash of ['#/il/23/alinir/', '#/il/23/alinir/a/b', '#/il/82/alinir', '#/il/23/alinir/%E0%A4%A']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
    expect(parentRoute(section)).toEqual(PROVINCES);
  });

  it('ana ekran Yakınımda, iller listesi #/iller', () => {
    expect(parseRoute('#/')).toEqual(NEARBY);
    expect(parseRoute('')).toEqual(NEARBY);
    expect(parseRoute('#/iller')).toEqual(PROVINCES);
    expect(parseRoute('/iller')).toEqual(PROVINCES);
    for (const hash of ['#/iller/', '#/iller/23', '#/Iller', '#iller']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });

  it('boş ve bozuk adresler ana ekrana (Yakınımda) düşer', () => {
    const bad = [
      '',
      '#',
      '#/',
      '/',
      'il/23',
      '#il/23',
      '#/il',
      '#/il/',
      '#/il/abc',
      '#/il/23/',
      '#/il/23/bilinmeyen',
      '#/il/23/yer',
      '#/il/23/yer/',
      '#/il/23/sehir/23-x',
      '#/il/23/yer/a/b',
      '#/sehir/23',
      '#/il/23/yer/%E0%A4%A',
      '#/il/2.5',
      '#/il/-1',
      '#/il/ 23',
    ];
    for (const hash of bad) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
    expect(parseRoute('#/')).toEqual(NEARBY);
  });

  it('plaka 1..81 dışında ya da baştaki sıfırla yazılmışsa reddedilir', () => {
    expect(parseRoute('#/il/0')).toEqual(NEARBY);
    expect(parseRoute('#/il/82')).toEqual(NEARBY);
    expect(parseRoute('#/il/100')).toEqual(NEARBY);
    expect(parseRoute('#/il/023')).toEqual(NEARBY);
    expect(parseRoute('#/il/01')).toEqual(NEARBY);
    expect(parseRoute('#/il/1')).toEqual({ name: 'province', plate: 1, section: 'gezilecek' });
    expect(parseRoute('#/il/81')).toEqual({ name: 'province', plate: 81, section: 'gezilecek' });
  });

  it('kimlikler kodlanır ve çözülür', () => {
    const route: Route = { name: 'record', plate: 23, type: 'mekan', id: "Amca'nın Yeri/ş ğ?#&" };
    const hash = formatRoute(route);
    expect(hash).toBe(`#/il/23/mekan/${encodeURIComponent("Amca'nın Yeri/ş ğ?#&")}`);
    expect(hash.split('/')).toHaveLength(5);
    expect(parseRoute(hash)).toEqual(route);
    expect(parseRoute('#/il/23/yer/%C5%9Fehir')).toEqual({ name: 'record', plate: 23, type: 'yer', id: 'şehir' });
  });
});

describe('Defterim rotası', () => {
  it('#/defterim ayrıştırılır ve yazılır', () => {
    expect(parseRoute('#/defterim')).toEqual({ name: 'journal' });
    expect(parseRoute('/defterim')).toEqual({ name: 'journal' });
    expect(formatRoute({ name: 'journal' })).toBe('#/defterim');
  });

  it('bozuk Defterim adresleri ana ekrana düşer', () => {
    for (const hash of ['#/defterim/', '#/defterim/x', '#/Defterim', '#defterim']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });

  it('Defterim üst düzey ekrandır; mantıksal üstü ana ekrandır (Yakınımda)', () => {
    expect(parentRoute({ name: 'journal' })).toEqual(NEARBY);
  });
});

describe('parentRoute', () => {
  it('kayıt kendi bölümüne, il iller listesine, üst düzey ekranlar Yakınımda\'ya döner', () => {
    expect(parentRoute({ name: 'record', plate: 23, type: 'yer', id: 'x' })).toEqual({
      name: 'province',
      plate: 23,
      section: 'gezilecek',
    });
    expect(parentRoute({ name: 'record', plate: 23, type: 'lezzet', id: 'x' })).toEqual({
      name: 'province',
      plate: 23,
      section: 'lezzetler',
    });
    expect(parentRoute({ name: 'record', plate: 23, type: 'mekan', id: 'x' })).toEqual({
      name: 'province',
      plate: 23,
      section: 'mekanlar',
    });
    expect(parentRoute({ name: 'province', plate: 23, section: 'mekanlar' })).toEqual(PROVINCES);
    expect(parentRoute(PROVINCES)).toEqual(NEARBY);
    expect(parentRoute(NEARBY)).toEqual(NEARBY);
  });
});

describe('Harita rotası', () => {
  it('#/harita ayrıştırılır ve yazılır; gidiş-dönüş güvenlidir', () => {
    expect(parseRoute('#/harita')).toEqual({ name: 'map' });
    expect(parseRoute('/harita')).toEqual({ name: 'map' });
    expect(formatRoute({ name: 'map' })).toBe('#/harita');
    expect(parseRoute(formatRoute({ name: 'map' }))).toEqual({ name: 'map' });
  });

  it('bozuk Harita adresleri ana ekrana düşer', () => {
    for (const hash of ['#/harita/', '#/harita/23', '#/Harita', '#harita', '#/harita?x']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });

  it('Harita üst düzey ekrandır; mantıksal üstü ana ekrandır (Yakınımda)', () => {
    expect(parentRoute({ name: 'map' })).toEqual(NEARBY);
  });
});

describe('Pasaport rotaları', () => {
  it("#/pasaport ve #/pasaport/<plaka> ayrıştırılır ve yazılır; üstleri Defterim ve Pasaport'tur", () => {
    expect(parseRoute('#/pasaport')).toEqual({ name: 'passport' });
    expect(formatRoute({ name: 'passport' })).toBe('#/pasaport');
    expect(parentRoute({ name: 'passport' })).toEqual({ name: 'journal' });
    for (const plate of [1, 9, 27, 81]) {
      const route: Route = { name: 'passportProvince', plate };
      expect(formatRoute(route)).toBe(`#/pasaport/${plate}`);
      expect(parseRoute(`#/pasaport/${plate}`)).toEqual(route);
      expect(parentRoute(route)).toEqual({ name: 'passport' });
    }
  });

  it('geçersiz plaka ve bozuk adres ana ekrana düşer', () => {
    for (const plate of ['', '0', '82', '100', '027', '01', '-1', '2.5', 'abc', ' 27', '27/', '27/yer']) {
      expect(parseRoute(`#/pasaport/${plate}`), plate).toEqual(NEARBY);
    }
    for (const hash of ['#/Pasaport', '#pasaport', '#/pasaport?x']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });
});

describe('İstatistik ve yıl özeti rotaları', () => {
  it("#/istatistik ayrıştırılır ve yazılır; üstü Defterim'dir", () => {
    expect(parseRoute('#/istatistik')).toEqual({ name: 'stats' });
    expect(formatRoute({ name: 'stats' })).toBe('#/istatistik');
    expect(parentRoute({ name: 'stats' })).toEqual({ name: 'journal' });
    for (const hash of ['#/istatistik/', '#/istatistik/2026', '#/Istatistik', '#istatistik', '#/istatistik?x']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });

  it("#/ozet/<yıl> 1900 – 2100 arasında gidiş-dönüş güvenlidir; üstü Defterim'dir", () => {
    for (const year of [1900, 1999, 2026, 2100]) {
      const route: Route = { name: 'year', year };
      expect(formatRoute(route)).toBe(`#/ozet/${year}`);
      expect(parseRoute(`#/ozet/${year}`)).toEqual(route);
      expect(parentRoute(route)).toEqual({ name: 'journal' });
    }
  });

  it('aralık dışındaki yıl ve bozuk adres ana ekrana düşer', () => {
    for (const year of ['26', '1899', '2101', '2026x', '02026', '', '0', '-2026', '2026.0', '2e3', ' 2026', '2026/', '2026/5']) {
      expect(parseRoute(`#/ozet/${year}`), year).toEqual(NEARBY);
    }
    for (const hash of ['#/ozet', '#/Ozet/2026', '#ozet/2026', '#/özet/2026']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });
});

describe('Yarışma rotası', () => {
  it("#/yarisma ayrıştırılır ve yazılır; üstü Defterim'dir", () => {
    expect(parseRoute('#/yarisma')).toEqual({ name: 'quiz' });
    expect(formatRoute({ name: 'quiz' })).toBe('#/yarisma');
    expect(parentRoute({ name: 'quiz' })).toEqual({ name: 'journal' });
    for (const hash of ['#/yarisma/', '#/yarisma/3', '#/Yarisma', '#yarisma', '#/yarışma', '#/yarisma?x']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });
});

describe('Rotam rotası', () => {
  it('#/rotam ayrıştırılır ve yazılır; mantıksal üstü Harita’dır', () => {
    expect(parseRoute('#/rotam')).toEqual({ name: 'itinerary' });
    expect(formatRoute({ name: 'itinerary' })).toBe('#/rotam');
    expect(parentRoute({ name: 'itinerary' })).toEqual({ name: 'map' });
    for (const hash of ['#/rotam/', '#/rotam/1', '#/Rotam', '#rotam']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });
});

describe('Yol üstü rotası', () => {
  it("#/yol-ustu ayrıştırılır ve yazılır; mantıksal üstü Harita'dır", () => {
    expect(parseRoute('#/yol-ustu')).toEqual({ name: 'corridor' });
    expect(formatRoute({ name: 'corridor' })).toBe('#/yol-ustu');
    expect(parentRoute({ name: 'corridor' })).toEqual({ name: 'map' });
  });

  it('bozuk adresler ana ekrana düşer; seçimler adrese yazılmaz', () => {
    for (const hash of ['#/yol-ustu/', '#/yol-ustu/23/6', '#/yol-ustu?a=23', '#/yol-üstü', '#yol-ustu']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });
});

describe('Arama rotası', () => {
  it('#/ara ayrıştırılır ve yazılır; gidiş-dönüş güvenlidir', () => {
    expect(parseRoute('#/ara')).toEqual({ name: 'search' });
    expect(parseRoute('/ara')).toEqual({ name: 'search' });
    expect(formatRoute({ name: 'search' })).toBe('#/ara');
    expect(parseRoute(formatRoute({ name: 'search' }))).toEqual({ name: 'search' });
  });

  it('bozuk Arama adresleri ana ekrana düşer; arama metni adrese yazılmaz', () => {
    for (const hash of ['#/ara/', '#/ara/kofte', '#/Ara', '#ara', '#/ara?q=kofte', '#/arama']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });

  it('Arama üst düzey ekran gibi davranır; mantıksal üstü ana ekrandır (Yakınımda)', () => {
    expect(parentRoute({ name: 'search' })).toEqual(NEARBY);
  });
});

describe('Ayarlar, Kaynaklar ve Yenilikler rotaları', () => {
  it('#/ayarlar ve #/kaynaklar ayrıştırılır ve yazılır; gidiş-dönüş güvenlidir', () => {
    expect(parseRoute('#/ayarlar')).toEqual({ name: 'settings' });
    expect(parseRoute('/ayarlar')).toEqual({ name: 'settings' });
    expect(formatRoute({ name: 'settings' })).toBe('#/ayarlar');
    expect(parseRoute('#/kaynaklar')).toEqual({ name: 'sources' });
    expect(parseRoute('/kaynaklar')).toEqual({ name: 'sources' });
    expect(formatRoute({ name: 'sources' })).toBe('#/kaynaklar');
    expect(parseRoute('#/yenilikler')).toEqual({ name: 'whatsnew' });
    expect(formatRoute({ name: 'whatsnew' })).toBe('#/yenilikler');
  });

  it('bozuk adresler ana ekrana düşer', () => {
    for (const hash of ['#/ayarlar/', '#/ayarlar/x', '#/Ayarlar', '#ayarlar', '#/kaynaklar/', '#/Kaynaklar', '#kaynaklar', '#/yenilikler/', '#yenilikler']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });

  it('Ayarlar üst düzey ekran gibi Yakınımda\'ya, Kaynaklar ile Yenilikler Ayarlar\'a döner', () => {
    expect(parentRoute({ name: 'settings' })).toEqual(NEARBY);
    expect(parentRoute({ name: 'sources' })).toEqual({ name: 'settings' });
    expect(parentRoute({ name: 'whatsnew' })).toEqual({ name: 'settings' });
  });
});

describe('Eski kopyalar rotası', () => {
  it("#/eski-kopyalar ayrıştırılır ve yazılır; Ayarlar'a döner; bozuk adres ana ekrana düşer", () => {
    expect(parseRoute('#/eski-kopyalar')).toEqual({ name: 'copies' });
    expect(formatRoute({ name: 'copies' })).toBe('#/eski-kopyalar');
    expect(parentRoute({ name: 'copies' })).toEqual({ name: 'settings' });
    expect(parseRoute('#/eski-kopyalar/x')).toEqual(NEARBY);
  });
});

describe('Yardım ve Sık sorulanlar rotaları', () => {
  it('#/yardim ve #/sss ayrıştırılır ve yazılır; gidiş-dönüş güvenlidir', () => {
    for (const [hash, route] of [
      ['#/yardim', { name: 'help' }],
      ['#/sss', { name: 'faq' }],
    ] satisfies [string, Route][]) {
      expect(parseRoute(hash)).toEqual(route);
      expect(parseRoute(hash.slice(1))).toEqual(route);
      expect(formatRoute(route)).toBe(hash);
    }
  });

  it('bozuk adresler ana ekrana düşer', () => {
    for (const hash of ['#/yardim/', '#/yardim/x', '#/Yardim', '#yardim', '#/yardım', '#/sss/', '#/SSS', '#sss', '#/sss?x']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });

  it("ikisi de Ayarlar'a döner", () => {
    expect(parentRoute({ name: 'help' })).toEqual({ name: 'settings' });
    expect(parentRoute({ name: 'faq' })).toEqual({ name: 'settings' });
  });
});

describe('kitap rotası', () => {
  it('#/kitap/yil/<yıl> gidiş dönüş güvenlidir; mantıksal üstü yıl özetidir', () => {
    for (const year of [1900, 2026, 2100]) {
      const route: Route = { name: 'bookYear', year };
      expect(formatRoute(route)).toBe(`#/kitap/yil/${year}`);
      expect(parseRoute(formatRoute(route))).toEqual(route);
      expect(parentRoute(route)).toEqual({ name: 'year', year });
    }
  });

  it('#/kitap/gezi/<kimlik> gidiş dönüş güvenlidir; mantıksal üstü gezidir', () => {
    for (const [hash, id] of [['#/kitap/gezi/gmja3k2x1', 'gmja3k2x1'], ['#/kitap/gezi/yok%2Fb%C3%B6yle%3F', 'yok/böyle?']]) {
      const route: Route = { name: 'bookTrip', id };
      expect(parseRoute(hash)).toEqual(route);
      expect(formatRoute(route)).toBe(hash);
      expect(parentRoute(route)).toEqual({ name: 'trip', id });
    }
  });

  it('aralık dışındaki yıl ve bozuk adres yıl özetindeki gibi ana ekrana düşer', () => {
    for (const hash of ['#/kitap/gezi', '#/kitap/gezi/', '#/kitap/gezi/a/b', '#/kitap/gezi/%E0%A4%A', '#/Kitap/gezi/a', '#/kitap', '#/kitap/yil', '#/kitap/yil/', '#/kitap/yil/1899', '#/kitap/yil/2101', '#/kitap/yil/26', '#/kitap/yil/2026/', '#/kitap/yil/2026/x', '#/kitap/2026', '#/Kitap/yil/2026']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });
});

describe('paylaşım kartının rotaları', () => {
  it('üç adres gidiş dönüş güvenlidir; üstleri Harita, yıl özeti ve gezidir', () => {
    const cases: [hash: string, route: Route, parent: Route][] = [
      ['#/paylas/haritam', { name: 'cardMap' }, { name: 'map' }],
      ['#/paylas/yil/1900', { name: 'cardYear', year: 1900 }, { name: 'year', year: 1900 }],
      ['#/paylas/yil/2026', { name: 'cardYear', year: 2026 }, { name: 'year', year: 2026 }],
      ['#/paylas/gezi/gmja3k2x1', { name: 'cardTrip', id: 'gmja3k2x1' }, { name: 'trip', id: 'gmja3k2x1' }],
      ['#/paylas/gezi/yok%2Fb%C3%B6yle%3F', { name: 'cardTrip', id: 'yok/böyle?' }, { name: 'trip', id: 'yok/böyle?' }],
    ];
    for (const [hash, route, parent] of cases) {
      expect(parseRoute(hash), hash).toEqual(route);
      expect(formatRoute(route)).toBe(hash);
      expect(parentRoute(route), hash).toEqual(parent);
    }
  });

  it('özeti açılmayan yıl ve bozuk adres ana ekrana düşer', () => {
    for (const hash of [
      '#/paylas',
      '#/paylas/',
      '#/paylas/haritam/',
      '#/Paylas/haritam',
      '#/paylas/harita',
      '#/paylas/yil',
      '#/paylas/yil/1899',
      '#/paylas/yil/2101',
      '#/paylas/yil/26',
      '#/paylas/yil/2026/x',
      '#/paylas/gezi',
      '#/paylas/gezi/',
      '#/paylas/gezi/a/b',
      '#/paylas/gezi/%E0%A4%A',
      '#/paylas/2026',
    ]) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });
});

describe('dışa aktarma rotası', () => {
  it('#/aktar ve #/aktar/<küme> gidiş dönüş güvenlidir; mantıksal üstü Ayarlar’dır', () => {
    for (const [hash, route] of [
      ['#/aktar', { name: 'export' }],
      ['#/aktar/gittiklerim', { name: 'export', set: 'gittiklerim' }],
      ['#/aktar/yil-2026', { name: 'export', set: 'yil-2026' }],
      ['#/aktar/gezi-gmja3k2x1', { name: 'export', set: 'gezi-gmja3k2x1' }],
      ['#/aktar/liste-yok%2Fb%C3%B6yle%3F', { name: 'export', set: 'liste-yok/böyle?' }],
    ] satisfies [string, Route][]) {
      expect(parseRoute(hash), hash).toEqual(route);
      expect(formatRoute(route)).toBe(hash);
      expect(parentRoute(route)).toEqual({ name: 'settings' });
    }
  });

  it('boş ya da okunamayan küme ekranı kümesiz açar; fazla parça ve başka yazım ana ekrana düşer', () => {
    for (const hash of ['#/aktar/', '#/aktar/%E0%A4%A']) {
      expect(parseRoute(hash), hash).toEqual({ name: 'export' });
    }
    for (const hash of ['#/aktar/rotam/', '#/aktar/rotam/x', '#/Aktar', '#aktar']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });
});

describe('içe alma rotası', () => {
  it('#/ice-al gidiş dönüş güvenlidir; mantıksal üstü dışa aktarma ekranıdır; başka yazım ana ekrana düşer', () => {
    expect(parseRoute('#/ice-al')).toEqual({ name: 'import' });
    expect(formatRoute({ name: 'import' })).toBe('#/ice-al');
    expect(parentRoute({ name: 'import' })).toEqual({ name: 'export' });
    for (const hash of ['#/ice-al/', '#/ice-al/kaydettiklerim.gpx', '#/içe-al', '#/Ice-al']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });
});

describe('Geziler ve gezi rotası', () => {
  it('adresler gidiş dönüş güvenlidir; gezinin rotası → gezi → Geziler → Defterim', () => {
    expect(parseRoute('#/geziler')).toEqual({ name: 'trips' });
    expect(formatRoute({ name: 'trips' })).toBe('#/geziler');
    expect(parentRoute({ name: 'trips' })).toEqual({ name: 'journal' });
    for (const id of ['gmja3k2x1', 'yok/böyle bir gezi?']) {
      const route: Route = { name: 'trip', id };
      expect(parseRoute(formatRoute(route)), id).toEqual(route);
      expect(parentRoute(route)).toEqual({ name: 'trips' });
      const itinerary: Route = { name: 'tripRoute', id };
      expect(parseRoute(formatRoute(itinerary)), id).toEqual(itinerary);
      expect(parentRoute(itinerary)).toEqual(route);
    }
    expect(formatRoute({ name: 'trip', id: 'gmja3k2x1' })).toBe('#/gezi/gmja3k2x1');
    expect(formatRoute({ name: 'tripRoute', id: 'gmja3k2x1' })).toBe('#/gezi/gmja3k2x1/rota');
  });

  it('kimliksiz ve bozuk adresler ana ekrana düşer', () => {
    for (const hash of ['#/gezi', '#/gezi/', '#/gezi/a/b', '#/gezi/a/rota/', '#/gezi//rota', '#/gezi/a/rota/b', '#/gezi/%E0%A4%A', '#/geziler/', '#/geziler/x', '#/Geziler']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });
});

describe('Listelerim ve liste rotası', () => {
  it('adresler gidiş dönüş güvenlidir; liste → Listelerim → Defterim', () => {
    expect(parseRoute('#/listeler')).toEqual({ name: 'lists' });
    expect(formatRoute({ name: 'lists' })).toBe('#/listeler');
    expect(parentRoute({ name: 'lists' })).toEqual({ name: 'journal' });
    for (const id of ['lmja3k9z0', 'tekrar', 'yok/böyle bir liste?']) {
      const route: Route = { name: 'list', id };
      expect(parseRoute(formatRoute(route)), id).toEqual(route);
      expect(parentRoute(route)).toEqual({ name: 'lists' });
    }
    expect(formatRoute({ name: 'list', id: 'tekrar' })).toBe('#/liste/tekrar');
  });

  it('kimliksiz ve bozuk adresler ana ekrana düşer', () => {
    for (const hash of ['#/liste', '#/liste/', '#/liste/a/b', '#/liste/%E0%A4%A', '#/listeler/', '#/listeler/x', '#/Listeler']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });
});

describe('kendi yerin rotaları', () => {
  it('ekleme ve düzenleme adresleri gidiş dönüş güvenlidir', () => {
    const routes: [hash: string, route: Route][] = [
      ['#/yerim/yeni', { name: 'ownNew' }],
      ['#/yerim/yer/kmja3kb12', { name: 'ownEdit', type: 'yer', id: 'kmja3kb12' }],
      ['#/yerim/mekan/yok%2Fb%C3%B6yle', { name: 'ownEdit', type: 'mekan', id: 'yok/böyle' }],
    ];
    for (const [hash, route] of routes) {
      expect(parseRoute(hash), hash).toEqual(route);
      expect(formatRoute(route)).toBe(hash);
      // Düzenlemenin üst ekranı kaydın sayfasıdır; ili adreste yazmadığı için onu ekran verir.
      expect(parentRoute(route)).toEqual({ name: 'journal' });
    }
  });

  it('lezzet eklenmez; bozuk adres ana ekrana düşer', () => {
    for (const hash of ['#/yerim', '#/yerim/', '#/yerim/yer', '#/yerim/yer/', '#/yerim/lezzet/kmja3kb12', '#/yerim/yer/a/b', '#/yerim/yer/%E0%A4%A', '#/yerim/yeni/']) {
      expect(parseRoute(hash), hash).toEqual(NEARBY);
    }
  });
});

describe('sıralama rotası', () => {
  it('adresler gidiş dönüş güvenlidir; sıralama → Listelerim', () => {
    expect(RANKING_KINDS).toHaveLength(PLACE_KINDS.length + FOOD_CATEGORIES.length - 2);
    const routes: Route[] = [
      ...RANKING_KINDS.map((kind): Route => ({ name: 'ranking', ...kind })),
      { name: 'listRanking', id: 'lmja3k9z0' },
      { name: 'listRanking', id: 'yok/böyle bir liste?' },
    ];
    for (const route of routes) {
      expect(parseRoute(formatRoute(route))).toEqual(route);
      expect(parentRoute(route)).toEqual({ name: 'lists' });
    }
    expect(parseRoute('#/siralama/yer/kale')).toEqual({ name: 'ranking', kind: 'yer', sub: 'kale' });
    expect(formatRoute({ name: 'listRanking', id: 'lmja3k9z0' })).toBe('#/siralama/liste/lmja3k9z0');
  });

  it('“diğer”, bilinmeyen tür ve eksik adres ana ekrana düşer', () => {
    for (const rest of ['', '/', '/yer', '/yer/', '/yer/diger', '/lezzet/diger', '/yer/yemek', '/lezzet/kale', '/mekan/satis', '/yer/kale/x', '/liste', '/liste/', '/liste/%E0%A4%A']) {
      expect(parseRoute(`#/siralama${rest}`), rest).toEqual(NEARBY);
    }
  });
});
