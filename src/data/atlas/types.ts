// Atlas içerik dosyalarının (src/data/atlas/<plaka>-<ad>.json) şeması, sürüm 2.
// Alanların anlamı ve yazım kuralları: docs/ICERIK.md.

export const ATLAS_SCHEMA_VERSION = 2;

// Metin alanlarının en fazla uzunluğu (karakter).
export const MAX_TEXT_LENGTH = 280;
export const MAX_HOOK_LENGTH = 90;
export const MAX_SHORT_TEXT_LENGTH = 140;
export const MAX_INTRO_LENGTH = 500;
export const MAX_WHEN_TO_GO_LENGTH = 200;

// Gezilecek yer türleri. Yalnızca büyür: defter dosyası bu değerleri taşır (kendi yerin, sıralamalar), silinen ya da adı
// değişen değer eski defteri açılmaz yapar.
export const PLACE_KINDS = [
  'kale',
  'cami',
  'kilise',
  'turbe',
  'muze',
  'magara',
  'gol',
  'baraj',
  'kopru',
  'kaplica',
  'kayak',
  'tarihi-alan',
  'doga',
  'diger',
  'kule',
  'anit',
  'carsi',
  'koy',
  'park',
  'seyir',
] as const;

export type PlaceKind = (typeof PLACE_KINDS)[number];

// Lezzet kategorileri. Yalnızca büyür: defter dosyasındaki sıralamalar bu değerleri taşır.
export const FOOD_CATEGORIES = [
  'yemek',
  'corba',
  'ekmek',
  'tatli',
  'peynir',
  'meyve',
  'icecek',
  'diger',
  'sebze-bakliyat',
  'kiler',
  'bal',
  'kuruyemis',
  'et-balik',
] as const;

export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

// Coğrafi işaret tescil türleri.
export const REGISTRATION_TYPES = ['menşe', 'mahreç', 'geleneksel'] as const;

export type RegistrationType = (typeof REGISTRATION_TYPES)[number];

// Öncelik etiketi.
export const PRIORITIES = ['mutlaka', 'vakit-varsa', 'meraklisina'] as const;

export type Priority = (typeof PRIORITIES)[number];

// Kaydın durumu; alan yoksa kayıt açıktır.
export const STATUSES = ['kapandi', 'gecici-kapali'] as const;

export type Status = (typeof STATUSES)[number];

// Kayıt rozetleri.
export const RECORD_BADGES = ['ab-tescil', 'nuhun-ambari', 'jeopark', 'turizm-koyu'] as const;

export type RecordBadge = (typeof RECORD_BADGES)[number];

// İl rozetleri.
export const PROVINCE_BADGES = ['gastronomi-sehri', 'jeopark'] as const;

export type ProvinceBadge = (typeof PROVINCE_BADGES)[number];

// Gezme süresi.
export const DURATIONS = ['30dk', '1sa', '2sa', 'yarim-gun', 'tam-gun'] as const;

export type Duration = (typeof DURATIONS)[number];

// Giriş ücreti.
export const FEES = ['ucretsiz', 'ucretli'] as const;

export type Fee = (typeof FEES)[number];

// Çocukla gezmeye uygunluk.
export const KIDS = ['uygun', 'dikkat'] as const;

export type Kids = (typeof KIDS)[number];

// Erişim kolaylığı.
export const ACCESS = ['uygun', 'kismen', 'uygun-degil'] as const;

export type Access = (typeof ACCESS)[number];

// Mekânın rolü; alan yoksa yeme-icme.
export const VENUE_ROLES = ['yeme-icme', 'satis'] as const;

export type VenueRole = (typeof VENUE_ROLES)[number];

// Mekânın türü; lezzete bağlanmayan mekânda zorunludur.
export const VENUE_KINDS = [
  'kebap',
  'lokanta',
  'kofte',
  'doner',
  'pide',
  'corba',
  'balik',
  'tatli',
  'firin',
  'kahvalti',
  'meyhane',
  'icecek',
  'urun',
] as const;

export type VenueKind = (typeof VENUE_KINDS)[number];

// Mekânın atlasa hangi yoldan girdiği (docs/ICERIK.md, 3.2).
export const VENUE_BASES = ['secki', 'kanal', 'yazili', 'tek-yayin'] as const;

export type VenueBasis = (typeof VENUE_BASES)[number];

// 'secki' yolunun kaynakları, kaynak kütüğündeki adlarıyla.
export const VENUE_SELECTION_SOURCES = [
  'Türkiye Kültür Yolu Festivali Lezzet Noktaları',
  'Gurman Atlas',
  'MICHELIN Rehberi',
  'Gault&Millau Türkiye',
  'İncili Gastronomi Rehberi',
] as const;

// Satış kaynağının türü.
export const BUY_SOURCE_KINDS = ['tescil-ettiren', 'uretici', 'satis-yeri', 'carsi-pazar'] as const;

export type BuySourceKind = (typeof BUY_SOURCE_KINDS)[number];

// Ne alınır kayıtlarının türü.
export const BUY_KINDS = ['el-sanati', 'hediyelik'] as const;

export type BuyKind = (typeof BUY_KINDS)[number];

// Türk Patent Coğrafi İşaretler Portalı'nın 18 ürün grubu, portaldaki yazımıyla.
export const PRODUCT_GROUPS = [
  'Alkolsüz içecekler',
  'Bal',
  'Biralar ve diğer alkollü içkiler',
  'Çikolata, şekerleme ve türevi ürünler',
  'Diğer ürünler',
  'Dokumalar',
  'Dondurmalar ve yenilebilir buzlar',
  'Fırıncılık ve pastacılık mamulleri, hamur işleri, tatlılar',
  'Halılar, kilimler ve dokumalar dışında kalan el sanatı ürünleri',
  'Halılar ve kilimler',
  'İşlenmiş ve işlenmemiş et ürünleri',
  'İşlenmiş ve işlenmemiş meyve ve sebzeler ile mantarlar',
  'Peynirler',
  'Peynirler ve tereyağı dışında kalan süt ürünleri',
  'Tereyağı dâhil katı ve sıvı yağlar',
  'Tütün',
  'Yemekler ve çorbalar',
  'Yiyecekler için çeşni / lezzet vericiler, soslar ve tuz',
] as const;

export type ProductGroup = (typeof PRODUCT_GROUPS)[number];

export interface RecordIds {
  // "Q924948"
  wikidata?: string;
  // "way/1368099774"
  osm?: string;
}

export interface RecordLink {
  // En çok 40 karakter.
  label: string;
  // https:// ile başlar.
  url: string;
}

// Tescil künyesi.
export interface Registration {
  no: number;
  // ISO tarih: YYYY-AA-GG
  date: string;
  holder?: string;
  area?: string;
  group?: ProductGroup;
}

// Nereden alınır satırı.
export interface BuySource {
  name: string;
  kind: BuySourceKind;
  district?: string;
  note?: string;
}

// İsteğe bağlı alan bilinmiyorsa dosyada hiç yer almaz (null, boş metin ve boş dizi hatadır).
// Kaynak sayısı ayrı alan değildir; sources.length ile bulunur.
interface SourcedRecord {
  id: string;
  name: string;
  sources: string[];
  // ISO tarih: YYYY-AA-GG
  verifiedOn: string;
  // Kanca: tek cümle, kaydın adını içermez; en çok MAX_HOOK_LENGTH.
  hook?: string;
  priority?: Priority;
  status?: Status;
  // En az bir kimlik içerir.
  ids?: RecordIds;
  badges?: RecordBadge[];
  // En çok 2.
  links?: RecordLink[];
}

export interface AtlasPlace extends SourcedRecord {
  district: string;
  kind: PlaceKind;
  // Yerlerde koordinat zorunludur.
  lat: number;
  lon: number;
  why: string;
  // 1..12, artan ve yinelemesiz.
  bestMonths?: number[];
  duration?: Duration;
  fee?: Fee;
  // Yalnızca fee 'ucretli' iken.
  museumCard?: boolean;
  kids?: Kids;
  access?: Access;
}

export interface AtlasFood extends SourcedRecord {
  category: FoodCategory;
  registered: boolean;
  // registered false iken null olmalıdır.
  registrationType: RegistrationType | null;
  description: string;
  // 1..6 madde, her biri en çok 30 karakter.
  ingredients?: string[];
  origin?: string;
  whenEaten?: string;
  howEaten?: string;
  variants?: string;
  // Tarım ürününün mevsimi; bestMonths ile aynı kural.
  months?: number[];
  // Yalnızca registered true iken.
  registration?: Registration;
  // 1..3 satır.
  whereToBuy?: BuySource[];
  howToFind?: string;
}

// Adresteki sokaktan hesaplanan yaklaşık nokta (docs/ICERIK.md, 3.2). Kesin koordinat değildir.
export interface ApproxPosition {
  // Derece; en çok beş ondalık hane.
  lat: number;
  lon: number;
  // En kötü sapma: metre, tam sayı, 1..500.
  radius: number;
}

export interface AtlasVenue extends SourcedRecord {
  district: string;
  address: string;
  // İkisi birlikte sayı ya da ikisi birlikte null.
  lat: number | null;
  lon: number | null;
  // Yalnızca lat ve lon null iken.
  approx?: ApproxPosition;
  // Bu dosyadaki lezzet kimlikleri; boşsa kind zorunludur.
  foods: string[];
  why: string;
  // Kuruluş yılı.
  founded?: number;
  role?: VenueRole;
  // 'urun' yalnızca role 'satis' iken.
  kind?: VenueKind;
  // Alan yoksa öteki kayıtlar gibi iki kaynak istenir; kaynağın türüne bakılmaz.
  basis?: VenueBasis;
}

// Ne alınır kaydı: yiyecek dışındaki ürünler.
export interface AtlasBuy extends SourcedRecord {
  kind: BuyKind;
  description: string;
  registration?: Registration;
  whereToBuy?: BuySource[];
}

export interface AtlasFile {
  schemaVersion: typeof ATLAS_SCHEMA_VERSION;
  province: number;
  updatedOn: string;
  // 1: temel kayıtlar; 2: ikinci içerik turu bitti (doğrulayıcı daha sıkıdır).
  contentLevel: 1 | 2;
  // İl neyiyle bilinir; en çok MAX_HOOK_LENGTH.
  tagline?: string;
  intro?: string;
  whenToGo?: string;
  bestMonths?: number[];
  badges?: ProvinceBadge[];
  places: AtlasPlace[];
  foods: AtlasFood[];
  venues: AtlasVenue[];
  // Kayıt yoksa bölüm hiç yazılmaz.
  buys?: AtlasBuy[];
}

// Birleşik dizinin kaydı (merged.ts): atlasın kaydı ya da kullanıcının eklediği yer. Kendi yerinin ilçesi, konumu ve notu
// (why) olmayabilir; kaynağı ve doğrulama tarihi hiç yoktur.
interface OwnFields {
  // Yalnızca kullanıcının eklediği kayıtta.
  own?: true;
  district?: string;
  // İkisi birlikte sayı ya da ikisi birlikte null.
  lat: number | null;
  lon: number | null;
  why?: string;
  sources?: string[];
  verifiedOn?: string;
  // Kullanıcının kapandı notu; yanında status 'kapandi' yazar. Atlasın kendi "Kapandı"sında yoktur.
  userClosed?: true;
}

export interface Place extends Omit<AtlasPlace, keyof OwnFields>, OwnFields {}

export interface Venue extends Omit<AtlasVenue, keyof OwnFields | 'address'>, OwnFields {
  address?: string;
}

// Bir ilin kayıtları, kendi yerlerinle birlikte. İçerik dosyası (AtlasFile) da bu biçime uyar.
export interface ProvinceRecords extends Omit<AtlasFile, 'places' | 'venues'> {
  readonly places: readonly Place[];
  readonly venues: readonly Venue[];
}

// Plaka → ilin kayıtları: atlasın kendisi (atlasByPlate) ya da birleşik dizin (atlasFor).
export type AtlasSource = Readonly<Record<number, ProvinceRecords>>;

// Yalnızca atlasın kendisi. Kendi yerini saymaması gereken hesaplar (damga, "3/27", oranlar, günün kaydı, yarışma) bunu
// ister: birleşik dizin bu türe uymaz, yanlışlıkla verilirse derleme düşer.
export type AtlasFiles = Readonly<Record<number, AtlasFile>>;

export interface AtlasValidationResult {
  errors: string[];
  warnings: string[];
  counts: {
    places: number;
    foods: number;
    venues: number;
    venuesWithoutCoords: number;
  };
}
