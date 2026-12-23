import { useMemo, useState } from 'react';
import type { FormResult } from '../components/FormSheet';
import { JournalNotice } from '../components/JournalNotice';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { TripForm } from '../components/TripForm';
import { useAppCloseGuard } from '../components/useCloseGuard';
import { useEditableJournal, useJournal, useReadableJournal } from '../lib/journal/react';
import { tripSummary } from '../lib/journal/trips';
import { useNavigation } from '../lib/navigation';
import { TRIPS_ROUTE } from '../lib/route';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { TripBody } from './trips/TripBody';
import { TripNotFound, UnnamedTrip } from './trips/TripNotFound';
import { tripDates } from './trips/tripText';

const text = strings.trips;

// Gezi sayfası. Kimlik değişince ekran yeniden kurulur (App, key).
export function TripScreen({ id }: { id: string }) {
  const journal = useReadableJournal();
  const { updateTrip, deleteTrip } = useJournal();
  const editable = useEditableJournal();
  const { backTo } = useNavigation();
  const [formOpen, setFormOpen] = useState(false);
  // Gezi silindi, Geziler açılıyor (geri gidiş eşzamansızdır): arada "bulunamadı" görünmesin.
  const [leaving, setLeaving] = useState(false);
  const onFormClosing = useAppCloseGuard();
  const source = useAtlas();
  const summary = useMemo(() => (journal ? tripSummary(journal, id, source) : undefined), [journal, id, source]);

  const onFormClosed = (result: FormResult) => {
    setFormOpen(false);
    if (result === 'deleted') {
      setLeaving(true);
      deleteTrip(id);
      backTo(TRIPS_ROUTE);
    }
  };

  if (!journal || leaving) {
    return (
      <UnnamedTrip>
        <JournalNotice />
      </UnnamedTrip>
    );
  }
  if (!summary) {
    return <TripNotFound />;
  }
  const { trip } = summary;
  return (
    <>
      <Screen nav="journal">
        <ScreenHeader>
          <LabelLine>{tripDates(trip) ?? text.noDates}</LabelLine>
          <h1 className="font-serif text-heading font-semibold text-ink wrap-anywhere">{trip.name}</h1>
          {editable ? (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setFormOpen(true)}
              className="min-h-touch-min min-w-touch-min self-start font-sans text-body font-semibold text-accent"
            >
              {text.edit}
            </button>
          ) : null}
        </ScreenHeader>
        {/* Değiştiren düğmeler yoksa nedeni yazar. */}
        {editable ? null : <JournalNotice />}
        <TripBody journal={journal} summary={summary} />
      </Screen>
      {formOpen ? (
        <TripForm id={id} initial={trip} onSave={(info) => updateTrip(id, info)} onClosing={onFormClosing} onClosed={onFormClosed} />
      ) : null}
    </>
  );
}
