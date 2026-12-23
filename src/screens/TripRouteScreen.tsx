import { JournalNotice } from '../components/JournalNotice';
import { tripRouteSetId } from '../lib/export/setIds';
import { getTrip } from '../lib/journal/model';
import { useEditableJournal, useJournal, useReadableJournal } from '../lib/journal/react';
import { useLocation } from '../lib/location/react';
import { EMPTY_ROUTE } from '../lib/prefs/savedRoute';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { RouteEditor } from './itinerary/RouteEditor';
import { routeContext } from './itinerary/routeContext';
import { TripNotFound, UnnamedTrip } from './trips/TripNotFound';

// Gezinin rotası: Rotam'ın ekranı, ama rota defterdedir ve yedeğe girer. Kimlik değişince ekran yeniden kurulur (App,
// key). Ekran konum istemez; bellekte varsa yalnızca sıralamada kullanır.
export function TripRouteScreen({ id }: { id: string }) {
  const journal = useReadableJournal();
  const { setTripRoute } = useJournal();
  const editable = useEditableJournal();
  const { position } = useLocation();
  const source = useAtlas();
  if (!journal) {
    return (
      <UnnamedTrip>
        <JournalNotice />
      </UnnamedTrip>
    );
  }
  const trip = getTrip(journal, id);
  if (!trip) {
    return <TripNotFound />;
  }
  const { name, route = EMPTY_ROUTE } = trip;
  return (
    <RouteEditor
      nav="journal"
      heading={<h1 className="font-serif text-heading font-semibold text-ink wrap-anywhere">{name}</h1>}
      // Değiştiren düğmeler yoksa nedeni yazar.
      notice={editable ? undefined : <JournalNotice />}
      emptyText={editable ? strings.tripRoute.empty : strings.tripRoute.emptyReadOnly}
      mapId={`gezi ${id}`}
      ready
      route={route}
      context={routeContext(position, source)}
      pointsSet={tripRouteSetId(id)}
      // Durağı kalmayan rotayı setTripRoute siler; gezi durur.
      onEdit={editable ? (edit) => setTripRoute(id, edit(route)) : undefined}
    />
  );
}
