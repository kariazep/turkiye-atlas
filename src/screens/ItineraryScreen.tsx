import { JournalNotice } from '../components/JournalNotice';
import { useEditableJournal, useJournal } from '../lib/journal/react';
import { useLocation } from '../lib/location/react';
import { routeOf } from '../lib/prefs/prefs';
import { usePrefs } from '../lib/prefs/react';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { MoveToTrip } from './itinerary/MoveToTrip';
import { RouteEditor } from './itinerary/RouteEditor';
import { routeContext } from './itinerary/routeContext';

// "Rotam": adsız rota. Telefonda durur (ayarlar.json), yedeğe girmez; durakları bir geziye taşınabilir. Ekran konum
// istemez; bellekte varsa yalnızca sıralamada kullanır, bağlantıya yazmaz.
export function ItineraryScreen() {
  const { status, notice } = useJournal();
  const { prefs, editRoute } = usePrefs();
  const { position } = useLocation();
  // Defter kaydedilemiyorsa duraklar taşınamaz.
  const canMove = useEditableJournal();
  // Dosyası okunamayan defterde kendi yerlerin bilinmez; bir rota işlemi onları ayar dosyasından kalıcı düşürürdü. Rota
  // okunur, değiştiren düğmeler çizilmez.
  const readable = notice !== 'load-failed';
  const route = routeOf(prefs);
  const context = routeContext(position, useAtlas());
  return (
    <RouteEditor
      nav="map"
      heading={<h1 className="font-serif text-title font-semibold text-ink">{strings.itinerary.title}</h1>}
      // Bilinmeyen duraklar varken "Rotan boş" yazılmaz.
      emptyText={readable ? strings.itinerary.empty : null}
      mapId="rotam"
      // Defter ve ayarlar okunurken yalnızca başlık: boş rota bir an görünüp kaybolmasın.
      ready={status === 'ready' && prefs !== null}
      notice={readable ? null : <JournalNotice />}
      route={route}
      context={context}
      onEdit={readable ? (edit) => void editRoute(edit) : undefined}
      action={canMove ? <MoveToTrip route={route} context={context} /> : null}
    />
  );
}
