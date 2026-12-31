// Kaydın haritadaki konumu. Varsayılan her yerde yalnız kesin koordinattır (lat, lon); adresten hesaplanan yaklaşık
// nokta (approx) yalnız çağıran açıkça isteyince katılır.
import type { ApproxPosition } from './types.ts';

export interface PositionOptions {
  readonly approximate?: boolean;
}

export const WITH_APPROXIMATE: PositionOptions = Object.freeze({ approximate: true });

// id yalnız lezzet içindir: onda konum alanı yoktur, yine de verilebilir. Ortak alanı olmayan nesne (ör. kaydı saran
// { record }) derlenmez.
interface PositionedRecord {
  readonly id?: string;
  readonly lat?: number | null;
  readonly lon?: number | null;
  readonly approx?: ApproxPosition;
}

// Kayıt yalnız yaklaşık konumlu mu? Etiket, iğne ve metin hep buna bakar. Lezzette bu alanlar yoktur.
export function isApproximate({ lat, approx }: PositionedRecord): boolean {
  return lat === null && approx !== undefined;
}

export function recordCoordinates(record: PositionedRecord, { approximate = false }: PositionOptions = {}): { lat: number | null; lon: number | null } {
  const { lat = null, lon = null, approx } = record;
  if (approximate && approx !== undefined && isApproximate(record)) {
    return { lat: approx.lat, lon: approx.lon };
  }
  return { lat, lon };
}
