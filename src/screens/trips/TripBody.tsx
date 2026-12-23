import { useCallback, useState } from 'react';
import { Counter } from '../../components/Counter';
import { ShareSection } from '../../components/ShareSection';
import { useCloseGuard } from '../../components/useCloseGuard';
import { useLostFocusRescue } from '../../components/useLostFocusRescue';
import { tripSetId } from '../../lib/export/setIds';
import type { Journal } from '../../lib/journal/model';
import { useEditableJournal } from '../../lib/journal/react';
import { undatedRecordCount, type TripSummary } from '../../lib/journal/trips';
import { Link } from '../../lib/navigation';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';
import { OUTLINE_BUTTON } from '../itinerary/buttonClasses';
import { PointsLink } from '../export/PointsLink';
import { TripDays } from './TripDays';
import { TripRouteLink } from './TripRouteLink';
import { UndatedSheet } from './UndatedSheet';

const text = strings.trips;
const now = () => Date.now();

export interface TripBodyProps {
  journal: Journal;
  summary: TripSummary;
}

// Gezi sayfasının başlığın altındaki bölümü: sayaçlar ve not, günler, tarihsiz ziyaretleri bağlama ve “PAYLAŞ”.
export function TripBody({ journal, summary }: TripBodyProps) {
  useLostFocusRescue(journal);
  return (
    <>
      <TripFacts summary={summary} />
      <TripRouteLink summary={summary} />
      <TripDays journal={journal} id={summary.id} />
      <LinkUndated journal={journal} id={summary.id} />
      {summary.records > 0 ? (
        <ShareSection>
          <Link to={{ name: 'cardTrip', id: summary.id }} className={OUTLINE_BUTTON}>
            {strings.card.fromSection}
          </Link>
          {summary.places + summary.venues > 0 ? <PointsLink set={tripSetId(summary.id)} /> : null}
          <Link to={{ name: 'bookTrip', id: summary.id }} className={OUTLINE_BUTTON}>
            {strings.book.fromSection}
          </Link>
        </ShareSection>
      ) : null}
    </>
  );
}

function TripFacts({ summary: { trip, days, provinces, places, foods, venues } }: Pick<TripBodyProps, 'summary'>) {
  const { counters, countersLabel } = strings.journal;
  return (
    <>
      <dl aria-label={countersLabel} className="grid grid-cols-5 gap-1 px-margin pb-5">
        <Counter value={days} label={text.days} />
        <Counter value={provinces.length} label={counters.provinces} />
        <Counter value={places} label={counters.places} />
        <Counter value={foods} label={counters.foods} />
        <Counter value={venues} label={counters.venues} />
      </dl>
      {trip.note === undefined ? null : (
        <p className="px-margin pb-5 font-sans text-body whitespace-pre-line text-ink-muted wrap-anywhere">{trip.note}</p>
      )}
    </>
  );
}

// "Tarihsiz ziyaret ekle" ve sayfası; defterde tarihsiz ziyaret yoksa ya da kaydetme kapalıysa çizilmez.
function LinkUndated({ journal, id }: { journal: Journal; id: string }) {
  const editable = useEditableJournal();
  const source = useAtlas();
  const [sheetOpen, setSheetOpen] = useState(false);
  const { start: onSheetClosing } = useCloseGuard(now);
  const onSheetClosed = useCallback(() => setSheetOpen(false), []);
  const canLink = editable && undatedRecordCount(journal, source) > 0;
  return (
    <>
      {canLink ? (
        <div className="px-margin pb-margin">
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setSheetOpen(true)}
            className="flex min-h-touch w-full items-center justify-center rounded-full border border-accent bg-transparent px-margin py-2 text-center font-sans text-body font-semibold text-accent active:bg-paper-alt"
          >
            {text.undatedTitle}
          </button>
        </div>
      ) : null}
      {/* Düğmenin koşuluna bağlı değildir: açıkken son tarihsiz ziyaret kalksa da sayfa kapanışını kendisi bitirir. */}
      {sheetOpen ? <UndatedSheet id={id} onClosing={onSheetClosing} onClosed={onSheetClosed} /> : null}
    </>
  );
}
