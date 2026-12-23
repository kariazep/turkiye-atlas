// Türkiye il sınırları haritası: scripts/build-turkey-map.mjs ile Natural Earth verisinden hazırlanır
// (src/data/turkey-map.json). Uygulamaya gömülüdür; internet gerektirmez.
// JSON'un "type" özniteliği ve dosya uzantıları Node betikleri içindir (bkz. provinces.ts).
import rawTurkeyMap from './turkey-map.json' with { type: 'json' };
import {
  createProvinceAt,
  createProvinceContains,
  projectPoint,
  type MapProjection,
  type ProvinceAt,
  type ProvinceContains,
} from './provinceGeometry.ts';
import { PROVINCE_COUNT } from './provinces.ts';

export interface TurkeyMapProvince {
  plate: number;
  // SVG yol metni: yalnızca mutlak M, L ve Z komutları.
  d: string;
  // İl etiketi için iç nokta (viewBox koordinatı).
  lx: number;
  ly: number;
}

export interface TurkeyMap {
  source: string;
  sourceCommit: string;
  viewBox: string;
  width: number;
  height: number;
  projection: MapProjection;
  provinces: readonly TurkeyMapProvince[];
}

// Bir ya da daha çok kapalı halka: "M x y L x y … Z".
const NUMBER = String.raw`\d+(?:\.\d+)?`;
const POINT = `${NUMBER} ${NUMBER}`;
const PATH_PATTERN = new RegExp(`^(?:M${POINT}(?:L${POINT})+Z)+$`);
const VIEW_BOX_PATTERN = new RegExp(`^0 0 (${NUMBER}) (${NUMBER})$`);

export function isValidPathData(d: string): boolean {
  return PATH_PATTERN.test(d);
}

function parseProjection(value: unknown): MapProjection {
  const { minLon, maxLat, scale, lonScale } = (value ?? {}) as Record<string, unknown>;
  const valid = [minLon, maxLat, scale, lonScale].every((item) => typeof item === 'number' && Number.isFinite(item) && item > 0);
  if (!valid) {
    throw new Error('Harita izdüşüm değerleri geçersiz');
  }
  return Object.freeze({ minLon, maxLat, scale, lonScale } as MapProjection);
}

// Ham veriyi doğrular; bozuk bir kayıt varsa harita sessizce yanlış çizilmek yerine hata verir.
export function parseTurkeyMap(data: unknown): TurkeyMap {
  const raw = data as Record<string, unknown> | null;
  if (raw === null || typeof raw !== 'object') {
    throw new Error('Harita verisi bir nesne olmalı');
  }
  if (typeof raw.source !== 'string' || typeof raw.sourceCommit !== 'string') {
    throw new Error('Harita verisinde kaynak bilgisi eksik');
  }
  const viewBox = typeof raw.viewBox === 'string' ? VIEW_BOX_PATTERN.exec(raw.viewBox) : null;
  if (viewBox === null) {
    throw new Error('Harita viewBox değeri geçersiz');
  }
  const width = Number(viewBox[1]);
  const height = Number(viewBox[2]);
  if (!(width > 0 && height > 0)) {
    throw new Error('Harita viewBox boyutu sıfırdan büyük olmalı');
  }
  const projection = parseProjection(raw.projection);
  if (!Array.isArray(raw.provinces)) {
    throw new Error('Harita il listesi bir dizi olmalı');
  }
  const provinces = raw.provinces.map((item: unknown, index): TurkeyMapProvince => {
    const entry = item as Record<string, unknown> | null;
    if (
      entry === null ||
      typeof entry !== 'object' ||
      !Number.isInteger(entry.plate) ||
      typeof entry.d !== 'string' ||
      !isValidPathData(entry.d) ||
      typeof entry.lx !== 'number' ||
      typeof entry.ly !== 'number' ||
      entry.lx < 0 ||
      entry.lx > width ||
      entry.ly < 0 ||
      entry.ly > height
    ) {
      throw new Error(`Geçersiz harita kaydı: sıra ${index}`);
    }
    return { plate: entry.plate as number, d: entry.d, lx: entry.lx, ly: entry.ly };
  });
  if (provinces.length !== PROVINCE_COUNT) {
    throw new Error(`Haritada ${PROVINCE_COUNT} il olmalı, ${provinces.length} bulundu`);
  }
  // Plakalar 1'den 81'e sıralı ve eksiksiz olmalı.
  provinces.forEach((province, index) => {
    if (province.plate !== index + 1) {
      throw new Error(`Harita plaka sırası bozuk: ${province.plate}`);
    }
  });
  return Object.freeze({
    source: raw.source,
    sourceCommit: raw.sourceCommit,
    viewBox: raw.viewBox as string,
    width,
    height,
    projection,
    provinces: Object.freeze(provinces.map((province) => Object.freeze(province))),
  });
}

export const turkeyMap: TurkeyMap = parseTurkeyMap(rawTurkeyMap);

// Koordinat, ilin sınırı içinde ya da sınıra toleranceUnits (varsayılan 6; 1 birim yaklaşık 1,6 km) kadar yakın mı?
export const provinceContains: ProvinceContains = createProvinceContains(turkeyMap);

// Koordinatın bulunduğu il: içeren il, yoksa 6 birime kadar en yakını, yoksa null. İl çizgisi kaba olduğu için yalnızca
// "bulunulan il" gibi sorular içindir; bir kaydın ili her zaman kendi dosyasından okunur.
export const provinceAt: ProvinceAt = createProvinceAt(turkeyMap);

// Enlem ve boylamın Türkiye haritasındaki yeri (viewBox birimi).
export function toMapPoint(lat: number, lon: number): readonly [x: number, y: number] {
  return projectPoint(turkeyMap.projection, lat, lon);
}
