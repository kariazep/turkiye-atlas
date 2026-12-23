import type { ReactNode } from 'react';
import { Screen, ScreenHeader } from '../../components/Screen';
import { Link } from '../../lib/navigation';
import { TRIPS_ROUTE } from '../../lib/route';
import { strings } from '../../strings';

const text = strings.trips;

// Gezinin kendisi gösterilemezken (yükleniyor, defter okunamadı): başlık ve altındaki açıklama.
export function UnnamedTrip({ children }: { children: ReactNode }) {
  return (
    <Screen nav="journal">
      <ScreenHeader>
        <h1 className="font-serif text-heading font-semibold text-ink">{text.unnamed}</h1>
      </ScreenHeader>
      {children}
    </Screen>
  );
}

// Bilinmeyen ya da silinmiş gezinin adresi.
export function TripNotFound() {
  return (
    <UnnamedTrip>
      <div className="px-margin">
        <p className="font-sans text-body text-ink-muted">{text.notFound}</p>
        <Link to={TRIPS_ROUTE} className="mt-2 inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent">
          {text.openTrips}
        </Link>
      </div>
    </UnnamedTrip>
  );
}
