// Kendi yerin formunun hesabı (saf): alanlar, birbirini etkileyen alanlar, kaydedilecek bilgi ve uyarılar. Konumu
// istemez ve okumaz; alınan noktayı ekran verir.
import type { AtlasSource, PlaceKind } from '../data/atlas/types';
import { provinceAt, provinceContains, turkeyMap } from '../data/turkeyMap';
import { formatCoordinates, parseCoordinates, type CoordinateError } from './coordinates';
import { KM_PER_DEGREE, type Coordinates } from './distance';
import { entryKey, type OwnPlace } from './journal/model';
import type { OwnType, RecordType } from './route';
import { foldTr } from './turkish';

export interface OwnFormValues {
  readonly type: OwnType;
  readonly name: string;
  // Plaka; null: seçilmedi.
  readonly province: number | null;
  // Boş metin: seçilmedi.
  readonly district: string;
  // Mekânda çizilmez ve kaydedilmez.
  readonly kind: PlaceKind;
  readonly note: string;
  // Koordinat alanının metni; telefonun verdiği nokta da buraya yazılır.
  readonly coordinates: string;
  // Telefonun verdiği noktanın doğruluğu (metre); elle yazılan ya da kayıttan gelen koordinatta null.
  readonly accuracy: number | null;
}

export const EMPTY_OWN_FORM: OwnFormValues = Object.freeze({
  type: 'yer',
  name: '',
  province: null,
  district: '',
  kind: 'diger',
  note: '',
  coordinates: '',
  accuracy: null,
});

// Kayıtlı yerin formdaki hâli.
export function ownFormOf(type: OwnType, { name, province, district = '', kind = 'diger', lat, lon, note = '' }: OwnPlace): OwnFormValues {
  const coordinates = lat === undefined || lon === undefined ? '' : formatCoordinates({ lat, lon });
  return { type, name, province, district, kind, note, coordinates, accuracy: null };
}

// Doğruluk tek başına değişiklik sayılmaz: kaydedilmez.
export function sameForm(a: OwnFormValues, b: OwnFormValues): boolean {
  return (['type', 'name', 'province', 'district', 'kind', 'note', 'coordinates'] as const).every((field) => a[field] === b[field]);
}

// Koordinat alanının okunuşu; alan boşsa null.
export type PointReading = { readonly point: Coordinates } | { readonly error: CoordinateError };

export function readPoint({ coordinates }: Pick<OwnFormValues, 'coordinates'>): PointReading | null {
  if (coordinates.trim() === '') {
    return null;
  }
  const result = parseCoordinates(coordinates);
  return result.ok ? { point: result.point } : { error: result.error };
}

export const pointOf = (reading: PointReading | null): Coordinates | null =>
  reading !== null && 'point' in reading ? reading.point : null;

// Değişikliği uygular. İl değişince ilçe boşalır; il boşken yazılan nokta ili haritadan doldurur; elle yazılan
// koordinatın doğruluğu yoktur.
export function changeForm(values: OwnFormValues, patch: Partial<OwnFormValues>): OwnFormValues {
  const next = { ...values, ...(patch.coordinates !== undefined && { accuracy: null }), ...patch };
  const point = next.province === null && patch.coordinates !== undefined ? pointOf(readPoint(next)) : null;
  const province = point ? provinceAt(point.lat, point.lon) : next.province;
  return { ...next, province, district: province === values.province ? next.district : '' };
}

// Kaydedilecek bilgi; zorunlu alan boşsa ya da koordinat okunamıyorsa undefined. Boş alan yazılmaz.
export function ownInfo(values: OwnFormValues): OwnPlace | undefined {
  const { type, name, province, district, kind, note } = values;
  const reading = readPoint(values);
  if (name.trim() === '' || province === null || (reading !== null && 'error' in reading)) {
    return undefined;
  }
  return { name, province, district, note, ...(type === 'yer' && { kind }), ...reading?.point };
}

// İl çizimi kaba olduğu için sınırdan bu kadar taşan nokta ilin içinde sayılır.
export const PROVINCE_TOLERANCE_KM = 3;
const TOLERANCE_UNITS = (PROVINCE_TOLERANCE_KM * turkeyMap.projection.scale) / KM_PER_DEGREE;

// Noktanın haritada göründüğü yer: seçili ille tutuyorsa null, hiçbir ile düşmüyorsa 'none', değilse öteki ilin plakası.
export function pointMismatch(province: number | null, { lat, lon }: Coordinates): number | 'none' | null {
  const found = provinceAt(lat, lon);
  if (found === null) {
    return 'none';
  }
  return province === null || found === province || provinceContains(province, lat, lon, TOLERANCE_UNITS) ? null : found;
}

// Aynı ilde katlanmış adı aynı olan ilk kayıt (atlasın ya da kendi eklediğin). exceptKey: düzenlenen kaydın anahtarı.
export function sameNamedRecord(
  source: AtlasSource,
  { name, province }: Pick<OwnFormValues, 'name' | 'province'>,
  exceptKey: string | null,
): { readonly type: RecordType; readonly id: string; readonly name: string } | undefined {
  const folded = foldTr(name);
  if (province === null || folded === '') {
    return undefined;
  }
  const { places, venues, foods } = source[province];
  const groups = [['yer', places], ['mekan', venues], ['lezzet', foods]] as const;
  for (const [type, records] of groups) {
    const found = records.find((record) => foldTr(record.name) === folded && entryKey(type, record.id) !== exceptKey);
    if (found) {
      return { type, id: found.id, name: found.name };
    }
  }
  return undefined;
}
