// Konum kaynağının arayüzü: denetleyici platformdan bağımsızdır, testler sahte kaynak verir.

// İzin ve konum servisi durumu: off = telefonun konum özelliği kapalı.
export type PermissionCheck = 'granted' | 'prompt' | 'denied' | 'off';

// Konum alınamayınca nedeni.
export type LocationErrorKind = 'denied' | 'off' | 'timeout' | 'unavailable';

// Kaynaktan gelen tek okuma; accuracy metre cinsinden.
export interface Fix {
  lat: number;
  lon: number;
  accuracy: number;
}

export interface LocationSource {
  // Yalnızca izni ve konum servisini yoklar; konum istemez, izin penceresi açmaz.
  check(): Promise<PermissionCheck>;
  // Konumu bir kez alır. Android'de izin yoksa sistem penceresi eklenti tarafından açılır.
  // Hata durumunda LocationSourceError ile reddeder; konum servisi kapalıysa türü off olur (izin reddi önce gelir: denied).
  locate(): Promise<Fix>;
}

export class LocationSourceError extends Error {
  readonly kind: LocationErrorKind;

  constructor(kind: LocationErrorKind) {
    super(`Konum alınamadı: ${kind}`);
    this.name = 'LocationSourceError';
    this.kind = kind;
  }
}

// Bilinmeyen hatalar "alınamadı" sayılır.
export function errorKindOf(error: unknown): LocationErrorKind {
  return error instanceof LocationSourceError ? error.kind : 'unavailable';
}
