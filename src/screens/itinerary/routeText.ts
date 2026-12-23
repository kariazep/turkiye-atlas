// Rotam'ın yazıları (saf metin işleri): özet ve durağın ek bilgisi.
import { recordKindName } from '../../components/RecordIcon';
import type { Stop } from '../../data/atlas/stops';
import { provinces } from '../../data/provinces';
import { formatDistance } from '../../lib/distance';
import { totalKm } from '../../lib/itinerary';
import { strings } from '../../strings';
import { withOwnMeta } from '../recordText';

// "6 durak · kuş uçuşu 204 km"; tek durakta "1 durak".
export function routeSummary(stops: readonly Stop[]): string {
  return strings.itinerary.summary(stops.length, stops.length > 1 ? formatDistance(totalKm(stops)) : null);
}

// "Mağara · Merkez · 4,2 km sonra". withProvince: ilçenin yanına ili de yazar ("Müze · Battalgazi, Malatya"); ilçesi yazılmamış kendi yerinde yalnız tür (ve il) yazar.
export function stopMeta({ found, plate }: Stop, withProvince: boolean, legKm: number | null = null): string {
  const { district } = found.record;
  const area = [district, withProvince ? provinces[plate - 1].name : undefined].filter((part) => part !== undefined);
  const meta = [
    recordKindName(found),
    ...(area.length > 0 ? [area.join(strings.listSeparator)] : []),
    ...(legKm === null ? [] : [strings.itinerary.leg(formatDistance(legKm))]),
  ].join(strings.separator);
  return withOwnMeta(found.record, meta);
}
