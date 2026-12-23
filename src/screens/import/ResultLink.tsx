import { useMemo } from 'react';
import { useAppCloseGuard } from '../../components/useCloseGuard';
import { untouchedOwn } from '../../lib/import/undo';
import type { AddedPoint } from '../../lib/importState';
import type { Journal } from '../../lib/journal/model';
import { Link } from '../../lib/navigation';
import { IMPORT_ROUTE } from '../../lib/route';
import { strings } from '../../strings';

interface ResultLinkProps {
  journal: Journal;
  // Rotam'ın durakları.
  itinerary: readonly string[];
  added: readonly AddedPoint[];
}

// Son eklemenin sonucuna dönüş: ekranından çıkınca geri alma düğmesine başka yol yoktur. Geri alınabilecek yer kalmadıysa
// çizilmez (AddedResult da o zaman düğmesizdir). Sayı, sonucun başlığındakidir.
export function ResultLink({ journal, itinerary, added }: ResultLinkProps) {
  // Çift dokunuşun ikincisi, açılan ekranın geri alma düğmesine düşmesin.
  const guardNextScreen = useAppCloseGuard();
  const canUndo = useMemo(() => untouchedOwn(added, journal, itinerary).removable.length > 0, [added, journal, itinerary]);
  return canUndo ? (
    <Link
      to={IMPORT_ROUTE}
      onOpen={guardNextScreen}
      className="inline-flex min-h-touch items-center self-start font-sans text-body font-semibold text-accent"
    >
      {strings.importPlaces.showAdded(added.length)}
    </Link>
  ) : null;
}
