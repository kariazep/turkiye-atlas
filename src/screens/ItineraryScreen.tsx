import { useEditableJournal, useJournal } from '../lib/journal/react';
import { useLocation } from '../lib/location/react';
import { routeOf } from '../lib/prefs/prefs';
import { usePrefs } from '../lib/prefs/react';
import { strings } from '../strings';
import { MoveToTrip } from './itinerary/MoveToTrip';
import { RouteEditor } from './itinerary/RouteEditor';
import { routeContext } from './itinerary/routeContext';

// "Rotam": adsız rota. Telefonda durur (ayarlar.json), yedeğe girmez; durakları bir geziye taşınabilir. Ekran konum
// istemez; bellekte varsa yalnızca sıralamada kullanır, bağlantıya yazmaz.
export function ItineraryScreen() {
  const { status } = useJournal();
  const { prefs, editRoute } = usePrefs();
  const { position } = useLocation();
  // Defter kaydedilemiyorsa duraklar taşınamaz.
  const canMove = useEditableJournal();
  const route = routeOf(prefs);
  const context = routeContext(position);
  return (
    <RouteEditor
      nav="map"
      heading={<h1 className="font-serif text-title font-semibold text-ink">{strings.itinerary.title}</h1>}
      emptyText={strings.itinerary.empty}
      mapId="rotam"
      // Defter ve ayarlar okunurken yalnızca başlık: boş rota bir an görünüp kaybolmasın.
      ready={status === 'ready' && prefs !== null}
      route={route}
      context={context}
      onEdit={(edit) => void editRoute(edit)}
      action={canMove ? <MoveToTrip route={route} context={context} /> : null}
    />
  );
}
