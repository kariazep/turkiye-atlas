import { useCallback, useRef, type RefCallback } from 'react';
import { RecordRow, RowArrow } from '../../components/RecordRow';
import { LabelLine } from '../../components/Screen';
import { useLostFocusRescue } from '../../components/useLostFocusRescue';
import { MAX_TRIPS, type Journal, type TripInfo } from '../../lib/journal/model';
import type { LooseDays, TimelineRow, TripSummary, TripTimeline } from '../../lib/journal/trips';
import { useJournalView } from '../../lib/journalViewState';
import { ROW_STEP } from '../../lib/searchState';
import { strings } from '../../strings';
import { looseText, plannedMeta, tripMeta } from './tripText';

const text = strings.trips;

interface TimelineProps {
  journal: Journal;
  timeline: TripTimeline;
  // Yeni gezi formunu verilen değerlerle açar. Verilmezse (kaydetme kapalı) hiçbir şey form açmaz.
  onCreate?: (initial: Partial<TripInfo>) => void;
}

type Row = TimelineRow | { readonly kind: 'planned' | 'undated'; readonly summary: TripSummary };

interface Section {
  label: string;
  // İlk satırın bütün çizelgedeki sırası.
  first: number;
  rows: readonly Row[];
}

function sectionsOf({ planned, years, undated }: TripTimeline): Section[] {
  const filled = [
    { label: text.plannedLabel, rows: planned.map((summary): Row => ({ kind: 'planned', summary })) },
    ...years.map(({ year, rows }) => ({ label: String(year), rows })),
    { label: text.undatedLabel, rows: undated.map((summary): Row => ({ kind: 'undated', summary })) },
  ].filter(({ rows }) => rows.length > 0);
  return filled.map((section, index) => ({
    ...section,
    first: filled.slice(0, index).reduce((sum, { rows }) => sum + rows.length, 0),
  }));
}

// Çizelge: planlananlar, yıllar ve tarihi yazılmamış geziler; geziye bağlı olmayan günler yılların içinde. Sonda
// "Yeni gezi".
export function Timeline({ journal, timeline, onCreate }: TimelineProps) {
  const { trips: view, setTrips } = useJournalView();
  // "Daha göster"den sonra eklenen ilk satır çizilince odağı alır (dokunulan düğme kaybolabilir).
  const focusAdded = useRef(false);
  const addedRowRef = useCallback((row: HTMLElement | null) => {
    if (row && focusAdded.current) {
      focusAdded.current = false;
      row.focus();
    }
  }, []);
  useLostFocusRescue(journal);

  const sections = sectionsOf(timeline);
  const last = sections.at(-1);
  const total = last ? last.first + last.rows.length : 0;
  const remaining = total - view.rowLimit;
  const isFull = timeline.trips >= MAX_TRIPS;
  return (
    <div className="flex flex-col gap-6 pb-margin">
      {total === 0 ? <p className="px-margin font-sans text-body text-ink-muted">{onCreate ? text.empty : text.emptyReadOnly}</p> : null}
      {sections.map(({ label, first, rows }) =>
        first >= view.rowLimit ? null : (
          <section key={label}>
            <div className="px-margin pb-3">
              <LabelLine heading>{label}</LabelLine>
            </div>
            <ul className="border-y border-divider">
              {rows.slice(0, view.rowLimit - first).map((row, index) => (
                <Item
                  key={row.kind === 'loose' ? row.start : row.summary.id}
                  row={row}
                  onCreate={isFull ? undefined : onCreate}
                  // Her 60'lık parçanın ilk satırı.
                  rowRef={first + index > 0 && (first + index) % ROW_STEP === 0 ? addedRowRef : undefined}
                />
              ))}
            </ul>
          </section>
        ),
      )}
      {remaining > 0 ? (
        <div className="px-margin">
          <button
            type="button"
            onClick={() => {
              focusAdded.current = true;
              setTrips({ rowLimit: view.rowLimit + ROW_STEP });
            }}
            className="min-h-touch font-sans text-body font-semibold text-accent"
          >
            {text.showMore(Math.min(remaining, ROW_STEP))}
          </button>
        </div>
      ) : null}
      {onCreate ? (
        <div className="px-margin">
          {isFull ? (
            <p className="font-sans text-body text-ink-muted">{text.limit(MAX_TRIPS)}</p>
          ) : (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => onCreate({})}
              className="flex min-h-touch w-full items-center justify-center rounded-full bg-accent px-margin py-2 font-sans text-body font-semibold text-on-accent"
            >
              {text.create}
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}

interface ItemProps {
  row: Row;
  onCreate: TimelineProps['onCreate'];
  rowRef: RefCallback<HTMLElement> | undefined;
}

function Item({ row, onCreate, rowRef }: ItemProps) {
  if (row.kind === 'loose') {
    return <LooseRow days={row.days} onCreate={onCreate} rowRef={rowRef} />;
  }
  const { summary } = row;
  return (
    <RecordRow
      to={{ name: 'trip', id: summary.id }}
      name={summary.trip.name}
      meta={row.kind === 'planned' ? plannedMeta(summary) : tripMeta(summary)}
      arrow
      wrapMeta
      linkRef={rowRef}
    />
  );
}

// Geziye bağlı olmayan günler, RecordRow'un görünümüyle: dokununca aralığı dolu yeni gezi formu açılır. Kaydetme
// kapalıysa, gezi sınırı dolduysa ya da ziyaretlerin hepsi elle gezi dışında tutulmuşsa düz yazıdır.
function LooseRow({ days, onCreate, rowRef }: Omit<ItemProps, 'row'> & { days: LooseDays }) {
  const { name, meta, spoken } = looseText(days);
  const content = (
    <span className="flex min-h-touch min-w-0 flex-1 gap-inline border-b border-divider py-3 group-last:border-b-0">
      <span className="flex min-w-0 flex-1 flex-col justify-center">
        <span className="font-serif text-item font-semibold text-ink">{name}</span>
        <span className="font-sans text-meta text-ink-muted">{meta}</span>
      </span>
      {onCreate && !days.allExcluded ? <RowArrow /> : null}
    </span>
  );
  return (
    <li className="group flex items-stretch">
      {onCreate && !days.allExcluded ? (
        <button
          ref={rowRef}
          type="button"
          aria-haspopup="dialog"
          aria-label={spoken}
          onClick={() => onCreate({ start: days.start, end: days.end })}
          className="flex min-h-touch min-w-0 flex-1 px-margin text-left active:bg-paper-alt"
        >
          {content}
        </button>
      ) : (
        <div ref={rowRef} tabIndex={rowRef ? -1 : undefined} className="flex min-h-touch min-w-0 flex-1 px-margin">
          {content}
        </div>
      )}
    </li>
  );
}
