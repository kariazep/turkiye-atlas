// Rotam'ın yazıları (saf metin işleri): özet ve durağın ek bilgisi.
import { recordKindName } from '../../components/RecordIcon';
import type { Stop } from '../../data/atlas/stops';
import { provinces } from '../../data/provinces';
import { formatDistance } from '../../lib/distance';
import { totalKm } from '../../lib/itinerary';
import { strings } from '../../strings';

// "6 durak · kuş uçuşu 204 km"; tek durakta "1 durak".
export function routeSummary(stops: readonly Stop[]): string {
  return strings.itinerary.summary(stops.length, stops.length > 1 ? formatDistance(totalKm(stops)) : null);
}

// "Mağara · Merkez · 4,2 km sonra". withProvince: ilçenin yanına ili de yazar ("Müze · Battalgazi, Malatya").
export function stopMeta({ found, plate }: Stop, withProvince: boolean, legKm: number | null = null): string {
  const { district } = found.record;
  return [
    recordKindName(found),
    withProvince ? [district, provinces[plate - 1].name].join(strings.listSeparator) : district,
    ...(legKm === null ? [] : [strings.itinerary.leg(formatDistance(legKm))]),
  ].join(strings.separator);
}
