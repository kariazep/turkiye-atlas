// Atlas içerik dosyasının doğrulayıcısı. Saf fonksiyondur: dosya erişimi yoktur; hem testler hem de
// scripts/validate-atlas.ts aynı kodu kullanır. Kuralların açıklaması: docs/ICERIK.md, bölüm 7.
import { distanceKm } from '../../lib/distance.ts';
import { foodLayer, isStale, shelfLifeMonths } from './derive.ts';
import {
  ACCESS,
  ATLAS_SCHEMA_VERSION,
  BUY_KINDS,
  BUY_SOURCE_KINDS,
  DURATIONS,
  FEES,
  FOOD_CATEGORIES,
  KIDS,
  MAX_HOOK_LENGTH,
  MAX_INTRO_LENGTH,
  MAX_SHORT_TEXT_LENGTH,
  MAX_TEXT_LENGTH,
  MAX_WHEN_TO_GO_LENGTH,
  PLACE_KINDS,
  PRIORITIES,
  PRODUCT_GROUPS,
  PROVINCE_BADGES,
  RECORD_BADGES,
  REGISTRATION_TYPES,
  STATUSES,
  VENUE_BASES,
  VENUE_KINDS,
  VENUE_ROLES,
  VENUE_SELECTION_SOURCES,
  type ApproxPosition,
  type AtlasBuy,
  type AtlasFile,
  type AtlasFood,
  type AtlasPlace,
  type AtlasValidationResult,
  type AtlasVenue,
  type BuySource,
  type Fee,
  type RecordIds,
  type RecordLink,
  type Registration,
  type VenueBasis,
} from './types.ts';

// Seçenek verilmezse ilgili kural çalışmaz.
export interface ValidateOptions {
  // Kaynak kütüğündeki adlar.
  sourceNames?: ReadonlySet<string>;
  // Koordinat ilin sınırı içinde mi?
  contains?: (plate: number, lat: number, lon: number) => boolean;
  // İlçe alanının ilin çizimlerinde bulunamayan parçaları (districtMap.ts).
  unresolvedDistricts?: (plate: number, value: string) => readonly string[];
  // Kaynak adı → sınıf (kaynak kütüğü).
  sourceClasses?: ReadonlyMap<string, { readonly class: number }>;
  // Bugün (YYYY-AA-GG); saf kalmak için dışarıdan gelir.
  today?: string;
}

// Türkiye'yi kapsayan kutu (derece).
const LAT_MIN = 35.5;
const LAT_MAX = 42.5;
const LON_MIN = 25.5;
const LON_MAX = 45.0;

const MAX_LINKS = 2;
const MAX_LINK_LABEL_LENGTH = 40;
const MAX_INGREDIENTS = 6;
const MAX_INGREDIENT_LENGTH = 30;
const MAX_HOLDER_LENGTH = 120;
const MAX_AREA_LENGTH = 140;
const MAX_BUY_SOURCES = 3;
const MAX_BUY_SOURCE_NAME_LENGTH = 60;
const MAX_BUY_SOURCE_NOTE_LENGTH = 90;
const MIN_FOUNDED = 1000;
// Yaklaşık konumun en kötü sapması (metre) ve koordinatının ondalık hanesi.
const MAX_APPROX_RADIUS = 500;
const APPROX_DECIMALS = 5;
// Yaklaşık nokta sokak çizgisinden hesaplanır; kaynağı kayıtta yazar.
const APPROX_SOURCE = 'OpenStreetMap';

// Genel "en az iki kaynak" kuralının dışındaki yollar: ilk üçü tek kaynakla girer, "yazili"nin kendi sayımı checkBasis'tedir.
const OWN_SOURCE_RULE_BASES: readonly unknown[] = ['secki', 'kanal', 'tek-yayin', 'yazili'] satisfies VenueBasis[];
const VIDEO_SOURCE_PREFIX = 'YouTube: ';
// Yazılı kaynak sayılmayan açık veri kaynakları.
const OPEN_DATA_SOURCES: readonly string[] = ['OpenStreetMap', 'Wikidata', 'Vikipedi'];
const MIN_WRITTEN_SOURCES = 2;
// Tek yayına dayanan mekânın notu bu cümleyle biter.
const CHECK_FIRST_NOTE = 'Gitmeden bakılmalı.';

// Aynı dosyada bundan yakın iki kayıt uyarı verir (metre).
const NEAR_METRES = 50;
// Bir bölümde "mutlaka" etiketinin en yüksek oranı.
const MAX_MUST_RATIO = 1 / 4;

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
export const WIKIDATA_PATTERN = /^Q[1-9]\d*$/;
const OSM_PATTERN = /^(node|way|relation)\/\d+$/;
const HTTPS_PATTERN = /^https:\/\/[^\s/]\S*$/;

// Üslup kuralı: metinde kullanılmayan abartı sözcükleri. Sözcük başında aranır; ek almış hâli de yakalanır.
const STYLE_WORDS = ['eşsiz', 'büyüleyici', 'kaçırılmamalı', 'muhteşem', 'mutlaka görülmeli'].map((word) => ({
  word,
  pattern: new RegExp(`(?<!\\p{L})${word}`, 'u'),
}));
const RECORD_TEXT_FIELDS = ['hook', 'why', 'description', 'origin', 'whenEaten', 'howEaten', 'variants', 'howToFind'];
const FILE_TEXT_FIELDS = ['tagline', 'intro', 'whenToGo'];

// Şemadaki alan adları; başka ad hatadır. Türlerle eşleşir: types.ts'e eklenen ya da oradan silinen alan burada
// derleme hatası verir.
type Fields<T> = Record<keyof T, true>;
type SectionRecords = { places: AtlasPlace; foods: AtlasFood; venues: AtlasVenue; buys: AtlasBuy };
type SectionName = keyof SectionRecords;

const FILE_FIELDS: Fields<AtlasFile> = {
  schemaVersion: true,
  province: true,
  updatedOn: true,
  contentLevel: true,
  tagline: true,
  intro: true,
  whenToGo: true,
  bestMonths: true,
  badges: true,
  places: true,
  foods: true,
  venues: true,
  buys: true,
};
// Dört bölümün ortak alanları.
const COMMON_FIELDS: Record<keyof AtlasPlace & keyof AtlasFood & keyof AtlasVenue & keyof AtlasBuy, true> = {
  id: true,
  name: true,
  sources: true,
  verifiedOn: true,
  hook: true,
  priority: true,
  status: true,
  ids: true,
  badges: true,
  links: true,
};
const RECORD_FIELDS: { [S in SectionName]: Fields<SectionRecords[S]> } = {
  places: {
    ...COMMON_FIELDS,
    district: true,
    kind: true,
    lat: true,
    lon: true,
    why: true,
    bestMonths: true,
    duration: true,
    fee: true,
    museumCard: true,
    kids: true,
    access: true,
  },
  foods: {
    ...COMMON_FIELDS,
    category: true,
    registered: true,
    registrationType: true,
    description: true,
    ingredients: true,
    origin: true,
    whenEaten: true,
    howEaten: true,
    variants: true,
    months: true,
    registration: true,
    whereToBuy: true,
    howToFind: true,
  },
  venues: {
    ...COMMON_FIELDS,
    district: true,
    address: true,
    lat: true,
    lon: true,
    approx: true,
    foods: true,
    why: true,
    founded: true,
    role: true,
    kind: true,
    basis: true,
  },
  buys: { ...COMMON_FIELDS, kind: true, description: true, registration: true, whereToBuy: true },
};
const IDS_FIELDS: Fields<RecordIds> = { wikidata: true, osm: true };
const APPROX_FIELDS: Fields<ApproxPosition> = { lat: true, lon: true, radius: true };
const LINK_FIELDS: Fields<RecordLink> = { label: true, url: true };
const REGISTRATION_FIELDS: Fields<Registration> = { no: true, date: true, holder: true, area: true, group: true };
const BUY_SOURCE_FIELDS: Fields<BuySource> = { name: true, kind: true, district: true, note: true };

type Rec = Record<string, unknown>;
type Report = (field: string, message: string) => void;

function isRecord(value: unknown): value is Rec {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Yazılışı YYYY-AA-GG olan geçerli bir takvim günü mü?
function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

// Türkçe kurala göre küçük harf: "ISPARTA" ve "ısparta" aynı sayılır.
function lowerTr(value: string): string {
  return value.normalize('NFC').trim().toLocaleLowerCase('tr-TR');
}

// Bir nesnenin alan denetimleri. "opt" ile başlayanlar isteğe bağlı alan içindir: alan yoksa sessiz kalır,
// null değeri hata sayar.
function fieldChecks(rec: Rec, err: Report) {
  // Şemada olmayan alan adları.
  const onlyFields = (allowed: Record<string, true>) => {
    for (const field of Object.keys(rec)) {
      if (!Object.hasOwn(allowed, field)) err(field, 'tanınmayan alan');
    }
  };

  // Zorunlu metin.
  const text = (field: string, max = MAX_TEXT_LENGTH, allowEmpty = false) => {
    const value = rec[field];
    if (typeof value !== 'string') {
      err(field, 'metin olmalı');
      return;
    }
    if (!allowEmpty && value.trim() === '') {
      err(field, 'boş olmamalı');
    }
    if (value.length > max) {
      err(field, `en fazla ${max} karakter olmalı (${value.length})`);
    }
  };

  const oneOf = (field: string, allowed: readonly string[]) => {
    const value = rec[field];
    if (typeof value !== 'string' || !allowed.includes(value)) {
      err(field, `şunlardan biri olmalı: ${allowed.join(', ')}`);
    }
  };

  const date = (field: string) => {
    if (!isIsoDate(rec[field])) {
      err(field, 'YYYY-AA-GG biçiminde geçerli bir tarih olmalı');
    }
  };

  // Alan yazılmış ve null değilse true.
  const has = (field: string): boolean => {
    if (rec[field] === null) {
      err(field, 'null olmamalı; bilinmeyen alan dosyaya yazılmaz');
    }
    return rec[field] !== undefined && rec[field] !== null;
  };

  const optText = (field: string, max: number) => {
    if (has(field)) text(field, max);
  };

  const optOneOf = (field: string, allowed: readonly string[]) => {
    if (has(field)) oneOf(field, allowed);
  };

  // Alan yoksa ya da dizi değilse boş dizi döner; böylece çağıran ayrıca denetlemez.
  const optArray = (field: string, max = Infinity): unknown[] => {
    if (!has(field)) return [];
    const value = rec[field];
    if (!Array.isArray(value)) {
      err(field, 'dizi olmalı');
      return [];
    }
    if (value.length === 0) {
      err(field, 'boş dizi olmamalı; bilinmeyen alan dosyaya yazılmaz');
    } else if (value.length > max) {
      err(field, `en fazla ${max} öğe olmalı (${value.length})`);
    }
    return value;
  };

  // Nesne dizisi: her öğe için alan denetimleri döner.
  const optObjects = (field: string, max: number) =>
    optArray(field, max).flatMap((item, i) => {
      const at = `${field}[${i}]`;
      if (!isRecord(item)) {
        err(at, 'nesne olmalı');
        return [];
      }
      return [nested(at, item)];
    });

  const optObject = (field: string) => {
    if (!has(field)) return null;
    const value = rec[field];
    if (!isRecord(value)) {
      err(field, 'nesne olmalı');
      return null;
    }
    return nested(field, value);
  };

  // Kapalı listeden, yinelenmeyen değerler.
  const optBadges = (field: string, allowed: readonly string[]) => {
    const values = optArray(field);
    values.forEach((value, i) => {
      if (typeof value !== 'string' || !allowed.includes(value)) {
        err(`${field}[${i}]`, `şunlardan biri olmalı: ${allowed.join(', ')}`);
      } else if (values.indexOf(value) !== i) {
        err(`${field}[${i}]`, `"${value}" yineleniyor`);
      }
    });
  };

  const optMonths = (field: string) => {
    const months = optArray(field);
    const valid = months.every(
      (month, i) =>
        Number.isInteger(month) &&
        (month as number) >= 1 &&
        (month as number) <= 12 &&
        (i === 0 || (month as number) > (months[i - 1] as number)),
    );
    if (!valid) {
      err(field, '1 ile 12 arasında, artan ve yinelenmeyen ay numaraları olmalı');
    }
  };

  // Tescil künyesi: yazıldıysa numara ve tarih zorunludur.
  const optRegistration = () => {
    const registration = optObject('registration');
    if (!registration) return;
    registration.onlyFields(REGISTRATION_FIELDS);
    const { no } = registration.rec;
    if (!Number.isInteger(no) || (no as number) < 1) {
      registration.err('no', 'pozitif tam sayı olmalı');
    }
    registration.date('date');
    registration.optText('holder', MAX_HOLDER_LENGTH);
    registration.optText('area', MAX_AREA_LENGTH);
    registration.optOneOf('group', PRODUCT_GROUPS);
  };

  const optWhereToBuy = () => {
    for (const source of optObjects('whereToBuy', MAX_BUY_SOURCES)) {
      source.onlyFields(BUY_SOURCE_FIELDS);
      source.text('name', MAX_BUY_SOURCE_NAME_LENGTH);
      source.oneOf('kind', BUY_SOURCE_KINDS);
      source.optText('district', MAX_TEXT_LENGTH);
      source.optText('note', MAX_BUY_SOURCE_NOTE_LENGTH);
    }
  };

  return {
    rec,
    err,
    onlyFields,
    text,
    oneOf,
    date,
    has,
    optText,
    optOneOf,
    optArray,
    optObjects,
    optObject,
    optBadges,
    optMonths,
    optRegistration,
    optWhereToBuy,
  };

  function nested(prefix: string, value: Rec): FieldChecks {
    return fieldChecks(value, (field, message) => err(`${prefix}.${field}`, message));
  }
}

interface FieldChecks {
  rec: Rec;
  err: Report;
  onlyFields: (allowed: Record<string, true>) => void;
  text: (field: string, max?: number, allowEmpty?: boolean) => void;
  oneOf: (field: string, allowed: readonly string[]) => void;
  date: (field: string) => void;
  has: (field: string) => boolean;
  optText: (field: string, max: number) => void;
  optOneOf: (field: string, allowed: readonly string[]) => void;
}

// Metin alanlarındaki abartı sözcüklerini uyarır.
function checkStyle(rec: Rec, fields: readonly string[], warn: Report) {
  for (const field of fields) {
    const value = rec[field];
    if (typeof value !== 'string') continue;
    const text = lowerTr(value);
    for (const { word, pattern } of STYLE_WORDS) {
      if (pattern.test(text)) warn(field, `abartı sözcüğü: "${word}"`);
    }
  }
}

// Mekânın yolunun istediği kaynak ve not. Videonun ve yayının tarihini doğrulayıcı göremez.
function checkBasis({ basis, sources, why }: Rec, err: Report) {
  const names: unknown[] = Array.isArray(sources) ? sources : [];
  if (basis === 'secki' && !names.some((name) => (VENUE_SELECTION_SOURCES as readonly unknown[]).includes(name))) {
    err('sources', `basis "secki" iken en az bir seçki kaynağı olmalı: ${VENUE_SELECTION_SOURCES.join(', ')}`);
  }
  if (basis === 'kanal' && !names.some((name) => typeof name === 'string' && name.startsWith(VIDEO_SOURCE_PREFIX))) {
    err('sources', `basis "kanal" iken en az bir kaynak "${VIDEO_SOURCE_PREFIX}" ile başlamalı`);
  }
  if (basis === 'yazili') {
    const written = names.filter(
      (name) => typeof name === 'string' && !OPEN_DATA_SOURCES.includes(name) && !name.startsWith(VIDEO_SOURCE_PREFIX),
    );
    if (written.length < MIN_WRITTEN_SOURCES) {
      err(
        'sources',
        `basis "yazili" iken en az iki yazılı kaynak olmalı (${OPEN_DATA_SOURCES.join(', ')} ve "${VIDEO_SOURCE_PREFIX}" ile başlayanlar sayılmaz)`,
      );
    }
  }
  if (basis === 'tek-yayin' && !(typeof why === 'string' && why.endsWith(CHECK_FIRST_NOTE))) {
    err('why', `basis "tek-yayin" iken "${CHECK_FIRST_NOTE}" ile bitmeli`);
  }
}

// Mekânın yaklaşık konumu; rec ve err kaydın, approx iç nesnenindir. Nokta 50 metre denetimine girmez: aynı sokaktaki
// mekânlar aynı noktayı alır.
function checkApprox(rec: Rec, err: Report, approx: FieldChecks, plate: number | null, contains: ValidateOptions['contains']) {
  if (typeof rec.lat === 'number' || typeof rec.lon === 'number') err('approx', 'kesin koordinat varken yaklaşık konum durmaz');
  approx.onlyFields(APPROX_FIELDS);

  // Dönüş: il sınırı sınamasına girebilecek sayı; değilse null.
  const coordinate = (field: 'lat' | 'lon', min: number, max: number): number | null => {
    const value = approx.rec[field];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      approx.err(field, 'sayı olmalı');
      return null;
    }
    const scale = 10 ** APPROX_DECIMALS;
    if (Math.round(value * scale) / scale !== value) {
      approx.err(field, `en çok ${APPROX_DECIMALS} ondalık hane olmalı`);
    }
    if (value < min || value > max) {
      approx.err(field, `${value} Türkiye sınırları dışında (${min}..${max})`);
      return null;
    }
    return value;
  };
  const lat = coordinate('lat', LAT_MIN, LAT_MAX);
  const lon = coordinate('lon', LON_MIN, LON_MAX);
  if (lat !== null && lon !== null && plate !== null && contains && !contains(plate, lat, lon)) {
    approx.err('lat', `koordinat (${lat}, ${lon}) ${plate} plakalı ilin sınırı dışında`);
  }

  const { radius } = approx.rec;
  if (!Number.isInteger(radius) || (radius as number) < 1 || (radius as number) > MAX_APPROX_RADIUS) {
    approx.err('radius', `1 ile ${MAX_APPROX_RADIUS} arasında tam sayı olmalı`);
  }

  if (!(Array.isArray(rec.sources) && rec.sources.includes(APPROX_SOURCE))) {
    err('sources', `approx varken "${APPROX_SOURCE}" kaynağı olmalı`);
  }
}

export function validateAtlas(
  data: unknown,
  knownPlates: readonly number[],
  options: ValidateOptions = {},
): AtlasValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const counts = { places: 0, foods: 0, venues: 0, venuesWithoutCoords: 0 };

  if (!isRecord(data)) {
    errors.push('Dosya: kök değer bir nesne olmalı');
    return { errors, warnings, counts };
  }
  const root: Rec = data;
  const fileErr: Report = (field, message) => errors.push(`Dosya.${field}: ${message}`);
  const fileWarn: Report = (field, message) => warnings.push(`Dosya.${field}: ${message}`);
  const file = fieldChecks(root, fileErr);
  file.onlyFields(FILE_FIELDS);

  if (root.schemaVersion !== ATLAS_SCHEMA_VERSION) {
    fileErr('schemaVersion', `${ATLAS_SCHEMA_VERSION} olmalı`);
  }

  const province = root.province;
  const plate = Number.isInteger(province) && knownPlates.includes(province as number) ? (province as number) : null;
  if (!Number.isInteger(province)) {
    fileErr('province', 'tam sayı (plaka) olmalı');
  } else if (plate === null) {
    fileErr('province', `${String(province)} plakası il listesinde yok`);
  }

  file.date('updatedOn');
  const updatedOn = isIsoDate(root.updatedOn) ? root.updatedOn : null;
  if (options.today !== undefined && updatedOn !== null && updatedOn > options.today) {
    fileErr('updatedOn', `bugünden (${options.today}) sonra olamaz`);
  }

  if (root.contentLevel !== 1 && root.contentLevel !== 2) {
    fileErr('contentLevel', '1 ya da 2 olmalı');
  }
  // İkinci içerik turu biten ilde sıkı kurallar hata sayılır.
  const strict = root.contentLevel === 2;

  file.optText('tagline', MAX_HOOK_LENGTH);
  file.optText('intro', MAX_INTRO_LENGTH);
  file.optText('whenToGo', MAX_WHEN_TO_GO_LENGTH);
  file.optMonths('bestMonths');
  file.optBadges('badges', PROVINCE_BADGES);
  checkStyle(root, FILE_TEXT_FIELDS, fileWarn);

  // Kimlikler bütün bölümler arasında birlikte benzersiz olmalı.
  const seenIds = new Set<string>();
  // Bölüm → küçük harfli ad → adı ilk taşıyan kaydın kimliği.
  const seenNames = new Map<string, Map<string, string>>();
  // 50 metre denetimi için koordinatı geçerli kayıtlar.
  const located: { id: string; lat: number; lon: number }[] = [];

  // Boş ya da metin olmayan değeri alan denetimi zaten bildirir.
  function checkDistrict(value: unknown, field: string, err: Report) {
    if (!options.unresolvedDistricts || plate === null || typeof value !== 'string' || value.trim() === '') return;
    for (const part of options.unresolvedDistricts(plate, value)) {
      err(field, part === '' ? `"${value}" içinde boş ilçe adı var` : `"${part}" ilin ilçeleri arasında yok`);
    }
  }

  // Tek bir kaydın ortak alanlarını denetler; dönen fonksiyonlar bölümün kendi alanlarında kullanılır.
  function checkRecord(section: SectionName, index: number, item: unknown) {
    if (!isRecord(item)) {
      errors.push(`${section}[${index}]: kayıt bir nesne olmalı`);
      return null;
    }
    const rec = item;
    const id = typeof rec.id === 'string' ? rec.id : '';
    const where = `${section}[${index}]${id === '' ? '' : ` (${id})`}`;
    const err: Report = (field, message) => errors.push(`${where}.${field}: ${message}`);
    const warn: Report = (field, message) => warnings.push(`${where}.${field}: ${message}`);
    const checks = fieldChecks(rec, err);
    checks.onlyFields(RECORD_FIELDS[section]);

    // Kimlik
    if (id === '') {
      err('id', 'boş olmayan bir metin olmalı');
    } else {
      if (!ID_PATTERN.test(id)) {
        err('id', 'yalnızca küçük ASCII harf, rakam ve tire içermeli');
      }
      if (plate !== null && !id.startsWith(`${plate}-`)) {
        err('id', `"${plate}-" ile başlamalı`);
      }
      if (seenIds.has(id)) {
        err('id', 'kimlik dosyada birden fazla kez geçiyor');
      }
      seenIds.add(id);
    }

    // Koordinat: ikisi sayı ya da ikisi null. Dönüş: koordinat var mı (geçerli ya da değil).
    const coords = (required: boolean): 'present' | 'absent' | 'invalid' => {
      const { lat, lon } = rec;
      if (lat === null && lon === null) {
        if (required) err('lat', 'koordinat zorunlu; lat ve lon sayı olmalı');
        return 'absent';
      }
      const latNum = typeof lat === 'number' && Number.isFinite(lat);
      const lonNum = typeof lon === 'number' && Number.isFinite(lon);
      if (!latNum || !lonNum) {
        err('lat', 'lat ve lon ikisi birlikte sayı ya da ikisi birlikte null olmalı');
        return 'invalid';
      }
      const latOk = lat >= LAT_MIN && lat <= LAT_MAX;
      const lonOk = lon >= LON_MIN && lon <= LON_MAX;
      if (!latOk) {
        err('lat', `${lat} Türkiye sınırları dışında (${LAT_MIN}..${LAT_MAX})`);
      }
      if (!lonOk) {
        err('lon', `${lon} Türkiye sınırları dışında (${LON_MIN}..${LON_MAX})`);
      }
      if (latOk && lonOk) {
        if (plate !== null && options.contains && !options.contains(plate, lat, lon)) {
          err('lat', `koordinat (${lat}, ${lon}) ${plate} plakalı ilin sınırı dışında`);
        }
        for (const other of located) {
          const metres = distanceKm(other, { lat, lon }) * 1000;
          if (metres < NEAR_METRES) {
            warn('lat', `${other.id} kaydına ${NEAR_METRES} metreden yakın (${Math.round(metres)} m)`);
          }
        }
        located.push({ id: id === '' ? where : id, lat, lon });
      }
      return 'present';
    };

    // Ad: aynı bölümde bir kez geçer.
    checks.text('name');
    const name = typeof rec.name === 'string' ? lowerTr(rec.name) : '';
    if (name !== '') {
      const names = seenNames.get(section) ?? new Map<string, string>();
      seenNames.set(section, names);
      const first = names.get(name);
      if (first === undefined) {
        names.set(name, id);
      } else {
        err('name', `aynı ad bu bölümde birden fazla kez geçiyor (${first})`);
      }
    }

    const sources = rec.sources;
    if (!Array.isArray(sources)) {
      err('sources', 'kaynak adlarının dizisi olmalı');
    } else if (sources.length === 0) {
      err('sources', 'en az bir kaynak olmalı');
    } else {
      sources.forEach((source: unknown, i) => {
        if (typeof source !== 'string' || source.trim() === '') {
          err(`sources[${i}]`, 'boş olmayan bir kaynak adı olmalı');
          return;
        }
        if (source.length > MAX_TEXT_LENGTH) {
          err(`sources[${i}]`, `en fazla ${MAX_TEXT_LENGTH} karakter olmalı (${source.length})`);
        }
        if (options.sourceNames && !options.sourceNames.has(source)) {
          err(`sources[${i}]`, `"${source}" kaynak kütüğünde yok`);
        }
        if (sources.indexOf(source) !== i) {
          err(`sources[${i}]`, `"${source}" yineleniyor`);
        }
      });
      // Yer kaydının sınıf 1 ya da 2 kaynağı olmalı; düzeyi "en az iki kaynak" kuralıyla aynı.
      const classes = options.sourceClasses;
      if (section === 'places' && classes && !sources.some((source) => [1, 2].includes(classes.get(source)?.class ?? 0))) {
        (strict ? err : warn)('sources', 'en az bir kaynak sınıf 1 ya da 2 olmalı');
      }
      const hasOwnRule = section === 'venues' && OWN_SOURCE_RULE_BASES.includes(rec.basis);
      if (sources.length === 1 && !hasOwnRule) {
        if (strict) {
          err('sources', 'en az iki kaynak olmalı (düzey 2)');
        } else {
          warn('sources', 'yalnızca bir kaynak var');
        }
      }
    }

    checks.date('verifiedOn');

    // Dosya son güncellendiği günden sonraki bir okumayı ya da tescili taşıyamaz.
    const notAfterUpdate = (value: unknown, field: string) => {
      if (updatedOn !== null && isIsoDate(value) && value > updatedOn) {
        err(field, `updatedOn tarihinden (${updatedOn}) sonra olamaz`);
      }
    };
    notAfterUpdate(rec.verifiedOn, 'verifiedOn');
    if ((section === 'foods' || section === 'buys') && isRecord(rec.registration)) {
      notAfterUpdate(rec.registration.date, 'registration.date');
    }

    // İlçe adları ilin çizimleriyle eşlenmeli.
    const district = () => checkDistrict(rec.district, 'district', err);
    const buyDistricts = () => {
      const list: unknown[] = Array.isArray(rec.whereToBuy) ? rec.whereToBuy : [];
      list.forEach((source, i) => {
        if (isRecord(source)) checkDistrict(source.district, `whereToBuy[${i}].district`, err);
      });
    };

    // Ortak isteğe bağlı alanlar
    checks.optText('hook', MAX_HOOK_LENGTH);
    if (typeof rec.hook === 'string' && name !== '' && lowerTr(rec.hook).includes(name)) {
      warn('hook', 'kaydın adını içeriyor');
    } else if (rec.hook === undefined && strict) {
      warn('hook', 'kanca yok');
    }
    checks.optOneOf('priority', PRIORITIES);
    checks.optOneOf('status', STATUSES);
    checks.optBadges('badges', RECORD_BADGES);

    const ids = checks.optObject('ids');
    if (ids) {
      ids.onlyFields(IDS_FIELDS);
      const { wikidata, osm } = ids.rec;
      if (wikidata === undefined && osm === undefined) {
        err('ids', 'en az bir kimlik (wikidata ya da osm) içermeli');
      }
      if (ids.has('wikidata') && !(typeof wikidata === 'string' && WIKIDATA_PATTERN.test(wikidata))) {
        ids.err('wikidata', '"Q924948" biçiminde olmalı');
      }
      if (ids.has('osm') && !(typeof osm === 'string' && OSM_PATTERN.test(osm))) {
        ids.err('osm', '"node/1", "way/1" ya da "relation/1" biçiminde olmalı');
      }
    }

    for (const link of checks.optObjects('links', MAX_LINKS)) {
      link.onlyFields(LINK_FIELDS);
      link.text('label', MAX_LINK_LABEL_LENGTH);
      const { url } = link.rec;
      if (typeof url !== 'string' || !HTTPS_PATTERN.test(url)) {
        link.err('url', 'https:// ile başlayan bir adres olmalı');
      }
    }

    checkStyle(rec, RECORD_TEXT_FIELDS, warn);

    // Raf ömrü telefonun değil, dosyanın güncelleme tarihine göre denetlenir.
    const shelfLife = (type: 'yer' | 'lezzet' | 'mekan' | 'alinir') => {
      const { kind, fee, verifiedOn } = rec;
      const months = shelfLifeMonths(type, { kind: typeof kind === 'string' ? kind : undefined, fee: fee as Fee });
      if (updatedOn !== null && isIsoDate(verifiedOn) && isStale(verifiedOn, months, updatedOn)) {
        warn('verifiedOn', `raf ömrü doldu (${months} ay); yeniden doğrulanmalı`);
      }
    };

    // "diger" türü: düzey 2'de hata, düzey 1'de uyarı.
    const noOther = (field: string) => {
      if (rec[field] !== 'diger') return;
      if (strict) {
        err(field, '"diger" türü kullanılamaz (düzey 2)');
      } else {
        warn(field, '"diger" türünde');
      }
    };

    return { ...checks, warn, coords, shelfLife, noOther, district, buyDistricts };
  }

  function checkSection(section: string): unknown[] {
    const value = root[section];
    if (!Array.isArray(value)) {
      fileErr(section, 'dizi olmalı');
      return [];
    }
    return value;
  }

  const places = checkSection('places');
  const foods = checkSection('foods');
  const venues = checkSection('venues');
  // Ne alınır bölümü isteğe bağlıdır.
  const buys = file.optArray('buys');
  counts.places = places.length;
  counts.foods = foods.length;
  counts.venues = venues.length;

  places.forEach((item, index) => {
    const c = checkRecord('places', index, item);
    if (!c) return;
    c.text('district');
    c.district();
    c.oneOf('kind', PLACE_KINDS);
    c.noOther('kind');
    c.coords(true);
    c.text('why');
    c.optMonths('bestMonths');
    c.optOneOf('duration', DURATIONS);
    c.optOneOf('fee', FEES);
    if (c.has('museumCard')) {
      if (typeof c.rec.museumCard !== 'boolean') {
        c.err('museumCard', 'true ya da false olmalı');
      }
      if (c.rec.fee !== 'ucretli') {
        c.err('museumCard', 'yalnızca fee "ucretli" iken yazılır');
      }
    }
    c.optOneOf('kids', KIDS);
    c.optOneOf('access', ACCESS);
    c.shelfLife('yer');
  });

  // Lezzete ulaşım kuralı (düzey 2) yalnızca bu alanlara bakar; biçimi bozuk mekân dışarıda kalır.
  const venuesForLayer = {
    venues: venues.filter((venue) => isRecord(venue) && Array.isArray(venue.foods)),
  } as unknown as AtlasFile;

  const foodIds = new Set<string>();
  foods.forEach((item, index) => {
    const c = checkRecord('foods', index, item);
    if (!c) return;
    if (typeof c.rec.id === 'string') foodIds.add(c.rec.id);
    c.oneOf('category', FOOD_CATEGORIES);
    c.noOther('category');
    const { registered, registrationType, registration } = c.rec;
    if (typeof registered !== 'boolean') {
      c.err('registered', 'true ya da false olmalı');
    }
    if (registrationType !== null && !(REGISTRATION_TYPES as readonly unknown[]).includes(registrationType)) {
      c.err('registrationType', `şunlardan biri ya da null olmalı: ${REGISTRATION_TYPES.join(', ')}`);
    } else if (registered === false && registrationType !== null) {
      c.err('registrationType', 'registered false iken null olmalı');
    }
    c.optRegistration();
    if (registered === false && registration !== undefined) {
      c.err('registration', 'registered false iken yazılmaz');
    } else if (strict && registered === true && registration === undefined) {
      c.err('registration', 'tescilli lezzette registration.no ve registration.date zorunlu (düzey 2)');
    }
    c.text('description');
    c.optArray('ingredients', MAX_INGREDIENTS).forEach((ingredient, i) => {
      // Dizi öğesi de öteki metinlerle aynı kuraldan geçer.
      const at = `ingredients[${i}]`;
      fieldChecks({ [at]: ingredient }, c.err).text(at, MAX_INGREDIENT_LENGTH);
    });
    c.optText('origin', MAX_TEXT_LENGTH);
    c.optText('whenEaten', MAX_SHORT_TEXT_LENGTH);
    c.optText('howEaten', MAX_SHORT_TEXT_LENGTH);
    c.optText('variants', MAX_SHORT_TEXT_LENGTH);
    c.optMonths('months');
    c.optWhereToBuy();
    c.buyDistricts();
    c.optText('howToFind', MAX_SHORT_TEXT_LENGTH);
    if (strict && foodLayer(venuesForLayer, c.rec as unknown as AtlasFood) === 'none') {
      c.err('howToFind', 'bağlı mekân, whereToBuy ya da howToFind olmalı (düzey 2)');
    }
    c.shelfLife('lezzet');
  });

  venues.forEach((item, index) => {
    const c = checkRecord('venues', index, item);
    if (!c) return;
    c.text('district');
    c.district();
    c.text('address', MAX_TEXT_LENGTH, true);
    if (c.coords(false) === 'absent') {
      counts.venuesWithoutCoords += 1;
      c.warn('lat', 'mekânın koordinatı yok');
    }
    const approx = c.optObject('approx');
    if (approx) checkApprox(c.rec, c.err, approx, plate, options.contains);
    const venueFoods = c.rec.foods;
    if (!Array.isArray(venueFoods)) {
      c.err('foods', 'lezzet kimliklerinin dizisi olmalı');
    } else if (venueFoods.length === 0) {
      if (c.rec.kind === undefined) c.err('kind', 'lezzet bağı yoksa tür (`kind`) yazılmalı');
    } else {
      venueFoods.forEach((foodId: unknown, i) => {
        if (typeof foodId !== 'string' || !foodIds.has(foodId)) {
          c.err(`foods[${i}]`, `"${String(foodId)}" lezzet listesinde yok`);
        }
      });
    }
    c.text('why');
    if (c.has('founded')) {
      const founded = c.rec.founded;
      const maxYear = updatedOn === null ? Infinity : Number(updatedOn.slice(0, 4));
      if (!Number.isInteger(founded) || (founded as number) < MIN_FOUNDED || (founded as number) > maxYear) {
        c.err('founded', `${MIN_FOUNDED} ile ${maxYear} arasında tam sayı olmalı`);
      }
    }
    c.optOneOf('role', VENUE_ROLES);
    c.optOneOf('kind', VENUE_KINDS);
    if (c.rec.kind === 'urun' && c.rec.role !== 'satis') {
      c.err('role', 'kind "urun" iken "satis" olmalı');
    }
    c.optOneOf('basis', VENUE_BASES);
    checkBasis(c.rec, c.err);
    c.shelfLife('mekan');
  });

  buys.forEach((item, index) => {
    const c = checkRecord('buys', index, item);
    if (!c) return;
    c.oneOf('kind', BUY_KINDS);
    c.text('description');
    c.optRegistration();
    c.optWhereToBuy();
    c.buyDistricts();
    c.shelfLife('alinir');
  });

  // "mutlaka" yalnızca yer ve lezzette kullanılır; bölümün en çok dörtte biri.
  for (const [section, records] of Object.entries({ places, foods })) {
    const must = records.filter((record) => isRecord(record) && record.priority === 'mutlaka').length;
    if (must > records.length * MAX_MUST_RATIO) {
      fileWarn(section, `"mutlaka" etiketi bölümün dörtte birini aşıyor (${must}/${records.length})`);
    }
  }

  return { errors, warnings, counts };
}
