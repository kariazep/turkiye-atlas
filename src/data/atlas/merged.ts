// Birleşik dizin: atlasın kayıtları ve kullanıcının defterine eklediği yerler, aynı biçimde; kapandı notları kayıtların
// durumuna yansır. Ekranlar ve hesaplar hepsini aynı yoldan okur; damga ve oran gibi yalnızca atlası sayanlar atlasByPlate'i okur.
import { entryKey, parseEntryKey, type Journal, type OwnPlace } from '../../lib/journal/model';
import { foldTr } from '../../lib/turkish.ts';
import { provinces } from '../provinces.ts';
import { atlasByPlate } from './index.ts';
import type { AtlasSource, Place, ProvinceRecords, Venue } from './types.ts';

type OwnPlaces = NonNullable<Journal['own']>;
type Closed = NonNullable<Journal['closed']>;
const NO_OWN: OwnPlaces = {};
const NONE_CLOSED: Closed = [];

const pointOf = ({ lat, lon }: OwnPlace) => (lat === undefined || lon === undefined ? { lat: null, lon: null } : { lat, lon });

const CENTRAL_DISTRICT = 'Merkez';

// Formdaki ilçe adı ilçe çizimindendir ("Elâzığ Merkez"); atlas kayıtlarında aynı ilçe "Merkez" yazar. İkisi tek ilçe
// sayılsın diye atlasınki kullanılır: süzgeç, ilçeye göre sıra ve "aynı ilçedeki kayıtlar" bölünmez.
export function districtOf({ province, district }: OwnPlace): string | undefined {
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

// Kendi kayıtları atlasınkilerden sonra, eklenme sırasıyla gelir. Yalnızca kendi yeri olan illerin nesneleri yenidir.
function withOwn(own: OwnPlaces): AtlasSource {
  if (own === NO_OWN) {
    return atlasByPlate;
  }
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

// Senin kapandı dediğin kayıt, atlasın kapandı dediği gibi görünür; notun sana ait olduğu ayrı alanda yazar. Atlasın zaten
// kapandı dediği kayıt değişmez. Yalnızca işaretli kaydı olan illerin nesneleri yenidir; işaretli kayıt yoksa kaynağın kendisi döner.
function withClosed(source: AtlasSource, closed: Closed): AtlasSource {
  const keys = new Set(closed);
  const marked = <T extends Place | Venue>(type: 'yer' | 'mekan', records: readonly T[]): readonly T[] => {
    const isMarked = ({ id, status }: T) => status !== 'kapandi' && keys.has(entryKey(type, id));
    return records.some(isMarked)
      ? records.map((record) => (isMarked(record) ? { ...record, status: 'kapandi', userClosed: true } : record))
      : records;
  };
  const changed: Record<number, ProvinceRecords> = {};
  for (const [plate, atlas] of Object.entries(source)) {
    const places = marked('yer', atlas.places);
    const venues = marked('mekan', atlas.venues);
    if (places !== atlas.places || venues !== atlas.venues) {
      changed[Number(plate)] = { ...atlas, places, venues };
    }
  }
  return Object.keys(changed).length > 0 ? Object.freeze({ ...source, ...changed }) : source;
}

// own ve closed nesneleri başına bir kez kurulur: işaret dokunuşu bu nesneleri değiştirmez, dizin ve ona bağlı önbellekler durur.
const cache = new WeakMap<OwnPlaces, WeakMap<Closed, AtlasSource>>();

// Defterin dizini. Kendi yeri ve kapandı notu yoksa atlasın kendisidir (aynı nesne).
export function atlasFor({ own = NO_OWN, closed = NONE_CLOSED }: Pick<Journal, 'own' | 'closed'>): AtlasSource {
  if (own === NO_OWN && closed === NONE_CLOSED) {
    return atlasByPlate;
  }
  let byClosed = cache.get(own);
  if (!byClosed) {
    byClosed = new WeakMap();
    cache.set(own, byClosed);
  }
  let merged = byClosed.get(closed);
  if (!merged) {
    merged = withClosed(withOwn(own), closed);
    byClosed.set(closed, merged);
  }
  return merged;
}
