import { useEditableJournal } from '../../lib/journal/react';
import type { TripSummary } from '../../lib/journal/trips';
import { Link } from '../../lib/navigation';
import { strings } from '../../strings';
import { OUTLINE_BUTTON } from '../itinerary/buttonClasses';

const text = strings.tripRoute;

// Gezi sayfasından gezinin rotasına bağlantı. Kaydetme kapalıyken boş rota kurulamaz; bağlantısı da çizilmez.
export function TripRouteLink({ summary: { id, stops } }: { summary: Pick<TripSummary, 'id' | 'stops'> }) {
  const editable = useEditableJournal();
  if (stops === 0 && !editable) {
    return null;
  }
  return (
    <div className="px-margin pb-5">
      <Link to={{ name: 'tripRoute', id }} className={OUTLINE_BUTTON}>
        {stops === 0 ? text.create : text.open(stops)}
      </Link>
    </div>
  );
}
