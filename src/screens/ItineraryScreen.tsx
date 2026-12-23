import { JournalNotice } from '../components/JournalNotice';
import { ITINERARY_SET } from '../lib/export/setIds';
import { isOwnKey } from '../lib/journal/model';
import { useEditableJournal, useJournal, useReadableJournal } from '../lib/journal/react';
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
  const { status, notice, journal } = useJournal();
  const { prefs, editRoute } = usePrefs();
  const { position } = useLocation();
  // Defter kaydedilemiyorsa duraklar taşınamaz.
  const canMove = useEditableJournal();
  // Dosyası okunamayan defterde dışa aktarma kapalıdır.
  const canExport = useReadableJournal() !== null;
  const route = routeOf(prefs);
  // Dosyası okunamayan defterde kendi yerlerin bilinmez; boş ya da eski kopyadan açılan defterde rotadaki biri eksik
  // olabilir ve yedekle geri gelebilir. Bir rota işlemi onu ayar dosyasından kalıcı düşürürdü: rota okunur, değiştiren
  // düğmeler çizilmez.
  const isPartial = notice === 'corrupt-set-aside' || notice === 'from-previous';
  const readable =
    notice !== 'load-failed' && !(isPartial && route.stops.some((key) => isOwnKey(key) && !journal.own?.[key]));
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
      pointsSet={canExport ? ITINERARY_SET : undefined}
      onEdit={readable ? (edit) => void editRoute(edit) : undefined}
      action={canMove && readable ? <MoveToTrip route={route} context={context} /> : null}
    />
  );
}
