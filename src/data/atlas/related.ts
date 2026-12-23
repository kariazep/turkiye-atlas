// Kayıt sayfasının bağları: kaydın en yakın komşuları ve aynı ilçedeki öteki kayıtların sayısı (saf işlev).
// Uzaklık kayıttan kayda ölçülür; kullanıcının konumu bu hesaba girmez.
import { atlasByPlate } from './index.ts';
import { nearbyRecords, type NearbyItem, type NearbyRecord } from './nearby.ts';
import type { AtlasSource } from './types.ts';

export const NEIGHBOR_RADIUS_KM = 25;
export const NEIGHBOR_LIMIT = 5;

export interface RelatedRecords {
  // 25 km içindeki (sınır dahil) en yakın kayıtlar, yakından uzağa; il sınırına bakılmaz.
  readonly neighbors: readonly NearbyItem[];
  // Aynı il ve ilçedeki öteki yer ve mekânlar: Ara'nın o süzgeçle gösterdiğinden kaydın kendisi kadar eksik.
  // İlçe yazılmamışsa ya da değeri tek ilçe adı değilse 0.
  readonly districtCount: number;
}

// "Tuşba, Edremit", "Merkez / Ovacık", "Şehir merkezi (…)" tek bir ilçeyi göstermez.
const NOT_ONE_DISTRICT = /[,/()]/;

export function relatedRecords(
  { type, plate, record }: NearbyRecord,
  source: AtlasSource = atlasByPlate,
): RelatedRecords {
  const { lat, lon, district } = record;
  const neighbors =
    lat === null || lon === null
      ? []
      : nearbyRecords({ lat, lon }, NEIGHBOR_RADIUS_KM, source)
          .filter(({ entry }) => entry.type !== type || entry.record.id !== record.id)
          .slice(0, NEIGHBOR_LIMIT);
  const atlas = district === undefined || NOT_ONE_DISTRICT.test(district) ? undefined : source[plate];
  const inDistrict = atlas ? [...atlas.places, ...atlas.venues].filter((item) => item.district === district).length : 0;
  return { neighbors, districtCount: Math.max(0, inDistrict - 1) };
}
