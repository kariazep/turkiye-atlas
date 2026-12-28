// Uygulama içi adresler (hash): kitaplıksız, saf ayrıştırma ve yazma.
// #/                         → Yakınımda (ana ekran)
// #/iller                    → iller listesi
// #/il/<plaka>[/<bölüm>]      → il sayfası
// #/il/<plaka>/<tür>/<kimlik> → kayıt ayrıntısı ("alinir" kayıtlarının ayrıntısı yoktur; bölüm açılır)
// #/harita                   → Harita (boyanan Türkiye haritası)
// #/rotam                    → Rotam (isteklerden kurulan rota)
// #/yol-ustu                → Yol üstü (iki il arasındaki güzergâha yakın kayıtlar)
// #/defterim                 → Defterim
// #/pasaport                 → Pasaport (81 ilin damgası)
// #/pasaport/<plaka>         → ilin pasaport sayfası
// #/istatistik               → İstatistik (yıllara, bölgelere ve türlere göre sayılar)
// #/ozet/<yıl>               → yıl özeti (1900–2100)
// #/kitap/yil/<yıl>          → yılın kitabı, baskı görünümü (1900–2100)
// #/kitap/gezi/<kimlik>      → gezinin kitabı
// #/paylas/haritam           → paylaşım kartı, bütün defter
// #/paylas/yil/<yıl>         → paylaşım kartı, yıl (1900–2100)
// #/paylas/gezi/<kimlik>     → paylaşım kartı, gezi
// #/geziler                  → Geziler
// #/gezi/<kimlik>            → gezi sayfası
// #/gezi/<kimlik>/rota       → gezinin rotası
// #/listeler                 → Listelerim
// #/liste/<kimlik>           → liste sayfası (hazır listenin kimliği sabittir: "tekrar")
// #/yerim/yeni               → kendi yerini ekleme
// #/yerim/<tür>/<kimlik>     → kendi yerini düzenleme (tür: yer ya da mekan)
// #/siralama/<tür>/<alt tür>  → türün sıralaması ("yer/kale", "lezzet/tatli")
// #/siralama/liste/<kimlik>  → listenin sıralaması
// #/yarisma                  → Yarışma (atlasın kayıtlarından 10 soru)
// #/ara                      → Arama
// #/ayarlar                  → Ayarlar (yedek, geri yükleme, sürüm)
// #/eski-kopyalar            → Eski kopyalar (ayrı saklanan defter dosyaları)
// #/aktar                    → Dışa ve içe aktarma (tablo, harita noktaları, dosya seçme)
// #/aktar/<küme>             → Dışa aktarma, harita noktalarının o kümesiyle (kümeler: export/setIds.ts)
// #/ice-al                   → İçe alma (seçilen dosyadaki noktalar; dosya bellektedir, adreste yazmaz)
// #/kaynaklar                → Kaynaklar (veri kaynakları ve lisans atıfları)
// #/yenilikler               → Yenilikler (sürüm geçmişi)
// #/yardim                   → Nasıl kullanılır (kullanım kılavuzu)
// #/sss                      → Sık sorulanlar

import { FOOD_CATEGORIES, PLACE_KINDS, type FoodCategory, type PlaceKind } from '../data/atlas/types';
import { PROVINCE_COUNT } from '../data/provinces';
import { isSummaryYear } from './journal/dates';

export const SECTIONS = ['gezilecek', 'lezzetler', 'mekanlar', 'alinir'] as const;
export type Section = (typeof SECTIONS)[number];

export const DEFAULT_SECTION: Section = 'gezilecek';

// Adresteki kayıt türleri: yer, lezzet, mekân.
export const RECORD_TYPES = ['yer', 'lezzet', 'mekan'] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

// Kendi eklenebilen türler.
export type OwnType = Exclude<RecordType, 'lezzet'>;
// Sıralanabilen yer ve lezzet türleri; "diğer" bir tür sayılmaz.
export type RankingKind =
  | { kind: 'yer'; sub: Exclude<PlaceKind, 'diger'> }
  | { kind: 'lezzet'; sub: Exclude<FoodCategory, 'diger'> };

export type Route =
  | { name: 'nearby' }
  | { name: 'provinces' }
  | { name: 'map' }
  | { name: 'itinerary' }
  | { name: 'corridor' }
  | { name: 'journal' }
  | { name: 'passport' }
  | { name: 'passportProvince'; plate: number }
  | { name: 'stats' }
  | { name: 'year'; year: number }
  | { name: 'bookYear'; year: number }
  | { name: 'bookTrip'; id: string }
  | { name: 'cardMap' }
  | { name: 'cardYear'; year: number }
  | { name: 'cardTrip'; id: string }
  | { name: 'trips' }
  | { name: 'trip'; id: string }
  | { name: 'tripRoute'; id: string }
  | { name: 'lists' }
  | { name: 'list'; id: string }
  | { name: 'ownNew' }
  | { name: 'ownEdit'; type: OwnType; id: string }
  | ({ name: 'ranking' } & RankingKind)
  | { name: 'listRanking'; id: string }
  | { name: 'quiz' }
  | { name: 'search' }
  | { name: 'settings' }
  | { name: 'copies' }
  | { name: 'export'; set?: string }
  | { name: 'import' }
  | { name: 'sources' }
  | { name: 'whatsnew' }
  | { name: 'help' }
  | { name: 'faq' }
  | { name: 'province'; plate: number; section: Section }
  | { name: 'record'; plate: number; type: RecordType; id: string };

// Kitap ekranının adresleri.
export type BookRoute = Extract<Route, { name: 'bookYear' | 'bookTrip' }>;
// Paylaşım kartı ekranının adresleri.
export type CardRoute = Extract<Route, { name: 'cardMap' | 'cardYear' | 'cardTrip' }>;

export const NEARBY_ROUTE: Route = Object.freeze({ name: 'nearby' });
export const PROVINCES_ROUTE: Route = Object.freeze({ name: 'provinces' });
export const MAP_ROUTE: Route = Object.freeze({ name: 'map' });
export const ITINERARY_ROUTE: Route = Object.freeze({ name: 'itinerary' });
export const CORRIDOR_ROUTE: Route = Object.freeze({ name: 'corridor' });
export const JOURNAL_ROUTE: Route = Object.freeze({ name: 'journal' });
export const PASSPORT_ROUTE: Route = Object.freeze({ name: 'passport' });
export const STATS_ROUTE: Route = Object.freeze({ name: 'stats' });
export const CARD_MAP_ROUTE: CardRoute = Object.freeze({ name: 'cardMap' });
export const TRIPS_ROUTE: Route = Object.freeze({ name: 'trips' });
export const LISTS_ROUTE: Route = Object.freeze({ name: 'lists' });
export const OWN_NEW_ROUTE: Route = Object.freeze({ name: 'ownNew' });
export const QUIZ_ROUTE: Route = Object.freeze({ name: 'quiz' });
export const SEARCH_ROUTE: Route = Object.freeze({ name: 'search' });
export const SETTINGS_ROUTE: Route = Object.freeze({ name: 'settings' });
export const COPIES_ROUTE: Route = Object.freeze({ name: 'copies' });
export const EXPORT_ROUTE: Route = Object.freeze({ name: 'export' });
export const IMPORT_ROUTE: Route = Object.freeze({ name: 'import' });
export const SOURCES_ROUTE: Route = Object.freeze({ name: 'sources' });
export const WHATS_NEW_ROUTE: Route = Object.freeze({ name: 'whatsnew' });
export const HELP_ROUTE: Route = Object.freeze({ name: 'help' });
export const FAQ_ROUTE: Route = Object.freeze({ name: 'faq' });

// Her kayıt türünün il sayfasındaki bölümü.
const SECTION_BY_TYPE: Readonly<Record<RecordType, Section>> = {
  yer: 'gezilecek',
  lezzet: 'lezzetler',
  mekan: 'mekanlar',
};

export function sectionForType(type: RecordType): Section {
  return SECTION_BY_TYPE[type];
}

function isSection(value: string): value is Section {
  return (SECTIONS as readonly string[]).includes(value);
}

function isRecordType(value: string): value is RecordType {
  return (RECORD_TYPES as readonly string[]).includes(value);
}

// Plaka yalnızca baştaki sıfırsız 1..81 olarak kabul edilir; böylece her adresin tek yazımı olur.
function parsePlate(value: string): number | undefined {
  if (!/^[1-9][0-9]?$/.test(value)) {
    return undefined;
  }
  const plate = Number(value);
  return plate >= 1 && plate <= PROVINCE_COUNT ? plate : undefined;
}

// Yıl dört hanelidir ve özeti açılabilen aralıktadır.
function parseYear(value: string): number | undefined {
  const year = /^\d{4}$/.test(value) ? Number(value) : undefined;
  return year !== undefined && isSummaryYear(year) ? year : undefined;
}

function decodeId(value: string): string | undefined {
  try {
    const decoded = decodeURIComponent(value);
    return decoded === '' ? undefined : decoded;
  } catch {
    return undefined;
  }
}

const isPlaceSub = (sub: string): sub is Extract<RankingKind, { kind: 'yer' }>['sub'] =>
  sub !== 'diger' && (PLACE_KINDS as readonly string[]).includes(sub);
const isFoodSub = (sub: string): sub is Extract<RankingKind, { kind: 'lezzet' }>['sub'] =>
  sub !== 'diger' && (FOOD_CATEGORIES as readonly string[]).includes(sub);

export const RANKING_KINDS: readonly RankingKind[] = [
  ...PLACE_KINDS.filter(isPlaceSub).map((sub): RankingKind => ({ kind: 'yer', sub })),
  ...FOOD_CATEGORIES.filter(isFoodSub).map((sub): RankingKind => ({ kind: 'lezzet', sub })),
];

function parseRanking(kind: string, sub: string): Route {
  if (kind === 'liste') {
    const id = decodeId(sub);
    return id === undefined ? NEARBY_ROUTE : { name: 'listRanking', id };
  }
  const found = RANKING_KINDS.find((item) => item.kind === kind && item.sub === sub);
  return found ? { name: 'ranking', ...found } : NEARBY_ROUTE;
}

// Hash metnini rotaya çevirir; tanınmayan her biçim ana ekrana (Yakınımda) düşer.
export function parseRoute(hash: string): Route {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (raw === '' || raw === '/') {
    return NEARBY_ROUTE;
  }
  if (!raw.startsWith('/')) {
    return NEARBY_ROUTE;
  }
  if (raw === '/iller') {
    return PROVINCES_ROUTE;
  }
  if (raw === '/harita') {
    return MAP_ROUTE;
  }
  if (raw === '/rotam') {
    return ITINERARY_ROUTE;
  }
  if (raw === '/yol-ustu') {
    return CORRIDOR_ROUTE;
  }
  if (raw === '/defterim') {
    return JOURNAL_ROUTE;
  }
  if (raw === '/pasaport') {
    return PASSPORT_ROUTE;
  }
  if (raw === '/istatistik') {
    return STATS_ROUTE;
  }
  if (raw === '/geziler') {
    return TRIPS_ROUTE;
  }
  if (raw === '/listeler') {
    return LISTS_ROUTE;
  }
  if (raw === '/paylas/haritam') {
    return CARD_MAP_ROUTE;
  }
  if (raw === '/yerim/yeni') {
    return OWN_NEW_ROUTE;
  }
  if (raw === '/yarisma') {
    return QUIZ_ROUTE;
  }
  if (raw === '/ara') {
    return SEARCH_ROUTE;
  }
  if (raw === '/ayarlar') {
    return SETTINGS_ROUTE;
  }
  if (raw === '/eski-kopyalar') {
    return COPIES_ROUTE;
  }
  if (raw === '/aktar') {
    return EXPORT_ROUTE;
  }
  if (raw === '/ice-al') {
    return IMPORT_ROUTE;
  }
  if (raw === '/kaynaklar') {
    return SOURCES_ROUTE;
  }
  if (raw === '/yenilikler') {
    return WHATS_NEW_ROUTE;
  }
  if (raw === '/yardim') {
    return HELP_ROUTE;
  }
  if (raw === '/sss') {
    return FAQ_ROUTE;
  }
  const parts = raw.slice(1).split('/');
  if (parts[0] === 'pasaport' && parts.length === 2) {
    const passportPlate = parsePlate(parts[1]);
    return passportPlate === undefined ? NEARBY_ROUTE : { name: 'passportProvince', plate: passportPlate };
  }
  if (parts[0] === 'ozet' && parts.length === 2) {
    const year = parseYear(parts[1]);
    return year === undefined ? NEARBY_ROUTE : { name: 'year', year };
  }
  if (parts[0] === 'kitap' && parts[1] === 'yil' && parts.length === 3) {
    const bookYear = parseYear(parts[2]);
    return bookYear === undefined ? NEARBY_ROUTE : { name: 'bookYear', year: bookYear };
  }
  if (parts[0] === 'kitap' && parts[1] === 'gezi' && parts.length === 3) {
    const bookTrip = decodeId(parts[2]);
    return bookTrip === undefined ? NEARBY_ROUTE : { name: 'bookTrip', id: bookTrip };
  }
  if (parts[0] === 'paylas' && parts[1] === 'yil' && parts.length === 3) {
    const cardYear = parseYear(parts[2]);
    return cardYear === undefined ? NEARBY_ROUTE : { name: 'cardYear', year: cardYear };
  }
  if (parts[0] === 'paylas' && parts[1] === 'gezi' && parts.length === 3) {
    const cardTrip = decodeId(parts[2]);
    return cardTrip === undefined ? NEARBY_ROUTE : { name: 'cardTrip', id: cardTrip };
  }
  // Bilinmeyen kimlik de gezi ve liste sayfasını açar: silinmişe geri dönülebilir, sayfa bulunamadığını yazar.
  if (parts[0] === 'gezi' && (parts.length === 2 || (parts.length === 3 && parts[2] === 'rota'))) {
    const tripId = decodeId(parts[1]);
    return tripId === undefined ? NEARBY_ROUTE : { name: parts.length === 2 ? 'trip' : 'tripRoute', id: tripId };
  }
  if (parts[0] === 'liste' && parts.length === 2) {
    const listId = decodeId(parts[1]);
    return listId === undefined ? NEARBY_ROUTE : { name: 'list', id: listId };
  }
  // Boş ya da okunamayan küme de ekranı açar: ekran bilinmeyen kümede olduğu gibi ilk kümeyi gösterir.
  if (parts[0] === 'aktar' && parts.length === 2) {
    const set = decodeId(parts[1]);
    return set === undefined ? EXPORT_ROUTE : { name: 'export', set };
  }
  if (parts[0] === 'yerim' && parts.length === 3 && (parts[1] === 'yer' || parts[1] === 'mekan')) {
    const ownId = decodeId(parts[2]);
    return ownId === undefined ? NEARBY_ROUTE : { name: 'ownEdit', type: parts[1], id: ownId };
  }
  if (parts[0] === 'siralama' && parts.length === 3) {
    return parseRanking(parts[1], parts[2]);
  }
  if (parts[0] !== 'il' || parts.length < 2 || parts.length > 4) {
    return NEARBY_ROUTE;
  }
  const plate = parsePlate(parts[1]);
  if (plate === undefined) {
    return NEARBY_ROUTE;
  }
  if (parts.length === 2) {
    return { name: 'province', plate, section: DEFAULT_SECTION };
  }
  if (parts.length === 3) {
    return isSection(parts[2]) ? { name: 'province', plate, section: parts[2] } : NEARBY_ROUTE;
  }
  const type = parts[2];
  const id = decodeId(parts[3]);
  if (id === undefined) {
    return NEARBY_ROUTE;
  }
  // "Ne alınır" kayıtları ayrıntı sayfası açmaz.
  if (type === 'alinir') {
    return { name: 'province', plate, section: type };
  }
  if (!isRecordType(type)) {
    return NEARBY_ROUTE;
  }
  return { name: 'record', plate, type, id };
}

// Rotayı hash metnine çevirir; parseRoute ile gidiş-dönüş güvenlidir.
export function formatRoute(route: Route): string {
  switch (route.name) {
    case 'nearby':
      return '#/';
    case 'provinces':
      return '#/iller';
    case 'map':
      return '#/harita';
    case 'itinerary':
      return '#/rotam';
    case 'corridor':
      return '#/yol-ustu';
    case 'journal':
      return '#/defterim';
    case 'passport':
      return '#/pasaport';
    case 'passportProvince':
      return `#/pasaport/${route.plate}`;
    case 'stats':
      return '#/istatistik';
    case 'year':
      return `#/ozet/${route.year}`;
    case 'bookYear':
      return `#/kitap/yil/${route.year}`;
    case 'bookTrip':
      return `#/kitap/gezi/${encodeURIComponent(route.id)}`;
    case 'cardMap':
      return '#/paylas/haritam';
    case 'cardYear':
      return `#/paylas/yil/${route.year}`;
    case 'cardTrip':
      return `#/paylas/gezi/${encodeURIComponent(route.id)}`;
    case 'trips':
      return '#/geziler';
    case 'trip':
      return `#/gezi/${encodeURIComponent(route.id)}`;
    case 'tripRoute':
      return `#/gezi/${encodeURIComponent(route.id)}/rota`;
    case 'lists':
      return '#/listeler';
    case 'list':
      return `#/liste/${encodeURIComponent(route.id)}`;
    case 'ownNew':
      return '#/yerim/yeni';
    case 'ownEdit':
      return `#/yerim/${route.type}/${encodeURIComponent(route.id)}`;
    case 'ranking':
      return `#/siralama/${route.kind}/${route.sub}`;
    case 'listRanking':
      return `#/siralama/liste/${encodeURIComponent(route.id)}`;
    case 'quiz':
      return '#/yarisma';
    case 'search':
      return '#/ara';
    case 'settings':
      return '#/ayarlar';
    case 'copies':
      return '#/eski-kopyalar';
    case 'export':
      return route.set === undefined ? '#/aktar' : `#/aktar/${encodeURIComponent(route.set)}`;
    case 'import':
      return '#/ice-al';
    case 'sources':
      return '#/kaynaklar';
    case 'whatsnew':
      return '#/yenilikler';
    case 'help':
      return '#/yardim';
    case 'faq':
      return '#/sss';
    case 'province':
      return route.section === DEFAULT_SECTION
        ? `#/il/${route.plate}`
        : `#/il/${route.plate}/${route.section}`;
    case 'record':
      return `#/il/${route.plate}/${route.type}/${encodeURIComponent(route.id)}`;
  }
}

// Görünür geri düğmesinin, uygulama içinde önceki giriş yokken gideceği mantıksal üst ekran.
export function parentRoute(route: Route): Route {
  switch (route.name) {
    case 'nearby':
    case 'provinces':
    case 'map':
    case 'journal':
    case 'search':
    case 'settings':
      return NEARBY_ROUTE;
    case 'itinerary':
    case 'cardMap':
      return MAP_ROUTE;
    case 'export':
    case 'sources':
    case 'whatsnew':
    case 'help':
    case 'faq':
    case 'copies':
      return SETTINGS_ROUTE;
    case 'import':
      return EXPORT_ROUTE;
    case 'corridor':
      return MAP_ROUTE;
    case 'passport':
    case 'stats':
    case 'year':
    case 'trips':
    case 'lists':
    case 'ownNew':
    case 'quiz':
      return JOURNAL_ROUTE;
    case 'ownEdit':
      // Üst ekranı kaydın sayfasıdır; ili adreste yazmadığı için onu ekran verir (OwnPlaceScreen).
      return JOURNAL_ROUTE;
    case 'bookYear':
    case 'cardYear':
      return { name: 'year', year: route.year };
    case 'trip':
      return TRIPS_ROUTE;
    case 'tripRoute':
    case 'bookTrip':
    case 'cardTrip':
      return { name: 'trip', id: route.id };
    case 'list':
    case 'ranking':
    case 'listRanking':
      return LISTS_ROUTE;
    case 'passportProvince':
      return PASSPORT_ROUTE;
    case 'province':
      return PROVINCES_ROUTE;
    case 'record':
      return { name: 'province', plate: route.plate, section: sectionForType(route.type) };
  }
}

export function sameRoute(a: Route, b: Route): boolean {
  return formatRoute(a) === formatRoute(b);
}
