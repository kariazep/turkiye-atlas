// "Geziye taşı" sayfası: Rotam'ın duraklarını alacak gezi seçilir. Taşımayı bilmez; seçimi MoveToTrip'e bildirir.
import { useId } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { MAX_TRIPS } from '../../lib/journal/model';
import { useJournal } from '../../lib/journal/react';
import { tripsForRoute, type TripSummary } from '../../lib/journal/trips';
import { EMPTY_ROUTE, MAX_ROUTE_STOPS, canMergeRoutes, type RouteContext, type SavedRoute } from '../../lib/prefs/savedRoute';
import { useToday } from '../../lib/useToday';
import { strings } from '../../strings';
import { plannedMeta } from '../trips/tripText';

const text = strings.tripRoute;
const NOTE = 'font-sans text-meta text-ink-muted';

interface TripSheetProps {
  // Taşınacak rota.
  route: SavedRoute;
  context: RouteContext;
  onChoose: (id: string) => void;
  // "Yeni gezi".
  onCreate: () => void;
  // Kapatma istendi; "close" olayı ve onClosed bundan sonra gelir.
  onClosing: () => void;
  onClosed: () => void;
}

export function TripSheet({ route, context, onChoose, onCreate, onClosing, onClosed }: TripSheetProps) {
  const { journal } = useJournal();
  const trips = tripsForRoute(journal, useToday(), atlasByPlate);
  return (
    <BottomSheet title={text.move} closeText={text.close} onClosing={onClosing} onClosed={onClosed}>
      <div className="flex flex-col gap-2">
        {trips.length > 0 ? (
          <ul aria-label={strings.trips.title}>
            {trips.map((summary) => (
              <TripChoice
                key={summary.id}
                summary={summary}
                fits={canMergeRoutes(summary.trip.route ?? EMPTY_ROUTE, route, context)}
                onChoose={() => onChoose(summary.id)}
              />
            ))}
          </ul>
        ) : null}
        {trips.length >= MAX_TRIPS ? (
          <p className={NOTE}>{strings.trips.limit(MAX_TRIPS)}</p>
        ) : (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={onCreate}
            className="min-h-touch self-start font-sans text-body font-semibold text-accent"
          >
            {strings.trips.create}
          </button>
        )}
      </div>
    </BottomSheet>
  );
}

function TripChoice({ summary, fits, onChoose }: { summary: TripSummary; fits: boolean; onChoose: () => void }) {
  const noteId = useId();
  return (
    <li className="border-b border-divider">
      <button
        type="button"
        aria-describedby={fits ? undefined : noteId}
        disabled={!fits}
        onClick={onChoose}
        className="flex min-h-touch w-full flex-col justify-center py-2 text-left active:bg-paper disabled:opacity-50"
      >
        <span className="font-serif text-item font-semibold text-ink wrap-anywhere">{summary.trip.name}</span>
        <span className={NOTE}>{plannedMeta(summary)}</span>
      </button>
      {fits ? null : (
        <p id={noteId} className={`${NOTE} pb-2`}>
          {text.tooMany(MAX_ROUTE_STOPS)}
        </p>
      )}
    </li>
  );
}
