import { useCallback, useMemo, useState } from 'react';
import { JournalNotice } from '../components/JournalNotice';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { StampGrid } from '../components/StampGrid';
import { useCloseGuard } from '../components/useCloseGuard';
import { atlasByPlate } from '../data/atlas/index.ts';
import { stampThresholdOf } from '../lib/journal/model';
import { useReadableJournal } from '../lib/journal/react';
import { stampSummary } from '../lib/journal/stamps';
import { strings } from '../strings';
import { ThresholdSheet } from './passport/ThresholdSheet';

const text = strings.passport;
const now = () => Date.now();

// "Pasaport": 81 ilin damgası ya da boş çerçevesi, bölge bölge. Damgalar saklanmaz, defterden hesaplanır.
export function PassportScreen() {
  const journal = useReadableJournal();
  const summary = useMemo(() => journal && stampSummary(journal, atlasByPlate), [journal]);
  const threshold = journal && stampThresholdOf(journal);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { start: onSheetClosing } = useCloseGuard(now);
  const onSheetClosed = useCallback(() => setSheetOpen(false), []);
  return (
    <Screen nav="journal">
      <ScreenHeader>
        {summary ? <LabelLine>{text.countLabel(summary.stamped, summary.total)}</LabelLine> : null}
        <h1 className="font-serif text-title font-semibold text-ink">{text.title}</h1>
        {threshold ? (
          <div className="flex flex-col items-start">
            <p className="font-sans text-body text-ink">{text.threshold(threshold.places, threshold.foods)}</p>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setSheetOpen(true)}
              className="min-h-touch-min font-sans text-body font-semibold text-accent"
            >
              {text.changeThreshold}
            </button>
          </div>
        ) : null}
      </ScreenHeader>
      {summary ? (
        summary.regions.map(({ region, stamped, provinces }) => (
          <section key={region} className="px-margin pb-5">
            <LabelLine heading>
              <span aria-hidden="true">{text.regionLabel(region, stamped, provinces.length)}</span>
              <span className="sr-only">{text.regionSpoken(region, stamped, provinces.length)}</span>
            </LabelLine>
            <StampGrid label={region} stamps={provinces} />
          </section>
        ))
      ) : (
        <JournalNotice />
      )}
      {sheetOpen ? <ThresholdSheet onClosing={onSheetClosing} onClosed={onSheetClosed} /> : null}
    </Screen>
  );
}
