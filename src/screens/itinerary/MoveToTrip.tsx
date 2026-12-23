import { useEffect, useRef, useState } from 'react';
import type { FormResult } from '../../components/FormSheet';
import { TripForm } from '../../components/TripForm';
import { useAppCloseGuard } from '../../components/useCloseGuard';
import { getTrip, type TripInfo } from '../../lib/journal/model';
import { useJournal } from '../../lib/journal/react';
import { useNavigation } from '../../lib/navigation';
import { closeOpenOverlay } from '../../lib/overlay';
import { usePrefs } from '../../lib/prefs/react';
import { EMPTY_ROUTE, mergeRoutes, removeStops, type RouteContext, type SavedRoute } from '../../lib/prefs/savedRoute';
import { strings } from '../../strings';
import { TripSheet } from './TripSheet';
import { OUTLINE_BUTTON } from './buttonClasses';

// Rotam'ın duraklarını bir geziye taşır: gezi seçme sayfası, "Yeni gezi"de ardından gezi formu. Aynı anda tek sayfa açık
// olabilir: seçim sayfası kapanır, form ondan sonra açılır; formdan vazgeçilince seçim sayfası geri gelir.
export function MoveToTrip({ route, context }: { route: SavedRoute; context: RouteContext }) {
  const { journal, createTrip, setTripRoute, retrySave, flush } = useJournal();
  const { editRoute } = usePrefs();
  const { navigate } = useNavigation();
  const [open, setOpen] = useState<'trips' | 'form' | null>(null);
  // Seçim sayfası kapanınca yapılacak iş: seçilen gezinin kimliği ya da formu açmak.
  const next = useRef<{ tripId: string } | 'form' | null>(null);
  const createdId = useRef<string | undefined>(undefined);
  // Taşımadan sonra ekran değişir; ekranın kendi koruması onunla sökülürdü.
  const onClosing = useAppCloseGuard();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Atlasta karşılığı kalmayan anahtar taşınmaz.
  const moving = mergeRoutes(EMPTY_ROUTE, route, context);

  // Duraklar, ancak gezinin rotasında dosyaya yazıldıkları görülünce Rotam'dan çıkar: hiçbir anda ikisinden de eksik
  // olmazlar. Yazılamadıysa Rotam'da kalırlar; kaydetme hatası çubuğu görünür ve yeniden taşınabilir.
  const finish = async (id: string) => {
    // Önceki deneme yazılamadıysa durakları gezi zaten taşır; bu kez de yazılsın.
    retrySave();
    const written = await flush();
    const saved = written ? (getTrip(written, id)?.route?.stops ?? []) : [];
    if (!moving.stops.every((key) => saved.includes(key))) {
      return;
    }
    const stays = mounted.current;
    void editRoute((current) => removeStops(current, moving.stops, context));
    if (stays) {
      navigate({ name: 'tripRoute', id });
    }
  };

  const onSheetClosed = () => {
    const chosen = next.current;
    next.current = null;
    setOpen(chosen === 'form' ? 'form' : null);
    if (chosen !== null && chosen !== 'form') {
      const { tripId } = chosen;
      setTripRoute(tripId, mergeRoutes(getTrip(journal, tripId)?.route ?? EMPTY_ROUTE, moving, context));
      void finish(tripId);
    }
  };
  const closeSheet = (then: { tripId: string } | 'form') => {
    next.current = then;
    closeOpenOverlay();
  };

  // Gezi duraklarıyla birlikte tek değişiklikte açılır.
  const onSave = (info: TripInfo) => {
    createdId.current = createTrip({ ...info, route: moving });
  };
  const onFormClosed = (result: FormResult) => {
    setOpen(result === 'cancelled' ? 'trips' : null);
    if (result === 'saved' && createdId.current !== undefined) {
      void finish(createdId.current);
    }
  };

  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen('trips')} className={OUTLINE_BUTTON}>
        {strings.tripRoute.move}
      </button>
      {open === 'trips' ? (
        <TripSheet
          route={moving}
          context={context}
          onChoose={(tripId) => closeSheet({ tripId })}
          onCreate={() => closeSheet('form')}
          onClosing={onClosing}
          onClosed={onSheetClosed}
        />
      ) : null}
      {open === 'form' ? <TripForm onSave={onSave} onClosing={onClosing} onClosed={onFormClosed} /> : null}
    </>
  );
}
