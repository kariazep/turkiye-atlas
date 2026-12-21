// Atlas içerik dosyalarının (src/data/atlas/<plaka>-<ad>.json) şeması, sürüm 1.

export const ATLAS_SCHEMA_VERSION = 1;

// Metin alanlarının en fazla uzunluğu (karakter).
export const MAX_TEXT_LENGTH = 280;

// Gezilecek yer türleri.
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
] as const;

export type PlaceKind = (typeof PLACE_KINDS)[number];

// Lezzet kategorileri.
export const FOOD_CATEGORIES = [
  'yemek',
  'corba',
  'ekmek',
  'tatli',
  'peynir',
  'meyve',
  'icecek',
  'diger',
] as const;

export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

// Coğrafi işaret tescil türleri.
export const REGISTRATION_TYPES = ['menşe', 'mahreç'] as const;

export type RegistrationType = (typeof REGISTRATION_TYPES)[number];

// Kaynak sayısı ayrı alan değildir; sources.length ile bulunur.
interface SourcedRecord {
  id: string;
  name: string;
  sources: string[];
  // ISO tarih: YYYY-AA-GG
  verifiedOn: string;
}

export interface AtlasPlace extends SourcedRecord {
  district: string;
  kind: PlaceKind;
  // Yerlerde koordinat zorunludur.
  lat: number;
  lon: number;
  why: string;
}

export interface AtlasFood extends SourcedRecord {
  category: FoodCategory;
  registered: boolean;
  // registered false iken null olmalıdır.
  registrationType: RegistrationType | null;
  description: string;
}

export interface AtlasVenue extends SourcedRecord {
  district: string;
  address: string;
  // İkisi birlikte sayı ya da ikisi birlikte null.
  lat: number | null;
  lon: number | null;
  // Bu dosyadaki lezzet kimlikleri.
  foods: string[];
  why: string;
}

export interface AtlasFile {
  schemaVersion: typeof ATLAS_SCHEMA_VERSION;
  province: number;
  updatedOn: string;
  places: AtlasPlace[];
  foods: AtlasFood[];
  venues: AtlasVenue[];
}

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
