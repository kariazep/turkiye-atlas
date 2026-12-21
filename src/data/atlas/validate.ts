// Atlas içerik dosyasının doğrulayıcısı. Saf fonksiyondur: bağımlılık ve dosya erişimi yoktur;
// hem testler hem de scripts/validate-atlas.ts aynı kodu kullanır.
import {
  ATLAS_SCHEMA_VERSION,
  FOOD_CATEGORIES,
  MAX_TEXT_LENGTH,
  PLACE_KINDS,
  REGISTRATION_TYPES,
  type AtlasValidationResult,
} from './types.ts';

// Türkiye'yi kapsayan kutu (derece).
const LAT_MIN = 35.5;
const LAT_MAX = 42.5;
const LON_MIN = 25.5;
const LON_MAX = 45.0;

// Doğrulama tarihi, güncelleme tarihinden bu kadar gün eskiyse uyarı verilir.
const STALE_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

type Rec = Record<string, unknown>;

function isRecord(value: unknown): value is Rec {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Geçerli bir takvim günü ise UTC zaman damgasını, değilse null döndürür.
function parseIsoDate(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const time = Date.UTC(year, month - 1, day);
  const date = new Date(time);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return time;
}

export function validateAtlas(data: unknown, knownPlates: readonly number[]): AtlasValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const counts = { places: 0, foods: 0, venues: 0, venuesWithoutCoords: 0 };

  if (!isRecord(data)) {
    errors.push('Dosya: kök değer bir nesne olmalı');
    return { errors, warnings, counts };
  }
  const root: Rec = data;

  if (data.schemaVersion !== ATLAS_SCHEMA_VERSION) {
    errors.push(`Dosya.schemaVersion: ${ATLAS_SCHEMA_VERSION} olmalı`);
  }

  const province = data.province;
  const provinceOk = Number.isInteger(province) && knownPlates.includes(province as number);
  if (!Number.isInteger(province)) {
    errors.push('Dosya.province: tam sayı (plaka) olmalı');
  } else if (!provinceOk) {
    errors.push(`Dosya.province: ${String(province)} plakası il listesinde yok`);
  }
  const idPrefix = provinceOk ? `${String(province)}-` : null;

  const updatedOn = parseIsoDate(data.updatedOn);
  if (updatedOn === null) {
    errors.push('Dosya.updatedOn: YYYY-AA-GG biçiminde geçerli bir tarih olmalı');
  }

  // Kimlikler yer, lezzet ve mekânlar arasında birlikte benzersiz olmalı.
  const seenIds = new Set<string>();

  // Tek bir kaydın ortak alanlarını denetler; dönen fonksiyonlar alan denetimlerinde kullanılır.
  function checkRecord(section: string, index: number, item: unknown) {
    const where = (rec: Rec | null, field: string) => {
      const id = rec && typeof rec.id === 'string' && rec.id !== '' ? ` (${rec.id})` : '';
      return `${section}[${index}]${id}.${field}`;
    };
    if (!isRecord(item)) {
      errors.push(`${section}[${index}]: kayıt bir nesne olmalı`);
      return null;
    }
    const rec = item;

    const err = (field: string, message: string) => errors.push(`${where(rec, field)}: ${message}`);
    const warn = (field: string, message: string) => warnings.push(`${where(rec, field)}: ${message}`);

    // Kimlik
    if (typeof rec.id !== 'string' || rec.id === '') {
      err('id', 'boş olmayan bir metin olmalı');
    } else {
      if (!ID_PATTERN.test(rec.id)) {
        err('id', 'yalnızca küçük ASCII harf, rakam ve tire içermeli');
      }
      if (idPrefix !== null && !rec.id.startsWith(idPrefix)) {
        err('id', `"${idPrefix}" ile başlamalı`);
      }
      if (seenIds.has(rec.id)) {
        err('id', 'kimlik dosyada birden fazla kez geçiyor');
      }
      seenIds.add(rec.id);
    }

    // Zorunlu, boş olmayan metin; en fazla MAX_TEXT_LENGTH karakter.
    const text = (field: string, allowEmpty = false) => {
      const value = rec[field];
      if (typeof value !== 'string') {
        err(field, 'metin olmalı');
        return;
      }
      if (!allowEmpty && value.trim() === '') {
        err(field, 'boş olmamalı');
      }
      if (value.length > MAX_TEXT_LENGTH) {
        err(field, `en fazla ${MAX_TEXT_LENGTH} karakter olmalı (${value.length})`);
      }
    };

    const oneOf = (field: string, allowed: readonly string[]) => {
      const value = rec[field];
      if (typeof value !== 'string' || !allowed.includes(value)) {
        err(field, `şunlardan biri olmalı: ${allowed.join(', ')}`);
      }
    };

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
      if (lat < LAT_MIN || lat > LAT_MAX) {
        err('lat', `${lat} Türkiye sınırları dışında (${LAT_MIN}..${LAT_MAX})`);
      }
      if (lon < LON_MIN || lon > LON_MAX) {
        err('lon', `${lon} Türkiye sınırları dışında (${LON_MIN}..${LON_MAX})`);
      }
      return 'present';
    };

    // Ortak alanlar
    text('name');

    const sources = rec.sources;
    if (!Array.isArray(sources)) {
      err('sources', 'kaynak adlarının dizisi olmalı');
    } else if (sources.length === 0) {
      err('sources', 'en az bir kaynak olmalı');
    } else {
      sources.forEach((source: unknown, i) => {
        if (typeof source !== 'string' || source.trim() === '') {
          err(`sources[${i}]`, 'boş olmayan bir kaynak adı olmalı');
        } else if (source.length > MAX_TEXT_LENGTH) {
          err(`sources[${i}]`, `en fazla ${MAX_TEXT_LENGTH} karakter olmalı (${source.length})`);
        }
      });
      if (sources.length === 1) {
        warn('sources', 'yalnızca bir kaynak var');
      }
    }

    const verifiedOn = parseIsoDate(rec.verifiedOn);
    if (verifiedOn === null) {
      err('verifiedOn', 'YYYY-AA-GG biçiminde geçerli bir tarih olmalı');
    } else if (updatedOn !== null && updatedOn - verifiedOn > STALE_DAYS * DAY_MS) {
      warn('verifiedOn', `güncelleme tarihinden ${STALE_DAYS} günden daha eski`);
    }

    return { rec, err, warn, text, oneOf, coords };
  }

  function checkSection(section: string): unknown[] {
    const value = root[section];
    if (!Array.isArray(value)) {
      errors.push(`Dosya.${section}: dizi olmalı`);
      return [];
    }
    return value;
  }

  const places = checkSection('places');
  const foods = checkSection('foods');
  const venues = checkSection('venues');
  counts.places = places.length;
  counts.foods = foods.length;
  counts.venues = venues.length;

  places.forEach((item, index) => {
    const c = checkRecord('places', index, item);
    if (!c) return;
    c.text('district');
    c.oneOf('kind', PLACE_KINDS);
    c.coords(true);
    c.text('why');
  });

  const foodIds = new Set<string>();
  foods.forEach((item, index) => {
    const c = checkRecord('foods', index, item);
    if (!c) return;
    if (typeof c.rec.id === 'string') foodIds.add(c.rec.id);
    c.oneOf('category', FOOD_CATEGORIES);
    const { registered, registrationType } = c.rec;
    if (typeof registered !== 'boolean') {
      c.err('registered', 'true ya da false olmalı');
    }
    if (registrationType !== null && !(REGISTRATION_TYPES as readonly unknown[]).includes(registrationType)) {
      c.err('registrationType', `şunlardan biri ya da null olmalı: ${REGISTRATION_TYPES.join(', ')}`);
    } else if (registered === false && registrationType !== null) {
      c.err('registrationType', 'registered false iken null olmalı');
    }
    c.text('description');
  });

  venues.forEach((item, index) => {
    const c = checkRecord('venues', index, item);
    if (!c) return;
    c.text('district');
    c.text('address', true);
    if (c.coords(false) === 'absent') {
      counts.venuesWithoutCoords += 1;
      c.warn('lat', 'mekânın koordinatı yok');
    }
    const venueFoods = c.rec.foods;
    if (!Array.isArray(venueFoods)) {
      c.err('foods', 'lezzet kimliklerinin dizisi olmalı');
    } else if (venueFoods.length === 0) {
      c.err('foods', 'en az bir lezzet kimliği olmalı');
    } else {
      venueFoods.forEach((foodId: unknown, i) => {
        if (typeof foodId !== 'string' || !foodIds.has(foodId)) {
          c.err(`foods[${i}]`, `"${String(foodId)}" lezzet listesinde yok`);
        }
      });
    }
    c.text('why');
  });

  return { errors, warnings, counts };
}
