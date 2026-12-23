// Rota işlemlerinin birleşik dizinden aldığı bilgi (savedRoute.ts): durak olabilen kayıtlar ve sıralama.
import { stopIndex, stopsOf } from '../../data/atlas/stops';
import type { AtlasSource } from '../../data/atlas/types';
import type { Coordinates } from '../../lib/distance';
import { orderStops } from '../../lib/itinerary';
import type { RouteContext } from '../../lib/prefs/savedRoute';

// position: bulunulan yer; bilinmiyorsa null. Yalnızca sıralamada kullanılır, hiçbir yere yazılmaz.
export function routeContext(position: Coordinates | null, source: AtlasSource): RouteContext {
  return {
    valid: stopIndex(source),
    sort: (keys, from) => orderStops(stopsOf(keys, source), from === 'here' ? position : null).map(({ key }) => key),
  };
}
