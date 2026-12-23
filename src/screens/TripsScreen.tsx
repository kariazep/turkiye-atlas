import { useMemo, useRef, useState } from 'react';
import type { FormResult } from '../components/FormSheet';
import { JournalNotice } from '../components/JournalNotice';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { TripForm } from '../components/TripForm';
import { useAppCloseGuard } from '../components/useCloseGuard';
import { ViewToggle } from '../components/ViewToggle';
import type { TripInfo } from '../lib/journal/model';
import { useEditableJournal, useJournal, useReadableJournal } from '../lib/journal/react';
import { tripTimeline } from '../lib/journal/trips';
import { useJournalView, type TripsMode } from '../lib/journalViewState';
import { useNavigation } from '../lib/navigation';
import { useAtlas } from '../lib/useAtlas';
import { useToday } from '../lib/useToday';
import { strings } from '../strings';
import { Calendar } from './trips/Calendar';
import { Timeline } from './trips/Timeline';

const text = strings.trips;

const MODES: readonly { value: TripsMode; text: string }[] = [
  { value: 'timeline', text: text.calendar.timeline },
  { value: 'calendar', text: text.calendar.calendar },
];

// "Geziler": çizelge ya da takvim ve yeni gezi formu.
export function TripsScreen() {
  const journal = useReadableJournal();
  const { createTrip } = useJournal();
  const editable = useEditableJournal();
  const { navigate } = useNavigation();
  const { trips: view, setTrips } = useJournalView();
  const today = useToday();
  const source = useAtlas();
  const timeline = useMemo(() => journal && tripTimeline(journal, today, source), [journal, today, source]);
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
        {journal ? (
          <div className="flex">
            <ViewToggle value={view.mode} onChange={(mode) => setTrips({ mode })} options={MODES} />
          </div>
        ) : null}
      </ScreenHeader>
      {/* Değiştiren düğmeler yoksa nedeni yazar. */}
      {editable ? null : <JournalNotice />}
      {journal && timeline && view.mode === 'timeline' ? (
        <Timeline journal={journal} timeline={timeline} onCreate={editable ? setDraft : undefined} />
      ) : null}
      {journal && view.mode === 'calendar' ? <Calendar journal={journal} today={today} /> : null}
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
