// Bu dosyayı Node betikleri de (scripts/coverage.ts) içe aktarır; JSON'un "type" özniteliği Node için gereklidir.
import rawProvinces from './provinces.json' with { type: 'json' };

// Türkiye'nin yedi coğrafi bölgesi; veri dosyasındaki bölge adları bunlardan biri olmalıdır.
export const REGIONS = [
  'Akdeniz',
  'Doğu Anadolu',
  'Ege',
  'Güneydoğu Anadolu',
  'İç Anadolu',
  'Karadeniz',
  'Marmara',
] as const;

export type Region = (typeof REGIONS)[number];

export interface Province {
  plate: number;
  name: string;
  region: Region;
}

export const PROVINCE_COUNT = 81;

function isRegion(value: unknown): value is Region {
  return typeof value === 'string' && (REGIONS as readonly string[]).includes(value);
}

// Ham veriyi doğrular; bozuk bir kayıt varsa uygulama sessizce yanlış göstermek yerine hata verir.
export function parseProvinces(data: unknown): Province[] {
  if (!Array.isArray(data)) {
    throw new Error('İl verisi bir dizi olmalı');
  }
  const result = data.map((item: unknown, index): Province => {
    const entry = item as Record<string, unknown> | null;
    if (
      entry === null ||
      typeof entry !== 'object' ||
      !Number.isInteger(entry.plate) ||
      typeof entry.name !== 'string' ||
      entry.name.trim() === '' ||
      !isRegion(entry.region)
    ) {
      throw new Error(`Geçersiz il kaydı: sıra ${index}`);
    }
    return { plate: entry.plate as number, name: entry.name, region: entry.region };
  });
  if (result.length !== PROVINCE_COUNT) {
    throw new Error(`İl sayısı ${PROVINCE_COUNT} olmalı, ${result.length} bulundu`);
  }
  // Plakalar 1'den 81'e sıralı ve eksiksiz olmalı.
  result.forEach((province, index) => {
    if (province.plate !== index + 1) {
      throw new Error(`Plaka sırası bozuk: ${province.plate}`);
    }
  });
  return result;
}

export const provinces: readonly Province[] = Object.freeze(parseProvinces(rawProvinces));
