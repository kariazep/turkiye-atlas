// Birleşik dizin: atlasın kayıtları ve kullanıcının defterine eklediği yerler, aynı biçimde. Ekranlar ve hesaplar ikisini
// aynı yoldan okur; damga ve oran gibi yalnızca atlası sayanlar atlasByPlate'i okur.
import { parseEntryKey, type Journal, type OwnPlace } from '../../lib/journal/model';
import { foldTr } from '../../lib/turkish.ts';
import { provinces } from '../provinces.ts';
import { atlasByPlate } from './index.ts';
import type { AtlasSource, Place, ProvinceRecords, Venue } from './types.ts';

const pointOf = ({ lat, lon }: OwnPlace) => (lat === undefined || lon === undefined ? { lat: null, lon: null } : { lat, lon });

const CENTRAL_DISTRICT = 'Merkez';

// Formdaki ilçe adı ilçe çizimindendir ("Elâzığ Merkez"); atlas kayıtlarında aynı ilçe "Merkez" yazar. İkisi tek ilçe
// sayılsın diye atlasınki kullanılır: süzgeç, ilçeye göre sıra ve "aynı ilçedeki kayıtlar" bölünmez.
function districtOf({ province, district }: OwnPlace): string | undefined {
  const isCentral = district !== undefined && foldTr(district) === foldTr(`${provinces[province - 1].name} ${CENTRAL_DISTRICT}`);
  return isCentral ? CENTRAL_DISTRICT : district;
}

function toPlace(id: string, own: OwnPlace): Place {
  const { name, kind = 'diger', note } = own;
  return { own: true, id, name, kind, district: districtOf(own), why: note, ...pointOf(own) };
}

function toVenue(id: string, own: OwnPlace): Venue {
  const { name, note } = own;
  return { own: true, id, name, district: districtOf(own), why: note, foods: [], ...pointOf(own) };
}

// Yalnızca kendi yeri olan illerin nesneleri yenidir; atlas nesneleri değişmez. Kendi kayıtları atlasınkilerden sonra,
// eklenme sırasıyla gelir.
function merge(own: NonNullable<Journal['own']>): AtlasSource {
  const merged: Record<number, ProvinceRecords> = { ...atlasByPlate };
  for (const [key, place] of Object.entries(own).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const parsed = parseEntryKey(key);
    const atlas = merged[place.province];
    if (parsed?.type === 'yer') {
      merged[place.province] = { ...atlas, places: [...atlas.places, toPlace(parsed.id, place)] };
    } else if (parsed?.type === 'mekan') {
      merged[place.province] = { ...atlas, venues: [...atlas.venues, toVenue(parsed.id, place)] };
    }
  }
  return Object.freeze(merged);
}

// own nesnesi başına bir kez kurulur: işaret dokunuşu bu nesneyi değiştirmez, dizin ve ona bağlı önbellekler durur.
const cache = new WeakMap<NonNullable<Journal['own']>, AtlasSource>();

// Defterin dizini. Kendi yeri yoksa atlasın kendisidir (aynı nesne).
export function atlasFor({ own }: Pick<Journal, 'own' | 'closed'>): AtlasSource {
  if (own === undefined) {
    return atlasByPlate;
  }
  const cached = cache.get(own);
  if (cached) {
    return cached;
  }
  const merged = merge(own);
  cache.set(own, merged);
  return merged;
}
