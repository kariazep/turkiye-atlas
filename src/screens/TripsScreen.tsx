import { useMemo, useRef, useState } from 'react';
import type { FormResult } from '../components/FormSheet';
import { JournalNotice } from '../components/JournalNotice';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { TripForm } from '../components/TripForm';
import { useAppCloseGuard } from '../components/useCloseGuard';
import { atlasByPlate } from '../data/atlas/index.ts';
import type { TripInfo } from '../lib/journal/model';
import { useEditableJournal, useJournal, useReadableJournal } from '../lib/journal/react';
import { tripTimeline } from '../lib/journal/trips';
import { useNavigation } from '../lib/navigation';
import { useToday } from '../lib/useToday';
import { strings } from '../strings';
import { Timeline } from './trips/Timeline';

const text = strings.trips;

// "Geziler": çizelge ve yeni gezi formu.
export function TripsScreen() {
  const journal = useReadableJournal();
  const { createTrip } = useJournal();
  const editable = useEditableJournal();
  const { navigate } = useNavigation();
  const today = useToday();
  const timeline = useMemo(() => journal && tripTimeline(journal, today, atlasByPlate), [journal, today]);
  // Açık formun başlangıç değerleri; null: form kapalı.
  const [draft, setDraft] = useState<Partial<TripInfo> | null>(null);
  const createdId = useRef<string | undefined>(undefined);
  const onFormClosing = useAppCloseGuard();

  const onFormClosed = (result: FormResult) => {
    setDraft(null);
    if (result === 'saved' && createdId.current !== undefined) {
      navigate({ name: 'trip', id: createdId.current });
    }
  };

  return (
    <Screen nav="journal">
      <ScreenHeader>
        {timeline && timeline.trips + timeline.tripDays > 0 ? (
          <LabelLine>{text.countLabel(timeline.trips, timeline.tripDays)}</LabelLine>
        ) : null}
        <h1 className="font-serif text-title font-semibold text-ink">{text.title}</h1>
      </ScreenHeader>
      {/* Değiştiren düğmeler yoksa nedeni yazar. */}
      {editable ? null : <JournalNotice />}
      {/* Takvim, görünüm düğmesiyle birlikte buraya, çizelgenin yerine gelir (useJournalView, trips.mode). */}
      {journal && timeline ? <Timeline journal={journal} timeline={timeline} onCreate={editable ? setDraft : undefined} /> : null}
      {draft ? (
        <TripForm
          initial={draft}
          onSave={(info) => {
            createdId.current = createTrip(info);
          }}
          onClosing={onFormClosing}
          onClosed={onFormClosed}
        />
      ) : null}
    </Screen>
  );
}
